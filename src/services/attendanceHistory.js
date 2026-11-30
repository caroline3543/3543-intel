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

export function attendanceSummary(history) {
  const totals = () => ({attended: 0, noShows: 0, excused: 0, sample: 0, rate: null});
  const summary = {overall: totals(), foundry: totals(), canyon: totals()};
  const fields = {attended: 'attended', 'no-show': 'noShows', excused: 'excused'};
  for (const {record} of history) {
    const field = fields[attendanceStatus(record)];
    if (!field) continue;
    summary.overall[field]++;
    summary[record.kind][field]++;
  }
  for (const total of Object.values(summary)) {
    total.sample = total.attended + total.noShows;
    if (total.sample) total.rate = Math.round(100 * total.attended / total.sample);
  }
  return summary;
}
