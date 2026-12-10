import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerKey, plannerSlot, updateEventPlanner} from '../src/services/eventPlanner.js';
import {resetEventAction, startEventAction, duplicatedPlan} from '../src/services/eventLifecycle.js';
import {allianceSummary, eventsOverview, nextEventDate, overviewAlliances, slotReadiness} from '../src/services/eventOverview.js';
import {indexLeadershipEvents} from '../src/services/eventLeadership.js';
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const DAY = 86_400_000;
const ids = Array.from({length:30}, (_, index) => 'p' + index);
const key = plannerKey('canyon', 'HOT', 1);
const iso = ms => new Date(ms).toISOString();

// HOT Legion 1 played Canyon Clash on 28 Nov 2026: 24 attended, 6 no-shows.
function hotNovember({pending = 0} = {}) {
  const occurrenceId = key + ':nov';
  const startAt = '2026-11-28T14:00:00.000Z';
  const registrations = Object.fromEntries(ids.map(id => [id, 'join']));
  const players = ids.map((id, index) => ({id, username:'Player ' + id, allianceTag:'HOT', lastCanyonClashTroopPower:1_500_000_000,
    plannerAttendance:{[occurrenceId]:{kind:'canyon', alliance:'HOT', legion:1, role:'join', startAt,
      result:index < pending ? '' : index < pending + 24 ? 'attended' : 'no-show', ...(index < pending ? {} : {markedAt:'2026-11-28T16:00:00.000Z'})}}}));
  return {players, events:[], customRoles:[], settings:{stateId:'3573'}, foundry:{eventPlans:{[key]:{occurrenceId, date:'2026-11-28', time:'14:00', teamCount:4,
    registrations, registeredUnder:Object.fromEntries(ids.map(id => [id, 'HOT'])), teams:Object.fromEntries(ids.map((id, index) => [id, ['Blue', 'Yellow', 'Green', 'Pink'][index % 4]])), assignments:{}}}}};
}
const RECENT = Date.parse('2026-12-01T12:00:00Z'); // inside the 168 h window of the 28 Nov battles
const hot = (workspace, now = NOW) => eventsOverview(workspace, {alliance:'HOT', now}).find(row => row.kind === 'canyon');

test('original defect: reset leaves an empty planner while the 80% history stays available', () => {
  const before = hotNovember();
  const [record] = indexLeadershipEvents(before, NOW).filter(event => event.kind === 'canyon');
  assert.deepEqual([record.metrics.attended, record.metrics.noShows, record.metrics.rate], [24, 6, 80]);

  const reset = updateEventPlanner(before, resetEventAction(before.foundry, {kind:'canyon', alliance:'HOT', legions:[1]}), NOW);
  const fresh = plannerSlot(reset.foundry, 'canyon', 'HOT', 1);
  assert.equal(Object.keys(fresh.registrations).length, 0, 'zero registered combatants and substitutes');
  assert.equal(Object.keys(fresh.teams).length, 0, 'empty teams');
  assert.equal(fresh.date, undefined, 'event schedule not set');
  assert.notEqual(fresh.occurrenceId, key + ':nov');

  // The dashboard: nothing planned, no stale tasks, history is a separate thing.
  const row = hot(reset);
  assert.equal(slotReadiness(reset, {kind:'canyon', alliance:'HOT', legion:1}, NOW).state, 'not-started');
  assert.equal(row.current, null);
  assert.equal(row.historicalTasks.length, 0, 'fully recorded attendance produces no historical task');

  // History is intact and still resolves to the same event, alliance and legion.
  const history = indexLeadershipEvents(reset, NOW).filter(event => event.occurrenceId === key + ':nov');
  assert.equal(history.length, 1);
  assert.deepEqual([history[0].alliance, history[0].legion, history[0].metrics.attended, history[0].metrics.noShows, history[0].metrics.rate], ['HOT', 1, 24, 6, 80]);
  assert.equal(history[0].current, false);
  validateEventPlannerData(reset);
});

test('unfinished historical attendance is its own dated task and never belongs to a new event', () => {
  const before = hotNovember({pending:3});
  const next = updateEventPlanner(before, startEventAction(before.foundry, {kind:'canyon', alliance:'HOT', legion:1, cycle:{date:'2026-12-12'}}), NOW);
  const row = hot(next, RECENT);
  assert.equal(row.historicalTasks.length, 1);
  assert.equal(row.historicalTasks[0].occurrenceId, key + ':nov');
  assert.equal(row.historicalTasks[0].issues[0].label, '3 combatants pending attendance');
  const created = plannerSlot(next.foundry, 'canyon', 'HOT', 1);
  assert.notEqual(created.occurrenceId, key + ':nov');
  const state = slotReadiness(next, {kind:'canyon', alliance:'HOT', legion:1}, NOW);
  assert.equal(state.state, 'not-started', 'the new draft inherits none of the old tasks');
  assert.equal(state.issues.length, 0);
});

test('readiness is computed from real requirements, not from counts', () => {
  let w = updateEventPlanner({players:ids.map(id => ({id, username:id, allianceTag:'HOT', lastCanyonClashTroopPower:1e9})), events:[], customRoles:[], settings:{}, foundry:{}},
    startEventAction({}, {kind:'canyon', alliance:'HOT', legion:1, cycle:{date:'2026-12-12'}}), NOW);
  const state = () => slotReadiness(w, {kind:'canyon', alliance:'HOT', legion:1}, NOW);
  assert.equal(state().state, 'not-started');
  const occ = () => plannerSlot(w.foundry, 'canyon', 'HOT', 1).occurrenceId;
  w = updateEventPlanner(w, {kind:'canyon', alliance:'HOT', legion:1, expectedOccurrenceId:occ(), roleChanges:ids.slice(0, 30).map(id => ({id, role:'join', expectedRole:''}))}, NOW);
  // Thirty combatants but no schedule and no teams: planning, with both requirements named.
  assert.equal(state().state, 'planning');
  assert.deepEqual(state().issues.map(issue => issue.id), ['schedule', 'teams']);
  const plan = plannerSlot(w.foundry, 'canyon', 'HOT', 1);
  const teams = Object.fromEntries(ids.map((id, index) => [id, ['Blue', 'Yellow', 'Green', 'Pink'][index % 4]]));
  w = updateEventPlanner(w, {kind:'canyon', alliance:'HOT', legion:1, expectedOccurrenceId:occ(), plan:{...plan, teams, date:'2026-12-12', time:'14:00'}}, NOW);
  assert.equal(state().state, 'ready');
  assert.deepEqual(state().issues, []);
  // One unteamed combatant is enough to drop out of ready.
  const partial = structuredClone(w);
  delete partial.foundry.eventPlans[key].teams.p0;
  assert.equal(slotReadiness(partial, {kind:'canyon', alliance:'HOT', legion:1}, NOW).issues[0].label, '1 combatant without a team');
});

test('legions are independent: one completed, one still planning, one not started', () => {
  const w = hotNovember({pending:0});
  const l2 = plannerKey('canyon', 'HOT', 2);
  w.foundry.eventPlans[l2] = {occurrenceId:l2 + ':x', teamCount:4, registrations:{p0:'join'}, registeredUnder:{p0:'HOT'}, teams:{}, assignments:{}};
  const row = hot(w, RECENT);
  const [one, two] = ['1', '2'].map(n => row.slots.find(slot => slot.legion === Number(n)));
  assert.equal(one.state, 'completed');
  assert.equal(one.phase, 'completed');
  assert.equal(two.state, 'planning');
  assert.equal(allianceSummary(row.slots).label, '1/2 ready');
});

test('attendance phases: battle completed, then attendance pending, then completed', () => {
  const w = hotNovember({pending:2});
  const at = ms => slotReadiness(w, {kind:'canyon', alliance:'HOT', legion:1}, ms);
  const start = Date.parse('2026-11-28T14:00:00Z');
  assert.equal(at(start + 1000).phase, 'battle-completed', 'attendance is not actionable until one hour after the start');
  assert.deepEqual(at(start + 1000).issues, [], 'no outstanding attendance task before it is actionable');
  assert.equal(at(start + 3_600_000).phase, 'attendance-pending');
  assert.equal(at(start + 3_600_000).issues[0].label, '2 combatants pending attendance');
});

test('the alliance list comes from the authoritative configuration, not a hardcoded menu', () => {
  const tags = overviewAlliances({players:[{allianceTag:'HOT'}, {allianceTag:'NEW1'}, {allianceTag:'Unassigned'}], foundry:{}});
  assert.deepEqual(tags.slice(0, 5), ['ARC', 'HOT', 'BAD', 'WAR', 'LUN']);
  assert.ok(tags.includes('NEW1'));
});

test('copying a roster never confirms availability: copied players are under review until confirmed', () => {
  const w = hotNovember();
  // The November event is history after a reset of a started plan.
  const reset = updateEventPlanner(w, resetEventAction(w.foundry, {kind:'canyon', alliance:'HOT', legions:[1]}), NOW);
  w.players[0].allianceTag = 'ARC'; // moved alliance
  delete w.players[1].lastCanyonClashTroopPower; // no troop info
  const source = key + ':nov';
  const archived = reset.foundry.eventArchives[source];
  assert.ok(archived);
  reset.players = w.players.map(player => ({...player, plannerAttendance:reset.players.find(p => p.id === player.id).plannerAttendance}));
  const copy = duplicatedPlan(reset, {kind:'canyon', alliance:'HOT', legion:1, occurrenceId:key + ':new', sourceOccurrenceId:source, include:{roster:true, roles:true, teams:true}});
  assert.equal(Object.keys(copy.plan.review).length, 30, 'every copied registration needs confirming');
  assert.deepEqual(copy.plan.review.p0, ['unconfirmed', 'alliance-changed']);
  assert.deepEqual(copy.plan.review.p1, ['unconfirmed', 'no-troop-info']);
  for (const never of ['attendance', 'noShows', 'tasks', 'completion']) assert.equal(copy.plan[never], undefined);
  assert.equal(copy.plan.copiedFrom, source);
  assert.notEqual(copy.plan.occurrenceId, source);
});

test('confirming review flags makes a copied planner ready; changing a role confirms that player', () => {
  const w = hotNovember();
  const reset = updateEventPlanner(w, resetEventAction(w.foundry, {kind:'canyon', alliance:'HOT', legions:[1]}), NOW);
  const copied = updateEventPlanner(reset, startEventAction(reset.foundry, {kind:'canyon', alliance:'HOT', legion:1, cycle:{date:'2026-12-12'},
    duplicate:{sourceOccurrenceId:key + ':nov', include:{roster:true, roles:true, teams:true, time:true}}}), NOW);
  const slot = () => plannerSlot(copied.foundry, 'canyon', 'HOT', 1);
  assert.equal(Object.keys(slot().review).length, 30);
  const state = target => slotReadiness(target, {kind:'canyon', alliance:'HOT', legion:1}, NOW);
  assert.equal(state(copied).state, 'planning');
  assert.ok(state(copied).issues.some(issue => issue.id === 'review'));
  const one = updateEventPlanner(copied, {kind:'canyon', alliance:'HOT', legion:1, expectedOccurrenceId:slot().occurrenceId, confirmReview:['p0']}, NOW);
  assert.equal(Object.keys(plannerSlot(one.foundry, 'canyon', 'HOT', 1).review).length, 29);
  const all = updateEventPlanner(one, {kind:'canyon', alliance:'HOT', legion:1, expectedOccurrenceId:slot().occurrenceId, confirmReview:'all'}, NOW);
  assert.equal(plannerSlot(all.foundry, 'canyon', 'HOT', 1).review, undefined);
  // A stale plan identity cannot confirm anything.
  assert.equal(updateEventPlanner(copied, {kind:'canyon', alliance:'HOT', legion:1, expectedOccurrenceId:'other', confirmReview:'all'}, NOW), copied);
  validateEventPlannerData(all);
});

test('the next event starting point is a future Saturday that is not already a cycle', () => {
  assert.equal(nextEventDate(NOW), '2026-12-12');
  assert.equal(nextEventDate(NOW, {eventCycles:{x:{id:'x', kind:'canyon', date:'2026-12-12'}}}, 'canyon'), '2026-12-19');
});
