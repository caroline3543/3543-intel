import assert from 'node:assert/strict';
import test from 'node:test';
import {applyLeadershipBackup, createLeadershipBackup, readLeadershipBackup, reviewLeadershipBackup} from '../roster-site/shared/leadershipBackup.js';
import {leadershipWorkbookRequests, migrateLeadershipDirectories} from '../roster-site/shared/leadershipWorkbook.js';

const at = '2026-12-05T06:00:00.000Z';
const player = {id: '100', username: 'Player', allianceTag: 'HOT', troops: {infantry: 'FC5', lancer: 'FC6'}, notes: 'restricted'};

test('portable player backups preserve unrelated local fields and exclude private notes', () => {
  const receiving = {...player, nameAliases: ['Previous name'], lastFoundryTroopPower: 12000};
  const sending = {...player, troops: {...player.troops, infantry: 'Helios FC8'}};
  const exported = createLeadershipBackup([sending], 'HOT', 'export-100', at);
  assert.ok(!JSON.stringify(exported).includes('restricted'));
  const backup = readLeadershipBackup(JSON.stringify(exported));
  const data = {players: [receiving]};
  const {entries} = reviewLeadershipBackup(data.players, backup);
  const approvals = [{entry: entries.find(change => change.field === 'infantry'), choice: 'shared'}];
  const applied = applyLeadershipBackup(data, backup, approvals, at);
  assert.deepEqual(applied.players[0].troops, {infantry: 'Helios FC8', lancer: 'FC6'},
    'only the approved infantry value should change');
});

test('backup approvals are stale after another edit and duplicate IDs are invalid', () => {
  const exported = createLeadershipBackup([{...player, troops: {infantry: 'FC8'}}], '', 'export-100', at);
  const {entries} = reviewLeadershipBackup([player], exported);
  const selected = {entry: entries.find(row => row.field === 'infantry'), choice: 'shared'};
  assert.throws(() => applyLeadershipBackup({players: [{...player, troops: {infantry: 'FC7'}}]}, exported, [selected], at), /changed/);
  assert.throws(() => readLeadershipBackup(JSON.stringify({...exported, players: [...exported.players, ...exported.players]})), /invalid/);
});

test('migration groups by permanent identity, keeps removed records and omits restricted notes', () => {
  const grids = {
    Players: [[], ['100', '=literal', 'HOT'], ['101', 'Moved', 'ARC', null, null, null, null, null, null, null, 'transferred_out']],
    'Troop tiers': [['ID'], ['100', '', '', 'Helios FC8']],
    'Joiner heroes': [['ID'], ['100', '', '', 'Norah:5']],
    Teamwork: [['ID'], ['100', '', '', '', '', '', '101']],
    'Event power': [['ID'], ['100', '', '', 123456789]],
    'Officer notes': [['ID'], ['100', '', '', 'restricted']],
  };
  const migration = migrateLeadershipDirectories(grids);
  assert.equal(migration.registry.length, 2);
  assert.equal(migration.directories.ARC.length, 0);
  assert.equal(migration.directories.HOT[0][9], 123456789);
  assert.equal(migration.directories.HOT[0][13], 5);
  assert.equal(migration.directories.HOT[0][14], '101');
  const requests = leadershipWorkbookRequests(migration, [[]]);
  assert.ok(!JSON.stringify(requests).includes('restricted'));
  assert.ok(JSON.stringify(requests).includes('"stringValue":"=literal"'));
  grids['Troop tiers'][0][3] = 'New Infantry';
  assert.throws(() => migrateLeadershipDirectories(grids), /draft/);
});
