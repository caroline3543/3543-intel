import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerSlot} from '../src/services/eventPlanner.js';
import {applyPreset, emptyBattle, resolve, byTeam, defaultPreset, presetAvailable, suggestResponsibilities} from '../src/services/foundry/strategy.js';
import {timeline, blocksForTeam, blocksForBuilding} from '../src/services/foundry/plan.js';
import {teamInstructions} from '../src/services/foundry/instructions.js';

const T4 = ['Blue', 'Yellow', 'Green', 'Pink'];
const owners = (r, phase, id) => [r[phase][id].team, ...(r[phase][id].shared || [])];

test('Usual four-team plan: each team holds its side; Blue and Yellow share Imperial Foundry', () => {
  assert.equal(defaultPreset(4), 'usual');
  assert.equal(defaultPreset(3), 'balanced');
  assert.equal(presetAvailable('usual', 5), false);
  const r = resolve(applyPreset(emptyBattle(), 'usual', T4), T4);
  const expected = {boiler: ['Blue'], proto1: ['Blue'], imperial: ['Blue', 'Yellow'], proto2: ['Yellow'], transit: ['Yellow'],
    repair1: ['Green'], repair3: ['Green'], munitions: ['Green'], repair4: ['Pink'], repair2: ['Pink'], mercenary: ['Pink']};
  for (const [id, teams] of Object.entries(expected)) assert.deepEqual(owners(r, 'final', id), teams, id);
  const T = byTeam(applyPreset(emptyBattle(), 'usual', T4), T4);
  assert.ok(T.Yellow[2].buildings.includes('imperial'));
  assert.deepEqual(T.Yellow[2].sharedWith.imperial, ['Blue']);
});

test('Usual plan without a stored preset is the 4-team default; other team counts keep the general suggestion', () => {
  const usual = suggestResponsibilities(emptyBattle(), T4);
  assert.deepEqual(usual.expansion.imperial, {state: 'assigned', team: 'Blue', shared: ['Yellow']});
  const three = suggestResponsibilities(emptyBattle(), T4.slice(0, 3));
  assert.equal(three.expansion?.imperial?.shared, undefined);
});

test('Shared building appears in both team lanes, once per building, and in both teams’ instructions', () => {
  const slot = {...plannerSlot(null, 'foundry', 'ARC', 1), teamCount: 4, battle: applyPreset(emptyBattle(), 'usual', T4)};
  const tl = timeline(slot, T4);
  assert.ok(blocksForTeam(tl, 'Blue').some(b => b.building === 'imperial'));
  assert.ok(blocksForTeam(tl, 'Yellow').some(b => b.building === 'imperial'));
  assert.equal(blocksForBuilding(tl, 'imperial').length, 1, 'one block per building, not one per sharing team');
  assert.match(teamInstructions(slot, 'Yellow', {includeRoster: false}), /Imperial Foundry \(with Blue\)/);
  assert.match(teamInstructions(slot, 'Blue', {includeRoster: false}), /Imperial Foundry \(with Yellow\)/);
});

test('When a sharing team leaves to gather, the other team keeps the shared building', () => {
  const battle = {...applyPreset(emptyBattle(), 'usual', T4), gather: {team: 'Blue', scope: 'team', players: [], handover: {}}};
  const r = resolve(battle, T4);
  assert.deepEqual(owners(r, 'final', 'imperial'), ['Yellow']);
  assert.equal(r.final.imperial.needsHandover, undefined);
});
