export const CASTLE_TROOPS = [
  ['infantry','Infantry'], ['lancer','Lancers'], ['marksman','Marksmen'],
];
export const CASTLE_STATUSES = ['unknown','available','unavailable'];
export const CASTLE_STATUS_LABELS = {unknown:'Unknown', available:'Available', unavailable:'Unavailable'};
const priority = {available:0, unknown:1, unavailable:2};

export const castleMember = player => Boolean(player?.id && player.allianceTag && player.allianceTag !== 'Unassigned' &&
  !['transferred_out','unverified','not_in_roster','transfer_review','no_alliance'].includes(player.membershipStatus));
const isHelios = value => /^(?:helios(?: fc[5-8])?|t11\s*\/\s*helios)$/i.test(String(value || '').trim());
export const castleTroops = player => CASTLE_TROOPS.map(([key]) => isHelios(player.troops?.[key]));
export const castleNorah = player => (player.joinerHeroes || []).some(record =>
  typeof record?.hero === 'string' && record.hero.trim().toLowerCase() === 'norah' && Number(record.skillLevel) >= 5);
export const nextCastleStatus = status => status === 'available' ? 'unavailable' : 'available';
export const castleBoard = workspace => workspace?.settings?.castleAvailability ?? {active:'initial', battles:{}};
export const castleRecords = board => board.battles[board.active]?.records ?? {};
export const castleMark = (records,id) => Object.hasOwn(records,id) ? records[id] : null;

export function castlePool(players, alliance) {
  const counts = [0,0,0];
  const entries = [];
  for (const player of players) {
    if (!castleMember(player) || (alliance && player.allianceTag !== alliance)) continue;
    const troops = castleTroops(player);
    if (!troops.some(Boolean)) continue;
    troops.forEach((yes,index) => {if (yes) counts[index]++;});
    entries.push({player,troops,norah:castleNorah(player)});
  }
  return {counts,entries};
}

export function castleMatches(entries, required, norahOnly, filter, records, optimistic, order) {
  return entries.filter(({player,troops,norah}) =>
    (!norahOnly || norah) && troops.every((has,index) => !required.includes(CASTLE_TROOPS[index][0]) || has) &&
    (filter === 'all' || (optimistic[player.id]?.status ?? castleMark(records,player.id)?.status ?? 'unknown') === filter))
    .sort((a,b) => {
      const rank = ({player}) => priority[order[player.id] ?? castleMark(records,player.id)?.status ?? 'unknown'];
      return rank(a)-rank(b) || Number(b.norah)-Number(a.norah) ||
        castleName(a.player).localeCompare(castleName(b.player)) || a.player.id.localeCompare(b.player.id);
    });
}

export const castleName = player => player.username || player.alias || player.id;
export const castleCopy = (matches,alliance) => matches.map(({player}) =>
  castleName(player)+(alliance ? '' : ' ['+player.allianceTag+']')).join('\n');
