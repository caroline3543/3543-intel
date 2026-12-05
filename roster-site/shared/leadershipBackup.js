import {TIER_OPTIONS} from '../../src/utils/constants.js';
import {WORKSPACE_ID} from './workspace.js';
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
