// Calendar items and their lifecycle status. Pure functions: no React, no storage.
import {attendanceOpen} from '../../../src/services/eventPlanner.js';
import {eventLeadershipState} from '../../../src/services/eventLeadership.js';
import {ledgerAttendance} from './history.js';
import {attendanceTone} from './battleInfo.js';

export const DAY = 86400000;
export const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const hhmm = (ms) => new Date(ms).toISOString().slice(11, 16);

// Same colour per alliance as the existing past-event list, so alliance colour coding is unchanged.
const ALLIANCE_COLOURS = ['#92bfff', '#9ce0c3', '#f5ad36', '#eba8bd'];
export const allianceColour = (tag) =>
  tag ? ALLIANCE_COLOURS[tag.split('').reduce((n, c) => n + c.charCodeAt(0), 0) % 4] : '#8ea2c6';

// Status of a planner battle. Before it starts: Ready or Scheduled. After it: an attendance action until
// every combatant is resolved, then the attendance percentage. Progress is never shown as a percentage.
export function plannerStatus(event, now) {
  if (!Number.isFinite(event.start)) return {note: 'Time not set', tone: 'muted'};
  if (event.start > now) {
    const state = eventLeadershipState(event, now);
    return state.needsAttention ? {note: 'Scheduled', tone: 'muted'} : {note: 'Ready', tone: 'ready'};
  }
  if (!attendanceOpen(new Date(event.start).toISOString(), now)) return {note: 'Attendance opens 1 h after start', tone: 'muted'};
  const m = event.metrics || {};
  if (!m.registered) return {note: 'No combatants registered', tone: 'muted'};
  if (!m.pending) return m.rate == null ? {note: 'Attendance complete', tone: 'muted'} : {note: m.rate + '% attended', tone: attendanceTone(m.rate), rate: m.rate};
  if (!m.resolved) return {action: 'Record attendance', outstanding: true};
  return {note: m.resolved + ' of ' + m.registered + ' marked', tone: 'muted', action: 'Continue attendance', outstanding: true};
}

// Status of a manually recorded past event, from the same values the Event history ledger uses.
export function recordStatus(record) {
  const a = ledgerAttendance(record);
  if (a.rate != null) return {note: a.rate + '% attended', tone: a.tone, rate: a.rate};
  if (a.status === 'Needs review') return {note: 'Needs review', tone: 'muted', action: 'Continue attendance', outstanding: true};
  return {note: a.status, tone: 'muted'};
}

// One list of calendar items for the alliance in view: planner battles (past and upcoming) and saved past records.
export function calendarItems({events = [], records = [], alliance = '', now}) {
  const planner = events
    .filter((e) => Number.isFinite(e.start) && (!alliance || e.alliance === alliance))
    .map((e) => ({id: 'p:' + e.key, source: 'planner', kind: e.kind, alliance: e.alliance, legion: e.legion,
      start: e.start, date: isoDay(e.start), time: hhmm(e.start), status: plannerStatus(e, now), event: e}));
  const past = records
    .filter((r) => r.date && (!alliance || !r.alliance || r.alliance === alliance))
    .map((r) => {
      const start = Date.parse(r.date + 'T' + (r.time || '00:00') + ':00Z');
      return {id: 'r:' + r.id, source: 'record', kind: r.kind, alliance: r.alliance || '', legion: r.legion,
        start, date: r.date, time: r.time || '', status: recordStatus(r), record: r};
    });
  return [...planner, ...past].sort((a, b) => a.start - b.start || (a.legion || 0) - (b.legion || 0));
}

// Monday-first grid of whole weeks covering the month that contains `date` (YYYY-MM-DD).
export function monthGrid(date) {
  const first = Date.parse(date.slice(0, 7) + '-01T00:00:00Z');
  const start = first - ((new Date(first).getUTCDay() + 6) % 7) * DAY;
  const next = new Date(first); next.setUTCMonth(next.getUTCMonth() + 1);
  const days = [];
  for (let t = start; t < next.getTime() || days.length % 7; t += DAY) days.push(isoDay(t));
  return days;
}

export function weekOf(date) {
  const t = Date.parse(date + 'T00:00:00Z');
  const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
  return Array.from({length: 7}, (_, i) => isoDay(monday + i * DAY));
}

export function shiftMonth(date, delta) {
  const d = new Date(date.slice(0, 7) + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + delta);
  return isoDay(d.getTime());
}

// Shows items on the device's clock when `local` is set: day and time move, nothing else changes.
// UTC stays the default display, as the project rules require.
const pad = (n) => String(n).padStart(2, '0');
export function inZone(items, now, local) {
  if (!local) return {items, today: isoDay(now), zone: 'UTC'};
  const dayOf = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const zone = new Intl.DateTimeFormat(undefined, {timeZoneName: 'short'}).formatToParts(new Date(now)).find((p) => p.type === 'timeZoneName')?.value || 'Local';
  return {zone, today: dayOf(now), items: items.map((i) => Number.isFinite(i.start) && (i.source === 'planner' || i.time)
    ? {...i, date: dayOf(i.start), time: pad(new Date(i.start).getHours()) + ':' + pad(new Date(i.start).getMinutes())} : i)};
}
