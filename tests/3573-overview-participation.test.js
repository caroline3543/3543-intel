import test from 'node:test';
import assert from 'node:assert/strict';
import {eventsOverview} from '../src/services/eventOverview.js';
import {plannerKey} from '../src/services/eventPlanner.js';

const NOW = Date.parse('2026-12-08T12:00:00Z');
const START = Date.parse('2026-12-13T12:00:00Z');
const players = tag => [{id:tag + '1', name:tag + ' One', alliance:tag}];
const plan = (alliance, legion, extra = {}) => ({occurrenceId:'occ-' + alliance + legion, date:'2026-12-13', time:'12:00', teamCount:4,
  registrations:{[alliance + '1']:'join'}, registeredUnder:{[alliance + '1']:alliance}, teams:{}, assignments:{}, ...extra});
const workspace = (eventPlans, tags = ['HOT', 'ARC', 'BAD']) => ({players:tags.flatMap(players), foundry:{eventPlans}});
const foundry = ws => eventsOverview(ws, {now:NOW, kinds:['foundry']})[0];

test('only alliances with a planning record for this occurrence are listed; counts cover only them', () => {
  const ws = workspace({[plannerKey('foundry', 'HOT', 1)]:plan('HOT', 1)});
  const row = foundry(ws);
  assert.deepEqual([...row.byAlliance.keys()], ['HOT']);
  assert.equal(row.summary.ready + row.summary.planning + row.summary.notStarted, 2);
  assert.equal(row.summary.ready, 0);
  assert.equal(row.summary.planning, 1);
  assert.equal(row.summary.notStarted, 1);
});

test('a second alliance appears automatically once it starts planning', () => {
  const ws = workspace({
    [plannerKey('foundry', 'HOT', 1)]:plan('HOT', 1),
    [plannerKey('foundry', 'ARC', 2)]:plan('ARC', 2),
  });
  assert.deepEqual([...foundry(ws).byAlliance.keys()].sort(), ['ARC', 'HOT']);
  assert.equal(foundry(ws).summary.planning + foundry(ws).summary.notStarted, 4);
});

test('no planning records means no alliances and an empty summary', () => {
  const row = foundry(workspace({}));
  assert.equal(row.byAlliance.size, 0);
  assert.deepEqual([row.summary.ready, row.summary.planning, row.summary.notStarted], [0, 0, 0]);
});
