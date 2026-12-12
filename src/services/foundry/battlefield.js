// Foundry programme R07/R12: fixed battlefield reference data and theoretical scoring.
// Positions are approximate reference positions from the supplied map (viewBox 360 × 365). They are used for
// advisory proximity only: no travel times are derived from them. Weapon Workshop locations and benefits are
// unverified and are labelled as such wherever they appear.

export const MAP_VIEWBOX = {width: 360, height: 365};
export const PHASES = Object.freeze([
  {id: 'opening', label: 'Opening', start: 0, end: 15},
  {id: 'expansion', label: 'Expansion', start: 15, end: 30},
  {id: 'final', label: 'Final', start: 30, end: 60},
]);
export const BATTLE_END = 60;

// [id, name, short, open (min), points per minute, first occupation, x, y, area]
const ROWS = [
  ['boiler', 'Boiler Room', 'Boiler', 0, 240, 1200, 121, 52, 'north-west'],
  ['repair4', 'Repair Facility IV', 'Repair IV', 0, 600, 3000, 237, 52, 'north-east'],
  ['mercenary', 'Mercenary Camp', 'Mercenary', 15, 240, 1200, 180, 102, 'north centre'],
  ['proto1', 'Prototype Site I', 'Prototype I', 0, 1200, 6000, 63, 143, 'west upper'],
  ['repair1', 'Repair Facility I', 'Repair I', 0, 600, 3000, 33, 190, 'west lower'],
  ['imperial', 'Imperial Foundry', 'Imperial', 15, 1800, 9000, 180, 176, 'centre'],
  ['repair2', 'Repair Facility II', 'Repair II', 0, 600, 3000, 322, 163, 'east upper'],
  ['proto2', 'Prototype Site II', 'Prototype II', 0, 1200, 6000, 295, 213, 'east lower'],
  ['munitions', 'Munitions Warehouse', 'Munitions', 15, 240, 1200, 180, 250, 'south centre'],
  ['repair3', 'Repair Facility III', 'Repair III', 0, 600, 3000, 121, 300, 'south-west'],
  ['transit', 'Central Transit Station', 'Transit', 0, 240, 1200, 237, 300, 'south-east'],
];
export const BUILDINGS = Object.freeze(ROWS.map(([id, name, short, open, perMinute, first, x, y, area]) =>
  Object.freeze({id, name, short, open, perMinute, first, x, y, area, verified: true})));
// Weapon Workshops open at 30 minutes; exact locations, count and scoring are not verified.
export const WORKSHOPS = Object.freeze({id: 'workshops', name: 'Weapon Workshops', short: 'Workshops', open: 30, perMinute: null, first: null, verified: false});
export const BUILDING = Object.freeze(Object.fromEntries([...BUILDINGS, WORKSHOPS].map(b => [b.id, b])));
export const buildingByName = name => BUILDINGS.find(b => b.name === name || b.short === name) || null;

export const openAt = (minute) => BUILDINGS.filter(b => b.open <= minute);
export const openRate = minute => openAt(minute).reduce((sum, b) => sum + b.perMinute, 0);
export const phaseOf = minute => PHASES.find(p => minute >= p.start && minute < p.end) || PHASES[PHASES.length - 1];
export const isOpen = (buildingId, phaseId) => BUILDING[buildingId] && BUILDING[buildingId].open <= PHASES.find(p => p.id === phaseId).start;

export const distance = (a, b) => Math.hypot(BUILDING[a].x - BUILDING[b].x, BUILDING[a].y - BUILDING[b].y);
const DIAGONAL = Math.hypot(MAP_VIEWBOX.width, MAP_VIEWBOX.height);
export const relativeDistance = (a, b) => distance(a, b) / DIAGONAL;

// Theoretical uninterrupted points for holding a building from `start` to `end` minutes. The window is clamped to the
// time the building is open; first occupation is added only when explicitly requested. Not a prediction.
export function theoreticalPoints(buildingId, {start = 0, end = BATTLE_END, includeFirst = false} = {}) {
  const b = BUILDING[buildingId];
  if (!b || b.perMinute == null) return null;
  const from = Math.max(start, b.open), to = Math.min(end, BATTLE_END);
  const minutes = Math.max(0, to - from);
  return {minutes, points: minutes * b.perMinute + (includeFirst && minutes > 0 ? b.first : 0), perMinute: b.perMinute, first: b.first};
}
