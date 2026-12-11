// Foundry V4 browser suite (automated, not human testing). Run: node tests/foundry-v4-browser.mjs
import {readFileSync} from 'node:fs';
import {startPreview, playwright, check} from './helpers/v4Browser.mjs';
const {chromium} = playwright();
const preview = await startPreview();
const browser = await chromium.launch();
const errors = [];
const open = async (query = '?fresh=1', width = 390) => {
  const page = await browser.newPage({viewport:{width, height:844}});
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(preview.url + query); await page.waitForSelector('.fv4-stages');
  return page;
};
const tab = (page, name) => page.locator('.fv4-stage', {hasText:name}).click();
const pick = (page, n) => page.getByRole('radio', {name:String(n), exact:true}).click();
const nextBtn = page => page.locator('[data-fv4-next]');
const step = (page, name) => page.locator('.fv4-step', {hasText:name}).click();
// Walk the bar through every strategy decision, one explicit action at a time.
const completeStrategy = async page => {
  await tab(page, 'Strategy');
  if (await page.getByRole('radio', {name:'5', exact:true}).getAttribute('aria-checked') !== 'true') await pick(page, 5);
  for (let i = 0; i < 9; i++) {
    const label = (await nextBtn(page).innerText()).trim();
    if (/Continue to teams/.test(label)) return;
    await nextBtn(page).click(); await page.waitForTimeout(150);
  }
};
const order = page => page.$$eval('[data-fv4-strategy] .fv4-prio-row', rows => rows.map(row => row.getAttribute('data-fv4-building')));

// ---- M1: shell ----
{
  const page = await open();
  check('five workspaces in order', JSON.stringify(await page.$$eval('.fv4-stage span', nodes => nodes.map(node => node.textContent))) === '["Players","Strategy","Teams","Plan","Review"]');
  check('dark colour scheme, no light theme', await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme === 'dark' && getComputedStyle(document.querySelector('.fv4')).backgroundColor === 'rgb(21, 23, 27)'));
  check('one dominant next action, visible', await page.locator('[data-fv4-next]').isVisible());
  await page.close();
}

// ---- M2: strategy ----
{
  const page = await open();
  await tab(page, 'Strategy');
  check('new event: no team count is selected', await page.locator('[role=radio][aria-checked=true]').count() === 0);
  check('new event: no team colours are shown as decisions', await page.locator('.fv4-swatch').count() === 0);
  check('new event: no building is listed or assigned', await page.locator('.fv4-prio-row').count() === 0);
  check('new event: later steps are locked', await page.locator('.fv4-step:disabled').count() === 3);
  check('new event: Confirm teams is the only action and is disabled until a count is chosen', /Confirm teams/.test(await nextBtn(page).innerText()) && await nextBtn(page).isDisabled());
  await pick(page, 5);
  check('a chosen count stays marked as suggested until confirmed', await page.getByText('Suggested · not confirmed').isVisible() && await page.locator('[data-tentative]').count() === 1);
  check('suggested colours are labelled as suggestions', await page.getByText('Suggested colours.', {exact:false}).first().isVisible());
  await nextBtn(page).click();
  check('teams confirmed moves to priorities', await page.locator('[data-fv4-step="rank"]').count() === 1);
  check('the order shown is labelled suggested, not saved', await page.getByText('Suggested order · not saved').isVisible());
  check('no team is attached to any building yet', await page.locator('.fv4-team-select').count() === 0);
  const before = await order(page);
  check('8 opening buildings ranked', before.length === 8, before.join());
  // accessible move controls
  await page.getByRole('button', {name:'Move Boiler Room up'}).click();
  const afterUp = await order(page);
  check('move up button reorders', afterUp.indexOf('boiler') === before.indexOf('boiler') - 1);
  // assignments: all neutral until applied
  await nextBtn(page).click();
  check('assign step starts neutral', await page.locator('.fv4-team-select[data-unassigned]').count() === 8 && await page.getByText('8 without a team').isVisible());
  check('map shows no team colours before assignment', await page.locator('.fv4-map circle').count() === 0);
  await nextBtn(page).click();
  check('applying suggestions assigns every building', await page.locator('.fv4-team-select[data-unassigned]').count() === 0 && await page.locator('.fv4-map circle').count() === 8);
  // owner change
  await page.getByLabel('Boiler Room responsible team').selectOption('Green');
  check('owner select updates the row', await page.getByLabel('Boiler Room responsible team').inputValue() === 'Green');
  // whole-row mouse drag (press on the name area is a button; press on the rank gutter instead)
  await page.locator('[data-fv4-building="boiler"]').evaluate(el => el.scrollIntoView({block:'center'})); await page.evaluate(() => window.scrollBy(0, -110)); await page.waitForTimeout(300);
  const rank = page.locator('[data-fv4-building="boiler"] .fv4-prio-rank'), target = page.locator('[data-fv4-building="prototype-1"] .fv4-prio-rank');
  const a = await rank.boundingBox(), b = await target.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(a.x + 4, a.y - 20, {steps:4}); await page.mouse.move(b.x + b.width / 2, b.y + 2, {steps:8}); await page.mouse.up();
  const afterDrag = await order(page);
  check('whole-row drag reorders', afterDrag.indexOf('boiler') < afterUp.indexOf('boiler'), afterDrag.join());
  // persistence across reload
  await page.reload(); await page.waitForSelector('.fv4-stages'); await tab(page, 'Strategy'); await step(page, 'Assign');
  check('strategy persists after reload', JSON.stringify(await order(page)) === JSON.stringify(afterDrag));
  // phases
  await step(page, 'Main battle');
  const main = await order(page);
  check('main battle has 11 buildings, Imperial Foundry first', main.length === 11 && main[0] === 'imperial', main.join());
  if (await page.getByText('things to check').count()) await page.getByText('things to check').click();
  check('handover defaults to decide with visible coverage warning', await page.getByText('coverage after 15 minutes is uncertain').isVisible());
  await page.getByLabel('Boiler Room handover').selectOption('transfer');
  check('transfer shows receiving team', await page.getByLabel('Receiving team').isVisible());
  await page.getByLabel('Boiler Room handover').selectOption('abandon');
  check('abandon removes Boiler Room from main', !(await order(page)).includes('boiler'));
  check('ignored list shows it with no rank or team', await page.locator('.fv4-ignored', {hasText:'Boiler Room'}).count() === 1);
  await page.close();
}
// ---- M2: touch drag is scroll-safe: a quick swipe scrolls, a press-and-hold drags ----
{
  const context = await browser.newContext({viewport:{width:390, height:844}, hasTouch:true, isMobile:true});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(preview.url + '?fresh=1'); await page.waitForSelector('.fv4-stages'); await tab(page, 'Strategy');
  await completeStrategy(page); await step(page, 'Assign');
  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints:type === 'touchEnd' ? [] : [{x, y, id:1}]});
  const before = await order(page);
  await page.locator('[data-fv4-building="boiler"]').evaluate(el => el.scrollIntoView({block:'center'})); await page.evaluate(() => window.scrollBy(0, -110));
  const from = await page.locator('[data-fv4-building="boiler"] .fv4-prio-rank').boundingBox();
  const to = await page.locator('[data-fv4-building="prototype-1"] .fv4-prio-rank').boundingBox();
  check('rows are within the viewport for the touch test', from.y > 0 && from.y < 800 && to.y > 0 && to.y < 800, JSON.stringify([from.y, to.y]));
  // quick swipe: must not reorder
  await touch('touchStart', from.x + 8, from.y + 8); await touch('touchMove', from.x + 8, from.y - 40); await touch('touchEnd');
  check('quick swipe does not grab a row', JSON.stringify(await order(page)) === JSON.stringify(before));
  // press and hold, then drag (the swipe scrolled the page, so measure again)
  await page.evaluate(() => window.scrollTo(0, 0)); await page.locator('[data-fv4-building="boiler"]').evaluate(el => el.scrollIntoView({block:'center'})); await page.evaluate(() => window.scrollBy(0, -110)); await page.waitForTimeout(400);
  const from2 = await page.locator('[data-fv4-building="boiler"] .fv4-prio-rank').boundingBox();
  const to2 = await page.locator('[data-fv4-building="prototype-1"] .fv4-prio-rank').boundingBox();
  Object.assign(from, from2); Object.assign(to, to2);
  await touch('touchStart', from.x + 8, from.y + 8); await page.waitForTimeout(420);
  const held = await page.evaluate(() => document.querySelector('[data-dragging=true]')?.getAttribute('data-fv4-building'));
  check('press-and-hold picks the row up', held === 'boiler', String(held));
  for (let step = 1; step <= 8; step++) await touch('touchMove', to.x + 8, from.y + 8 + (to.y - from.y) * step / 8);
  await touch('touchEnd');
  const after = await order(page);
  check('touch drag reorders', after.indexOf('boiler') < before.indexOf('boiler'), after.join());
  check('rows suppress text selection', await page.evaluate(() => getComputedStyle(document.querySelector('.fv4-prio-row')).userSelect === 'none'));
  check('source CSS declares no iOS callout on rows', /\.fv4-prio-row[^{]*\{[^}]*-webkit-touch-callout:\s*none/.test(readFileSync(new URL('../roster-site/src/foundry/v4/v4.css', import.meta.url), 'utf8')));
  await context.close();
}
// ---- M3: allocation ----
{
  const page = await open();
  await completeStrategy(page);
  await tab(page, 'Teams');
  check('two allocation modes only', await page.locator('[data-v4-mode]').count() === 2);
  check('no weighting inputs', await page.locator('.tw-weights, #tw-count').count() === 0);
  check('priority is default with a strategy', await page.locator('[data-v4-mode="priority"][aria-checked="true"]').count() === 1);
  await page.locator('[data-fv4-next]').click();
  await page.waitForSelector('[data-tw-preview]');
  check('preview shows before applying', await page.locator('[data-v4-explain]').isVisible());
  const teamsBefore = await page.evaluate(() => JSON.stringify(JSON.parse(sessionStorage.getItem('foundry-v4-preview-v1') || '{}')).length);
  await page.getByRole('button', {name:'Apply teams'}).click();
  await page.waitForTimeout(600);
  check('apply populates teams', await page.locator('[data-team-bar]').count() >= 4);
  // equal mode preview
  await page.reload(); await page.waitForSelector('.fv4-stages'); await tab(page, 'Teams');
  const gear = page.locator('[data-tw-settings]');
  if (await gear.count() === 0) { await page.getByRole('button', {name:/team settings|settings|rebalance/i}).first().click().catch(() => {}); }
  if (await page.locator('[data-v4-mode="equal"]').count()) {
    await page.locator('[data-v4-mode="equal"]').click(); await page.locator('[data-v4-generate]').click();
    await page.waitForSelector('[data-v4-spread]');
    check('equal mode reports a power spread', await page.locator('[data-v4-spread]').isVisible());
  } else check('equal mode reachable after apply', false, 'settings not found');
  await page.close();
}
// ---- Strategy-first sequence: allocation and the plan wait for confirmed decisions ----
{
  const page = await open();
  await tab(page, 'Teams');
  check('Teams (new event): the action sends you back to confirm teams, not to generate', /Confirm teams/.test(await nextBtn(page).innerText()));
  check('Teams (new event): no allocation settings or generate button are offered yet', await page.locator('[data-v4-generate], [data-v4-mode]').count() === 0);
  check('Teams (new event): says teams need confirming first', await page.getByText('Confirm your teams in Strategy first').isVisible());
  await tab(page, 'Plan');
  check('Plan (new event): points at the first unfinished strategy step', /Confirm teams/.test(await nextBtn(page).innerText()));
  check('readiness shows Strategy as not started', await page.locator('.fv4-stage[data-state=todo]', {hasText:'Strategy'}).count() === 1);
  await tab(page, 'Strategy'); await pick(page, 4); await nextBtn(page).click(); await nextBtn(page).click();
  await tab(page, 'Teams');
  check('Teams (strategy unfinished): priority mode is unavailable and says why', await page.locator('[data-v4-mode="priority"]').isDisabled() && await page.getByText('Finish the strategy before generating teams').first().isVisible());
  await page.close();
}
// ---- M4: battle plan ----
{
  const page = await open();
  await completeStrategy(page);
  await tab(page, 'Teams'); await page.locator('[data-fv4-next]').click(); await page.waitForSelector('[data-tw-preview]');
  await page.getByRole('button', {name:'Apply teams'}).click(); await page.waitForTimeout(600);
  await tab(page, 'Plan');
  check('plan messages collapsed by default', await page.locator('[data-fv4-message][open]').count() === 0 && await page.locator('[data-fv4-message]').count() >= 4);
  check('organiser notes marked private', await page.locator('[data-fv4-message="organiser"]').count() === 1);
  await page.locator('[data-fv4-message="all-opening"] summary').click();
  const text = await page.locator('[data-fv4-message="all-opening"] [data-fv4-text]').innerText();
  check('opening message uses exact building names', /Prototype Site I/.test(text) && /Boiler Room/.test(text), text.slice(0, 120));
  // edit, then change the plan: edit must be flagged, not replaced
  await page.locator('[data-fv4-message="all-opening"]').getByRole('button', {name:'Edit'}).click();
  await page.getByLabel('Edit Everyone · opening').fill('My custom opening note');
  await page.getByRole('button', {name:'Save edit'}).click();
  check('edit is kept', (await page.locator('[data-fv4-message="all-opening"] [data-fv4-text]').innerText()).includes('My custom opening note'));
  check('edited chip shown', await page.locator('[data-fv4-message="all-opening"]').getByText('Edited').count() === 1);
  await page.close();
}
// ---- M5: review ----
{
  const page = await open();
  await tab(page, 'Review');
  check('review has four sections', await page.locator('[data-fv4-review-tab]').count() === 4);
  check('attendance is the existing component', await page.locator('[data-fv4-review] >> text=/pending|attend/i').count() > 0);
  await page.locator('[data-fv4-review-tab="performance"]').click();
  await page.locator('[data-fv4-select-shown]').click();
  await page.getByRole('button', {name:'Gathering'}).click(); await page.getByRole('button', {name:'Looting'}).click();
  await page.locator('[data-fv4-save-next]').click();
  check('bulk save records entries for all shown players', await page.locator('[data-fv4-recorded] .fv4-rec').count() >= 30);
  // draft recovery
  await page.locator('[data-fv4-pick]').first().click();
  await page.reload(); await page.waitForSelector('.fv4-stages'); await tab(page, 'Review'); await page.locator('[data-fv4-review-tab="performance"]').click();
  check('unsaved selection offered back after reload', await page.locator('[data-fv4-draft]').count() === 1);
  check('saved review persists after reload', await page.locator('[data-fv4-recorded] .fv4-rec').count() >= 30);
  await page.locator('[data-fv4-review-tab="coordination"]').click();
  await page.locator('[data-fv4-add-group]').click();
  check('group needs two players', await page.getByRole('alert').first().isVisible());
  await page.locator('[data-fv4-review-tab="notes"]').click();
  await page.getByLabel('Battle note').fill('Hold Boiler longer'); await page.locator('[data-fv4-add-note]').click();
  check('note saved privately', await page.locator('[data-fv4-note]').count() === 1);
  await page.close();
}
// ---- M6: persistence states ----
{
  const texts = {};
  for (const state of ['synced', 'syncing', 'saved-locally', 'review-required', 'sync-failed']) {
    const page = await open('?fresh=1&sync=' + state);
    texts[state] = (await page.locator('.fv4').first().innerText()).toLowerCase();
    await page.close();
  }
  check('local-only save is distinguishable from shared sync', texts['saved-locally'] !== texts['synced']);
  check('conflict state asks for review', /review|conflict|another organiser/.test(texts['review-required']), texts['review-required'].slice(0, 80));
  check('failed sync offers retry', /retry|failed|couldn/.test(texts['sync-failed']));
  const page = await open();
  await completeStrategy(page);
  await page.waitForTimeout(300);
  const stored = await page.evaluate(() => JSON.stringify(JSON.parse(sessionStorage.getItem('foundry-v4-preview-v1') || '{}')));
  check('strategy section stored with a revision', /"rev":\{[^}]*"strategy":[1-9]/.test(stored));
  check('stored data holds no secrets or private tokens', !/token|secret|password|apikey/i.test(stored));
  await page.close();
}
// ---- Review-pass fixes ----
{
  const page = await open();
  await completeStrategy(page);
  await step(page, 'Priorities');
  check('priorities step is titled Building priorities', await page.locator('[data-fv4-strategy] h2', {hasText:'Building priorities'}).count() === 1);
  await step(page, 'Assign');
  const heads = await page.$$eval('.fv4-prio-head', nodes => nodes.map(n => n.textContent));
  check('tied buildings are grouped under Priority N with an Equal priority label, no 1= notation', heads.length > 0 && heads.every((h, i) => h.startsWith('Priority ' + (i + 1))) && heads.some(h => /Equal priority/.test(h)) && !(await page.locator('[data-fv4-strategy]').innerText()).match(/\b\d=/), heads.join('|'));
  check('every building row keeps its team chip and reorder buttons', await page.locator('.fv4-prio-row').count() === await page.locator('.fv4-prio-row .fv4-team-select').count() && await page.getByLabel(/Move .* down/).count() > 0);
  await tab(page, 'Teams');
  check('Teams tab: bar offers Generate teams', /Generate teams/.test(await page.locator('[data-fv4-next]').innerText()));
  check('no legacy gold primary card on Teams', await page.locator('[data-tw-next]').count() === 0);
  const box = await page.locator('[data-fv4-next]').boundingBox();
  check('Generate teams button fully inside the 390px viewport', box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
  await page.locator('[data-fv4-next]').click();
  await page.waitForSelector('[data-tw-preview]');
  check('action bar triggers the preview', await page.locator('[data-v4-explain]').isVisible());
  await page.getByRole('button', {name:'Apply teams'}).click(); await page.waitForTimeout(500);
  check('priority mode shows targets, units, no "power difference" warning', await page.locator('[data-v4-target]').count() >= 3 && await page.locator('[data-v4-unit]').count() === 1 && await page.locator('[data-tw-difference]').count() === 0);
  check('no orphaned Buildings / Review plan links', await page.getByRole('button', {name:/^Buildings$|^Review plan$/}).count() === 0);
  await tab(page, 'Plan');
  check('toast cleared when changing workspace', await page.locator('[data-toast]').count() === 0);
  await page.locator('[data-fv4-message="all-opening"] summary').click();
  const text = await page.locator('[data-fv4-message="all-opening"] [data-fv4-text]').innerText();
  check('opening message carries the battle time', /^Foundry · .*19:00 UTC/.test(text), text.slice(0, 60));
  check('standing instructions message present', await page.locator('[data-fv4-message="instructions"]').count() === 1);
  check('Plan tab bar says Mark plan reviewed', /Mark plan reviewed/.test(await page.locator('[data-fv4-next]').innerText()));
  check('stage dots have a non-colour shape', await page.evaluate(() => getComputedStyle(document.querySelector('.fv4-stage[data-state=todo] i'), '::before').content.includes('○') && document.querySelector('.fv4-stage[data-state=done] i').textContent === '✓'));
  await page.evaluate(() => window.scrollTo(0, 600));
  check('workspace tabs stay reachable while scrolling', (await page.locator('.fv4-stages').boundingBox()).y <= 1);
  await tab(page, 'Review');
  const clipped = await page.$$eval('[data-fv4-review-tab]', nodes => nodes.filter(n => n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > innerWidth).map(n => n.textContent));
  check('Review section tabs are not clipped at 390', clipped.length === 0, clipped.join());
  await page.close();
}
await browser.close(); await preview.close();
check('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
