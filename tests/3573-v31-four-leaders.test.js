import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {sharedData} from '../roster-site/shared/workspace.js';
import {workspaceServer} from './support/workspaceServer.js';
import {plannerKey, plannerSlot, updateEventPlanner} from '../src/services/eventPlanner.js';
import {startEventAction} from '../src/services/eventLifecycle.js';
import {eventsOverview} from '../src/services/eventOverview.js';
import {applyAttendanceOperation} from '../src/services/eventAttendance.js';
import {readEventPrefs, saveEventPrefs} from '../src/services/eventPreferences.js';
import {DEFAULT_DURATION_MS, CLEARANCE_MS} from '../src/services/eventVisibility.js';

// Leader A: state coordinator (all alliances). B: HOT primary. C: HOT supporting. D: RKG/BAD organiser.
const START = Date.parse('2026-11-28T14:00:00Z');
const END = START + DEFAULT_DURATION_MS.canyon;
const DEADLINE = END + CLEARANCE_MS;
const HOUR = 3_600_000;
const wait = (ms = 0) => new Promise(done => setTimeout(done, ms));
const until = async (check, ms = 1500) => { const end = Date.now() + ms; while (Date.now() < end) { if (check()) return true; await wait(5); } return check(); };

function part(alliance, legion, pending, start = START) {
  const key = plannerKey('canyon', alliance, legion), occurrenceId = key + ':' + new Date(start).toISOString().slice(5, 10);
  const startAt = new Date(start).toISOString();
  const ids = Array.from({length: 6}, (_, i) => `${alliance.toLowerCase()}${legion}x${i}`);
  const players = ids.map((id, i) => ({id, fid: String(100000 + i + legion * 100 + alliance.charCodeAt(0)), username: id, alliance, notes: '', voice: false,
    plannerAttendance: {[occurrenceId]: {kind: 'canyon', alliance, legion, role: 'join', startAt, result: i < pending ? '' : 'attended', ...(i < pending ? {} : {markedAt: startAt})}}}));
  const plan = {occurrenceId, date: startAt.slice(0, 10), time: startAt.slice(11, 16), teamCount: 4,
    registrations: Object.fromEntries(ids.map(id => [id, 'join'])), registeredUnder: Object.fromEntries(ids.map(id => [id, alliance])),
    teams: Object.fromEntries(ids.map((id, i) => [id, ['Blue', 'Yellow', 'Green', 'Pink'][i % 4]])), assignments: {}};
  return {key, occurrenceId, players, plan};
}
const parts = [part('HOT', 1, 0), part('BAD', 1, 6), part('BAD', 2, 4, START + 86_400_000)];
const free = ['hotfree0', 'hotfree1'].map((id, i) => ({id, fid: String(900000 + i), username: id, alliance: 'HOT', notes: '', voice: false}));
const seed = () => sharedData({players: [...parts.flatMap(p => p.players), ...free], events: [], customRoles: [], settings: {stateId: '3573'}, talPlan: {records: {}, teams: []},
  foundry: {eventPlans: Object.fromEntries(parts.map(p => [p.key, p.plan]))}});

function leader(server) {
  let saved;
  const c = createSharedWorkspace({initial: sharedData({players: [], events: [], customRoles: [], settings: {stateId: '3573'}}),
    cache: {read: async () => saved, write: async v => { saved = structuredClone(v); }}, request: (...a) => server.request(...a)});
  server.onBell(revision => setTimeout(() => c.noteRevision(revision), 0));
  return c;
}
async function four() {
  const server = workspaceServer(seed());
  const [A, B, C, D] = [leader(server), leader(server), leader(server), leader(server)];
  for (const c of [A, B, C, D]) await c.initialize();
  return {server, A, B, C, D};
}
const rowFor = (c, now, alliance = '') => eventsOverview(c.getState().local, {alliance, now}).find(r => r.kind === 'canyon');
const follow = (c, now, alliance = '') => {
  const r = rowFor(c, now, alliance);
  return [...r.historicalTasks.map(t => t.alliance + t.legion), ...(r.current?.attention || []).filter(s => s.phase === 'attendance-pending').map(s => s.alliance + s.legion)].sort();
};
const pendingOf = (c, p) => c.getState().local.players.filter(x => x.plannerAttendance?.[p.occurrenceId]?.result === '').length;

test('four leaders: independent preferences, identical visibility from the same data', async () => {
  const {A, B, C, D} = await four();
  const now = START + 27 * HOUR;
  const store = (() => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}; })();
  saveEventPrefs(store, 'a', {alliance: ''}); saveEventPrefs(store, 'b', {alliance: 'HOT'}); saveEventPrefs(store, 'c', {alliance: 'HOT'}); saveEventPrefs(store, 'd', {alliance: 'BAD'});
  saveEventPrefs(store, 'c', {alliance: 'BAD'});
  assert.equal(readEventPrefs(store, 'b').alliance, 'HOT', 'C changing its view does not change B');
  assert.equal(readEventPrefs(store, 'd').alliance, 'BAD');
  const all = follow(A, now);
  for (const c of [B, C, D]) assert.deepEqual(follow(c, now), all, 'same data → same dashboard');
  assert.deepEqual(all, ['BAD1', 'BAD2']);
  assert.deepEqual(follow(B, now, 'HOT'), [], 'HOT is fully resolved: nothing to follow up');
  assert.deepEqual(follow(D, now, 'BAD'), ['BAD1', 'BAD2']);
});

test('four leaders: one leader resolving attendance removes the task for the others after sync', async () => {
  const {server, A, B, C, D} = await four();
  const now = START + 27 * HOUR, bad1 = parts[1];
  const ids = A.getState().local.players.filter(p => p.plannerAttendance?.[bad1.occurrenceId]?.result === '').map(p => p.id);
  await D.update(d => applyAttendanceOperation(d, {type: 'bulk', kind: 'canyon', alliance: 'BAD', legion: 1, occurrenceId: bad1.occurrenceId, operationId: 'op-1', playerIds: ids}, 'leader-d', now).workspace);
  assert.equal(await until(() => [A, B, C].every(c => pendingOf(c, bad1) === 0)), true, 'synced');
  for (const c of [A, B, C, D]) assert.deepEqual(follow(c, now), ['BAD2'], 'BAD1 cleared immediately, BAD2 independent');
  assert.equal(server.data.players.filter(p => p.plannerAttendance?.[bad1.occurrenceId]?.result === 'no-show').length, 0);
});

test('four leaders: expiry never mutates data and a reconnecting stale client cannot resurrect an expired task', async () => {
  const {server, A, B, D} = await four();
  const before = JSON.stringify(server.data), expired = DEADLINE + 25 * HOUR;
  for (const c of [A, B, D]) assert.deepEqual(follow(c, expired), [], 'cleared for everybody');
  assert.equal(JSON.stringify(server.data), before, 'viewing past the deadline writes nothing');
  server.offline = true;
  assert.deepEqual(follow(D, expired), [], 'an offline client agrees (data + clock only)');
  server.offline = false;
  await D.retry?.();
  assert.deepEqual(follow(D, expired), [], 'reconnect does not bring the tasks back');
  const stale = structuredClone(D.getState().local);
  assert.deepEqual(eventsOverview(stale, {now: expired}).find(r => r.kind === 'canyon').historicalTasks, [], 'an old snapshot shows the same');
  assert.equal(pendingOf(A, parts[1]), 6, 'pending stays pending after clearance');
});

test('four leaders: a historical correction stays possible after clearance and does not resurface the task', async () => {
  const {A, B} = await four();
  const expired = DEADLINE + 25 * HOUR, bad1 = parts[1];
  await A.update(d => updateEventPlanner(d, startEventAction(d.foundry, {kind: 'canyon', alliance: 'BAD', legion: 1, cycle: {date: '2026-12-12'}}), expired));
  await until(() => plannerSlot(B.getState().local.foundry, 'canyon', 'BAD', 1).occurrenceId !== bad1.occurrenceId);
  const target = A.getState().local.players.find(p => p.plannerAttendance?.[bad1.occurrenceId]?.result === '');
  await B.update(d => applyAttendanceOperation(d, {type: 'correct', playerId: target.id, occurrenceId: bad1.occurrenceId, kind: 'canyon', alliance: 'BAD', legion: 1, result: 'excused', reason: 'Confirmed by the legion captain', expectedEdit: '', operationId: 'fix-1'}, 'leader-b', expired, {name: 'Leader B'}).workspace);
  assert.equal(await until(() => A.getState().local.players.find(p => p.id === target.id).plannerAttendance[bad1.occurrenceId].result === 'excused'), true);
  const rec = A.getState().local.players.find(p => p.id === target.id).plannerAttendance[bad1.occurrenceId];
  assert.equal(rec.markedBy, 'leader-b', 'attributed'); assert.ok(rec.markedAt, 'timestamped');
  assert.deepEqual(follow(A, expired), [], 'still not on the dashboard');
});

test('four leaders: new events are independent of previous attendance; concurrency guards still hold', async () => {
  const {A, B, D} = await four();
  const now = END + 3 * HOUR;
  const open = (c, alliance, legion) => c.update(d => updateEventPlanner(d, startEventAction(d.foundry || {}, {kind: 'canyon', alliance, legion, cycle: {date: '2026-12-12'}}), now));
  await Promise.all([open(B, 'HOT', 2), open(D, 'BAD', 1)]);
  await until(() => plannerSlot(A.getState().local.foundry, 'canyon', 'BAD', 1).occurrenceId !== parts[1].occurrenceId);
  const fresh = plannerSlot(A.getState().local.foundry, 'canyon', 'BAD', 1);
  assert.notEqual(fresh.occurrenceId, parts[1].occurrenceId);
  assert.deepEqual(Object.keys(fresh.registrations || {}), [], 'nothing inherited from the unresolved event');
  assert.equal(pendingOf(A, parts[1]), 6, 'old attendance untouched');
  const id = plannerSlot(A.getState().local.foundry, 'canyon', 'HOT', 2).occurrenceId;
  await until(() => plannerSlot(D.getState().local.foundry, 'canyon', 'HOT', 2).occurrenceId === id);
  const reg = (c, pid) => c.update(d => updateEventPlanner(d, {kind: 'canyon', alliance: 'HOT', legion: 2, expectedOccurrenceId: id, roleChanges: [{id: pid, role: 'join', expectedRole: ''}]}, now));
  const settled = await Promise.allSettled([reg(A, 'hotfree0'), reg(D, 'hotfree1')]);
  assert.ok(settled.every(x => x.status === 'fulfilled'));
  await until(() => Object.keys(plannerSlot(B.getState().local.foundry, 'canyon', 'HOT', 2).registrations || {}).length === 2);
  assert.deepEqual(Object.keys(plannerSlot(B.getState().local.foundry, 'canyon', 'HOT', 2).registrations).sort(), ['hotfree0', 'hotfree1']);
});
