// Import saver for hosts that keep the workspace in React state rather than in the shared-workspace controller:
// the sandbox preview pages and the "temporary planning" view.
//
//   sharedStore 'none'    - there is no shared store: a save is "Saved on this device" and says so.
//   sharedStore 'sandbox' - the preview acts as its own shared store, so the whole save path can be exercised.
//
// Preview pages may inject failures through globalThis.__3573ImportFaults ({mode, delayMs, device, conflict}). Nothing
// here is reachable from the production host, which uses the shared-workspace controller directly.
import {applyImportOperation} from '../../../src/services/importOperations.js';
import {createImportSaver} from './importSaver.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createSandboxSaver({getWorkspace, apply, sharedStore = 'none', timeouts}) {
  const faults = () => globalThis.__3573ImportFaults ?? {};
  const stats = globalThis.__3573ImportStats ??= {writes: 0, applied: 0};
  let sharedBase = null, revision = 0, issue = null, issueKind = null;

  const adapters = {
    async applyLocal(action) {
      const probe = applyImportOperation(getWorkspace(), action);
      if (probe.status !== 'applied') return {status: probe.status, reason: probe.reason, persisted: true};
      if (faults().device === 'fail') return {status: 'applied', persisted: false, error: 'This device is out of storage.'};
      await apply(action);
      const until = Date.now() + 1500;
      while (Date.now() < until && applyImportOperation(getWorkspace(), action).status === 'applied') await sleep(15);
      stats.applied++;
      return {status: 'applied', persisted: true};
    },
    readLocal: () => getWorkspace(),
    shared: () => ({
      available: sharedStore === 'sandbox', base: sharedBase, revision, conflicts: faults().conflict ? 1 : 0, issue, issueKind,
    }),
    async syncNow() {
      if (sharedStore !== 'sandbox') return;
      const fault = faults();
      if (fault.delayMs) await sleep(fault.delayMs);
      if (fault.mode === 'down') { issue = 'We couldn’t connect to the shared roster.'; issueKind = 'offline'; return; }
      if (fault.mode === 'quota') { issue = 'Saving changes is temporarily limited.'; issueKind = 'storage'; return; }
      const local = getWorkspace();
      const unshared = Object.keys(local.foundry?.importOperations ?? {}).some(id => !sharedBase?.foundry?.importOperations?.[id]);
      if (unshared || !sharedBase) { sharedBase = structuredClone(local); revision++; stats.writes++; }
      if (fault.mode === 'lose-response') { issue = 'The shared roster didn’t answer.'; issueKind = 'offline'; return; }
      issue = null; issueKind = null;
    },
  };
  return createImportSaver(adapters, {timeouts});
}
