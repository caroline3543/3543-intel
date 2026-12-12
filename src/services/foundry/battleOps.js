// Foundry programme R09: conflict-safe edits to the shared battle plan.
//
// Each edit is a set of field patches. Every patch carries the value the editor last saw (`base`). A patch applies
// when the field still has that value (or already has the new one). Patches to different fields from different
// organisers merge; a patch to a field someone else changed is rejected as a conflict for targeted review, so a
// stale device can never silently overwrite a newer shared edit. Undo is just another guarded patch, so it cannot
// undo another organiser's newer change.
import {emptyBattle} from './strategy.js';

const PATH = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_:-]+){0,3}$/;
// Team roles (teamMeta.role) and team sizes (teamCaps) are stored once, in the deployed team fields, never here.
const ALLOWED_ROOTS = new Set(['mode', 'assist', 'preset', 'priorities', 'strength', 'responsibilities', 'gather', 'acknowledged', 'templates', 'notes', 'shared']);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function getPath(obj, path) { return path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), obj); }
function setPath(obj, path, value) {
  const keys = path.split('.'), root = structuredClone(obj);
  let cur = root;
  for (const k of keys.slice(0, -1)) { if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {}; cur = cur[k]; }
  const last = keys.at(-1);
  if (value === undefined || value === null) delete cur[last]; else cur[last] = value;
  return root;
}

// patches: [{path, value, base}]. Returns {status:'applied'|'unchanged'|'conflict'|'rejected', battle, conflicts}.
export function applyBattlePatches(battle, patches, {id, at, by} = {}) {
  if (!Array.isArray(patches) || !patches.length || patches.length > 200) return {status: 'rejected', reason: 'invalid', battle};
  if (patches.some(p => !PATH.test(p?.path || '') || !ALLOWED_ROOTS.has(p.path.split('.')[0]))) return {status: 'rejected', reason: 'invalid', battle};
  const current = {...emptyBattle(), ...(battle || {})};
  if (id && (current.ops || []).includes(id)) return {status: 'duplicate', battle: current};
  const conflicts = patches.filter(p => { const now = getPath(current, p.path); return !same(now, p.base) && !same(now, p.value); })
    .map(p => ({path: p.path, yours: p.value, theirs: getPath(current, p.path), base: p.base}));
  if (conflicts.length) return {status: 'conflict', battle: current, conflicts};
  let next = current;
  for (const p of patches) next = setPath(next, p.path, p.value);
  if (same(next, current)) return {status: 'unchanged', battle: current};
  next.rev = (current.rev || 0) + 1;
  next.ops = [...(current.ops || []), ...(id ? [id] : [])].slice(-60);
  if (at) next.updatedAt = at;
  if (by) next.updatedBy = String(by).slice(0, 80);
  return {status: 'applied', battle: next};
}

// Builds patches from a before/after battle (top-level and one nested level), with bases taken from `before`.
export function diffPatches(before = {}, after = {}) {
  const out = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!ALLOWED_ROOTS.has(key) || same(before[key], after[key])) continue;
    const a = before[key], b = after[key];
    const nested = key === 'responsibilities' ? 2 : ['strength', 'acknowledged', 'templates'].includes(key) ? 1 : 0;
    if (nested && a && b && typeof a === 'object' && typeof b === 'object') {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (same(a[k], b[k])) continue;
        if (nested === 2 && a[k] && b[k]) for (const j of new Set([...Object.keys(a[k]), ...Object.keys(b[k])])) {
          if (!same(a[k][j], b[k][j])) out.push({path: key + '.' + k + '.' + j, value: b[k][j] ?? null, base: a[k][j] ?? null});
        } else out.push({path: key + '.' + k, value: b[k] ?? null, base: a[k] ?? null});
      }
    } else out.push({path: key, value: b ?? null, base: a ?? null});
  }
  return out;
}
export const invertPatches = patches => patches.map(p => ({path: p.path, value: p.base, base: p.value}));

// Validation for the shared workspace (bounded, plain JSON only).
export function validateBattle(battle) {
  if (battle == null) return null;
  if (typeof battle !== 'object' || Array.isArray(battle)) return 'Invalid battle plan.';
  if (JSON.stringify(battle).length > 60000) return 'The battle plan is too large.';
  for (const key of Object.keys(battle)) if (!ALLOWED_ROOTS.has(key) && !['version', 'rev', 'ops', 'updatedAt', 'updatedBy'].includes(key)) return 'Unrecognised battle plan field.';
  if (battle.mode != null && !['simple', 'advanced'].includes(battle.mode)) return 'Invalid planning style.';
  if (battle.assist != null && !['guided', 'compact'].includes(battle.assist)) return 'Invalid assistance setting.';
  return null;
}
