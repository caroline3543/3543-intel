import { EVENT_NAMES, EVENT_LIMITS } from '../../../src/services/eventPlanner.js';
import { playerSearchFields } from '../../../src/services/playerNames.js';
import { fold, indexRoster } from '../foundry/registrationLines.js';
import { parseRosterPaste } from '../foundry/parseRosterPaste.js';
import { attendanceTone } from './battleInfo.js';
export const kinds = {
  ...EVENT_NAMES,
  castle: 'Castle Battle',
  tal: 'Tundra Arms League',
  frostdragon: 'Frostdragon Tyrant',
};
export const stateWide = (k) => ['castle', 'frostdragon'].includes(k);
export const legionKind = (k) => Object.hasOwn(EVENT_LIMITS, k);
export const statuses = {
  pending: 'Pending',
  attended: 'Attended',
  'no-show': 'No show',
  excused: 'Excused',
  unknown: 'Unknown',
  'not-called': 'Not called up',
  participated: 'Participated',
};
export const methods = {
  absent: ['Absences only', 'Record players who missed the event.'],
  known: ['Known attendance', 'Record only the players you know about.'],
  full: ['Full attendance', 'Review the complete registration list.'],
};
export const day = (ms) => new Date(ms).toISOString().slice(0, 10);
export const scopeOf = (w) => String(w.settings?.stateId || 3573);
export const title = (e) =>
  [
    kinds[e.kind],
    e.date &&
      new Date(e.date + 'T00:00:00Z').toLocaleDateString('en-NZ', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    e.time && e.time + ' UTC',
    e.alliance || 'State-wide',
    e.legion && 'Legion ' + e.legion,
  ]
    .filter(Boolean)
    .join(' · ');
export const pending = (e) => e.rows.some((r) => r.status === 'pending');
export const partial = (e) => e.method !== 'full' || pending(e) || e.rows.some((r) => r.status === 'unknown');
export const duplicate = (a, b) =>
  a.id !== b.id &&
  ['state', 'date', 'alliance', 'legion', 'kind'].every((k) => a[k] === b[k]) &&
  (!a.time || !b.time || a.time === b.time);
export function options(method, role) {
  return method === 'absent'
    ? ['no-show', 'excused']
    : role === 'sub'
      ? ['not-called', 'participated', 'no-show', 'excused', 'unknown']
      : ['pending', 'attended', 'no-show', 'excused', 'unknown'];
}
export function remaining(rows) {
  return rows.map((r) => (r.role === 'join' && r.status === 'pending' ? { ...r, status: 'attended' } : r));
}
export function detailsError(e, now) {
  if (
    !Object.hasOwn(kinds, e.kind) ||
    !Object.hasOwn(methods, e.method) ||
    !e.date ||
    !/^\d{4}-\d\d-\d\d$/.test(e.date)
  )
    return 'Choose an event and a date.';
  const date = Date.parse(e.date);
  if (!Number.isFinite(date) || day(date) !== e.date || (e.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)))
    return 'Check the date and time.';
  if (e.time ? Date.parse(e.date + 'T' + e.time + 'Z') >= now : e.date >= day(now))
    return 'Choose a past date or enter an earlier time today (UTC).';
  if (stateWide(e.kind) ? e.alliance : !e.alliance?.trim()) return 'Check the alliance.';
  if (legionKind(e.kind) ? ![1, 2].includes(e.legion) : e.legion !== null) return 'Check the legion.';
}
export function validate(e, now = Date.now()) {
  const error = detailsError(e, now);
  if (error) throw Error(error);
  if (!e.rows.length || new Set(e.rows.map((r) => r.id)).size !== e.rows.length)
    throw Error('Choose at least one player and remove duplicates.');
  const limits = EVENT_LIMITS[e.kind];
  if (limits && ['join', 'sub'].some((role) => e.rows.filter((r) => r.role === role).length > limits[role]))
    throw Error('Each legion allows ' + limits.join + ' combatants and ' + limits.sub + ' substitutes.');
  for (const r of e.rows) {
    if (
      !r.id ||
      !['sub', 'join'].includes(r.role) ||
      !options(e.method, r.role).includes(r.status) ||
      r.note?.length > 160
    )
      throw Error('Check player roles and attendance.');
    if (r.status === 'no-show' && !r.confirmed) throw Error('Confirm each missed commitment.');
  }
}
export function saved(w) {
  return Object.values(w.foundry?.pastEvents || {}).filter((e) => e.state === scopeOf(w) && !e.deleted);
}
export function applyPast(w, input) {
  // Name corrections made while recording travel with the save and are kept for every organiser.
  const { rememberedMatches, ...e } = input;
  const old = w.foundry?.pastEvents || {};
  if (e.state !== scopeOf(w) || !e.id || !e.version) throw Error('Check the selected state.');
  if (old[e.id]?.version === e.version) return w;
  if (old[e.id]?.version !== e.baseVersion)
    throw Error('Another organiser changed this event. Reopen the latest record before saving.');
  if (!e.deleted) {
    validate(e);
    if (
      saved(w).some(
        (other) => duplicate(e, other) && !e.separate?.includes(other.id) && !other.separate?.includes(e.id),
      )
    )
      throw Error('A similar event was added. Check the event details.');
  }
  const aliases = rememberedAliases(w.foundry?.attendanceAliases, rememberedMatches);
  return { ...w, foundry: { ...w.foundry, pastEvents: { ...old, [e.id]: e }, ...(aliases ? { attendanceAliases: aliases } : {}) } };
}
// { "typed name|join": playerId }. Bounded so a long history can't grow the workspace without limit.
export function rememberedAliases(current, added) {
  if (!added || typeof added !== 'object' || !Object.keys(added).length) return null;
  const out = { ...(current && typeof current === 'object' ? current : {}) };
  for (const [key, id] of Object.entries(added))
    if (typeof key === 'string' && key.length <= 120 && /\|(join|sub)$/.test(key) && typeof id === 'string' && id.length <= 80) out[key] = id;
  const keys = Object.keys(out);
  for (const key of keys.slice(0, Math.max(0, keys.length - 1000))) delete out[key];
  return out;
}
export function plannerHistory(events, state, now) {
  return events
    .filter((x) => Number.isFinite(x.start) && x.start <= now)
    .map((x) => ({
      state,
      id: x.key,
      planner: true,
      kind: x.kind,
      date: day(x.start),
      time: new Date(x.start).toISOString().slice(11, 16),
      alliance: x.alliance,
      legion: x.legion,
      method: x.plan && x.rows.length ? 'full' : 'known',
      // Planner battles keep the previous-battles row: start time, no-shows and attendance rate.
      start: x.start,
      rate: x.metrics?.rate ?? null,
      noShows: x.metrics?.noShows ?? 0,
      // Optional opponent and result details; absent on older events.
      battle: x.battle ?? null,
      rows: x.rows.map(({ id, player, status, record }) => ({
        id: String(id),
        name: player?.username || id,
        role: record.role,
        status: record.role === 'sub' && status === 'attended' ? 'participated' : status || 'pending',
      })),
    }));
}
export function summaries(events, kind = '', complete = false) {
  const out = new Map(),
    seen = new Set();
  for (const e of events) {
    if (seen.has(e.id) || (kind && e.kind !== kind) || (complete && partial(e))) continue;
    seen.add(e.id);
    for (const r of e.rows) {
      if (r.transferredOut) continue;
      const v = out.get(r.id) || {
        id: r.id,
        name: r.name,
        hits: 0,
        misses: 0,
        excluded: 0,
        partial: 0,
        history: [],
        counts: {},
      };
      if (v.history.some((h) => h.e.id === e.id)) continue;
      v.history.push({ e, r });
      v.counts[r.status] = (v.counts[r.status] || 0) + 1;
      if (['attended', 'participated'].includes(r.status)) v.hits++;
      else if (r.status === 'no-show') v.misses++;
      else v.excluded++;
      if (partial(e)) v.partial++;
      v.total = v.hits + v.misses;
      v.rate = v.total ? Math.round((100 * v.hits) / v.total) + '%' : 'Not enough attendance history';
      out.set(r.id, v);
    }
  }
  return out;
}
export function rosterIndex(players) {
  return indexRoster(
    players.map((p) => ({
      ...p,
      matched: true,
      id: String(p.id),
      name: p.username || p.name || p.id,
      searchFields: playerSearchFields(p),
    })),
  );
}
export function matchList(text, index, legion, role) {
  const batch = parseRosterPaste(text, legion || 1);
  if (batch.errors.length || batch.overflow)
    throw Error(batch.errors[0]?.message || 'Split the list into smaller groups.');
  return batch.rows.map((r) => {
    const matches = r.fid
      ? [...index.byId.values()].filter((p) => String(p.fid) === r.fid)
      : index.byName.get(fold(r.name)) || [];
    if (['out', 'unassigned', 'other', 'other-legion'].includes(r.registration))
      throw Error('Check registration for ' + r.name);
    if (legion && r.legion && r.legion !== legion) throw Error('Check the legion for ' + r.name);
    if (matches.length !== 1 || (r.fid && r.name && !index.byName.get(fold(r.name))?.includes(matches[0])))
      throw Error('Check ' + (r.name || r.fid) + ' using Search players. Remove that line and try again.');
    return {
      player: matches[0],
      role: r.registration === 'substitute' ? 'sub' : r.registration === 'combatant' ? 'join' : role,
    };
  });
}

// Attendance for one ledger row, from the values already calculated for it: a percentage when it is genuinely known,
// otherwise a record status. Unknown attendance is never shown as 0%.
export function ledgerAttendance(event) {
  const counts = new Map();
  for (const row of event.rows || []) counts.set(row.status, (counts.get(row.status)||0)+1);
  const attended = (counts.get('attended')||0)+(counts.get('participated')||0);
  const absent = counts.get('no-show')||0, pending = counts.get('pending')||0;
  let rate = null, status = null;
  if (pending) status = 'Needs review';
  else if (event.planner) { rate = event.rate ?? null; if (rate == null) status = 'No records'; }
  else if (event.method === 'full' && !counts.get('unknown') && attended + absent > 0) rate = Math.round(100*attended/(attended+absent));
  else if (event.method === 'absent') status = 'Absences only';
  else status = event.rows?.length ? 'Partial record' : 'No records';
  const tone = rate != null ? attendanceTone(rate) : status === 'Needs review' ? 'review' : 'muted';
  return {rate, status, tone};
}
