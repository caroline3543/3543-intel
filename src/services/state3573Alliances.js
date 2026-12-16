// MBT was renamed FTW in December 2026 and joined the priority list; players
// still tagged MBT are re-tagged FTW the same way.
// RKG was renamed BAD in December 2026. Players still tagged RKG are re-tagged
// BAD by the first successful BAD roster refresh (matched by player id); a
// player missing from that roster is queued for individual verification, never
// marked transferred.
export const PRIORITY_ALLIANCES = Object.freeze(['ARC', 'HOT', 'BAD', 'WAR', 'LUN', 'FTW']);
export const FORMER_ALLIANCE_NAMES = Object.freeze({RKG: 'BAD', MBT: 'FTW'});

export function state3573AllianceTags(players = []) {
  const tags = new Set(players
    .filter(player => player.membershipStatus !== 'transferred_out')
    .map(player => player.allianceTag).filter(Boolean));
  for (const tag of PRIORITY_ALLIANCES) tags.delete(tag);
  return [...PRIORITY_ALLIANCES, ...[...tags].sort((a, b) => a.localeCompare(b))];
}
