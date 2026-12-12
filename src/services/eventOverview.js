import {outstanding} from '../../roster-site/src/foundry/phases.js'
import {conflicts as relationshipConflicts} from './relationships.js'
// Exception-driven Events dashboard model.
//
// Readiness is computed from what a planner actually needs, not from "has some players" or "has any
// teams". Every alliance and legion is evaluated on its own; cycles only group them.
//
//   state   not-started  nothing has been planned for this slot yet
//           planning     something is planned and at least one requirement is open
//           ready        every requirement is met
//           completed    the battle has started (see phase)
//   phase   battle-completed -> attendance-pending -> completed   (after the start only)
//
// Planning readiness and attendance completion are separate: one legion can be completed while another
// still needs preparation or attendance review.
import {eventAssignments, plannerSlot} from './eventPlanner.js';
import {combatantAttendance} from './attendanceHistory.js';
import {indexLeadershipEvents} from './eventLeadership.js';
import {eventLifecycle, planHasContent, planStart} from './eventLifecycle.js';
import {planCycleKey, storedCycles, validCycleDate} from './eventCycles.js';
import {state3573AllianceTags} from './state3573Alliances.js';
import {followUpVisibility} from './eventVisibility.js';

export const PLANNED_KINDS = Object.freeze(['canyon', 'foundry']);
export const LEGIONS = Object.freeze([1, 2]);

const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);

function attendanceRowsFor(players, plan, kind, alliance, legion) {
  return players.flatMap(player => {
    const record = player.plannerAttendance?.[plan.occurrenceId];
    return record && record.kind === kind && record.alliance === alliance && record.legion === legion ? [record] : [];
  });
}

export function slotReadiness(workspace, {kind, alliance, legion}, now = Date.now()) {
  const storage = workspace.foundry || {};
  const plan = plannerSlot(storage, kind, alliance, legion);
  const stage = eventLifecycle(plan, {now});
  const registrations = plan.registrations || {};
  const combatants = Object.entries(registrations).filter(([, role]) => role === 'join').map(([id]) => id);
  const substitutes = Object.values(registrations).filter(role => role === 'sub').length;
  const teamed = combatants.filter(id => plan.teams?.[id]).length;
  const start = planStart(plan);
  const base = {kind, alliance, legion, plan, stage, occurrenceId:plan.occurrenceId, start,
    cycleKey:planCycleKey(storage, kind, plan), counts:{combatants:combatants.length, substitutes, teamed}};

  if (stage === 'completed') {
    const records = attendanceRowsFor(workspace.players || [], plan, kind, alliance, legion);
    const metrics = combatantAttendance(records);
    const followUp = followUpVisibility({kind, plan, start, pending:metrics.pending, now});
    // Past its own 168 h deadline the planner is history for the dashboard (visibility only: the plan, its
    // attendance and its archive are untouched and reachable from Previous events and Reliability).
    if (Number.isFinite(followUp.clearsAt) && now >= followUp.clearsAt) return {...base, state:'not-started', historical:true, metrics, followUp, issues:[]};
    const phase = followUp.reason === 'before-battle-end' ? 'battle-completed' : metrics.pending > 0 ? 'attendance-pending' : 'completed';
    return {...base, state:'completed', phase, metrics, followUp, issues:phase === 'attendance-pending'
      ? [{id:'attendance', label:plural(metrics.pending, 'combatant') + ' pending attendance', view:'attendance'}] : []};
  }
  if (stage === 'none' || (stage === 'draft' && !planHasContent(plan))) return {...base, state:'not-started', issues:[]};

  const issues = [];
  if(kind==='foundry'&&plan.strategy){
    const decisions=outstanding(plan);
    if(decisions.length)issues.push({id:'strategy', label:decisions.join(' · '),view:'review'});
    if(relationshipConflicts(plan,workspace.talTeamPreferences).length)issues.push({id:'relationships',label:'Review team assignments',view:'teams'});
  }
  if (start === null) issues.push({id:'schedule', label:'Set the start time', view:'players'});
  if (!combatants.length) issues.push({id:'combatants', label:'Register combatants', view:'players'});
  else if (teamed < combatants.length) issues.push({id:'teams', label:plural(combatants.length - teamed, 'combatant') + ' without a team', view:'teams'});
  const review = Object.keys(plan.review || {}).length;
  if (review) issues.push({id:'review', label:plural(review, 'player') + ' to review', view:'players'});
  const assignments = eventAssignments(storage, kind);
  const conflicts = Object.keys(registrations).filter(id => ['join', 'sub'].includes(registrations[id]) && (assignments.get(id) || []).length > 1).length;
  if (conflicts) issues.push({id:'conflicts', label:plural(conflicts, 'player') + ' registered in two legions', view:'players'});
  return {...base, state:issues.length ? 'planning' : 'ready', issues};
}

const rank = {'attendance-pending':0, 'battle-completed':1};
export const needsAttention = slot => slot.issues.length > 0 && (slot.state === 'planning' || slot.phase === 'attendance-pending');

// Alliances in view: the configured state alliances plus any with a planner.
export function overviewAlliances(workspace) {
  const planned = Object.keys(workspace.foundry?.eventPlans || {}).flatMap(key => { try { return [JSON.parse(key)[1]]; } catch { return []; } });
  const tags = state3573AllianceTags(workspace.players || []);
  return [...tags, ...[...new Set(planned)].filter(tag => tag && !tags.includes(tag))];
}

const summarise = slots => ({
  ready:slots.filter(slot => slot.state === 'ready').length,
  planning:slots.filter(slot => slot.state === 'planning').length,
  notStarted:slots.filter(slot => slot.state === 'not-started').length,
  completed:slots.filter(slot => slot.state === 'completed').length,
});

// One entry per event kind. `alliance` scopes it; '' means all alliances.
export function eventsOverview(workspace, {alliance = '', now = Date.now(), kinds = PLANNED_KINDS} = {}) {
  const storage = workspace.foundry || {};
  const tags = overviewAlliances(workspace);
  const scoped = alliance ? tags.filter(tag => tag === alliance) : tags;
  const indexed = indexLeadershipEvents(workspace, now);
  return kinds.map(kind => {
    const slots = scoped.flatMap(tag => LEGIONS.map(legion => slotReadiness(workspace, {kind, alliance:tag, legion}, now)));
    const active = slots.filter(slot => slot.state !== 'not-started');
    // Planners group into the cycle they belong to. A planner with no cycle and no date is "unscheduled".
    const byCycle = new Map();
    for (const slot of active) {
      const key = slot.cycleKey || kind + ':unscheduled';
      if (!byCycle.has(key)) byCycle.set(key, []);
      byCycle.get(key).push(slot);
    }
    const cycles = [...byCycle].map(([key, members]) => {
      const date = key.split(':')[1];
      const starts = members.map(slot => slot.start).filter(Number.isFinite);
      return {key, kind, date:validCycleDate(date) ? date : null, start:starts.length ? Math.min(...starts) : null, slots:members,
        summary:summarise(members), attention:members.filter(needsAttention)};
    }).sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
    // Default cycle: the one still in play that is soonest. A cycle whose battles have all finished is history for
    // the dashboard: its follow-up work is summarised as attendance tasks (see below), not shown as a live event.
    const finished = slot => slot.state === 'completed' && slot.phase !== 'battle-completed';
    const live = cycles.filter(cycle => !cycle.slots.every(finished));
    const upcoming = live.filter(cycle => cycle.start === null || cycle.start > now);
    const underway = live.filter(cycle => cycle.start !== null && cycle.start <= now);
    const current = [...underway.sort((a, b) => b.start - a.start), ...upcoming][0] || null;
    // Anything from a finished event that still needs attendance is a dated historical task of its own,
    // under the identity of the event it belongs to. Archived instances are found through the event index.
    const fromSlots = cycles.filter(cycle => cycle !== current).flatMap(cycle => cycle.slots.filter(slot => slot.state === 'completed' && slot.phase === 'attendance-pending' && !current?.slots.includes(slot))
      .map(slot => ({kind, cycleKey:cycle.key, cycleDate:cycle.date, alliance:slot.alliance, legion:slot.legion, occurrenceId:slot.occurrenceId,
        start:slot.start, issues:slot.issues, archived:false, pending:slot.metrics.pending, end:slot.followUp.end, endSource:slot.followUp.endSource, clearsAt:slot.followUp.clearsAt})));
    const fromHistory = indexed.filter(event => event.kind === kind && !event.current && scoped.includes(event.alliance) && Number.isFinite(event.start))
      .map(event => ({event, followUp:followUpVisibility({kind, plan:event.plan, start:event.start, pending:event.metrics.pending, now})}))
      .filter(({followUp}) => followUp.visible)
      .map(({event, followUp}) => ({kind, cycleKey:planCycleKey(storage, kind, event.plan), cycleDate:event.plan?.date || new Date(event.start).toISOString().slice(0, 10),
        alliance:event.alliance, legion:event.legion, occurrenceId:event.occurrenceId, start:event.start, archived:true, pending:event.metrics.pending,
        end:followUp.end, endSource:followUp.endSource, clearsAt:followUp.clearsAt,
        issues:[{id:'attendance', label:plural(event.metrics.pending, 'combatant') + ' pending attendance', view:'attendance'}]}));
    const historicalTasks = [...fromSlots, ...fromHistory].sort((a, b) => b.start - a.start);
    const events = new Map(); // all slots, for per-alliance expansion
    // A legion whose planner is a finished event stays reachable as an empty row; its follow-up work lives in the summary.
    const inView = slot => slot.state !== 'completed' || Boolean(current?.slots.includes(slot));
    // Participation is per occurrence: an alliance is listed only when one of its legions has a real planning record in
    // the current event. The directory, rankings, membership, past events and empty placeholder records never count.
    const participants = new Set((current?.slots || []).map(slot => slot.alliance));
    for (const tag of scoped) if (participants.has(tag)) events.set(tag, slots.filter(slot => slot.alliance === tag).map(slot => inView(slot) ? slot : {...slot, state:'not-started', issues:[], finishedEvent:true}));
    const counted = [...events.values()].flat().filter(slot => current?.slots.includes(slot) || slot.state === 'not-started');
    return {kind, slots, cycles, current, participants:[...participants], summary:summarise(counted),
      historicalTasks, byAlliance:events,
      nextSuggestion:nextEventDate(now), attention:(current?.attention || []).sort((a, b) => (rank[a.phase] ?? 2) - (rank[b.phase] ?? 2) || (a.start ?? Infinity) - (b.start ?? Infinity))};
  });
}

// A starting point between events: the next Saturday (UTC) that is not already a stored cycle.
export function nextEventDate(now = Date.now(), storage = null, kind = null) {
  const taken = new Set(storedCycles(storage).filter(cycle => !kind || cycle.kind === kind).map(cycle => cycle.date));
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  for (let i = 1; i < 60; i++) {
    const candidate = new Date(day.getTime() + i * 86_400_000);
    const iso = candidate.toISOString().slice(0, 10);
    if (candidate.getUTCDay() === 6 && !taken.has(iso)) return iso;
  }
  return null;
}

// "Ready legions" text for an alliance summary row.
export function allianceSummary(slots) {
  const active = slots.filter(slot => slot.state !== 'not-started');
  const ready = slots.filter(slot => slot.state === 'ready' || (slot.state === 'completed' && slot.phase === 'completed')).length;
  return {ready, total:LEGIONS.length, active:active.length, label:ready + '/' + LEGIONS.length + ' ready'};
}
