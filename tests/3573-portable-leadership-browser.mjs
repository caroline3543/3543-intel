import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {accessContext, sessionToken} from '../roster-site/server/access.js';

const origin = process.env.PORTABLE_PREVIEW_URL || 'http://127.0.0.1:4197';
const server = process.env.PORTABLE_PREVIEW_URL ? null : spawn('./node_modules/.bin/vite',
  ['preview', 'roster-site', '--host', '127.0.0.1', '--port', '4197', '--strictPort'], {stdio: 'ignore'});
const at = new Date().toISOString();
const session = {SESSION_SECRET: 'isolated-portable-browser-test-secret', ACCESS_PASSWORD_HASH: 'fixture:hash'};
const first = {id: 'fixture-1', fid: '35730001', username: 'Existing Player', allianceTag: 'HOT',
  troops: {infantry: 'FC5', lancer: 'FC5'}, membershipLastSuccessfulAt: at};
const base = {players: [first], settings: {stateId: '3573'}, events: [{id: 'historical-fixture', name: 'Past battle'}], customRoles: []};

async function device(page, edits) {
  return page.evaluate(edits => new Promise((resolve, reject) => {
    const request = indexedDB.open('caroline-shared-workspace', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('workspace', edits ? 'readwrite' : 'readonly');
      const table = tx.objectStore('workspace');
      const read = table.get('3573-leaders');
      read.onsuccess = () => {
        const value = read.result;
        if (edits) {
          value.local.players[0] = {...value.local.players[0], ...edits.player};
          if (edits.newPlayer) value.local.players.push(edits.newPlayer);
          table.put(value, '3573-leaders');
        }
        tx.oncomplete = () => {db.close(); resolve(value);};
      };
      tx.onerror = () => reject(tx.error);
    };
  }), edits);
}

const actors = new Set(), pageErrors = [];
let browser;
try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(origin)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined});
  async function leader(name, edits, viewport) {
    const context = await browser.newContext({viewport, isMobile: true, hasTouch: true, acceptDownloads: true});
    const token = sessionToken(session, Date.now(), false, name);
    const page = await context.newPage();
    let outage = false, refreshes = 0, requests = 0;
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('caroline3573_preferences_v1', JSON.stringify({tutorialSeen: true}));
      sessionStorage.setItem('3573:profile-skipped', '1');
    });
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const user = accessContext({headers: {cookie: '__Host-caroline_access=' + token}}, session);
      if (!user) return route.fulfill({status: 401, json: {authenticated: false}});
      if (path === '/api/session') {
        actors.add(user.actor);
        return route.fulfill({json: {authenticated: true, role: user.role, organiser: user.organiser, playerId: first.id, draftScope: {workspace: user.workspaceId, principal: user.actor}}});
      }
      if (path === '/api/transfers') return route.fulfill({json: {events: []}});
      if (path === '/api/membership-refresh') return route.fulfill({json: {refresh: null}});
      if (path === '/api/workspace' && !outage) return route.fulfill({json: {data: base, revision: 10, updatedAt: at}});
      if (path === '/api/workspace' && outage) requests++;
      if (path === '/api/priority-roster-refresh') {
        refreshes++;
        return route.fulfill({json: {persistence: 'pending', unavailable: [], snapshots: {HOT: {data: {ok: true, fresh: true,
          kid: 3573, tag: 'HOT', cached_at: at, alliance: {kid: 3573, abbr: 'HOT', count: 1},
          members: [{chief_id: first.fid, kid: 3573, nick_name: 'Fresh provider name', power: 9000000}]}}}}});
      }
      return route.fulfill({status: 503, json: {error: 'Fixture unavailable', code: 'storage_restricted'}});
    });
    await page.goto(origin);
    await page.getByText('1 active players', {exact: true}).waitFor();
    await device(page, edits);
    outage = true;
    await page.reload();
    async function open() {
      await page.getByRole('button', {name: 'More workspace actions'}).click();
      const panel = page.getByRole('dialog', {name: 'Workspace'});
      await panel.locator('summary').filter({hasText:'Player spreadsheet'}).getByText('Unavailable', {exact: true}).waitFor();
      return panel;
    }
    return {page, open, hasOutage: () => requests > 0, refreshes: () => refreshes};
  }

  const sender = await leader('Sender', {player: {alias: 'Sender nickname', troops: {infantry: 'FC8', lancer: 'FC5'}, notes: 'Private fixture note'},
    newPlayer: {id: 'fixture-2', fid: '35730002', username: 'New Transfer Player', allianceTag: 'HOT', troops: {marksman: 'Helios FC8'}}},
  {width: 820, height: 1180});
  const receiver = await leader('Receiver', {player: {troops: {infantry: 'FC7', lancer: 'FC8'}, notes: 'Unpublished receiver note'}},
    {width: 390, height: 844});
  assert.equal(actors.size, 2);
  const outbound = await sender.open();
  await outbound.getByRole('button', {name: 'Export data', exact: true}).click();
  await outbound.getByLabel('Alliance', {exact: true}).selectOption('HOT');
  await outbound.getByRole('button', {name: 'Prepare file'}).click();
  const downloaded = sender.page.waitForEvent('download');
  await outbound.getByRole('button', {name: 'Save file', exact: true}).click();
  const file = await downloaded;
  assert.match(file.suggestedFilename(), /^3573-leadership-\d{4}-\d{2}-\d{2}\.json$/);
  const content = await readFile(await file.path());
  assert.doesNotMatch(content.toString(), /Private fixture note|Unpublished receiver note/);

  const panel = await receiver.open();
  async function select(bytes, name = file.suggestedFilename()) {
    const chooser = receiver.page.waitForEvent('filechooser');
    await panel.getByRole('button', {name: 'Import data', exact: true}).click();
    await (await chooser).setFiles({name, mimeType: 'application/json', buffer: bytes});
  }
  await select(content);
  await panel.getByText('1 new players · 1 conflicts · 3 changes', {exact: true}).waitFor();
  await panel.getByRole('button', {name: 'Apply 2 approved changes', exact: true}).click();
  await panel.getByText('2 player records updated on this device.', {exact: true}).waitFor();
  await select(content);
  await panel.getByText('0 new players · 1 conflicts · 1 changes', {exact: true}).waitFor();
  await panel.getByText('Existing Player · Infantry tier', {exact: true}).locator('..').getByRole('combobox').selectOption('shared');
  await panel.getByRole('button', {name: 'Apply 1 approved changes', exact: true}).click();
  await panel.getByText('1 player records updated on this device.', {exact: true}).waitFor();
  await select(content);
  await panel.getByText('This file has already been reviewed.', {exact: true}).waitFor();
  await select(Buffer.from('{garbage'), 'malformed.json');
  await panel.getByText('Choose a valid leadership JSON file.', {exact: true}).waitFor();
  await panel.getByText('Transfer history', {exact: true}).click();
  await panel.getByText('File rejected', {exact: true}).waitFor();
  const recovered = receiver.page.waitForEvent('download');
  await panel.getByRole('button', {name: 'Download pre-import recovery snapshot'}).click();
  const recovery = JSON.parse(await readFile(await (await recovered).path(), 'utf8'));
  assert.deepEqual(recovery.players[0].troops, {infantry: 'FC7', lancer: 'FC8'});

  await receiver.page.reload();
  await receiver.page.getByText('2 active players', {exact: true}).waitFor();
  await receiver.page.getByText('New Transfer Player', {exact: true}).first().waitFor();
  const cached = await device(receiver.page);
  assert.equal(cached.local.players.length, 2);
  assert.equal(cached.local.players[0].alias, 'Sender nickname');
  assert.deepEqual(cached.local.players[0].troops, {infantry: 'FC8', lancer: 'FC8'});
  assert.equal(cached.local.players[0].notes, 'Unpublished receiver note');
  assert.deepEqual(cached.local.events, base.events);
  assert.deepEqual(cached.base, base);
  assert.equal(cached.revision, 10);
  assert.ok(sender.hasOutage() && receiver.hasOutage());
  const navigation = receiver.page.getByRole('navigation', {name: 'Main navigation'});
  await navigation.getByRole('button', {name: 'Events', exact: true}).click();
  await receiver.page.getByRole('button', {name: /^Castle Battle/}).click();
  const castle = receiver.page.getByRole('region', {name: 'Castle Battle Joiner Finder'});
  await castle.getByText('New Transfer Player', {exact: true}).waitFor();
  await navigation.getByRole('button', {name: 'Members', exact: true}).click();
  const again = await receiver.open();
  await again.getByRole('button', {name: 'Refresh player data', exact: true}).click();
  // Retrieval is independent of shared storage: with the database and spreadsheet
  // down the fresh data is merged into this device's own workspace, not parked in
  // a temporary read-only view.
  await again.getByRole('status').filter({hasText:/Player information saved locally\. Cross-device sync is unavailable\./}).waitFor();
  await again.getByRole('button', {name: 'Close Workspace'}).click();
  assert.equal(await receiver.page.getByRole('region', {name: 'Temporary game data'}).count(), 0);
  await receiver.page.getByText('Fresh provider name', {exact: true}).first().waitFor();
  assert.equal(receiver.refreshes(), 1);
  assert.deepEqual(pageErrors, []);
  console.log('Portable player sharing passed across two independent leader browser contexts under database and spreadsheet outages.');
} finally {
  await browser?.close();
  server?.kill();
}
