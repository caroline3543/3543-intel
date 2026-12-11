// Test harness: the real shared-workspace controller and the real planner services, talking to a fake shared
// store that can be made to fail in the ways production storage fails. Verification reads the fake store
// directly, never the saver's own report.
import {createSharedWorkspace} from '../sharedWorkspace.js';
import {plannerSlotWithPower} from '../../../src/services/eventPower.js';
import {createImportSaver,sharedWorkspaceAdapters} from './importSaver.js';
import {plannerKey,plannerSlot} from '../../../src/services/eventPlanner.js';
import {newOperationId} from '../../../src/services/importOperations.js';

export const KIND = 'foundry', ALLIANCE = 'HOT', LEGION = 1, OCCURRENCE = 'occ-hot-1';

export function fixtureWorkspace({players = 120, joined = [], teams = {}, extra = {}} = {}) {
  const list = Array.from({length: players}, (_, i) => ({id: 'p' + i, username: 'Player ' + i, allianceTag: ALLIANCE, membershipStatus: 'active', lastFoundryTroopPower: null}));
  const slot = {...plannerSlot(null, KIND, ALLIANCE, LEGION), occurrenceId: OCCURRENCE, date: '2026-12-13', time: '19:00',
    registrations: Object.fromEntries(joined.map(id => [id, 'join'])), registeredUnder: Object.fromEntries(joined.map(id => [id, ALLIANCE])),
    teams, assignments: Object.fromEntries(Object.keys(teams).map(id => [id, 'Boiler']))};
  return {players: list, events: [], customRoles: [], settings: {stateId: '3573'}, foundry: {eventPlans: {[plannerKey(KIND, ALLIANCE, LEGION)]: slot}}, ...extra};
}

// 98 recognised players: 30 combatants, 9 substitutes, 59 troop-power-only readings.
export function importAction({workspace, combatants = 30, subs = 9, recognised = 98, operationId = newOperationId(), startAt = 0} = {}) {
  const ids = Array.from({length: recognised}, (_, i) => 'p' + (startAt + i));
  const roleChanges = ids.slice(0, combatants + subs).map((id, i) => ({id, role: i < combatants ? 'join' : 'sub', expectedRole: workspace?.foundry?.eventPlans?.[plannerKey(KIND, ALLIANCE, LEGION)]?.registrations?.[id] || ''}));
  return {kind: KIND, alliance: ALLIANCE, legion: LEGION, expectedOccurrenceId: OCCURRENCE, screenshotImport: true, operationId,
    powers: ids.map((id, i) => ({id, value: 1_000_000 + i * 1000})), roleChanges};
}

export function createFakeStore(initial) {
  const store = {data: structuredClone(initial), revision: 1, updatedAt: new Date().toISOString(), writes: 0, reads: 0, attempts: 0,
    mode: 'up',         // up | down | quota | slow | lose-response | slow-then-up
    delayMs: 0, blockNext: null};
  async function maybeFail(kind) {
    store.attempts++;
    if (store.delayMs) await new Promise(resolve => setTimeout(resolve, store.delayMs).unref?.());
    if (store.mode === 'down') throw new TypeError('Failed to fetch');
    if (store.mode === 'quota') throw Object.assign(Error('Shared storage is temporarily restricted.'), {status: 402, code: 'storage_restricted', retryAfterMs: 0});
    return kind;
  }
  store.request = async (method, input) => {
    await maybeFail(method);
    if (method === 'GET') {
      store.reads++;
      if (input?.revision === store.revision) return {unchanged: true, revision: store.revision, updatedAt: store.updatedAt};
      return {data: structuredClone(store.data), revision: store.revision, updatedAt: store.updatedAt};
    }
    if (input.revision !== store.revision) return {conflict: true, data: structuredClone(store.data), revision: store.revision, updatedAt: store.updatedAt};
    store.data = structuredClone(input.data); store.revision++; store.updatedAt = new Date().toISOString(); store.writes++;
    if (store.mode === 'lose-response') throw Object.assign(Error('The operation was aborted.'), {name: 'TimeoutError'});
    return {data: structuredClone(store.data), revision: store.revision, updatedAt: store.updatedAt};
  };
  return store;
}

export function createDeviceCache() {
  const cache = {value: undefined, failWrites: false, writes: 0,
    async read() { return cache.value === undefined ? undefined : structuredClone(cache.value); },
    async write(value) { if (cache.failWrites) throw new Error('QuotaExceededError'); cache.value = structuredClone(value); cache.writes++; }};
  return cache;
}

export async function openDevice({store, cache = createDeviceCache(), timeouts = {localMs: 1500, syncMs: 3000}, initial} = {}) {
  const client = createSharedWorkspace({initial: initial ?? store.data, cache, request: store.request});
  await client.initialize();
  if (client.getState().mode === 'join') await client.join();
  const adapters = sharedWorkspaceAdapters({
    apply: value => client.update(value),
    flush: () => client.flush(),
    readLocal: () => client.inspect(state => state.local),
    shared: () => client.inspect(state => ({available: state.joined && state.mode === 'active', base: state.base, revision: state.revision, conflicts: state.conflicts.length, issue: state.issue, issueKind: state.issueKind ?? null})),
    syncNow: ms => client.syncAndWait({maxWaitMs: ms}),
  });
  const saver = createImportSaver(adapters, {timeouts});
  return {client, cache, saver, state: () => client.getState(), dispose: () => client.dispose()};
}

export const slotOf = workspace => plannerSlotWithPower(workspace.foundry, KIND, ALLIANCE, LEGION);
export const countRole = (workspace, role) => Object.values(slotOf(workspace).registrations).filter(value => value === role).length;
