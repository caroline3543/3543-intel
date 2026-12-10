import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerKey, plannerSlot, updateEventPlanner} from '../src/services/eventPlanner.js';
import {eventLifecycle, resetEventAction, startEventAction} from '../src/services/eventLifecycle.js';
import {cycleKey, dedupeEventCycles, findCycleByKey, planCycleKey, validateEventCycles} from '../src/services/eventCycles.js';
import {mergeEventWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const DATE = '2026-12-12';
const players = ['a', 'b', 'c', 'd'].map(id => ({id, username:'P' + id, allianceTag:'HOT', lastCanyonClashTroopPower:1_500_000_000}));
const empty = () => ({players:structuredClone(players), events:[], customRoles:[], settings:{stateId:'3573'}, foundry:{}});
const start = (w, alliance, legion, extra = {}) => updateEventPlanner(w, startEventAction(w.foundry, {kind:'canyon', alliance, legion, cycle:{date:DATE}, ...extra}), NOW);
const slot = (w, alliance, legion) => plannerSlot(w.foundry, 'canyon', alliance, legion);

test('starting a cycle creates one shared cycle and independent planners for each alliance and legion', () => {
  let w = start(empty(), 'HOT', 1);
  w = start(w, 'HOT', 2);
  w = start(w, 'RKG', 1);
  const cycles = Object.values(w.foundry.eventCycles);
  assert.equal(cycles.length, 1, 'three planners, one cycle');
  assert.deepEqual([slot(w, 'HOT', 1).cycleId, slot(w, 'HOT', 2).cycleId, slot(w, 'RKG', 1).cycleId], Array(3).fill(cycles[0].id));
  assert.equal(new Set([slot(w, 'HOT', 1), slot(w, 'HOT', 2), slot(w, 'RKG', 1)].map(plan => plan.occurrenceId)).size, 3);
  assert.notEqual(cycles[0].id, cycleKey('canyon', DATE), 'identity is not derived from the date');
  validateEventCycles(w.foundry);
});

test('starting the same cycle again for the same alliance and legion is idempotent', () => {
  const once = start(empty(), 'HOT', 1);
  const twice = start(once, 'HOT', 1);
  assert.equal(twice, once);
  assert.equal(Object.keys(twice.foundry.eventCycles).length, 1);
});

test('legions of one cycle keep their own start time', () => {
  let w = start(start(empty(), 'HOT', 1), 'HOT', 2);
  const set = (legion, time) => updateEventPlanner(w, {kind:'canyon', alliance:'HOT', legion, expectedOccurrenceId:slot(w, 'HOT', legion).occurrenceId, plan:{...slot(w, 'HOT', legion), date:DATE, time}}, NOW);
  w = set(1, '14:00');
  w = set(2, '19:30');
  assert.equal(slot(w, 'HOT', 1).time, '14:00');
  assert.equal(slot(w, 'HOT', 2).time, '19:30');
  assert.equal(slot(w, 'HOT', 1).cycleId, slot(w, 'HOT', 2).cycleId);
});

test('two organisers creating the same cycle at once end up with one cycle and one planner per slot', () => {
  const base = empty();
  const a = start(base, 'HOT', 1), b = start(base, 'HOT', 1);
  assert.equal(Object.keys(a.foundry.eventCycles).length, 1);
  assert.notEqual(Object.keys(a.foundry.eventCycles)[0], Object.keys(b.foundry.eventCycles)[0], 'each device minted its own id');
  const merged = mergeEventWorkspace(base, a, b);
  assert.equal(merged.conflicts.length, 0, 'identical clean drafts do not raise a conflict');
  assert.equal(Object.keys(merged.data.foundry.eventCycles).length, 1);
  const kept = slot(merged.data, 'HOT', 1);
  assert.equal(merged.data.foundry.eventCycles[kept.cycleId].date, DATE);
  validateEventPlannerData(merged.data);
  // Every device resolves to the same winner, whichever side merges.
  const reverse = mergeEventWorkspace(base, b, a);
  assert.equal(slot(reverse.data, 'HOT', 1).occurrenceId, kept.occurrenceId);
  assert.equal(slot(reverse.data, 'HOT', 1).cycleId, kept.cycleId);
});

test('concurrent creation by different legions of one cycle merges without losing either planner', () => {
  const base = empty();
  const merged = mergeEventWorkspace(base, start(base, 'HOT', 1), start(base, 'RKG', 1));
  assert.equal(merged.conflicts.length, 0);
  assert.equal(Object.keys(merged.data.foundry.eventCycles).length, 1);
  assert.equal(slot(merged.data, 'HOT', 1).cycleId, slot(merged.data, 'RKG', 1).cycleId);
  validateEventPlannerData(merged.data);
});

test('dedupeEventCycles keeps the lowest id and re-points planners and archives', () => {
  const data = {foundry:{eventCycles:{'cycle:canyon:b':{id:'cycle:canyon:b', kind:'canyon', date:DATE, ordinal:1}, 'cycle:canyon:a':{id:'cycle:canyon:a', kind:'canyon', date:DATE, ordinal:1}},
    eventPlans:{x:{cycleId:'cycle:canyon:b'}}, eventArchives:{y:{plan:{cycleId:'cycle:canyon:b'}}}}};
  const {data:out, merged} = dedupeEventCycles(data);
  assert.deepEqual(Object.keys(out.foundry.eventCycles), ['cycle:canyon:a']);
  assert.equal(out.foundry.eventPlans.x.cycleId, 'cycle:canyon:a');
  assert.equal(out.foundry.eventArchives.y.plan.cycleId, 'cycle:canyon:a');
  assert.deepEqual(merged, [{from:'cycle:canyon:b', to:'cycle:canyon:a'}]);
});

test('a second legitimate occurrence on the same day uses its own ordinal', () => {
  let w = start(empty(), 'HOT', 1);
  w = updateEventPlanner(w, startEventAction(w.foundry, {kind:'canyon', alliance:'HOT', legion:2, cycle:{date:DATE, ordinal:2}}), NOW);
  assert.equal(Object.keys(w.foundry.eventCycles).length, 2);
  assert.ok(findCycleByKey(w.foundry, 'canyon', DATE, 2));
  assert.notEqual(slot(w, 'HOT', 1).cycleId, slot(w, 'HOT', 2).cycleId);
});

test('resetting a draft keeps it in its cycle; the discarded draft does not count as a second planner', () => {
  let w = start(empty(), 'HOT', 1);
  const cycleId = slot(w, 'HOT', 1).cycleId;
  w = updateEventPlanner(w, {kind:'canyon', alliance:'HOT', legion:1, roleChanges:[{id:'a', role:'join', expectedRole:''}], expectedOccurrenceId:slot(w, 'HOT', 1).occurrenceId}, NOW);
  assert.equal(slot(w, 'HOT', 1).registrations.a, 'join');
  w = updateEventPlanner(w, resetEventAction(w.foundry, {kind:'canyon', alliance:'HOT', legions:[1]}), NOW);
  assert.equal(slot(w, 'HOT', 1).cycleId, cycleId);
  assert.equal(Object.keys(slot(w, 'HOT', 1).registrations).length, 0);
  validateEventPlannerData(w);
});

test('a cycle whose planner already took place cannot get a second planner for that slot', () => {
  const past = Date.parse('2026-11-28T00:00:00Z');
  let w = updateEventPlanner(empty(), startEventAction(empty().foundry, {kind:'canyon', alliance:'HOT', legion:1, cycle:{date:'2026-11-28'}}), past - 5 * 86_400_000);
  const id = slot(w, 'HOT', 1).occurrenceId;
  w = updateEventPlanner(w, {kind:'canyon', alliance:'HOT', legion:1, expectedOccurrenceId:id, plan:{...slot(w, 'HOT', 1), date:'2026-11-28', time:'14:00'}}, past - 86_400_000);
  w = updateEventPlanner(w, {kind:'canyon', alliance:'HOT', legion:1, expectedOccurrenceId:id, roleChanges:[{id:'a', role:'join', expectedRole:''}]}, past - 86_400_000);
  // Battle took place; attendance open; start the next cycle in the slot.
  const next = updateEventPlanner(w, startEventAction(w.foundry, {kind:'canyon', alliance:'HOT', legion:1, cycle:{date:'2026-12-12'}}), NOW);
  assert.notEqual(slot(next, 'HOT', 1).occurrenceId, id);
  assert.ok(next.foundry.eventArchives[id], 'previous event is preserved under its own identity');
  assert.equal(next.foundry.eventArchives[id].plan.cycleId, slot(w, 'HOT', 1).cycleId);
  assert.notEqual(slot(next, 'HOT', 1).cycleId, slot(w, 'HOT', 1).cycleId);
  // Replaying the old cycle in that slot is refused.
  const again = updateEventPlanner(next, startEventAction(next.foundry, {kind:'canyon', alliance:'HOT', legion:1, cycle:{date:'2026-11-28'}}), NOW);
  assert.equal(slot(again, 'HOT', 1).occurrenceId, slot(next, 'HOT', 1).occurrenceId);
});

test('legacy planners without a cycle are grouped by their own date and nothing needs migrating', () => {
  const plan = {date:DATE, time:'14:00'};
  assert.equal(planCycleKey({}, 'canyon', plan), cycleKey('canyon', DATE, 1));
  assert.equal(planCycleKey({}, 'canyon', {}), null);
});

test('server validation rejects duplicate cycles, unknown cycle references and duplicate planners in a cycle', () => {
  const ok = start(empty(), 'HOT', 1);
  validateEventPlannerData(ok);
  const [id] = Object.keys(ok.foundry.eventCycles);
  const duplicate = structuredClone(ok);
  duplicate.foundry.eventCycles['cycle:canyon:zzz'] = {id:'cycle:canyon:zzz', kind:'canyon', date:DATE, ordinal:1};
  assert.throws(() => validateEventPlannerData(duplicate), /Duplicate event cycle/);
  const unknown = structuredClone(ok);
  unknown.foundry.eventPlans[plannerKey('canyon', 'HOT', 1)].cycleId = 'cycle:canyon:nope';
  assert.throws(() => validateEventPlannerData(unknown), /unknown cycle/);
  const twice = structuredClone(ok);
  twice.foundry.eventArchives = {x:{kind:'canyon', alliance:'HOT', legion:1, plan:{occurrenceId:plannerKey('canyon', 'HOT', 1) + ':old', cycleId:id}}};
  assert.throws(() => validateEventPlannerData(twice), /Duplicate planner/);
});
