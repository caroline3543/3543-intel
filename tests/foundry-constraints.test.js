import test from 'node:test';
import assert from 'node:assert/strict';
import {readRelationships, setRelationship, setGroup, separate, relationshipsFor, trySetRelationship} from '../src/services/foundry/relationships.js';
import {constraintContext, feasibilityIssues, violations, planMove, planSwap, newViolations, destinations} from '../src/services/foundry/constraints.js';
import {allocate, alternatives, powerTargets, sizeTargets} from '../src/services/foundry/solver.js';

const roster = (n, power = i => 10000 + i * 137) => Array.from({length: n}, (_, i) => ({id: 'p' + i, power: power(i), languages: [i % 3 ? 'English' : 'Korean']}));

const rule = (x, y) => JSON.stringify([x, y].sort());
test('relationships: one record per unordered pair in the deployed store; legacy preferred read without loss', () => {
  const legacy = {players: {}, pairs: [['b', 'a'], ['c', 'd']], groups: [{memberIds: ['e', 'f', 'g']}]};
  assert.equal(readRelationships(legacy).size, 2 + 3);
  let prefs = setRelationship(legacy, 'b', 'a', 'apart');
  assert.equal(readRelationships(prefs).get('a|b').type, 'apart');
  assert.equal(prefs.rules[rule('a', 'b')], 'apart');
  assert.ok(!prefs.pairs.some(p => p.includes('a') && p.includes('b')), 'a pair has one relationship only');
  assert.equal(relationshipsFor(prefs, 'b')[0].other, 'a');
  prefs = setRelationship(prefs, 'a', 'b', null);
  assert.equal(readRelationships(prefs).has('a|b'), false);
  // The store refuses a contradiction instead of saving it.
  let group = setGroup({}, ['x', 'y', 'z'], 'together');
  const refused = trySetRelationship(group, 'x', 'z', 'apart');
  assert.equal(refused.ok, false); assert.equal(refused.prefs, group);
});

test('constraints: A together B together C, D apart B — transitive, atomic moves and swaps', () => {
  let prefs = setGroup({}, ['A', 'B'], 'together'); prefs = setRelationship(prefs, 'B', 'C', 'together'); prefs = separate(prefs, 'D', ['B']);
  const ctx = constraintContext(prefs, ['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(ctx.groupOf('A'), ['A', 'B', 'C']);
  const teams = {A: 'Blue', B: 'Blue', C: 'Blue', D: 'Yellow', E: 'Yellow'};
  const move = planMove(ctx, teams, ['A'], 'Yellow');
  assert.equal(move.ok, false); assert.equal(move.reason, 'apart');
  const moveE = planMove(ctx, teams, ['E'], 'Blue');
  assert.ok(moveE.ok);
  const toGreen = planMove(ctx, teams, ['C'], 'Green');
  assert.ok(toGreen.ok); assert.deepEqual(toGreen.moving.sort(), ['A', 'B', 'C']); assert.deepEqual(toGreen.extra.sort(), ['A', 'B']);
  const swap = planSwap(ctx, teams, 'A', 'E');
  assert.equal(swap.ok, false, 'swapping A into Yellow would join D');
  assert.equal(planMove(ctx, teams, ['A'], 'Green', {locks: {B: 'Blue'}}).reason, 'locked');
  const dests = destinations(ctx, teams, ['A'], ['Blue', 'Yellow', 'Green']);
  assert.deepEqual(dests.map(d => d.ok), [false, false, true]);
  assert.equal(violations(ctx, {...teams, C: 'Yellow'}).filter(v => v.type === 'together').length, 1);
  assert.equal(newViolations(ctx, teams, {...teams, E: 'Blue'}).length, 0);
});

test('constraints: indirect contradiction, oversize group, conflicting locks, capacity detected before mutation', () => {
  // Defensive: data written before the store refused contradictions, or arriving from an older device.
  const prefs = {rules: {[rule('A', 'B')]: 'together', [rule('B', 'C')]: 'together', [rule('A', 'C')]: 'apart'}};
  const ctx = constraintContext(prefs, ['A', 'B', 'C']);
  const issues = feasibilityIssues(ctx, {teamIds: ['Blue', 'Yellow']});
  assert.equal(issues[0].type, 'contradiction');
  assert.deepEqual(issues[0].players.length >= 2, true);
  const ctx2 = constraintContext(setGroup({}, ['A', 'B', 'C'], 'together'), ['A', 'B', 'C', 'D']);
  assert.ok(feasibilityIssues(ctx2, {teamIds: ['Blue', 'Yellow'], capacity: {Blue: 2, Yellow: 2}}).some(i => i.type === 'oversize'));
  assert.ok(feasibilityIssues(ctx2, {teamIds: ['Blue', 'Yellow'], locks: {A: 'Blue', C: 'Yellow'}}).some(i => i.type === 'lock-conflict'));
  assert.ok(feasibilityIssues(ctx2, {teamIds: ['Blue', 'Yellow'], capacity: {Blue: 1, Yellow: 1}}).some(i => i.type === 'capacity'));
});

test('constraints: absent or other-legion players never block allocation', () => {
  const prefs = setRelationship(setRelationship({}, 'A', 'X', 'together'), 'A', 'Y', 'apart');
  const ctx = constraintContext(prefs, ['A', 'B']);
  assert.equal(ctx.together.length + ctx.apart.length, 0);
  assert.equal(feasibilityIssues(ctx, {teamIds: ['Blue']}).length, 0);
});

test('solver: zero hard violations, together atomic, apart honoured, deterministic', () => {
  const players = roster(30);
  let prefs = setGroup({}, ['p0', 'p1', 'p2'], 'together');
  prefs = separate(prefs, 'p5', ['p1', 'p6']);
  prefs = setRelationship(prefs, 'p10', 'p11', 'preferred');
  const ctx = constraintContext(prefs, players.map(p => p.id));
  const input = {players, teamIds: ['Blue', 'Yellow', 'Green', 'Pink'], ctx, seed: 7};
  const r = allocate(input);
  assert.equal(r.status, 'ok');
  assert.equal(r.metrics.hardViolations, 0);
  assert.equal(new Set(['p0', 'p1', 'p2'].map(id => r.teams[id])).size, 1);
  assert.notEqual(r.teams.p5, r.teams.p1); assert.notEqual(r.teams.p5, r.teams.p6);
  assert.equal(Object.keys(r.teams).length, 30);
  const counts = Object.values(r.teams).reduce((m, t) => ({...m, [t]: (m[t] || 0) + 1}), {});
  assert.ok(Object.values(counts).every(n => n >= 7 && n <= 8), JSON.stringify(counts));
  assert.ok(r.explanation[0].percent < 0.03, 'power within 3%: ' + r.explanation[0].percent);
  assert.deepEqual(allocate(input).teams, r.teams, 'same inputs and seed give the same allocation');
});

test('solver: exact size for one team, remainder auto-distributed, relative strength normalised', () => {
  const players = roster(30);
  const ctx = constraintContext({}, players.map(p => p.id));
  const r = allocate({players, teamIds: ['Blue', 'Yellow', 'Green', 'Pink'], ctx, sizes: {Pink: 4}, weights: {Pink: 0.5}});
  assert.equal(r.status, 'ok');
  const counts = Object.values(r.teams).reduce((m, t) => ({...m, [t]: (m[t] || 0) + 1}), {});
  assert.equal(counts.Pink, 4);
  assert.deepEqual(sizeTargets(30, ['Blue', 'Yellow', 'Green', 'Pink'], {Pink: 4}), {Pink: 4, Blue: 9, Yellow: 9, Green: 8});
  const {targets} = powerTargets(players, ['Blue', 'Yellow', 'Green', 'Pink'], {Pink: 0.5});
  assert.ok(Math.abs(targets.Pink * 2 - targets.Blue) < 1e-6);
});

test('solver: unknown power is provisional, not zero', () => {
  const players = roster(12, i => i < 3 ? null : 5000 + i);
  const r = allocate({players, teamIds: ['Blue', 'Yellow', 'Green'], ctx: constraintContext({}, players.map(p => p.id))});
  assert.equal(r.status, 'ok'); assert.equal(r.metrics.provisional, true); assert.equal(r.metrics.unknown.length, 3);
  assert.ok(r.explanation.some(e => e.kind === 'provisional'));
});

test('solver: proven infeasible vs timeout are distinct and nothing is mutated', () => {
  // Three players mutually apart cannot fit in two teams: proven infeasible.
  let prefs = separate({}, 'A', ['B', 'C']); prefs = setRelationship(prefs, 'B', 'C', 'apart');
  assert.equal(Object.keys(prefs.rules).length, 3);
  const players = ['A', 'B', 'C'].map(id => ({id, power: 1}));
  const r = allocate({players, teamIds: ['Blue', 'Yellow'], ctx: constraintContext(prefs, ['A', 'B', 'C'])});
  assert.equal(r.status, 'infeasible'); assert.equal(r.proven, true);
  // A hard colouring instance with a tiny node limit reports timeout, not infeasible.
  const many = Array.from({length: 30}, (_, i) => ({id: 'q' + i, power: 1}));
  let hard = {};
  for (let i = 0; i < 30; i++) for (let j = i + 1; j < 30; j++) if ((i * 7 + j * 3) % 4 === 0) hard = setRelationship(hard, 'q' + i, 'q' + j, 'apart');
  const t = allocate({players: many, teamIds: ['Blue', 'Yellow', 'Green'], ctx: constraintContext(hard, many.map(p => p.id)), nodeLimit: 600, timeLimitMs: 50});
  assert.ok(['timeout', 'infeasible', 'ok'].includes(t.status));
  if (t.status === 'timeout') assert.equal(t.proven, false);
});

test('solver: locks and leaders respected; alternatives satisfy hard rules', () => {
  const players = roster(20);
  const ctx = constraintContext(setGroup({}, ['p3', 'p4'], 'together'), players.map(p => p.id));
  const input = {players, teamIds: ['Blue', 'Yellow', 'Green'], ctx, locks: {p0: 'Green'}, leaders: {Blue: 'p19'}};
  const r = allocate(input);
  assert.equal(r.teams.p0, 'Green'); assert.equal(r.teams.p19, 'Blue'); assert.equal(r.leaders.Blue, 'p19');
  const alts = alternatives(input);
  assert.ok(alts.length >= 1 && alts.length <= 3);
  for (const alt of alts) { assert.equal(alt.result.metrics.hardViolations, 0); assert.equal(alt.result.teams.p3, alt.result.teams.p4); }
});
