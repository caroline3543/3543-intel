import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerKey, updateEventPlanner} from '../src/services/eventPlanner.js';
import {startEventAction} from '../src/services/eventLifecycle.js';
import {eventsOverview, slotReadiness} from '../src/services/eventOverview.js';
import {indexLeadershipEvents} from '../src/services/eventLeadership.js';
import {CLEARANCE_MS, DEFAULT_DURATION_MS, battleEnd, daysRemaining, followUpVisibility, nextVisibilityChange, remainingLabel} from '../src/services/eventVisibility.js';
import {applyAttendanceOperation} from '../src/services/eventAttendance.js';

const HOUR = 3_600_000;
const START = Date.parse('2026-11-28T14:00:00Z');
const END = START + DEFAULT_DURATION_MS.canyon;
const ids = Array.from({length:12}, (_, index) => 'p' + index);

// One alliance legion with a played battle. `results` is a per-index attendance result ('' = pending).
function played({alliance = 'BAD', legion = 1, start = START, pending = 4, extra = {}} = {}) {
  const key = plannerKey('canyon', alliance, legion), occurrenceId = key + ':' + new Date(start).toISOString().slice(5, 10);
  const startAt = new Date(start).toISOString();
  const date = startAt.slice(0, 10), time = startAt.slice(11, 16);
  const mine = ids.map(id => alliance.toLowerCase() + legion + id);
  const players = mine.map((id, index) => ({id, username:'P ' + id, allianceTag:alliance,
    plannerAttendance:{[occurrenceId]:{kind:'canyon', alliance, legion, role:'join', startAt, result:index < pending ? '' : 'attended', ...(index < pending ? {} : {markedAt:startAt})}}}));
  const plan = {occurrenceId, date, time, teamCount:4, registrations:Object.fromEntries(mine.map(id => [id, 'join'])), registeredUnder:Object.fromEntries(mine.map(id => [id, alliance])),
    teams:Object.fromEntries(mine.map((id, index) => [id, ['Blue', 'Yellow', 'Green', 'Pink'][index % 4]])), assignments:{}, ...extra};
  return {key, occurrenceId, players, plan};
}
function workspace(...parts) {
  return {players:parts.flatMap(part => part.players), events:[], customRoles:[], settings:{stateId:'3573'}, foundry:{eventPlans:Object.fromEntries(parts.map(part => [part.key, part.plan]))}};
}
const canyon = (ws, now, alliance = '') => eventsOverview(ws, {alliance, now}).find(row => row.kind === 'canyon');
// Every follow-up the dashboard can show: tasks of finished events plus attention items of the event in view.
const tasks = (ws, now, alliance = '') => {
  const row = canyon(ws, now, alliance);
  return [...row.historicalTasks.map(task => task.alliance + task.legion), ...(row.current?.attention || []).filter(slot => slot.phase === 'attendance-pending').map(slot => slot.alliance + slot.legion)];
};

test('policy: boundaries around the 168 hour deadline', () => {
  const at = ms => followUpVisibility({kind:'canyon', start:START, pending:4, now:ms});
  assert.equal(at(END - 1).visible, false, 'immediately before the battle ends');
  assert.equal(at(END - 1).reason, 'before-battle-end');
  assert.equal(at(END).visible, true, 'at the moment the battle ends');
  const deadline = END + CLEARANCE_MS;
  assert.equal(deadline - END, 168 * HOUR);
  assert.equal(at(deadline - 60_000).visible, true, '6 d 23 h 59 min after');
  assert.equal(at(deadline).visible, false, 'exactly 168 h after');
  assert.equal(at(deadline).reason, 'expired');
  assert.equal(at(deadline + 1).visible, false);
  assert.equal(at(deadline + 30 * 86_400_000).visible, false, 'more than seven days after');
});

test('policy: nothing pending clears immediately, before the deadline', () => {
  assert.equal(followUpVisibility({kind:'canyon', start:START, pending:0, now:END + HOUR}).visible, false);
  assert.equal(followUpVisibility({kind:'canyon', start:START, pending:0, now:END + HOUR}).reason, 'resolved');
});

test('policy: a recorded battle end wins; missing timestamps are never invented', () => {
  const recorded = Date.parse('2026-11-28T16:30:00Z');
  assert.deepEqual(battleEnd({kind:'canyon', plan:{battleEndedAt:new Date(recorded).toISOString()}, start:START}), {at:recorded, source:'recorded'});
  assert.deepEqual(battleEnd({kind:'canyon', start:START}), {at:END, source:'scheduled'});
  assert.equal(battleEnd({kind:'canyon', start:null}), null);
  assert.equal(battleEnd({kind:'canyon', start:'not a date'}), null);
  assert.equal(battleEnd({kind:'tal', start:START}), null, 'an event kind without a verified duration has no derived end');
  const none = followUpVisibility({kind:'canyon', start:null, pending:9, now:Date.now()});
  assert.deepEqual([none.visible, none.reason, none.end, none.clearsAt], [false, 'no-timeline', null, null]);
  // Not derived from creation, modification or the viewer's clock.
  assert.equal(battleEnd({kind:'canyon', plan:{createdAt:'2026-12-09T00:00:00Z', updatedAt:'2026-12-09T00:00:00Z', registrationAt:'2026-12-09T00:00:00Z'}, start:null}), null);
  // A later recorded end moves the deadline with it.
  assert.equal(followUpVisibility({kind:'canyon', plan:{battleEndedAt:new Date(recorded).toISOString()}, start:START, pending:1, now:recorded + CLEARANCE_MS - 1}).visible, true);
  assert.equal(followUpVisibility({kind:'canyon', plan:{battleEndedAt:new Date(recorded).toISOString()}, start:START, pending:1, now:recorded + CLEARANCE_MS}).visible, false);
});

test('policy: 168 h is elapsed time, so daylight-saving and timezone changes cannot shift it', () => {
  // 2026-11-01 is the US fall-back day; 2026-09-26/27 is the NZ spring-forward weekend.
  for (const start of [Date.parse('2026-10-31T23:00:00Z'), Date.parse('2026-09-26T13:00:00Z'), Date.parse('2026-03-28T00:30:00Z')]) {
    const end = start + HOUR;
    assert.equal(followUpVisibility({kind:'canyon', start, pending:1, now:end + CLEARANCE_MS - 1}).visible, true);
    assert.equal(followUpVisibility({kind:'canyon', start, pending:1, now:end + CLEARANCE_MS}).visible, false);
    assert.equal(followUpVisibility({kind:'canyon', start, pending:1, now:end}).clearsAt - end, 168 * HOUR);
  }
});

test('summary wording never implies a shared deadline that does not exist', () => {
  const now = START;
  const one = {clearsAt:now + 4 * 86_400_000 - 1000}, two = {clearsAt:now + 4 * 86_400_000 - 5000};
  assert.equal(remainingLabel([one, two], now), '4 days remaining on dashboard');
  assert.equal(remainingLabel([{clearsAt:now + 1000}], now), '1 day remaining on dashboard');
  assert.equal(remainingLabel([{clearsAt:now + 2 * 86_400_000}, {clearsAt:now + 5 * 86_400_000}], now), 'next clears in 2 days · last in 5 days');
  assert.equal(remainingLabel([], now), '');
  assert.equal(daysRemaining(1), 1);
  assert.equal(nextVisibilityChange([{end:now - 5, clearsAt:now + 50}, {end:now + 10, clearsAt:now + 99}], now), now + 10);
  assert.equal(nextVisibilityChange([{end:now - 5, clearsAt:now - 1}], now), null);
});

test('dashboard: the BAD 28 and 29 November records clear on their own deadlines', () => {
  const l1 = played({alliance:'BAD', legion:1, start:START, pending:4});
  const l2 = played({alliance:'BAD', legion:2, start:START + 86_400_000, pending:3});
  const ws = workspace(l1, l2);
  const l1Deadline = END + CLEARANCE_MS, l2Deadline = l1Deadline + 86_400_000;
  assert.deepEqual(tasks(ws, END + HOUR), ['BAD1'], 'Legion 2 has not been played yet');
  assert.deepEqual(tasks(ws, l1Deadline - 1000).sort(), ['BAD1', 'BAD2'], 'both visible just before the first deadline');
  assert.deepEqual(tasks(ws, l1Deadline), ['BAD2'], 'Legion 1 clears alone; Legion 2 is still inside its own window');
  assert.deepEqual(tasks(ws, l2Deadline - 1), ['BAD2']);
  assert.deepEqual(tasks(ws, l2Deadline), [], 'both clear');
  // The same answer from the all-alliances and the alliance-filtered dashboards.
  for (const now of [l1Deadline - 1000, l1Deadline, l2Deadline])
    assert.deepEqual(tasks(ws, now, 'BAD').sort(), tasks(ws, now).sort());
  assert.deepEqual(tasks(ws, l2Deadline, 'HOT'), []);
  // 10 December: the original defect (stale BAD tasks on the dashboard) is gone.
  assert.deepEqual(tasks(ws, Date.parse('2026-12-10T12:00:00Z')), []);
});

test('dashboard: alliances and legions with different battle times clear independently', () => {
  const hot1 = played({alliance:'HOT', legion:1, start:START, pending:2});          // Saturday
  const hot2 = played({alliance:'HOT', legion:2, start:START + 86_400_000, pending:2}); // Sunday
  const rkg = played({alliance:'RKG', legion:1, start:START, pending:0});           // attendance complete
  const bad2 = played({alliance:'BAD', legion:2, start:START + 86_400_000, pending:5});
  const ws = workspace(hot1, hot2, rkg, bad2);
  const saturday = END + CLEARANCE_MS;
  assert.deepEqual(tasks(ws, END + 2 * HOUR).sort(), ['HOT1'], 'only battles that have ended');
  assert.deepEqual(tasks(ws, saturday - 1).sort(), ['BAD2', 'HOT1', 'HOT2']);
  assert.deepEqual(tasks(ws, saturday).sort(), ['BAD2', 'HOT2'], 'Saturday legions clear; Sunday legions stay');
  // RKG completed attendance: never a task, from the first moment.
  assert.ok(!tasks(ws, END + HOUR).includes('RKG1'));
  // An expired planner does not stay visible because another legion in the cycle is still within its window.
  const row = canyon(ws, saturday);
  const hotRows = row.byAlliance.get('HOT');
  assert.equal(hotRows.find(slot => slot.legion === 1).state, 'not-started');
  assert.equal(hotRows.find(slot => slot.legion === 1).issues.length, 0);
  assert.equal(hotRows.find(slot => slot.legion === 2).finishedEvent, true, 'a finished event is summarised as a task, not shown as a live legion');
  assert.ok(row.historicalTasks.some(task => task.alliance === 'HOT' && task.legion === 2 && task.pending === 2), 'Sunday legion keeps its own task and countdown');
});

test('expiry is visibility only: attendance, planners and reliability are untouched', () => {
  const part = played({alliance:'BAD', legion:1, pending:4});
  const ws = workspace(part);
  const snapshot = JSON.stringify(ws);
  const before = indexLeadershipEvents(ws, END + HOUR).find(event => event.occurrenceId === part.occurrenceId);
  const later = Date.parse('2026-12-10T12:00:00Z');
  canyon(ws, later); slotReadiness(ws, {kind:'canyon', alliance:'BAD', legion:1}, later);
  assert.equal(JSON.stringify(ws), snapshot, 'evaluating visibility mutates nothing');
  const after = indexLeadershipEvents(ws, later).find(event => event.occurrenceId === part.occurrenceId);
  assert.equal(after.metrics.pending, 4, 'pending stays pending');
  assert.equal(after.metrics.noShows, 0, 'never converted to no-shows');
  assert.deepEqual(after.metrics, before.metrics, 'reliability inputs are identical before and after clearance');
  const slot = slotReadiness(ws, {kind:'canyon', alliance:'BAD', legion:1}, later);
  assert.equal(slot.metrics.pending, 4);
  assert.equal(slot.historical, true);
});

test('a historical correction after clearance updates the record without resurfacing it', () => {
  const part = played({alliance:'BAD', legion:1, pending:2});
  const ws = workspace(part);
  const later = Date.parse('2026-12-10T12:00:00Z');
  assert.deepEqual(tasks(ws, later), []);
  // The slot has since moved on to a new event, so the old one is read-only history.
  const moved = updateEventPlanner(ws, startEventAction(ws.foundry, {kind:'canyon', alliance:'BAD', legion:1, cycle:{date:'2026-12-12'}}), later);
  const target = part.players[0];
  const result = applyAttendanceOperation(moved, {type:'correct', playerId:target.id, occurrenceId:part.occurrenceId, kind:'canyon', alliance:'BAD', legion:1, result:'attended', reason:'Confirmed by the legion captain', expectedEdit:''}, 'leaderd', later, {name:'Leader D'});
  assert.ok(result.workspace, result.error || 'the correction was accepted');
  const corrected = result.workspace;
  assert.equal(corrected.players.find(player => player.id === target.id).plannerAttendance[part.occurrenceId].result, 'attended');
  assert.deepEqual(tasks(corrected, later), [], 'does not reappear on the active dashboard');
  const event = indexLeadershipEvents(corrected, later).find(row => row.occurrenceId === part.occurrenceId);
  assert.ok(event, 'still reachable as history');
});

test('a new event can be started while historical attendance is unresolved, inside or after the window', () => {
  const part = played({alliance:'BAD', legion:1, pending:4});
  const ws = workspace(part);
  for (const now of [END + 2 * HOUR, END + CLEARANCE_MS + 3 * 86_400_000]) {
    const next = updateEventPlanner(ws, startEventAction(ws.foundry, {kind:'canyon', alliance:'BAD', legion:1, cycle:{date:'2026-12-12'}}), now);
    assert.notEqual(next.foundry.eventPlans[part.key].occurrenceId, part.occurrenceId, 'a fresh planner');
    const row = canyon(next, now);
    assert.ok(!row.slots.some(slot => slot.occurrenceId === part.occurrenceId), 'old attendance is not part of the new event');
    assert.deepEqual(Object.keys(next.foundry.eventPlans[part.key].registrations), [], 'nothing copied into the new planner');
    const old = indexLeadershipEvents(next, now).find(event => event.occurrenceId === part.occurrenceId);
    assert.equal(old.metrics.pending, 4, 'history intact');
  }
});

test('a stale snapshot cannot resurrect an expired task', () => {
  const part = played({alliance:'BAD', legion:1, pending:4});
  const stale = workspace(part); // an organiser who has been offline since before the deadline
  const now = END + CLEARANCE_MS + HOUR;
  assert.deepEqual(tasks(stale, now), [], 'visibility is derived from the shared data and the clock, never from what a client last displayed');
  assert.deepEqual(tasks(stale, END + HOUR), ['BAD1'], 'and it is the clock, not the snapshot, that clears it');
});

test('the policy is evaluated from one definition for every view', async () => {
  const {readFileSync, readdirSync} = await import('node:fs');
  const dirs = ['roster-site/src/events', 'src/services'];
  const hits = dirs.flatMap(dir => readdirSync(dir).filter(name => /\.(js|jsx)$/.test(name)).map(name => [dir + '/' + name, readFileSync(dir + '/' + name, 'utf8')]))
    .filter(([name, text]) => /^(src\/services\/event|roster-site\/src\/events)/.test(name) && /168\s*\*|7\s*\*\s*24|CLEARANCE_MS\s*=/.test(text) && !name.endsWith('eventVisibility.js'));
  assert.deepEqual(hits.map(([name]) => name), [], 'no second copy of the clearance rule');
});

test('a cleared event stays reachable under Previous events', async () => {
  const {isPreviousEvent} = await import('../src/services/eventVisibility.js');
  const part = played({alliance:'BAD', legion:1, pending:4});
  const ws = workspace(part);
  const later = Date.parse('2026-12-10T12:00:00Z');
  const event = indexLeadershipEvents(ws, later).find(row => row.occurrenceId === part.occurrenceId);
  assert.equal(isPreviousEvent(event, later), true);
  assert.equal(isPreviousEvent(event, START + 30 * 60_000), false, 'still in the battle');
  assert.equal(isPreviousEvent({...event, start:NaN}, later), false);
});
