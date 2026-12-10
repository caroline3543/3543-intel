import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerKey, plannerSlot, updateEventPlanner} from '../src/services/eventPlanner.js';
import {DUPLICATE_OPTIONS, duplicatedPlan, eventLifecycle, previousEvents} from '../src/services/eventLifecycle.js';
import {activeLeadershipEvents, eventLeadershipState, groupLeadershipEvents, indexLeadershipEvents, leadershipWatchlist} from '../src/services/eventLeadership.js';
import {mergeEventWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const DAY = 86_400_000;
const iso = ms => new Date(ms).toISOString();
const ctx = (kind = 'foundry', alliance = 'ARC', legion = 1) => ({kind, alliance, legion, key:plannerKey(kind, alliance, legion)});
const ids = ['a', 'b', 'c', 'd', 'e'];

// A slot with a registered roster, teams and (optionally) attendance placeholders, starting `startOffset` ms from NOW.
function workspace({kind = 'foundry', alliance = 'ARC', legion = 1, startOffset, results = {}, occ = 'one', extra = {}} = {}) {
  const {key} = ctx(kind, alliance, legion);
  const occurrenceId = key + ':' + occ;
  const start = NOW + startOffset;
  const date = iso(start).slice(0, 10), time = iso(start).slice(11, 16);
  const startAt = iso(Date.parse(date + 'T' + time + ':00Z'));
  const registrations = {a:'join', b:'join', c:'join', d:'sub', e:'sub'};
  const players = ids.map(id => ({id, username:'P' + id, allianceTag:alliance, plannerAttendance:{
    [occurrenceId]:{kind, alliance, legion, role:registrations[id], result:results[id] || '', startAt, ...(results[id] ? {markedAt:iso(Date.parse(startAt) + 2 * 3_600_000)} : {}), ...(registrations[id] === 'sub' ? {calledUp:false} : {})}}}));
  // The helper fields are not enumerable so the fixture stays a valid workspace.
  return Object.defineProperties({players, events:[], customRoles:[], settings:{stateId:'3573'}, foundry:{eventPlans:{[key]:{
    occurrenceId, date, time, teamCount:3, teamNames:{Blue:'Rockets'}, shareInstructions:'Be early', registrations,
    registeredUnder:Object.fromEntries(ids.map(id => [id, alliance])), teams:{a:'Blue', b:'Blue', c:'Yellow'},
    assignments:{a:'Boiler'}, teamLocks:{a:true}, teamLeaders:{Blue:'a'}, powerByPlayer:{a:111}, attribution:{primaryOrganiser:{playerId:'a'}}, ...extra}}}},
    {occurrenceId:{value:occurrenceId}, startAt:{value:startAt}});
}
const resetAction = (c, w, next = 'next') => ({kind:c.kind, alliance:c.alliance, legion:c.legion,
  resetPlanner:{slots:[{legion:c.legion, expectedOccurrenceId:plannerSlot(w.foundry, c.kind, c.alliance, c.legion).occurrenceId, occurrenceId:c.key + ':' + next}]}});
const lifecycleAction = (c, w, type, next, extra = {}) => ({kind:c.kind, alliance:c.alliance, legion:c.legion,
  lifecycle:{type, expectedOccurrenceId:plannerSlot(w.foundry, c.kind, c.alliance, c.legion).occurrenceId, occurrenceId:c.key + ':' + next, ...extra}});
const attendance = (w, occurrence, id) => w.players.find(p => p.id === id).plannerAttendance?.[occurrence];

test('lifecycle stage is derived from the event instance', () => {
  const c = ctx();
  assert.equal(eventLifecycle(undefined), 'none');
  assert.equal(eventLifecycle(plannerSlot(null, c.kind, c.alliance, 1)), 'none');
  assert.equal(eventLifecycle({registrations:{}, lifecycle:'draft'}), 'draft');
  assert.equal(eventLifecycle({registrations:{a:'join'}, teams:{}}, {now:NOW}), 'planning');
  assert.equal(eventLifecycle({registrations:{}, teams:{}, time:'20:00'}, {now:NOW}), 'draft', 'a copied time alone is still a draft');
});

test('an event with every combatant on a team and a schedule is ready; once started it is completed; archived is history', () => {
  const c = ctx(), w = workspace({startOffset:DAY});
  assert.equal(eventLifecycle(w.foundry.eventPlans[c.key], {now:NOW}), 'ready');
  const started = workspace({startOffset:-DAY});
  assert.equal(eventLifecycle(started.foundry.eventPlans[c.key], {now:NOW}), 'completed');
  assert.equal(eventLifecycle(started.foundry.eventPlans[c.key], {now:NOW, archived:true}), 'archived');
  const unscheduled = {registrations:{a:'join'}, teams:{}, assignments:{}};
  assert.equal(eventLifecycle(unscheduled, {now:NOW}), 'planning');
});

test('resetting an unplayed draft clears planning state, tasks and unresolved attendance placeholders', () => {
  const c = ctx(), w = workspace({startOffset:DAY});
  const reset = updateEventPlanner(w, resetAction(c, w), NOW);
  const plan = reset.foundry.eventPlans[c.key];
  assert.equal(plan.occurrenceId, c.key + ':next');
  assert.deepEqual([plan.registrations, plan.registeredUnder, plan.teams, plan.assignments], [{}, {}, {}, {}]);
  assert.equal(plan.date, undefined);
  assert.equal(plan.powerByPlayer, undefined);
  assert.equal(plan.attribution, undefined);
  assert.equal(eventLifecycle(plan, {now:NOW}), 'none');
  for (const id of ids) assert.equal(attendance(reset, w.occurrenceId, id), undefined, 'placeholder for ' + id + ' voided');
  assert.equal(reset.foundry.eventArchives[w.occurrenceId].discarded, true);
  const events = indexLeadershipEvents(reset, NOW);
  assert.equal(events.some(event => event.occurrenceId === w.occurrenceId), false, 'a discarded event is not history');
  assert.deepEqual(events.flatMap(event => eventLeadershipState(event, NOW).tasks.filter(task => task.outstanding)), []);
  assert.deepEqual(activeLeadershipEvents(events, NOW), []);
});

test('resetting after the event was played archives it: attendance and reliability are intact', () => {
  const c = ctx(), w = workspace({startOffset:-3 * DAY, results:{a:'attended', b:'no-show', c:'attended', d:'attended'}});
  w.players[3].plannerAttendance[w.occurrenceId].calledUp = true;
  const before = JSON.stringify(w.players);
  const reset = updateEventPlanner(w, resetAction(c, w), NOW);
  assert.equal(JSON.stringify(reset.players), before, 'no player attendance changes');
  assert.equal(reset.foundry.eventArchives[w.occurrenceId].discarded, undefined);
  const [history] = indexLeadershipEvents(reset, NOW).filter(event => !event.current);
  assert.equal(history.lifecycle, 'archived');
  assert.deepEqual([history.metrics.attended, history.metrics.noShows, history.metrics.rate], [2, 1, 67]);
  assert.deepEqual(eventLeadershipState(history, NOW).tasks, [], 'archived events have no outstanding tasks');
  assert.deepEqual(activeLeadershipEvents(indexLeadershipEvents(reset, NOW), NOW), []);
  const groups = groupLeadershipEvents(indexLeadershipEvents(reset, NOW), event => event.alliance);
  assert.equal(groups[0].metrics.rate, 67);
});

test('archiving needs a started event with attendance open and preserves its history', () => {
  const c = ctx(), future = workspace({startOffset:DAY});
  assert.equal(updateEventPlanner(future, lifecycleAction(c, future, 'archive', 'n1'), NOW), future, 'cannot archive an event that has not started');
  const justStarted = workspace({startOffset:-30 * 60_000});
  assert.equal(updateEventPlanner(justStarted, lifecycleAction(c, justStarted, 'archive', 'n1'), NOW), justStarted, 'attendance opens an hour after start');
  const played = workspace({startOffset:-2 * DAY, results:{a:'attended', b:'attended', c:'no-show'}});
  const archived = updateEventPlanner(played, lifecycleAction(c, played, 'archive', 'n1'), NOW);
  assert.equal(archived.foundry.eventArchives[played.occurrenceId].reason, 'archived');
  assert.equal(archived.foundry.eventPlans[c.key].occurrenceId, c.key + ':n1');
  assert.equal(eventLifecycle(archived.foundry.eventPlans[c.key], {now:NOW}), 'none');
  assert.equal(JSON.stringify(archived.players), JSON.stringify(played.players));
  const stale = {...lifecycleAction(c, played, 'archive', 'n2'), lifecycle:{...lifecycleAction(c, played, 'archive', 'n2').lifecycle, expectedOccurrenceId:played.occurrenceId}};
  assert.equal(updateEventPlanner(archived, stale, NOW), archived, 'a stale instance id cannot be archived twice');
});

test('starting a new event creates a clean independent instance that does not inherit attendance', () => {
  const c = ctx(), played = workspace({startOffset:-2 * DAY, results:{a:'attended', b:'no-show', c:'attended'}});
  const next = updateEventPlanner(played, lifecycleAction(c, played, 'start', 'fresh'), NOW);
  const plan = next.foundry.eventPlans[c.key];
  assert.equal(plan.occurrenceId, c.key + ':fresh');
  assert.equal(plan.lifecycle, 'draft');
  assert.equal(eventLifecycle(plan, {now:NOW}), 'draft');
  assert.deepEqual([plan.registrations, plan.teams, plan.assignments, plan.teamNames, plan.date, plan.time], [{}, {}, {}, undefined, undefined, undefined]);
  for (const id of ids) assert.equal(attendance(next, plan.occurrenceId, id), undefined);
  assert.equal(next.foundry.eventArchives[played.occurrenceId].reason, 'replaced');
  // The previous result is untouched and still feeds reliability; the new event has no results at all.
  assert.equal(attendance(next, played.occurrenceId, 'b').result, 'no-show');
  const events = indexLeadershipEvents(next, NOW);
  const current = events.find(event => event.current);
  assert.deepEqual([current.rows.length, current.metrics.sample, current.metrics.noShows], [0, 0, 0]);
  assert.equal(events.find(event => !event.current).metrics.noShows, 1);
});

test('start new event is idempotent on a clean draft and refuses to replace an unplayed plan', () => {
  const c = ctx(), none = workspace({startOffset:DAY});
  const reset = updateEventPlanner(none, resetAction(c, none), NOW);
  const started = updateEventPlanner(reset, lifecycleAction(c, reset, 'start', 'fresh'), NOW);
  assert.equal(started.foundry.eventPlans[c.key].occurrenceId, c.key + ':fresh');
  const again = updateEventPlanner(started, lifecycleAction(c, started, 'start', 'other'), NOW);
  assert.equal(again, started, 'opening an existing clean draft creates no second instance');
  const planned = workspace({startOffset:DAY});
  assert.equal(updateEventPlanner(planned, lifecycleAction(c, planned, 'start', 'fresh'), NOW), planned, 'reset or play the current event first');
  assert.equal(updateEventPlanner(reset, {...lifecycleAction(c, reset, 'start', 'x'), lifecycle:{type:'start', expectedOccurrenceId:reset.foundry.eventPlans[c.key].occurrenceId, occurrenceId:'wrong-slot:1'}}, NOW), reset);
});

test('duplicating reuses selected planning choices only, never attendance, tasks, power, attribution or completion', () => {
  const c = ctx(), played = workspace({startOffset:-2 * DAY, results:{a:'attended', b:'no-show', c:'attended'}});
  const archived = updateEventPlanner(played, lifecycleAction(c, played, 'archive', 'blank'), NOW);
  const all = Object.fromEntries(DUPLICATE_OPTIONS.map(([id]) => [id, true]));
  const next = updateEventPlanner(archived, lifecycleAction(c, archived, 'start', 'copy', {duplicate:{sourceOccurrenceId:played.occurrenceId, include:all}}), NOW);
  const plan = next.foundry.eventPlans[c.key];
  assert.deepEqual(plan.registrations, {a:'join', b:'join', c:'join', d:'sub', e:'sub'});
  assert.deepEqual(plan.teams, {a:'Blue', b:'Blue', c:'Yellow'});
  assert.deepEqual([plan.teamNames, plan.teamCount, plan.timeHint, plan.shareInstructions], [{Blue:'Rockets'}, 3, played.foundry.eventPlans[c.key].time, 'Be early']);
  assert.equal(plan.date, undefined, 'the date is never copied');
  assert.equal(plan.time, undefined);
  for (const field of ['powerByPlayer', 'attribution', 'organiserAssignment', 'restoreVersion', 'imports']) assert.equal(plan[field], undefined, field);
  for (const id of ids) assert.equal(attendance(next, plan.occurrenceId, id), undefined);
  assert.equal(eventLifecycle(plan, {now:NOW}), 'planning');
  assert.equal(eventLeadershipState(indexLeadershipEvents(next, NOW).find(event => event.current), NOW).tasks.some(task => task.title === 'Attendance'), false);
});

test('selective duplication copies only the chosen options', () => {
  const c = ctx(), played = workspace({startOffset:-2 * DAY, results:{a:'attended'}});
  const archived = updateEventPlanner(played, lifecycleAction(c, played, 'archive', 'blank'), NOW);
  const copy = include => duplicatedPlan(archived, {...c, occurrenceId:c.key + ':c', sourceOccurrenceId:played.occurrenceId, include}).plan;
  assert.deepEqual(copy({}).registrations, {});
  assert.equal(copy({time:true}).timeHint, played.foundry.eventPlans[c.key].time);
  assert.equal(copy({time:true}).time, undefined, 'a time without a date is only a hint');
  assert.equal(copy({time:true}).teamNames, undefined);
  assert.deepEqual(copy({teamNames:true}).teamNames, {Blue:'Rockets'});
  assert.deepEqual(Object.keys(copy({roster:true}).registrations).sort(), ids, 'roster alone');
  assert.deepEqual(Object.values(copy({roster:true}).registrations), ['join', 'join', 'join', 'join', 'join'], 'without role selections everyone starts as a combatant');
  assert.deepEqual(copy({roster:true, roles:true}).registrations.d, 'sub');
  assert.deepEqual(copy({roster:true, roles:true}).teams, {}, 'teams not requested');
  assert.deepEqual(copy({teams:true}).teams, {}, 'teams need the roster and roles');
  assert.deepEqual(copy({roster:true, roles:true, teams:true}).teams, {a:'Blue', b:'Blue', c:'Yellow'});
  assert.equal(copy({settings:true}).shareInstructions, 'Be early');
  assert.equal(copy({roster:true, roles:true, teams:true}).assignments.a, 'Boiler');
  assert.equal(copy({roster:true, roles:true, teams:true}).teamLeaders.Blue, 'a');
  const valid = {...archived, foundry:{...archived.foundry, eventPlans:{[c.key]:copy({roster:true, roles:true, teams:true, teamNames:true, time:true, settings:true})}}};
  assert.doesNotThrow(() => validateEventPlannerData(valid, NOW));
});

test('duplication skips members who left or are already assigned to another legion', () => {
  const c = ctx(), played = workspace({startOffset:-2 * DAY, results:{a:'attended'}});
  const archived = updateEventPlanner(played, lifecycleAction(c, played, 'archive', 'blank'), NOW);
  archived.players[0].membershipStatus = 'transferred_out';
  const other = ctx('foundry', 'ARC', 2);
  archived.foundry.eventPlans[other.key] = {...plannerSlot(null, 'foundry', 'ARC', 2), registrations:{b:'join'}, registeredUnder:{b:'ARC'}};
  const {plan, skipped} = duplicatedPlan(archived, {...c, occurrenceId:c.key + ':c', sourceOccurrenceId:played.occurrenceId, include:{roster:true, roles:true}});
  assert.deepEqual(Object.keys(plan.registrations).sort(), ['c', 'd', 'e']);
  assert.deepEqual(skipped.map(row => row.id + ':' + row.reason).sort(), ['a:no longer a member', 'b:assigned to another legion']);
});

test('previous events list archived history only and never discarded plans', () => {
  const c = ctx(), played = workspace({startOffset:-2 * DAY, results:{a:'attended'}});
  const archived = updateEventPlanner(played, lifecycleAction(c, played, 'archive', 'p2'), NOW);
  const planned = {...archived, foundry:{...archived.foundry, eventPlans:{...archived.foundry.eventPlans, [c.key]:{...workspace({startOffset:DAY, occ:'p2'}).foundry.eventPlans[c.key]}}}};
  const discarded = updateEventPlanner(planned, resetAction(c, planned, 'p3'), NOW);
  assert.deepEqual(previousEvents(discarded, c.kind, c.alliance, 1).map(entry => entry.plan.occurrenceId), [played.occurrenceId]);
  assert.deepEqual(previousEvents(discarded, c.kind, c.alliance, 2), []);
});

test('alliances, legions and event types keep independent instances', () => {
  const a = ctx('foundry', 'ARC', 1), b = ctx('foundry', 'ARC', 2), c = ctx('foundry', 'HOT', 1), d = ctx('canyon', 'ARC', 1);
  let w = workspace({startOffset:DAY});
  for (const slot of [b, c, d]) w.foundry.eventPlans[slot.key] = {...plannerSlot(null, slot.kind, slot.alliance, slot.legion), occurrenceId:slot.key + ':x', registrations:{a:'join'}, registeredUnder:{a:slot.alliance}};
  w = updateEventPlanner(w, resetAction(a, w), NOW);
  assert.equal(eventLifecycle(w.foundry.eventPlans[a.key], {now:NOW}), 'none');
  for (const slot of [b, c, d]) assert.equal(w.foundry.eventPlans[slot.key].registrations.a, 'join', slot.key);
  w = updateEventPlanner(w, lifecycleAction(b, w, 'start', 'y'), NOW);
  assert.equal(w.foundry.eventPlans[b.key].occurrenceId, b.key + ':x', 'a planned legion is not replaced by starting another');
  assert.equal(w.foundry.eventPlans[c.key].registrations.a, 'join');
});

test('a reset slot is not an outstanding task but a started one with pending attendance still is', () => {
  const c = ctx(), played = workspace({startOffset:-2 * DAY, results:{a:'attended'}});
  const [event] = activeLeadershipEvents(indexLeadershipEvents(played, NOW), NOW);
  const tasks = eventLeadershipState(event, NOW).tasks.filter(task => task.outstanding && !task.optional);
  assert.deepEqual(tasks.map(task => task.title), ['Attendance']);
  const archived = updateEventPlanner(played, lifecycleAction(c, played, 'archive', 'n'), NOW);
  assert.deepEqual(indexLeadershipEvents(archived, NOW).flatMap(row => eventLeadershipState(row, NOW).tasks), []);
});

test('repeat no-show reliability is unchanged by reset, archive and new events', () => {
  const c = ctx();
  let w = workspace({startOffset:-9 * DAY, results:{a:'no-show', b:'attended'}});
  const metricsFor = ws => leadershipWatchlist(indexLeadershipEvents(ws, NOW), 'all', NOW).map(row => [row.id, row.metrics.noShows, row.metrics.attended]).sort();
  const before = metricsFor(w);
  w = updateEventPlanner(w, resetAction(c, w, 'r1'), NOW);
  assert.deepEqual(metricsFor(w), before);
  w = updateEventPlanner(w, lifecycleAction(c, w, 'start', 'r2'), NOW);
  assert.deepEqual(metricsFor(w), before);
});

// ---- synchronisation ------------------------------------------------------------------------------------

test('a stale device edit to a reset instance is not grafted into the new instance', () => {
  const c = ctx(), base = workspace({startOffset:DAY});
  const shared = updateEventPlanner(structuredClone(base), resetAction(c, base), NOW);
  const mine = structuredClone(base);
  mine.foundry.eventPlans[c.key].registrations.z = 'join';
  mine.foundry.eventPlans[c.key].registeredUnder.z = 'ARC';
  const {data, conflicts, superseded} = mergeEventWorkspace(base, mine, shared);
  assert.equal(conflicts.length, 0);
  assert.equal(data.foundry.eventPlans[c.key].occurrenceId, c.key + ':next');
  assert.deepEqual(data.foundry.eventPlans[c.key].registrations, {});
  assert.deepEqual(superseded.map(item => [item.occurrenceId, item.edited]), [[base.occurrenceId, true]]);
});

test('a stale device that added attendance placeholders for a discarded instance does not resurrect them', () => {
  const c = ctx(), base = workspace({startOffset:DAY});
  for (const player of base.players) delete player.plannerAttendance[base.occurrenceId];
  const shared = updateEventPlanner(structuredClone(base), resetAction(c, base), NOW);
  const mine = structuredClone(base);
  mine.players[0].plannerAttendance = {[base.occurrenceId]:{kind:'foundry', alliance:'ARC', legion:1, role:'join', startAt:base.startAt, result:''}};
  const {data} = mergeEventWorkspace(base, mine, shared);
  assert.equal(data.players[0].plannerAttendance?.[base.occurrenceId], undefined);
});

test('the device that reset wins over a stale copy whichever side the merge runs on', () => {
  const c = ctx(), base = workspace({startOffset:DAY});
  const reset = updateEventPlanner(structuredClone(base), resetAction(c, base), NOW);
  const staleEdit = structuredClone(base);
  staleEdit.foundry.eventPlans[c.key].teamNames = {Blue:'Stale'};
  const {data, conflicts} = mergeEventWorkspace(base, reset, staleEdit);
  assert.equal(conflicts.length, 0);
  assert.equal(data.foundry.eventPlans[c.key].occurrenceId, c.key + ':next');
  assert.equal(data.foundry.eventPlans[c.key].teamNames, undefined);
});

test('restoring an older device copy or portable import (no common base) cannot reopen an archived instance', () => {
  const c = ctx(), old = workspace({startOffset:-3 * DAY, results:{a:'attended', b:'no-show'}});
  const shared = updateEventPlanner(structuredClone(old), lifecycleAction(c, old, 'archive', 'n'), NOW);
  const {data, conflicts} = mergeEventWorkspace(null, old, shared);
  assert.equal(conflicts.length, 0);
  assert.equal(data.foundry.eventPlans[c.key].occurrenceId, c.key + ':n');
  assert.equal(attendance(data, old.occurrenceId, 'b').result, 'no-show', 'history is merged, not lost');
  assert.throws(() => validateEventPlannerData({...old, foundry:{...old.foundry, eventArchives:shared.foundry.eventArchives}}, NOW), /archived event cannot be reopened/);
});

test('two devices starting different new events for one slot is a genuine conflict, not a silent merge', () => {
  const c = ctx(), base = workspace({startOffset:-3 * DAY, results:{a:'attended'}});
  const left = updateEventPlanner(structuredClone(base), lifecycleAction(c, base, 'archive', 'left'), NOW);
  const right = updateEventPlanner(structuredClone(base), lifecycleAction(c, base, 'archive', 'right'), NOW);
  const {data, conflicts} = mergeEventWorkspace(base, left, right);
  assert.deepEqual(conflicts.map(item => item.path), [['foundry', 'eventPlans', c.key]]);
  assert.equal(data.foundry.eventPlans[c.key].occurrenceId, c.key + ':left');
});

test('ordinary concurrent edits to the same instance still merge field by field', () => {
  const c = ctx(), base = workspace({startOffset:DAY});
  const mine = structuredClone(base), shared = structuredClone(base);
  mine.foundry.eventPlans[c.key].teamNames = {Blue:'Mine'};
  shared.foundry.eventPlans[c.key].shareInstructions = 'Theirs';
  const {data, conflicts} = mergeEventWorkspace(base, mine, shared);
  assert.equal(conflicts.length, 0);
  assert.deepEqual([data.foundry.eventPlans[c.key].teamNames, data.foundry.eventPlans[c.key].shareInstructions], [{Blue:'Mine'}, 'Theirs']);
});

test('lifecycle results satisfy the server validator and reject an unknown lifecycle marker', () => {
  const c = ctx(), played = workspace({startOffset:-2 * DAY, results:{a:'attended'}});
  const started = updateEventPlanner(played, lifecycleAction(c, played, 'start', 'fresh'), NOW);
  assert.doesNotThrow(() => validateEventPlannerData(started, NOW));
  const bad = structuredClone(started);
  bad.foundry.eventPlans[c.key].lifecycle = 'ready';
  assert.throws(() => validateEventPlannerData(bad, NOW), /Invalid event lifecycle/);
});
