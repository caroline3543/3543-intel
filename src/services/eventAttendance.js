import {attendanceOpen, eventStart, plannerKey, plannerSlot} from './eventPlanner.js';

import {attendanceEligible, attendancePending, attendanceStatus, attendanceHistory, attendanceSummary} from './attendanceHistory.js';
export {attendancePending, attendanceStatus};
export const pendingCombatant = record => record.role === 'join' && attendancePending(record);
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
    if (attendancePending(record)) counts['']++;
    else if (attendanceEligible(record) && Object.hasOwn(counts, record.result)) counts[record.result]++;
  }
  return counts;
}

export function attendanceProgress(rows) {
  const counts = attendanceCounts(rows);
  const resolved = counts.attended + counts['no-show'] + counts.excused;
  const total = resolved + counts[''];
  const rateSample = counts.attended + counts['no-show'];
  const label = counts['']
    ? (resolved ? 'Attendance in progress' : 'Attendance required')
    : (total ? 'Attendance complete' : 'No eligible players');
  return {counts, resolved, total, label, rate: rateSample ? Math.round(counts.attended * 100 / rateSample) : null};
}

export function attendanceCompletion(players, context, plan, now) {
  const start = eventStart(plan.date, plan.time);
  if (!start || now < Date.parse(start)) return 'Upcoming event';
  if (!attendanceOpen(start, now)) return 'Attendance opens ' + new Date(Date.parse(start) + 3600000).toLocaleString();
  return attendanceProgress(attendanceRows(players, {...context, occurrenceId: plan.occurrenceId})).label;
}

export function attendanceReliability(records, kind) {
  const {excused, ...stats} = attendanceSummary(attendanceHistory(records))[kind || 'overall'];
  return stats;
}

export function applyAttendanceOperation(workspace, action, actor, now = Date.now()) {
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
  } else {
    const row = rows.find(({player}) => player.id === action.playerId);
    if (!row || (row.record.attendanceEdit || row.record.markedAt || '') !== action.expectedEdit) throw Error('This attendance record changed. Review the latest status and retry.');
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
        ...operations, [operationId]: {occurrenceId, type, actor, at, changed: updates.size}
      }}
    }
  };
}
