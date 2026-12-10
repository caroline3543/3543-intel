import assert from 'node:assert/strict';
import {launch, respondents, session, startServer, workspaceFixture} from './troopPoll.harness.mjs';
import {fixture} from './troopPoll.fixtures.js';

const server = await startServer(4293);
const browser = await launch();
const ids = respondents(0);
const fidOf = id => String(820000000 + Number(id.split('-')[1]));
const stats = {};
const workspace = page => page.locator('.troop-poll');
const search = page => page.getByRole('searchbox', {name: 'Find player'});
const recordFid = async (page, id) => { await search(page).fill(fidOf(id)); await search(page).press('Enter'); };
const count = page => page.getByTestId('answer-count').innerText();
const players = ctl => new Map(ctl.state.players.map(p => [p.id, p]));
async function waitSaved(ctl, writes) { await ctl.page.waitForFunction(() => true); for (let i = 0; i < 80 && ctl.writes.length <= writes; i++) await new Promise(r => setTimeout(r, 250)); }
const openFilters = async page => { const d = page.locator('.tp-filters'); if (!(await d.evaluate(el => el.open))) await d.locator('summary').click(); };
const passes = [];
const step = async (name, fn) => { await fn(); passes.push(name); };

try {
  // ---------- entry point and core recording ----------
  {
    const ctl = await session(browser, server.origin, {width: 390, height: 844});
    const {page} = ctl;
    const entry = page.getByRole('button', {name: 'Update troop tiers'});
    await entry.waitFor();
    await step('entry point is visible on Members without opening Options', async () => {
      assert.equal(await page.getByRole('button', {name: /^☷ Options/}).getAttribute('aria-expanded'), 'false');
      assert.ok(await entry.isVisible());
      assert.ok((await entry.boundingBox()).height >= 44);
    });
    await ctl.open();
    await step('record by search, auto-clear and retained focus', async () => {
      await search(page).fill('decorative');
      assert.equal(await page.locator('[data-player-id]').count(), 1, 'decorations are ignored by search');
      await search(page).press('Enter');
      assert.equal(await search(page).inputValue(), '', 'search clears after selection');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'tp-search', 'focus stays in the search box');
      assert.match(await count(page), /^1/);
    });
    await step('tapping a row records it and refocuses search', async () => {
      await search(page).fill('Player 005');
      await page.locator('[data-player-id="fixture-0005"]').click();
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'tp-search');
      assert.match(await count(page), /^2/);
      await search(page).fill('Player 005');
      assert.equal(await page.locator('[data-player-id="fixture-0005"]').getAttribute('aria-pressed'), 'true');
    });
    await step('duplicate usernames are distinct players needing an explicit tap', async () => {
      await search(page).fill('duplicate');
      const rows = page.locator('[data-player-id]');
      assert.equal(await rows.count(), 2);
      const text = await rows.allInnerTexts();
      assert.ok(text.every(t => /Duplicate name · ID 8200000\d+/.test(t)), text.join('|'));
      await search(page).press('Enter');
      assert.equal(await rows.count(), 2, 'Enter does not guess between two players');
      await page.locator('[data-player-id="fixture-0002"]').click();
      assert.equal(await search(page).inputValue(), '', 'search cleared');
      await search(page).fill('duplicate');
      assert.equal(await page.locator('[data-player-id="fixture-0002"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('[data-player-id="fixture-0003"]').getAttribute('aria-pressed'), 'false');
    });
    await step('previous usernames are matched and labelled', async () => {
      await search(page).fill('oldname');
      const row = page.locator('[data-player-id="fixture-0004"]');
      assert.match(await row.innerText(), /Matched a previous name/);
      await search(page).fill('');
    });
    await step('alliance filters show live membership counts and filter the list', async () => {
      await openFilters(page);
      const chips = await page.getByRole('group', {name: 'Filter by alliance'}).getByRole('button').allInnerTexts();
      assert.deepEqual(chips, ['All · 669', 'ARC · 133', 'HOT · 134', 'BAD · 134', 'WAR · 134', 'LUN · 134']);
      await page.getByRole('button', {name: 'ARC · 133'}).click();
      assert.ok((await page.locator('[data-player-id]').allInnerTexts()).every(t => /ARC/.test(t)));
      await page.getByRole('button', {name: 'All · 669'}).click();
    });
    await step('hide recorded respondents', async () => {
      await openFilters(page);
      const before = await page.locator('[data-player-id]').count();
      await page.getByLabel('Hide recorded respondents').check();
      const after = await page.locator('[data-player-id]').count();
      assert.ok(after < before || before === 100, before + ' -> ' + after);
      assert.equal(await page.locator('[data-player-id="fixture-0005"]').count(), 0);
      await page.getByLabel('Hide recorded respondents').uncheck();
    });
    await step('undo and redo', async () => {
      const before = await count(page);
      await page.getByRole('button', {name: 'Undo', exact: true}).click();
      assert.notEqual(await count(page), before);
      await page.getByRole('button', {name: 'Redo', exact: true}).click();
      assert.equal(await count(page), before);
    });
    await step('each answer keeps independent progress and expected count', async () => {
      await page.getByLabel('Respondents in the poll (optional)').fill('5');
      assert.match(await count(page), /\/ 5/);
      await page.getByRole('button', {name: 'Lancer', exact: true}).click();
      assert.match(await page.getByTestId('current-answer').innerText(), /Helios FC8 Lancer/);
      assert.match(await count(page), /^0/);
      assert.equal(await page.getByLabel('Respondents in the poll (optional)').inputValue(), '');
      await recordFid(page, 'fixture-0005');
      await page.getByLabel('Respondents in the poll (optional)').fill('1');
      assert.match(await count(page), /Count matches/);
      await page.getByRole('button', {name: 'Infantry', exact: true}).click();
      assert.match(await count(page), /3 \/ 5/);
      const list = await page.locator('.tp-answer').allInnerTexts();
      assert.ok(list.some(t => /Helios FC8 Infantry/.test(t) && /3 \/ 5 · In progress/.test(t)), list.join('|'));
      assert.ok(list.some(t => /Helios FC8 Lancer/.test(t) && /1 \/ 1 · Count matched/.test(t)), list.join('|'));
      await page.locator('.tp-answer', {hasText: 'Lancer'}).click();
      assert.match(await page.getByTestId('current-answer').innerText(), /Lancer/);
    });
    assert.deepEqual(ctl.errors, []);
    await ctl.context.close();
  }

  // ---------- conflicts, review, downgrades, save, verified sync ----------
  {
    const original = workspaceFixture();
    const ctl = await session(browser, server.origin, {width: 390, height: 844, data: original});
    const {page} = ctl;
    await ctl.open();
    await recordFid(page, 'fixture-0001');
    await recordFid(page, 'fixture-0005');
    await page.getByLabel('Troop tier').selectOption('FC6');
    await step('conflicting tiers for one player and troop type are flagged, not replaced', async () => {
      await search(page).fill('decorative');
      assert.match(await page.locator('[data-player-id="fixture-0001"]').innerText(), /Also recorded as Helios FC8 Infantry/);
      await search(page).press('Enter');
      await page.getByLabel('Troop tier').selectOption('Helios FC8');
      await search(page).fill('decorative');
      assert.equal(await page.locator('[data-player-id="fixture-0001"]').getAttribute('aria-pressed'), 'true', 'original answer kept');
      await search(page).fill('');
    });
    await page.getByLabel('Troop tier').selectOption('FC5');
    await recordFid(page, 'fixture-0006'); // FC7 -> FC5 is a downgrade
    await page.getByRole('button', {name: /^Review 4 troop updates/}).click();
    const review = page.getByRole('region', {name: 'Review poll results'});
    await step('review blocks saving while conflicts are unresolved', async () => {
      await review.getByText('Resolve conflicting tiers before saving.').waitFor();
      assert.equal(await page.getByRole('button', {name: /^Save/}).isDisabled(), true);
      assert.match(await review.innerText(), /Conflicting responses · 1/);
      assert.match(await review.innerText(), /Infantry recorded as Helios FC8 and FC6/);
    });
    // the conflict above used FC6; resolve to Helios FC8
    await review.getByRole('button', {name: 'Keep Helios FC8'}).click();
    await step('review shows previous and proposed tiers, downgrades held back, nonrespondents unchanged', async () => {
      const text = await review.innerText();
      assert.match(await page.getByTestId('review-summary').innerText(), /3 players affected · 3 troop fields to update/);
      assert.match(text, /FC7\s*→\s*Helios FC8/);
      assert.match(text, /Potential downgrades · 1/);
      assert.match(text, /FC7\s*→\s*FC5/);
      assert.match(text, /not treated as a negative answer/);
      assert.equal(await page.getByRole('button', {name: 'Save 2 troop updates'}).isEnabled(), true, 'downgrade is held back by default');
      await review.getByRole('checkbox', {name: /Apply this lower tier/}).check();
      assert.equal(await page.getByRole('button', {name: 'Save 3 troop updates'}).isEnabled(), true);
      await review.getByRole('checkbox', {name: /Apply this lower tier/}).uncheck();
    });
    await step('back from review preserves the draft', async () => {
      await page.getByRole('button', {name: 'Continue recording'}).click();
      assert.match(await page.locator('.tp-metrics').innerText(), /3\s*Unique players recorded/);
      await page.getByRole('button', {name: /^Review 3 troop updates/}).click();
    });
    await step('save applies only confirmed fields, saves locally and syncs only after verification', async () => {
      await page.getByRole('button', {name: 'Save 2 troop updates'}).click();
      await page.getByText('Poll saved on this device').waitFor();
      await page.getByTestId('sync-status').getByText(/Synced: the shared workspace has confirmed/).waitFor({timeout: 30000});
      const after = players(ctl);
      assert.equal(after.get('fixture-0001').troops.infantry, 'Helios FC8');
      assert.equal(after.get('fixture-0005').troops.infantry, 'Helios FC8');
      assert.equal(after.get('fixture-0006').troops.infantry, 'FC7', 'held-back downgrade untouched');
      for (const p of original.players) if (!['fixture-0001', 'fixture-0005'].includes(p.id)) assert.deepEqual(after.get(p.id), p, 'nonrespondent ' + p.id + ' preserved');
      const changed = after.get('fixture-0005');
      assert.equal(changed.username, original.players[4].username);
      assert.equal(changed.troops.lancer, 'FC8');
      assert.ok(changed.troopTiersChangedAt);
    });
    assert.deepEqual(ctl.errors, []);
    await ctl.context.close();
  }

  // ---------- failed synchronisation ----------
  {
    const ctl = await session(browser, server.origin, {width: 390, height: 844});
    const {page} = ctl;
    await ctl.open();
    await recordFid(page, 'fixture-0005');
    ctl.outage = true; // the shared service goes away mid-session
    await page.getByRole('button', {name: /^Review 1 troop update/}).click();
    await page.getByRole('button', {name: 'Save 1 troop update'}).click();
    await step('failed sync keeps a recoverable local save and never claims success', async () => {
      await page.getByText('Poll saved on this device').waitFor();
      await page.getByTestId('sync-status').getByText(/Not synced yet/).waitFor({timeout: 30000});
      assert.equal(await page.getByText(/Synced: the shared workspace/).count(), 0);
      assert.equal(ctl.state.players.find(p => p.id === 'fixture-0005').troops.infantry, 'FC7', 'server not changed during outage');
      ctl.outage = false;
      await page.getByRole('button', {name: 'Check sync again'}).click();
      await page.getByTestId('sync-status').getByText(/Synced: the shared workspace has confirmed/).waitFor({timeout: 30000});
      assert.equal(ctl.state.players.find(p => p.id === 'fixture-0005').troops.infantry, 'Helios FC8');
    });
    await ctl.context.close();
  }

  // ---------- concurrent edits by another organiser ----------
  {
    const ctl = await session(browser, server.origin, {width: 390, height: 844});
    const {page} = ctl;
    await ctl.open();
    await recordFid(page, 'fixture-0005');
    await recordFid(page, 'fixture-0006');
    await page.getByRole('button', {name: /^Review 2 troop updates/}).click();
    await page.getByTestId('review-summary').getByText(/2 players affected/).waitFor();
    // another organiser sets 0006 to the same value, changes 0005 differently and edits an unrelated player
    const state = structuredClone(ctl.state);
    state.players.find(p => p.id === 'fixture-0006').troops.infantry = 'Helios FC8';
    state.players.find(p => p.id === 'fixture-0005').troops.infantry = 'Helios FC7';
    state.players.find(p => p.id === 'fixture-0010').troops.marksman = 'FC8';
    ctl.state = state; ctl.revision++;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await step('concurrent changes are reconciled before commit and never lost', async () => {
      await page.getByTestId('review-summary').getByText(/1 player affected · 1 troop field to update · 1 already correct/).waitFor({timeout: 20000});
      assert.match(await page.getByRole('region', {name: 'Review poll results'}).innerText(), /Helios FC7\s*→\s*Helios FC8/, 'previous value reflects the other organiser');
      await page.getByRole('button', {name: 'Save 1 troop update'}).click();
      await page.getByText('Poll saved on this device').waitFor();
      await page.getByTestId('sync-status').getByText(/Synced: the shared workspace has confirmed/).waitFor({timeout: 30000});
      const after = players(ctl);
      assert.equal(after.get('fixture-0005').troops.infantry, 'Helios FC8');
      assert.equal(after.get('fixture-0006').troops.infantry, 'Helios FC8');
      assert.equal(after.get('fixture-0010').troops.marksman, 'FC8', 'the other organiser’s unrelated edit survives');
    });
    await ctl.context.close();
  }

  // ---------- interrupted session, offline restore, 300 respondents, performance ----------
  for (const cpu of [1, 4]) {
    const ctl = await session(browser, server.origin, {width: 390, height: 844, cpu});
    const {page} = ctl;
    await ctl.open();
    await page.getByLabel('Respondents in the poll (optional)').fill('300');
    await openFilters(page);
    const expandAll = async () => { for (let i = 0; i < 8; i++) { const more = page.locator('.tp-more'); if (!(await more.count())) break; await more.click(); } };
    await expandAll();
    assert.equal(await page.locator('[data-player-id]').count(), 669);
    const clickIds = (list) => page.evaluate(async list => {
      const times = [];
      for (const id of list) {
        const button = document.querySelector('[data-player-id="' + id + '"]');
        const start = performance.now();
        button.click();
        await new Promise(r => requestAnimationFrame(() => r()));
        times.push(performance.now() - start);
        // the list shrinks back to 100 rows after the search clears; re-expand as the organiser would
        for (let i = 0; i < 8 && !document.querySelector('[data-player-id="' + (list[list.indexOf(id) + 1] || id) + '"]'); i++) {
          const more = document.querySelector('.tp-more'); if (!more) break; more.click(); await new Promise(r => requestAnimationFrame(() => r()));
        }
      }
      return times;
    }, list);
    const first = ids.slice(0, 150);
    const times = await clickIds(first);
    await step('rapid selection of 150 respondents (cpu x' + cpu + ')', async () => { assert.match(await count(page), /^150 \/ 300/); });
    if (cpu === 1) {
      await step('interrupted session restores the draft while the shared service is down', async () => {
        ctl.outage = true;
        await page.reload();
        await page.getByText(/\d+ active players/).first().waitFor({timeout: 30000});
        await ctl.open();
        await page.getByText(/Restored your unfinished poll/).waitFor();
        assert.match(await count(page), /^150 \/ 300/);
        await page.getByRole('button', {name: 'Keep'}).click();
        ctl.outage = false;
        await openFilters(page);
      });
      await expandAll();
    }
    const rest = ids.slice(150);
    const times2 = await clickIds(rest);
    const all = [...times, ...times2].sort((a, b) => a - b);
    stats['select cpu x' + cpu] = {taps: all.length, p50: +all[Math.floor(all.length * .5)].toFixed(1), p95: +all[Math.floor(all.length * .95)].toFixed(1), max: +all[all.length - 1].toFixed(1)};
    await step('300 respondents recorded with a matching count (cpu x' + cpu + ')', async () => {
      assert.match(await count(page), /^300 \/ 300\s*Count matches/);
      assert.match(await page.locator('.tp-metrics').innerText(), /300\s*Unique players recorded/);
    });
    // search latency
    const searchTimes = [];
    for (const q of ['dec', 'player 4', 'player 45', 'dupl', 'old']) {
      const t = await page.evaluate(async q => {
        const input = document.querySelector('#tp-search');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        const start = performance.now();
        setter.call(input, q); input.dispatchEvent(new Event('input', {bubbles: true}));
        await new Promise(r => requestAnimationFrame(() => r()));
        return performance.now() - start;
      }, q);
      searchTimes.push(t);
    }
    searchTimes.sort((a, b) => a - b);
    stats['search cpu x' + cpu] = {queries: searchTimes.length, median: +searchTimes[2].toFixed(1), max: +searchTimes[4].toFixed(1)};
    if (cpu === 1) {
      await search(page).fill('');
      await page.getByRole('button', {name: /^Review 300 troop updates/}).click();
      await step('300 respondents reviewed and saved; the other 369 players are untouched', async () => {
        await page.getByTestId('review-summary').getByText(/300 players affected · 300 troop fields to update/).waitFor();
        await page.getByRole('button', {name: 'Save 300 troop updates'}).click();
        await page.getByText('Poll saved on this device').waitFor();
        await page.getByTestId('sync-status').getByText(/Synced: the shared workspace/).waitFor({timeout: 40000});
        const original = workspaceFixture(), set = new Set(ids), after = players(ctl);
        let changed = 0;
        for (const p of original.players) {
          if (set.has(p.id)) { assert.equal(after.get(p.id).troops.infantry, 'Helios FC8'); changed++; }
          else assert.deepEqual(after.get(p.id), p);
        }
        assert.equal(changed, 300);
        assert.equal(await page.evaluate(() => localStorage.getItem('3573:troop-poll-draft:v1')), null, 'draft cleared after a complete save');
      });
    }
    assert.deepEqual(ctl.errors, []);
    await ctl.context.close();
  }

  // ---------- responsive layout, touch targets, sticky controls, on-screen keyboard ----------
  for (const width of [320, 375, 390, 430, 540, 768, 1194, 1440]) {
    const height = width < 540 ? 844 : width < 1194 ? 1024 : 900;
    const ctl = await session(browser, server.origin, {width, height});
    const {page} = ctl;
    await ctl.open();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const targets = () => page.locator('.troop-poll').evaluate(root => [...root.querySelectorAll('button, select, input:not([type=checkbox])')].filter(el => el.offsetParent !== null).map(el => ({name: (el.textContent || el.getAttribute('aria-label') || el.id).trim().slice(0, 30), h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width})).filter(t => t.h < 43.5));
    const labelsOk = () => page.locator('.troop-poll .tp-check').evaluateAll(list => list.filter(el => el.offsetParent !== null && el.getBoundingClientRect().height < 43.5).length);
    await page.getByLabel('Respondents in the poll (optional)').fill('4');
    for (const id of ids.slice(0, 4)) await recordFid(page, id);
    await step('no horizontal overflow or small touch targets while recording at ' + width, async () => {
      assert.equal(await overflow(), 0, 'overflow at ' + width);
      assert.deepEqual(await targets(), [], 'touch targets at ' + width);
      await openFilters(page);
      assert.equal(await labelsOk(), 0);
      assert.equal(await overflow(), 0);
    });
    await step('search and answer stay reachable and clear of the navigation at ' + width, async () => {
      await page.evaluate(() => window.scrollBy(0, 1400));
      const head = await page.locator('.tp-sticky').boundingBox();
      assert.ok(head.y >= -1 && head.y <= 12, 'sticky controls pinned to the top: ' + head.y);
      assert.ok((await search(page).boundingBox()).y < 400);
      const gold = await page.locator('.tp-bottom').boundingBox();
      if (width < 768) {
        const nav = await page.getByRole('navigation', {name: 'Main navigation'}).boundingBox();
        assert.ok(gold.y + gold.height <= nav.y + 1, 'gold action sits above the bottom navigation');
      } else assert.ok(gold.y + gold.height <= height + 1);
      assert.ok((await page.locator('.tp-gold').boundingBox()).height >= 44);
    });
    if (width <= 430) {
      await step('with the on-screen keyboard open, search, answer and review action stay visible at ' + width, async () => {
        await page.setViewportSize({width, height: 360});
        await search(page).fill('player 4');
        await page.evaluate(() => window.scrollBy(0, 300));
        const box = await search(page).boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= 360, 'search visible in a 360px-high viewport');
        const sub = await page.locator('.tp-sticky small').first().boundingBox();
        assert.ok(sub.y >= 0 && sub.y < 360, 'current answer indicator visible');
        assert.equal(await overflow(), 0);
        await page.setViewportSize({width, height});
      });
    }
    await page.getByRole('button', {name: /^Review 4 troop updates/}).click();
    await page.getByRole('region', {name: 'Review poll results'}).waitFor();
    await step('review has no overflow and 44px targets at ' + width, async () => {
      assert.equal(await overflow(), 0);
      assert.deepEqual(await targets(), []);
      await page.getByRole('button', {name: /^Save 4 troop update/}).click();
      await page.getByText('Poll saved on this device').waitFor();
      assert.equal(await overflow(), 0);
      assert.deepEqual(await targets(), []);
    });
    assert.deepEqual(ctl.errors, []);
    await ctl.context.close();
  }
  console.log('PERFORMANCE ' + JSON.stringify(stats));
  console.log('PASS ' + passes.length + ' steps: ' + passes.join('; '));
} finally { await browser.close(); server.stop(); }
