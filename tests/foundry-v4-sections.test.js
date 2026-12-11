import test from 'node:test';
import assert from 'node:assert/strict';
import {stampSection, mergeV4, validateV4, reusableStrategy, conflictsAfterSave, MAX_V4_BYTES} from '../src/services/foundryV4/sections.js';
import {recommendedStrategy} from '../src/services/foundryV4/strategy.js';
import {addPerformance, empty} from '../src/services/foundryV4/review.js';
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js';

test('different sections edited by two organisers both survive', () => {
  let base = {};
  const a = stampSection(base, 'strategy', recommendedStrategy(4));
  const stored = a;
  const b = stampSection(base, 'roles', {x:['floater']});          // organiser B started from the same empty view
  const {v4, conflicts} = mergeV4(stored, b);
  assert.deepEqual(conflicts, []); assert.ok(v4.strategy && v4.roles);
});
test('same section edited from the same view is a conflict; stored version is kept', () => {
  const stored = stampSection({}, 'strategy', {version:1, phases:{opening:{ranked:[{b:'boiler', team:'Blue'}]}}});
  const mine = stampSection({}, 'strategy', {version:1, phases:{opening:{ranked:[{b:'boiler', team:'Pink'}]}}});
  const {v4, conflicts} = mergeV4(stored, mine);
  assert.deepEqual(conflicts, ['strategy']); assert.equal(v4.strategy.phases.opening.ranked[0].team, 'Blue');
  assert.deepEqual(conflictsAfterSave(mine, v4), ['strategy']);
});
test('a newer revision wins (resolving a conflict by using mine)', () => {
  const stored = stampSection({}, 'strategy', {version:1, phases:{opening:{ranked:[]}}});
  const mine = stampSection(stored, 'strategy', {version:1, phases:{opening:{ranked:[{b:'boiler', team:'Blue'}]}}});
  assert.equal(mergeV4(stored, mine).v4.strategy.phases.opening.ranked.length, 1);
});
test('a stale older revision never overwrites newer data', () => {
  const stored = stampSection(stampSection({}, 'roles', {a:['floater']}), 'roles', {a:['floater'], b:['floater']});
  const stale = stampSection({}, 'roles', {c:['floater']});
  const out = mergeV4(stored, stale);
  assert.equal(Object.keys(out.v4.roles).length, 2); assert.deepEqual(out.conflicts, ['roles']);
});
test('reviews from two organisers are unioned, not conflicted', () => {
  const a = stampSection({}, 'review', addPerformance(empty(), {players:['p1'], categories:['Gathering'], by:'O1', id:'1'}).review);
  const b = stampSection({}, 'review', addPerformance(empty(), {players:['p2'], categories:['Looting'], by:'O2', id:'2'}).review);
  const out = mergeV4(a, b);
  assert.deepEqual(out.conflicts, []); assert.equal(Object.keys(out.v4.review.performance).length, 2);
});
test('validation rejects unknown keys, oversize and malformed sections', () => {
  assert.doesNotThrow(() => validateV4({strategy:recommendedStrategy(4), rev:{strategy:1}}));
  assert.throws(() => validateV4({surprise:1}), /Invalid/);
  assert.throws(() => validateV4({allocationMode:'weights'}), /allocation/);
  assert.throws(() => validateV4({battle:{messages:{a:{text:'x'.repeat(5000)}}}}), /messages/);
  assert.throws(() => validateV4({review:{coordination:[{players:['a'], context:'x'}]}}), /review/);
  assert.throws(() => validateV4({battle:{messages:Object.fromEntries(Array.from({length:60}, (_, i) => ['m' + i, {text:'x'.repeat(4000)}]))}, review:{notes:Array.from({length:100}, () => ({text:'y'.repeat(2000)}))}, roles:{}}), /too large/);
  assert.ok(MAX_V4_BYTES > 100000);
});
test('server validator checks plan.v4', () => {
  const plan = v4 => ({occurrenceId:'["foundry","HOT",1]', teamCount:4, registrations:{}, registeredUnder:{}, teams:{}, assignments:{}, v4});
  const data = v4 => ({players:[], foundry:{eventPlans:{'["foundry","HOT",1]':plan(v4)}}});
  assert.doesNotThrow(() => validateEventPlannerData(data({allocationMode:'equal'})));
  assert.throws(() => validateEventPlannerData(data({allocationMode:'nope'})), /allocation/);
});
test('reusable strategy keeps priorities but never power, teams, attendance, messages or review', () => {
  const v4 = {strategy:{...recommendedStrategy(4), gathering:{size:6, team:'Pink', approved:true}, looting:{mode:'teams', teams:['Blue'], players:['p1']}}, battle:{messages:{a:{text:'x'}}}, review:{notes:[{text:'n'}]}, accepted:{teams:true}, allocationMode:'priority'};
  const reuse = reusableStrategy(v4);
  assert.deepEqual(Object.keys(reuse).sort(), ['allocationMode', 'rev', 'strategy']);
  assert.equal(reuse.strategy.gathering.approved, undefined); assert.deepEqual(reuse.strategy.looting.players, []);
  assert.equal(JSON.stringify(reuse).includes('"p1"'), false);
});

import {duplicatedPlan} from '../src/services/eventLifecycle.js';
import {updateEventPlanner, plannerSlot, plannerKey} from '../src/services/eventPlanner.js';
test('duplicating with strategy carries priorities, not power/teams/attendance/messages/reviews', () => {
  const source = {occurrenceId:'["foundry","HOT",1]:old', teamCount:5, registrations:{a:'join'}, registeredUnder:{a:'HOT'}, teams:{a:'Blue'}, assignments:{a:'Boiler Room'},
    powerByPlayer:{a:1234}, v4:{strategy:recommendedStrategy(5), battle:{messages:{x:{text:'t'}}}, review:{notes:[{text:'n'}]}, accepted:{teams:true}}, date:'2026-01-01', time:'10:00', lifecycle:'draft'};
  const workspace = {players:[{id:'a', membershipStatus:'active'}], foundry:{eventArchives:{[source.occurrenceId]:{kind:'foundry', alliance:'HOT', legion:1, plan:source}}}};
  const copy = duplicatedPlan(workspace, {kind:'foundry', alliance:'HOT', legion:1, occurrenceId:'["foundry","HOT",1]:new', sourceOccurrenceId:source.occurrenceId, include:{strategy:true}});
  assert.ok(copy.plan.v4.strategy); assert.equal(copy.plan.teamCount, 5);
  assert.deepEqual(copy.plan.teams, {}); assert.equal(copy.plan.v4.battle, undefined); assert.equal(copy.plan.v4.review, undefined); assert.equal(copy.plan.powerByPlayer, undefined);
  const without = duplicatedPlan(workspace, {kind:'foundry', alliance:'HOT', legion:1, occurrenceId:'["foundry","HOT",1]:new2', sourceOccurrenceId:source.occurrenceId, include:{}});
  assert.equal(without.plan.v4, undefined);
});
