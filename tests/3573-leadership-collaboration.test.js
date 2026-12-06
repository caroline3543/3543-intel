import assert from 'node:assert/strict';
import test from 'node:test';
import {createSharedWorkspace} from "../roster-site/src/sharedWorkspace.js";
import {applyLeadershipBackup, createLeadershipBackup, readLeadershipBackup, reviewLeadershipBackup, createPortableBackup, readPortableBackup, reviewPortableBackup, applyPortableBackup} from '../roster-site/shared/leadershipBackup.js';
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

test('portable profile transfer uses a verified common revision and preserves offline edits', () => {
  const base = {players: [{...player, power: 123456789012345, alias: 'Old nickname'}]};
  const sending = {players: [{...base.players[0], alias: '', troops: {...player.troops, infantry: 'FC8'}}]};
  const receiving = {players: [{...base.players[0], troops: {...player.troops, lancer: 'FC8'}, notes: 'My offline notes'}],
    events: [{id: 'past-castle'}]};
  const backup = readPortableBackup(JSON.stringify(createPortableBackup(sending, {
    alliance: 'HOT', categories: ['identity', 'troops'], id: 'revision-14', exportedAt: at, base, revision: 14,
  })));
  assert.equal(backup.players[0].fields.power, 123456789012345);
  assert.equal(backup.players[0].fields.alias, '');
  assert.ok(!Object.hasOwn(backup.players[0].fields, 'marksman'));
  const {entries} = reviewPortableBackup(receiving, backup, base, 14);
  assert.deepEqual(entries.map(entry => [entry.field, entry.kind]), [['alias', 'incoming'], ['infantry', 'incoming']]);
  const merged = applyPortableBackup(receiving, backup, entries.map(entry => ({entry, choice: 'shared'})), at, base, 14);
  assert.equal(merged.players[0].alias, '');
  assert.deepEqual(merged.players[0].troops, {infantry: 'FC8', lancer: 'FC8'});
  assert.equal(merged.players[0].notes, 'My offline notes');
  assert.equal(merged.events, receiving.events);
  assert.equal(reviewPortableBackup(receiving, backup, base, 15).entries.find(entry => entry.field === 'alias').kind, 'conflict');
});

test('new profiles, existing FID mappings, and private or malformed file fields are handled safely', () => {
  const source = {players: [
    {...player, fid: '35730001', joinerHeroes: [{hero: 'Norah', stars: 5, skillLevel: 5, note: 'private'}]},
    {id: 'new-id', fid: '35730002', username: 'New!', allianceTag: 'HOT', lastTalTroopPower: 1234567},
  ], talTeamPreferences: {players: {'new-id': {priority: true}}}};
  const backup = readPortableBackup(JSON.stringify(createPortableBackup(source, {
    categories: ['identity', 'heroes', 'planning', 'teamwork'], id: 'new-players', exportedAt: at,
  })));
  assert.doesNotMatch(JSON.stringify(backup), /restricted|private/);
  const receiving = {players: [{id: 'older-id', fid: '35730001', username: player.username, allianceTag: 'HOT'}]};
  const {entries} = reviewPortableBackup(receiving, backup);
  const merged = applyPortableBackup(receiving, backup, entries.filter(entry => entry.kind === 'incoming')
    .map(entry => ({entry, choice: 'shared'})), at);
  assert.deepEqual(merged.players.map(row => row.id), ['older-id', 'new-id']);
  assert.equal(merged.players[0].joinerHeroes[0].stars, 5);
  assert.equal(merged.players[1].lastTalTroopPower, 1234567);
  assert.equal(merged.talTeamPreferences.players['new-id'].priority, true);
  assert.throws(() => reviewPortableBackup({players: [{id: '100', fid: '35730009'}]}, backup), /different profiles/);
  assert.throws(() => readPortableBackup(JSON.stringify({...backup, workspace: 'other'})), /State 3573/);
  const invalid = structuredClone(backup);
  invalid.players[0].fields.notes = 'restricted';
  assert.throws(() => readPortableBackup(JSON.stringify(invalid)), /invalid/);
  assert.throws(() => readPortableBackup(JSON.stringify(backup).replace('"fields":{', '"fields":{"__proto__":{},')), /invalid/);
});

test('an interrupted device write leaves the live workspace and transfer receipts untouched', async () => {
  const original = {players: [player], events: [], customRoles: [], settings: {stateId: '3573'}};
  let saved;
  let fail = false;
  const client = createSharedWorkspace({initial: original,
    cache: {read: async () => saved, write: async value => {if (fail) throw Error('Interrupted'); saved = structuredClone(value);}},
    request: async () => ({data: null, revision: 0}),
  });
  await client.initialize();
  fail = true;
  const prepare = state => ({data: {...state.local, players: [{...player, alias: 'Imported alias'}]},
    receipt: {id: 'id', at, kind: 'imported', imported: {digest: 'test', handled: ['alias']}}});
  await assert.rejects(client.saveTransfer(prepare), error=>{
    assert.match(error.message,/could not be saved on this device/);
    assert.doesNotMatch(error.message,/Interrupted/);
    assert.equal(error.cause.message,'Interrupted');
    return true;
  });
  assert.deepEqual(client.getState().local, original);
  assert.equal(client.getState().transfers, undefined);
  fail = false;
  await client.saveTransfer(prepare);
  assert.equal(saved.local.players[0].alias, 'Imported alias');
  assert.equal(saved.transfers.applied.id.digest, 'test');
  assert.deepEqual(saved.transfers.recovery.data, original);
  assert.equal(saved.base, null);
  client.dispose();
});
