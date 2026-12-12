import test from 'node:test';
import assert from 'node:assert/strict';
import {BUILDINGS, openRate, theoreticalPoints, PHASES, BUILDING} from '../src/services/foundry/battlefield.js';
import {battleOf, emptyBattle, applyPreset, resolve, byTeam, strategyWarnings, coverage, preserveIntentional, suggestResponsibilities, strategyForLibrary, strategyCompatibility, applyStrategy} from '../src/services/foundry/strategy.js';
import {timeline, readiness, planFingerprintFull} from '../src/services/foundry/plan.js';
import {teamInstructions, fullPlan, changeOnly, planSnapshot, contradictions} from '../src/services/foundry/instructions.js';
import {applyBattlePatches, diffPatches, invertPatches, validateBattle} from '../src/services/foundry/battleOps.js';
import {replacementOptions, leaderLanguage, dependency, suggestLeaders} from '../src/services/foundry/intelligence.js';
import {saveStrategy, deleteStrategy, libraryOf} from '../src/services/foundry/library.js';
import {auditPalette, appearanceWarnings, PALETTE} from '../src/services/foundry/appearance.js';
import {setRelationship} from '../src/services/foundry/relationships.js';
import {updateEventPlanner, plannerKey, plannerSlot} from '../src/services/eventPlanner.js';
import {applyTeamOp} from '../src/services/teamPlanning.js';

const T4 = ['Blue', 'Yellow', 'Green', 'Pink'];

test('battlefield: verified totals and theoretical points clamp to the open window', () => {
  assert.equal(BUILDINGS.length, 11);
  assert.equal(openRate(0), 5280); assert.equal(openRate(15), 7560);
  assert.equal(BUILDING.boiler.perMinute + BUILDING.repair3.perMinute, 840);
  assert.deepEqual(theoreticalPoints('imperial', {start: 0, end: 30}), {minutes: 15, points: 27000, perMinute: 1800, first: 9000});
  assert.equal(theoreticalPoints('imperial', {start: 0, end: 30, includeFirst: true}).points, 36000);
  assert.equal(theoreticalPoints('workshops'), null, 'unverified workshop scoring is never invented');
});

test('strategy: phase availability, inheritance and suggested coverage', () => {
  const b = applyPreset(emptyBattle(), 'balanced', T4);
  const r = resolve(b, T4);
  assert.equal(r.opening.imperial.state, 'closed'); assert.equal(r.expansion.imperial.state, 'assigned');
  assert.equal(BUILDINGS.filter(x => r.opening[x.id].state === 'assigned').length, 8);
  assert.equal(r.expansion.boiler.inherited, true);
  const cov = coverage(b, T4);
  assert.equal(cov[0].openRate, 5280); assert.equal(cov[1].openRate, 7560); assert.equal(cov[0].uncoveredRate, 0);
  const loads = T4.map(t => byTeam(b, T4)[t][1].buildings.length);
  assert.ok(Math.max(...loads) - Math.min(...loads) <= 1, 'workload spread across teams: ' + loads);
  assert.deepEqual(b.priorities[0], ['imperial', 'proto1', 'proto2'], 'equal priority within a group');
});

test('strategy: Boiler team gathers at 30 with explicit handover, no duplicate membership', () => {
  let b = applyPreset(emptyBattle(), 'gathering', T4);
  const team = b.gather.team;
  assert.equal(resolve(b, T4).opening.boiler.team, team);
  let r = resolve(b, T4);
  assert.equal(r.final.boiler.needsHandover, true);
  assert.ok(strategyWarnings(b, T4).some(w => w.key === 'handover:boiler' && /needs a handover after 30 minutes/.test(w.text)));
  b = {...b, gather: {...b.gather, handover: {boiler: 'decide', repair3: 'undefended'}}};
  r = resolve(b, T4);
  assert.equal(r.final.boiler.state, 'decide');
  const tl = timeline({teamCount: 4, battle: b, teams: {}, registrations: {}}, T4);
  assert.equal(tl.blocks.filter(x => x.kind === 'gather').length, 1);
  assert.equal(tl.blocks.find(x => x.kind === 'gather').start, 30);
  const other = T4.find(t => t !== team);
  b = {...b, gather: {...b.gather, handover: {boiler: 'team:' + other}}};
  assert.equal(resolve(b, T4).final.boiler.team, other);
  assert.ok(timeline({teamCount: 4, battle: b}, T4).links.some(l => l.building === 'boiler' && l.at === 30 && l.to === other));
});

test('strategy: intentional omissions survive generation and reuse; reuse never carries registrations', () => {
  const b = {...applyPreset(emptyBattle(), 'balanced', T4)};
  b.responsibilities.opening.transit = {state: 'undefended'};
  const regenerated = preserveIntentional(b.responsibilities, suggestResponsibilities(b, T4));
  assert.equal(regenerated.opening.transit.state, 'undefended');
  const saved = strategyForLibrary(b, 'Weekend plan');
  assert.equal(saved.battle.registrations, undefined);
  const applied = applyStrategy({notes: [{text: 'keep'}]}, saved);
  assert.equal(applied.responsibilities.opening.transit.state, 'undefended');
  assert.equal(applied.notes[0].text, 'keep');
  assert.equal(strategyCompatibility(saved, ['Blue', 'Yellow']).ok, false);
});

test('plan: 23 combatants may plan but are never ready; next action follows decisions', () => {
  const regs = Object.fromEntries(Array.from({length: 23}, (_, i) => ['p' + i, 'join']));
  const slot = {...plannerSlot(null, 'foundry', 'ARC', 1), registrations: regs, teamCount: 4};
  let r = readiness(slot);
  assert.equal(r.next.id, 'strategy'); assert.equal(r.ready, false); assert.equal(r.incomplete, true);
  const teams = Object.fromEntries(Object.keys(regs).map((id, i) => [id, T4[i % 4]]));
  const full = {...slot, teams, teamLeaders: {Blue: 'p0', Yellow: 'p1', Green: 'p2', Pink: 'p3'}, battle: applyPreset(emptyBattle(), 'balanced', T4)};
  r = readiness(full, {players: Object.keys(regs).map(id => ({id, hasPower: true, power: 1000}))});
  assert.equal(r.items.filter(i => i.blocking).length, 0);
  assert.equal(r.ready, false, 'incomplete roster is not ready');
  assert.equal(r.next.id, 'share');
});

test('battle ops: different fields merge, same field conflicts, stale undo cannot overwrite', () => {
  const base = applyPreset(emptyBattle(), 'balanced', T4);
  const a = applyBattlePatches(base, [{path: 'mode', value: 'advanced', base: 'simple'}], {id: 'op-aaaa1'});
  assert.equal(a.status, 'applied');
  const b = applyBattlePatches(a.battle, [{path: 'responsibilities.opening.transit', value: {state: 'decide'}, base: base.responsibilities.opening.transit}], {id: 'op-bbbb1'});
  assert.equal(b.status, 'applied'); assert.equal(b.battle.mode, 'advanced');
  const stale = applyBattlePatches(b.battle, [{path: 'mode', value: 'simple', base: 'compact-old'}]);
  assert.equal(stale.status, 'conflict');
  const undo = applyBattlePatches(b.battle, invertPatches([{path: 'mode', value: 'advanced', base: 'simple'}]));
  assert.equal(undo.status, 'applied');
  const other = applyBattlePatches(b.battle, [{path: 'mode', value: 'simple', base: 'advanced'}]).battle;
  const otherEdit = applyBattlePatches(other, [{path: 'mode', value: 'advanced', base: 'simple'}]).battle;
  assert.equal(applyBattlePatches({...otherEdit, mode: 'simple'}, invertPatches([{path: 'responsibilities.opening.transit', value: {state: 'undefended'}, base: null}])).status, 'conflict');
  assert.equal(applyBattlePatches(base, [{path: '__proto__.x', value: 1, base: null}]).status, 'rejected');
  assert.equal(validateBattle({mode: 'x'}), 'Invalid planning style.');
  assert.equal(diffPatches(base, {...base, mode: 'advanced', roles: {Pink: 'gathering'}}).length, 1, 'roles are never stored in the battle plan');
});

test('battle ops flow through the shared planner update and stay in one plan record', () => {
  const ws = {players: [], foundry: {}};
  const slot = plannerSlot(ws.foundry, 'foundry', 'ARC', 1);
  const next = updateEventPlanner(ws, {kind: 'foundry', alliance: 'ARC', legion: 1, expectedOccurrenceId: slot.occurrenceId,
    battleOp: {id: 'op-cccc1', patches: [{path: 'mode', value: 'advanced', base: 'simple'}]}});
  assert.equal(plannerSlot(next.foundry, 'foundry', 'ARC', 1).battle.mode, 'advanced');
  const saved = saveStrategy({}, 'foundry', 'ARC', {itemId: 'st-1', item: {name: 'Weekend', battle: {mode: 'simple', registrations: {x: 'join'}, teamLocks: {x: true}}}});
  assert.equal(libraryOf(saved.prefs, 'foundry', 'ARC').strategies['st-1'].name, 'Weekend');
  assert.equal(libraryOf(saved.prefs, 'foundry', 'ARC').strategies['st-1'].battle.registrations, undefined, 'never carries registrations');
  assert.equal(libraryOf(saved.prefs, 'foundry', 'ARC').strategies['st-1'].battle.teamLocks, undefined, 'never carries locks');
  assert.deepEqual(libraryOf(saved.prefs, 'canyon', 'ARC').strategies, {}, 'Canyon library is separate');
  assert.equal(saveStrategy(saved.prefs, 'foundry', 'ARC', {itemId: 'st-1', item: {name: 'Weekend 2', battle: {}}, expected: 0}).reason, 'stale');
  assert.equal(deleteStrategy(saved.prefs, 'foundry', 'ARC', 'st-1').status, 'applied');
});

test('deployed team ops enforce hard rules on manual move, swap and generated balance; groups move together', () => {
  const regs = {A: 'join', B: 'join', C: 'join', D: 'join', E: 'join'};
  const slot = {...plannerSlot(null, 'foundry', 'ARC', 1), registrations: regs, teamCount: 2, teams: {A: 'Blue', B: 'Blue', C: 'Yellow', D: 'Yellow', E: 'Yellow'}};
  let prefs = setRelationship({}, 'A', 'B', 'together'); prefs = setRelationship(prefs, 'A', 'D', 'apart');
  const ctx = {prefs, now: 1};
  assert.equal(applyTeamOp(slot, {id: 'op-move-0001', type: 'move', playerId: 'A', to: 'Yellow'}, ctx).status, 'rejected');
  const group = applyTeamOp({...slot, teams: {...slot.teams, D: 'Blue', C: 'Yellow'}}, {id: 'op-move-0003', type: 'move', playerId: 'B', to: 'Yellow'}, {prefs: setRelationship({}, 'A', 'B', 'together')});
  assert.equal(group.status, 'applied'); assert.equal(group.slot.teams.A, 'Yellow');
  assert.equal(applyTeamOp(slot, {id: 'op-swap-0001', type: 'swap', a: 'B', b: 'C'}, ctx).status, 'rejected');
  assert.equal(applyTeamOp(slot, {id: 'op-bal-0001', type: 'apply-balance', result: {baseRevision: 0, teamCount: 2, teams: {A: 'Blue', B: 'Yellow', C: 'Yellow', D: 'Blue', E: 'Yellow'}, assignments: {}, teamLeaders: {}}}, ctx).status, 'rejected');
  assert.equal(applyTeamOp(slot, {id: 'op-move-0004', type: 'move', playerId: 'E', to: 'Blue'}, ctx).status, 'applied');
});

test('instructions: action-first wording, combined phases, handover wording, copy excludes private data', () => {
  let b = applyPreset(emptyBattle(), 'gathering', T4);
  b = {...b, gather: {...b.gather, handover: {boiler: 'decide', repair3: 'decide'}}};
  const team = b.gather.team;
  const regs = {a: 'join', b: 'join', s: 'sub'};
  const slot = {teamCount: 4, battle: b, registrations: regs, teams: {a: team, b: 'Blue'}, teamLeaders: {[team]: 'a'}};
  const names = {a: 'Alex', b: 'Robin', s: 'Sam'};
  const text = teamInstructions(slot, team, {names});
  assert.match(text, /0–30 min: Capture and defend /);
  assert.match(text, /At 30 min: Move to Weapon Workshops and gather, following commander handover instructions\./);
  assert.match(text, /Boiler Room handover: decide during battle\./);
  assert.doesNotMatch(text, /confirm/i, 'no invented confirmation gate');
  const full = fullPlan(slot, {names, alliance: 'ARC', legion: 1});
  assert.match(full, /\(equal priority\)/); assert.match(full, /Substitutes: only enter when called\./);
  const prefs = setRelationship({}, 'a', 'b', 'apart');
  assert.doesNotMatch(full, /apart|Keep apart|Works well/, 'private relationships never exported: ' + JSON.stringify(prefs).length);
  const snap = planSnapshot(slot);
  const changed = {...slot, teams: {...slot.teams, s: team}, registrations: {...regs, s: 'join'}};
  const diff = changeOnly(changed, snap, {names});
  assert.match(diff, /Sam joins/); assert.match(diff, /Unchanged: Blue team\./);
  assert.notEqual(planFingerprintFull(slot, names), planFingerprintFull(changed, names));
  assert.ok(contradictions({...slot, battle: {...b, templates: {floater: 'Hold Imperial Foundry with Zed'}}}, {names: {z: 'Zed'}}).some(c => c.type === 'stale'));
});

test('intelligence: replacement keeps unaffected teams, flags leader review, respects hard rules', () => {
  const entries = ['a', 'b', 'c', 'd', 's1', 's2'].map((id, i) => ({id, power: 10000 + i * 100, hasPower: true, languages: [i % 2 ? 'English' : 'Korean']}));
  const slot = {registrations: {a: 'join', b: 'join', c: 'join', d: 'join', s1: 'sub', s2: 'sub'}, teams: {a: 'Blue', b: 'Blue', c: 'Yellow', d: 'Yellow'}, teamLeaders: {Blue: 'a'}};
  const prefs = setRelationship({}, 's1', 'b', 'apart');
  const r = replacementOptions(slot, 'a', entries, prefs);
  assert.equal(r.team, 'Blue'); assert.equal(r.wasLeader, 'Blue');
  assert.equal(r.options[0].id, 's2'); assert.equal(r.options.find(o => o.id === 's1').ok, false);
  assert.ok(r.leaderSuggestions.length >= 1);
  assert.equal(leaderLanguage(entries[0], entries.slice(0, 4)).kind, 'gap');
  assert.equal(dependency(entries.slice(0, 2)).player, 'b');
  assert.equal(suggestLeaders(entries.slice(0, 3), {a: {voice: true, strategy: true}})[0].id, 'a', 'leader is not simply the strongest');
});

test('appearance: palette audited for contrast and identical colours warned', () => {
  const audit = auditPalette();
  assert.equal(PALETTE.length, 24);
  assert.ok(audit.minContrast >= 3, 'all swatches readable on canvas: ' + audit.minContrast.toFixed(2));
  assert.ok(appearanceWarnings([{id: 'Blue', name: 'Blue', colour: '#789BCB'}, {id: 'Yellow', name: 'Yellow', colour: '#789BCB'}])[0].text.includes('same colour'));
});

test('team roles come from the deployed team identity, never a second store', () => {
  const slot = {teamCount: 4, teamMeta: {Pink: {name: 'Pink', colour: '#C58EA9', role: 'gather'}, Green: {role: 'standard'}}};
  assert.deepEqual(battleOf(slot).roles, {Pink: 'gathering'});
  assert.equal(diffPatches(emptyBattle(), {...emptyBattle(), roles: {Blue: 'looting'}}).length, 0);
});
