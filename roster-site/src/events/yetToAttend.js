// Members of the alliances in view who have not attended any recorded event. Pure: no React, no storage.
// Only recorded results count: a registration still waiting for attendance is not treated as a miss.
export function yetToAttend(players, watchlist, alliances) {
  const scope = new Set(alliances);
  const byId = new Map(watchlist.map((row) => [String(row.id), row]));
  const out = [];
  for (const player of players) {
    if (!player || !scope.has(player.allianceTag)) continue;
    const row = byId.get(String(player.id));
    const m = row?.metrics || {};
    if ((m.attended || 0) + (m.participated || 0) > 0) continue;
    if (row && !m.noShows) continue; // registered, but nothing resolved yet: not evidence of absence
    out.push({id: String(player.id), player, missed: m.noShows || 0,
      detail: row ? 'Missed ' + m.noShows + (m.noShows === 1 ? ' event' : ' events') + ' · none attended' : 'Not registered for any event'});
  }
  const name = (r) => r.player.username || '';
  return out.sort((a, b) => b.missed - a.missed || name(a).localeCompare(name(b)));
}
