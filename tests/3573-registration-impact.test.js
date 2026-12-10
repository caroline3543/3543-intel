import test from 'node:test';
import assert from 'node:assert/strict';
import {registrationImpact, impactMessage} from '../src/services/registrationImpact.js';
import {prepareEventRoles, plannerKey} from '../src/services/eventPlanner.js';

const prepared = {registrations:{a:'join', b:'join', c:'join', s:'sub'}, teams:{a:'Blue', b:'Blue', c:'Yellow'},
  assignments:{a:'Boiler Room', b:'Prototype Site I', c:'Central Transit Station'}, teamCount:4, manualTeams:{c:true}};

test('a withdrawal names the team and leaves everyone else verifiably untouched', () => {
  const after = {...prepared, registrations:{...prepared.registrations, b:'sub'}, teams:{a:'Blue', c:'Yellow'},
    assignments:{a:'Boiler Room', c:'Central Transit Station'}};
  const impact = registrationImpact(prepared, after);
  assert.equal(impact.relevant, true);
  assert.deepEqual(impact.teams, ['Blue']);
  assert.equal(impact.kept, true);
  assert.equal(impactMessage(impact), 'One combatant withdrew from Blue team.');
});

test('kept is false when another combatant moved, so the app never over-promises', () => {
  const after = {...prepared, registrations:{...prepared.registrations, b:'sub'}, teams:{a:'Green', c:'Yellow'}, assignments:{c:'Central Transit Station'}};
  assert.equal(registrationImpact(prepared, after).kept, false);
});

test('several withdrawals are summarised per team', () => {
  const after = {...prepared, registrations:{s:'sub'}, teams:{}, assignments:{}};
  const impact = registrationImpact(prepared, after);
  assert.equal(impactMessage(impact), '3 combatants withdrew: 2 from Blue team, 1 from Yellow team.');
});

test('a new combatant is reported as added without a team', () => {
  const after = {...prepared, registrations:{...prepared.registrations, d:'join'}};
  const impact = registrationImpact(prepared, after);
  assert.equal(impactMessage(impact), '1 combatant added without a team.');
  assert.equal(impact.kept, true);
});

test('before teams exist there is nothing to review', () => {
  const before = {registrations:{a:'join'}, teams:{}};
  const impact = registrationImpact(before, {registrations:{a:'sub'}, teams:{}});
  assert.equal(impact.relevant, false);
});

test('substitute changes do not trigger a review', () => {
  const after = {...prepared, registrations:{...prepared.registrations, s:''}};
  assert.equal(registrationImpact(prepared, after).relevant, false);
});

test('the real role service only removes the changed player from teams (invariant the message relies on)', () => {
  const key = plannerKey('foundry', 'HOT', 1);
  const plan = {...prepared, occurrenceId:key, registeredUnder:{a:'HOT', b:'HOT', c:'HOT', s:'HOT'}};
  const ws = {eventPlans:{[key]:plan}};
  const result = prepareEventRoles(ws, {kind:'foundry', alliance:'HOT', legion:1, expectedOccurrenceId:key},
    [{id:'b', role:'sub', expectedRole:'join'}]);
  assert.equal(result.error, undefined, 'fixture must be accepted by the real service');
  const afterPlan = result.slots.at(-1).plan;
  const impact = registrationImpact(plan, afterPlan);
  assert.equal(impact.kept, true);
  assert.deepEqual(impact.teams, ['Blue']);
  assert.deepEqual(afterPlan.teams, {a:'Blue', c:'Yellow'});
  assert.equal(afterPlan.assignments.c, 'Central Transit Station');
  assert.equal(impactMessage(impact), 'One combatant withdrew from Blue team.');
});
