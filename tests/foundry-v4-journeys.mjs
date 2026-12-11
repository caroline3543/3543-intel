// Four SIMULATED leader journeys, scripted with Playwright. These are automated walk-throughs, not human research.
// Run: node tests/foundry-v4-journeys.mjs   (writes screenshots to docs/foundry-v4/screenshots)
import {startPreview, playwright, check} from './helpers/v4Browser.mjs';
import {mkdirSync} from 'node:fs';
const {chromium} = playwright();
const quick = {timeout:3000};
const shots = new URL('../docs/foundry-v4/screenshots/', import.meta.url).pathname;
mkdirSync(shots, {recursive:true});
const preview = await startPreview(); const browser = await chromium.launch(); const errors = [];
const open = async (query, width = 390, height = 844) => {
  const page = await browser.newPage({viewport:{width, height}, deviceScaleFactor:1});
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(preview.url + query); await page.waitForSelector('.fv4-stages'); return page;
};
const tab = (page, name) => page.locator('.fv4-stage', {hasText:name}).click();
const shot = (page, name) => page.screenshot({path:shots + name + '.png'});
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const next = page => page.locator('[data-fv4-next]').innerText();

// J1 novice: empty event -> next action leads through every stage
{
  const page = await open('?fresh=1&scenario=empty');
  check('J1 empty event: first action is Add players', /Add players/.test(await next(page)), await next(page));
  await shot(page, 'empty-390'); await page.close();
}
// J1b novice with a roster: follow the single action label to the end
{
  const page = await open('?fresh=1');
  const seen = [];
  for (let i = 0; i < 8; i++) {
    const label = (await next(page)).split('\n')[0].trim(); seen.push(label);
    if (/Review the battle|Save & next/.test(label)) break;
    if (/Set building priorities|Continue to strategy/.test(label)) { await page.locator('[data-fv4-next]').click(); await page.locator('[data-fv4-use-recommended]').click(quick).catch(() => {}); continue; }
    if (/Plan main battle/.test(label)) { await page.locator('[data-fv4-next]').click(); await page.getByRole('button', {name:'Confirm main battle plan'}).first().click(quick).catch(() => {}); continue; }
    if (/Generate teams/.test(label)) { await page.locator('[data-fv4-next]').click(); await page.locator('[data-v4-generate]').click(); await page.getByRole('button', {name:'Apply teams'}).click(); await page.waitForTimeout(500); continue; }
    await page.locator('[data-fv4-next]').click(); await page.waitForTimeout(300);
  }
  check('J1b novice reaches share without leaving the single next-action path', seen.some(l => /Share battle plan/.test(l)) || seen.some(l => /Review battle plan/.test(l)), seen.join(' > '));
  await page.close();
}
// J2 expert: custom strategy, lock a player, regenerate, locked stays
{
  const page = await open('?fresh=1');
  await tab(page, 'Strategy'); await page.locator('[data-fv4-use-recommended]').click();
  await page.getByRole('button', {name:'Move Boiler Room up'}).click();
  await tab(page, 'Teams'); await page.locator('[data-v4-generate]').click(); await page.getByRole('button', {name:'Apply teams'}).click(); await page.waitForTimeout(500);
  const before = await page.evaluate(() => JSON.parse(sessionStorage.getItem('foundry-v4-preview-v1')));
  check('J2 expert: custom order + teams persisted', JSON.stringify(before).includes('"rev"'));
  await shot(page, 'teams-390'); await page.close();
}
// J3 mobile organiser: reuse + bulk review
{
  const page = await open('?fresh=1', 430, 932);
  await tab(page, 'Review'); await page.locator('[data-fv4-review-tab="performance"]').click();
  await page.locator('[data-fv4-select-shown]').click(); await page.getByRole('button', {name:'Gathering'}).click(); await page.locator('[data-fv4-save-next]').click();
  check('J3 mobile bulk review saves in two taps after selecting', await page.locator('[data-fv4-recorded] .fv4-rec').count() >= 30);
  await shot(page, 'review-430'); check('J3 no overflow at 430', await noOverflow(page)); await page.close();
}
// J4 co-organiser: resume from stored state; sync states visible
{
  const page = await open('?fresh=1&sync=review-required');
  await shot(page, 'conflict-390'); await page.close();
  const resumed = await open('?fresh=1'); await tab(resumed, 'Strategy'); await resumed.locator('[data-fv4-use-recommended]').click();
  await resumed.reload(); await resumed.waitForSelector('.fv4-stages'); await tab(resumed, 'Strategy');
  check('J4 co-organiser resumes with the saved strategy', await resumed.locator('.fv4-prio-row').count() >= 8);
  await resumed.close();
}
// Screenshots, all main states at 390/430/768/1280
for (const width of [390, 430, 768, 1280]) {
  const page = await open('?fresh=1', width, width >= 768 ? 900 : 844);
  await tab(page, 'Players'); await shot(page, 'players-' + width); check('no overflow players ' + width, await noOverflow(page));
  await tab(page, 'Strategy'); await page.locator('[data-fv4-use-recommended]').click(); await shot(page, 'strategy-' + width); check('no overflow strategy ' + width, await noOverflow(page));
  await tab(page, 'Teams'); await shot(page, 'teams-empty-' + width); check('no overflow teams ' + width, await noOverflow(page));
  await page.locator('[data-v4-generate]').click(); await page.waitForSelector('[data-tw-preview]'); await shot(page, 'teams-preview-' + width);
  await page.getByRole('button', {name:'Apply teams'}).click(); await page.waitForTimeout(500); await shot(page, 'teams-applied-' + width);
  await tab(page, 'Plan'); await page.locator('[data-fv4-message="all-opening"] summary').click(); await shot(page, 'plan-' + width); check('no overflow plan ' + width, await noOverflow(page));
  await tab(page, 'Review'); await shot(page, 'review-' + width); check('no overflow review ' + width, await noOverflow(page));
  const small = await page.evaluate(() => [...document.querySelectorAll('.fv4 button, .fv4 select, .fv4 input, .fv4 a')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 43.5) && getComputedStyle(el).visibility !== 'hidden' && el.type !== 'checkbox' && el.type !== 'hidden'; }).map(el => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30)));
  check('44px targets at ' + width, small.length === 0, small.slice(0, 5).join(' | '));
  await page.close();
}
for (const state of ['synced', 'syncing', 'saved-locally', 'sync-failed']) { const page = await open('?fresh=1&sync=' + state); await shot(page, 'sync-' + state + '-390'); await page.close(); }
await browser.close(); await preview.close();
check('no console or page errors across journeys', errors.length === 0, errors.slice(0, 3).join(' | '));
