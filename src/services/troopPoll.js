// Troop poll data entry: pure helpers. The in-game poll lists usernames under each answer; an organiser
// records those respondents by stable player id, reviews the proposed changes, then confirms.
// Nothing here writes anywhere: the workspace passes the confirmed changes to the shared workspace updater.
import {TIER_OPTIONS} from '../utils/constants.js';
import {normalizeName} from '../utils/normalize.js';
import {pastPlayerNames} from './playerNames.js';
import {PRIORITY_ALLIANCES} from './state3573Alliances.js';

export const TROOP_TYPES = Object.freeze([['infantry', 'Infantry'], ['lancer', 'Lancer'], ['marksman', 'Marksman']]);
export const TROOP_TYPE_LABEL = Object.freeze(Object.fromEntries(TROOP_TYPES));
export const POLL_TIERS = TIER_OPTIONS; // the existing application tier definitions, highest first
export const DEFAULT_TIER = 'Helios FC8';
export const EXPECTED_MAX = 1000;
const HISTORY_LIMIT = 200;
const PRIORITY_SET = new Set(PRIORITY_ALLIANCES);

export const answerKey = (type, tier) => type + '|' + tier;
export function parseAnswerKey(key) {
  const i = String(key).indexOf('|');
  return {type: key.slice(0, i), tier: key.slice(i + 1)};
}
export const answerLabel = key => { const {type, tier} = parseAnswerKey(key); return tier + ' ' + (TROOP_TYPE_LABEL[type] || type); };

// ---- troop values --------------------------------------------------------------------------------------
export function currentTier(player, type) {
  const value = player?.troops?.[type];
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return !text || text.toLowerCase() === 'unknown' ? null : text;
}
const rank = tier => POLL_TIERS.indexOf(tier);
// A downgrade needs both tiers to be in the standard list; anything else is shown but never judged.
export const isDowngrade = (from, to) => from !== null && rank(from) >= 0 && rank(to) >= 0 && rank(to) > rank(from);

// ---- draft ---------------------------------------------------------------------------------------------
export const emptyDraft = () => ({type: 'infantry', tier: DEFAULT_TIER, answers: {}});
export const hasAnswers = draft => Object.values(draft?.answers || {}).some(a => a.ids.length || a.expected !== null);
const entryOf = (draft, key) => draft.answers[key] || {ids: [], expected: null};
const withAnswer = (draft, key, entry) => {
  const answers = {...draft.answers};
  if (!entry.ids.length && entry.expected === null) delete answers[key]; else answers[key] = entry;
  return {...draft, answers};
};
export function toggleRespondent(draft, key, id) {
  const entry = entryOf(draft, key), sid = String(id);
  const ids = entry.ids.includes(sid) ? entry.ids.filter(x => x !== sid) : [...entry.ids, sid]; // never a duplicate
  return withAnswer(draft, key, {...entry, ids});
}
export const removeRespondent = (draft, key, id) => entryOf(draft, key).ids.includes(String(id)) ? toggleRespondent(draft, key, id) : draft;
export function setExpected(draft, key, value) {
  const n = value === '' || value === null || value === undefined ? null : Math.trunc(Number(value));
  const expected = n === null || !Number.isFinite(n) || n < 0 ? null : Math.min(n, EXPECTED_MAX);
  return withAnswer(draft, key, {...entryOf(draft, key), expected});
}
export const recordedIds = (draft, key) => entryOf(draft, key).ids;
export const expectedCount = (draft, key) => entryOf(draft, key).expected;
export function answerStatus(draft, key) {
  const {ids, expected} = entryOf(draft, key);
  if (!ids.length) return 'not-started';
  return expected !== null && ids.length === expected ? 'matched' : 'in-progress';
}
export function totals(draft) {
  const all = Object.values(draft.answers).flatMap(a => a.ids);
  return {players: new Set(all).size, answers: all.length};
}
// Other tiers already recorded for this player and troop type (a conflict until the organiser resolves it).
export function conflictingAnswers(draft, id, type, tier) {
  const sid = String(id);
  return Object.entries(draft.answers).filter(([key, a]) => {
    const parsed = parseAnswerKey(key);
    return parsed.type === type && parsed.tier !== tier && a.ids.includes(sid);
  }).map(([key]) => parseAnswerKey(key).tier);
}
// Keep one tier for a player and troop type by removing the player from the other answers of that type.
export function resolveConflict(draft, id, type, keepTier) {
  let next = draft;
  for (const key of Object.keys(draft.answers)) {
    const parsed = parseAnswerKey(key);
    if (parsed.type === type && parsed.tier !== keepTier) next = removeRespondent(next, key, id);
  }
  return next;
}

// Undo/redo over the answers only. Moving between answers is navigation, not an edit.
export const emptyHistory = () => ({past: [], future: []});
export function pushHistory(history, answers) {
  return {past: [...history.past.slice(-(HISTORY_LIMIT - 1)), answers], future: []};
}
export function undo(history, answers) {
  if (!history.past.length) return null;
  return {answers: history.past[history.past.length - 1], history: {past: history.past.slice(0, -1), future: [answers, ...history.future]}};
}
export function redo(history, answers) {
  if (!history.future.length) return null;
  return {answers: history.future[0], history: {past: [...history.past, answers], future: history.future.slice(1)}};
}

// ---- directory search ----------------------------------------------------------------------------------
const fold = value => normalizeName(value).normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
const displayName = p => p.username || p.alias || p.nickname || p.fid || String(p.id);
export function buildDirectory(players) {
  const active = (players || []).filter(p => p && p.id !== undefined && p.id !== null && p.membershipStatus !== 'transferred_out');
  const counts = new Map();
  for (const p of active) { const key = fold(displayName(p)) || normalizeName(displayName(p)); counts.set(key, (counts.get(key) || 0) + 1); }
  const entries = active.map(p => {
    const current = [p.username, p.alias, p.nickname].filter(Boolean).map(String);
    const past = pastPlayerNames(p);
    const key = fold(displayName(p)) || normalizeName(displayName(p));
    return {
      id: String(p.id), player: p, name: displayName(p), alliance: p.allianceTag || '', duplicate: counts.get(key) > 1,
      current: current.map(v => [normalizeName(v), fold(v)]), past: past.map(v => [normalizeName(v), fold(v)]),
      ids: [p.fid, p.id].filter(v => v !== undefined && v !== null && v !== '').map(v => String(v).toLowerCase()),
    };
  });
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, {sensitivity: 'base'}) || a.id.localeCompare(b.id));
  return {entries, byId: new Map(entries.map(e => [e.id, e]))};
}
function score(entry, q, f, numeric) {
  if (!q) return {rank: 5, via: null};
  if (entry.ids.some(v => v === q)) return {rank: 0, via: 'id'};
  if (numeric && q.length >= 3 && entry.ids.some(v => v.startsWith(q))) return {rank: 1, via: 'id'};
  let best = null;
  for (const [raw, folded] of entry.current) {
    const exact = raw === q || (f && folded === f), starts = raw.startsWith(q) || (f && folded.startsWith(f)), has = raw.includes(q) || (f && folded.includes(f));
    const r = exact ? 0 : starts ? 1 : has ? 2 : null;
    if (r !== null && (best === null || r < best)) best = r;
  }
  if (best !== null) return {rank: best, via: null};
  for (const [raw, folded] of entry.past) if (raw.includes(q) || (f && folded.includes(f))) return {rank: 3, via: 'previous'};
  return null;
}
export function searchDirectory(directory, query, {alliance = '', hidden = null} = {}) {
  const q = normalizeName(query), f = fold(query), numeric = /^\d+$/.test(q);
  const out = [];
  for (const entry of directory.entries) {
    if (alliance && (alliance === '__other' ? PRIORITY_SET.has(entry.alliance) : entry.alliance !== alliance)) continue;
    if (hidden && hidden.has(entry.id)) continue;
    const match = score(entry, q, f, numeric);
    if (match) out.push({entry, rank: match.rank, via: match.via});
  }
  if (q) out.sort((a, b) => a.rank - b.rank); // stable: ties stay alphabetical
  return out;
}
export function allianceCounts(directory, priority) {
  const counts = new Map();
  for (const e of directory.entries) counts.set(e.alliance, (counts.get(e.alliance) || 0) + 1);
  const known = priority.filter(tag => counts.has(tag));
  const other = [...counts].filter(([tag]) => !priority.includes(tag)).reduce((sum, [, n]) => sum + n, 0);
  return {all: directory.entries.length, tags: known.map(tag => [tag, counts.get(tag)]), other};
}

// ---- review --------------------------------------------------------------------------------------------
export function buildReview(draft, players) {
  const directory = buildDirectory(players);
  const byId = new Map((players || []).map(p => [String(p.id), p]));
  const records = [];
  for (const [key, a] of Object.entries(draft.answers)) {
    const {type, tier} = parseAnswerKey(key);
    for (const id of a.ids) records.push({id, type, tier, key});
  }
  const groups = new Map();
  for (const r of records) { const g = r.id + '|' + r.type; (groups.get(g) || groups.set(g, []).get(g)).push(r); }
  const changes = [], conflicts = [], missing = [], unchanged = [];
  for (const group of groups.values()) {
    const first = group[0], player = byId.get(first.id);
    if (!player) { missing.push(...group.map(r => ({...r, reason: 'missing'}))); continue; }
    const tiers = [...new Set(group.map(r => r.tier))];
    const from = currentTier(player, first.type);
    const entry = directory.byId.get(first.id);
    if (tiers.length > 1) { conflicts.push({id: first.id, type: first.type, tiers, from, name: displayName(player), alliance: player.allianceTag || ''}); continue; }
    if (from === first.tier) { unchanged.push(first); continue; }
    changes.push({
      id: first.id, type: first.type, tier: first.tier, from, key: first.key, name: displayName(player), alliance: player.allianceTag || '',
      downgrade: isDowngrade(from, first.tier), unrecognisedFrom: from !== null && rank(from) < 0,
      duplicateName: Boolean(entry?.duplicate), inactive: player.membershipStatus === 'transferred_out',
    });
  }
  const mismatched = Object.entries(draft.answers).filter(([, a]) => a.expected !== null && a.ids.length !== a.expected)
    .map(([key, a]) => ({key, recorded: a.ids.length, expected: a.expected}));
  return {changes, conflicts, missing, unchanged, mismatched, players: new Set(changes.map(c => c.id)).size};
}
export const changeId = c => c.id + '|' + c.type;
// Downgrades are held back unless the organiser explicitly approves them.
export const confirmedChanges = (review, approvedDowngrades) => review.changes.filter(c => !c.downgrade || approvedDowngrades.has(changeId(c)));

// ---- commit (runs inside the shared workspace updater, against the latest data) -----------------------
export function applyTroopChanges(data, changes, at) {
  const grouped = new Map();
  for (const c of changes) (grouped.get(String(c.id)) || grouped.set(String(c.id), []).get(String(c.id))).push(c);
  const applied = [], stale = [], seen = new Set();
  const players = (data.players || []).map(p => {
    const list = grouped.get(String(p.id));
    if (!list) return p; // nonrespondents are never touched
    seen.add(String(p.id));
    let next = p;
    for (const c of list) {
      const now = currentTier(p, c.type);
      if (now !== c.from) { stale.push({...c, current: now}); continue; } // changed since review
      next = {...next, troops: {...next.troops, [c.type]: c.tier}};
      applied.push(c);
    }
    return next === p ? p : {...next, tiersUpdatedAt: at, troopTiersChangedAt: at, profileLastUpdated: at};
  });
  const missing = changes.filter(c => !seen.has(String(c.id)));
  return {data: applied.length ? {...data, players} : data, applied, stale, missing};
}
export const troopsVerified = (data, applied) => applied.every(c => currentTier((data?.players || []).find(p => String(p.id) === String(c.id)), c.type) === c.tier);
