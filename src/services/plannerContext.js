// Persistent planner context: event cycle + alliance + legion.
//
// The selected CYCLE is the unit of context, not an occurrence id. Changing alliance or legion resolves
// that slot's own independent planner inside the same cycle, and switching Players / Teams / Attendance
// never changes it. A slot that has no planner in the selected cycle resolves to null (and is offered
// "set up this planner") rather than silently showing a different event.
import {attendanceHistory} from './attendanceHistory.js';
import {eventAssignments, plannerSlot} from './eventPlanner.js';
import {eventLifecycle, planHasContent, planStart, LIFECYCLE_LABELS} from './eventLifecycle.js';
import {cycleKey, planCycleKey, storedCycles, validCycleDate} from './eventCycles.js';

export const unscheduledKey = kind => kind + ':unscheduled';
const keyOf = (storage, kind, plan) => planCycleKey(storage, kind, plan) || unscheduledKey(kind);
const dateOfKey = key => { const date = key.split(':')[1]; return validCycleDate(date) ? date : null; };

// Every cycle of this event type that any alliance has a planner or a record in, newest first.
export function cycleOptions(workspace, kind, now = Date.now()) {
  const storage = workspace.foundry || {};
  const found = new Map();
  const add = (key, extra = {}) => { found.set(key, {key, date:dateOfKey(key), ...found.get(key), ...extra}); };
  for (const cycle of storedCycles(storage)) if (cycle.kind === kind) add(cycleKey(kind, cycle.date, cycle.ordinal || 1), {stored:true, id:cycle.id});
  for (const [slotKey, plan] of Object.entries(storage.eventPlans || {})) {
    let slot; try { slot = JSON.parse(slotKey); } catch { continue; }
    if (slot[0] !== kind || !planHasContent(plan) && plan.lifecycle !== 'draft') continue;
    add(keyOf(storage, kind, plan), {current:true});
  }
  for (const entry of Object.values(storage.eventArchives || {})) if (entry.kind === kind && !entry.discarded && planHasContent(entry.plan)) add(keyOf(storage, kind, entry.plan));
  for (const player of workspace.players || []) for (const {record, start} of attendanceHistory(player.plannerAttendance)) {
    if (record.kind !== kind) continue;
    const date = new Date(start).toISOString().slice(0, 10);
    // A record belongs to a known cycle when one exists for that day; otherwise to the day itself.
    add(found.has(cycleKey(kind, date, 1)) ? cycleKey(kind, date, 1) : cycleKey(kind, date, 1));
  }
  const today = new Date(now).toISOString().slice(0, 10);
  return [...found.values()].map(option => ({...option, upcoming:Boolean(option.date && option.date >= today)}))
    .sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999'));
}

// The cycle to open by default for a slot: the slot's own active planner, else the soonest upcoming cycle,
// else the most recent one.
export function defaultCycleKey(workspace, kind, alliance, legion, now = Date.now()) {
  const storage = workspace.foundry || {};
  const plan = plannerSlot(storage, kind, alliance, legion);
  if (planHasContent(plan) || plan.lifecycle === 'draft') return keyOf(storage, kind, plan);
  const options = cycleOptions(workspace, kind, now);
  const upcoming = options.filter(option => option.upcoming).sort((a, b) => a.date.localeCompare(b.date))[0];
  return (upcoming || options[0])?.key || null;
}

const STATUS = {draft:'Draft', planning:'Planning', ready:'Ready', completed:'Completed', archived:'Completed'};
// The planner of one alliance and legion inside one cycle. `current` is the slot's editable plan;
// anything else is history and read-only. Rosters and teams are only ever shown when they were retained.
export function resolveSlotInCycle(workspace, {kind, alliance, legion, cycle}, now = Date.now()) {
  const storage = workspace.foundry || {};
  const plan = plannerSlot(storage, kind, alliance, legion);
  if (cycle && keyOf(storage, kind, plan) === cycle && (planHasContent(plan) || plan.lifecycle === 'draft')) {
    const stage = eventLifecycle(plan, {now});
    return {current:true, occurrenceId:plan.occurrenceId, plan, stage, label:LIFECYCLE_LABELS[stage]};
  }
  const archived = Object.values(storage.eventArchives || {}).filter(entry => entry.kind === kind && entry.alliance === alliance && entry.legion === legion &&
    !entry.discarded && planHasContent(entry.plan) && keyOf(storage, kind, entry.plan) === cycle)
    .sort((a, b) => (planStart(b.plan) || 0) - (planStart(a.plan) || 0))[0];
  if (archived) return {current:false, retained:true, occurrenceId:archived.plan.occurrenceId, plan:archived.plan, stage:'archived', label:'Archived'};
  // Attendance survives even when the planning data was not retained. Never invent a roster or teams.
  const date = dateOfKey(cycle || '');
  const record = [];
  for (const player of workspace.players || []) for (const [occurrenceId, row] of Object.entries(player.plannerAttendance || {})) {
    if (row.kind === kind && row.alliance === alliance && row.legion === legion && date && row.startAt?.slice(0, 10) === date) record.push({occurrenceId, row});
  }
  if (record.length) return {current:false, retained:false, occurrenceId:record[0].occurrenceId, plan:null, stage:'archived', label:'Attendance only'};
  return null;
}

export function cycleLabel(option, now = Date.now()) {
  if (!option) return 'No event';
  const date = option.date ? new Date(option.date + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}) : 'Unscheduled';
  return date + (option.upcoming ? ' · Upcoming' : option.current ? ' · In progress' : ' · Completed');
}

// Players registered in two legions of the same event type are an allocation conflict to resolve.
export const registrationConflicts = (storage, kind) => [...eventAssignments(storage, kind)].filter(([, rows]) => rows.length > 1).map(([id]) => id);
