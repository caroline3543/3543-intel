import {attendanceOpen, eventStart, plannerKey, plannerSlot} from './eventPlanner.js';

export const attendanceEligible = row => row.role === 'join' || (row.role === 'sub' && row.calledUp === true);
export const attendanceStatus = row => attendanceEligible(row) ? row.result || '' : 'not-called';

export function attendanceRows(players, {kind, alliance, legion, occurrenceId}) {
  return players.flatMap(player => {
    const record = player.plannerAttendance?.[occurrenceId];
    return record?.kind === kind && record.alliance === alliance && record.legion === legion ? [{player, record}] : [];
  });
}

export function attendanceCounts(rows) {
  const counts = {attended: 0, 'no-show': 0, excused: 0, '': 0};
  for (const {record} of rows) if (attendanceEligible(record)) counts[Object.hasOwn(counts, record.result) ? record.result : '']++;
  return counts;
}

export function attendanceCompletion(players, context, plan, now) {
  const start = eventStart(plan.date, plan.time);
  if (!start || now < Date.parse(start)) return 'Upcoming event';
  if (!attendanceOpen(start, now)) return 'Attendance opens ' + new Date(Date.parse(start) + 3600000).toLocaleString();
  const counts = attendanceCounts(attendanceRows(players, {...context, occurrenceId: plan.occurrenceId}));
  const resolved = counts.attended + counts['no-show'] + counts.excused;
  if (!resolved) return 'Attendance required';
  return counts[''] ? 'Attendance in progress' : 'Attendance complete';
}

export function attendanceReliability(records, kind) {
  const rows = Object.values(records || {}).filter(row => (!kind || row.kind === kind) && attendanceEligible(row));
  const attended = rows.filter(row => row.result === 'attended').length;
  const noShows = rows.filter(row => row.result === 'no-show').length;
  const sample = attended + noShows;
  return {attended, noShows, sample, rate: sample ? Math.round(100 * attended / sample) : null};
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
  const at = new Date(now).toISOString();
  const updates = new Map();
  const add = (player, record, values) => updates.set(player.id, {
    ...record, ...values, markedAt: at, markedBy: actor, attendanceEdit: operationId
  });

  if (type === 'bulk') {
    const confirmed = new Set(action.playerIds);
    for (const {player, record} of rows) {
      if (!attendanceEligible(record) || record.result) continue;
      if (!confirmed.has(player.id)) throw Error('The pending roster changed. Review attendance and confirm again.');
      add(player, record, {result: 'attended'});
    }
  } else if (type === 'undo') {
    const bulk = operations[action.bulkId];
    if (bulk?.type !== 'bulk' || bulk.occurrenceId !== occurrenceId || bulk.actor !== actor) throw Error('This attendance confirmation cannot be undone from this session.');
    for (const {player, record} of rows) {
      if (record.attendanceEdit === action.bulkId && record.result === 'attended') add(player, record, {result: ''});
    }
  } else {
    const row = rows.find(({player}) => player.id === action.playerId);
    if (!row || (row.record.attendanceEdit || row.record.markedAt || '') !== action.expectedEdit) throw Error('This attendance record changed. Review the latest status and retry.');
    const {player, record} = row;
    const calledUp = action.calledUp ?? !!record.calledUp;
    if (action.calledUp !== undefined && record.role !== 'sub') throw Error('Only substitutes can be called up.');
    if (action.calledUp === false && record.result && record.result !== 'not-called' && !action.clearResult) throw Error('Confirm removal of the recorded attendance.');
    if (action.result !== undefined && !attendanceEligible({...record, calledUp})) throw Error('Call up the substitute before recording attendance.');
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
