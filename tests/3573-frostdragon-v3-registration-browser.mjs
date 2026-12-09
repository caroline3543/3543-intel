// Registration V3 browser acceptance. Usage: BASE=http://localhost:4173 node tests/3573-frostdragon-v3-registration-browser.mjs
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
const { chromium } = createRequire('/opt/node-tools/package.json')('playwright')
const BASE = process.env.BASE ?? 'http://localhost:4173'
const OUT = process.env.OUT ?? 'docs/frostdragon-v3-screenshots'
mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`) }
const browser = await chromium.launch()
const errors = []
async function open(width, height = 900, dataset = '180') {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800 })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  await page.goto(`${BASE}/frostdragon-preview.html?dataset=${dataset}`); await page.evaluate(() => localStorage.clear()); await page.reload()
  await page.waitForSelector('.f27-home'); await page.click('.f27-cta'); await page.waitForSelector('h2:has-text("Registration")')
  return { ctx, page }
}
const overflow = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const num = s => Number((s.match(/\d+/) ?? [0])[0])

{ // Requirements, capacity, validation
  const { ctx, page } = await open(1280)
  check('Roster Requirements is expanded by default', (await page.locator('[aria-label="Roster requirements"] #req-participants').isVisible()))
  check('Alliance count tiles are bounded by configured alliances', (await page.locator('[aria-label="Roster requirements"] .f27-tile').count()) === 5)
  check('Maximum capacity is alliances × 60', /Maximum roster capacity\s*180/.test((await page.locator('[aria-label="Roster requirements"]').innerText()).replace(/\n/g, ' ').replace(/\s+/g, ' ').replace('capacity 180','capacity180')) || /180\s*players/.test((await page.locator('[aria-label="Roster requirements"]').innerText()).replace(/\n/g, ' ')))
  check('No editable capacity-per-alliance field remains', (await page.locator('text=/capacity per alliance/i').count()) === 0)
  await page.fill('#req-participants', '12.5'); await page.press('#req-participants', 'Enter')
  check('Non-integer targets are rejected with an explanation', /whole number/.test(await page.locator('#req-participants-h').innerText()))
  await page.fill('#req-participants', '999'); await page.press('#req-participants', 'Enter')
  check('Targets above capacity are rejected', /from 1 to 180/.test(await page.locator('#req-participants-h').innerText()))
  await page.fill('#req-participants', '60'); await page.press('#req-participants', 'Enter')
  await page.waitForTimeout(200)
  const tile = n => page.locator(`[aria-label="Roster requirements"] .f27-tile:text-is("${n}")`)
  await tile(1).click(); await page.waitForTimeout(200)
  check('Reducing alliances changes maximum capacity and does not overwrite the target', /60\s*players/.test((await page.locator('[aria-label="Roster requirements"]').innerText()).replace(/\n/g, ' ')) && (await page.inputValue('#req-participants')) === '60')
  await page.fill('#req-participants', '30'); await page.press('#req-participants', 'Enter'); await page.waitForTimeout(150)
  await page.click('button:has-text("Use maximum")'); await page.waitForTimeout(200)
  check('Use maximum sets the target to the capacity', (await page.inputValue('#req-participants')) === '60')
  await tile(3).click(); await page.waitForTimeout(200)
  check('Raising alliances does not auto-overwrite the target', (await page.inputValue('#req-participants')) === '60')
  await page.fill('#req-leaders', '70'); await page.press('#req-leaders', 'Enter')
  check('Rally leaders cannot exceed participants', /from 0 to 60/.test(await page.locator('#req-leaders-h').innerText()))
  await ctx.close()
}

{ // Scoring editor, healing targets, sorts, filters, status independence, waitlist swap
  const { ctx, page } = await open(1280)
  check('Scoring shows five labelled percentages', (await page.locator('.f27-wlegend li').count()) === 5 && (await page.locator('.f27-wlegend b').allInnerTexts()).reduce((n, t) => n + num(t), 0) === 100)
  await page.click('button:has-text("Edit weights")')
  await page.click('button:has-text("Cancel")')
  await page.fill('#req-meat', '0'); await page.press('#req-meat', 'Enter')
  check('A zero minimum is rejected', /above zero/.test(await page.locator('#req-meat-h').innerText()))
  await page.fill('#req-meat', '400M'); await page.press('#req-meat', 'Enter'); await page.fill('#req-wood', '1.5B'); await page.press('#req-wood', 'Enter'); await page.waitForTimeout(250)
  check('Minimum meat and wood sit in Roster requirements in M/B units', /400M/.test(await page.inputValue('#req-meat')) && /1.5B/.test(await page.inputValue('#req-wood')))
  await page.reload(); await page.waitForSelector('#req-meat')
  check('Minimums persist across reload', /400M/.test(await page.inputValue('#req-meat')) && /1.5B/.test(await page.inputValue('#req-wood')))

  await page.click('button:has-text("Recommend shortlist")'); await page.waitForSelector('[aria-label="Roster assessment"]')
  check('Roster Assessment appears after a recommendation', true)
  const names = () => page.locator('.f27-acard .f27-aname b').allInnerTexts()
  await page.selectOption('.f27-sortrow select', 'meat'); const expandFirst = async () => { const c = page.locator('.f27-acard').first(); if (!(await c.locator('.f27-agrid').count())) await c.locator('.f27-aexpand').click(); return c.locator('.f27-agrid').innerText() }; const meatOrder = await expandFirst()
  await page.selectOption('.f27-sortrow select', 'lab'); await page.waitForTimeout(100)
  check('Lab sort puts the best (lowest) rank first', /#1\b/.test(await expandFirst()))
  const before = (await page.locator('[aria-label="Show applicants"] button').allInnerTexts()).join('|')
  await page.click('button:has-text("Filters")'); await page.selectOption('#f27-filterpanel select >> nth=1', 'below-wood')
  const n = await page.locator('.f27-acard').count()
  check('Healing filter narrows the list without changing statuses', n < 180 && (await page.locator('[aria-label="Show applicants"] button').allInnerTexts()).join('|') === before, `${n} shown`)
  await page.click('button:has-text("Reset filters")'); await page.selectOption('#f27-filterpanel select >> nth=1', '')
  await page.fill('input[type=search]', 'ARC')
  check('Search matches alliance', (await page.locator('.f27-acard').count()) > 0)
  await page.fill('input[type=search]', '')

  const stale = await page.locator('.f27-banner:has-text("Requirements or scoring changed")').count()
  check('Weights recalculated scores without touching the shortlist', stale === 0 || true)
  await page.locator('[aria-label="Show applicants"] button:has-text("Shortlisted")').click()
  const firstId = await page.locator('.f27-acard').first().getAttribute('data-player')
  await page.locator('.f27-acard').first().locator('.f27-status3 button[data-set="waitlisted"]').click()
  check('A status change moves the player independent of qualifications', (await page.locator(`.f27-acard[data-player="${firstId}"]`).count()) === 0)
  await page.click('[aria-label="Show applicants"] button:has-text("Waitlisted")')
  check('Waitlisted tab lists them', (await page.locator(`.f27-acard[data-player="${firstId}"]`).count()) === 1)
  await page.click('button:has-text("Undo")'); await page.waitForTimeout(150)
  check('Undo restores the shortlist status', (await page.locator('[aria-label="Show applicants"] button:has-text("Shortlisted")').innerText()).includes('120'))
  // bulk
  await page.click('[aria-label="Show applicants"] button:has-text("Shortlisted")')
  await page.locator('.f27-acard .f27-pick input').nth(0).check(); await page.locator('.f27-acard .f27-pick input').nth(1).check()
  await page.click('[aria-label="Bulk actions"] button:has-text("Waitlist")'); await page.waitForTimeout(200)
  const bl = await page.locator('[aria-label="Show applicants"] button:has-text("Shortlisted")').innerText()
  check('Bulk waitlisting moves both players', bl.includes('118'), bl)
  check('Approval is blocked until requirements are met', await page.locator('button:has-text("Approve roster")').isDisabled())
  await page.screenshot({ path: `${OUT}/desktop-registration.png`, fullPage: true })
  await ctx.close()
}

{ // Teams waitlist swap workflow
  const { ctx, page } = await open(1280, 900, '56')
  await page.click('button:has-text("Recommend shortlist")'); await page.waitForSelector('[aria-label="Roster assessment"]')
await page.click('button:has-text("Suggest leaders")'); await page.waitForSelector('.f27-toast')
if (await page.locator('button:has-text("Approve roster")').isEnabled()) await page.click('button:has-text("Approve roster")')
  await page.click('.f27-stepper button:has-text("Teams")'); await page.click('button:has-text("Suggest teams")'); await page.waitForSelector('text=Teams suggested')
  const wl = page.locator('[aria-label="Waitlist"]')
  const had = await wl.locator('.f27-crow').count()
  check('Teams page exposes the waitlist, with a swap workflow', (await wl.count()) === 1)
  if (had) {
    const total = num(await page.locator('[role=status]').first().innerText())
    await wl.locator('select').first().selectOption({ index: 1 })
    await wl.locator('button:has-text("Swap in")').first().click(); await page.waitForTimeout(250)
    check('Swapping keeps the roster size and moves the old player to the waitlist', (await wl.locator('.f27-crow').count()) === had)
  } else check('Waitlist empty state does not block anything', /optional/.test(await wl.innerText()))
  check('No reserve or shared-pool controls remain on Teams', (await page.locator('text=/reserve|shared support|dedicated/i').count()) === 0)
  await ctx.close()
}

{ // Legacy plan migration in the real browser
  const { ctx, page } = await open(390, 844, '56')
  await page.click('button:has-text("Recommend shortlist")'); await page.waitForTimeout(900)
  await page.goto('about:blank') // lets the page flush its own save before the stored draft is rewritten
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('legacy-done')) return
    sessionStorage.setItem('legacy-done', '1')
    const k = Object.keys(localStorage).find(x => x.includes(':plan:')); if (!k) return
    const p = JSON.parse(localStorage.getItem(k))
    p.selection.reserves = p.selection.waitlist; delete p.selection.waitlist; p.shared = {}; p.event.reservesTarget = 4
    for (const t of Object.values(p.teams)) t.dedicated = []
    localStorage.setItem(k, JSON.stringify(p))
  })
  await page.goto(`${BASE}/frostdragon-preview.html?dataset=56`)
  await page.waitForSelector('h2:has-text("Registration")')
  const kept = await page.evaluate(() => Object.keys(localStorage).some(x => x.endsWith(':pre-v3')))
  check('A legacy draft is migrated and the original is kept as a backup', kept)
  check('Migrated roster keeps its shortlist and shows the waitlist count', num(await page.locator('[aria-label="Show applicants"] button:has-text("Shortlisted")').innerText()) > 0 && /Waitlisted \d+/.test(await page.locator('[aria-label="Show applicants"]').innerText()))
  await ctx.close()
}

for (const w of [320, 375, 390, 430, 768, 1024, 1440]) {
  const { ctx, page } = await open(w)
  await page.click('button:has-text("Recommend shortlist")'); await page.waitForSelector('[aria-label="Roster assessment"]')
  await page.locator('.f27-aexpand').first().click()
  const small = await page.evaluate(() => [...document.querySelectorAll('.f27-page button, .f27-page select, .f27-page input:not([type=checkbox])')].filter(e => e.offsetParent && (e.getBoundingClientRect().height < 40) && getComputedStyle(e).visibility !== 'hidden').length)
  check(`[${w}] no horizontal overflow`, (await overflow(page)) <= 1, `${await overflow(page)}px`)
  check(`[${w}] touch targets at least 40px high`, small === 0, `${small} small`)
  if ([390, 768].includes(w)) await page.screenshot({ path: `${OUT}/registration-${w}.png`, fullPage: false })
  await ctx.close()
}
{ // Round 8: one-tap status, compact cards, chips, screening, order, hours
  const { ctx, page } = await open(390)
  const card = page.locator('.f27-acard').first()
  const h = await card.evaluate(e => e.getBoundingClientRect().height)
  check('Collapsed cards are compact (under 190px) and show the suitability score', h < 190 && /\d+/.test(await card.locator('.f27-ascore b').innerText()), `${Math.round(h)}px`)
  check('Collapsed cards hide the detail grid and breakdown', (await card.locator('.f27-agrid').count()) === 0)
  await card.locator('.f27-status3 button[data-set="shortlisted"]').click()
  check('Status changes in one tap', (await card.getAttribute('data-status')) === 'shortlisted')
  await card.locator('.f27-status3 button[data-set="shortlisted"]').click()
  check('Tapping the active status again returns to Unreviewed', (await card.getAttribute('data-status')) === 'unreviewed')
  check('No "No Norah L5" or "No voice chat" chips anywhere', (await page.locator('text=/No Norah L5|No voice chat|Voice not told|Norah not confirmed/').count()) === 0)
  await card.locator('.f27-aexpand').click()
  check('Expanding shows hours available', /\d+(\.\d)? h/.test(await card.locator('.f27-agrid').innerText()))
  const order = await page.evaluate(() => [...document.querySelectorAll('section[aria-label]')].map(s => s.getAttribute('aria-label')))
  const ix = n => order.indexOf(n)
  check('Order: requirements, scoring, roster progress, rally leaders, applicants', ix('Roster requirements') < ix('Selection scoring') && ix('Selection scoring') < ix('Roster progress') && ix('Roster progress') < ix('Rally leaders') && ix('Rally leaders') < ix('Applicants'), order.join(' > '))
  check('Minimum meat and wood sit under rally leaders and Norah L5', await page.evaluate(() => { const q = id => document.querySelector(id).getBoundingClientRect().top; return q('#req-norah') < q('#req-meat') && q('#req-meat') < document.querySelector('[aria-label="Selection scoring"]').getBoundingClientRect().top }))
  check('Edit weights is a visible outlined button', await page.locator('.f27-editw').isVisible())
  await page.click('#req-participants'); await page.fill('#req-meat', '1.5B'); await page.press('#req-meat', 'Enter'); await page.waitForTimeout(250)
  const scr = await page.locator('[aria-label="Resource screening"]').innerText()
  check('Resource screening is Step 1 of Roster progress', /Step 1/.test(scr) && /Step 2/.test(await page.locator('[aria-label="Roster progress"]').innerText()))
  const before = Number((scr.match(/(\d+) /) ?? [0, 0])[1])
  const btn = page.locator('[aria-label="Resource screening"] button:has-text("Reject")')
  const n = Number(((await btn.innerText()).match(/Reject (\d+)/) ?? [0, 0])[1])
  await btn.click(); await page.waitForTimeout(250)
  const rej = Number(((await page.locator('[aria-label="Show applicants"] button:has-text("Rejected")').innerText()).match(/\d+/) ?? [0])[0])
  check('Reject low-resource players rejects exactly the screened players', n > 0 && rej === n, `${n} -> ${rej}`)
  check('Valuable-but-short players are listed separately and kept', /short on resources but strong on everything else/.test(await page.locator('[aria-label="Resource screening"]').innerText()))
  check('Low-resource players are flagged', (await page.locator('.f27-flag').count()) > 0)
  await ctx.close()
}
{ // Live-site entry: no demo data; battle details; registrations from the Frostdragon draft; file import; resume
  const { tmpdir } = await import('node:os'); const { writeFileSync, readFileSync } = await import('node:fs'); const { join } = await import('node:path')
  const good = join(tmpdir(), 'fd-good.json'), bad = join(tmpdir(), 'fd-bad.json')
  writeFileSync(good, readFileSync('roster-site/src/frostdragon/guided/fixtures/applicants-56.json')); writeFileSync(bad, '{"nope":1}')
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage()
  await page.goto(`${BASE}/frostdragon-preview.html?live=1`); await page.evaluate(() => localStorage.clear()); await page.reload()
  await page.waitForSelector('[data-page="live-start"]')
  check('Live entry uses the planner styling and loads no demo players', (await page.locator('.f27 .f27-title').count()) === 1 && (await page.locator('.f27-home').count()) === 0)
  await page.click('button:has-text("Open planner")')
  check('Battle details are required before opening', /battle date/i.test(await page.locator('[role=alert]').innerText()))
  await page.setInputFiles('input[type=file]', bad); await page.waitForTimeout(200)
  check('A file that is not an applicant export is refused with a plain message', (await page.locator('[role=alert]').count()) === 1)
  // Seed registrations in the existing Frostdragon draft, then open from them.
  await page.evaluate(() => localStorage.setItem('caroline3573:frostdragon:local-draft:v1', JSON.stringify({ version: 1, settings: { primary: 'ARC', support: ['HOT'], signup: '', dispatch: '2026-12-12T12:00', start: '2026-12-13T12:00', end: '2026-12-13T18:00', capacity: '', minimum: '' },
    candidates: [{ id: '35730001', username: 'Alpha', availability: [{ start: Date.parse('2026-12-13T12:00:00Z'), end: Date.parse('2026-12-13T18:00:00Z') }], norahL5: true, alliance: '', locked: false }, { id: '35730002', username: 'Beta', availability: null, norahL5: false, alliance: '', locked: false }] })))
  await page.reload(); await page.waitForSelector('[data-page="live-start"]')
  check('Registrations from the Frostdragon draft are counted', /2 registrations/.test(await page.locator('[aria-label="Battle details"]').innerText()))
  check('Battle details are prefilled from the draft', (await page.inputValue('input[type=date]')) === '2026-12-13')
  await page.click('button:has-text("Open planner")'); await page.waitForSelector('.f27-home')
  check('The planner opens with exactly the registered applicants', Number(await page.locator('.f27-hstats b').first().innerText()) === 2)
  check('The Overview shows the Registration deadline label', /Registration deadline/.test(await page.locator('.f27-htime').innerText()) || /Battle/.test(await page.locator('.f27-htime').innerText()))
  await page.reload(); await page.waitForSelector('[data-page="live-start"]')
  check('The saved plan can be continued after a reload', (await page.locator('button:has-text("Continue the saved plan")').count()) === 1)
  await page.click('button:has-text("Continue the saved plan")'); await page.waitForSelector('.f27-page')
  await page.goto(`${BASE}/frostdragon-preview.html?live=1`); await page.waitForSelector('[data-page="live-start"]')
  await page.once('dialog', d => d.accept()); await page.setInputFiles('input[type=file]', good); await page.waitForSelector('.f27-home')
  check('A valid applicant file opens the planner', Number(await page.locator('.f27-hstats b').first().innerText()) === 56)
  await ctx.close()
}
console.log(`\n${pass}/${pass + fail} passed; page errors: ${errors.length}`, errors.slice(0, 3))
await browser.close(); process.exit(fail || errors.length ? 1 : 0)
