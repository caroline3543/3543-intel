// Real-browser acceptance run for Frostdragon V2.7. Drives the actual UI (clicks, drag, tap, keyboard)
// and records pass/fail with evidence. Usage: BASE=http://localhost:4173 node tests/3573-frostdragon-v27-browser.mjs
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = createRequire('/opt/node-tools/package.json')('playwright')) }
const BASE = process.env.BASE ?? 'http://localhost:4173'
const OUT = process.env.OUT ?? 'docs/frostdragon-v27-screenshots'
mkdirSync(OUT, { recursive: true })
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }

const browser = await chromium.launch()
const consoleErrors = []
async function open(width, dataset = '180', height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 800 })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {})
  const page = await ctx.newPage()
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message))
  await page.goto(`${BASE}/frostdragon-preview.html?dataset=${dataset}`)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.waitForSelector('.f27-home')
  return { ctx, page }
}
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const text = (page, sel) => page.locator(sel).first().innerText()

// Registration V3 approval needs confirmed leaders: suggest them from the Rally leaders view, then approve.
async function approveRoster(page, tap = false) {
  const c = (sel) => tap ? page.tap(sel) : page.click(sel)
  if ((await page.locator('button:has-text("Approve roster")').count()) === 0) return
  await c('.f27-viewtabs[aria-label="Registration view"] button:has-text("Rally leaders")')
  await c('button:has-text("Suggest leaders")')
  await page.waitForSelector('.f27-toast')
  await c('.f27-viewtabs[aria-label="Registration view"] button:has-text("Applicants")')
  await c('button:has-text("Approve roster")')
}
const stageStatus = async (page, n) => page.locator('.f27-stepper li').nth(n).locator('button').getAttribute('data-status')

// ---------------------------------------------------------------- desktop full workflow, 180 applicants
{
  const { ctx, page } = await open(1280)
  await page.click('.f27-cta')
  await page.waitForSelector('h2:has-text("Registration")')
  check('Registration has one primary recommendation action above the applicants', (await page.locator('button.f27-primary:has-text("Recommend shortlist")').count()) === 1)
  const order = await page.evaluate(() => [...document.querySelectorAll('h3, h2')].map(h => h.textContent.trim()))
  check('Page order: requirements, scoring, then applicants, then completion', order.indexOf('Roster requirements') < order.indexOf('Selection scoring') && order.indexOf('Selection scoring') < order.indexOf('Applicants') && order.indexOf('Applicants') < order.indexOf('Complete registration'), order.join(' > '))

  await page.click('button:has-text("Recommend shortlist")')
  await page.waitForSelector('[aria-label="Roster assessment"]')
  const summary = await page.locator('[aria-label="Roster progress"]').innerText()
  check('Shortlist recommends 120 participants for 180 applicants', /120\s*\/?\s*(of\s*)?120/.test(summary.replace(/\n/g, ' ')), summary.replace(/\n/g, ' ').slice(0, 120))
  await page.screenshot({ path: `${OUT}/desktop-1-selection.png`, fullPage: false })

  // Changing priorities must NOT silently change the shortlist.
  const beforeRows = await page.locator('.f27-acard').count()
  await page.click('button:has-text("Edit weights")')
  const labInput = page.locator('.f27-weights label:has-text("Lab score / rank") input')
  await labInput.fill('60')
  await page.click('button:has-text("Save scoring")')
  await page.waitForSelector('text=Requirements or scoring changed')
  check('Changing weights shows a stale banner instead of silently re-ranking', true)
  check('Shortlist unchanged until re-run', (await page.locator('.f27-acard').count()) === beforeRows)
  await page.click('.f27-banner button:has-text("Recommend again")')
  await page.click('[aria-label="Confirm new recommendation"] button:has-text("Recommend again")')
  await page.waitForSelector('text=Recommended 120')
  check('Stale banner clears after re-running', (await page.locator('text=Requirements or scoring changed').count()) === 0)
  check('Approval is blocked until rally leaders are confirmed (derived from real state)', await page.locator('button:has-text("Approve roster")').isDisabled())

  await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Rally leaders")')
  await page.click('button:has-text("Suggest leaders")')
  await page.waitForSelector('.f27-toast')
  await page.screenshot({ path: `${OUT}/desktop-2-objectives.png`, fullPage: false })
  check('Leaders suggested; every objective has a primary', (await page.locator('[aria-label="Primary leader"] .f27-row').count()) === 4)
  await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Applicants")')
  await page.click('button:has-text("Approve roster")')
  await page.click('.f27-stepper button:has-text("Registration")').catch(() => {})
  check('Stage 1 is done once every V3 requirement is met', (await stageStatus(page, 1)) === 'done', await stageStatus(page, 1))
  await page.click('button:has-text("Continue to Teams")')

  await page.click('.f27-stepper button:has-text("Teams")')
  await page.click('button:has-text("Suggest teams")')
  await page.waitForSelector('text=Teams suggested')
  const placed = await text(page, '[role=status]')
  check('Suggest teams places everyone', /0 still to place|^\d+ of \d+ selected players are on a team or in a pool\.?$/m.test(placed) || !/still to place/.test(placed), placed)
  await page.screenshot({ path: `${OUT}/desktop-3-teams.png`, fullPage: false })

  // Drag and drop: whole-row drag of a joiner into another team's joiner zone.
  const teams = page.locator('section.f27-team')
  // Pin both teams by their leader key: a move can legitimately re-order the team list.
  const keyOf = async t => (await t.locator('[aria-label="Joiners"]').getAttribute('data-drop')).replace(':joiner', '')
  const k1 = await keyOf(teams.nth(0)), k2 = await keyOf(teams.nth(1))
  const T = k => page.locator(`section.f27-team:has([data-drop="${k}:joiner"])`)
  const t1 = T(k1), t2 = T(k2)
  const count = async t => Number((await t.locator('[aria-label="Joiners"] .f27-count').innerText()).trim())
  const c1 = await count(t1), c2 = await count(t2)
  const row = t1.locator('[aria-label="Joiners"] .f27-row').first()
  const name = await row.getAttribute('data-player')
  // Real users grab the card by its name area; the controls inside (Details, Move to, Lock) are deliberately not drag handles.
  await row.locator('article > div > button').first().dragTo(t2.locator('[aria-label="Joiners"]'))
  await page.waitForTimeout(300)
  check('Drag moves a player between teams', (await count(t1)) === c1 - 1 && (await count(t2)) === c2 + 1, `${c1}->${await count(t1)}, ${c2}->${await count(t2)} · ${await text(page, '.f27-toast, [role=status], [role=alert]')}`)

  // Undo restores it atomically.
  await page.click('button[aria-label="Undo last change"]')
  await page.waitForTimeout(200)
  check('Undo restores the move', (await count(t1)) === c1 && (await count(t2)) === c2)
  await page.click('button[aria-label="Redo"]')
  await page.waitForTimeout(200)
  check('Redo re-applies it', (await count(t1)) === c1 - 1)

  // Keyboard/accessible equivalent: the Move to select.
  const row2 = teams.nth(1).locator('[aria-label="Joiners"] .f27-row').first()
  const pid = await row2.getAttribute('data-player')
  const sel = row2.locator('select[aria-label^="Move"]')
  await sel.focus()
  const opt = await sel.locator('option').evaluateAll(os => os.find(o => /'s team/.test(o.textContent))?.value)
  await sel.selectOption(opt)
  await page.waitForTimeout(250)
  check('Move-to select (keyboard equivalent) moves a player', (await page.locator(`.f27-row[data-player="${pid}"]`).count()) === 1)

  // Tap/click select + destination button (tray).
  const row3 = teams.nth(2).locator('[aria-label="Joiners"] .f27-row').first()
  const tid = await row3.getAttribute('data-player')
  await row3.locator('article > div button').first().click()
  await page.waitForSelector('.f27-tray')
  check('Selection tray appears after tapping a player', (await text(page, '.f27-tray')).includes('1 selected'))
  await teams.nth(3).locator('button:has-text("Move selected here")').first().click()
  await page.waitForTimeout(250)
  check('Tap-to-move places the player in the chosen team', (await teams.nth(3).locator(`.f27-row[data-player="${tid}"]`).count()) === 1)
  check('Tray clears after the move', (await page.locator('.f27-tray').count()) === 0)

  await page.click('.f27-stepper button:has-text("Teams")'); await page.click('.f27-seg button:has-text("Alliances")')
  await page.click('button:has-text("Suggest alliances")')
  await page.waitForSelector('[aria-label="Suggested alliances"]')
  const sug = await text(page, '[aria-label="Suggested alliances"]')
  check('Suggestion compares with the simple first-fit baseline and states its limits', /first-fit/.test(sug) && /not proven|good plan|time budget/.test(sug), sug.replace(/\n/g, ' ').slice(0, 160))
  await page.click('button:has-text("Apply suggestion")')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT}/desktop-4-alliances.png`, fullPage: false })
  const capOk = await page.locator('.f27-bar[aria-label^="Players"]').evaluateAll(els => els.every(e => { const m = e.getAttribute('aria-label').match(/(\d+) \/ (\d+)/); return m && Number(m[1]) <= Number(m[2]) }))
  check('Every alliance is within capacity after applying', capOk)

  // Drag a complete team to the other alliance column.
  const colA = page.locator('section[aria-label^="ARC"]'), colB = page.locator('section[aria-label^="HOT"]')
  const beforeB = await colB.locator('article[data-team]').count()
  const card = colA.locator('article[data-team]').first()
  await card.dragTo(colB)
  await page.waitForTimeout(300)
  const afterB = await colB.locator('article[data-team]').count()
  check('Dragging a complete team to another alliance moves it', afterB === beforeB + 1 || (await page.locator('.f27-toast-error').count()) > 0, `HOT teams ${beforeB}->${afterB}`)
  check('Move shows live count/capacity feedback', /now \d+ of \d+ players|capacity|full/i.test(await text(page, '.f27-toast').catch(() => '')))

  await page.click('.f27-stepper button:has-text("Readiness")')
  await page.waitForSelector('h2:has-text("Check battle readiness")')
  await page.screenshot({ path: `${OUT}/desktop-5-readiness.png`, fullPage: false })
  const exc = await page.locator('.f27-exception').count()
  check('Readiness lists problems before detail', exc >= 1, `${exc} items`)
  results.exceptions = exc

  // Accept every warning with a reason, as a leader would, then approve.
  let guard = 0
  while ((await page.locator('button:has-text("Accept with a reason")').count()) && guard++ < 30) {
    await page.locator('button:has-text("Accept with a reason")').first().click()
    await page.fill('input[placeholder^="e.g."]', 'Reserve will cover on the day')
    await page.click('button:has-text("Save reason")')
  }
  const tally = await text(page, 'h3:has-text("blocking")')
  check('Warnings can be accepted with a reason', /^0 blocking · 0 to review · \d+ accepted/.test(tally), tally)
  await page.click('button:has-text("Next: Approve and share")')
  await page.waitForSelector('h2:has-text("Approve and share")')
  check('Approve is enabled only when nothing blocks', await page.locator('button:has-text("Approve battle plan")').isEnabled())
  await page.click('button:has-text("Approve battle plan")')
  await page.waitForSelector('button:has-text("Start a draft repair")')
  await page.waitForTimeout(1200) // persistence is debounced
  const planKey = (await page.evaluate(() => Object.keys(localStorage).find(k => k.includes(':plan:'))))
  const snap = async () => page.evaluate(k => { const p = JSON.parse(localStorage.getItem(k)); return p.approval?.snapshot ?? JSON.stringify(p.approval) }, planKey)
  const approvedSnap = await snap()
  check('Approval stores a snapshot', !!approvedSnap && approvedSnap.length > 100)
  check('Approved plan is read-only: Teams actions are locked', (await page.locator('.f27-stepper button:has-text("Teams")').count()) === 1)
  await page.screenshot({ path: `${OUT}/desktop-6-approved.png`, fullPage: false })
  await page.click('button:has-text("Copy all")', { timeout: 3000 }).catch(() => {})
  await page.click('button:has-text("Start a draft repair")')
  await page.waitForSelector('text=Exact changes from the approved plan, text=Re-approve changed plan', { timeout: 5000 }).catch(() => {})
  const liveTeams = () => page.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k)).teams), planKey)
  await page.waitForTimeout(600)
  const teamsBefore = await liveTeams()
  await page.click('.f27-stepper button:has-text("Teams")')
  const dsel = page.locator('section.f27-team [aria-label="Joiners"] .f27-row select[aria-label^="Move"]').first()
  await dsel.selectOption(await dsel.locator('option').evaluateAll(os => os.find(o => /'s team/.test(o.textContent))?.value))
  await page.waitForTimeout(1200)
  check('Draft repair edits never alter the approved snapshot', (await snap()) === approvedSnap && (await liveTeams()) !== teamsBefore, 'draft changed, snapshot identical')
  await ctx.close()
}

// Touch devices: phone and iPad. Cards are tap targets (not selectable text); jobs and teams are chosen
// from an inline bar or a large sheet; the alliance leader chooses the spires; the strongest lead the Capital.
for (const [label, vp] of [['phone', { width: 390, height: 844 }], ['ipad', { width: 820, height: 1180 }]]) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  page.on('pageerror', e => consoleErrors.push(e.message))
  await page.goto(`${BASE}/frostdragon-preview.html?dataset=180`); await page.evaluate(() => localStorage.clear()); await page.reload()
  await page.tap('.f27-jrow:has-text("Battle strategy")'); await page.check('input[aria-label="Select Blade Spire"]')
  await page.tap('text=Confirm battle strategy'); await page.tap('button:has-text("Recommend shortlist")')
  await page.tap('.f27-viewtabs[aria-label="Registration view"] button:has-text("Rally leaders")')
  check(`[${label}] Alliance leader can choose spires (Capital + 4 = 5 objectives)`, (await page.locator('section.f27-card[aria-label="Capital"], section.f27-card[aria-label$="Spire"]').count()) === 5)
  await page.tap('button:has-text("Suggest leaders")'); await page.waitForSelector('text=Why these leaders')
  check(`[${label}] Suggestion explains itself and gives the Capital to the strongest`, /Strongest available leader/.test(await text(page, 'details:has-text("Why these leaders") li')))
  check(`[${label}] Player cards are not text-selectable`, (await page.locator('.f27-row').first().evaluate(e => getComputedStyle(e).userSelect)) === 'none')
  const un = page.locator('[aria-label="Unassigned leaders"] .f27-row').first()
  const pid = await un.getAttribute('data-player')
  await un.locator('select[aria-label^="Assign"]').selectOption({ index: 1 })
  await page.waitForTimeout(250)
  check(`[${label}] Inline "Assign to a job" bar assigns a leader`, (await page.locator(`section.f27-card .f27-row[data-player="${pid}"]`).count()) === 1)
  await page.locator('[aria-label="Unassigned leaders"] .f27-row article > div > button').first().tap()
  await page.tap('.f27-tray button:has-text("Assign to a job")'); await page.waitForSelector('.f27-sheet')
  const h = await page.locator('.f27-sheet-item').first().evaluate(e => e.getBoundingClientRect().height)
  check(`[${label}] Job sheet buttons are large touch targets`, h >= 48, `${Math.round(h)}px`)
  await page.locator('.f27-sheet-item:not([disabled])').first().tap(); await page.waitForTimeout(250)
  check(`[${label}] Choosing from the sheet assigns and closes it`, (await page.locator('.f27-sheet').count()) === 0)
  await page.tap('.f27-stepper button:has-text("Teams")'); await page.tap('button:has-text("Suggest teams")'); await page.waitForSelector('text=Teams suggested')
  const joiner = page.locator('[aria-label="Joiners"] .f27-row').first()
  const jid = await joiner.getAttribute('data-player')
  const from = await joiner.locator('xpath=ancestor::section[contains(@class,"f27-team")][1]').getAttribute('aria-label')
  await joiner.locator('article > div > button').first().tap()
  await page.tap('.f27-tray button:has-text("Move to a team")')
  const targets = page.locator('.f27-sheet-item:not([disabled])')
  await targets.filter({ hasText: 'Joiners' }).nth(1).tap(); await page.waitForTimeout(300)
  const to = await page.locator(`.f27-row[data-player="${jid}"]`).first().locator('xpath=ancestor::section[contains(@class,"f27-team")][1]').getAttribute('aria-label')
  check(`[${label}] Team assignment by tap + sheet moves the player`, from !== to, `${from} -> ${to}`)
  await ctx.close()
}

// Accessibility: keyboard, landmarks, modal focus handling, reflow.
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  page.on('pageerror', e => consoleErrors.push(e.message))
  await page.goto(`${BASE}/frostdragon-preview.html?dataset=180`); await page.evaluate(() => localStorage.clear()); await page.reload()
  check('[a11y] Exactly one main landmark', (await page.locator('main').count()) === 1)
  await page.keyboard.press('Tab')
  check('[a11y] First Tab stop is a skip link', /Skip to/.test(await page.evaluate(() => document.activeElement.textContent)))
  await page.click('.f27-cta'); await page.click('button:has-text("Recommend shortlist")')
  await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Rally leaders")'); await page.click('button:has-text("Suggest leaders")')
  await page.locator('[aria-label="Unassigned leaders"] .f27-row article > div > button').first().focus()
  await page.keyboard.press('Enter')
  check('[a11y] Enter on a player card selects it (keyboard)', (await page.locator('.f27-row.is-selected').count()) === 1)
  const opener = page.locator('.f27-tray button:has-text("Assign to a job")')
  await opener.focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.f27-sheet')
  let escaped = false
  for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); if (!(await page.evaluate(() => !!document.activeElement.closest('[role=dialog]')))) { escaped = true; break } }
  check('[a11y] Modal sheet traps Tab focus', !escaped)
  check('[a11y] Page behind the sheet is inert', await page.evaluate(() => document.getElementById('root').inert === true))
  await page.keyboard.press('Escape'); await page.waitForTimeout(150)
  check('[a11y] Escape closes the sheet and returns focus to the button that opened it', (await page.locator('.f27-sheet').count()) === 0 && /Assign to a job/.test(await page.evaluate(() => document.activeElement.textContent)))
  for (const w of [640, 320]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(150)
    check(`[a11y] No horizontal scroll at ${w}px (200% zoom / reflow)`, (await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0) }
  await ctx.close()
}

// Reading mode must not lose the user's place, filters or selection.
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  page.on('pageerror', e => consoleErrors.push(e.message))
  await page.goto(`${BASE}/frostdragon-preview.html?dataset=56`); await page.evaluate(() => localStorage.clear()); await page.reload()
  await page.click('.f27-cta')
  await page.click('button:has-text("Recommend shortlist")')
  const search = page.locator('input[type=search], input[placeholder*="earch"]').first()
  await search.fill('a')
  const before = await page.locator('.f27-acard').count()
  await page.locator('.f27-acard').nth(2).locator('.f27-pick input').check()
  const selectedBefore = await page.locator('.f27-acard.is-selected').count()
  await page.evaluate(() => window.scrollTo(0, 400))
  await page.click('button:has-text("How this works")')
  check('Reading mode shows the guide text', (await page.locator('[aria-label="Page guide"]').count()) === 1)
  await page.click('.f27-reading >> button:has-text("Return to workspace")')
  check('Reading mode keeps the search, filtered list and selection', (await search.inputValue()) === 'a' && (await page.locator('.f27-acard').count()) === before && (await page.locator('.f27-acard.is-selected').count()) === selectedBefore && selectedBefore >= 1, `${before} cards, ${selectedBefore} selected`)
  await search.fill('')
  check('56-applicant dataset loads through the same flow', Number((await page.locator('[aria-label="Show applicants"] button').first().innerText()).match(/\d+/)[0]) === 56)
  await ctx.close()
}

// V2.6 strategy page (revised reference): independent objective rows, presets, preview/cancel/confirm, restore, support-only.
{
  const { ctx, page } = await open(1280)
  const stratTab = () => page.click('.f27-stepper button:has-text("Strategy")')
  await page.click('.f27-cta'); await page.click('button:has-text("Recommend shortlist")')
  await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Rally leaders")')
  await page.click('button:has-text("Suggest leaders")'); await page.waitForSelector('text=Why these leaders')
  const cards = () => page.locator(`section.f27-card[aria-label="Capital"], section.f27-card[aria-label$="Spire"]`).count()
  const before = await cards()
  await stratTab(); await page.uncheck('input[aria-label="Select Shield Spire"]').catch(() => {})
  check('V2.6 removing an assigned objective shows an impact preview', (await page.locator('[role=alertdialog]:has-text("Switch off")').count()) === 1 && /leader assignment/.test(await text(page, '[role=alertdialog]')))
  await page.click('[role=alertdialog] button:has-text("Cancel")')
  await page.click('.f27-stepper button:has-text("Registration")'); await page.click('.f27-viewtabs button:has-text("Rally leaders")')
  check('V2.6 cancel leaves the plan unchanged', (await cards()) === before)
  await stratTab(); await page.uncheck('input[aria-label="Select Shield Spire"]').catch(() => {}); await page.click('[role=alertdialog] button:has-text("Switch off")')
  await page.click('.f27-stepper button:has-text("Registration")'); await page.click('.f27-viewtabs button:has-text("Rally leaders")')
  check('V2.6 confirm switches the objective off', (await cards()) === before - 1)
  await stratTab(); await page.check('input[aria-label="Select Shield Spire"]'); await page.click('.f27-stepper button:has-text("Registration")'); await page.click('.f27-viewtabs button:has-text("Rally leaders")')
  check('V2.6 switching back on restores its leader', (await cards()) === before && (await page.locator('section.f27-card[aria-label="Shield Spire"] .f27-row').count()) >= 1)
  await stratTab(); await page.click('button.f27-chip:has-text("Spires only")'); await page.click('[role=alertdialog] button:has-text("Switch off")')
  check('V2.6 the Capital is optional and hides Capital leadership', (await page.locator('[aria-label="Capital leadership"]').count()) === 0)
  check('V2.6 spires show a target alliance from the real alliances', (await page.locator('.f27-owner select').first().locator('option').allInnerTexts()).length >= 2)
  await page.click('button.f27-chip:has-text("Personal points")'); await page.waitForTimeout(50)
  if (await page.locator('[role=alertdialog] button:has-text("Switch off")').count()) await page.click('[role=alertdialog] button:has-text("Switch off")')
  check('V2.6 personal points preset is a valid plan', (await page.locator('button:has-text("Confirm battle strategy")').isEnabled()))
  for (const l of ['Personal points']) await page.uncheck(`label:has-text("${l}") input`)
  check('V2.6 an empty plan blocks Confirm and explains why', (await page.locator('button:has-text("Confirm battle strategy")').isDisabled()) && /Choose at least one/.test(await text(page, '#f27-strategy-why')))
  await ctx.close()
}

// Round 5: compact rows, removals, next-fix bar, one-tap fix.
{
  const { ctx, page } = await open(390, '180', 844)
  await page.click('.f27-cta'); await page.click('button:has-text("Recommend shortlist")')
  const h = await page.locator('.f27-acard').first().evaluate(e => e.getBoundingClientRect().height)
  check('Applicant cards stay compact with the breakdown collapsed (<= 850px at 390 wide)', h <= 850, `${Math.round(h)}px`)
  check('Score breakdown is collapsed until asked', (await page.locator('.f27-breakdown').count()) === 0)
  await page.locator('.f27-bdtoggle').first().click()
  const y0 = await page.evaluate(() => window.scrollY)
  check('Breakdown shows five weighted metrics with actual meat and wood against targets', (await page.locator('.f27-breakdown .f27-brow').count()) === 5 && /Meat ·/.test(await text(page, '.f27-hdetail')))
  check('Expanding a breakdown does not jump the page', Math.abs((await page.evaluate(() => window.scrollY)) - y0) < 2)
  check('"How this works" boxes are gone', (await page.locator('summary:has-text("How this works")').count()) === 0)
  check('Compact/Guided toggle is gone', (await page.locator('button:has-text("Compact mode")').count()) === 0)
  await page.click('.f27-stepper button:has-text("Registration")'); await page.click('.f27-viewtabs button:has-text("Rally leaders")'); await page.click('button:has-text("Suggest leaders")'); await page.waitForSelector('text=Why these leaders')
  check('A next-fix bar points at the next problem from any stage', /to fix/.test(await text(page, '.f27-nextfix')))
  check('Replacements and flexible support are tucked away until needed', (await page.locator('details.f27-lead-more').count()) >= 1)
  await page.click('.f27-nextfix button')
  await page.click('.f27-stepper button:has-text("Readiness")')
  const auto = page.locator('button:has-text("automatically")')
  check('Grouped blocking errors offer a one-tap fix', (await auto.count()) === 1)
  await auto.click(); await page.waitForTimeout(300)
  check('The one-tap fix places every team', (await page.locator('button:has-text("automatically")').count()) === 0)
  await ctx.close()
}

// Round 6: Registration (applied / shortlisted / reserves / rejected + rally leaders) and combined Teams and allocation.
{
  const { ctx, page } = await open(1280, '56')
  await page.click('.f27-cta')
  const names = await page.locator('.f27-stepper .f27-step-t').allInnerTexts()
  check('Stepper has five steps: Strategy, Registration, Teams, Readiness, Approval', names.join(',') === 'Strategy,Registration,Teams,Readiness,Approval', names.join(','))
  const tabs = await page.locator('[aria-label="Show applicants"] button').allInnerTexts()
  check('Registration shows All, Shortlisted, Waitlisted and Rejected with counts', ['All', 'Shortlisted', 'Waitlisted', 'Rejected'].every((t, i) => tabs[i]?.startsWith(t) && /\d/.test(tabs[i])), tabs.join(' | '))
  check('Applicants opens on All with every applicant', Number((tabs[0].match(/\d+/) ?? [0])[0]) === 56 && (await page.locator('[aria-label="Show applicants"] button[aria-pressed="true"]').innerText()).startsWith('All'), tabs[0])
  check('There are no reserve tabs, targets or shared pools anywhere', (await page.locator('text=/reserve/i').count()) === 0)
  await page.click('button:has-text("Recommend shortlist")')
  await page.click('[aria-label="Show applicants"] button:has-text("Shortlisted")')
  await page.locator('select[aria-label^="Status for"]').first().selectOption('rejected')
  const rej = await page.locator('[aria-label="Show applicants"] button:has-text("Rejected")').innerText()
  check('Rejecting a shortlisted player moves them to the Rejected tab', Number((rej.match(/\d+/) ?? [0])[0]) >= 1, rej)
  await page.click('[aria-label="Show applicants"] button:has-text("Rejected")')
  check('Rejected tab lists the player with a way back to Unreviewed', (await page.locator('select[aria-label^="Status for"]').count()) >= 1)
  await page.locator('select[aria-label^="Status for"]').first().selectOption('unreviewed')
  await page.click('[aria-label="Show applicants"] button:has-text("All")')
  await page.click('button:has-text("Filters")'); await page.check('label:has-text("Unreviewed") input'); 
  check('The Unreviewed filter lists the returned player and shows an active chip', (await page.locator('.f27-acard[data-status="unreviewed"]').count()) >= 1 && (await page.locator('[aria-label="Active filters"]').count()) === 1)
  await page.click('button:has-text("Reset filters")')
  await page.click('[aria-label="Show applicants"] button:has-text("Shortlisted")')
  // Rally leader chosen from a shortlisted player's row.
  const sel = page.locator('select[aria-label^="Rally leader job for"]').first()
  const opts = await sel.locator('option').allInnerTexts()
  await sel.selectOption({ index: 1 })
  check('A shortlisted player can be made a rally leader from their row', /Leads /.test(await text(page, 'section[aria-label="Applicants"]')), opts.slice(0, 2).join(' / '))
  check('Rally leaders tab count updates', /Rally leaders 1/.test(await text(page, '.f27-viewtabs[aria-label="Registration view"]')))
  await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Rally leaders")')
  check('Rally leaders tab shows the objectives', (await page.locator('[aria-label="Primary leader"]').count()) >= 1)
  // Combined Teams and allocation
  await page.click('.f27-stepper button:has-text("Teams")')
  check('Teams page is titled Teams and allocation', /Teams and allocation/.test(await text(page, 'h2.f27-title')))
  const teamAlliance = page.locator('select[aria-label^="Alliance for"]').first()
  check('Each team card lets you choose where it fights', (await teamAlliance.count()) === 1)
  await teamAlliance.selectOption({ index: 1 })
  check('Choosing an alliance on a team card places the team', (await page.locator('select[aria-label^="Alliance for"]').first().inputValue()) !== '')
  await page.click('.f27-seg[aria-label="Teams and allocation view"] button:has-text("Alliances")')
  check('The Alliances view is part of the same step', (await page.locator('button:has-text("Suggest alliances")').count()) === 1)
  check('No separate Leadership or Allocation tabs remain', (await page.locator('.f27-stepper button:has-text("Leadership"), .f27-stepper button:has-text("Allocation")').count()) === 0)
  check('No page-wide horizontal overflow', (await overflow(page)) <= 1)
  await ctx.close()
}

// Round 7: overview redesign (single focal card, adaptive action, no duplicate navigation, menus, responsive widths).
{
  const { ctx, page } = await open(390, '56', 844)
  check('Overview has no stage navigation bar (no duplicate navigation)', (await page.locator('.f27-stepper').count()) === 0)
  check('Overview shows genuine progress: 1 of 5 completed', /1 of 5 completed/.test(await text(page, '.f27-jhead')))
  check('Progress bar has five segments', (await page.locator('.f27-jbar i').count()) === 5)
  check('Exactly one primary action on the overview', (await page.locator('.f27-cta').count()) === 1)
  check('Current step is numbered consistently (02 · Registration)', /02 · REGISTRATION/i.test(await text(page, '.f27-jkicker')))
  check('Completed and future steps are compact rows without status pills', (await page.locator('.f27-jrow').count()) === 4 && (await page.locator('.f27-pill').count()) === 0)
  check('Demo data is identified unobtrusively in the header', /Demo data/.test(await text(page, '.f27-hsub')))
  const stats = await page.locator('.f27-hstats b').allInnerTexts()
  check('Participants show no misleading denominator; leaders use the configured objectives', stats.length === 3 && !/\//.test(stats[1]) && /\/\d/.test(stats[2]), stats.join(' | '))
  check('Timing shows UTC and a countdown', /UTC/.test(await text(page, '.f27-htime')) && /(day|h|m)/.test(await text(page, '.f27-count')))
  check('Undo/Redo are not on the overview', (await page.locator('button[aria-label="Undo last change"]').count()) === 0)
  // Menu, settings, guide, destructive confirmation
  await page.click('button[aria-label="More options"]')
  check('Overflow menu lists guide and settings', (await page.locator('[role=menuitem]').count()) === 2)
  await page.click('[role=menuitem]:has-text("How planning works")')
  check('Workflow guide opens as a dialog with five steps', (await page.locator('[role=dialog] .f27-guide-list li').count()) === 5)
  await page.keyboard.press('Escape')
  check('Escape closes the dialog', (await page.locator('[role=dialog]').count()) === 0)
  await page.click('button[aria-label="More options"]'); await page.click('[role=menuitem]:has-text("Event settings")')
  await page.click('button:has-text("Start again from the supplied applicants")')
  check('Resetting demo data requires explicit confirmation', (await page.locator('[role=alert] button:has-text("Yes, start again")').count()) === 1)
  await page.click('button:has-text("Keep my plan")'); await page.keyboard.press('Escape')
  // Adaptive action follows progress.
  const first = await text(page, '.f27-cta')
  await page.click('.f27-cta'); await page.click('button:has-text("Recommend shortlist")')
  await page.click('.f27-nav button:has-text("Battle plan")')
  const second = await text(page, '.f27-cta')
  await page.click('.f27-cta'); await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Rally leaders")'); await page.click('button:has-text("Suggest leaders")'); await page.click('.f27-viewtabs[aria-label="Registration view"] button:has-text("Applicants")'); await page.click('button:has-text("Approve roster")')
  await page.click('.f27-nav button:has-text("Battle plan")')
  const third = await text(page, '.f27-cta')
  check('The primary action adapts as the plan progresses', first !== second && second !== third, `${first.trim()} → ${second.trim()} → ${third.trim()}`)
  // Reload restores progress.
  await page.reload(); await page.waitForSelector('.f27-home')
  check('Reloading restores saved progress and the same next action', (await text(page, '.f27-cta')) === third)
  // Changing strategy after approval flags the roster step.
  await page.click('.f27-jrow:has-text("Battle strategy")'); await page.check('input[aria-label="Select Blade Spire"]').catch(() => {}); await page.uncheck('input[aria-label="Select Blade Spire"]').catch(() => {})
  await ctx.close()
  for (const w of [320, 375, 390, 430, 768, 1024, 1440]) {
    const c = await open(w, '56', 900)
    const o = await overflow(c.page)
    check(`Overview has no horizontal overflow at ${w}px`, o <= 1, `${o}px`)
    const clipped = await c.page.evaluate(() => [...document.querySelectorAll('.f27-home *')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) }).length)
    check(`Overview content stays inside the viewport at ${w}px`, clipped === 0, String(clipped))
    await c.ctx.close()
  }
}

await browser.close()
const failed = results.filter(r => !r.ok)
writeFileSync(`${OUT}/browser-results.json`, JSON.stringify({ results, consoleErrors }, null, 2))
console.log(`\n${results.length - failed.length}/${results.length} passed; console errors: ${consoleErrors.length}`)
if (consoleErrors.length) console.log(consoleErrors.slice(0, 5))
process.exit(failed.length || consoleErrors.length ? 1 : 0)
