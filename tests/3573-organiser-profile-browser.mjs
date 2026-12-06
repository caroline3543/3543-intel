import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';

const axePath = process.env.PROFILE_AXE ? createRequire(import.meta.url).resolve('axe-core/axe.min.js') : null;
const origin = 'http://127.0.0.1:4218';
const captures = process.env.PROFILE_CAPTURES || '/tmp/3573-profile-captures';
await mkdir(captures, {recursive: true});
const processServer = spawn('./node_modules/.bin/vite', ['preview', 'roster-site', '--port', '4218', '--host', '127.0.0.1', '--strictPort'], {stdio: 'ignore'});
const fixture = [
  {id: 'first', fid: '35730001', username: 'Northvale', allianceTag: 'HOT', allianceRank: 'R5', troops: {marksman: 'Helios FC8'}},
  {id: 'second', fid: '35730002', username: '황금빛 달빛 · Golden Moon', allianceTag: 'ARC', troops: {}},
];
const widths = [[375,812], [390,844], [430,932], [768,1024], [1024,768], [1440,900]];
let browser;
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await fetch(origin).then(r => r.ok).catch(() => false)) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await (process.argv.includes('--webkit') ? webkit : chromium).launch({
    executablePath: process.argv.includes('--webkit') ? undefined : process.env.CHROMIUM_EXECUTABLE_PATH,
  });
  async function setup(width, height, empty = false) {
    const context = await browser.newContext({viewport: {width, height}, hasTouch: width < 1100, isMobile: width < 600, reducedMotion: 'reduce'});
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const session = {organiser: 'Caroline', playerId: null};
    const mode = {outage: empty, statusUnknown: false, patchCount: 0, data: structuredClone(fixture), empty};
    let reads = 0;
    await page.addInitScript(() => localStorage.setItem('caroline3573_preferences_v1', JSON.stringify({tutorialSeen: true})));
    await page.route('**/api/**', async route => {
      const {pathname} = new URL(route.request().url());
      if (pathname === '/api/session') {
        if (route.request().method() === 'PATCH') {
          mode.patchCount++;
          const {name, playerId, expected} = route.request().postDataJSON();
          if (expected.name !== session.organiser || expected.playerId !== session.playerId || expected.principal !== 'profilefixture') return route.fulfill({status: 409, json: {}});
          if (mode.outage && playerId && playerId !== session.playerId) return route.fulfill({status: 503, json: {error: 'raw database error 42P01'}});
          session.organiser = name;
          session.playerId = playerId;
        } else if (mode.statusUnknown && ++reads > 1) {
          return route.fulfill({status: 503, json: {error: 'raw session failure'}});
        }
        return route.fulfill({json: {authenticated: true, role: 'leader', ...session,
          draftScope: {workspace: '3573-leaders', principal: 'profilefixture'}}});
      }
      if (pathname === '/api/workspace' && !mode.outage) return route.fulfill({json: {revision: mode.revision || 1,
        data: {players: mode.data, events: [], customRoles: [], settings: {stateId: '3573'}}}});
      if (pathname === '/api/transfers') return route.fulfill({json: {events: []}});
      if (pathname === '/api/membership-refresh') return route.fulfill({json: {refresh: null}});
      return route.fulfill({status: 503, json: {code: 'storage_restricted'}});
    });
    return {context, page, errors, session, mode};
  }

  const settings = page => page.getByRole('button', {name: /^Profile settings,/});
  const dialog = page => page.getByRole('dialog', {name: 'Your player profile'});
  const card = page => page.getByRole('region', {name: 'Player profile not linked'});
  const search = sheet => sheet.getByRole('searchbox', {name: 'Search username or player ID'});
  async function focusCheck(page) {
    await page.keyboard.press('Tab');
    assert.equal(await dialog(page).evaluate(node => node.contains(document.activeElement)), true);
  }
  async function checkGeometry(page, width) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const button = await settings(page).boundingBox();
    assert.ok(button.width >= 44 && button.height >= 44);
    if (await dialog(page).isVisible()) {
      const box = await dialog(page).boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width);
    }
  }
  for (const [width, height] of widths) {
    const {context, page, errors} = await setup(width, height);
    await page.goto(origin);
    await card(page).waitFor();
    assert.equal(await dialog(page).count(), 0);
    await checkGeometry(page, width);
    assert.equal(await card(page).evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(43, 32, 43)');
    const hide = page.getByRole('button', {name: 'Hide', exact: true});
    if (await hide.isVisible()) await hide.click();
    await page.screenshot({path: captures + '/unlinked-' + width + '.png'});
    await card(page).getByRole('button', {name: 'Link my profile'}).click();
    const sheet = dialog(page);
    await focusCheck(page);
    await search(sheet).fill('not a player');
    await sheet.getByText('No matching players found. Try another username or player ID.').waitFor();
    const scrollBeforeClose = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('Escape');
    await sheet.waitFor({state: 'detached'});
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Link my profile');
    assert.equal(await page.evaluate(() => window.scrollY), scrollBeforeClose);
    await card(page).getByRole('button', {name: 'Link my profile'}).click();
    await search(sheet).fill('35730002');
    await sheet.getByRole('button', {name: /Golden Moon/}).click();
    assert.equal(await sheet.getByRole('button', {name: /Golden Moon/}).getAttribute('aria-pressed'), 'true');
    await sheet.getByText('Selected profile', {exact: true}).waitFor();
    await checkGeometry(page, width);
    await page.screenshot({path: captures + '/selected-' + width + '.png'});
    if (axePath && width === 390) {
      await page.addScriptTag({path: axePath});
      const violations = await page.evaluate(async () => (await window.axe.run('.organiser-profile-dialog',
        {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa']}})).violations.map(item => item.id));
      assert.deepEqual(violations, []);
    }
    await page.keyboard.press('Escape');
    await sheet.waitFor({state: 'detached'});
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Link my profile');
    await settings(page).click();
    await sheet.getByRole('button', {name: 'Set up later'}).click();
    assert.deepEqual(errors, []);
    await context.close();
  }

  const {context, page, errors, session, mode} = await setup(390,844);
  await page.goto(origin);
  await card(page).waitFor();
  await page.getByText('2 active players', {exact: true}).waitFor();
  await settings(page).click();
  const sheet = dialog(page);
  await sheet.getByRole('textbox', {name: 'Display name'}).fill('Commander');
  await sheet.getByRole('button', {name: 'Save name only'}).click();
  await sheet.waitFor({state: 'detached'});
  assert.equal(session.organiser, 'Commander');
  await card(page).waitFor();
  mode.outage = true;
  await page.reload();
  await card(page).waitFor();
  await settings(page).click();
  await sheet.getByText('Showing previously retrieved players.').waitFor();
  await search(sheet).fill('Northvale');
  await sheet.getByRole('button', {name: /Northvale/}).click();
  await page.evaluate(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('3573:organiser-profile:')) throw DOMException('Fixture quota failure');
      return save.call(this, key, value);
    };
  });
  await sheet.getByRole('button', {name: 'Confirm profile link'}).click();
  await sheet.getByText('We couldn’t save your profile selection on this device. Please try again.').waitFor();
  await page.reload();
  await settings(page).click();
  await search(sheet).fill('Northvale');
  await sheet.getByRole('button', {name: /Northvale/}).click();
  const writes = mode.patchCount;
  await sheet.getByRole('button', {name: 'Confirm profile link'}).evaluate(button => {button.click(); button.click();});
  await sheet.getByText('Your profile selection is saved on this device and is waiting to sync.').waitFor();
  assert.equal(mode.patchCount, writes + 1);
  await page.screenshot({path: captures + '/pending-390.png'});
  await page.reload();
  await page.getByRole('button', {name: 'Profile settings, Profile link waiting to sync'}).waitFor();
  await settings(page).click();
  await sheet.getByText('Your profile selection is saved on this device and is waiting to sync.').waitFor();
  session.organiser = 'Other tab';
  mode.outage = false;
  await sheet.getByRole('button', {name: 'Retry sync'}).click();
  await sheet.getByText(/Your profile changed in another tab/).waitFor();
  assert.equal(session.playerId, null);
  await sheet.getByRole('button', {name: 'Discard saved selection'}).click();
  await search(sheet).fill('35730001');
  await sheet.getByRole('button', {name: /Northvale/}).click();
  await sheet.getByRole('button', {name: 'Confirm profile link'}).click();
  await sheet.waitFor({state: 'detached'});
  assert.equal(session.playerId, 'first');
  await page.getByRole('button', {name: 'Profile settings, Player profile linked'}).waitFor();
  assert.equal(await card(page).count(), 0);
  await page.getByText('Your player profile is linked.', {exact: true}).waitFor({state: 'detached'});
  const hide = page.getByRole('button', {name: 'Hide', exact: true});
  if (await hide.isVisible()) await hide.click();
  await page.screenshot({path: captures + '/linked-390.png'});
  mode.data[0].username = 'Southvale';
  mode.data[0].allianceTag = 'WAR';
  mode.revision = 2;
  await page.reload();
  await settings(page).click();
  await sheet.getByText('Southvale', {exact: true}).waitFor();
  await sheet.getByText(/WAR · 35730001/).waitFor();
  await search(sheet).fill('35730002');
  await sheet.getByRole('button', {name: /Golden Moon/}).click();
  await sheet.getByText('Proposed replacement', {exact: true}).waitFor();
  await sheet.getByRole('button', {name: 'Confirm profile link'}).click();
  await sheet.waitFor({state: 'detached'});
  assert.equal(session.playerId, 'second');
  await settings(page).click();
  await sheet.getByRole('button', {name: 'Unlink profile'}).click();
  await sheet.waitFor({state: 'detached'});
  assert.equal(session.playerId, null);
  await card(page).waitFor();
  assert.deepEqual(errors, []);
  await context.close();

  const restored = await setup(430,932);
  await restored.page.goto(origin);
  await restored.page.getByText('2 active players', {exact: true}).waitFor();
  restored.mode.outage = true;
  await settings(restored.page).click();
  await search(dialog(restored.page)).fill('Northvale');
  await dialog(restored.page).getByRole('button', {name: /Northvale/}).click();
  await dialog(restored.page).getByRole('button', {name: 'Confirm profile link'}).click();
  await dialog(restored.page).getByText(/saved on this device and is waiting to sync/).waitFor();
  restored.mode.outage = false;
  await dialog(restored.page).getByRole('button', {name: 'Retry sync'}).click();
  await restored.page.getByRole('button', {name: 'Profile settings, Player profile linked'}).waitFor({state: 'attached'});
  assert.equal(restored.session.playerId, 'first');
  await restored.context.close();

  const empty = await setup(390,844, true);
  empty.mode.statusUnknown = true;
  await empty.page.goto(origin);
  await empty.page.getByRole('button', {name: 'Profile settings, Profile status unknown'}).click();
  await dialog(empty.page).getByText('We couldn’t check your profile status right now.').waitFor();
  await dialog(empty.page).getByText('Player search is temporarily unavailable. You can try again later.').waitFor();
  assert.doesNotMatch(await dialog(empty.page).innerText(), /raw session failure|42P01/);
  console.log('Profile browser acceptance passed at six viewport sizes, including secure confirmation, pending reload, conflict, recovery, and unlink.');
} finally {
  await browser?.close();
  processServer.kill();
}
