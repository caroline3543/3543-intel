// Foundry V4 persistence rules for plan.v4: per-section revisions, conflict-aware merging, bounded validation and
// reuse of a strategy for a later event. Pure. The server validator and the planner reducer both import this file.
import {mergeReviews} from './review.js';

export const SECTIONS = Object.freeze(['strategy', 'battle', 'review', 'roles', 'allocationMode', 'accepted']);
export const MAX_V4_BYTES = 256 * 1024;
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Writes one section and bumps its revision. `base` is the v4 object the organiser was looking at. */
export function stampSection(base = {}, key, value) {
  const rev = {...(base.rev || {})};
  rev[key] = (rev[key] || 0) + 1;
  return {...base, [key]:value, rev};
}

/**
 * Merge an incoming v4 (written against some earlier view) into the stored one. A section wins only if its revision is
 * newer. Equal revisions with different content mean two organisers edited the same section from the same view:
 * the stored version is kept and the section is reported as a conflict. Reviews are additive, so they are unioned.
 */
export function mergeV4(current = {}, incoming = {}) {
  if (!incoming || !Object.keys(incoming).length) return {v4:current, conflicts:[]};
  const out = {...current}, rev = {...(current.rev || {})}, conflicts = [];
  for (const key of SECTIONS) {
    const mine = incoming[key], theirs = current[key];
    if (same(mine, theirs)) { if (incoming.rev?.[key] > (rev[key] || 0)) rev[key] = incoming.rev[key]; continue; }
    const a = incoming.rev?.[key] || 0, b = rev[key] || 0;
    if (a > b) { out[key] = mine; rev[key] = a; if (mine === undefined) delete out[key]; }
    else if (key === 'review' && mine !== undefined) { out.review = mergeReviews(theirs, mine); rev.review = Math.max(a, b) + 1; }
    else if (mine !== undefined || a === b) conflicts.push(key);
  }
  out.rev = rev;
  return {v4:out, conflicts};
}

/** Sections whose stored value is not what this organiser just tried to save. Drives the conflict banner. */
export const conflictsAfterSave = (attempted, saved) => SECTIONS.filter(key => attempted?.[key] !== undefined && !same(attempted[key], saved?.[key]));

/** Bounded structural validation. Throws a short message. Unknown top-level keys are rejected. */
export function validateV4(v4) {
  if (v4 == null) return;
  if (!plain(v4)) throw Error('Invalid battle plan data.');
  for (const key of Object.keys(v4)) if (!SECTIONS.includes(key) && key !== 'rev') throw Error('Invalid battle plan data.');
  if (JSON.stringify(v4).length > MAX_V4_BYTES) throw Error('Battle plan data is too large.');
  if (v4.rev != null && (!plain(v4.rev) || Object.entries(v4.rev).some(([k, n]) => !SECTIONS.includes(k) || !Number.isSafeInteger(n) || n < 0))) throw Error('Invalid battle plan revision.');
  const s = v4.strategy;
  if (s != null) {
    if (!plain(s) || !plain(s.phases)) throw Error('Invalid strategy.');
    for (const phase of ['opening', 'main']) {
      const ranked = s.phases[phase]?.ranked;
      if (ranked != null && (!Array.isArray(ranked) || ranked.length > 12 || ranked.some(r => !plain(r) || typeof r.b !== 'string' || r.b.length > 40 || (r.team != null && typeof r.team !== 'string')))) throw Error('Invalid strategy.');
    }
  }
  if (v4.allocationMode != null && !['priority', 'equal'].includes(v4.allocationMode)) throw Error('Invalid allocation mode.');
  if (v4.roles != null && (!plain(v4.roles) || Object.keys(v4.roles).length > 60 || Object.values(v4.roles).some(r => !Array.isArray(r) || r.length > 7 || r.some(x => typeof x !== 'string' || x.length > 20)))) throw Error('Invalid roles.');
  const b = v4.battle;
  if (b != null) {
    if (!plain(b)) throw Error('Invalid battle plan.');
    const messages = b.messages ?? {};
    if (!plain(messages) || Object.keys(messages).length > 60 || Object.values(messages).some(m => !plain(m) || typeof m.text !== 'string' || m.text.length > 4000)) throw Error('Invalid battle messages.');
  }
  const r = v4.review;
  if (r != null) {
    if (!plain(r)) throw Error('Invalid review.');
    if (r.performance != null && (!plain(r.performance) || Object.keys(r.performance).length > 800 || Object.values(r.performance).some(e => !plain(e) || typeof e.playerId !== 'string' || typeof e.category !== 'string' || !Array.isArray(e.by) || e.by.length > 10))) throw Error('Invalid review.');
    if (r.coordination != null && (!Array.isArray(r.coordination) || r.coordination.length > 100 || r.coordination.some(g => !plain(g) || !Array.isArray(g.players) || g.players.length < 2 || g.players.length > 40 || typeof g.context !== 'string' || g.context.length > 500))) throw Error('Invalid review.');
    if (r.notes != null && (!Array.isArray(r.notes) || r.notes.length > 100 || r.notes.some(n => !plain(n) || typeof n.text !== 'string' || n.text.length > 2000))) throw Error('Invalid review.');
  }
}

/** What carries into a later event: priorities, handover, looting, gathering size and allocation mode. Never power, teams,
 *  attendance, assignments, messages, reviews or accepted flags. Players are not carried because registrations change. */
export function reusableStrategy(v4 = {}) {
  const s = v4.strategy;
  if (!s) return {};
  const {gathering, ...rest} = s;
  const copy = JSON.parse(JSON.stringify({...rest, ...(gathering ? {gathering:{size:gathering.size}} : {})}));
  if (copy.looting) copy.looting = {...copy.looting, players:[]};
  return {strategy:copy, rev:{strategy:1}, ...(v4.allocationMode ? {allocationMode:v4.allocationMode} : {})};
}
