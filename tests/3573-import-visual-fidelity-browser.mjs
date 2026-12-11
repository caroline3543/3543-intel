// Visual-fidelity acceptance for the V3.4 importer: computed typography, spacing and layout against docs/importer-v34/tokens.json.
//
// Run:  cd roster-site && BUILD_PROFILE_FIXTURE=1 ../node_modules/.bin/vite build && cd ..
//       node tests/3573-import-visual-fidelity-browser.mjs
// It serves roster-site/dist with `vite preview` and drives event-preview.html, the real planner
// with a sandboxed, session-scoped save path. Nothing here touches a shared workspace.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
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


const tokens = JSON.parse(readFileSync(new URL('../docs/importer-v34/tokens.json', import.meta.url), 'utf8'));
const rgb = hex => 'rgb(' + [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ') + ')';
const widths = [390, 430, 768, 1280];
const unicode = ['Ꮇᴀᴅ ᴡɪᴢᴀʀᴅ ᴏꜰ ᴛʜᴇ ᴠᴇʀʏ ʟᴏɴɢ ɴᴀᴍᴇ', '엘리자베스 알렉산드라 빅토리아', '龍之谷勇士團長暱稱特別長的名字', 'Zażółć gęślą jaźń nazwa bardzo długa'];
function hundred() {
  const rows = [header];
  for (let i = 1; i <= 100; i++) rows.push(`${unicode[i % 4]} ${i}\t${1000 + i}\t1\t${i <= 30 ? 'Combatant' : i <= 39 ? 'Substitute' : 'Unassigned'}`);
  return rows.join('\n');
}
const css = (locator, props) => locator.evaluate((element, names) => { const style = getComputedStyle(element); const box = element.getBoundingClientRect(); return {...Object.fromEntries(names.map(name => [name, style[name]])), height: box.height, width: box.width, x: box.x}; }, props);
const px = value => parseFloat(value);
async function noOverflow(page, label) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ': page overflows horizontally');
  const overflowing = await page.evaluate(() => [...document.querySelectorAll('.stage9-import-workspace *')].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible' && el.getBoundingClientRect().right > innerWidth + 1).map(el => el.className || el.tagName).slice(0, 5));
  assert.deepEqual(overflowing, [], label + ': elements run off the right edge');
}
async function controlsAre44(page, dialog, label) {
  const small = [];
  for (const control of await dialog.locator('button:visible, summary:visible, select:visible').all()) {
    const box = await control.boundingBox();
    if (box && box.height < tokens.spacingPx.touchMin - 0.5) small.push((await control.innerText().catch(() => '')).slice(0, 30) || 'control');
  }
  assert.deepEqual(small, [], label + ': controls under 44px');
}

try {
  await mkdir(output, {recursive: true});
  for (let attempt = 0; attempt < 60; attempt++) { try { if ((await fetch(origin + '/event-preview.html')).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE});

  for (const width of widths) {
    await scenario(`tokens, type scale and layout at ${width}px`, async () => {
      const profile = width < 768 ? {viewport: {width, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true} : {viewport: {width, height: 900}, deviceScaleFactor: 1};
      const {page, problems} = await session(profile);
      const dialog = await openImporter(page);
      await paste(page, dialog, hundred());
      const pad = Math.max(16, (width - 760) / 2 + 16);
      const t = tokens.fontPx, c = tokens.colors;

      const title = await css(dialog.locator('.stage9-import-header h2'), ['fontSize', 'fontWeight']);
      assert.deepEqual([px(title.fontSize), title.fontWeight], [t.page, '650'], 'page title');
      assert.ok(Math.abs(title.x - pad) <= 1, `gutter: title at ${title.x}, expected ${pad}`);
      const step = await css(dialog.locator('.ri-steps li').first(), ['fontSize']);
      assert.equal(px(step.fontSize), t.step, 'step label');
      const stat = await css(dialog.locator('.ri-stat strong').first(), ['fontSize', 'fontWeight', 'fontVariantNumeric']);
      assert.deepEqual([px(stat.fontSize), stat.fontWeight], [t.stat, '600'], 'stat');
      assert.match(stat.fontVariantNumeric, /tabular-nums/);
      const primary = await css(dialog.locator('.ri-footer .screenshot-primary'), ['fontSize', 'fontWeight', 'backgroundColor', 'color', 'borderTopLeftRadius']);
      assert.deepEqual([px(primary.fontSize), primary.fontWeight, primary.backgroundColor, primary.color, primary.borderTopLeftRadius], [t.button, '650', rgb(c.primary), rgb(c.canvas), '10px'], 'primary button');
      assert.ok(primary.height >= tokens.spacingPx.touchMin && primary.height <= tokens.spacingPx.touchMin + 1, 'primary height ' + primary.height);
      assert.ok(Math.abs(primary.width - Math.min(width - 32, 728)) <= 2, 'primary width ' + primary.width);
      const footer = await css(dialog.locator('.ri-footer'), ['backgroundColor', 'paddingTop']);
      assert.deepEqual([footer.backgroundColor, px(footer.paddingTop)], [rgb(c.canvas), tokens.spacingPx.padding], 'footer');
      const bg = await css(page.locator('.stage9-import-workspace'), ['backgroundColor', 'color']);
      assert.deepEqual([bg.backgroundColor, bg.color], [rgb(c.canvas), rgb(c.text)], 'canvas and text colours');
      await noOverflow(page, 'import');
      await controlsAre44(page, dialog, 'import');
      await page.screenshot({path: `${output}/fidelity-${width}-import.png`, animations: 'disabled'});

      await dialog.getByRole('article', {name: /Possible duplicate/}).getByRole('button', {name: 'Keep complete entry'}).click().catch(() => {});
      await dialog.getByRole('button', {name: 'Continue to player matching'}).click();
      const review = dialog.getByRole('region', {name: 'Review imported players'});
      await review.getByRole('button', {name: 'All players'}).click();
      const row = await css(review.locator('.compact-review-row').first(), ['fontSize']);
      assert.ok(row.height >= 48 && row.height <= 54, 'player row height ' + row.height);
      const name = await css(review.locator('.compact-review-row strong').first(), ['fontSize', 'fontWeight']);
      assert.deepEqual([px(name.fontSize), name.fontWeight], [t.player, '550'], 'player name');
      const power = await css(review.locator('.compact-review-power').first(), ['fontSize', 'color', 'fontVariantNumeric']);
      assert.deepEqual([px(power.fontSize), power.color], [t.power, rgb(c.primary)], 'power');
      assert.match(power.fontVariantNumeric, /tabular-nums/);
      const caption = await css(review.locator('.compact-review-row small').first(), ['fontSize', 'color']);
      assert.deepEqual([px(caption.fontSize), caption.color], [t.support, rgb(c.primary)], 'attention caption');
      await noOverflow(page, 'match');
      await controlsAre44(page, dialog, 'match');
      await page.screenshot({path: `${output}/fidelity-${width}-match.png`, animations: 'disabled'});
      // The last row must be reachable above the sticky footer.
      const clear = await page.evaluate(() => { const content = document.querySelector('.stage9-import-content'); content.scrollTop = content.scrollHeight; const footer = document.querySelector('.stage9-action-footer').getBoundingClientRect(); const rows = [...document.querySelectorAll('.compact-review-item')]; return {footer: footer.top, last: rows[rows.length - 1].getBoundingClientRect().bottom}; });
      assert.ok(clear.last <= clear.footer + 1, `last row (${clear.last}) hidden behind footer (${clear.footer})`);
      assert.deepEqual(problems, []);
    });
  }

  await scenario('200% zoom (195 CSS px) keeps every stage usable', async () => {
    const {page} = await session({viewport: {width: 195, height: 422}, deviceScaleFactor: 4, isMobile: true, hasTouch: true});
    const dialog = await openImporter(page);
    await paste(page, dialog, hundred());
    await noOverflow(page, '200% import');
    await dialog.locator('.ri-footer .screenshot-primary').scrollIntoViewIfNeeded();
    assert.ok(await dialog.locator('.ri-footer .screenshot-primary').isVisible());
    await page.screenshot({path: `${output}/fidelity-200pc-import.png`, animations: 'disabled'});
  });

  await scenario('keyboard: Tab reaches the primary action and shows a 2px focus ring', async () => {
    const {page} = await session(desktop);
    const dialog = await openImporter(page);
    await paste(page, dialog, hundred());
    let reached = false;
    for (let i = 0; i < 60 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => document.activeElement?.classList.contains('screenshot-primary'));
    }
    assert.ok(reached, 'primary action is in the tab order');
    const outline = await page.evaluate(() => { const style = getComputedStyle(document.activeElement); return [style.outlineStyle, style.outlineWidth, style.outlineColor]; });
    assert.deepEqual(outline, ['solid', '2px', rgb(tokens.colors.substitute)]);
  });
} finally {
  await browser?.close();
  server?.kill();
  console.table(results.map(([name, status, detail]) => ({name, status, detail})));
}
