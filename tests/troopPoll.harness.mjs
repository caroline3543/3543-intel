// Shared browser harness: preview server + a fake shared workspace holding the 669-player fixture.
import {spawn} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {chromium} from 'playwright';
import {fixture, fixturePlayers} from './troopPoll.fixtures.js';

export const stamp = '2026-12-06T00:00:00.000Z';
export const startServer = async port => {
  const origin = 'http://127.0.0.1:' + port;
  const proc = spawn('./node_modules/.bin/vite', ['preview', 'roster-site', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {stdio: 'ignore'});
  for (let attempt = 0; ; attempt++) { try { if ((await fetch(origin)).ok) break; } catch {} if (attempt === 79) throw Error('Preview server unavailable'); await new Promise(r => setTimeout(r, 250)); }
  return {origin, stop: () => proc.kill()};
};
export const launch = () => chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE_PATH});
export const workspaceFixture = () => ({
  players: fixturePlayers().map(p => ({...p, membershipLastSuccessfulAt: stamp})),
  settings: {stateId: '3573'}, events: [], customRoles: [],
});
export const respondents = (index = 0) => fixture.poll.answers[index].ids;

export async function session(browser, origin, {width = 390, height = 844, data = workspaceFixture(), cpu = 1, outage = false, init = null, reducedMotion = false} = {}) {
  const ctl = {state: structuredClone(data), revision: 1, writes: [], outage, errors: []};
  const context = await browser.newContext({viewport: {width, height}, hasTouch: width < 1100, isMobile: width < 600, deviceScaleFactor: 1, reducedMotion: reducedMotion ? 'reduce' : 'no-preference'});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => ctl.errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('caroline3573_preferences_v1', JSON.stringify({tutorialSeen: true})));
  if (init) await page.addInitScript(init);
  await page.route('**/api/**', async route => {
    const request = route.request(), {pathname} = new URL(request.url());
    if (pathname === '/api/session') return route.fulfill({json: {authenticated: true, role: 'leader', organiser: 'Example', draftScope: {workspace: '3573-leaders', principal: 'troop-poll-fixture'}}});
    if (pathname === '/api/workspace') {
      if (ctl.outage) return route.fulfill({status: 503, json: {code: 'storage_restricted', error: 'fixture outage'}});
      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        if (body.revision !== ctl.revision) return route.fulfill({status: 409, json: {code: 'revision_conflict', revision: ctl.revision, data: ctl.state, updatedAt: stamp}});
        ctl.state = body.encoded ? JSON.parse(gunzipSync(Buffer.from(body.encoded, 'base64')).toString('utf8')) : body.data;
        ctl.revision++; ctl.writes.push(ctl.revision);
        return route.fulfill({json: {confirmed: true, updatedAt: stamp, revision: ctl.revision}});
      }
      return route.fulfill({json: {data: ctl.state, updatedAt: stamp, revision: ctl.revision}});
    }
    if (pathname === '/api/transfers') return route.fulfill({json: {events: []}});
    if (pathname === '/api/membership-refresh') return route.fulfill({json: {refresh: null}});
    return route.fulfill({status: 503, json: {}});
  });
  await page.goto(origin);
  await page.getByText(/\d+ active players/).first().waitFor();
  const tour = page.getByRole('dialog', {name: /Load your alliances/i});
  if (await tour.isVisible()) await tour.getByRole('button', {name: 'Skip'}).click();
  if (cpu > 1) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', {rate: cpu}); }
  ctl.context = context; ctl.page = page;
  ctl.open = async () => { await page.getByRole('button', {name: 'Update troop tiers'}).click(); await page.getByRole('heading', {name: 'Update troop tiers', level: 2}).waitFor(); };
  return ctl;
}
