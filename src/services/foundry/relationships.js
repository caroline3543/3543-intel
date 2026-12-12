// Foundry programme R02: read/write adapter over the deployed relationship store (src/services/relationships.js).
//
// There is exactly one source of truth, already in production: talTeamPreferences.rules (together / apart, keyed by
// the JSON of the sorted player-ID pair) and talTeamPreferences.pairs (works well with). This module only adapts it
// for the allocation engine, readiness and timeline code; it never introduces a second store. Writes go through the
// deployed `change`, which refuses contradictions, so the shared validator never sees an impossible group.
// Relationships are organiser-only data and are never inputs to exports or battle messages.
import {links, change} from '../relationships.js';

export const RELATIONSHIP_TYPES = Object.freeze({
  preferred: {label: 'Works well with', short: 'Preferred', icon: 'users', hard: false},
  together: {label: 'Must stay together', short: 'Together', icon: 'heart-handshake', hard: true},
  apart: {label: 'Keep apart', short: 'Apart', icon: 'user-x', hard: true},
});
const id = value => String(value ?? '').trim();
export const pairKey = (a, b) => [id(a), id(b)].sort().join('|');

// Map(pairKey -> {a, b, type}). Legacy preferred groups (talTeamPreferences.groups) are read losslessly as preferred.
export function readRelationships(prefs = {}) {
  const map = new Map();
  for (const group of Array.isArray(prefs?.groups) ? prefs.groups : []) {
    const ids = (group?.memberIds || []).map(id).filter(Boolean);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const [a, b] = [ids[i], ids[j]].sort();
      map.set(pairKey(a, b), {a, b, type: 'preferred', legacy: true});
    }
  }
  for (const [a, b, type] of links(prefs || {})) { const [x, y] = [id(a), id(b)].sort(); if (x && y && x !== y) map.set(pairKey(x, y), {a: x, b: y, type}); }
  return map;
}
export const relationshipList = prefs => [...readRelationships(prefs).values()];
export function relationshipsFor(prefs, playerId) {
  const me = id(playerId);
  return relationshipList(prefs).filter(r => r.a === me || r.b === me).map(r => ({...r, other: r.a === me ? r.b : r.a}));
}

// Single write path. Returns the updated preferences, or the unchanged object when the change would contradict an
// existing must-stay-together group (the deployed store refuses those).
export function trySetRelationship(prefs = {}, a, b, type) {
  if (!id(a) || !id(b) || id(a) === id(b)) return {ok: false, prefs};
  const next = change(prefs, id(a), [id(b)], type || null);
  return next ? {ok: true, prefs: next} : {ok: false, prefs, reason: 'contradiction'};
}
export const setRelationship = (prefs, a, b, type) => trySetRelationship(prefs, a, b, type).prefs;
export function setGroup(prefs, ids, type) {
  const list = [...new Set(ids.map(id).filter(Boolean))];
  let next = prefs;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) next = setRelationship(next, list[i], list[j], type);
  return next;
}
export function separate(prefs, playerId, targets) {
  const next = change(prefs, id(playerId), targets.map(id), 'apart');
  return next || prefs;
}
