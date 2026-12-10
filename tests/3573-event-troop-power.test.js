import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerKey, plannerSlot, updateEventPlanner} from '../src/services/eventPlanner.js';
import {indexLeadershipEvents} from '../src/services/eventLeadership.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const key = plannerKey('foundry', 'HOT', 1);
const base = (plan = {}) => ({
  players:[{id:'a', username:'A', allianceTag:'HOT', lastFoundryTroopPower:50_000_000, lastFoundryTroopPowerAt:'2026-11-01T00:00:00Z'},
           {id:'b', username:'B', allianceTag:'HOT'}],
  events:[], customRoles:[], settings:{stateId:'3573'},
  foundry:{eventPlans:{[key]:{occurrenceId:key + ':one', date:'2026-12-13', time:'12:00', teamCount:4, registrations:{a:'join', b:'join'},
    registeredUnder:{a:'HOT', b:'HOT'}, teams:{}, assignments:{}, powerByPlayer:{a:48_000_000, b:0}, ...plan}}}});
const lifecycle = (ws, type, next, extra = {}) => ({kind:'foundry', alliance:'HOT', legion:1,
  lifecycle:{type, expectedOccurrenceId:plannerSlot(ws.foundry, 'foundry', 'HOT', 1).occurrenceId, occurrenceId:key + ':' + next, ...extra}});

test('a reset event starts with no troop power, and the profile history is not copied into it', () => {
  const ws = base();
  const reset = updateEventPlanner(ws, {kind:'foundry', alliance:'HOT', legion:1, resetPlanner:{slots:[{legion:1,
    expectedOccurrenceId:key + ':one', occurrenceId:key + ':two'}]}}, NOW);
  const plan = plannerSlot(reset.foundry, 'foundry', 'HOT', 1);
  assert.equal(plan.powerByPlayer, undefined);
  assert.equal(reset.players.find(p => p.id === 'a').lastFoundryTroopPower, 50_000_000, 'the profile keeps its history');
});

test('duplicating or reusing a roster never carries troop power across', () => {
  const ws = base({date:'2026-12-01', time:'12:00'});
  const archived = updateEventPlanner(ws, lifecycle(ws, 'archive', 'arch'), NOW);
  const next = updateEventPlanner(archived, lifecycle(archived, 'start', 'three', {duplicate:{sourceOccurrenceId:key + ':one',
    include:{roster:true, roles:true}}}), NOW);
  const plan = plannerSlot(next.foundry, 'foundry', 'HOT', 1);
  assert.equal(plan.powerByPlayer, undefined);
  assert.deepEqual(plan.review?.a, ['unconfirmed'], 'no extra warning for missing power');
});

test('historical power stays with its own event', () => {
  const ws = base({date:'2026-12-01', time:'12:00'});
  const archived = updateEventPlanner(ws, lifecycle(ws, 'archive', 'arch'), NOW);
  const old = indexLeadershipEvents(archived, NOW).find(event => event.occurrenceId === key + ':one');
  assert.ok(old);
  assert.equal(archived.foundry.eventArchives[key + ':one'].plan.powerByPlayer.a, 48_000_000);
});

test('an explicit zero is a reading; a missing value is not', () => {
  const plan = base().foundry.eventPlans[key];
  assert.equal(plan.powerByPlayer.b, 0);
  assert.equal(Object.hasOwn(plan.powerByPlayer, 'missing'), false);
  assert.equal(plan.powerByPlayer.b ?? null, 0);
  assert.equal(plan.powerByPlayer.zzz ?? null, null);
});
