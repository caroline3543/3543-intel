// Captures the approved reference and the real implementation at the same viewports and states, then compares measured layout tokens.
//   node tests/3573-troop-poll-visual.mjs <outputDir> <referenceDir>
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {launch, session, startServer, stamp} from './troopPoll.harness.mjs';

const [out = '/tmp/troop-poll-visual', referenceDir = '/tmp/troop-poll-reference/troop-poll-fidelity'] = process.argv.slice(2);
await mkdir(out + '/reference', {recursive: true}); await mkdir(out + '/implementation', {recursive: true});
const WIDTHS = [320, 375, 390, 430, 540, 768, 1194, 1440];
const heightFor = w => w < 540 ? 844 : w < 1194 ? 1024 : 900;
const names = ['BeeBoo', 'Jiang', 'KING', 'Saqib911', 'LADY HAZMAT', 'Nata', 'Tina', 'WIZARD', 'VanJo', 'mini Kurtis'];
const alliances = ['WAR', 'WAR', 'BAD', 'ARC', 'HOT', 'BAD', 'HOT', 'BAD', 'WAR', 'WAR'];
const sample = () => ({
  players: names.map((username, i) => ({id: 'p' + (i + 1), fid: String(820000100 + i), username, allianceTag: alliances[i], allianceRank: 'R3', membershipLastSuccessfulAt: stamp,
    troops: {infantry: 'FC6', lancer: 'FC7', marksman: 'FC8'}})),
  settings: {stateId: '3573'}, events: [], customRoles: [],
});
const STATES = ['initial', 'recording', 'conflict', 'review', 'saved'];
const metrics = {};
const server = await startServer(4295);
const browser = await launch();
const refUrl = 'file://' + referenceDir + '/index.html';

async function refMetrics(page) {
  return page.evaluate(() => {
    const m = (sel, props = []) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return {w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), font: cs.fontSize, weight: cs.fontWeight, bg: cs.backgroundColor, radius: cs.borderRadius, color: cs.color}; };
    return {title: m('h1'), section: m('h2'), panel: m('.panel'), row: m('button.person'), search: m('#search'), tier: m('select'), gold: m('button.gold'), type: m('button.grow'), overflow: document.documentElement.scrollWidth - innerWidth};
  });
}
async function implMetrics(page) {
  return page.evaluate(() => {
    const m = sel => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return {w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), font: cs.fontSize, weight: cs.fontWeight, bg: cs.backgroundColor, radius: cs.borderRadius, color: cs.color}; };
    return {title: m('.tp-title'), section: m('.tp-h'), panel: m('.tp-now'), row: m('.tp-person'), search: m('#tp-search'), tier: m('.tp-tier select'), gold: m('.tp-gold'), type: m('.tp-types button'), overflow: document.documentElement.scrollWidth - innerWidth};
  });
}
try {
  for (const width of WIDTHS) {
    const height = heightFor(width);
    // ---- reference ----
    const refPage = await browser.newPage({viewport: {width, height}, deviceScaleFactor: 1});
    for (const state of STATES) {
      await refPage.goto(refUrl + '?fixture=none'); // fixture param skips stored state
      const t = 'Infantry|Helios FC8';
      const script = {
        initial: '',
        recording: `state.entries={'${t}':[1,2,4]};state.expected={'${t}':'6'};`,
        conflict: `state.entries={'${t}':[1,2,4],'Infantry|FC8':[2]};state.page='review';`,
        review: `state.entries={'${t}':[1,2,4],'Lancer|FC8':[3]};state.page='review';`,
        saved: `state.entries={'${t}':[1,2,4]};state.page='saved';`,
      }[state];
      await refPage.evaluate(script + 'render();' + (state === 'recording' ? "document.querySelector('.sticky').scrollIntoView();" : ''));
      await refPage.screenshot({path: `${out}/reference/${width}-${state}.png`});
      if (state === 'recording') (metrics[width] ||= {}).reference = await refMetrics(refPage);
    }
    await refPage.close();
    // ---- implementation ----
    const ctl = await session(browser, server.origin, {width, height, data: sample()});
    const {page} = ctl;
    await ctl.open();
    const pick = async name => { await page.getByRole('searchbox', {name: 'Find player'}).fill(name); await page.locator('[data-player-id]').first().click(); };
    await page.screenshot({path: `${out}/implementation/${width}-initial.png`});
    await page.getByLabel('Respondents in the poll (optional)').fill('6');
    for (const n of ['BeeBoo', 'Jiang', 'Saqib911']) await pick(n);
    await page.locator('.tp-sticky').evaluate(el => el.scrollIntoView());
    await page.screenshot({path: `${out}/implementation/${width}-recording.png`});
    (metrics[width] ||= {}).implementation = await implMetrics(page);
    // conflict
    await page.getByLabel('Troop tier').selectOption('FC8'); await pick('Jiang');
    await page.getByRole('button', {name: /^Review \d+ troop update/}).click();
    await page.getByText('Resolve conflicting tiers before saving.').waitFor();
    await page.evaluate(() => document.querySelector('.troop-poll').scrollIntoView());
    await page.screenshot({path: `${out}/implementation/${width}-conflict.png`});
    await page.getByRole('button', {name: 'Keep Helios FC8'}).click();
    // review: add a lancer answer
    await page.getByRole('button', {name: 'Continue recording'}).click();
    await page.getByRole('button', {name: 'Lancer', exact: true}).click(); await page.getByLabel('Troop tier').selectOption('FC8'); await pick('KING');
    await page.getByRole('button', {name: /^Review \d+ troop update/}).click();
    await page.getByRole('region', {name: 'Review poll results'}).waitFor();
    await page.evaluate(() => document.querySelector('.troop-poll').scrollIntoView());
    await page.screenshot({path: `${out}/implementation/${width}-review.png`});
    await page.getByRole('button', {name: /^Save \d+ troop update/}).click();
    await page.getByText('Poll saved on this device').waitFor();
    await page.getByTestId('sync-status').getByText(/Synced/).waitFor({timeout: 30000});
    await page.evaluate(() => document.querySelector('.troop-poll').scrollIntoView());
    await page.screenshot({path: `${out}/implementation/${width}-saved.png`});
    assert.deepEqual(ctl.errors, []);
    await ctl.context.close();
  }
  await writeFile(out + '/metrics.json', JSON.stringify(metrics, null, 1));
  // ---- compare ----
  const px = v => parseFloat(v);
  const rows = [];
  for (const width of WIDTHS) {
    const {reference: r, implementation: i} = metrics[width];
    const check = (label, a, b, tol = 0) => rows.push({width, label, reference: a, implementation: b, ok: Math.abs(a - b) <= tol});
    check('overflow', r.overflow, i.overflow);
    check('title font', px(r.title.font), px(i.title.font));
    check('section font', px(r.section.font), px(i.section.font));
    check('row height', r.row.h, i.row.h);
    check('search height', r.search.h, i.search.h);
    check('tier select height', r.tier.h, i.tier.h);
    check('gold button height', r.gold.h, i.gold.h, 1);
    check('type button height', r.type.h, i.type.h);
    check('panel radius', px(r.panel.radius), px(i.panel.radius));
    rows.push({width, label: 'gold colour', reference: r.gold.bg, implementation: i.gold.bg, ok: r.gold.bg === i.gold.bg});
    rows.push({width, label: 'panel colour', reference: r.panel.bg, implementation: i.panel.bg, ok: r.panel.bg === i.panel.bg});
  }
  await writeFile(out + '/comparison.json', JSON.stringify(rows, null, 1));
  const bad = rows.filter(r => !r.ok);
  console.log(JSON.stringify({compared: rows.length, differences: bad}, null, 1));
} finally { await browser.close(); server.stop(); }
