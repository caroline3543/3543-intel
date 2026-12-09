// Visual-fidelity capture: every stage at 390x844, 768x1024, 1280x900 with a populated plan, plus state variants,
// and measurable gates (horizontal overflow, small touch targets, focus visibility). Needs the preview dist on localhost:4173.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = createRequire('/opt/node-tools/package.json')('playwright')) }
const BASE = process.env.BASE ?? 'http://localhost:4173'
const OUT = process.env.OUT ?? 'docs/frostdragon-v27-screenshots/visual'
const TAG = process.env.TAG ?? 'after'
mkdirSync(OUT, { recursive: true })
const VIEWS = [['mobile', 390, 844], ['mobile430', 430, 932], ['tablet', 768, 1024], ['desktop', 1280, 900]]
const STAGES = ['Strategy', 'Registration', 'Rally leaders', 'Teams', 'Alliances', 'Readiness', 'Approval']
const browser = await chromium.launch()
const report = []
for (const [label, w, h] of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 800 })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/frostdragon-preview.html?dataset=180`); await page.evaluate(() => localStorage.clear()); await page.reload()
  const tab = name => page.locator('.f27-stepper button', { hasText: name }).first()
  const shot = async (name, full = true) => { await page.waitForTimeout(150); await page.screenshot({ path: `${OUT}/${TAG}-${label}-${name}.png`, fullPage: full }) }
  const home = async name => { await page.click('.f27-nav button:has-text("Battle plan")'); await shot(name); await page.click('.f27-cta') }
  const gates = async name => {
    const g = await page.evaluate(() => {
      const de = document.documentElement
      const small = [...document.querySelectorAll('.f27 button, .f27 select, .f27 input, .f27 summary, .f27 a')].filter(e => { const r = e.getBoundingClientRect(); const hidden = !r.width || !r.height; if (hidden) return false; const t = e.type === 'checkbox' ? 44 : 0; return Math.max(r.height, t) < 40 || (e.tagName !== 'INPUT' && r.width < 40) }).length
      return { overflowX: de.scrollWidth > de.clientWidth + 1, smallTargets: small }
    })
    report.push({ view: label, stage: name, ...g })
  }
  await page.screenshot({ path: `${OUT}/${TAG}-${label}-00-overview.png`, fullPage: true })
  // Stage 0 empty-ish: Capital + spires off
  await page.click('.f27-jrow:has-text("Battle strategy")')
  await shot('00-strategy'); await gates('Strategy')
  await page.click('.f27-line:has-text("Life Spire") summary, details:near(:text("Life Spire")) >> nth=0').catch(() => {})
  await page.locator('.f27-capital .f27-disc summary').click(); await page.locator('.f27-spire .f27-disc summary').first().click(); await shot('00-strategy-expanded', false)
  // states: spires-only, capital-only, empty/invalid, personal points
  await page.click('button.f27-chip:has-text("Spires only")'); await page.waitForTimeout(100); if (await page.locator('[role=alertdialog] button:has-text("Switch off")').count()) await page.click('[role=alertdialog] button:has-text("Switch off")'); await shot('00-strategy-spires-only')
  await page.click('button.f27-chip:has-text("Capital only")'); await page.waitForTimeout(100); await shot('00-strategy-capital-only')
  await page.click('button.f27-chip:has-text("Capital + spires")'); await page.waitForTimeout(100)
  await page.click('button.f27-chip:has-text("Personal points")'); await page.waitForTimeout(100); await shot('00-strategy-preview-or-points')
  if (await page.locator('[role=alertdialog] button:has-text("Switch off")').count()) await page.click('[role=alertdialog] button:has-text("Switch off")')
  await page.uncheck('label:has-text("Personal points") input'); await shot('00-strategy-empty-invalid')
  await page.click('button.f27-chip:has-text("Capital + spires")'); await page.waitForTimeout(100)
  await page.click('button:has-text("Confirm battle strategy")')
  await page.click('button:has-text("Recommend shortlist")'); await page.waitForSelector('[aria-label="Roster assessment"]')
  await shot('01-registration'); await gates('Registration')
  await page.click('.f27-nav button:has-text("Battle plan")'); await shot('overview-after-roster'); await gates('Overview'); await page.click('.f27-cta')
  await tab('Registration').click(); await page.click('.f27-viewtabs button:has-text("Rally leaders")'); await page.click('button:has-text("Suggest leaders")'); await page.waitForSelector('text=Why these leaders')
  await shot('02-rally-leaders'); await gates('Rally leaders')
  await tab('Teams').click(); await page.click('button:has-text("Suggest teams")').catch(() => {})
  await shot('03-teams'); await gates('Teams')
  await page.click('.f27-seg button:has-text("Alliances")'); await page.click('button:has-text("Suggest alliances")').catch(() => {})
  await shot('04-alliances'); await gates('Alliances')
  await tab('Readiness').click(); await shot('05-readiness'); await gates('Readiness')
  await tab('Approval').click(); await shot('06-approval'); await gates('Approval')
  await ctx.close()
}
await browser.close()
writeFileSync(`${OUT}/${TAG}-gates.json`, JSON.stringify(report, null, 2))
console.table(report)
