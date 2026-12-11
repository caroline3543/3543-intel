// Import save state machine.
//
// Every asynchronous step is bounded, every outcome is one of a fixed set of states, and every state has a
// recovery path. Nothing here ever throws to the caller and nothing waits forever.
//
//   ready ─ validating ─ saving-local ─ local-confirmed ─ synchronising ─┬─ fully-saved
//                │             │                                         ├─ saved-pending   (shared unavailable / still waiting)
//                │             │                                         ├─ sync-failed     (shared write failed; device copy safe)
//                │             │                                         ├─ conflict        (another organiser changed the same data)
//                │             └─ local-failed        (device write failed; draft kept)       └─ uncertain (could not confirm)
//                └─ local-failed
//
// "Saved" claims are earned, not assumed:
//   * local-confirmed requires the device write to resolve AND the operation receipt to be present in the device copy;
//   * fully-saved requires the receipt to be present in the shared snapshot the server acknowledged.
import {applyImportOperation,importReceipt,inspectImportOperation,newOperationId,validOperationId} from '../../../src/services/importOperations.js';

export const SAVE_STATES = Object.freeze({
  ready: 'ready', validating: 'validating', savingLocal: 'saving-local', localConfirmed: 'local-confirmed',
  synchronising: 'synchronising', fullySaved: 'fully-saved', savedPending: 'saved-pending', syncFailed: 'sync-failed',
  localFailed: 'local-failed', uncertain: 'uncertain', conflict: 'conflict',
});
export const SETTLED_STATES = new Set([SAVE_STATES.fullySaved, SAVE_STATES.savedPending, SAVE_STATES.syncFailed, SAVE_STATES.localFailed, SAVE_STATES.uncertain, SAVE_STATES.conflict]);
// States in which the data is safely on this device.
export const SAVED_ON_DEVICE = new Set([SAVE_STATES.fullySaved, SAVE_STATES.savedPending, SAVE_STATES.syncFailed, SAVE_STATES.conflict]);

export const DEFAULT_TIMEOUTS = Object.freeze({localMs: 10000, syncMs: 25000});

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function bounded(promise, ms, fallback) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise(resolve => { timer = setTimeout(() => resolve(fallback), ms); }),
  ]);
}

// adapters:
//   applyLocal(action)  -> Promise<{status:'applied'|'duplicate'|'rejected', reason?, persisted:boolean, error?:string}>
//        applies the operation to the live workspace and writes the device copy.
//   readLocal()         -> workspace   the device copy as it is now.
//   shared()            -> {available:boolean, base:workspace|null, revision, conflicts:number, issue:string|null, issueKind:string|null}
//        the last snapshot acknowledged by shared storage (no copying).
//   syncNow(maxWaitMs)  -> Promise<void>   runs one fresh reconciliation with shared storage.
export function createImportSaver(adapters, {timeouts = DEFAULT_TIMEOUTS, onState = () => {}} = {}) {
  const limits = {...DEFAULT_TIMEOUTS, ...timeouts};
  const inflight = new Map();
  const outcomes = new Map();

  function outcome(action, state, extra = {}) {
    const result = {state, operationId: action.operationId, ...extra};
    outcomes.set(action.operationId, result);
    try { onState(result); } catch { /* observers never break a save */ }
    return result;
  }
  const progress = (action, state) => { try { onState({state, operationId: action.operationId, progress: true}); } catch { /* ignore */ } };

  // One cycle of "get this to shared storage and see it there". Never throws; bounded by syncMs.
  async function reconcileShared(action) {
    const view = () => adapters.shared();
    const present = () => { const shared = view(); return shared.base && inspectImportOperation(shared.base, action).state === 'applied' ? shared : null; };
    let shared = view();
    if (present()) return outcome(action, SAVE_STATES.fullySaved, {shared: true});
    if (!shared.available) return outcome(action, SAVE_STATES.savedPending, {reason: 'unavailable'});
    if (shared.conflicts > 0) return outcome(action, SAVE_STATES.conflict, {reason: 'conflict'});
    progress(action, SAVE_STATES.synchronising);
    const deadline = Date.now() + limits.syncMs;
    let lastError = null, timedOut = false;
    while (Date.now() < deadline) {
      const remaining = Math.max(500, deadline - Date.now());
      timedOut = false;
      try {
        timedOut = (await bounded(adapters.syncNow(remaining), remaining, 'timeout')) === 'timeout';
      } catch (error) { lastError = error; }
      shared = view();
      if (present()) return outcome(action, SAVE_STATES.fullySaved, {shared: true});
      if (shared.conflicts > 0) return outcome(action, SAVE_STATES.conflict, {reason: 'conflict'});
      if (!shared.available) return outcome(action, SAVE_STATES.savedPending, {reason: 'unavailable'});
      // The cycle finished and shared storage reported a failure (quota, network, server): nothing to wait for.
      if (!timedOut && shared.issue) break;
      await sleep(Math.min(400, Math.max(0, deadline - Date.now())));
    }
    shared = view();
    if (shared.issue) return outcome(action, SAVE_STATES.syncFailed, {reason: shared.issueKind || 'offline', detail: shared.issue});
    // No failure reported and no receipt yet: the write may be in flight or its answer may have been lost.
    return outcome(action, SAVE_STATES.savedPending, {reason: lastError || timedOut ? 'timeout' : 'waiting'});
  }

  async function run(action, mode) {
    progress(action, SAVE_STATES.validating);
    if (!action || !validOperationId(action.operationId)) {
      return {state: SAVE_STATES.localFailed, reason: 'invalid', operationId: action?.operationId ?? null};
    }
    const local = () => inspectImportOperation(adapters.readLocal(), action);

    if (mode === 'save') {
      progress(action, SAVE_STATES.savingLocal);
      let applied;
      try {
        applied = await bounded(adapters.applyLocal(action), limits.localMs, {status: 'timeout'});
      } catch (error) {
        applied = {status: 'error', error: error?.message};
      }
      if (applied.status === 'timeout') {
        // The device write did not answer. Find out what actually happened before saying anything.
        return local().state === 'applied'
          ? outcome(action, SAVE_STATES.uncertain, {reason: 'device-timeout', onDevice: true})
          : outcome(action, SAVE_STATES.localFailed, {reason: 'device-timeout'});
      }
      if (applied.status === 'rejected') return outcome(action, SAVE_STATES.localFailed, {reason: applied.reason || 'rejected', stale: true});
      // The device reported that its write failed. That is a known failure, not an uncertain one: the change may be
      // held in this tab's memory, but it is not saved. "Try again" re-confirms the device write without reapplying it.
      if (applied.status === 'error' || applied.error || applied.persisted === false) {
        return outcome(action, SAVE_STATES.localFailed, {reason: 'device', detail: applied.error, inMemory: local().state === 'applied'});
      }
    }

    // saving-local → local-confirmed: the receipt must be in the device copy.
    if (local().state !== 'applied') {
      return mode === 'save'
        ? outcome(action, SAVE_STATES.uncertain, {reason: 'not-found-on-device'})
        : outcome(action, SAVE_STATES.localFailed, {reason: 'not-saved', notSaved: true});
    }
    progress(action, SAVE_STATES.localConfirmed);
    return reconcileShared(action);
  }

  function single(action, mode) {
    const id = action?.operationId;
    const key = id + ':' + mode;
    // Repeated taps on the same operation share one run instead of racing.
    for (const [existingKey, promise] of inflight) if (existingKey.startsWith(id + ':')) return promise;
    const promise = run(action, mode).catch(error => { console.error('Import save failed unexpectedly:', error?.stack || error); return outcome(action, SAVE_STATES.uncertain, {reason: 'unexpected', detail: error?.message}); })
      .finally(() => inflight.delete(key));
    inflight.set(key, promise);
    return promise;
  }

  return {
    save: action => single(action, 'save'),
    // Re-run only the shared half: the device copy is untouched.
    retrySync: action => single(action, 'reconcile'),
    // Reconcile an uncertain outcome: look at the device copy, then shared storage, and report what is true.
    verify: action => single(action, 'reconcile'),
    last: operationId => outcomes.get(operationId) ?? null,
    busy: () => inflight.size > 0,
  };
}

// Builds a saver for a host that keeps its workspace in a shared-workspace controller (production).
export function sharedWorkspaceAdapters({apply, flush, readLocal, shared, syncNow, blocked = () => null}) {
  return {
    async applyLocal(action) {
      // A device that has not yet chosen between its own copy and the shared one would lose this import when it joins.
      const reason = blocked();
      if (reason) return {status: 'rejected', reason, persisted: false};
      let result = {status: 'rejected', reason: 'roster-changed'};
      const written = await apply(previous => {
        const next = applyImportOperation(previous, action);
        result = {status: next.status, reason: next.reason};
        return next.workspace;
      });
      if (result.status === 'rejected') return result;
      if (written?.error) return {...result, persisted: false, error: written.error};
      // A retry finds the operation already in memory; make sure the device copy really holds it.
      if (result.status === 'duplicate' && flush) {
        try { await flush(); } catch (error) { return {...result, persisted: false, error: error?.message || 'Device save failed.'}; }
      }
      return {...result, persisted: true};
    },
    readLocal, shared, syncNow,
  };
}

export {newOperationId};
