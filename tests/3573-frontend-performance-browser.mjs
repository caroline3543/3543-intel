import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const origin = 'http://127.0.0.1:4240';
const server = spawn('./node_modules/.bin/vite', ['preview', 'roster-site', '--host', '127.0.0.1', '--port', '4240', '--strictPort'], {stdio: 'ignore'});
const alliances = ['ARC', 'HOT', 'RKG', 'WAR', 'LUN'];
const at = new Date().toISOString();
const data = {
  players: Array.from({length: 650}, (_, index) => ({
    id: String(index + 1), username: 'Fixture ' + String(650 - index).padStart(3, '0'), fid: String(35730000 + index),
    allianceTag: alliances[index % 5], membershipLastSuccessfulAt: at,
  })),
  settings: {stateId: '3573'}, events: [], customRoles: [],
};
let browser;
try {
  for (let i = 0; i < 80; i++) {
    if (await fetch(origin).then(response => response.ok).catch(() => false)) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE});
  const results = [];
  for (const width of [390, 820, 1440]) {
    const page = await browser.newPage({viewport: {width, height: 844}, reducedMotion: 'reduce'});
    page.setDefaultTimeout(8000);
    let revision = 1;
    const errors = [], reads = new Map();
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('caroline3573_preferences_v1', JSON.stringify({tutorialSeen: true}));
      window.fixtureRosterComparisons = 0;
      const localeCompare = String.prototype.localeCompare;
      String.prototype.localeCompare = function(other, ...args) {
        if (String(this).startsWith('Fixture ') && String(other).startsWith('Fixture ')) window.fixtureRosterComparisons++;
        return localeCompare.call(this, other, ...args);
      };
    });
    await page.route('**/api/**', route => {
      const request = route.request();
      const {pathname,searchParams} = new URL(request.url());
      reads.set(pathname, (reads.get(pathname) || 0) + 1);
      if (pathname === '/api/session') return route.fulfill({json: {authenticated: true, role: 'leader', organiser: 'Fixture leader', playerId: '1'}});
      if (pathname === '/api/workspace') {
        if (request.method() !== 'GET') throw Error('Unexpected shared write during the performance fixture');
        return route.fulfill({json: Number(searchParams.get('revision')) === revision ?
          {unchanged: true, revision} : {data, revision, updatedAt: at}});
      }
      if (pathname === '/api/membership-refresh') return route.fulfill({json: {refresh: null}});
      if (pathname === '/api/transfers') return route.fulfill({json: {events: []}});
      return route.fulfill({status: 503, json: {error: 'Fixture unavailable'}});
    });
    await page.goto(origin);
    await page.getByText('650 active players', {exact: true}).waitFor();
    const nav = page.getByRole('navigation', {name: 'Main navigation'});
    const filter = page.getByRole('group', {name: 'Filter by alliance'}).getByRole('button', {name: /^HOT/});
    await filter.click();
    assert.equal(await filter.getAttribute('aria-pressed'), 'true');
    await page.evaluate(() => {
      const original = window.fetch.bind(window);
      window.fixtureRefreshCalls = 0;
      window.fixtureRosterComparisons = 0;
      window.fixtureRefreshStarted = performance.now();
      window.fetch = (url, options) => {
        if (url !== '/api/priority-roster-refresh') return original(url, options);
        window.fixtureRefreshCalls++;
        const encoder = new TextEncoder();
        return Promise.resolve(new Response(new ReadableStream({start(controller) {
          const send = event => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
          window.fixtureAlliance = tag => send({type: 'alliance', tag, verified: true});
          window.fixtureFinish = tags => {
            send({type: 'result', status: 200, data: {succeeded: tags, found: 650, missing: 0, queued: 0}});
            controller.close();
          };
        }}), {headers: {'Content-Type': 'application/x-ndjson'}}));
      };
    });
    const refresh = page.getByRole('button', {name: 'Refresh player data from Members'});
    await refresh.evaluate(button => {button.click(); button.click();});
    const status = page.getByRole('status').filter({hasText: /Checking player data/});
    await status.waitFor();
    const feedbackMs = await page.evaluate(() => performance.now() - window.fixtureRefreshStarted);
    for (const [index, tag] of alliances.entries()) {
      await page.evaluate(tag => window.fixtureAlliance(tag), tag);
      await status.filter({hasText: new RegExp((index + 1) + ' of 5')}).waitFor();
    }
    const comparisons = await page.evaluate(() => window.fixtureRosterComparisons);
    await page.getByRole('button', {name: 'More workspace actions'}).click();
    const workspace = page.getByRole('dialog', {name: 'Workspace'});
    await workspace.getByRole('button', {name: 'Refreshing player data…'}).waitFor();
    assert.equal(await workspace.getByRole('button', {name: 'Refreshing player data…'}).isDisabled(), true);
    await workspace.getByRole('button', {name: 'Close Workspace'}).click();
    await page.evaluate(() => window.scrollTo(0, 450));
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await nav.getByRole('button', {name: 'Compare', exact: true}).click();
    await nav.getByRole('button', {name: 'Members', exact: true}).click();
    await filter.waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const preserved = await filter.getAttribute('aria-pressed') === 'true';
    const scrollAfter = await page.evaluate(() => window.scrollY);
    assert.equal(await page.evaluate(() => window.fixtureRefreshCalls), 1);
    revision++;
    await page.evaluate(tags => window.fixtureFinish(tags), alliances);
    await page.getByRole('status').filter({hasText: /5 of 5 alliance lists refreshed/}).waitFor();
    if (!process.env.PERF_BASELINE) {
      assert.equal(comparisons, 0, 'in-flight refresh progress should not re-sort the same roster');
      assert.ok(preserved, 'alliance filter should survive navigation');
      assert.ok(Math.abs(scrollAfter - scrollBefore) < 10, 'roster scroll should survive navigation');
      const search=page.getByRole('combobox',{name:'Search roster'});
      await search.fill('Fixture 009');
      await page.getByRole('option',{name:/Fixture 009/}).waitFor();
      await nav.getByRole('button',{name:'Changes',exact:true}).click();
      await nav.getByRole('button',{name:'Members',exact:true}).click();
      assert.equal(await search.inputValue(),'Fixture 009');
      assert.equal(await filter.getAttribute('aria-pressed'),'true');
    }
    assert.deepEqual(errors, []);
    results.push({width, comparisons, feedbackMs: Math.round(feedbackMs), refreshRequests: 1,
      workspaceReads: reads.get('/api/workspace'), preserved, scrollBefore, scrollAfter});
    await page.close();
  }
  console.log(JSON.stringify(results));
} finally {
  await browser?.close();
  server.kill();
}
