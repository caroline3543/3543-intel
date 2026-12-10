import {attendanceOpen, eventStart, plannerKey, plannerSlot} from './eventPlanner.js';

import {attendanceEligible, attendancePending, attendanceStatus, attendanceHistory, attendanceSummary, combatantAttendance} from './attendanceHistory.js';
export {attendancePending, attendanceStatus};
export const pendingCombatant = attendancePending;
export const canUndoBulkAttendance = (record, bulkId) =>
  record.role === 'join' && record.attendanceEdit === bulkId && record.result === 'attended';

export function attendanceRows(players, {kind, alliance, legion, occurrenceId}) {
  return players.flatMap(player => {
    const record = player.plannerAttendance?.[occurrenceId];
    return record?.kind === kind && record.alliance === alliance && record.legion === legion ? [{player, record}] : [];
  });
}

export function attendanceCounts(rows) {
  const counts = {attended: 0, 'no-show': 0, excused: 0, '': 0};
  for (const {record} of rows) {
    const status=attendanceStatus(record);
    if (Object.hasOwn(counts, status)) counts[status]++;
  }
  return counts;
}

export function attendanceProgress(rows) {
  const {resolved, registered: total, rate, attended, noShows, excused, pending, participated} =
    combatantAttendance(rows.map(({record}) => record));
  const counts = {attended, 'no-show':noShows, excused, '':pending};
  const label = counts['']
    ? (resolved ? 'Attendance in progress' : 'Attendance required')
    : (total ? 'Attendance complete' : 'No eligible players');
  return {counts, resolved, total, label, rate, participated};
}

export function attendanceCompletion(players, context, plan, now) {
  const start = eventStart(plan.date, plan.time);
  if (!start || now < Date.parse(start)) return 'Upcoming event';
  if (!attendanceOpen(start, now)) return 'Attendance opens ' + new Date(Date.parse(start) + 3600000).toLocaleString();
  return attendanceProgress(attendanceRows(players, {...context, occurrenceId: plan.occurrenceId})).label;
}

export function attendanceReliability(records, kind) {
  const {excused, participated, ...stats} = attendanceSummary(attendanceHistory(records))[kind || 'overall'];
  return stats;
}

export const CORRECTION_REASON_MIN = 8;
export function applyAttendanceOperation(workspace, action, actor, now = Date.now(), identity = null) {
  const {kind, alliance, legion, occurrenceId, operationId, type} = action;
  const key = plannerKey(kind, alliance, legion);
  if (occurrenceId !== key && !occurrenceId.startsWith(key + ':')) throw Error('Invalid attendance occurrence.');
  const slot = plannerSlot(workspace.foundry, kind, alliance, legion);
  const rows = attendanceRows(workspace.players, action);
  const start = slot.occurrenceId === occurrenceId ? eventStart(slot.date, slot.time) : rows[0]?.record.startAt;
  if (!attendanceOpen(start, now)) throw Error('Attendance is still locked or this event is unavailable.');
  const operations = workspace.foundry?.attendanceOperations || {};
  const previous = operations[operationId];
  if (previous) {
    if (previous.occurrenceId !== occurrenceId || previous.type !== type || previous.actor !== actor) throw Error('Attendance request ID already used.');
    return {workspace, changed: previous.changed};
  }
  if (type === 'bulk' && slot.occurrenceId !== occurrenceId) throw Error('Bulk confirmation is only available for the current event.');
  const at = new Date(now).toISOString();
  const updates = new Map();
  const add = (player, record, values) => updates.set(player.id, {
    ...record, ...values, markedAt: at, markedBy: actor, attendanceEdit: operationId
  });

  if (type === 'bulk') {
    const confirmed = new Set(action.playerIds);
    for (const {player, record} of rows) {
      if (!pendingCombatant(record)) continue;
      if (!confirmed.has(player.id)) throw Error('The pending roster changed. Review attendance and confirm again.');
      add(player, record, {result: 'attended'});
    }
  } else if (type === 'undo') {
    const bulk = operations[action.bulkId];
    if (bulk?.type !== 'bulk' || bulk.occurrenceId !== occurrenceId || bulk.actor !== actor) throw Error('This attendance confirmation cannot be undone from this session.');
    for (const {player, record} of rows) {
      if (canUndoBulkAttendance(record, action.bulkId)) add(player, record, {result: ''});
    }
  } else if (type === 'correct') {
    // A correction of a PREVIOUS event: it names the player and event, needs a reason, keeps the original
    // value and appends to an audit trail on the record. Reliability is derived from the records, so every
    // statistic that reads this player and event recalculates.
    if (slot.occurrenceId === occurrenceId) throw Error('Use the attendance controls for the current event.');
    const reason = typeof action.reason === 'string' ? action.reason.trim() : '';
    if (reason.length < CORRECTION_REASON_MIN || reason.length > 500) throw Error('A correction needs a reason.');
    if (!actor) throw Error('A correction needs an authorised organiser.');
    const row = rows.find(({player}) => player.id === action.playerId);
    if (!row || (row.record.attendanceEdit || row.record.markedAt || '') !== action.expectedEdit) throw Error('This attendance record changed. Review the latest status and retry.');
    const {player, record} = row;
    const to = action.result;
    const valid = record.role === 'join' ? ['attended', 'no-show', 'excused'].includes(to) : ['attended', 'no-show', 'excused', ''].includes(to);
    if (!valid) throw Error('That correction is not available for this player.');
    const next = {calledUp: record.role === 'sub' ? (to === '' ? false : true) : record.calledUp, result: to};
    const before = {result: record.result || '', ...(record.role === 'sub' ? {calledUp: record.calledUp === true} : {})};
    if (before.result === next.result && (record.role !== 'sub' || before.calledUp === next.calledUp)) throw Error('That is already the recorded value.');
    const entry = {operationId, at, by: actor, ...(identity?.name ? {byName: String(identity.name).slice(0, 60)} : {}), from: before,
      to: {result: next.result, ...(record.role === 'sub' ? {calledUp: next.calledUp} : {})}, reason};
    add(player, record, {calledUp: next.calledUp, result: next.result,
      original: record.original || before, corrections: [...(record.corrections || []), entry].slice(-50)});
  } else {
    const row = rows.find(({player}) => player.id === action.playerId);
    if (!row || (row.record.attendanceEdit || row.record.markedAt || '') !== action.expectedEdit) throw Error('This attendance record changed. Review the latest status and retry.');
    // A previous event is read-only once something has been recorded: only an audited correction can change
    // it. Recording attendance that was never entered is finishing the event, not correcting it.
    if (slot.occurrenceId !== occurrenceId && row.record.result) throw Error('A recorded result on a previous event is read-only. Record a correction with a reason instead.');
    const {player, record} = row;
    const calledUp = action.calledUp ?? (record.calledUp === true && record.result !== 'not-called');
    if (action.calledUp !== undefined && record.role !== 'sub') throw Error('Only substitutes can be called up.');
    if (action.calledUp === false && record.result && record.result !== 'not-called' && !action.clearResult) throw Error('Confirm removal of the recorded attendance.');
    if (action.result !== undefined && !attendanceEligible({...record, calledUp, result: action.result})) throw Error('Call up the substitute before recording attendance.');
    const result = action.result ?? (action.calledUp === false || record.result === 'not-called' ? '' : record.result || '');
    add(player, record, {calledUp, result});
  }

  return {
    changed: updates.size,
    workspace: {
      ...workspace,
      players: workspace.players.map(player => updates.has(player.id)
        ? {...player, plannerAttendance: {...player.plannerAttendance, [occurrenceId]: updates.get(player.id)}} : player),
      foundry: {...workspace.foundry, attendanceOperations: {
        ...operations, [operationId]: {occurrenceId, type, actor, at, changed: updates.size,
          ...(type === 'correct' ? {playerId: action.playerId, reason: action.reason.trim()} : {})}
      }}
    }
  };
}
