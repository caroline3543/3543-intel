import { useMemo } from 'react';
import { indexLeadershipEvents } from '../../../src/services/eventLeadership.js';
import { saved, plannerHistory, scopeOf, rosterIndex } from './history.js';
import { ReliabilityList } from './PastAttendance.jsx';
export function PastProfile({ workspace, id }) {
  const index = useMemo(() => rosterIndex(workspace.players), [workspace]);
  const all = useMemo(
    () =>
      [
        ...saved(workspace),
        ...plannerHistory(indexLeadershipEvents(workspace), scopeOf(workspace), Date.now()),
      ].sort((a, b) => b.date.localeCompare(a.date)),
    [workspace],
  );
  return <ReliabilityList {...{ all, index, playerId: id }} />;
}
