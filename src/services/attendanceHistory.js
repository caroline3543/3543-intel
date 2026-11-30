export const attendanceEligible = row => row.role === 'join' || (row.role === 'sub' && row.calledUp === true && row.result !== 'not-called');

export function attendanceStatus(row) {
  if (!attendanceEligible(row)) return 'not-called';
  if (['attended', 'no-show', 'excused'].includes(row.result)) return row.result;
  return row.role === 'join' ? '' : 'not-called';
}

export const attendancePending = row => attendanceStatus(row) === '';

const historyPriority = row => {
  const status=attendanceStatus(row);
  return status==='not-called'?1:status?2:0;
};

// Legacy imports may carry the same occurrence under two keys.
export function attendanceHistory(records) {
  const occurrences = new Map();
  for (const [id, row] of Object.entries(records || {})) {
    if (!row || !['foundry', 'canyon'].includes(row.kind) || !['join', 'sub'].includes(row.role)) continue;
    const start = Date.parse(row.startAt);
    if (!Number.isFinite(start)) continue;
    const key = JSON.stringify([row.kind, row.alliance, row.legion, start]);
    const previous = occurrences.get(key);
    const edited = Date.parse(row.markedAt) || 0;
    if (previous && (edited < previous.edited ||
      (edited === previous.edited && historyPriority(row)<=historyPriority(previous.record)))) continue;
    occurrences.set(key, {id, record: row, start, edited});
  }
  return [...occurrences.values()].sort((a, b) => a.start - b.start || a.edited - b.edited);
}

export const attendancePercent = (numerator, denominator) =>
  denominator ? Math.round(100 * numerator / denominator) : null;

export const substituteParticipated = row => row.role === 'sub' && attendanceStatus(row) === 'attended';

export function combatantAttendance(records) {
  const counts = {attended: 0, noShows: 0, excused: 0, pending: 0, participated: 0};
  const fields = {attended: 'attended', 'no-show': 'noShows', excused: 'excused', '': 'pending'};
  for (const record of records) {
    if (record.role === 'join') counts[fields[attendanceStatus(record)]]++;
    if (substituteParticipated(record)) counts.participated++;
  }
  const sample = counts.attended + counts.noShows;
  const resolved = sample + counts.excused;
  const registered = resolved + counts.pending;
  return {...counts, sample, resolved, registered, rate: attendancePercent(counts.attended, sample),
    completion: attendancePercent(resolved, registered)};
}

export function attendanceSummary(history) {
  const records = history.map(({record}) => record);
  const count = rows => {
    const {attended,noShows,excused,participated,sample,rate} = combatantAttendance(rows);
    return {attended,noShows,excused,participated,sample,rate};
  };
  return {overall: count(records), foundry: count(records.filter(row => row.kind === 'foundry')),
    canyon: count(records.filter(row => row.kind === 'canyon'))};
}
