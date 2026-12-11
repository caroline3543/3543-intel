// Foundry building catalogue. Source: the "Foundry Battle | Points" sheet (docs/foundry-v4/references/IMG_9831.png).
// Names are the exact in-game names. Points are THEORETICAL availability, not earned points: they assume a building is
// held for its whole window. Positions are measured from the supplied battlefield reference (docs/foundry-v4/references/
// battlefield-map.png, 849x738), not invented.
export const MAP_SIZE = Object.freeze({width:849, height:738});

// minutes a building can be occupied once opened (sheet column "Total occupiable minutes")
export const OPENING_MINUTES = 54.5, MAIN_MINUTES = 43.5;

const b = (id, name, short, type, ppm, bonus, phase, x, y) => Object.freeze({id, name, short, type, pointsPerMinute:ppm, firstControlBonus:bonus, phase, x, y,
  occupiableMinutes:phase === 'opening' ? OPENING_MINUTES : MAIN_MINUTES});

export const BUILDINGS = Object.freeze([
  b('prototype-1', 'Prototype Site I', 'Prototype I', 'prototype', 1200, 6000, 'opening', 190, 288),
  b('prototype-2', 'Prototype Site II', 'Prototype II', 'prototype', 1200, 6000, 'opening', 603, 448),
  b('repair-1', 'Repair Facility I', 'Repair I', 'repair', 600, 3000, 'opening', 140, 410),
  b('repair-2', 'Repair Facility II', 'Repair II', 'repair', 600, 3000, 'opening', 683, 352),
  b('repair-3', 'Repair Facility III', 'Repair III', 'repair', 600, 3000, 'opening', 258, 668),
  b('repair-4', 'Repair Facility IV', 'Repair IV', 'repair', 600, 3000, 'opening', 515, 93),
  b('boiler', 'Boiler Room', 'Boiler', 'boiler', 240, 1200, 'opening', 262, 92),
  b('transit', 'Central Transit Station', 'Transit', 'transit', 240, 1200, 'opening', 518, 668),
  b('imperial', 'Imperial Foundry', 'Imperial', 'imperial', 1800, 9000, 'main', 392, 355),
  b('munitions', 'Munitions Warehouse', 'Munitions', 'munitions', 240, 1200, 'main', 386, 570),
  b('mercenary', 'Mercenary Camp', 'Mercenary', 'mercenary', 240, 1200, 'main', 395, 208),
]);
export const BUILDING_BY_ID = Object.freeze(Object.fromEntries(BUILDINGS.map(item => [item.id, item])));
export const buildingName = id => BUILDING_BY_ID[id]?.name || id;
export const buildingIdByName = name => BUILDINGS.find(item => item.name === name)?.id || null;

export const OPENING_IDS = Object.freeze(BUILDINGS.filter(item => item.phase === 'opening').map(item => item.id));
export const MAIN_NEW_IDS = Object.freeze(BUILDINGS.filter(item => item.phase === 'main').map(item => item.id));
export const MAIN_IDS = Object.freeze([...OPENING_IDS, ...MAIN_NEW_IDS]);
export const idsForPhase = phase => phase === 'opening' ? OPENING_IDS : MAIN_IDS;

// Chronology is separate from strategic rank: when a building can be entered and first controlled.
export const PHASES = Object.freeze({
  opening:{label:'First 15 min', short:'First 15 minutes', startsAtMinute:3, note:'The 8 opening buildings open 3 minutes in. Entering takes up to 30 seconds; a team takes first control about 2 minutes after entering (no Boiler Room buff yet).'},
  main:{label:'After 15 min', short:'After 15 minutes', startsAtMinute:15, note:'Imperial Foundry, Munitions Warehouse and Mercenary Camp open at 15 minutes. First control is about 1 minute after entering, with the Boiler Room buff.'},
});
export const chronology = building => building.phase === 'opening'
  ? {opensAtMinute:3, firstControlAtMinute:5.5, label:'Opens 3:00'}
  : {opensAtMinute:15, firstControlAtMinute:16.5, label:'Opens 15:00'};

export const WORKSHOPS = Object.freeze({total:24, waves:[{count:12, atMinute:15}, {count:12, atMinute:20}], pointsEach:4800, minutesToDeplete:20});

// Sheet totals, derived from the catalogue so a test can prove the encoding against the reference.
export const theoreticalOccupation = building => building.pointsPerMinute * building.occupiableMinutes;
export const catalogueTotals = () => ({
  occupation:BUILDINGS.reduce((sum, item) => sum + theoreticalOccupation(item), 0),
  firstControl:BUILDINGS.reduce((sum, item) => sum + item.firstControlBonus, 0),
  workshops:WORKSHOPS.total * WORKSHOPS.pointsEach,
});
