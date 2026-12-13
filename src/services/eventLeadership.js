import {attendanceHistory, attendancePercent, attendanceStatus, combatantAttendance, substituteParticipated} from './attendanceHistory.js';
import {withSharedPower} from './eventPower.js';
import {attendanceOpen, EVENT_NAMES, eventStart, isParticipant} from './eventPlanner.js';
import {eventLifecycle, isActiveLifecycle} from './eventLifecycle.js';

const contextKey = (kind, alliance, legion, time) => JSON.stringify([kind, alliance, legion, time]);
const validContext = (kind, alliance, legion) => Object.hasOwn(EVENT_NAMES, kind) && alliance && [1, 2].includes(legion);
const validPower = value => Number.isSafeInteger(value) && value >= 0;

function historicalPower(player, event) {
  const latest = player?.plannerPowerReadings?.[event.occurrenceId];
  const reading = Date.parse(latest?.at) > event.start ? latest?.historical : latest;
  return reading?.kind === event.kind && validPower(reading.value) && Date.parse(reading.at) <= event.start ? reading.value : null;
}

export function indexLeadershipEvents(workspace, now = Date.now()) {
  const events = new Map();
  const scheduled = new Map();
  const players = new Map((workspace.players || []).map(player => [String(player.id), player]));
  function addPlan(kind, alliance, legion, plan, current) {
    if (!validContext(kind, alliance, legion) || !plan?.occurrenceId) return;
    const key = contextKey(kind, alliance, legion, plan.occurrenceId);
    const start = Date.parse(eventStart(plan.date, plan.time));
    const event = {key, kind, alliance, legion, occurrenceId: plan.occurrenceId, start, plan, current, rows: new Map()};
    events.set(key, event);
    if (Number.isFinite(start)) scheduled.set(contextKey(kind, alliance, legion, start), event);
    for (const [id, role] of Object.entries(plan.registrations || {})) {
      if (isParticipant(role) && (!plan.registeredUnder?.[id] || plan.registeredUnder[id] === alliance)) {
        event.rows.set(id, {id, player: players.get(id), record: {role}, recorded: false});
      }
    }
  }
  const archives = workspace.foundry?.eventArchives || {};
  // A discarded instance (reset before it started) never took place: it is neither history nor a schedule entry.
  for (const {kind, alliance, legion, plan, discarded} of Object.values(archives))
    if (!discarded) addPlan(kind, alliance, legion, plan, false);
  for (const [key, plan] of Object.entries(workspace.foundry?.eventPlans || {})) {
    let context;
    try { context = JSON.parse(key); } catch { continue; }
    if (Array.isArray(context)) addPlan(...context.slice(0, 3), withSharedPower(workspace.foundry, ...context.slice(0, 3), plan, workspace.players), true);
  }
  for (const [id, player] of players) {
    for (const {id: occurrenceId, record, start} of attendanceHistory(player.plannerAttendance)) {
      const {kind, alliance, legion} = record;
      if (!validContext(kind, alliance, legion) || (archives[occurrenceId]?.discarded && !record.result)) continue;
      const key = contextKey(kind, alliance, legion, occurrenceId);
      const scheduleKey = contextKey(kind, alliance, legion, start);
      const exact = events.get(key);
      const matched = exact?.start === start ? exact : scheduled.get(scheduleKey);
      const fallbackKey = contextKey(kind, alliance, legion, 'history:' + start);
      const event = matched || events.get(fallbackKey) || {
        key: fallbackKey, kind, alliance, legion, occurrenceId, start, current: false, rows: new Map(),
      };
      events.set(event.key, event);
      event.rows.set(id, {id, player, record, recorded: true, occurrenceId});
    }
  }
  return [...events.values()].map(event => {
    const rows = [...event.rows.values()].map(row => ({
      ...row, status: attendanceStatus(row.record),
      // A reading saved on the player by the start is preferred; otherwise use the power recorded for this event
      // (the event's shared record, archived with the plan), so power entered for the battle is never reported as missing.
      power: historicalPower(row.player, {...event, occurrenceId: row.occurrenceId || event.occurrenceId}) ??
        (validPower(event.plan?.powerByPlayer?.[row.id]) ? event.plan.powerByPlayer[row.id] : null),
      // Teams are what the battle was fought with once it has started (archived or still the current plan).
      team: event.current && !(Number.isFinite(event.start) && event.start <= now) ? null : event.plan?.teams?.[row.id],
    }));
    return {...event, rows, metrics: combatantAttendance(rows.map(row => row.record)),
      lifecycle: eventLifecycle(event.plan, {now, archived: !event.current})};
  }).sort((a, b) => (b.start || 0) - (a.start || 0));
}

export function eventLeadershipState(event, now) {
  const scheduled = Number.isFinite(event.start);
  const opened = scheduled && attendanceOpen(new Date(event.start).toISOString(), now);
  const ended = scheduled && event.start <= now;
  const {metrics, rows, plan} = event;
  // Only the current instance of a slot has planning tasks: an empty slot or an archived event has none.
  if (!event.current || !isActiveLifecycle(eventLifecycle(plan, {now}))) {
    return {scheduled, opened, ended, completion: event.plan ? metrics.completion : null, tasks: [], needsAttention: false};
  }
  const registered = Boolean(rows.length);
  const combatants = rows.filter(row => row.record.role === 'join');
  const power = rows.filter(row => validPower(plan?.powerByPlayer?.[row.id]) || row.power !== null).length;
  const teamed = combatants.filter(row => plan?.teams?.[row.id]).length;
  const buildings = combatants.filter(row => plan?.assignments?.[row.id]).length;
  const completion = event.plan ? metrics.completion : null;
  const tasks = [
    {title:'Schedule', value:scheduled ? 'Scheduled' : 'Add start time', view:'players', outstanding:!scheduled},
    {title:'Registration', value:registered ? metrics.registered + ' combatants · ' + (rows.length - metrics.registered) + ' substitutes' : 'Add participants', view:'players', outstanding:!registered},
    {title:'Troop power', value:power + ' / ' + rows.length + ' recorded', view:'players', optional:true, outstanding:power<rows.length},
    {title:'Teams', value:teamed + ' / ' + combatants.length + ' assigned', view:'teams', optional:true, outstanding:teamed<combatants.length},
    ...(event.kind === 'foundry' ? [{title:'Buildings', value:buildings + ' / ' + combatants.length + ' assigned', view:'buildings', optional:true, outstanding:buildings<combatants.length}] : []),
    ...(ended ? [{title:'Attendance', value:!opened ? 'Opens one hour after start' : completion === 100 ? 'Attendance complete' : metrics.pending ? metrics.pending + ' combatants pending' : 'Attendance unavailable',
      view:'attendance', outstanding:opened && metrics.pending > 0}] : []),
  ];
  return {scheduled, opened, ended, completion, tasks, needsAttention:tasks.some(task => task.outstanding && !task.optional)};
}

export function leadershipPower(event) {
  const sum = rows => {
    const known = rows.filter(row => row.power !== null);
    return {value: known.reduce((total, row) => total + row.power, 0), known: known.length, total: rows.length};
  };
  const combatants = event.rows.filter(row => row.record.role === 'join');
  const attended = combatants.filter(row => row.status === 'attended');
  const substitutes = event.rows.filter(row => substituteParticipated(row.record));
  const registered = sum(combatants);
  const available = sum([...attended, ...substitutes]);
  const complete = Boolean(event.plan) && event.metrics.pending === 0 && registered.total > 0 &&
    registered.known === registered.total && available.known === available.total;
  return {registered, attended:sum(attended), noShows:sum(combatants.filter(row => row.status === 'no-show')),
    excused:sum(combatants.filter(row => row.status === 'excused')), substitutes:sum(substitutes), available,
    net:complete ? available.value - registered.value : null,
    retained:complete ? attendancePercent(available.value, registered.value) : null};
}

export function leadershipTeams(event) {
  const teams = new Map();
  for (const row of event.rows) {
    if (!row.team || row.record.role !== 'join') continue;
    if (!teams.has(row.team)) teams.set(row.team, []);
    teams.get(row.team).push(row);
  }
  return [...teams].map(([name, rows]) => ({
    id:name, name: event.plan?.teamMeta?.[name]?.name || event.plan?.teamNames?.[name] || name,
    metrics: combatantAttendance(rows.map(row => row.record)),
    power: leadershipPower({...event, rows}).noShows,
    registered: leadershipPower({...event, rows}).registered,
    absent: rows.filter(row => row.status === 'no-show'),
    excused: rows.filter(row => row.status === 'excused'),
  })).sort((a, b) => b.metrics.noShows - a.metrics.noShows);
}

export function groupLeadershipEvents(events, groupBy) {
  const groups = new Map();
  for (const event of events) {
    const label = groupBy(event);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(event);
  }
  return [...groups].map(([label, records]) => {
    const allRows = records.flatMap(event => event.rows);
    return {label, records, metrics:combatantAttendance(allRows.map(row => row.record)),
      registeredSubstitutes:records.every(event => event.plan) ? allRows.filter(row => row.record.role === 'sub').length : null,
      completed:records.filter(event => event.plan && event.metrics.completion === 100).length};
  });
}

export function leadershipWatchlist(events, window, now) {
  const byPlayer = new Map();
  for (const event of events) {
    if (event.start > now || !Number.isFinite(event.start) || (window === '30' && event.start < now - 30 * 86400000)) continue;
    for (const row of event.rows) {
      if (!byPlayer.has(row.id)) byPlayer.set(row.id, []);
      byPlayer.get(row.id).push({...row, event});
    }
  }
  return [...byPlayer.values()].map(history => {
    history.sort((a, b) => b.event.start - a.event.start);
    const eligible = history.filter(row => row.record.role === 'join' && ['attended','no-show'].includes(row.status));
    const limit = ['4','8'].includes(window) ? Number(window) : Infinity;
    const cutoff = eligible[limit - 1]?.event.start ?? -Infinity;
    const scoped = history.filter(row => row.event.start >= cutoff);
    const excluded = new Set(eligible.slice(limit));
    const metrics = combatantAttendance(scoped.filter(row => !excluded.has(row)).map(row => row.record));
    const resolved = scoped.filter(row => row.record.role === 'join' && ['attended','no-show','excused'].includes(row.status));
    const noShow = resolved.find(row => row.status === 'no-show');
    const streak = resolved.findIndex(row => row.status !== 'no-show');
    return {id:history[0].id, player:history[0].player, history:scoped, metrics, latest:resolved[0],
      noShow, streak:streak < 0 ? resolved.length : streak};
  });
}

// The events a leader still has to act on: the current instance of each slot that is not empty.
export const activeLeadershipEvents = (events, now) => events.filter(event => event.current && isActiveLifecycle(eventLifecycle(event.plan, {now})));
