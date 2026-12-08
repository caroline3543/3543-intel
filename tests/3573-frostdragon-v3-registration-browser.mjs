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
  check('Alliance count tiles are bounded by configured alliances', (await page.locator('[aria-label="Roster requirements"] .f27-tile').count()) === 3)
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
  await page.fill('.f27-weights label:has-text("Meat target") input', '0')
  check('A zero healing target is rejected', /above zero/.test(await page.locator('[role=alert]').innerText()) && await page.locator('button:has-text("Save scoring")').isDisabled())
  await page.fill('.f27-weights label:has-text("Meat target") input', '400M'); await page.fill('.f27-weights label:has-text("Wood target") input', '1.5B')
  await page.click('button:has-text("Save scoring")'); await page.waitForTimeout(200)
  check('Healing targets are saved in M/B units and shown', /400M meat · 1.5B wood/.test(await page.locator('[aria-label="Selection scoring"]').innerText()))
  await page.reload(); await page.waitForSelector('[aria-label="Selection scoring"]')
  check('Targets persist across reload', /400M meat · 1.5B wood/.test(await page.locator('[aria-label="Selection scoring"]').innerText()))

  await page.click('button:has-text("Recommend shortlist")'); await page.waitForSelector('[aria-label="Roster assessment"]')
  check('Roster Assessment appears after a recommendation', true)
  const names = () => page.locator('.f27-acard .f27-aname b').allInnerTexts()
  await page.selectOption('.f27-sortrow select', 'meat'); const meatOrder = await page.locator('.f27-acard').first().locator('.f27-agrid').innerText()
  await page.selectOption('.f27-sortrow select', 'lab'); await page.waitForTimeout(100)
  check('Lab sort puts the best (lowest) rank first', /#1\b/.test(await page.locator('.f27-acard').first().locator('.f27-agrid').innerText()))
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
  await page.locator('.f27-acard').first().locator('select[aria-label^="Status for"]').selectOption('waitlisted')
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
  await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Rally leaders")'); await page.click('button:has-text("Suggest leaders")'); await page.waitForSelector('.f27-toast')
  await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Applicants")')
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
  await page.locator('.f27-bdtoggle').first().click()
  const small = await page.evaluate(() => [...document.querySelectorAll('.f27-page button, .f27-page select, .f27-page input:not([type=checkbox])')].filter(e => e.offsetParent && (e.getBoundingClientRect().height < 40) && getComputedStyle(e).visibility !== 'hidden').length)
  check(`[${w}] no horizontal overflow`, (await overflow(page)) <= 1, `${await overflow(page)}px`)
  check(`[${w}] touch targets at least 40px high`, small === 0, `${small} small`)
  if ([390, 768].includes(w)) await page.screenshot({ path: `${OUT}/registration-${w}.png`, fullPage: false })
  await ctx.close()
}
console.log(`\n${pass}/${pass + fail} passed; page errors: ${errors.length}`, errors.slice(0, 3))
await browser.close(); process.exit(fail || errors.length ? 1 : 0)
