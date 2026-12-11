import test from 'node:test';
import assert from 'node:assert/strict';
import {foundryReadiness, actionFor, STAGES} from '../src/services/foundryV4/readiness.js';

const ids = n => Array.from({length:n}, (_, i) => 'p' + i);
const slot = (n, extra = {}) => ({registrations:Object.fromEntries(ids(n).map(id => [id, 'join'])), teams:{}, powerByPlayer:{}, ...extra});
const strategy = {phases:{opening:{ranked:[{b:'boiler', team:'Blue'}]}, main:{ranked:[]}}};

test('five workspaces in guided order', () => assert.deepEqual(STAGES.map(([id]) => id), ['players','strategy','teams','plan','review']));
test('empty event asks for players', () => {
  const r = foundryReadiness({registrations:{}});
  assert.equal(r.next.label, 'Add players'); assert.equal(r.next.go, 'players'); assert.equal(r.stages.players.state, 'todo');
});
test('players present, no strategy: continue to strategy from Players, task label elsewhere', () => {
  const r = foundryReadiness(slot(12));
  assert.equal(actionFor(r, 'players').label, 'Continue to strategy');
  assert.equal(actionFor(r, 'teams').label, 'Generate teams');
  assert.equal(actionFor(r, 'strategy').label, 'Save priorities');
  assert.equal(r.stages.players.state, 'partial', 'incomplete roster is partial until accepted');
});
test('accepting an incomplete roster is distinct from missing', () => {
  const r = foundryReadiness(slot(12, {v4:{accepted:{players:true}}}));
  assert.equal(r.stages.players.state, 'done'); assert.match(r.stages.players.detail, /accepted/);
});
test('readiness comes from data, not visits: main battle needs confirmation', () => {
  const r = foundryReadiness(slot(30, {v4:{strategy}}));
  assert.equal(r.next.label, 'Plan main battle');
  const r2 = foundryReadiness(slot(30, {v4:{strategy:{...strategy, mainConfirmed:true}}}));
  assert.equal(r2.next.label, 'Generate teams');
});
test('unknown power is counted as missing, not zero', () => {
  const r = foundryReadiness(slot(3, {powerByPlayer:{p0:5000}}));
  assert.equal(r.missingPower, 2);
});
test('teams -> review plan -> share -> review battle', () => {
  const base = slot(30, {teams:Object.fromEntries(ids(30).map(id => [id, 'Blue']))});
  const v = extra => ({...base, v4:{strategy:{...strategy, mainConfirmed:true}, ...extra}});
  assert.equal(foundryReadiness(v({})).next.label, 'Review battle plan');
  assert.equal(foundryReadiness(v({battle:{reviewedAt:'x'}})).next.label, 'Share battle plan');
  const stale = foundryReadiness(v({battle:{reviewedAt:'x', sharedAt:'y', messages:{a:{stale:true}}}}));
  assert.equal(stale.next.label, 'Review battle plan'); assert.equal(stale.stages.plan.state, 'partial');
  const done = foundryReadiness(v({battle:{reviewedAt:'x', sharedAt:'y'}}));
  assert.equal(done.ready, true); assert.equal(done.next.go, 'review');
});
test('review stage action is Save review', () => assert.equal(actionFor(foundryReadiness(slot(1)), 'review').label, 'Save review'));

test('action follows the tab when that tab has work, and says why when priorities are missing', () => {
  const r = foundryReadiness(slot(1));
  assert.match(actionFor(r, 'teams').hint, /No priorities yet/);
  assert.equal(actionFor(r, 'plan').label, r.stages.teams.state === 'todo' ? 'Generate teams' : 'Mark plan reviewed');
});
