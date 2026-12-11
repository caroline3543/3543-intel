import test from 'node:test';
import assert from 'node:assert/strict';
import {foundryReadiness, actionFor, STAGES} from '../src/services/foundryV4/readiness.js';

const ids = n => Array.from({length:n}, (_, i) => 'p' + i);
const slot = (n, extra = {}) => ({registrations:Object.fromEntries(ids(n).map(id => [id, 'join'])), teams:{}, powerByPlayer:{}, ...extra});
const strategy = {phases:{opening:{ranked:[{b:'boiler', team:'Blue'}]}, main:{ranked:[]}}};
const confirmed = {...strategy, mainConfirmed:true, phases:{opening:strategy.phases.opening, main:{customised:true, ranked:['boiler','imperial','munitions','mercenary'].map(b => ({b, team:'Blue'}))}}};

test('five workspaces in guided order', () => assert.deepEqual(STAGES.map(([id]) => id), ['players','strategy','teams','plan','review']));
test('empty event asks for players', () => {
  const r = foundryReadiness({registrations:{}});
  assert.equal(r.next.label, 'Add players'); assert.equal(r.next.go, 'players'); assert.equal(r.stages.players.state, 'todo');
});
test('players present, no strategy: continue to strategy from Players, task label elsewhere', () => {
  const r = foundryReadiness(slot(12));
  assert.equal(actionFor(r, 'players').label, 'Continue to strategy');
  assert.equal(actionFor(r, 'teams').label, 'Confirm teams', 'allocation waits for confirmed teams');
  assert.equal(actionFor(r, 'strategy', {}, {step:'teams'}).label, 'Confirm teams');
  assert.equal(r.stages.players.state, 'partial', 'incomplete roster is partial until accepted');
});
test('accepting an incomplete roster is distinct from missing', () => {
  const r = foundryReadiness(slot(12, {v4:{accepted:{players:true}}}));
  assert.equal(r.stages.players.state, 'done'); assert.match(r.stages.players.detail, /accepted/);
});
test('readiness comes from data, not visits: main battle needs confirmation', () => {
  const r = foundryReadiness(slot(30, {v4:{strategy}}));
  assert.equal(r.next.label, 'Plan main battle');
  const r2 = foundryReadiness(slot(30, {v4:{strategy:confirmed}}));
  assert.equal(r2.next.label, 'Generate teams');
});
test('unknown power is counted as missing, not zero', () => {
  const r = foundryReadiness(slot(3, {powerByPlayer:{p0:5000}}));
  assert.equal(r.missingPower, 2);
});
test('teams -> review plan -> share -> review battle', () => {
  const base = slot(30, {teams:Object.fromEntries(ids(30).map(id => [id, 'Blue']))});
  const v = extra => ({...base, v4:{strategy:confirmed, ...extra}});
  assert.equal(foundryReadiness(v({})).next.label, 'Review battle plan');
  assert.equal(foundryReadiness(v({battle:{reviewedAt:'x'}})).next.label, 'Share battle plan');
  const stale = foundryReadiness(v({battle:{reviewedAt:'x', sharedAt:'y', messages:{a:{stale:true}}}}));
  assert.equal(stale.next.label, 'Review battle plan'); assert.equal(stale.stages.plan.state, 'partial');
  const done = foundryReadiness(v({battle:{reviewedAt:'x', sharedAt:'y'}}));
  assert.equal(done.ready, true); assert.equal(done.next.go, 'review');
});
test('review stage action is Save review', () => assert.equal(actionFor(foundryReadiness(slot(1)), 'review').label, 'Save review'));

test('action follows the tab when that tab has work, and says why when priorities are missing', () => {
  const r = foundryReadiness(slot(1, {v4:{strategy:{teamsConfirmed:true, phases:{opening:{ranked:[]}}}}}));
  assert.match(actionFor(r, 'teams').hint, /Finish the strategy/);
  assert.equal(actionFor(r, 'teams').label, 'Rank buildings', 'allocation waits for a finished strategy');
  assert.equal(actionFor(r, 'plan').label, 'Rank buildings', 'the plan needs a confirmed strategy first');
  const done = foundryReadiness(slot(1, {v4:{strategy:confirmed}}));
  assert.equal(actionFor(done, 'plan').label, 'Generate teams');
});

test('defaults never count as decisions', () => {
  const fresh = foundryReadiness(slot(12, {teamCount:5}));
  assert.equal(fresh.steps.done.teams, false, 'a team count in the plan is not a confirmation');
  assert.equal(fresh.stages.strategy.state, 'todo');
  assert.equal(fresh.next.label, 'Confirm teams');
  const order = foundryReadiness(slot(12, {v4:{strategy:{teamsConfirmed:true, phases:{opening:{ranked:[{b:'boiler', team:null}]}}}}}));
  assert.equal(order.steps.current, 'assign'); assert.equal(order.stages.strategy.state, 'partial');
  assert.equal(order.next.label, 'Assign teams');
});
test('strategy steps run teams, priorities, assignments, main battle', () => {
  const r = foundryReadiness(slot(12, {v4:{strategy:{teamsConfirmed:true, phases:{opening:{ranked:[{b:'boiler', team:'Blue'}]}}}}}));
  assert.equal(r.steps.current, 'main');
  assert.equal(actionFor(r, 'strategy', {}, {step:'rank'}).label, 'Next: main battle', 'a finished step points at the first unfinished one');
  assert.equal(actionFor(r, 'strategy', {}, {step:'main'}).label, 'Apply suggested teams', 'new main buildings start without a team');
});
