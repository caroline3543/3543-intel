import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewPlan, battleInstructions} from '../src/services/planReview.js';

const plan = (registrations, teams = {}, extra = {}) => ({registrations, teams, ...extra});
const START = Date.UTC(2026, 11, 12, 14);

test('an empty plan is not ready and lists what is open', () => {
  const r = reviewPlan({plan: plan({}), kind: 'foundry'});
  assert.equal(r.ready, false);
  assert.equal(r.headline, 'Review plan');
  assert.deepEqual(r.open.map(i => i.id), ['time', 'players', 'teams', 'buildings']);
});

test('ready only when time, combatants and teams are all in place', () => {
  const regs = {a: 'join', b: 'join', s: 'sub'};
  const r = reviewPlan({plan: plan(regs, {a: 'Blue', b: 'Yellow'}), start: START, kind: 'foundry'});
  assert.equal(r.ready, true);
  assert.equal(r.headline, 'Ready for battle');
  assert.equal(r.items.find(i => i.id === 'teams').detail, '2 teams prepared');
  assert.equal(r.items.find(i => i.id === 'players').detail, '2 combatants, 1 substitute');
});

test('an incomplete roster does not block readiness', () => {
  const r = reviewPlan({plan: plan({a: 'join'}, {a: 'Blue'}), start: START, kind: 'canyon'});
  assert.equal(r.ready, true);
  assert.equal(r.items.some(i => i.id === 'buildings'), false, 'buildings only apply to Foundry');
});

test('a combatant without a team keeps the plan open, substitutes never need one', () => {
  const r = reviewPlan({plan: plan({a: 'join', b: 'join', s: 'sub'}, {a: 'Blue'}), start: START});
  assert.equal(r.ready, false);
  assert.equal(r.open[0].open, '1 combatant without a team');
});

test('players to review and cross-legion duplicates block readiness', () => {
  const base = plan({a: 'join'}, {a: 'Blue'}, {review: {x: true}});
  assert.equal(reviewPlan({plan: base, start: START}).ready, false);
  assert.equal(reviewPlan({plan: plan({a: 'join'}, {a: 'Blue'}), start: START, crossLegionConflicts: 2}).open[0].open, '2 players registered in two legions');
});

test('reviewing a plan never mutates it', () => {
  const p = plan({a: 'join'}, {a: 'Blue'});
  const before = JSON.stringify(p);
  reviewPlan({plan: p, start: START});
  assert.equal(JSON.stringify(p), before);
});

test('battle instructions contain only recorded data', () => {
  const text = battleInstructions({title: 'Foundry', alliance: 'HOT', legion: 1, startLabel: '14:00 UTC', teams: [{name: 'Blue', players: ['Ann', 'Bo']}]});
  assert.equal(text, 'Foundry\nHOT · Legion 1 · 14:00 UTC\n\nBLUE TEAM\nAnn, Bo');
});
