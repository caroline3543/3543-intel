// Members responsive layout across widths, expanded and collapsed sidebar.  node tests/3573-members-responsive-browser.mjs
import assert from 'node:assert/strict';
import {launch, session, startServer, stamp, workspaceFixture} from './troopPoll.harness.mjs';
const names = ['BeeBoo', '꧁༺Decorative Very Long Username Example༻꧂', 'Jiang', 'Helios Hero'];
const named = names.map((username, i) => ({id: 'p' + i, fid: String(830000200 + i), username, allianceTag: 'HOT', allianceRank: 'R3', furnaceLevel: 'FC6', power: 1100000000 - i * 9e7,
  membershipLastSuccessfulAt: stamp, troops: {infantry: 'Helios FC8', lancer: 'Helios FC8', marksman: i === 2 ? null : 'Helios FC8'}}));
const base = workspaceFixture();
const data = {...base, players: [...named, ...base.players.map(p => ({...p, power: 1000}))]};
const widths = [320, 375, 390, 430, 600, 768, 834, 1024, 1194, 1280, 1440];
const server = await startServer(4302), browser = await launch();
const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };
try {
  for (const width of widths) for (const state of width < 768 ? ['mobile'] : ['expanded', 'collapsed']) {
    const label = `${width} ${state}`;
    const ctl = await session(browser, server.origin, {width, height: 900, data, init: `localStorage.setItem('caroline3573_nav_collapsed','${state === 'collapsed' ? 1 : 0}')`});
    const page = ctl.page;
    await page.locator('.caroline-roster-cards > article').first().waitFor();
    await page.waitForTimeout(350);
    const m = await page.evaluate(() => {
      const r = el => el && el.getBoundingClientRect();
      const nav = r(document.querySelector('.caroline-navigation'));
      const col = document.querySelector('.caroline-roster-column'), cs = getComputedStyle(col);
      const content = col.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const cards = [...document.querySelectorAll('.caroline-roster-cards > article')];
      const firstTop = r(cards[0]).top;
      const cols = new Set(cards.slice(0, 12).map(c => Math.round(r(c).left))).size;
      const sel = r(document.querySelector('.roster-sort-select')), ctrl = r(document.querySelector('.roster-sort-control'));
      const dir = r(document.querySelector('.roster-sort-direction')), upd = r(document.querySelector('.roster-troop-poll-button'));
      const rows = new Set([ctrl.top, dir.top, upd.top].map(Math.round)).size;
      const items = [...document.querySelectorAll('.caroline-nav-items button')].map(b => {const x = r(b); return {h: x.height, w: x.width, cx: x.left + 8 + 12.5 + 11};});
      const iconCx = [...document.querySelectorAll('.caroline-navigation svg')].map(s => {const x = r(s); return x.left + x.width / 2;});
      const chips = [...document.querySelectorAll('.caroline-roster-cards > article')].slice(0, 6).flatMap(a => [...a.querySelectorAll('span,div')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden').map(e => e.textContent.slice(0, 20)));
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        navW: nav && Math.round(nav.width), navH: nav && Math.round(nav.height), vh: innerHeight,
        content: Math.round(content), cols, firstTop,
        ctrl: {l: ctrl.left, r: ctrl.right, h: ctrl.height, top: ctrl.top}, dir: {w: dir.width, h: dir.height, l: dir.left, r: dir.right}, upd: {h: upd.height, l: upd.left, r: upd.right, top: upd.top},
        rows, colR: r(col).right - parseFloat(cs.paddingRight), colL: r(col).left + parseFloat(cs.paddingLeft),
        iconCx, itemH: items.map(i => i.h), clipped: chips, selW: sel.width,
        dirRadius: getComputedStyle(document.querySelector('.roster-sort-direction')).borderRadius,
        ctrlRadius: getComputedStyle(document.querySelector('.roster-sort-control')).borderRadius,
        bottomNav: !!document.querySelector('.caroline-navigation') && getComputedStyle(document.querySelector('.caroline-navigation')).position === 'fixed',
      };
    });
    check(m.overflow <= 0, `${label}: horizontal overflow ${m.overflow}`);
    const expectCols = m.content >= 1200 ? 3 : m.content >= 640 ? 2 : 1;
    check(m.cols === expectCols, `${label}: ${m.cols} columns for content ${m.content}, expected ${expectCols}`);
    check(Math.abs(m.ctrl.h - 44) < .6 && Math.abs(m.dir.h - 44) < .6 && Math.abs(m.upd.h - 44) < .6, `${label}: control heights ${m.ctrl.h}/${m.dir.h}/${m.upd.h}`);
    check(m.dir.w === 44, `${label}: direction width ${m.dir.w}`);
    check(m.dirRadius === m.ctrlRadius && m.dirRadius !== '50%', `${label}: radius ${m.dirRadius} vs ${m.ctrlRadius}`);
    check(m.upd.r <= m.colR + 1 && m.ctrl.l >= m.colL - 1, `${label}: toolbar outside column`);
    if (width >= 430) {
      check(m.rows === 1, `${label}: toolbar spans ${m.rows} rows`);
      check(m.ctrl.r + 4 < m.dir.l && m.dir.r < m.upd.l, `${label}: toolbar controls overlap`);
      check(m.upd.r >= m.colR - 1, `${label}: empty toolbar space (update ends ${m.upd.r}, column ${m.colR})`);
    }
    if (width >= 768) {
      const expectW = state === 'collapsed' || width < 900 ? 64 : 200;
      check(m.navW === expectW, `${label}: nav width ${m.navW}, expected ${expectW}`);
      check(m.navH >= m.vh - 1, `${label}: nav height ${m.navH}`);
      check(m.itemH.every(h => h === 44), `${label}: nav item heights ${m.itemH}`);
      check(m.iconCx.every(x => Math.abs(x - 31.5) < 1), `${label}: icon centres ${m.iconCx}`);
    } else check(m.bottomNav, `${label}: mobile bottom nav missing`);
    check(m.clipped.length === 0, `${label}: clipped text ${m.clipped}`);
    await ctl.context.close();
  }
  // Persistence, auto-collapse and restore, transition timing.
  const ctl = await session(browser, server.origin, {width: 1280, height: 900, data});
  const p = ctl.page, navW = () => p.evaluate(() => Math.round(document.querySelector('.caroline-navigation').getBoundingClientRect().width));
  await p.locator('.caroline-roster-cards > article').first().waitFor();
  assert.equal(await navW(), 200);
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('[data-workspace-content]')).transitionDuration), '0.2s');
  await p.getByRole('button', {name: 'Collapse sidebar'}).click(); await p.waitForTimeout(300);
  assert.equal(await navW(), 64);
  assert.equal(await p.evaluate(() => localStorage.getItem('caroline3573_nav_collapsed')), '1');
  await p.getByRole('button', {name: 'Expand sidebar'}).click(); await p.waitForTimeout(300);
  assert.equal(await navW(), 200);
  await p.setViewportSize({width: 834, height: 900}); await p.waitForTimeout(350);
  assert.equal(await navW(), 64, 'auto-collapses when narrow');
  assert.equal(await p.evaluate(() => localStorage.getItem('caroline3573_nav_collapsed')), '0', 'auto-collapse leaves preference');
  await p.setViewportSize({width: 1280, height: 900}); await p.waitForTimeout(350);
  assert.equal(await navW(), 200, 'preferred state restored');
  // Collapsed rail: no label occupying layout, tooltip + accessible names.
  await p.getByRole('button', {name: 'Collapse sidebar'}).click(); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('.caroline-nav-items button span')].every(s => getComputedStyle(s).display === 'none')), true);
  await p.getByRole('button', {name: 'Events'}).hover();
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.caroline-nav-items button:nth-child(2)'), '::after').content), '"Events"');
  await ctl.context.close();
  const rm = await session(browser, server.origin, {width: 1280, height: 900, data, reducedMotion: 'reduce'});
  await rm.page.locator('.caroline-roster-cards > article').first().waitFor();
  assert.ok(parseFloat(await rm.page.evaluate(() => getComputedStyle(document.querySelector('[data-workspace-content]')).transitionDuration)) < 0.001, 'reduced motion removes the transition');
  await rm.context.close();
} finally { await browser.close(); server.stop(); }
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log('members responsive layout ok');
