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
export const nextCastleStatus = status => CASTLE_STATUSES[(CASTLE_STATUSES.indexOf(status) + 1) % CASTLE_STATUSES.length];
const emptyRecords = Object.freeze({});
const emptyBoard = Object.freeze({active:'initial', battles:emptyRecords});
export const castleBoard = workspace => workspace?.settings?.castleAvailability ?? emptyBoard;
export const castleRecords = board => board.battles[board.active]?.records ?? emptyRecords;
export const castleMark = (records,id) => Object.hasOwn(records,id) ? records[id] : null;

export function castlePool(players, alliance) {
  const counts = [0,0,0];
  const entries = [];
  for (const player of players) {
    if (!castleMember(player) || (Array.isArray(alliance) ? !alliance.includes(player.allianceTag) : alliance && player.allianceTag !== alliance)) continue;
    const troops = castleTroops(player);
    if (!troops.some(Boolean)) continue;
    troops.forEach((yes,index) => {if (yes) counts[index]++;});
    entries.push({player,troops,norah:castleNorah(player)});
  }
  return {counts,entries};
}

export function castleMatches(entries, required, norahOnly, filter, records, optimistic, order, filters = {}) {
  return entries.filter(({player,troops,norah}) =>
    (!norahOnly || norah) && troops.every((has,index) => !required.includes(CASTLE_TROOPS[index][0]) || has) &&
    matchesReadiness(player, optimistic[player.id] ?? castleMark(records,player.id), filter, filters))
    .sort((a,b) => {
      const rank = ({player}) => priority[order[player.id] ?? castleMark(records,player.id)?.status ?? 'unknown'];
      return rank(a)-rank(b) || Number(b.norah)-Number(a.norah) ||
        castleName(a.player).localeCompare(castleName(b.player)) || a.player.id.localeCompare(b.player.id);
    });
}

export const castleName = player => player.username || player.alias || player.id;
export const castleCopy = (matches,alliance) => matches.map(({player}) =>
  castleName(player)+(alliance ? '' : ' ['+player.allianceTag+']')).join('\n');

export const CASTLE_VOICE = ['unknown', 'confirmed', 'declined'];
export const EMPTY_READINESS = Object.freeze({status:'unknown', fullBattle:false, voice:'unknown', window:null});
export const castleReadiness = record => record ? {
  status:record.status, fullBattle:record.fullBattle === true, voice:record.voice ?? 'unknown', window:record.window ?? null,
} : EMPTY_READINESS;

export function validCastleWindow(window) {
  return window && ['start','end'].every(key => typeof window[key] === 'string' &&
    /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(window[key])) && window.start !== window.end &&
    Object.keys(window).length === 2;
}

export function changeCastleReadiness(record, change) {
  const next = {...castleReadiness(record), ...change};
  if (change.window) {
    next.status = 'available';
    next.fullBattle = false;
  } else if (change.fullBattle) {
    next.status = 'available';
    next.window = null;
  } else if (next.status !== 'available') {
    next.fullBattle = false;
    next.window = null;
  }
  return next;
}

function matchesReadiness(player, record, filter, filters) {
  const readiness = castleReadiness(record);
  return (filter === 'all' || readiness.status === filter) &&
    (!filters.fullBattle || readiness.fullBattle) &&
    (!filters.partial || readiness.window !== null) &&
    (!filters.unknown || readiness.status === 'unknown') &&
    (!filters.voice || (filters.voice === 'unconfirmed' ? readiness.voice !== 'confirmed' : readiness.voice === 'confirmed')) &&
    (!filters.language || player.languages?.includes(filters.language)) &&
    (!filters.search || [castleName(player), player.id].some(value =>
      String(value).toLowerCase().includes(filters.search.trim().toLowerCase())));
}
