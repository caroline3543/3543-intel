// Browser acceptance for the screenshot-list importer (Prepare, Match, Review).
//
// Run:  cd roster-site && BUILD_PROFILE_FIXTURE=1 ../node_modules/.bin/vite build && cd ..
//       node tests/3573-import-reliability-browser.mjs
// It serves roster-site/dist with `vite preview` and drives event-preview.html, the real planner
// with a sandboxed, session-scoped save path. Nothing here touches a shared workspace.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');

const port = process.env.IMPORT_PREVIEW_PORT || '4189';
const origin = process.env.IMPORT_PREVIEW_ORIGIN || `http://127.0.0.1:${port}`;
const server = process.env.IMPORT_PREVIEW_ORIGIN ? null
  : spawn('./node_modules/.bin/vite', ['preview', 'roster-site', '--host', '127.0.0.1', '--port', port, '--strictPort'], {stdio: 'ignore'});
const output = process.env.IMPORT_CAPTURE_DIR ?? join(tmpdir(), 'import-captures');
const header = 'Username\tTroop power\tLegion\tRegistration';
const phone = {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true};
const small = {viewport: {width: 320, height: 568}, deviceScaleFactor: 2, isMobile: true, hasTouch: true};
const desktop = {viewport: {width: 1280, height: 800}, deviceScaleFactor: 1};
let browser;
const results = [];

async function session(profile, {init} = {}) {
  const context = await browser.newContext({...profile, permissions: ['clipboard-read', 'clipboard-write']});
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => message.type() === 'error' && problems.push(message.text()));
  return {context, page, problems};
}

async function openImporter(page, kind = 'Foundry') {
  await page.goto(origin + '/event-preview.html');
  await page.getByRole('navigation', {name: 'Choose event planner'}).getByRole('button', {name: kind, exact: true}).click();
  await page.getByRole('button', {name: 'Import players', exact: true}).click();
  await page.getByRole('button', {name: 'Import registration list'}).click();
  const dialog = page.getByRole('dialog', {name: 'Import players'});
  await dialog.getByRole('textbox', {name: /Paste your player list/}).waitFor();
  return dialog;
}

// A genuine clipboard paste into the empty list box, as on a phone.
async function paste(page, dialog, text) {
  await page.evaluate(value => navigator.clipboard.writeText(value), text);
  await dialog.getByRole('textbox', {name: /Paste (your player list|troop power)/}).focus();
  await page.keyboard.press('Control+V');
  await dialog.getByText('Player list received').waitFor();
}

async function assertFits(page, dialog, label) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ': page overflows horizontally');
  const content = dialog.locator('.stage9-import-content');
  assert.ok(await content.evaluate(el => el.scrollWidth <= el.clientWidth + 1), label + ': importer overflows horizontally');
  const small = [];
  for (const control of await dialog.locator('button:visible, a:visible, select:visible, input:not([type=checkbox]):visible').all()) {
    const box = await control.boundingBox();
    if (box && box.height < 43.5) small.push((await control.innerText().catch(() => '')) || (await control.getAttribute('aria-label')) || 'control');
  }
  assert.deepEqual(small, [], label + ': touch targets under 44px');
}

// Reads the importer's local draft (IndexedDB), so tests wait for a write instead of guessing at timing.
const draftHas = (page, test) => page.waitForFunction(async source => {
  const db = await new Promise((resolve, reject) => { const open = indexedDB.open('3573-screenshot-import', 1); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
  const value = await new Promise(resolve => { const request = db.transaction('sessions').objectStore('sessions').get('foundry:ARC'); request.onsuccess = () => resolve(request.result); });
  db.close();
  return Boolean(value) && new Function('draft', 'return ' + source)(value);
}, test, {timeout: 8000});

const stat = (dialog, label) => dialog.locator('.ri-stat', {hasText: label});
const statValue = async (dialog, label) => Number((await stat(dialog, label).locator('strong').innerText()).replace(/,/g, ''));

function bigList() {
  const rows = [header];
  for (let i = 1; i <= 30; i++) rows.push(`Combatant ${i}\t${1000 + i}\t1\tCombatant`);
  for (let i = 1; i <= 9; i++) rows.push(`Sub ${i}\t${500 + i}\t1\tSubstitute`);
  rows.push('Cute Nacho\t\t1\t', 'Cute Nacho\t4483\t1\tUnassigned');
  return rows.join('\n');
}

async function scenario(name, fn) {
  if (process.env.IMPORT_ONLY && !name.includes(process.env.IMPORT_ONLY)) return;
  const started = performance.now();
  try { await fn(); results.push([name, 'pass', Math.round(performance.now() - started)]); console.log('ok   ' + name); }
  catch (error) { results.push([name, 'FAIL', error.message]); console.log('FAIL ' + name + '\n     ' + error.message.split('\n')[0]); process.exitCode = 1; if (process.env.IMPORT_DEBUG) console.log(error.stack); }
}

try {
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(origin + '/event-preview.html')).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  await mkdir(output, {recursive: true});
  browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE});

  for (const [label, profile] of [['phone', phone], ['small-phone', small], ['desktop', desktop]]) {
    await scenario(`Cute Nacho: partial + complete entry, ${label}`, async () => {
      const {page, problems} = await session(profile);
      const dialog = await openImporter(page);
      await paste(page, dialog, bigList());
      // A real paste collapses the raw editor to the summary.
      assert.equal(await dialog.getByRole('textbox', {name: /Paste your player list/}).count(), 0);
      await dialog.getByRole('button', {name: 'Edit list'}).waitFor();
      assert.equal(await statValue(dialog, 'Combatants'), 30);
      assert.equal(await statValue(dialog, 'Substitutes'), 9);
      assert.equal(await statValue(dialog, 'Needs review'), 1);
      // Only relevant categories are shown.
      for (const absent of ['Unassigned', 'Other legion', 'Exact duplicates removed', 'Troop power missing']) assert.equal(await stat(dialog, absent).count(), 0, absent);
      const card = dialog.getByRole('article', {name: /Possible duplicate/});
      await card.getByText('Cute Nacho appears twice. One entry is incomplete.').waitFor();
      assert.match(await card.innerText(), /Recommended entry\s+Cute Nacho\s+4,483 troop power\s+Unassigned/);
      for (const action of ['Keep complete entry', 'Edit entries', 'Keep separate']) await card.getByRole('button', {name: action}).waitFor();
      const body = await dialog.innerText();
      assert.doesNotMatch(body, /Line \d+:|structured unread-name/);
      await dialog.getByRole('button', {name: 'Continue to player matching'}).waitFor();
      await dialog.getByText('Your roster won’t change until you confirm the import.').waitFor();
      await assertFits(page, dialog, label);
      await page.screenshot({path: `${output}/${label}-prepare.png`, animations: 'disabled'});
      assert.deepEqual(problems, []);
    });
  }

  await scenario('Edit list reopens the raw list with empty fields and trailing tabs intact', async () => {
    const {page} = await session(phone);
    const dialog = await openImporter(page);
    await paste(page, dialog, bigList());
    await dialog.getByRole('button', {name: 'Edit list'}).click();
    const value = await dialog.getByRole('textbox', {name: /Paste your player list/}).inputValue();
    assert.ok(value.includes('Cute Nacho\t\t1\t\nCute Nacho\t4483\t1\tUnassigned'));
    await dialog.getByRole('button', {name: 'Done editing'}).click();
    assert.equal(await dialog.getByRole('textbox', {name: /Paste your player list/}).count(), 0);
  });

  await scenario('typing keeps the editor open; only a paste collapses it', async () => {
    const {page} = await session(phone);
    const dialog = await openImporter(page);
    const box = dialog.getByRole('textbox', {name: /Paste your player list/});
    await box.pressSequentially('Alpha\t100\t1\tCombatant');
    assert.equal(await box.count(), 1);
    await dialog.getByText('1 player recognised').waitFor();
  });

  await scenario('Paste from clipboard button (mobile) reads the list', async () => {
    const {page} = await session(phone);
    const dialog = await openImporter(page);
    await page.evaluate(value => navigator.clipboard.writeText(value), bigList());
    await dialog.getByRole('button', {name: 'Paste from clipboard'}).click();
    await dialog.getByText('Player list received').waitFor();
    assert.equal(await statValue(dialog, 'Combatants'), 30);
  });

  await scenario('Keep complete entry resolves the duplicate and the draft survives a reload', async () => {
    const {page} = await session(phone);
    let dialog = await openImporter(page);
    await paste(page, dialog, bigList());
    await dialog.getByRole('button', {name: 'Keep complete entry'}).click();
    assert.equal(await stat(dialog, 'Needs review').count(), 0);
    await dialog.getByText('1 resolved').waitFor();
    await draftHas(page, 'Object.keys(draft.importState?.decisions ?? {}).length === 1');
    await page.reload();
    await page.getByRole('navigation', {name: 'Choose event planner'}).getByRole('button', {name: 'Foundry', exact: true}).click();
    await page.getByRole('button', {name: 'Import players', exact: true}).click();
    await page.getByRole('button', {name: 'Import registration list'}).click();
    dialog = page.getByRole('dialog', {name: 'Import players'});
    await dialog.getByText('Restored your unfinished list from this device.').waitFor();
    assert.equal(await statValue(dialog, 'Combatants'), 30);
    assert.equal(await stat(dialog, 'Needs review').count(), 0, 'the decision was recovered too');
    await dialog.getByText('1 resolved').waitFor();
  });

  await scenario('one malformed row cannot block the valid rows (held entry, banner, return to list)', async () => {
    const {page} = await session(phone);
    const dialog = await openImporter(page);
    await paste(page, dialog, [header, 'Northvale\t3631\t1\tCombatant', 'Bad Row\tabc\t1\tCombatant', 'Solace\t15632\t1\tCombatant', 'Ember\t\t1\t'].join('\n'));
    await dialog.getByRole('article', {name: /Entry can’t be read/}).waitFor();
    await dialog.getByText('1 entry is held back until resolved. The rest can continue.').waitFor();
    await dialog.getByRole('button', {name: 'Continue to player matching'}).click();
    const review = dialog.getByRole('region', {name: 'Review imported players'});
    await review.getByText('3 imported').waitFor();
    assert.deepEqual(await review.locator('.compact-review-row strong').allTextContents(), ['Northvale', 'Solace', 'Ember']);
    await review.getByText('1 entry is held back.').waitFor();
    await review.getByRole('button', {name: 'Back to list'}).click();
    await dialog.getByRole('article', {name: /Entry can’t be read/}).waitFor();
  });

  await scenario('edit a malformed entry in place; no line numbers needed', async () => {
    const {page} = await session(phone);
    const dialog = await openImporter(page);
    await paste(page, dialog, [header, 'Bad Row\tabc\t1\tCombatant', 'Solace\t15632\t1\tCombatant'].join('\n'));
    const card = dialog.getByRole('article', {name: /Entry can’t be read/});
    await card.getByText('Troop power should be a whole number, like 4483 or 4,483.').waitFor();
    await card.getByRole('button', {name: 'Edit player details'}).click();
    await card.getByLabel('Troop power').fill('12x');
    await card.getByRole('button', {name: 'Save changes'}).click();
    await card.getByRole('alert').waitFor();
    await card.getByLabel('Username').fill('Juniper');
    await card.getByLabel('Troop power').fill('4,201');
    await card.getByRole('button', {name: 'Save changes'}).click();
    await dialog.getByText('2 players recognised').waitFor();
    assert.equal(await dialog.getByRole('article', {name: /Entry can’t be read/}).count(), 0);
  });

  await scenario('both legions are offered separately', async () => {
    const {page} = await session(phone);
    const dialog = await openImporter(page);
    await paste(page, dialog, [header, 'Northvale\t3631\t1\tCombatant', 'Juniper\t3633\t1\tSubstitute', 'Solace\t15632\t2\tCombatant', 'Ember\t8202\t2\tOther legion'].join('\n'));
    await dialog.getByText('4 players recognised · both legions').waitFor();
    await dialog.getByRole('button', {name: 'Continue to player matching'}).click();
    await dialog.getByRole('button', {name: 'Match Legion 1 · 2 players'}).waitFor();
    await dialog.getByRole('button', {name: 'Match Legion 2 · 2 players'}).waitFor();
  });

  await scenario('Unicode usernames (Korean, Chinese, stylised) survive into matching', async () => {
    const {page} = await session(phone);
    const dialog = await openImporter(page);
    const names = ['김사', '雪☆莉', '𝓒𝓾𝓽𝓮 𝓝𝓪𝓬𝓱𝓸'];
    await paste(page, dialog, [header, ...names.map(n => n + '\t\t1\t')].join('\n'));
    await dialog.getByText('3 players recognised').waitFor();
    await dialog.getByRole('button', {name: 'Continue to player matching'}).click();
    const review = dialog.getByRole('region', {name: 'Review imported players'});
    await review.locator('.compact-review-row').first().waitFor();
    assert.deepEqual(await review.locator('.compact-review-row strong').allTextContents(), names);
  });

  await scenario('troop-power-only import shares the tolerant Prepare stage', async () => {
    const {page} = await session(phone);
    await page.goto(origin + '/event-preview.html');
    await page.getByRole('navigation', {name: 'Choose event planner'}).getByRole('button', {name: 'Foundry', exact: true}).click();
    await page.getByRole('button', {name: 'Update troop power', exact: true}).click();
    await page.getByRole('button', {name: 'Import troop power'}).click();
    const dialog = page.getByRole('dialog', {name: 'Import players'});
    await paste(page, dialog, ['Username\tTroop power', 'Northvale\t3700', 'Juniper', 'Solace\t15700'].join('\n'));
    await dialog.getByText('3 players recognised').waitFor();
    assert.equal(await statValue(dialog, 'Troop power missing'), 1);
    await dialog.getByRole('button', {name: 'Continue to player matching'}).click();
    await dialog.getByRole('region', {name: 'Review imported players'}).getByText('3 imported').waitFor();
  });

  await scenario('Canyon Clash uses the same importer', async () => {
    const {page} = await session(phone);
    const dialog = await openImporter(page, 'Canyon Clash');
    await paste(page, dialog, bigList());
    await dialog.getByRole('article', {name: /Possible duplicate/}).waitFor();
    await dialog.getByRole('button', {name: 'Keep complete entry'}).click();
    await dialog.getByRole('button', {name: 'Continue to player matching'}).click();
    await dialog.getByRole('region', {name: 'Review imported players'}).getByText('40 imported').waitFor();
  });

  await scenario('a failed local draft save is reported as local, and says nothing was shared', async () => {
    const {page} = await session(phone, {init: () => { IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); }; }});
    const dialog = await openImporter(page);
    await paste(page, dialog, bigList());
    const alert = dialog.getByRole('alert').filter({hasText: 'Draft not saved on this device.'});
    await alert.waitFor();
    await dialog.getByText('Couldn’t save your draft on this device. Keep this page open and try again. Nothing has been shared.').first().waitFor();
  });

  await scenario('end to end: transcription, exceptions, matching, review, save, persisted after reload', async () => {
    const {page, problems} = await session(phone);
    const dialog = await openImporter(page);
    const before = await page.locator('body').innerText();
    const combatantsBefore = Number(before.match(/(\d+)\/30\s*Combatants/)[1]);
    await paste(page, dialog, [header, 'Northvale\t3631\t1\tCombatant', 'Juniper\t\t1\tCombatant', 'Solace\t15632\t1\tCombatant', 'Ember\t\t1\t', 'Ember\t8202\t1\tCombatant',
      'Tides\t7101\t1\tSubstitute', 'Kite\t5901\t1\t', 'Lumen\t4801\t1\tSubstitute', 'Lumen\t4801\t1\tSubstitute', 'Bad Row\tabc\t1\tCombatant', '\t4200\t1\tCombatant', 'Cypress\t4201\t1\tCombatant'].join('\n'));
    assert.equal(await statValue(dialog, 'Exact duplicates removed'), 1);
    assert.equal(await statValue(dialog, 'Needs review'), 3);
    await dialog.getByRole('button', {name: 'Keep complete entry'}).click();
    await dialog.getByRole('article', {name: /Entry can’t be read/}).getByRole('button', {name: 'Exclude entry'}).click();
    await dialog.getByRole('button', {name: 'Match to existing player'}).click();
    const review = dialog.getByRole('region', {name: 'Review imported players'});
    await review.getByText('Search roster for Name not read').waitFor();
    await review.getByLabel('Search roster for Name not read').fill('Wren');
    await review.getByRole('button', {name: /^Wren/}).click();
    await review.getByRole('button', {name: 'Confirm match'}).click();
    // Each remaining exception is an explicit organiser decision.
    const decide = async (name, ...actions) => {
      await review.getByRole('button', {name: 'Review ' + name, exact: true}).click();
      const open = review.locator('.is-expanded');
      for (const action of actions) await open.getByRole('button', {name: action}).click();
    };
    await decide('Juniper', 'Continue without troop power');
    await review.getByRole('button', {name: 'To check', exact: true}).click();
    await review.getByRole('button', {name: 'Review Tides', exact: true}).click();
    await review.getByLabel('Registration for Tides').selectOption('sub');
    await review.getByRole('button', {name: 'Confirm registration'}).click();
    await decide('Kite', 'Keep existing registration');
    await review.getByRole('button', {name: 'Review Cypress', exact: true}).click();
    await review.getByLabel('Registration for Cypress').selectOption('join');
    await review.getByRole('button', {name: 'Confirm registration'}).click();
    await page.screenshot({path: `${output}/phone-match.png`, animations: 'disabled'});
    await review.getByRole('button', {name: /^Review troop powers and registrations changes$/}).click();
    await review.getByRole('button', {name: /^(Save import|Confirm moves and removals)$/}).waitFor();
    await page.screenshot({path: `${output}/phone-review.png`, animations: 'disabled'});
    await review.getByRole('button', {name: /^(Save import|Confirm moves and removals)$/}).click();
    await review.getByText(/Import saved|Saved on this device/).first().waitFor().catch(async error => { console.log('PROBLEMS>>', problems); console.log('SAVE STATE>>', await review.locator('[data-save-state]').evaluateAll(n=>n.map(e=>e.dataset.saveState+'/'+e.dataset.saveReason+'/'+e.dataset.saveDetail))); throw error; });
    await review.getByRole('button', {name: 'Done'}).click();
    await page.reload();
    await page.getByRole('navigation', {name: 'Choose event planner'}).getByRole('button', {name: 'Foundry', exact: true}).click();
    const after = await page.locator('body').innerText();
    // Cypress and Wren join; Tides moves from combatant to substitute: net +1 combatant.
    assert.equal(Number(after.match(/(\d+)\/30\s*Combatants/)[1]), combatantsBefore + 1);
    assert.match(after, /Cypress/);
    assert.deepEqual(problems, []);
  });
} finally {
  await browser?.close();
  server?.kill();
  console.table(results.map(([name, status, detail]) => ({name, status, detail})));
}
