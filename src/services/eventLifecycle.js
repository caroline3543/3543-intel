// Event-instance lifecycle for the recurring Foundry and Canyon Clash planners.
//
// A planner "slot" is [kind, alliance, legion]. A slot holds at most one CURRENT event instance
// (workspace.foundry.eventPlans[slot]); every instance has its own unique occurrenceId. Planning
// data, registrations, teams and the per-player attendance records (player.plannerAttendance) are
// all keyed by that occurrenceId, so a new instance can never inherit another instance's state.
//
//   none ─ start ─▶ draft ─▶ planning ─▶ ready ─▶ completed ─ archive ─▶ archived (eventArchives)
//
// The stage is derived from the instance itself (nothing to drift out of sync); the only stored
// marker is plan.lifecycle === 'draft', which lets a deliberately opened but still empty event
// count as an active event.
//
//   reset    clears the CURRENT instance. An instance that never started is discarded (its unresolved
//            attendance placeholders are voided); one that did start is archived with its history.
//   archive  moves a started instance to history and leaves the slot with no active event.
//   start    opens a clean instance; it can selectively copy PLANNING choices from a previous one.
import {EVENT_LIMITS,EVENT_NAMES,TEAM_NAMES,attendanceOpen,eventAssignments,eventStart,isParticipant,plannerKey,plannerSlot} from './eventPlanner.js';
import {conflicts} from './relationships.js'
import {ensureCycle} from './eventCycles.js';

export const EVENT_LIFECYCLE = Object.freeze(['draft','planning','ready','completed','archived']);
import {strategyCopy,outstanding} from '../../roster-site/src/foundry/phases.js'
export const DUPLICATE_OPTIONS = Object.freeze([
  ['roster','Player roster'],
  ['roles','Combatant and substitute selections'],
  ['teams','Team assignments'],
  ['teamNames','Team names and colours'],
  ['time','Legion time'],
  ['settings','Planner settings'],
]);

const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = value => plain(value) ? Object.keys(value).length : 0;
const slotKey = (kind, alliance, legion) => plannerKey(kind, alliance, legion);

export function planStart(plan) {
  const start = Date.parse(eventStart(plan?.date, plan?.time));
  return Number.isFinite(start) ? start : null;
}
export const planStarted = (plan, now = Date.now()) => {
  const start = planStart(plan);
  return start !== null && start <= now;
};
// An instance counts as "used" once anything has been planned on it.
export const planHasContent = plan => Boolean(plan && (plan.date || plan.time || plan.strategy?.version || count(plan.registrations) ||
  count(plan.teams) || count(plan.assignments)));

// 'none' means the slot has no active event: it is either untouched or was reset / archived.
export function eventLifecycle(plan, {now = Date.now(), archived = false} = {}) {
  if (archived) return 'archived';
  if (!plan) return 'none';
  if (planStarted(plan, now)) return 'completed';
  if (!planHasContent(plan)) return plan.lifecycle === 'draft' ? 'draft' : 'none';
  const participants = Object.values(plan.registrations || {}).filter(isParticipant).length;
  const scheduled = planStart(plan) !== null;
  if (!scheduled && !participants) return 'draft';
  const combatants = Object.entries(plan.registrations || {}).filter(([, role]) => role === 'join').map(([id]) => id);
  if (scheduled && combatants.length && combatants.every(id => plan.teams?.[id]) && !count(plan.review) && !outstanding(plan).length) return 'ready';
  return 'planning';
}
export const isActiveLifecycle = state => ['draft', 'planning', 'ready', 'completed'].includes(state);

export const LIFECYCLE_LABELS = Object.freeze({draft:'Planning', planning:'Planning', ready:'Ready', completed:'Completed', archived:'Archived', none:'No upcoming battle'});

function blankPlan(kind, alliance, legion, occurrenceId, fields = {}) {
  return {occurrenceId, teamCount:4, registrations:{}, registeredUnder:{}, teams:{}, assignments:{}, ...fields};
}
// A reset of an event that never started is a fresh draft of the SAME cycle; anything that took place is
// history and the slot's next plan is not part of that cycle.
const cycleFields = (prior, now) => prior?.cycleId && !planStarted(prior, now) ? {cycleId:prior.cycleId} : {};
const validNewId = (kind, alliance, legion, occurrenceId) =>
  typeof occurrenceId === 'string' && occurrenceId.startsWith(slotKey(kind, alliance, legion) + ':') && occurrenceId.length > slotKey(kind, alliance, legion).length + 1;

// A started, unmarked or unresolved placeholder belongs to an event that never took place.
export function voidUnplayedAttendance(players, occurrenceId, now) {
  return players.map(player => {
    const record = player.plannerAttendance?.[occurrenceId];
    if (!record || record.result || Date.parse(record.startAt) <= now) return player;
    const next = {...player.plannerAttendance};
    delete next[occurrenceId];
    return {...player, plannerAttendance:next};
  });
}

function retire(workspace, kind, alliance, legion, prior, nextPlan, reason, now) {
  const storage = workspace.foundry || {};
  const discarded = !planStarted(prior, now);
  const key = slotKey(kind, alliance, legion);
  const eventArchives = {...storage.eventArchives};
  if (planHasContent(prior)) {
    eventArchives[prior.occurrenceId] = {kind, alliance, legion, archivedAt:new Date(now).toISOString(), reason,
      ...(discarded ? {discarded:true} : {}), plan:prior};
  }
  const players = discarded && planHasContent(prior) ? voidUnplayedAttendance(workspace.players || [], prior.occurrenceId, now) : workspace.players;
  return {...workspace, players, foundry:{...storage, eventArchives, eventPlans:{...storage.eventPlans, [key]:nextPlan}}};
}

export function resetPlanner(workspace, {kind, alliance, slots}, now) {
  const storage = workspace.foundry || {};
  if (!Array.isArray(slots) || !slots.length || slots.length > 2 || new Set(slots.map(slot => slot.legion)).size !== slots.length) return workspace;
  if (slots.some(slot => ![1, 2].includes(slot.legion) || !validNewId(kind, alliance, slot.legion, slot.occurrenceId) ||
    plannerSlot(storage, kind, alliance, slot.legion).occurrenceId !== slot.expectedOccurrenceId)) return workspace;
  let next = workspace;
  for (const slot of slots) {
    const prior = plannerSlot(next.foundry, kind, alliance, slot.legion);
    // An untouched slot has nothing to clear.
    if (!planHasContent(prior) && prior.lifecycle !== 'draft') continue;
    next = retire(next, kind, alliance, slot.legion, prior, blankPlan(kind, alliance, slot.legion, slot.occurrenceId, cycleFields(prior, now)), 'reset', now);
  }
  return next;
}

export function archiveEvent(workspace, {kind, alliance, legion, expectedOccurrenceId, occurrenceId}, now) {
  const prior = plannerSlot(workspace.foundry, kind, alliance, legion);
  if (prior.occurrenceId !== expectedOccurrenceId || !validNewId(kind, alliance, legion, occurrenceId)) return workspace;
  if (eventLifecycle(prior, {now}) !== 'completed' || !attendanceOpen(eventStart(prior.date, prior.time), now)) return workspace;
  return retire(workspace, kind, alliance, legion, prior, blankPlan(kind, alliance, legion, occurrenceId), 'archived', now);
}

function sourcePlan(workspace, {kind, alliance, legion}, occurrenceId) {
  const archived = workspace.foundry?.eventArchives?.[occurrenceId];
  const candidate = archived && !archived.discarded ? archived : {kind, alliance, legion, plan:plannerSlot(workspace.foundry, kind, alliance, legion)};
  if (candidate.plan?.occurrenceId !== occurrenceId || candidate.kind !== kind || candidate.alliance !== alliance || candidate.legion !== legion) return null;
  return planHasContent(candidate.plan) ? candidate.plan : null;
}

// Only planning choices are ever copied. Attendance, outstanding tasks, availability confirmations,
// attribution, power readings, imports and completion status are never read from the source.
export function duplicatedPlan(workspace, {kind, alliance, legion, occurrenceId, sourceOccurrenceId, include = {}}) {
  const source = sourcePlan(workspace, {kind, alliance, legion}, sourceOccurrenceId);
  if (!source) return null;
  const options = {roster:false, roles:false, teams:false, teamNames:false, time:false, settings:false, ...include};
  options.roles &&= options.roster;
  options.teams &&= options.roster && options.roles;
  const limits = EVENT_LIMITS[kind];
  const valid = new Set((workspace.players || []).filter(player => player.membershipStatus !== 'transferred_out').map(player => String(player.id)));
  const elsewhere = new Set();
  for (const [id, rows] of eventAssignments(workspace.foundry, kind))
    if (rows.some(row => row.alliance !== alliance || row.legion !== legion)) elsewhere.add(id);
  const skipped = [];
  const registrations = {}, registeredUnder = {};
  if (options.roster) {
    const used = {join:0, sub:0};
    for (const [id, role] of Object.entries(source.registrations || {})) {
      if (!isParticipant(role) || (source.registeredUnder?.[id] && source.registeredUnder[id] !== alliance)) continue;
      if (!valid.has(id)) { skipped.push({id, reason:'no longer a member'}); continue; }
      if (elsewhere.has(id)) { skipped.push({id, reason:'assigned to another legion'}); continue; }
      // Without role selections the roster is reused as combatants up to the combatant limit.
      const carried = options.roles ? role : 'join';
      if (used[carried] >= limits[carried]) { skipped.push({id, reason:'no ' + carried + ' slot'}); continue; }
      used[carried]++;
      registrations[id] = carried;
      registeredUnder[id] = alliance;
    }
  }
  const plan = blankPlan(kind, alliance, legion, occurrenceId, {registrations, registeredUnder, lifecycle:'draft'});
  // Copied registrations are NOT confirmed availability. Every one starts under review, and players whose
  // circumstances may have changed carry the reason, so a leader confirms them before the planner is ready.
  const people = new Map((workspace.players || []).map(player => [String(player.id), player]));
  const review = {};
  for (const id of Object.keys(registrations)) {
    const player = people.get(id), reasons = ['unconfirmed'];
    if (player?.allianceTag && player.allianceTag !== alliance) reasons.push('alliance-changed');
    review[id] = reasons;
  }
  if (Object.keys(review).length) plan.review = review;
  if(kind==='foundry'&&options.settings&&source.strategy)plan.strategy=strategyCopy(source.strategy);
  plan.copiedFrom = sourceOccurrenceId;
  const teamCount = [2, 3, 4, 5, 6].includes(source.teamCount) ? source.teamCount : 4;
  if (options.teams || options.teamNames) plan.teamCount = teamCount;
  if (options.teams) {
    const names = TEAM_NAMES.slice(0, teamCount);
    plan.teams = Object.fromEntries(Object.entries(source.teams || {}).filter(([id, team]) => registrations[id] === 'join' && names.includes(team)));
    plan.assignments = Object.fromEntries(Object.entries(source.assignments || {}).filter(([id]) => plan.teams[id]));
    for (const field of ['teamLocks', 'manualTeams'])
      if (plain(source[field])) plan[field] = Object.fromEntries(Object.entries(source[field]).filter(([id]) => plan.teams[id]));
    if (plain(source.teamLeaders)) plan.teamLeaders = Object.fromEntries(Object.entries(source.teamLeaders).filter(([team, id]) => plan.teams[id] === team));
  }
  if (options.teamNames && plain(source.teamNames)) plan.teamNames = {...source.teamNames};
  // V3.3: team identity is copied by value. Ids are scoped to the slot, so the copy shares no mutable state with the source.
  if (options.teamNames && plain(source.teamMeta)) plan.teamMeta = JSON.parse(JSON.stringify(source.teamMeta));
  // A start time alone is not a valid schedule, so it is carried as a hint that pre-fills the schedule form.
  const time = source.time || source.timeHint;
  if (options.time && /^\d{2}:\d{2}$/.test(time || '')) plan.timeHint = time;
  if (options.settings && typeof source.shareInstructions === 'string') plan.shareInstructions = source.shareInstructions;
  if(conflicts(plan,workspace.talTeamPreferences).length)return null
  return {plan, skipped};
}

export function startEvent(workspace, {kind, alliance, legion, expectedOccurrenceId, occurrenceId, duplicate, cycle}, now) {
  const storage = workspace.foundry || {};
  const prior = plannerSlot(storage, kind, alliance, legion);
  if (prior.occurrenceId !== expectedOccurrenceId || !validNewId(kind, alliance, legion, occurrenceId)) return workspace;
  const state = eventLifecycle(prior, {now});
  // Create-or-open the shared cycle first. Its natural key makes this idempotent.
  let ensured = null;
  if (cycle) {
    ensured = ensureCycle(storage, {kind, date:cycle.date, ordinal:cycle.ordinal, id:cycle.id});
    if (!ensured) return workspace;
    const id = ensured.cycle.id;
    // This alliance and legion already has its planner in the cycle (current, or one that took place).
    const archived = Object.values(storage.eventArchives || {}).some(entry => !entry.discarded && entry.kind === kind &&
      entry.alliance === alliance && entry.legion === legion && entry.plan?.cycleId === id);
    if (prior.cycleId === id || archived) return ensured.created ? {...workspace, foundry:{...storage, eventCycles:ensured.eventCycles}} : workspace;
  }
  let next = blankPlan(kind, alliance, legion, occurrenceId, {lifecycle:'draft', ...(ensured ? {cycleId:ensured.cycle.id} : {})});
  if (duplicate) {
    const copy = duplicatedPlan(workspace, {kind, alliance, legion, occurrenceId, sourceOccurrenceId:duplicate.sourceOccurrenceId, include:duplicate.include});
    if (!copy) return workspace;
    next = {...copy.plan, ...(ensured ? {cycleId:ensured.cycle.id} : {})};
  }
  const withCycle = result => ensured?.created ? {...result, foundry:{...result.foundry, eventCycles:ensured.eventCycles}} : result;
  // A slot that already has a clean draft is simply opened, so no duplicate instance is created.
  if (state === 'draft' && !duplicate && !ensured) return workspace;
  if (state === 'none' || state === 'draft') return withCycle(retire(workspace, kind, alliance, legion, prior, next, 'replaced', now));
  // A planned event that has not started must be reset or played first; a started one needs attendance open.
  if (state !== 'completed' || !attendanceOpen(eventStart(prior.date, prior.time), now)) return workspace;
  return withCycle(retire(workspace, kind, alliance, legion, prior, next, 'replaced', now));
}

export function applyLifecycleAction(workspace, action, now = Date.now()) {
  const {kind, alliance, legion, lifecycle} = action;
  if (!Object.hasOwn(EVENT_NAMES, kind) || !alliance || ![1, 2].includes(legion) || !plain(lifecycle)) return workspace;
  if(lifecycle.type==='register'){
    const prior=[1,2].map(n=>plannerSlot(workspace.foundry,kind,alliance,n))
    if(prior.some((p,i)=>p.occurrenceId!==lifecycle.slots[i]?.expectedOccurrenceId))return workspace
    const active=prior.find(p=>['planning','ready','draft'].includes(eventLifecycle(p,{now})))
    const draftGroup=active?.draftGroup||lifecycle.slots[0].occurrenceId
    return lifecycle.slots.reduce((data,entry,i)=>{
      if(!['none','archived','completed'].includes(eventLifecycle(prior[i],{now})))return data
      const next=startEvent(data,{kind,alliance,legion:i+1,...entry},now)
      if(data===next)return data
      const key=plannerKey(kind,alliance,i+1)
      const slot=next.foundry.eventPlans[key]
      return {...next,foundry:{...next.foundry,eventPlans:{...next.foundry.eventPlans,[key]:{...slot,...(active?.cycleId?{cycleId:active.cycleId}:{draftGroup})}}}}
    },workspace)
  }
  if (lifecycle.type === 'archive') return archiveEvent(workspace, {kind, alliance, legion, ...lifecycle}, now);
  if (lifecycle.type === 'start') return startEvent(workspace, {kind, alliance, legion, ...lifecycle}, now);
  return workspace;
}

// Previous (archived, not discarded) instances for one slot, newest first - the "Duplicate previous event" sources.
export function previousEvents(workspace, kind, alliance, legion) {
  return Object.values(workspace.foundry?.eventArchives || {})
    .filter(entry => entry.kind === kind && entry.alliance === alliance && entry.legion === legion && !entry.discarded && planHasContent(entry.plan))
    .sort((a, b) => (planStart(b.plan) ?? Date.parse(b.archivedAt) ?? 0) - (planStart(a.plan) ?? Date.parse(a.archivedAt) ?? 0));
}

// Action builders shared by the Events dashboard and the planner menu. Each new instance gets a unique id.
const newOccurrenceId = (kind, alliance, legion) => slotKey(kind, alliance, legion) + ':' + globalThis.crypto.randomUUID();
export function startEventAction(storage, {kind, alliance, legion, duplicate, cycle}) {
  return {kind, alliance, legion, lifecycle:{type:'start', expectedOccurrenceId:plannerSlot(storage, kind, alliance, legion).occurrenceId,
    occurrenceId:newOccurrenceId(kind, alliance, legion), ...(duplicate ? {duplicate} : {}), ...(cycle ? {cycle} : {})}};
}
export function archiveEventAction(storage, {kind, alliance, legion}) {
  return {kind, alliance, legion, lifecycle:{type:'archive', expectedOccurrenceId:plannerSlot(storage, kind, alliance, legion).occurrenceId,
    occurrenceId:newOccurrenceId(kind, alliance, legion)}};
}
export function resetEventAction(storage, {kind, alliance, legions}) {
  return {kind, alliance, legion:legions[0], resetPlanner:{slots:legions.map(legion => ({legion,
    expectedOccurrenceId:plannerSlot(storage, kind, alliance, legion).occurrenceId, occurrenceId:newOccurrenceId(kind, alliance, legion)}))}};
}

// Why a legion cannot start a new event right now (null when it can), and what the leader should do instead.
export function startBlocker(storage, {kind, alliance, legion}, now = Date.now()) {
  const plan = plannerSlot(storage, kind, alliance, legion);
  const state = eventLifecycle(plan, {now});
  if (state === 'planning' || state === 'ready')
    return {state, message:alliance + ' Legion ' + legion + ' already has a battle in ' + state + '. Open it, or start over from the planner menu.'};
  if (state === 'completed' && !attendanceOpen(eventStart(plan.date, plan.time), now))
    return {state, message:'This battle has just started. You can plan the next one once attendance opens, one hour after the start.'};
  return null;
}
// Instances a new event can be copied from: archived history plus a completed event that is still current.
export function duplicateSources(storage, {kind, alliance, legion}, now = Date.now()) {
  const current = plannerSlot(storage, kind, alliance, legion);
  const sources = previousEvents({foundry:storage}, kind, alliance, legion).map(entry => entry.plan);
  if (eventLifecycle(current, {now}) === 'completed' && !sources.some(plan => plan.occurrenceId === current.occurrenceId)) sources.unshift(current);
  return sources;
}
