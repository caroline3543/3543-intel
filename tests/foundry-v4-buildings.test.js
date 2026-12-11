import test from 'node:test';
import assert from 'node:assert/strict';
import {BUILDINGS, OPENING_IDS, MAIN_IDS, catalogueTotals, theoreticalOccupation, BUILDING_BY_ID, WORKSHOPS} from '../src/services/foundryV4/buildings.js';

test('catalogue totals match the Foundry points sheet', () => {
  const totals = catalogueTotals();
  assert.equal(totals.occupation, 386940);
  assert.equal(totals.firstControl, 37800);
  assert.equal(totals.workshops, 115200);
  assert.equal(totals.occupation + totals.firstControl + totals.workshops, 539940);
});
test('per-building values match the sheet rows', () => {
  const rows = {'prototype-1':[65400, 6000], 'repair-1':[32700, 3000], boiler:[13080, 1200], transit:[13080, 1200], imperial:[78300, 9000], munitions:[10440, 1200], mercenary:[10440, 1200]};
  for (const [id, [occupation, bonus]] of Object.entries(rows)) {
    assert.equal(theoreticalOccupation(BUILDING_BY_ID[id]), occupation, id);
    assert.equal(BUILDING_BY_ID[id].firstControlBonus, bonus, id);
  }
});
test('8 opening and 3 later buildings with exact in-game names', () => {
  assert.equal(OPENING_IDS.length, 8); assert.equal(MAIN_IDS.length, 11);
  assert.deepEqual(BUILDINGS.map(item => item.name), ['Prototype Site I', 'Prototype Site II', 'Repair Facility I', 'Repair Facility II', 'Repair Facility III', 'Repair Facility IV',
    'Boiler Room', 'Central Transit Station', 'Imperial Foundry', 'Munitions Warehouse', 'Mercenary Camp']);
  assert.ok(OPENING_IDS.includes('transit'), 'Transit is an opening building (SPEC and sheet notes; the sheet stage column disagrees)');
});
test('workshops: 24 in two waves of 12', () => {
  assert.equal(WORKSHOPS.waves.reduce((sum, wave) => sum + wave.count, 0), 24);
  assert.deepEqual(WORKSHOPS.waves.map(wave => wave.atMinute), [15, 20]);
});
test('map positions lie inside the reference image', () => {
  for (const item of BUILDINGS) { assert.ok(item.x > 0 && item.x < 849 && item.y > 0 && item.y < 738, item.id); }
});
