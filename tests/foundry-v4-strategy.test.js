import test from 'node:test';
import assert from 'node:assert/strict';
import {rankGroups, recommendedStrategy, resolveStrategy, validateStrategy, moveRow, setOwner, toggleSupport, ignoreBuilding, includeBuilding, setHandover, setGathering, setTeamCount, ownership, boilerOwner} from '../src/services/foundryV4/strategy.js';

const rows = (...ids) => ids.map(b => ({b, team:'Blue'}));

test('consecutive same type and points share a dense rank', () => {
  const groups = rankGroups(rows('repair-1', 'repair-2', 'repair-3', 'prototype-1'));
  assert.deepEqual(groups.map(g => [g.rank, g.items.map(i => i.b)]), [[1, ['repair-1', 'repair-2', 'repair-3']], [2, ['prototype-1']]]);
  assert.equal(groups[0].equal, true); assert.equal(groups[1].equal, false);
});
test('a different building between them splits a group, and rejoining makes a new rank', () => {
  const split = rankGroups(rows('repair-1', 'boiler', 'repair-2'));
  assert.deepEqual(split.map(g => g.rank), [1, 2, 3]); assert.equal(split.every(g => !g.equal), true);
  const rejoined = rankGroups(rows('repair-1', 'boiler', 'repair-2', 'repair-3'));
  assert.deepEqual(rejoined.map(g => [g.rank, g.items.length]), [[1, 1], [2, 1], [3, 2]]);
});
test('different types never merge even with equal points (Boiler Room, Transit, Munitions, Mercenary all 240)', () => {
  const groups = rankGroups(rows('boiler', 'transit', 'munitions', 'mercenary'));
  assert.deepEqual(groups.map(g => g.rank), [1, 2, 3, 4]);
});
test('moving a row re-derives ranks (split and rejoin)', () => {
  let s = recommendedStrategy(4);
  const start = resolveStrategy(s, 4);
  assert.equal(start.opening.groups.find(g => g.items.some(i => i.b === 'repair-1')).items.length, 4, 'four repair facilities form one equal group');
  const at = s.phases.opening.ranked.findIndex(r => r.b === 'repair-2');
  s = moveRow(s, 'opening', at, s.phases.opening.ranked.length - 1, 4);
  const after = resolveStrategy(s, 4);
  assert.notEqual(after.opening.ranked.at(-1).b, 'repair-1');
  const repairGroups = after.opening.groups.filter(g => g.items.some(i => i.b.startsWith('repair')));
  assert.equal(repairGroups.length, 2, 'repair group split by the separated row');
});
test('ignored buildings have neither rank nor team; including adds at the end with one team', () => {
  let s = recommendedStrategy(4);
  s = ignoreBuilding(s, 'opening', 'transit', 4);
  const r = resolveStrategy(s, 4);
  assert.ok(r.opening.ignored.includes('transit')); assert.equal(r.opening.ranked.some(x => x.b === 'transit'), false);
  s = includeBuilding(s, 'opening', 'transit', 'Green', 4);
  assert.deepEqual(resolveStrategy(s, 4).opening.ranked.at(-1), {b:'transit', team:'Green'});
});
test('exactly one owner; support optional, never the owner, no duplicates', () => {
  let s = recommendedStrategy(4);
  const owner = s.phases.opening.ranked.find(r => r.b === 'prototype-1').team;
  assert.equal(toggleSupport(s, 'opening', 'prototype-1', owner, 4), s, 'owner cannot support itself');
  s = toggleSupport(s, 'opening', 'prototype-1', 'Pink', 4); s = toggleSupport(s, 'opening', 'prototype-1', 'Pink', 4);
  assert.equal(s.phases.opening.ranked.find(r => r.b === 'prototype-1').support, undefined, 'toggle twice removes');
  s = toggleSupport(s, 'opening', 'prototype-1', 'Green', 4);
  s = setOwner(s, 'opening', 'prototype-1', 'Green', 4);
  assert.equal(s.phases.opening.ranked.find(r => r.b === 'prototype-1').support, undefined, 'new owner removed from support');
  assert.deepEqual(validateStrategy(s, 4), []);
  const bad = {phases:{opening:{ranked:[{b:'prototype-1', team:'Purple'}, {b:'prototype-1', team:'Blue'}, {b:'imperial', team:'Blue'}]}}};
  assert.equal(validateStrategy(bad, 4).length, 3);
});
test('main battle carries opening forward by default and adds the three new buildings', () => {
  const s = recommendedStrategy(4);
  const r = resolveStrategy(s, 4);
  assert.equal(r.main.ranked.length, 11); assert.equal(r.main.customised, false);
  assert.equal(r.main.ranked[0].b, 'imperial', 'highest points per minute leads');
  for (const row of r.opening.ranked) assert.equal(r.main.ranked.find(x => x.b === row.b).team, row.team, 'assignments carried forward: ' + row.b);
  // opening edits propagate while main is not customised
  const edited = setOwner(s, 'opening', 'repair-1', 'Pink', 4);
  assert.equal(resolveStrategy(edited, 4).main.ranked.find(x => x.b === 'repair-1').team, 'Pink');
});
test('customising main snapshots it; later opening edits no longer change it; new objectives can be reprioritised', () => {
  let s = recommendedStrategy(4);
  const first = resolveStrategy(s, 4).main.ranked;
  const imperialAt = first.findIndex(r => r.b === 'imperial');
  s = moveRow(s, 'main', imperialAt, first.length - 1, 4);
  let r = resolveStrategy(s, 4);
  assert.equal(r.main.customised, true); assert.equal(r.main.ranked.at(-1).b, 'imperial');
  s = setOwner(s, 'opening', 'repair-1', 'Pink', 4);
  r = resolveStrategy(s, 4);
  assert.notEqual(r.main.ranked.find(x => x.b === 'repair-1').team, 'Pink', 'customised main is independent of opening');
  assert.equal(r.mainConfirmed, true);
});
test('Boiler team becomes the gathering team with the same colour; default four, configurable', () => {
  const s = recommendedStrategy(5);
  assert.equal(boilerOwner(s), 'Purple');
  const r = resolveStrategy(s, 5);
  assert.equal(r.gathering.team, 'Purple'); assert.equal(r.gathering.size, 4); assert.equal(r.gathering.source, 'boiler');
  assert.equal(resolveStrategy(setGathering(s, {size:6}, 5), 5).gathering.size, 6);
  assert.deepEqual(ownership(r, 'opening').Purple, ['boiler']);
});
test('handover: transfer, defenders, abandon, decide', () => {
  const s = recommendedStrategy(5);
  const boilerAfter = r => r.main.ranked.find(x => x.b === 'boiler');
  let r = resolveStrategy(setHandover(s, {mode:'transfer', to:'Green'}, 5), 5);
  assert.equal(boilerAfter(r).team, 'Green'); assert.equal(r.warnings.some(w => w.id === 'handover-target'), false);
  r = resolveStrategy(setHandover(s, {mode:'transfer', to:'Purple'}, 5), 5);
  assert.ok(r.warnings.some(w => w.id === 'handover-target'), 'transfer to the gathering team is invalid');
  r = resolveStrategy(setHandover(s, {mode:'defenders', defenders:2}, 5), 5);
  assert.equal(boilerAfter(r).team, 'Purple'); assert.equal(r.handoverNotes.defenders, 2);
  r = resolveStrategy(setHandover(s, {mode:'defenders', defenders:99}, 5), 5);
  assert.equal(r.handoverNotes.defenders, 3, 'defenders cannot exceed gatherers available');
  r = resolveStrategy(setHandover(s, {mode:'abandon'}, 5), 5);
  assert.equal(boilerAfter(r), undefined); assert.ok(r.main.ignored.includes('boiler'));
  r = resolveStrategy(s, 5);
  assert.equal(r.handoverNotes.decide, true);
  assert.ok(r.warnings.find(w => w.id === 'handover-decide'), 'decide-during-battle is valid but flags coverage uncertainty');
  assert.equal(r.warnings.find(w => w.id === 'handover-decide').level, 'info');
});
test('ignored Boiler proposes an alternate gathering team that needs organiser approval', () => {
  let s = ignoreBuilding(recommendedStrategy(4), 'opening', 'boiler', 4);
  let r = resolveStrategy(s, 4);
  assert.equal(r.gathering.team, null); assert.ok(r.gathering.proposal); assert.ok(r.warnings.some(w => w.id === 'no-gathering'));
  const proposal = r.gathering.proposal;
  assert.equal(resolveStrategy(setGathering(s, {team:proposal}, 4), 4).gathering.team, null, 'a proposal alone is not approval');
  s = setGathering(s, {team:proposal, approved:true}, 4);
  r = resolveStrategy(s, 4);
  assert.equal(r.gathering.team, proposal); assert.equal(r.gathering.source, 'organiser');
  assert.ok(r.warnings.some(w => w.id === 'boiler-needed'), 'sheet note about the Boiler Room is surfaced');
});
test('conflicting concurrent duties are flagged with problem and action', () => {
  let s = recommendedStrategy(4);
  const gatherer = resolveStrategy(s, 4).gathering.team;
  const w = resolveStrategy(s, 4).warnings.find(x => x.id === 'gathering-conflict');
  // in a 4-team default the Boiler team also owns other buildings, so the conflict must be reported
  assert.ok(w, 'gathering team ' + gatherer + ' also owns buildings'); assert.ok(w.problem && w.action);
  const dedicated = resolveStrategy(recommendedStrategy(5), 5);
  assert.equal(dedicated.warnings.some(x => x.id === 'gathering-conflict'), false);
});
test('team count change keeps every row owned by a valid team', () => {
  const s = setTeamCount(recommendedStrategy(6), 3);
  assert.deepEqual(validateStrategy(s, 3), []);
});
test('recommendation is deterministic', () => assert.deepEqual(recommendedStrategy(4), recommendedStrategy(4)));
test('warnings are scoped to the phase they concern', () => {
  const r = resolveStrategy(recommendedStrategy(4), 4);
  assert.ok(r.warnings.length > 0 && r.warnings.every(w => w.phase === 'main'), 'a sensible default raises no opening-phase warnings');
  assert.deepEqual(resolveStrategy({phases:{opening:{ranked:[]}}}, 4).warnings.map(w => [w.id, w.phase]).filter(([id]) => id === 'no-opening'), [['no-opening', 'opening']]);
});

// ---- explicit decisions: suggested, unsaved and confirmed are different things ----
import {suggestedStrategy, confirmTeams, teamsConfirmed, applySuggestedAssignments, strategySteps} from '../src/services/foundryV4/strategy.js';
const resizeTeams = setTeamCount, resolveS = resolveStrategy;
test('a suggested strategy carries no teams and is not stored or confirmed', () => {
  const s = suggestedStrategy();
  assert.equal(s.phases.opening.ranked.length, 8); assert.ok(s.phases.opening.ranked.every(row => row.team === null));
  assert.equal(teamsConfirmed(s), false); assert.equal(teamsConfirmed(null), false);
  assert.equal(strategySteps(null, 5).current, 'teams');
});
test('an organiser who has saved a strategy before keeps it as confirmed', () => {
  const legacy = recommendedStrategy(5);
  assert.equal(teamsConfirmed(legacy), true, 'legacy strategies have no flag but have teams assigned');
  assert.equal(strategySteps({...legacy, mainConfirmed:true}, 5).done.assign, true);
});
test('new-flow steps need an explicit confirmation for teams and main battle', () => {
  let s = confirmTeams(null, 5); assert.equal(s.teamsConfirmed, true);
  assert.equal(strategySteps(s, 5).current, 'rank');
  s = {...s, phases:{opening:suggestedStrategy().phases.opening}};
  assert.equal(strategySteps(s, 5).current, 'assign');
  s = applySuggestedAssignments(s, 'opening', 5);
  assert.equal(strategySteps(s, 5).current, 'main', 'assignments done, main battle still open');
  const main = resolveS(s, 5).main.ranked;
  assert.ok(main.filter(row => ['imperial', 'munitions', 'mercenary'].includes(row.b)).every(row => row.team === null), 'carrying the opening forward does not decide who holds the new buildings');
  s = applySuggestedAssignments(s, 'main', 5);
  assert.equal(strategySteps(s, 5).current, 'main', 'customising the main battle is not confirming it');
  s = {...s, mainConfirmed:true};
  assert.equal(strategySteps(s, 5).current, 'done');
});
test('applying suggestions fills only buildings without a team', () => {
  let s = confirmTeams(null, 5); s = {...s, phases:{opening:suggestedStrategy().phases.opening}};
  s = setOwner(s, 'opening', 'boiler', 'Pink', 5);
  const applied = applySuggestedAssignments(s, 'opening', 5);
  assert.equal(applied.phases.opening.ranked.find(row => row.b === 'boiler').team, 'Pink');
  assert.ok(applied.phases.opening.ranked.every(row => row.team));
  assert.equal(applySuggestedAssignments(applied, 'opening', 5), applied, 'nothing to fill: unchanged');
});
test('reducing the team count unassigns buildings instead of silently reassigning them', () => {
  const s = resizeTeams(recommendedStrategy(5), 3);
  assert.ok(s.phases.opening.ranked.some(row => row.team === null));
  assert.ok(s.phases.opening.ranked.every(row => row.team === null || ['Blue', 'Yellow', 'Green'].includes(row.team)));
});
test('a confirmation belongs to the team count it was given for', () => {
  const s = confirmTeams(null, 5);
  assert.equal(strategySteps(s, 5).done.teams, true);
  assert.equal(strategySteps(s, 3).done.teams, false, 'changing the count asks for a new confirmation');
});
test('the opening list cannot be emptied by ignoring its last building', () => {
  const s = {...confirmTeams(null, 5), phases:{opening:{ranked:[{b:'boiler', team:'Blue'}]}}};
  assert.equal(ignoreBuilding(s, 'opening', 'boiler', 5), s);
});
