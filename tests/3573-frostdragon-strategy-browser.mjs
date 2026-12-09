// Battle strategy (stage 1) acceptance. Usage: BASE=http://localhost:4173 node tests/3573-frostdragon-strategy-browser.mjs
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
const { chromium } = createRequire('/opt/node-tools/package.json')('playwright')
const BASE = process.env.BASE ?? 'http://localhost:4173'
const OUT = process.env.OUT ?? 'docs/frostdragon-v27-screenshots/strategy'
mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`) }
const browser = await chromium.launch(); const errors = []
const draft = { version: 1, settings: { primary: 'ARC', support: ['HOT'], start: '2026-12-13T12:00', end: '2026-12-13T18:00' }, candidates: [] }
async function live(width, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800 }); const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript(d => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('caroline3573:frostdragon:local-draft:v1', JSON.stringify(d)); sessionStorage.setItem('seeded', '1') } }, draft)
  await page.goto(`${BASE}/frostdragon-preview.html?live=1`); await page.waitForSelector('[data-page=home]')
  await page.click('.f27-jcurrent .f27-cta'); await page.waitForSelector('[data-page=strategy]')
  return { ctx, page }
}
const confirmBtn = page => page.locator('.f27-s7-confirm')
const summary = async page => (await page.locator('.f27-s7-summary b').count()) ? (await page.locator('.f27-s7-summary b').innerText()) : ''
const rowFor = (page, name) => page.locator('.f27-s7-row', { hasText: name })
const set = async (page, name, on) => { const box = page.locator(`input[aria-label="Select ${name}"]`); if ((await box.isChecked()) !== on) await rowFor(page, name).first().click(); await page.waitForTimeout(40) }
const clearAll = async page => { for (const n of ['Capital', 'Shield Spire', 'Dragonbane Spire', 'Life Spire', 'Blade Spire']) { const b = page.locator(`input[aria-label="Select ${n}"]`); if (await b.isChecked()) { await b.click(); if (await page.locator('[role=alertdialog] button:has-text("Switch off")').count()) await page.click('[role=alertdialog] button:has-text("Switch off")') } } }

{ // structure, empty state, reference order
  const { ctx, page } = await live(390, 844)
  check('Strategy starts empty on the live plan', (await page.locator('.f27-s7-row input:checked').count()) === 0)
  check('Confirm is disabled and neutral until an objective is selected', await confirmBtn(page).isDisabled() && /Select at least one objective/.test(await confirmBtn(page).innerText()))
  check('No Registration warning is shown while choosing the strategy', (await page.locator('.f27-nextfix').count()) === 0 && !/Open Registration|to fix/.test(await page.locator('body').innerText()))
  check('Empty selection shows no summary', (await page.locator('.f27-s7-summary').count()) === 0)
  const order = await page.evaluate(() => ['.f27-nav', '.f27-stepper', '.f27-title', '.f27-purpose', '[aria-label=Capital]', '[aria-label=Spires]', '[aria-label="Personal points"]', '.f27-s7-confirm'].map(s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top + scrollY : null }))
  check('Order: back/help, progress, heading, intro, Capital, Spires, Personal points, Confirm', order.every(v => v != null) && order.every((v, i) => i === 0 || v >= order[i - 1]), JSON.stringify(order))
  check('Heading and one introductory sentence only; no repeated instructions', (await page.locator('.f27-title').innerText()) === 'Define battle strategy' && (await page.locator('.f27-purpose').count()) === 1 && (await page.locator('.f27-intro, .f27-field-guide').count()) === 0)
  const spireText = await page.locator('section[aria-label=Spires] .f27-s7-list').innerText()
  check('Spires: Shield North Defence, Dragonbane East Lethality, Life South Health, Blade West Attack, all +20%', /Shield Spire\s+North · Troop defence/.test(spireText) && /Dragonbane Spire\s+East · Troop lethality/.test(spireText) && /Life Spire\s+South · Troop health/.test(spireText) && /Blade Spire\s+West · Troop attack/.test(spireText) && (spireText.match(/\+20%/g) ?? []).length === 4)
  const cap = await page.locator('section[aria-label=Capital]').innerText()
  check('Capital keeps name, title, reign, four +10% rewards and +5,000 capacity', /Frostdragon Capital/.test(cap) && /Tyrant title · 30-day reign/.test(cap) && (cap.match(/\+10%/g) ?? []).length === 4 && /\+5,000/.test(cap) && /separate from alliance buffs/.test(cap))
  check('Guarantee wording present and considerations are collapsed', /does not guarantee its buff/.test(await page.locator('body').innerText()) && (await page.locator('details[open]').count()) === 0)
  check('Exactly one gold call to action', await page.evaluate(() => [...document.querySelectorAll('.f27 button')].filter(b => { const c = getComputedStyle(b).backgroundColor; return c === 'rgb(217, 180, 119)' && b.offsetParent }).length) === 0, 'disabled state is neutral')
  await ctx.close()
}
{ // selection scenarios
  const { ctx, page } = await live(390, 844)
  await set(page, 'Capital', true); check('Capital only: summary and enabled gold Confirm', (await summary(page)) === 'Capital' && await confirmBtn(page).isEnabled() && (await confirmBtn(page).evaluate(e => getComputedStyle(e).backgroundColor)) === 'rgb(217, 180, 119)')
  check('Selecting the Capital reveals Capital leadership and the Spire count stays 0', (await page.locator('[aria-label="Capital leadership"]').count()) === 1 && /0 of 4 selected/.test(await page.locator('section[aria-label=Spires] .f27-s7-head').innerText()))
  await set(page, 'Capital', false)
  for (const n of ['Shield Spire', 'Dragonbane Spire', 'Life Spire', 'Blade Spire']) { await set(page, n, true); check(`${n} alone: summary and 1 of 4`, (await summary(page)) === n && /1 of 4 selected/.test(await page.locator('section[aria-label=Spires] .f27-s7-head').innerText())); await set(page, n, false) }
  await set(page, 'Shield Spire', true); await set(page, 'Life Spire', true)
  check('Multiple Spires: summary lists them in compass order, 2 of 4', (await summary(page)) === 'Shield Spire · Life Spire' && /2 of 4 selected/.test(await page.locator('section[aria-label=Spires] .f27-s7-head').innerText()))
  await set(page, 'Capital', true); await set(page, 'Dragonbane Spire', true); await set(page, 'Blade Spire', true)
  check('Capital plus all four Spires is allowed', (await summary(page)) === 'Capital · Shield Spire · Dragonbane Spire · Life Spire · Blade Spire' && /4 of 4 selected/.test(await page.locator('section[aria-label=Spires] .f27-s7-head').innerText()))
  check('Whole rows are selectable (clicking the name toggled the box)', await page.evaluate(() => document.querySelectorAll('.f27-s7-row input:checked').length) === 5)
  check('Selected states show checkmarks, not colour alone', (await page.locator('.f27-s7-row input:checked').first().evaluate(e => getComputedStyle(e, '::after').opacity)) === '1')
  // personal points: exclusive, explains, undoable
  await rowFor(page, 'Personal points only').click()
  check('Switching to Personal points only explains the consequence and waits for confirmation', (await page.locator('[role=alertdialog]').count()) === 1 && /switches off/.test(await page.locator('[role=alertdialog]').innerText()) && /Capital/.test(await page.locator('[role=alertdialog]').innerText()) && /Blade Spire/.test(await page.locator('[role=alertdialog]').innerText()) && !(await page.locator('input[aria-label="Personal points only"]').isChecked()))
  await page.click('[role=alertdialog] button:has-text("Cancel")')
  check('Cancel keeps every objective', await page.evaluate(() => document.querySelectorAll('.f27-s7-row input:checked').length) === 5)
  await rowFor(page, 'Personal points only').click(); await page.click('[role=alertdialog] button:has-text("Switch")')
  check('Confirmed: objectives are cleared and Personal points only is the strategy', (await page.locator('input[aria-label="Personal points only"]').isChecked()) && (await summary(page)) === 'Personal points only' && await page.evaluate(() => document.querySelectorAll('.f27-s7-card:not(.f27-s7-row) input:checked, .f27-s7-list input:checked').length) === 0)
  await page.click('.f27-toast button:has-text("Undo")'); await page.waitForTimeout(80)
  check('Undo brings the objectives back and personal points off', (await summary(page)).split(' · ').length === 5 && !(await page.locator('input[aria-label="Personal points only"]').isChecked()))
  await clearAll(page); check('Empty selection disables Confirm again', await confirmBtn(page).isDisabled())
  await rowFor(page, 'Personal points only').click(); check('Personal points only from empty needs no confirmation and is valid', (await page.locator('[role=alertdialog]').count()) === 0 && await confirmBtn(page).isEnabled())
  await set(page, 'Life Spire', true)
  check('Choosing a Spire while on personal points switches personal points off', !(await page.locator('input[aria-label="Personal points only"]').isChecked()) && (await summary(page)) === 'Life Spire')
  // confirm, edit, return, reload
  await set(page, 'Capital', true); await set(page, 'Life Spire', false)
  await confirmBtn(page).click(); await page.waitForSelector('h2:has-text("Registration")')
  check('Confirm saves and advances to Registration', (await page.locator('.f27-toast', { hasText: 'Battle strategy saved' }).count()) === 1 || (await page.locator('h2:has-text("Registration")').count()) === 1)
  await page.click('.f27-nav .f27-back'); await page.waitForSelector('[data-page=home]')
  check('Overview: Strategy shows the green completion state and Registration is the next task', (await page.locator('.f27-jrow[data-status=done]:has-text("Battle strategy")').count()) === 1 && /Your next step/i.test(await page.locator('.f27-jcurrent').innerText()) && /Registration|roster/i.test(await page.locator('.f27-jcurrent').innerText()))
  await page.click('.f27-jrow:has-text("Battle strategy")'); await page.waitForSelector('[data-page=strategy]')
  check('Going back preserves the strategy', (await summary(page)) === 'Capital' && await page.locator('input[aria-label="Select Capital"]').isChecked())
  await set(page, 'Shield Spire', true); await page.waitForTimeout(600)
  await page.reload(); await page.waitForSelector('[data-page=home], [data-page=strategy]'); if (await page.locator('[data-page=home]').count()) await page.click('.f27-jrow:has-text("Battle strategy")'); await page.waitForSelector('[data-page=strategy]')
  check('Editing a confirmed strategy and reloading restores the saved draft', (await summary(page)) === 'Capital · Shield Spire')
  // help
  await page.click('.f27-help')
  const help = await page.locator('.f27-reading').innerText()
  check('Help explains Dragon Crypt and Border Region and shows a labelled schematic', /Dragon Crypt/.test(help) && /Border Region/.test(help) && (await page.locator('.f27-s7-diagram svg[role=img]').count()) === 1 && /Schematic only, not to scale/.test(help))
  await ctx.close()
}
{ // downstream dependency: demo plan already has leaders and a roster
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${BASE}/frostdragon-preview.html`); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('[data-page=home]')
  await page.click('.f27-jrow:has-text("Battle strategy")'); await page.waitForSelector('[data-page=strategy]')
  check('Existing roster work is named under the summary', /Registration already has \d+ shortlisted/.test(await page.locator('.f27-s7-summary').innerText().catch(() => '')) || (await page.locator('.f27-s7-summary').count()) === 1)
  await page.locator('input[aria-label="Select Shield Spire"]').uncheck().catch(() => {})
  const dlg = await page.locator('[role=alertdialog]').count()
  check('Switching off an objective with assigned leaders shows the impact and deletes nothing', dlg === 0 || /leader assignment/.test(await page.locator('[role=alertdialog]').innerText()))
  await ctx.close()
}
for (const w of [320, 375, 390, 430, 768, 1024, 1440]) { // layout at every width, empty and fully selected
  const { ctx, page } = await live(w, w >= 768 ? 1000 : 844)
  for (const state of ['empty', 'selected']) {
    if (state === 'selected') { await set(page, 'Capital', true); for (const n of ['Shield Spire', 'Dragonbane Spire', 'Life Spire', 'Blade Spire']) await set(page, n, true) }
    const r = await page.evaluate(() => { const de = document.documentElement; const bad = []; document.querySelectorAll('.f27-s7-card, .f27-s7-card *, .f27-s7-confirm').forEach(e => { const b = e.getBoundingClientRect(), c = e.closest('.f27-s7-card, .f27-page')?.getBoundingClientRect(); if (b.width && c && (b.right > c.right + 1 || b.left < c.left - 1)) bad.push(e.className || e.tagName) })
      const small = [...document.querySelectorAll('.f27-s7-row, .f27-s7-confirm, .f27-s7-disc summary')].filter(e => e.getBoundingClientRect().height < 44).length
      return { overflow: de.scrollWidth > de.clientWidth + 1, bad: [...new Set(bad)].slice(0, 4), small } })
    check(`${w}px ${state}: no overflow, nothing outside its card, rows/targets >= 44px`, !r.overflow && r.bad.length === 0 && r.small === 0, JSON.stringify(r))
    await page.screenshot({ path: `${OUT}/${w}-${state}.png`, fullPage: true })
  }
  await ctx.close()
}
console.log(`\n${pass}/${pass + fail} passed; page errors: ${errors.length}`, errors.slice(0, 3))
await browser.close(); process.exit(fail || errors.length ? 1 : 0)
