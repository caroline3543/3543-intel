import {newPlayer} from '../../src/data/playerSchema.js';
import {TIER_OPTIONS} from '../../src/utils/constants.js';
import {WORKSPACE_ID, sameWorkspaceValue} from './workspace.js';
import {reviewManualSync, planApprovedManualSync} from './manualSyncReview.js';

const tiers = ['infantry', 'lancer', 'marksman'];
const powers = ['lastFoundryTroopPower', 'lastCanyonClashTroopPower'];
const fields = [...tiers, ...powers];
const valid = (field, value) => value === null || (tiers.includes(field)
  ? TIER_OPTIONS.includes(value) : Number.isSafeInteger(value) && value > 0);

function project(players) {
  return new Map(players.map(player => [String(player.id), Object.fromEntries(fields.map(field =>
    [field, (tiers.includes(field) ? player.troops?.[field] : player[field]) ?? null]))]));
}

export function createLeadershipBackup(players, alliance, id, exportedAt) {
  const selected = players.filter(player => !alliance || player.allianceTag === alliance);
  return {schema: 1, workspace: WORKSPACE_ID, id, exportedAt, players: [...project(selected)].map(([playerId, values]) =>
    ({playerId, fields: Object.fromEntries(Object.entries(values).filter(([field, value]) => valid(field, value)))}))};
}

export function readLeadershipBackup(text) {
  if (text.length > 2_000_000) throw Error('This player backup is too large.');
  const backup = JSON.parse(text);
  if (backup?.schema !== 1 || backup.workspace !== WORKSPACE_ID ||
      typeof backup.id !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(backup.id) ||
      typeof backup.exportedAt !== 'string' || !Number.isFinite(Date.parse(backup.exportedAt)) ||
      !Array.isArray(backup.players) || backup.players.length > 5500) throw Error('This is not a supported State 3573 player backup.');
  const ids = new Set();
  for (const row of backup.players) {
    if (typeof row?.playerId !== 'string' || (!row.playerId.length || row.playerId.length > 128 || /[\p{Cc}\p{Cf}]/u.test(row.playerId)) || ids.has(row.playerId) ||
        !row.fields || Array.isArray(row.fields) || typeof row.fields !== 'object' ||
        Object.entries(row.fields).some(([field, value]) => !fields.includes(field) || !valid(field, value))) {
      throw Error('This backup contains an invalid player ID or field.');
    }
    ids.add(row.playerId);
  }
  return backup;
}

export function reviewLeadershipBackup(players, backup) {
  const local = project(players);
  const incoming = new Map(backup.players.map(row => [row.playerId, row.fields]));
  return {entries: reviewManualSync(new Map(), local, incoming, fields),
    unknown: backup.players.filter(row => !local.has(row.playerId)).length};
}

export function applyLeadershipBackup(data, backup, approvals, at) {
  const review = reviewLeadershipBackup(data.players, backup);
  const plan = planApprovedManualSync(approvals, review.entries);
  if (plan.stale.length) throw Error('Player information changed. Open the backup again to review the latest values.');
  if (!plan.incoming.length) return data;
  const byPlayer = new Map();
  for (const change of plan.incoming) {
    const changes = byPlayer.get(change.recordId) ?? [];
    changes.push(change);
    byPlayer.set(change.recordId, changes);
  }
  return {...data, players: data.players.map(player => {
    const changes = byPlayer.get(String(player.id));
    if (!changes) return player;
    const next = {...player, profileLastUpdated: at};
    for (const {field, value} of changes) {
      if (tiers.includes(field)) {
        next.troops = {...next.troops, [field]: value};
        next.troopTiersChangedAt = next.tiersUpdatedAt = at;
      } else {
        next[field] = value;
        next[field + 'At'] = value === null ? null : at;
      }
    }
    return next;
  })};
}

export function directoryBackup(grids, id, exportedAt) {
  const rows = [];
  for (const grid of grids) {
    for (const row of grid) {
      if (row.every(value => value == null || value === '')) continue;
      const playerId = row[0];
      if (typeof playerId !== 'string' || !playerId || playerId.startsWith('=')) {
        throw Error('Check the player IDs in the spreadsheet.');
      }
      const values = Object.fromEntries(fields.map((field, index) => {
        const value = row[6 + index];
        return [field, value == null || value === '' ? null : value];
      }));
      rows.push({playerId, fields: values});
    }
  }
  return readLeadershipBackup(JSON.stringify({schema: 1, workspace: WORKSPACE_ID, id, exportedAt, players: rows}));
}

export const TRANSFER_LIMIT = 4_000_000;
export const playerCategories = {
  identity: {label: 'Names and alliance', fields: ['pastUsernames', 'username', 'alias', 'membership', 'power', 'furnaceLevel']},
  troops: {label: 'Troop tiers', fields: tiers},
  heroes: {label: 'Joiner heroes and languages', fields: ['joinerHeroes', 'languages', 'gameLanguage']},
  planning: {label: 'Event power and Labyrinth rank', fields: [...powers, 'lastTalTroopPower', 'labyrinth']},
  teamwork: {label: 'Player teamwork preferences', fields: ['priority', 'reliable', 'strategy', 'voice', 'punctual']},
};

const teamworkFields = playerCategories.teamwork.fields;
const playerFields = Object.values(playerCategories).flatMap(category => category.fields);
const idValid = value => typeof value === 'string' && value.length <= 128 && value.length > 0 &&
  !/[\p{Cc}\p{Cf}]/u.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
const textValue = (value, limit = 160) => typeof value === 'string' && value.length <= limit && !/\p{Cc}/u.test(value);
const dateValue = value => typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value));
const fidValid = value => typeof value === 'string' && /^[1-9]\d{3,14}$/.test(value);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const objectWith = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => keys.includes(key));
const textList = value => Array.isArray(value) && value.length <= 100 && value.every(item => textValue(item));
const membershipKeys = ['allianceTag', 'allianceRank', 'allianceName', 'membershipStatus',
  'lastKnownAlliance', 'transferDestinationState', 'transferDestinationAlliance', 'transferredOutAt'];

function validPlayerField(field, value) {
  if (tiers.includes(field) || powers.includes(field) || field === 'lastTalTroopPower') {
    return valid(field, value);
  }
  if (teamworkFields.includes(field)) return value === null || typeof value === 'boolean';
  switch (field) {
    case 'username': return textValue(value) && !!value.trim();
    case 'alias': return value === null || textValue(value);
    case 'pastUsernames':
    case 'languages': return value === null || textList(value);
    case 'gameLanguage': return value === null || textValue(value, 32);
    case 'furnaceLevel': return value === null || (integer(value) && value <= 100) || textValue(value, 32);
    case 'power': return value === null || integer(value);
    case 'membership':
      return objectWith(value, membershipKeys) && textValue(value.allianceTag, 32) &&
        (value.allianceRank == null || /^R[1-5]$/.test(value.allianceRank)) &&
        Object.entries(value).every(([key, item]) => item === null ||
          (key === 'transferredOutAt' ? dateValue(item) : textValue(item)));
    case 'joinerHeroes':
      return value === null || (Array.isArray(value) && value.length <= 100 && value.every(hero =>
        objectWith(hero, ['hero', 'skillLevel', 'stars', 'starLevel', 'verified', 'confirmed', 'updatedAt']) &&
        textValue(hero.hero, 64) && !!hero.hero && Object.entries(hero).every(([key, item]) => item === null ||
          (key === 'hero' || (key === 'updatedAt' ? dateValue(item) :
            ['verified', 'confirmed'].includes(key) ? typeof item === 'boolean' : integer(item) && item <= 5)))));
    case 'labyrinth':
      return value === null || (objectWith(value, ['rank', 'score', 'scoreLabel', 'retrievedAt', 'cachedAt']) &&
        integer(value.rank) && value.rank > 0 && dateValue(value.retrievedAt) &&
        (value.cachedAt == null || dateValue(value.cachedAt)) &&
        (value.score == null || integer(value.score)) && (value.scoreLabel == null || textValue(value.scoreLabel)));
    default: return false;
  }
}

function readPlayerField(player, field, data) {
  if (teamworkFields.includes(field)) {
    const row = data?.talTeamPreferences?.players?.[player.id];
    return row && Object.hasOwn(row, field) ? row[field] : undefined;
  }
  if (field === 'power') return player.power ?? player.cityPower ?? player.providerStats?.power ?? player.power;
  if (field === 'lastTalTroopPower') return player.lastTalTroopPower ?? player.lastTALTroopPower ?? player.lastTalTroopPower;
  if (tiers.includes(field)) return player.troops?.[field];
  if (field === 'membership') {
    if (!Object.hasOwn(player, 'allianceTag')) return;
    return Object.fromEntries(membershipKeys.filter(key => Object.hasOwn(player, key)).map(key => [key, player[key]]));
  }
  if (field === 'labyrinth') {
    const snapshot = player.providerRankings?.labyrinth;
    if (snapshot === null) return null;
    const ranking = snapshot?.rank != null ? snapshot : snapshot?.rows?.find(row => row.fid === String(player.fid));
    if (snapshot?.stateId !== '3573' || !ranking || !fidValid(String(player.fid))) return;
    return {rank: ranking.rank, score: ranking.score ?? null, scoreLabel: ranking.scoreLabel ?? null,
      retrievedAt: snapshot.retrievedAt, cachedAt: snapshot.cachedAt ?? null};
  }
  if (field === 'joinerHeroes' && Array.isArray(player.joinerHeroes)) {
    return player.joinerHeroes.map(item => Object.fromEntries(
      ['hero', 'skillLevel', 'stars', 'starLevel', 'verified', 'confirmed', 'updatedAt']
        .filter(key => item && Object.hasOwn(item, key)).map(key => [key, item[key]])));
  }
  return Object.hasOwn(player, field) ? player[field] : undefined;
}

const blank = value => value == null || value === '' || (Array.isArray(value) && !value.length);
function projectPortable(player, fields, data) {
  return Object.fromEntries(fields.flatMap(field => {
    const value = readPlayerField(player, field, data);
    return validPlayerField(field, value) ? [[field, value]] : [];
  }));
}

export function createPortableBackup(data, {alliance, categories, id, exportedAt, base, revision}) {
  const selected = categories.flatMap(category => playerCategories[category].fields);
  const previous = revision > 0 ? new Map((base?.players || []).map(player => [player.id, player])) : new Map();
  const players = data.players.filter(player => idValid(player.id) && (!alliance || player.allianceTag === alliance)).map(player => {
    // Include identity for new records when selected. Otherwise the file can update existing IDs only.
    const fields = projectPortable(player, selected, data);
    const baseline = previous.get(player.id);
    const prior = baseline ? projectPortable(baseline, Object.keys(fields), base) : {};
    for (const [field, value] of Object.entries(fields)) {
      if (blank(value) && !Object.hasOwn(prior, field)) delete fields[field];
      if (!Object.hasOwn(fields, field)) delete prior[field];
    }
    return {playerId: player.id, ...(fidValid(String(player.fid)) ? {fid: String(player.fid)} : {}),
      fields, ...(Object.keys(prior).length ? {previous: prior} : {})};
  }).filter(row => Object.keys(row.fields).length);
  return {schema: 2, workspace: WORKSPACE_ID, id, exportedAt, categories,
    ...(previous.size ? {revision} : {}), players};
}

export function readPortableBackup(text) {
  if (new TextEncoder().encode(text).length > TRANSFER_LIMIT) throw Error('This leadership file is too large.');
  const backup = JSON.parse(text);
  if (backup?.schema === 1) return readLeadershipBackup(text);
  if (!objectWith(backup, ['schema', 'workspace', 'id', 'exportedAt', 'categories', 'revision', 'players']) ||
      backup.schema !== 2 || backup.workspace !== WORKSPACE_ID ||
      typeof backup.id !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(backup.id) ||
      !dateValue(backup.exportedAt) || !Array.isArray(backup.categories) ||
      !backup.categories.length || backup.categories.length > Object.keys(playerCategories).length ||
      new Set(backup.categories).size !== backup.categories.length ||
      !backup.categories.every(category => typeof category === 'string' && Object.hasOwn(playerCategories, category)) ||
      (Object.hasOwn(backup, 'revision') && (!integer(backup.revision) || backup.revision < 1)) ||
      !Array.isArray(backup.players) || backup.players.length > 5000) throw Error('Choose a supported State 3573 leadership file.');
  const allowed = backup.categories.flatMap(category => playerCategories[category].fields);
  const ids = new Set(), fids = new Set();
  for (const row of backup.players) {
    if (!objectWith(row, ['playerId', 'fid', 'fields', 'previous']) || !idValid(row.playerId) ||
        ids.has(row.playerId) || (Object.hasOwn(row, 'fid') && (!fidValid(row.fid) || fids.has(row.fid))) ||
        !objectWith(row.fields, allowed) || !Object.keys(row.fields).length ||
        Object.entries(row.fields).some(([field, value]) => !validPlayerField(field, value)) ||
        (Object.hasOwn(row, 'previous') && (!backup.revision || !objectWith(row.previous, Object.keys(row.fields)) ||
          Object.entries(row.previous).some(([field, value]) => !validPlayerField(field, value))))) {
      throw Error('This file contains an invalid or duplicate player ID or field.');
    }
    ids.add(row.playerId);
    if (row.fid) fids.add(row.fid);
  }
  return backup;
}

export function reviewPortableBackup(data, backup, base, revision) {
  if (backup.schema === 1) return reviewLeadershipBackup(data.players, backup);
  const localById = new Map(data.players.map(player => [player.id, player]));
  const localByFid = new Map(data.players.filter(player => player.fid).map(player => [String(player.fid), player]));
  const baseById = new Map((base?.players || []).map(player => [player.id, player]));
  const entries = [], resolved = new Set();
  let unknown = 0;
  for (const row of backup.players) {
    const byId = localById.get(row.playerId);
    const byFid = localByFid.get(row.fid);
    if ((byId && byFid && byId !== byFid) || (byId?.fid && row.fid && String(byId.fid) !== row.fid)) {
      throw Error('A player ID and game ID point to different profiles. Check the file before importing.');
    }
    const player = byId || byFid;
    const recordId = player?.id ?? row.playerId;
    if (resolved.has(recordId)) throw Error('The file matches the same local player more than once.');
    resolved.add(recordId);
    if (!player) {
      if (row.fields.username) entries.push({recordId, field: 'newPlayer', kind: 'incoming',
        local: undefined, shared: row, baseKnown: false});
      else unknown++;
      continue;
    }
    const localFields = projectPortable(player, Object.keys(row.fields), data);
    const trusted = baseById.get(recordId);
    const localBase = trusted ? projectPortable(trusted, Object.keys(row.fields), base) : {};
    const previous = {};
    for (const [field, shared] of Object.entries(row.fields)) {
      if (!Object.hasOwn(localFields, field)) localFields[field] = undefined;
      if (revision > 0 && backup.revision === revision && Object.hasOwn(row.previous ?? {}, field) &&
          sameWorkspaceValue(row.previous[field], localBase[field])) previous[field] = localBase[field];
      else if (blank(localFields[field]) && !blank(shared)) previous[field] = localFields[field];
    }
    entries.push(...reviewManualSync(new Map([[recordId, previous]]), new Map([[recordId, localFields]]),
      new Map([[recordId, row.fields]]), playerFields).filter(entry => entry.kind !== 'outgoing'));
  }
  return {entries, unknown};
}

function applyPlayerField(player, field, value, at) {
  if (tiers.includes(field)) {
    player.troops = {...player.troops, [field]: value};
    player.troopTiersChangedAt = player.tiersUpdatedAt = at;
  } else if (field === 'membership') {
    const from = player.allianceTag || '';
    if (from !== value.allianceTag) {
      player.allianceHistory = [...(player.allianceHistory || []), {from, to: value.allianceTag, at, source: 'portable-transfer'}];
      player.allianceRank = null;
      player.allianceName = '';
    }
    Object.assign(player, value);
    player.manualMembershipAt = at;
  } else if (field === 'labyrinth') {
    player.providerRankings = {...player.providerRankings, labyrinth: value === null ? null : {
      stateId: '3573', board: 'labyrinth', retrievedAt: value.retrievedAt, cachedAt: value.cachedAt,
      rank: value.rank, score: value.score, scoreLabel: value.scoreLabel,
    }};
  } else {
    if (field === 'username' && player.username && player.username !== value) {
      player.pastUsernames = [...new Set([...(player.pastUsernames || []), player.username])];
    }
    if (field === 'lastTalTroopPower' && value === null) {
      delete player.lastTALTroopPower;
      delete player.lastTALTroopPowerAt;
    }
    if (field === 'power' && value === null) {
      delete player.cityPower;
      if (player.providerStats) {
        player.providerStats = {...player.providerStats};
        delete player.providerStats.power;
      }
    }
    player[field] = ['pastUsernames', 'languages', 'joinerHeroes'].includes(field) ? (value ?? []) : value;
    if (field === 'furnaceLevel') player.tiersUpdatedAt = at;
    if ([...powers, 'lastTalTroopPower'].includes(field)) player[field + 'At'] = value === null ? null : at;
  }
}

export function applyPortableBackup(data, backup, approvals, at, base, revision) {
  if (backup.schema === 1) return applyLeadershipBackup(data, backup, approvals, at);
  const review = reviewPortableBackup(data, backup, base, revision);
  const plan = planApprovedManualSync(approvals, review.entries);
  if (plan.stale.length) throw Error('Player information changed. Open the file again to review current values.');
  if (!plan.incoming.length) return data;
  const players = new Map(data.players.map(player => [player.id, player]));
  let preferences = data.talTeamPreferences;
  function applyField(player, field, value) {
    if (!teamworkFields.includes(field)) return applyPlayerField(player, field, value, at);
    const row = {...preferences?.players?.[player.id]};
    if (value === null) delete row[field];
    else row[field] = value;
    preferences = {...preferences, players: {...preferences?.players, [player.id]: row}};
  }
  for (const {recordId, field, value} of plan.incoming) {
    if (field === 'newPlayer') {
      const player = newPlayer({id: recordId, fid: value.fid ?? '', profileLastUpdated: at});
      for (const key of playerFields) if (Object.hasOwn(value.fields, key)) applyField(player, key, value.fields[key]);
      players.set(recordId, player);
    } else {
      const player = {...players.get(recordId), profileLastUpdated: at};
      applyField(player, field, value);
      players.set(recordId, player);
    }
  }
  return {...data, players: [...players.values()], ...(preferences !== data.talTeamPreferences && {talTeamPreferences: preferences})};
}
