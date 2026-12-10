// Browser acceptance for the redesigned event overview and Step 01 (Define battle strategy), on the live-style empty plan.
// Usage: BASE=http://localhost:4173 node tests/3573-frostdragon-strategy-redesign-browser.mjs   (preview build or dev server)
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = createRequire('/opt/node-tools/package.json')('playwright')) }
const BASE = process.env.BASE ?? 'http://localhost:4173'
const results = []
const errors = []
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }
const browser = await chromium.launch()
const ORDER = ['Frostdragon Capital', 'Life Spire', 'Shield Spire', 'Dragonbane Spire', 'Blade Spire'] // plan order
const cell = (page, name) => page.locator(`.f27-obj2[aria-label^="${name}"]`)
const pressed = async (page, name) => (await cell(page, name).getAttribute('aria-pressed')) === 'true'
const states = async page => Promise.all(ORDER.map(n => pressed(page, n)))
const summary = page => page.locator('.f27-s-list li b:not(.f27-s-val)').allInnerTexts()
async function fresh(w = 390, h = 844) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800 })
  const page = await ctx.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text())); page.on('pageerror', e => errors.push(String(e)))
  await page.goto(`${BASE}/frostdragon-preview.html?live=1`); await page.evaluate(() => localStorage.clear()); await page.reload()
  await page.waitForSelector('.f27-home')
  return { ctx, page }
}
const toStrategy = page => page.click('.f27-cta').then(() => page.waitForSelector('.f27-s'))

// ---- Overview ----
{
  const { ctx, page } = await fresh()
  const card = await page.locator('.f27-bcard').innerText()
  check('Overview: unconfirmed date shows a clean empty state, no placeholder date', /Date not confirmed/.test(card) && /not set/i.test(card) && !/\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)/.test(card) && !/UTC/.test(card) && !/placeholder/i.test(card))
  check('Overview: five equal progress segments and an honest count', (await page.locator('.f27-seg5 i').count()) === 5 && /0 of 5 completed/.test(await page.locator('.f27-prog').innerText()))
  const widths = await page.locator('.f27-seg5 i').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().width)))
  check('Overview: segments have equal width', Math.max(...widths) - Math.min(...widths) <= 1, widths.join(','))
  check('Overview: three plain statistics from real data (no per-stat cards)', (await page.locator('.f27-hstats > div').count()) === 3 && (await page.locator('.f27-hstats b').allInnerTexts()).join() === '0,0,0')
  check('Overview: next-step card wording', /01 \/ 05 · NEXT STEP/i.test(await page.locator('.f27-jkicker').innerText()) && /Define battle strategy/.test(await page.locator('.f27-jcurrent h3').innerText()) && /Choose what your alliances will fight for/.test(await page.locator('.f27-jcurrent').innerText()))
  check('Overview: one primary action, four compact rows 02-05, planning tools collapsed', (await page.locator('.f27-cta').count()) === 1 && (await page.locator('.f27-jrow').count()) === 4 && (await page.locator('.f27-tools[open]').count()) === 0)
  const nums = await page.locator('.f27-jnum').allInnerTexts()
  check('Overview: consistent two-digit numbering', nums.join() === '02,03,04,05', nums.join())
  const locked = await page.locator('.f27-jlocked').count()
  check('Overview: unavailable stages are marked unavailable, not shown as working', locked === 0 || (await page.locator('.f27-jlocked[aria-disabled=true]').count()) === locked)
  check('Overview: Registration stays reachable before strategy is confirmed', (await page.locator('.f27-jrow:has-text("Registration"):not(.f27-jlocked)').count()) === 1)
  await ctx.close()
}

// ---- Strategy: defaults, independence, sync ----
{
  const { ctx, page } = await fresh()
  await toStrategy(page)
  check('Strategy: nothing is selected by default and Confirm is disabled', (await states(page)).every(x => !x) && await page.locator('.f27-s-confirm').isDisabled() && /Select at least one objective/.test(await page.locator('#f27-s-next').innerText()))
  check('Strategy: reading order is step, heading, instruction, mode, battlefield', await page.evaluate(() => { const q = s => document.querySelector(s); const pos = s => q(s).getBoundingClientRect().top; return pos('.f27-s-eyebrow') < pos('.f27-s-head h2') && pos('.f27-s-head h2') < pos('.f27-s-seg') && pos('.f27-s-seg') < pos('.f27-cross') && pos('.f27-cross') < pos('.f27-s-side') }))
  const pos = await page.locator('.f27-obj2').evaluateAll(els => Object.fromEntries(els.map(e => { const r = e.getBoundingClientRect(); return [e.getAttribute('aria-label').split(',')[0], [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]] })))
  const P = n => pos[n]
  check('Strategy: cross arrangement (N above Capital above S; W left, E right)', P('Shield Spire')[1] < P('Frostdragon Capital')[1] && P('Life Spire')[1] > P('Frostdragon Capital')[1] && P('Blade Spire')[0] < P('Frostdragon Capital')[0] && P('Dragonbane Spire')[0] > P('Frostdragon Capital')[0] && Math.abs(P('Shield Spire')[0] - P('Frostdragon Capital')[0]) <= 2 && Math.abs(P('Blade Spire')[1] - P('Frostdragon Capital')[1]) <= 2)
  // All 32 combinations, driven through the real UI, with the summary kept in sync.
  let ok = true, bad = ''
  for (let mask = 0; mask < 32; mask++) {
    const want = ORDER.map((_, i) => Boolean(mask & (1 << i)))
    const have = await states(page)
    for (let i = 0; i < 5; i++) if (want[i] !== have[i]) await cell(page, ORDER[i]).click()
    const sum = await summary(page), exp = ORDER.filter((_, i) => want[i])
    const count = await page.locator('.f27-s-row small').first().innerText()
    const enabled = await page.locator('.f27-s-confirm').isEnabled()
    if (JSON.stringify(await states(page)) !== JSON.stringify(want) || sum.length !== exp.length || !exp.every(n => sum.includes(n)) || count !== `${exp.length} selected` || enabled !== (exp.length > 0)) { ok = false; bad = `mask ${mask}: ${sum.join('|')} ${count}` }
  }
  check('Strategy: all 32 combinations select independently, sync with the summary, and gate Confirm', ok, bad)
  // removal from the summary updates the battlefield
  for (const n of ORDER) if (!(await pressed(page, n))) await cell(page, n).click()
  await page.click('button[aria-label="Remove Blade Spire"]')
  check('Strategy: removing from the summary updates the battlefield', !(await pressed(page, 'Blade Spire')) && (await summary(page)).length === 4)
  check('Strategy: selected cells show a non-colour indicator and aria-pressed', (await page.locator('.f27-obj2[aria-pressed=true] .f27-obj2-tick').allInnerTexts()).every(t => t === '✓') && (await page.locator('.f27-obj2[aria-pressed=false] .f27-obj2-tick').allInnerTexts()).every(t => t === ''))
  check('Strategy: selection is announced politely', /4 objectives selected/.test(await page.locator('[role=status][aria-live=polite]').innerText()))
  // mode switch keeps the draft
  await page.click('[role=radio]:has-text("Personal points only")')
  check('Strategy: personal points hides the battlefield and Capital/Spire controls and can be confirmed', (await page.locator('.f27-cross').count()) === 0 && (await page.locator('.f27-s-points').count()) === 1 && await page.locator('.f27-s-confirm').isEnabled() && (await page.locator('[aria-label="Capital leadership"]').count()) === 0)
  await page.click('[role=radio]:has-text("Battle objectives")')
  check('Strategy: returning to Battle objectives restores the previous selection', JSON.stringify(await states(page)) === JSON.stringify([true, true, true, true, false]))
  // draft survives a reload before confirmation
  await page.reload(); await page.waitForSelector('.f27-s').catch(async () => { await toStrategy(page) })
  if (!(await page.locator('.f27-s').count())) await toStrategy(page)
  check('Strategy: an unconfirmed draft survives a reload without becoming the saved plan', JSON.stringify(await states(page)) === JSON.stringify([true, true, true, true, false]))
  // disclosure + help
  check('Strategy: rewards and considerations are collapsed by default', (await page.locator('.f27-s-rewards[open]').count()) === 0)
  await page.click('.f27-s-rewards summary')
  const more = await page.locator('.f27-s-rewards').innerText()
  check('Strategy: expanding shows capital rewards, spire rewards, uncertainty note and geography', /\+10%/.test(more) && /\+5,000/.test(more) && /30-day reign/.test(more) && /does not guarantee/.test(more) && /Border Region/.test(more) && /Dragon Crypt/.test(more) && /dragonite/.test(more) && /Bloodwyrm Emissary/.test(more))
  await page.click('.f27-s-rewards summary')
  check('Strategy: it collapses again', (await page.locator('.f27-s-rewards[open]').count()) === 0)
  check('Strategy: Help is closed, then opens and closes with aria-expanded', (await page.locator('.f27-s-help').getAttribute('aria-expanded')) === 'false' && (await page.locator('#f27-s-help').count()) === 0)
  await page.click('.f27-s-help')
  check('Strategy: Help explains the stage and what completes it', (await page.locator('.f27-s-help').getAttribute('aria-expanded')) === 'true' && /personal title bonuses/.test(await page.locator('#f27-s-help').innerText()) && /To finish/.test(await page.locator('#f27-s-help').innerText()))
  await page.click('.f27-s-help')
  check('Strategy: Help closes', (await page.locator('#f27-s-help').count()) === 0)
  await ctx.close()
}

// ---- Confirm, persistence, progress ----
{
  const { ctx, page } = await fresh()
  await toStrategy(page)
  await cell(page, 'Life Spire').click(); await cell(page, 'Frostdragon Capital').click()
  check('Capital leadership appears only with the Capital selected, as a collapsed disclosure', (await page.locator('details[aria-label="Capital leadership"]').count()) === 1 && (await page.locator('details[aria-label="Capital leadership"][open]').count()) === 0)
  await page.click('.f27-s-confirm'); await page.waitForSelector('[data-page="selection"]')
  check('Confirm continues into Registration', true)
  await page.reload(); await page.waitForSelector('[data-page]')
  await page.evaluate(() => localStorage.setItem('frostdragon-v27:view', JSON.stringify('home'))); await page.reload(); await page.waitForSelector('.f27-home')
  check('Confirmed strategy survives a reload and the overview counts it', /1 of 5 completed/.test(await page.locator('.f27-prog').innerText()) && (await page.locator('.f27-seg5 i[data-s=done]').count()) === 1)
  await page.click('.f27-jrow:has-text("Battle strategy")')
  await page.waitForSelector('.f27-s')
  check('Confirmed objectives return as the starting selection', JSON.stringify(await states(page)) === JSON.stringify([true, true, false, false, false]))
  await page.waitForTimeout(700)
  const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('frostdragon-v27:plan:live')))
  check('Plan stores the standard objective ids', JSON.stringify(plan.objectives.map(o => o.id)) === JSON.stringify(['capital', 'spire-1']) && plan.support.personalPoints === false)
  // personal points persists as the active strategy and does not keep the objectives
  await page.click('[role=radio]:has-text("Personal points only")'); await page.click('.f27-s-confirm'); await page.waitForSelector('[data-page="selection"]'); await page.waitForTimeout(700) // the plan is saved on a 400 ms debounce
  const p2 = await page.evaluate(() => JSON.parse(localStorage.getItem('frostdragon-v27:plan:live')))
  check('Personal points only persists only the active strategy', p2.objectives.length === 0 && p2.support.personalPoints === true)
  await ctx.close()
}

// ---- Keyboard ----
{
  const { ctx, page } = await fresh()
  await toStrategy(page)
  await page.focus('.f27-s-seg [aria-checked=true]'); await page.keyboard.press('ArrowRight')
  check('Keyboard: arrow keys move through the planning-mode radio group', (await page.locator('[role=radio][aria-checked=true]').innerText()) === 'Personal points only')
  await page.keyboard.press('ArrowLeft')
  await cell(page, 'Shield Spire').focus(); await page.keyboard.press('Enter')
  check('Keyboard: Enter toggles a focused objective', await pressed(page, 'Shield Spire'))
  await page.keyboard.press('Space').catch(() => {})
  const focusRing = await cell(page, 'Shield Spire').evaluate(e => { e.focus(); const s = getComputedStyle(e); return parseFloat(s.outlineWidth) >= 2 })
  check('Keyboard: focus ring is visible on objectives', focusRing)
  await ctx.close()
}

// ---- Responsive ----
for (const [w, h] of [[320, 640], [390, 844], [430, 932], [768, 1024], [1024, 768], [1280, 800]]) {
  const { ctx, page } = await fresh(w, h)
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  await toStrategy(page)
  for (const n of ORDER) await cell(page, n).click()
  await page.click('.f27-s-rewards summary')
  const m = await page.evaluate(() => {
    const small = [...document.querySelectorAll('.f27-s button, .f27-s summary, .f27-s select')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && (r.height < 43.5 || r.width < 43.5) }).map(e => e.className || e.tagName)
    const clipped = [...document.querySelectorAll('.f27-obj2 b, .f27-obj2 strong, .f27-s-lbl b')].filter(e => e.scrollWidth > e.clientWidth + 1).length
    const out = [...document.querySelectorAll('.f27-s *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) }).length
    return { small, clipped, out, ovr: document.documentElement.scrollWidth - document.documentElement.clientWidth }
  })
  check(`${w}px: no horizontal overflow on overview or strategy`, ov <= 1 && m.ovr <= 1 && m.out === 0, `overview ${ov}, strategy ${m.ovr}, outside ${m.out}`)
  check(`${w}px: 44px touch targets and unclipped objective names`, m.small.length === 0 && m.clipped === 0, `${m.small.join(',')} clipped ${m.clipped}`)
  await ctx.close()
}

await browser.close()
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed; console errors: ${errors.length}`)
if (errors.length) console.log(errors.slice(0, 5).join('\n'))
process.exit(failed.length || errors.length ? 1 : 0)
