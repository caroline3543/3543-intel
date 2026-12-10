// Dashboard visibility policy for follow-up work after a battle. ONE place decides it; every Events
// dashboard view (All planners, Needs attention, alliance filter, counts, summaries) calls into it.
//
// This is a visibility rule only. It never reads or writes attendance, planners or archives, so applying
// it cannot delete, reset, complete or re-mark anything. Historical access (Previous events, Reliability,
// corrections) does not use it at all.
//
//   before the battle ends          not a follow-up task (planning/preparation rules apply elsewhere)
//   battle end .. + 168 h (exclusive) follow-up tasks are shown while combatants are still pending
//   at or after battle end + 168 h   follow-up tasks are hidden, whatever is unresolved
//   nothing pending                  hidden immediately
//
// Each planner (kind + alliance + legion + occurrence) is judged on its own battle end.
//
// Battle end, in order of authority:
//   1. recorded    plan.battleEndedAt / plan.battleEnd (ISO UTC), set when an organiser records the real end
//   2. scheduled   verified start time + the battle duration for that event kind (DEFAULT_DURATION_MS)
//   3. none        no verified start. The planner has no timeline, so it is NEVER shown as a follow-up task
//                  and nothing is invented (not the current time, not creation or modification time).
//
// The repo holds no battle duration. The only existing statement of one is the attendance rule that opens
// one hour after the start (attendanceOpen), so one hour is the documented default and is the single value
// to change if the game's duration differs; a recorded end always wins over it.
export const CLEARANCE_MS = 168 * 3_600_000;
export const HOUR_MS = 3_600_000;
export const DEFAULT_DURATION_MS = Object.freeze({canyon:HOUR_MS, foundry:HOUR_MS});

const iso = value => { const ms = Date.parse(value); return Number.isFinite(ms) ? ms : null; };

// {at, source} or null. `start` is a verified start in ms (or ISO) for the planner.
export function battleEnd({kind, plan, start}) {
  const recorded = iso(plan?.battleEndedAt ?? plan?.battleEnd);
  if (recorded !== null) return {at:recorded, source:'recorded'};
  const begin = typeof start === 'number' ? (Number.isFinite(start) ? start : null) : iso(start);
  const duration = DEFAULT_DURATION_MS[kind];
  if (begin === null || !duration) return null;
  return {at:begin + duration, source:'scheduled'};
}

export const clearsAt = end => end ? end.at + CLEARANCE_MS : null;

// The decision for one planner. `pending` is its unresolved combatant count.
export function followUpVisibility({kind, plan, start, pending = 0, now = Date.now()}) {
  const end = battleEnd({kind, plan, start});
  if (!end) return {visible:false, reason:'no-timeline', end:null, clearsAt:null, remainingMs:null};
  const deadline = clearsAt(end);
  const base = {end:end.at, endSource:end.source, clearsAt:deadline, remainingMs:Math.max(0, deadline - now)};
  if (now < end.at) return {...base, visible:false, reason:'before-battle-end'};
  if (!(pending > 0)) return {...base, visible:false, reason:'resolved'};
  if (now >= deadline) return {...base, visible:false, reason:'expired'};
  return {...base, visible:true, reason:'open'};
}

// Whole days (rounded up) left on the dashboard, for display.
export const daysRemaining = remainingMs => Math.max(1, Math.ceil(remainingMs / 86_400_000));

// Summary wording for a set of visible tasks, never implying a shared deadline that does not exist.
export function remainingLabel(tasks, now = Date.now()) {
  const deadlines = tasks.map(task => task.clearsAt).filter(Number.isFinite);
  if (!deadlines.length) return '';
  const days = deadlines.map(deadline => daysRemaining(deadline - now));
  const low = Math.min(...days), high = Math.max(...days);
  const unit = value => value + (value === 1 ? ' day' : ' days');
  return low === high ? unit(low) + ' remaining on dashboard' : 'next clears in ' + unit(low) + ' · last in ' + unit(high);
}

// The next moment any planner's visibility changes (a deadline or a battle end), so a view can re-evaluate
// exactly when needed instead of polling.
export function nextVisibilityChange(entries, now = Date.now()) {
  const points = entries.flatMap(entry => [entry.end, entry.clearsAt]).filter(value => Number.isFinite(value) && value > now);
  return points.length ? Math.min(...points) : null;
}

// "Previous events" membership: an archived event that has started, or any event whose battle has ended.
// An unarchived event that is out of the dashboard window stays here, so clearing it is never a loss of access.
export function isPreviousEvent(event, now = Date.now()) {
  if (!Number.isFinite(event.start)) return false;
  if (event.lifecycle === 'archived') return event.start <= now;
  const end = battleEnd({kind:event.kind, plan:event.plan, start:event.start});
  return Boolean(end) && now >= end.at;
}
