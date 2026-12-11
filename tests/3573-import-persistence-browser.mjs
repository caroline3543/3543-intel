// Browser acceptance for importer persistence: save outcomes, fault injection, retries and reload.
//
// Run:  cd roster-site && BUILD_PROFILE_FIXTURE=1 ../node_modules/.bin/vite build && cd ..
//       node tests/3573-import-persistence-browser.mjs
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

async function scenario(name, fn) {
  if (process.env.IMPORT_ONLY && !name.includes(process.env.IMPORT_ONLY)) return;
  const started = performance.now();
  try { await fn(); results.push([name, 'pass', Math.round(performance.now() - started)]); console.log('ok   ' + name); }
  catch (error) { results.push([name, 'FAIL', error.message]); console.log('FAIL ' + name + '\n     ' + error.message.split('\n')[0]); process.exitCode = 1; if (process.env.IMPORT_DEBUG) console.log(error.stack); }
}

const faults = (page, value) => page.evaluate(v => { globalThis.__3573ImportFaults = v; }, value);
const stats = page => page.evaluate(() => ({...globalThis.__3573ImportStats}));
const rows = [header, 'Northvale\t3631\t1\tCombatant', 'Solace\t15632\t1\tCombatant'].join('\n');

async function reachReview(page, kind = 'Foundry') {
  const dialog = await openImporter(page, kind);
  await paste(page, dialog, rows);
  await dialog.getByRole('button', {name: 'Continue to player matching'}).click();
  const review = dialog.getByRole('region', {name: 'Review imported players'});
  for (let i = 0; i < 6; i++) {
    const go = review.getByRole('button', {name: /^Review troop powers and registrations changes$/});
    if (await go.isVisible().catch(() => false)) { await go.click(); break; }
    const next = review.getByRole('button', {name: /^(Confirm registration|Continue without troop power|Keep existing registration)$/}).first();
    if (await next.isVisible().catch(() => false)) await next.click(); else await page.waitForTimeout(150);
  }
  await review.getByRole('button', {name: /^(Save import|Confirm moves and removals)$/}).waitFor();
  return {dialog, review};
}
const saveButton = review => review.getByRole('button', {name: /^(Save import|Confirm moves and removals)$/});
const state = review => review.locator('[data-save-state]').first();

try {
  await mkdir(output, {recursive: true});
  for (let attempt = 0; attempt < 60; attempt++) { try { if ((await fetch(origin + '/event-preview.html')).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE});

  for (const [label, profile] of [['phone', phone], ['small-phone', small], ['desktop', desktop]]) {
    await scenario(`saves, reconciles and survives a reload (${label})`, async () => {
      const {page, problems} = await session(profile);
      const {review} = await reachReview(page);
      await page.screenshot({path: `${output}/${label}-review-summary.png`, animations: 'disabled'});
      await saveButton(review).click();
      await review.getByText(/Import saved/).first().waitFor();
      await page.screenshot({path: `${output}/${label}-saved.png`, animations: 'disabled'});
      assert.equal((await stats(page)).applied, 1);
      await page.reload();
      await page.getByRole('navigation', {name: 'Choose event planner'}).getByRole('button', {name: 'Foundry', exact: true}).click();
      assert.match(await page.locator('body').innerText(), /Solace/);
      assert.deepEqual(problems, []);
    });
  }

  await scenario('shared roster unavailable: saved on this device, Retry sync recovers, no duplicate', async () => {
    const {page} = await session(phone);
    const {review} = await reachReview(page);
    await faults(page, {mode: 'down'});
    await saveButton(review).click();
    await review.getByText('Saved on this device').first().waitFor({timeout: 40000});
    await review.getByText('Other organisers cannot see these changes yet.').waitFor();
    await review.getByRole('button', {name: 'Retry sync'}).waitFor();
    await review.getByRole('button', {name: 'Continue offline'}).waitFor();
    await page.screenshot({path: `${output}/phone-sync-pending.png`, animations: 'disabled'});
    await faults(page, {});
    await review.getByRole('button', {name: 'Retry sync'}).click();
    await review.getByText(/Import saved/).first().waitFor();
    assert.equal((await stats(page)).applied, 1, 'retrying the sync never re-applies the import');
  });

  await scenario('quota exhausted: usable offline, "Continue offline" completes', async () => {
    const {page} = await session(phone);
    const {review} = await reachReview(page);
    await faults(page, {mode: 'quota'});
    await saveButton(review).click();
    await review.getByRole('button', {name: 'Continue offline'}).waitFor({timeout: 40000});
    await review.getByRole('button', {name: 'Continue offline'}).click();
    await review.getByText(/Saved on this device/).first().waitFor();
    assert.equal((await stats(page)).applied, 1);
  });

  await scenario('device write fails: draft kept, Try again succeeds once', async () => {
    const {page} = await session(phone);
    const {review} = await reachReview(page);
    await faults(page, {device: 'fail'});
    await saveButton(review).click();
    await review.getByText('Import couldn’t be saved').waitFor();
    await review.getByText('Your import draft is still available.').waitFor();
    await review.getByRole('button', {name: 'Back to review'}).waitFor();
    await page.screenshot({path: `${output}/phone-local-failed.png`, animations: 'disabled'});
    assert.equal((await stats(page)).applied ?? 0, 0);
    await faults(page, {});
    await review.getByRole('button', {name: 'Try again'}).click();
    await review.getByText(/Import saved/).first().waitFor();
    assert.equal((await stats(page)).applied, 1);
  });

  await scenario('answer lost after a successful write: reconciled from shared storage, no second write', async () => {
    const {page} = await session(phone);
    const {review} = await reachReview(page);
    await faults(page, {mode: 'lose-response'});
    await saveButton(review).click();
    // The write landed but its answer was lost. The saver reads the shared copy back instead of trusting the answer:
    // it either finds the receipt (saved) or offers Verify save / Retry sync. It never leaves the organiser stuck.
    const settled = review.getByText(/Import saved|Saved on this device|We couldn’t confirm/).first();
    await settled.waitFor({timeout: 40000});
    await faults(page, {});
    const verify = review.getByRole('button', {name: /^(Verify save|Retry sync)$/});
    if (await verify.isVisible().catch(() => false)) await verify.click();
    await review.getByText(/Import saved/).first().waitFor();
    const after = await stats(page);
    assert.equal(after.applied, 1);
    assert.equal(after.writes, 1, 'the shared copy was written once and verified, never rewritten');
  });

  await scenario('repeated Save taps apply the import once', async () => {
    const {page} = await session(phone);
    const {review} = await reachReview(page);
    await faults(page, {delayMs: 400});
    const button = saveButton(review);
    await button.click();
    await button.click({timeout: 500}).catch(() => {});
    await button.click({timeout: 500, force: true}).catch(() => {});
    await review.getByText(/Import saved/).first().waitFor({timeout: 40000});
    assert.equal((await stats(page)).applied, 1);
  });

  await scenario('Canyon Clash saves through the same path', async () => {
    const {page} = await session(phone);
    const {review} = await reachReview(page, 'Canyon Clash');
    await saveButton(review).click();
    await review.getByText(/Import saved/).first().waitFor();
  });
} finally {
  await browser?.close();
  server?.kill();
  console.table(results.map(([name, status, detail]) => ({name, status, detail})));
}
