// The in-progress poll lives only on this device so organisers can keep recording while sync is unavailable.
import {DEFAULT_TIER, EXPECTED_MAX, TROOP_TYPES, emptyDraft} from './troopPoll.js';

export const TROOP_POLL_DRAFT_KEY = '3573:troop-poll-draft:v1';
const TYPES = new Set(TROOP_TYPES.map(([id]) => id));
const MAX_IDS = 2000;

export function validDraft(value) {
  if (!value || typeof value !== 'object' || !value.draft || typeof value.draft !== 'object') return null;
  const source = value.draft, answers = {};
  if (!source.answers || typeof source.answers !== 'object') return null;
  for (const [key, a] of Object.entries(source.answers)) {
    const i = key.indexOf('|');
    if (i < 1 || !TYPES.has(key.slice(0, i)) || !a || typeof a !== 'object' || !Array.isArray(a.ids)) continue;
    const ids = [...new Set(a.ids.filter(id => typeof id === 'string' && id).slice(0, MAX_IDS))];
    const expected = Number.isInteger(a.expected) && a.expected >= 0 && a.expected <= EXPECTED_MAX ? a.expected : null;
    if (ids.length || expected !== null) answers[key] = {ids, expected};
  }
  const type = TYPES.has(source.type) ? source.type : 'infantry';
  const tier = typeof source.tier === 'string' && source.tier ? source.tier : DEFAULT_TIER;
  return {draft: {type, tier, answers}, savedAt: typeof value.savedAt === 'string' ? value.savedAt : null};
}
export function readTroopPollDraft(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(TROOP_POLL_DRAFT_KEY);
    return raw ? validDraft(JSON.parse(raw)) : null;
  } catch { return null; }
}
export function writeTroopPollDraft(draft, storage = globalThis.localStorage, now = () => new Date().toISOString()) {
  try {
    if (!storage) return false;
    if (!Object.keys(draft.answers).length) { storage.removeItem(TROOP_POLL_DRAFT_KEY); return true; }
    storage.setItem(TROOP_POLL_DRAFT_KEY, JSON.stringify({v: 1, savedAt: now(), draft}));
    return true;
  } catch { return false; }
}
export function clearTroopPollDraft(storage = globalThis.localStorage) {
  try { storage?.removeItem(TROOP_POLL_DRAFT_KEY); return true; } catch { return false; }
}
export const freshDraft = emptyDraft;
