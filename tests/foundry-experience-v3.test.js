import test from 'node:test';
import assert from 'node:assert/strict';
import {updateEventPlanner, plannerSlot, plannerKey} from '../src/services/eventPlanner.js';
import {applyPreset, emptyBattle, resolve} from '../src/services/foundry/strategy.js';
import {timeline} from '../src/services/foundry/plan.js';
import {teamInstructions} from '../src/services/foundry/instructions.js';
import {formatTroopPower} from '../src/services/troopPower.js';
import {sharedData} from '../roster-site/shared/workspace.js';

const T4 = ['Blue', 'Yellow', 'Green', 'Pink'];

test('V3: targeted replacement resolves its own vacancy and leaves other teams unchanged', () => {
  const regs = {a: 'join', b: 'join', c: 'join', d: 'join', s: 'sub'};
  const plan = {...plannerSlot(null, 'foundry', 'ARC', 1), registrations: regs, registeredUnder: Object.fromEntries(Object.keys(regs).map(id => [id, 'ARC'])), teamCount: 2, teams: {a: 'Blue', b: 'Blue', c: 'Yellow', d: 'Yellow'}};
  const ws = sharedData({players: Object.keys(regs).map(id => ({id, allianceTag: 'ARC'})), foundry: {eventPlans: {[plannerKey('foundry', 'ARC', 1)]: plan}}});
  const next = updateEventPlanner(ws, {kind: 'foundry', alliance: 'ARC', legion: 1, expectedOccurrenceId: plan.occurrenceId,
    teamOp: {type: 'replace', id: 'replace-v3-1', expectedRevision: 0, leaving: 'a', playerId: 's', to: 'Blue'}});
  const slot = plannerSlot(next.foundry, 'foundry', 'ARC', 1);
  assert.equal(slot.teams.s, 'Blue'); assert.notEqual(slot.registrations.a, 'join');
  assert.equal(slot.teams.c, 'Yellow'); assert.equal(slot.teams.d, 'Yellow'); assert.equal(slot.teams.b, 'Blue');
  assert.equal(slot.teamVacancies?.a, undefined, 'the vacancy the replacement filled is not left as a decision');
});

test('V3: one responsibility per building — the 30-minute handover drives map, timeline and instructions alike', () => {
  let battle = applyPreset(emptyBattle(), 'gathering', T4);
  const team = battle.gather.team;
  battle = {...battle, gather: {...battle.gather, handover: {boiler: 'team:Pink'}}};
  const slot = {teamCount: 4, battle, registrations: {x: 'join', y: 'join'}, teams: {x: team, y: 'Pink'}};
  const r = resolve(battle, T4);
  assert.equal(r.final.boiler.team, 'Pink');
  const tl = timeline(slot, T4);
  assert.ok(tl.links.some(l => l.building === 'boiler' && l.at === 30 && l.from === team && l.to === 'Pink'), 'timeline connector');
  assert.match(teamInstructions(slot, 'Pink', {names: {}}), /At 30 min: Take over Boiler Room from /);
  assert.match(teamInstructions(slot, team, {names: {}}), /Boiler Room handover: hand over to Pink team\./);
});

test('V3: Foundry troop power stays an exact integer; Canyon keeps its own convention', () => {
  assert.equal(formatTroopPower(13467, 'foundry'), '13,467');
  assert.notEqual(formatTroopPower(13467, 'canyon'), undefined);
});
