// RKG was renamed BAD in December 2026. Players still tagged RKG are re-tagged
// BAD by the first successful BAD roster refresh (matched by player id); a
// player missing from that roster is queued for individual verification, never
// marked transferred.
export const PRIORITY_ALLIANCES = Object.freeze(['ARC', 'HOT', 'BAD', 'WAR', 'LUN']);
// Alliances shown as quick-filter chips on the roster page. Display only: MBT is
// not a priority-refresh alliance, so it is not added to PRIORITY_ALLIANCES.
export const ROSTER_DISPLAY_ALLIANCES = Object.freeze([...PRIORITY_ALLIANCES, 'MBT']);
export const FORMER_ALLIANCE_NAMES = Object.freeze({RKG: 'BAD'});

export function state3573AllianceTags(players = []) {
  const tags = new Set(players
    .filter(player => player.membershipStatus !== 'transferred_out')
    .map(player => player.allianceTag).filter(Boolean));
  for (const tag of PRIORITY_ALLIANCES) tags.delete(tag);
  return [...PRIORITY_ALLIANCES, ...[...tags].sort((a, b) => a.localeCompare(b))];
}
