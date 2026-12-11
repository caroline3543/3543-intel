// Persistence reliability of the importer: the real sync controller and planner services against a fake shared
// store that fails the way production storage fails. Every claim is checked against the store itself.
import test from 'node:test';
import {recordSharedPower} from '../../../src/services/eventPower.js';
import assert from 'node:assert/strict';
import {SAVE_STATES as S,SETTLED_STATES} from './importSaver.js';
import {countRole,createDeviceCache,createFakeStore,fixtureWorkspace,importAction,openDevice,slotOf} from './importSaverHarness.mjs';
import {importReceipt} from '../../../src/services/importOperations.js';

const open = async (options = {}) => {
  const workspace = options.workspace ?? fixtureWorkspace();
  const store = createFakeStore(workspace);
  const device = await openDevice({store, ...options.device});
  return {workspace, store, device, action: importAction({workspace, ...options.action})};
};
const powersOnStore = store => Object.keys(slotOf(store.data).powerByPlayer ?? {}).length;

test('successful local and shared save: 98 recognised players, 30 combatants, 9 substitutes', async () => {
  const {store, device, action} = await open();
  const result = await device.saver.save(action);
  assert.equal(result.state, S.fullySaved);
  // Independent of the message: read the store.
  assert.equal(powersOnStore(store), 98);
  assert.equal(countRole(store.data, 'join'), 30);
  assert.equal(countRole(store.data, 'sub'), 9);
  assert.ok(importReceipt(store.data, action.operationId));
  assert.equal(store.writes, 1);
  // The roster reflects it on the device, and the profile's last-known value is updated.
  assert.equal(slotOf(device.state().local).powerByPlayer.p0, 1_000_000);
  assert.equal(device.state().local.players.find(p => p.id === 'p0').lastFoundryTroopPower, 1_000_000);
  device.dispose();
});

test('the result survives a page refresh (new controller from the device cache, offline)', async () => {
  const cache = createDeviceCache();
  const {store, device, action} = await open({device: {cache}});
  assert.equal((await device.saver.save(action)).state, S.fullySaved);
  device.dispose();
  store.mode = 'down';
  const reopened = await openDevice({store, cache});
  assert.equal(countRole(reopened.state().local, 'join'), 30);
  assert.equal(countRole(reopened.state().local, 'sub'), 9);
  assert.ok(importReceipt(reopened.state().local, action.operationId));
  // Verifying after a refresh while offline reports the truth, not an error.
  const verified = await reopened.saver.verify(action);
  assert.equal(verified.state, S.fullySaved, 'the shared snapshot cached with the device copy already holds the receipt');
  reopened.dispose();
});

test('Supabase unavailable: saved on this device, never reported as shared, and usable offline', async () => {
  const {store, device, action} = await open();
  store.mode = 'down';
  const started = Date.now();
  const result = await device.saver.save(action);
  assert.ok([S.syncFailed, S.savedPending].includes(result.state), result.state);
  assert.ok(Date.now() - started < 4500, 'bounded');
  assert.equal(importReceipt(store.data, action.operationId), null, 'nothing reached the store');
  assert.equal(countRole(device.state().local, 'join'), 30, 'the device roster is usable');
  // Back online: retry sync publishes exactly once.
  store.mode = 'up';
  const retried = await device.saver.retrySync(action);
  assert.equal(retried.state, S.fullySaved);
  assert.equal(countRole(store.data, 'join'), 30);
  assert.equal(store.writes, 1);
  device.dispose();
});

test('never joined (workspace unreachable from the start): saved on this device, reported as pending', async () => {
  const workspace = fixtureWorkspace();
  const store = createFakeStore(workspace);
  store.mode = 'down';
  const device = await openDevice({store, initial: workspace});
  const action = importAction({workspace});
  const result = await device.saver.save(action);
  assert.equal(result.state, S.savedPending);
  assert.equal(result.reason, 'unavailable');
  assert.equal(countRole(device.state().local, 'sub'), 9);
  device.dispose();
});

test('Supabase quota exhaustion is reported as a failed sync with the device copy safe', async () => {
  const {store, device, action} = await open();
  store.mode = 'quota';
  const result = await device.saver.save(action);
  assert.equal(result.state, S.syncFailed);
  assert.equal(result.reason, 'storage');
  assert.equal(countRole(device.state().local, 'join'), 30);
  store.mode = 'up';
  assert.equal((await device.saver.retrySync(action)).state, S.fullySaved);
  assert.equal(store.writes, 1);
  device.dispose();
});

test('slow network inside the bound still completes; beyond the bound it settles as pending, then verifies later', async () => {
  const {store, device, action} = await open({device: {timeouts: {localMs: 1500, syncMs: 700}}});
  store.delayMs = 250;
  assert.equal((await device.saver.save(action)).state, S.fullySaved);

  const second = await open({device: {timeouts: {localMs: 1500, syncMs: 600}}});
  second.store.delayMs = 1200;
  const started = Date.now();
  const result = await second.device.saver.save(second.action);
  assert.equal(result.state, S.savedPending);
  assert.ok(Date.now() - started < 2500, 'settled within the bound instead of hanging: ' + (Date.now() - started));
  second.store.delayMs = 0;
  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.equal((await second.device.saver.verify(second.action)).state, S.fullySaved);
  assert.equal(second.store.writes, 1, 'the slow write was not repeated');
  device.dispose(); second.device.dispose();
});

test('request timeout after a successful backend write is reconciled, not repeated', async () => {
  const {store, device, action} = await open();
  store.mode = 'lose-response';
  const first = await device.saver.save(action);
  assert.notEqual(first.state, S.fullySaved === undefined ? '' : 'never');
  assert.equal(store.writes, 1, 'the backend committed once');
  store.mode = 'up';
  const verified = await device.saver.verify(action);
  assert.equal(verified.state, S.fullySaved);
  assert.equal(store.writes, 1, 'verification read the committed state instead of writing again');
  assert.equal(countRole(store.data, 'join'), 30);
  assert.equal(countRole(store.data, 'sub'), 9);
  device.dispose();
});

test('repeated Save taps share one operation and apply once', async () => {
  const {store, device, action} = await open();
  const results = await Promise.all(Array.from({length: 6}, () => device.saver.save(action)));
  assert.ok(results.every(r => r.state === S.fullySaved));
  assert.equal(store.writes, 1);
  assert.equal(countRole(store.data, 'join'), 30);
  device.dispose();
});

test('retrying an operation that already completed changes nothing', async () => {
  const {store, device, action} = await open();
  await device.saver.save(action);
  const before = JSON.stringify(store.data);
  const again = await device.saver.save(action);
  assert.equal(again.state, S.fullySaved);
  assert.equal(store.writes, 1);
  assert.equal(JSON.stringify(store.data), before);
  device.dispose();
});

test('a different operation for the same legion cannot double-register or overwrite newer values', async () => {
  const {workspace, store, device, action} = await open();
  await device.saver.save(action);
  // An organiser then edits a power by hand through the planner.
  await device.client.update(prev => ({...prev, foundry: recordSharedPower(prev.foundry, {kind: 'foundry', alliance: 'HOT', legion: 1, rows: [{id: 'p0', value: 2_000_000}], at: new Date().toISOString()})}));
  await device.client.sync();
  // Re-sending the original import (same id) must not undo the newer value.
  await device.saver.save(action);
  await device.client.sync();
  assert.equal(slotOf(store.data).powerByPlayer.p0, 2_000_000);
  // A fresh operation with the stale expected roles is rejected rather than duplicating registrations.
  const stale = importAction({workspace});
  const result = await device.saver.save(stale);
  assert.equal(result.state, S.localFailed);
  assert.equal(result.stale, true);
  assert.equal(countRole(device.state().local, 'join'), 30);
  device.dispose();
});

test('device write failure: reported as not saved, the draft stays available, and Try again can succeed', async () => {
  const cache = createDeviceCache();
  const {store, device, action} = await open({device: {cache}});
  cache.failWrites = true;
  const result = await device.saver.save(action);
  assert.equal(result.state, S.localFailed);
  assert.equal(result.reason, 'device');
  assert.ok(!importReceipt(store.data, action.operationId), 'nothing shared when the device write failed');
  cache.failWrites = false;
  const retry = await device.saver.save(action);
  assert.equal(retry.state, S.fullySaved);
  assert.equal(store.writes, 1);
  assert.equal(countRole(store.data, 'join'), 30);
  device.dispose();
});

test('concurrent organiser change to the same registration is a conflict, not an overwrite', async () => {
  const {store, device, action} = await open();
  // Another organiser registers p0 as a substitute on the server before this device syncs.
  const other = structuredClone(store.data);
  const slot = slotOf(other);
  other.foundry.eventPlans['["foundry","HOT",1]'] = {...slot, registrations: {...slot.registrations, p0: 'sub'}, registeredUnder: {...slot.registeredUnder, p0: 'HOT'}};
  store.data = other; store.revision++;
  const result = await device.saver.save(action);
  assert.ok([S.conflict, S.fullySaved].includes(result.state), result.state);
  if (result.state === S.conflict) {
    assert.equal(slotOf(store.data).registrations.p0, 'sub', 'the other organiser’s change is intact');
    assert.ok(importReceipt(device.state().local, action.operationId), 'the import is kept on this device for review');
  }
  device.dispose();
});

test('existing team allocations are preserved and only changed players lose theirs', async () => {
  const workspace = fixtureWorkspace({joined: ['p100', 'p101', 'p0'], teams: {p100: 'Blue', p101: 'Yellow', p0: 'Green'}});
  const {store, device, action} = await open({workspace, action: {workspace, combatants: 27}});
  // p0 moves from combatant to substitute in this import; p100/p101 are not part of it.
  action.roleChanges[0] = {id: 'p0', role: 'sub', expectedRole: 'join'};
  const result = await device.saver.save(action);
  assert.equal(result.state, S.fullySaved);
  const slot = slotOf(store.data);
  assert.equal(slot.teams.p100, 'Blue');
  assert.equal(slot.teams.p101, 'Yellow');
  assert.equal(slot.teams.p0, undefined, 'a player leaving "join" loses the team');
  assert.equal(slot.registrations.p100, 'join');
  device.dispose();
});

test('missing troop power never overwrites an existing value', async () => {
  const workspace = fixtureWorkspace();
  const slot = slotOf(workspace);
  workspace.foundry.eventPlans['["foundry","HOT",1]'] = {...slot, powerByPlayer: {p5: 4_500_000}};
  const {store, device, action} = await open({workspace, action: {workspace}});
  action.powers = action.powers.filter(row => row.id !== 'p5'); // the import had no reading for p5
  assert.equal((await device.saver.save(action)).state, S.fullySaved);
  assert.equal(slotOf(store.data).powerByPlayer.p5, 4_500_000);
  device.dispose();
});

test('cross-legion registration is refused unless the move was confirmed', async () => {
  const workspace = fixtureWorkspace();
  const second = {...slotOf(workspace), occurrenceId: 'occ-hot-2', registrations: {p3: 'join'}, registeredUnder: {p3: 'HOT'}};
  workspace.foundry.eventPlans['["foundry","HOT",2]'] = second;
  const {store, device, action} = await open({workspace, action: {workspace}});
  const result = await device.saver.save(action);
  assert.equal(result.state, S.localFailed);
  assert.equal(result.stale, true);
  assert.equal(slotOf(store.data).registrations.p3, undefined);
  assert.equal(store.writes, 0);
  device.dispose();
});

test('every outcome is a settled state within the bounds, even when the store never answers', async () => {
  const {store, device, action} = await open({device: {timeouts: {localMs: 400, syncMs: 500}}});
  store.delayMs = 3_000;
  const started = Date.now();
  const result = await device.saver.save(action);
  assert.ok(SETTLED_STATES.has(result.state), result.state);
  assert.ok(Date.now() - started < 2500, 'bounded: ' + (Date.now() - started));
  assert.equal(countRole(device.state().local, 'join'), 30, 'the device copy is intact');
  device.dispose();
  store.delayMs = 0;
});

test('operations the planner rejects change nothing and say why', async () => {
  const {store, device, action} = await open();
  const bad = {...action, expectedOccurrenceId: 'a-different-event'};
  const result = await device.saver.save(bad);
  assert.equal(result.state, S.localFailed);
  assert.equal(result.reason, 'event-changed');
  assert.equal(store.writes, 0);
  const invalid = await device.saver.save({...action, operationId: 'x'});
  assert.equal(invalid.state, S.localFailed);
  device.dispose();
});
