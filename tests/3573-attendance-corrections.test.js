import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAttendanceOperation} from '../src/services/eventAttendance.js';
import {indexLeadershipEvents, leadershipWatchlist} from '../src/services/eventLeadership.js';
import {attendanceHistory, attendanceSummary} from '../src/services/attendanceHistory.js';
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js';
import {commitAttendance} from '../roster-site/server/attendanceOperation.js';
import {plannerKey} from '../src/services/eventPlanner.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const key = plannerKey('canyon', 'HOT', 1);
const OLD = key + ':nov', CURRENT = key + ':dec';
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const ids = Array.from({length:30}, (_, index) => 'p' + index);
const mark = (index, status) => status ? {result:status, markedAt:'2026-11-28T16:00:00.000Z'} : {result:''};

function workspace() {
  const plan = id => ({occurrenceId:id, teamCount:4, registrations:{}, registeredUnder:{}, teams:{}, assignments:{}});
  const players = ids.map((id, index) => ({id, username:id, allianceTag:'HOT', plannerAttendance:{
    [OLD]:{kind:'canyon', alliance:'HOT', legion:1, role:index < 28 ? 'join' : 'sub', startAt:'2026-11-28T14:00:00.000Z', ...(index < 28 ? mark(index, index < 22 ? 'attended' : 'no-show') : {result:'', calledUp:false})},
    [CURRENT]:{kind:'canyon', alliance:'HOT', legion:1, role:index < 28 ? 'join' : 'sub', startAt:'2026-12-10T08:00:00.000Z', result:'', ...(index >= 28 ? {calledUp:false} : {})},
  }}));
  return {players, events:[], customRoles:[], settings:{}, foundry:{eventArchives:{[OLD]:{kind:'canyon', alliance:'HOT', legion:1, archivedAt:'2026-12-01T00:00:00.000Z', plan:{...plan(OLD), date:'2026-11-28', time:'14:00'}}},
    eventPlans:{[key]:{...plan(CURRENT), date:'2026-12-10', time:'08:00'}}}};
}
const base = {kind:'canyon', alliance:'HOT', legion:1};
const record = (w, id, occ = OLD) => w.players.find(p => p.id === id).plannerAttendance[occ];

test('a recorded result on a previous event is read-only to ordinary edits; unrecorded attendance can still be finished', () => {
  const w = workspace();
  assert.throws(() => applyAttendanceOperation(w, {...base, occurrenceId:OLD, operationId:uid(1), type:'individual', playerId:'p25', expectedEdit:record(w, 'p25').markedAt, result:'attended'}, 'principal-a', NOW), /read-only/);
  // p0..p27 are recorded; a pending combatant on a previous event can still be completed normally.
  const open = structuredClone(w);
  open.players[3].plannerAttendance[OLD] = {...open.players[3].plannerAttendance[OLD], result:'', markedAt:undefined};
  const done = applyAttendanceOperation(open, {...base, occurrenceId:OLD, operationId:uid(90), type:'individual', playerId:'p3', expectedEdit:'', result:'attended'}, 'principal-a', NOW).workspace;
  assert.equal(record(done, 'p3').result, 'attended');
  assert.equal(record(done, 'p3').corrections, undefined, 'finishing attendance is not a correction');
});

test('a correction names the player and event, preserves the original, records who/when/why and recalculates reliability', () => {
  const w = workspace();
  const before = indexLeadershipEvents(w, NOW).find(event => event.occurrenceId === OLD).metrics;
  assert.deepEqual([before.attended, before.noShows, before.rate], [22, 6, 79]);
  const {workspace: next, changed} = applyAttendanceOperation(w, {...base, occurrenceId:OLD, operationId:uid(2), type:'correct', playerId:'p25', expectedEdit:record(w, 'p25').markedAt, result:'attended', reason:'Was on the call but registered late'}, 'principal-a', NOW, {name:'Leader B'});
  assert.equal(changed, 1);
  const fixed = record(next, 'p25');
  assert.equal(fixed.result, 'attended');
  assert.deepEqual(fixed.original, {result:'no-show'}, 'the original value is preserved');
  assert.equal(fixed.corrections.length, 1);
  assert.deepEqual({...fixed.corrections[0]}, {operationId:uid(2), at:new Date(NOW).toISOString(), by:'principal-a', byName:'Leader B', from:{result:'no-show'}, to:{result:'attended'}, reason:'Was on the call but registered late'});
  const after = indexLeadershipEvents(next, NOW).find(event => event.occurrenceId === OLD).metrics;
  assert.deepEqual([after.attended, after.noShows, after.rate], [23, 5, 82]);
  // The audit receipt names the player and the reason.
  assert.equal(next.foundry.attendanceOperations[uid(2)].playerId, 'p25');
  // The current event is untouched.
  assert.equal(record(next, 'p25', CURRENT).result, '');
  validateEventPlannerData(next);
  // Player-level reliability follows.
  const summary = attendanceSummary(attendanceHistory(next.players.find(p => p.id === 'p25').plannerAttendance)).canyon;
  assert.equal(summary.attended, 1);
  assert.equal(summary.noShows, 0);
});

test('a second correction keeps the very first original and the full trail', () => {
  let w = workspace();
  const run = (n, result, reason) => { w = applyAttendanceOperation(w, {...base, occurrenceId:OLD, operationId:uid(n), type:'correct', playerId:'p25', expectedEdit:record(w, 'p25').attendanceEdit || record(w, 'p25').markedAt, result, reason}, 'principal-a', NOW).workspace; };
  run(3, 'excused', 'Approved leave was filed');
  run(4, 'attended', 'Leave was withdrawn, attended');
  const fixed = record(w, 'p25');
  assert.deepEqual(fixed.original, {result:'no-show'});
  assert.deepEqual(fixed.corrections.map(item => [item.from.result, item.to.result]), [['no-show', 'excused'], ['excused', 'attended']]);
});

test('corrections need a reason, an actor, the current record version and a real change; the current event is not corrected this way', () => {
  const w = workspace();
  const action = {...base, occurrenceId:OLD, operationId:uid(5), type:'correct', playerId:'p25', expectedEdit:record(w, 'p25').markedAt, result:'attended', reason:'Registered late on the call'};
  assert.throws(() => applyAttendanceOperation(w, {...action, reason:'  '}, 'a', NOW), /reason/);
  assert.throws(() => applyAttendanceOperation(w, {...action, reason:'short'}, 'a', NOW), /reason/);
  assert.throws(() => applyAttendanceOperation(w, action, '', NOW), /authorised/);
  assert.throws(() => applyAttendanceOperation(w, {...action, expectedEdit:'stale'}, 'a', NOW), /changed/);
  assert.throws(() => applyAttendanceOperation(w, {...action, result:'no-show'}, 'a', NOW), /already/);
  assert.throws(() => applyAttendanceOperation(w, {...action, occurrenceId:CURRENT}, 'a', NOW), /current event/);
  assert.throws(() => applyAttendanceOperation(w, {...action, result:'not-called'}, 'a', NOW), /not available/);
});

test('correcting a substitute to participated counts them as participating, not in the attendance denominator', () => {
  const w = workspace();
  const before = indexLeadershipEvents(w, NOW).find(event => event.occurrenceId === OLD).metrics;
  const {workspace: next} = applyAttendanceOperation(w, {...base, occurrenceId:OLD, operationId:uid(6), type:'correct', playerId:'p28', expectedEdit:'', result:'attended', reason:'Called up on the day, played'}, 'a', NOW);
  const after = indexLeadershipEvents(next, NOW).find(event => event.occurrenceId === OLD).metrics;
  assert.equal(after.participated, before.participated + 1);
  assert.equal(after.sample, before.sample, 'the combatant rate denominator does not change');
  assert.equal(after.rate, before.rate);
});

test('the same correction replayed is idempotent', () => {
  const w = workspace();
  const action = {...base, occurrenceId:OLD, operationId:uid(7), type:'correct', playerId:'p25', expectedEdit:record(w, 'p25').markedAt, result:'attended', reason:'Registered late on the call'};
  const once = applyAttendanceOperation(w, action, 'a', NOW);
  const twice = applyAttendanceOperation(once.workspace, action, 'a', NOW);
  assert.equal(twice.workspace, once.workspace);
  assert.throws(() => applyAttendanceOperation(once.workspace, action, 'someone-else', NOW), /already used/);
});

test('the server path commits a correction with the organiser identity and verifies it', async () => {
  let stored = {revision:4, data:workspace()};
  const read = async () => structuredClone(stored);
  const commit = async ({revision, records, receipt, occurrence, operation}) => {
    if (revision !== stored.revision) return {conflict:true};
    stored = {revision:revision + 1, data:{...stored.data, players:stored.data.players.map(player => records[player.id] ? {...player, plannerAttendance:{...player.plannerAttendance, [occurrence]:records[player.id]}} : player),
      foundry:{...stored.data.foundry, attendanceOperations:{...stored.data.foundry.attendanceOperations, [operation]:receipt}}}};
    return {revision:stored.revision, receipt};
  };
  const result = await commitAttendance({...base, occurrenceId:OLD, operationId:uid(8), type:'correct', playerId:'p25', expectedEdit:record(stored.data, 'p25').markedAt, result:'excused', reason:'Approved leave was on file'}, 'principal-a', read, commit, {name:'Leader A', playerId:null});
  assert.equal(result.changed, 1);
  assert.equal(result.patch.records.p25.corrections[0].byName, 'Leader A');
  assert.equal(result.patch.receipt.reason, 'Approved leave was on file');
  validateEventPlannerData(stored.data);
});

test('bulk attendance only affects pending combatants and keeps another organiser\'s no-show and excused entries', () => {
  const w = workspace();
  // Leader B marked p0 no-show and p1 excused on the current event; subs stay not-called.
  let current = applyAttendanceOperation(w, {...base, occurrenceId:CURRENT, operationId:uid(9), type:'individual', playerId:'p0', expectedEdit:'', result:'no-show'}, 'leader-b', NOW).workspace;
  current = applyAttendanceOperation(current, {...base, occurrenceId:CURRENT, operationId:uid(10), type:'individual', playerId:'p1', expectedEdit:'', result:'excused'}, 'leader-b', NOW).workspace;
  const pending = current.players.filter(p => p.plannerAttendance[CURRENT].role === 'join' && !p.plannerAttendance[CURRENT].result).map(p => p.id);
  assert.equal(pending.length, 26);
  const bulk = applyAttendanceOperation(current, {...base, occurrenceId:CURRENT, operationId:uid(11), type:'bulk', playerIds:pending}, 'leader-a', NOW).workspace;
  assert.equal(record(bulk, 'p0', CURRENT).result, 'no-show');
  assert.equal(record(bulk, 'p1', CURRENT).result, 'excused');
  assert.equal(record(bulk, 'p2', CURRENT).result, 'attended');
  for (const sub of ['p28', 'p29']) {
    assert.equal(record(bulk, sub, CURRENT).result, '', 'substitutes are never bulk-marked');
    assert.equal(record(bulk, sub, CURRENT).calledUp, false);
  }
  // If Leader B resolves someone after Leader A reviewed the list, the bulk confirm is still safe.
  const stale = pending.filter(id => id !== 'p5');
  const resolved = applyAttendanceOperation(current, {...base, occurrenceId:CURRENT, operationId:uid(12), type:'individual', playerId:'p5', expectedEdit:'', result:'no-show'}, 'leader-b', NOW).workspace;
  const safe = applyAttendanceOperation(resolved, {...base, occurrenceId:CURRENT, operationId:uid(13), type:'bulk', playerIds:pending}, 'leader-a', NOW).workspace;
  assert.equal(record(safe, 'p5', CURRENT).result, 'no-show', 'a result entered after the review is never overwritten');
  assert.throws(() => applyAttendanceOperation(current, {...base, occurrenceId:CURRENT, operationId:uid(14), type:'bulk', playerIds:stale}, 'leader-a', NOW), /pending roster changed/);
});

test('reliability: excused combatants and participating substitutes stay out of the attendance-rate denominator', () => {
  const w = workspace();
  const rows = Object.values(w.players).map(player => player.plannerAttendance[OLD]);
  rows[0].result = 'excused';
  rows[28] = {...rows[28], calledUp:true, result:'attended'};
  const summary = attendanceSummary(attendanceHistory({x:rows[0], y:{...rows[1], startAt:'2026-11-29T14:00:00.000Z'}, z:{...rows[28], startAt:'2026-11-30T14:00:00.000Z'}})).canyon;
  assert.equal(summary.excused, 1);
  assert.equal(summary.sample, 1, 'only attended + no-show combatants are in the denominator');
  assert.equal(summary.participated, 1);
});
