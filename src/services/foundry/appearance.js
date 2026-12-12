// Foundry programme R04: curated 24-colour palette with Soft and Vibrant variants (tokens.json). Soft is the default.
// The variant is stored per team (teamMeta.variant), never globally. Colours are metadata: changing them never moves a
// player, leader, lock or building.
import {colourDistance, contrastRatio, TEAM_CANVAS} from '../teamPlanning.js';

export const PALETTE = Object.freeze([
  ['Slate blue', '#789BCB', '#81B0F1'], ['Cornflower', '#929ED6', '#A4B4FF'], ['Steel blue', '#648DAA', '#669EC5'], ['Sky', '#87B8D4', '#95D8FD'],
  ['Sage', '#8DB69D', '#9ED5B3'], ['Eucalyptus', '#75A99E', '#7DC3B4'], ['Olive', '#A5B580', '#BED48C'], ['Mint', '#9ACDB5', '#AFF4D4'],
  ['Dusty rose', '#C58EA9', '#E99FC3'], ['Mauve', '#B398C5', '#D1ACE9'], ['Lavender', '#A49ACD', '#BDAFF4'], ['Plum', '#A77FA8', '#C18BC2'],
  ['Champagne', '#D8B66D', '#FFD572'], ['Sand', '#C5AE89', '#E9CA98'], ['Amber', '#C99A63', '#EFAF65'], ['Peach', '#D0A18B', '#F8B99B'],
  ['Terracotta', '#C28676', '#E5947E'], ['Coral', '#D29696', '#FBAAAA'], ['Cranberry', '#B77989', '#D68398'], ['Copper', '#B58B72', '#D49B79'],
  ['Teal', '#6CA9B0', '#71C3CD'], ['Sea glass', '#8DBDBB', '#9EDEDC'], ['Periwinkle', '#8193C1', '#8DA6E4'], ['Silver', '#A8B5C3', '#C2D4E6'],
].map(([name, soft, vibrant]) => Object.freeze({name, soft, vibrant})));

// Stable restrained defaults by stable team id (gold/champagne is reserved for primary actions).
export const SOFT_DEFAULTS = Object.freeze({Blue: '#789BCB', Yellow: '#C5AE89', Green: '#8DB69D', Pink: '#C58EA9', Purple: '#B398C5', Teal: '#6CA9B0'});

export function paletteEntry(hex) {
  const upper = String(hex || '').toUpperCase();
  for (const p of PALETTE) { if (p.soft === upper) return {...p, variant: 'soft'}; if (p.vibrant === upper) return {...p, variant: 'vibrant'}; }
  return null;
}
export const colourFor = (name, variant = 'soft') => { const p = PALETTE.find(x => x.name === name); return p ? p[variant === 'vibrant' ? 'vibrant' : 'soft'] : null; };

// Warnings for identical or visually similar team colours and low contrast; names stay as the non-colour cue.
export function appearanceWarnings(defs) {
  const out = [];
  for (let i = 0; i < defs.length; i++) for (let j = i + 1; j < defs.length; j++) {
    const d = colourDistance(defs[i].colour, defs[j].colour);
    if (d === 0) out.push({teams: [defs[i].id, defs[j].id], text: defs[i].name + ' and ' + defs[j].name + ' use the same colour. Their names still tell them apart.'});
    else if (d < 40) out.push({teams: [defs[i].id, defs[j].id], text: defs[i].name + ' and ' + defs[j].name + ' look similar. Consider a more distinct colour.'});
  }
  for (const def of defs) if (contrastRatio(def.colour, TEAM_CANVAS) < 3) out.push({teams: [def.id], text: def.name + ' has low contrast on the dark background.'});
  return out;
}

// Verifies the palette: every swatch readable on the canvas and the 24 soft colours mutually distinguishable.
export function auditPalette() {
  const rows = PALETTE.flatMap(p => [['soft', p.soft], ['vibrant', p.vibrant]].map(([variant, hex]) => ({name: p.name, variant, hex, contrast: contrastRatio(hex, TEAM_CANVAS)})));
  let closest = Infinity, pair = null;
  for (let i = 0; i < PALETTE.length; i++) for (let j = i + 1; j < PALETTE.length; j++) {
    const d = colourDistance(PALETTE[i].soft, PALETTE[j].soft);
    if (d < closest) { closest = d; pair = [PALETTE[i].name, PALETTE[j].name]; }
  }
  return {rows, minContrast: Math.min(...rows.map(r => r.contrast)), closestSoft: {distance: closest, pair}};
}
