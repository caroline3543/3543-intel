// Monte Carlo audit of the Frostdragon V2.7 planner. Each trial perturbs the registration data
// (unconfirmed times, trimmed windows, missing leader flags), chooses 0-4 spires, builds a plan with the
// app's suggestions ("smart") and with a deliberately naive procedure ("naive"), then plays the battle
// day 20 times with random no-shows drawn from each player's attendance. Plans are compared pairwise.
// Usage: node tests/3573-frostdragon-v27-montecarlo.mjs [trials=300] [seed=1] [out=docs/frostdragon-v27-montecarlo.json]
import { readFileSync, writeFileSync } from 'node:fs'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan, reduce, derive } from '../roster-site/src/frostdragon/guided/plan.js'
import { scoreAll } from '../roster-site/src/frostdragon/guided/scoring.js'
import { recommendShortlist } from '../roster-site/src/frostdragon/guided/shortlist.js'
import { suggestLeaders, suggestTeams, applyTeamSuggestion } from '../roster-site/src/frostdragon/guided/suggest.js'
import { suggestAlliances, applyAllianceSuggestion } from '../roster-site/src/frostdragon/guided/alliances.js'
import { analyse } from '../roster-site/src/frostdragon/guided/readiness.js'
import { SLOT } from '../roster-site/src/frostdragon/guided/time.js'

const raw = n => JSON.parse(readFileSync(new URL(`../roster-site/src/frostdragon/guided/fixtures/applicants-${n}.json`, import.meta.url)))
const step = (plan, type, ...args) => reduce(plan, { type, args })
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

function perturb(players, battle, r) {
  return players.map(p => {
    let availability = p.availability
    if (availability && r() < 0.15) availability = null                       // never confirmed their times
    else if (availability) {
      availability = availability.filter(() => r() > 0.2).map(w => ({ start: w.start + (r() < 0.3 ? SLOT * Math.floor(r() * 3) : 0), end: w.end - (r() < 0.3 ? SLOT * Math.floor(r() * 3) : 0) })).filter(w => w.end > w.start)
    }
    return { ...p, availability, norahL5: p.norahL5 === true && r() < 0.05 ? null : p.norahL5, potentialLeader: p.potentialLeader && r() < 0.1 ? false : p.potentialLeader }
  })
}

function baseline(dataset, r) {
  const parsed = parseApplicantFile(raw(dataset))
  parsed.players = perturb(parsed.players, parsed.event.battle, r)
  let plan = createPlan(parsed, `applicants-${dataset}`)
  const scores = scoreAll(plan.players, plan.event.battle, plan.weights, plan.healingTargets)
  plan = step(plan, 'applyShortlist', recommendShortlist(plan.players, scores, { battle: plan.event.battle, targetParticipants: plan.event.targetParticipants,
    targetLeaders: plan.event.targetLeaders, minNorah: plan.event.minNorah, capacityTotal: plan.event.capacity * plan.event.alliances.length, reservesTarget: plan.event.reservesTarget }))
  plan = step(plan, 'approveSelection')
  const k = Math.floor(r() * 5)
  return step(plan, 'setSpires', Array.from({ length: k }, (_, i) => i + 1))
}

export function smartPlan(plan, strategy = 'coverage') {
  for (const p of suggestLeaders(plan).proposals) plan = step(plan, 'assignLeader', p)
  plan = applyTeamSuggestion(plan, suggestTeams(plan))
  return applyAllianceSuggestion(plan, suggestAlliances(plan, strategy))
}

// Naive: leaders in ID order, no scheduled replacements, joiners dealt round-robin, teams spread over alliances in turn.
export function naivePlan(plan) {
  const d0 = derive(plan)
  const free = d0.unassignedLeaders.slice().sort()
  plan.objectives.forEach((o, i) => { if (free[i]) plan = step(plan, 'assignLeader', { objectiveId: o.id, leaderId: free[i], role: 'primary' }) })
  const next = structuredClone(plan)
  const leaders = Object.keys(next.teams).sort()
  const alliances = next.event.alliances
  leaders.forEach((id, i) => { next.teams[id].alliance = alliances[i % alliances.length] })
  const pool = derive(next).unallocated.slice().sort()
  pool.forEach((id, i) => { if (leaders.length) next.teams[leaders[i % leaders.length]].joiners.push(id) })
  next.selection.reserves.forEach((id, i) => { next.shared[id] = alliances[i % alliances.length] })
  return next
}

function metrics(plan) {
  const a = analyse(plan)
  const t = a.timeline
  const obj = plan.objectives.length
  const leaderGap = t.reduce((n, s) => n + s.gaps.length, 0) / Math.max(1, t.length * obj)
  const capitalGap = t.reduce((n, s) => n + s.gaps.filter(g => g.objectiveId === 'capital').length, 0) / Math.max(1, t.length)
  // Norah seats short as a share of ALL seats the objectives need. A half hour with no leader leaves every seat unfilled,
  // so a plan cannot look good on Norah just by having fewer rallies running.
  const per = plan.event.norahPerRally
  let seats = 0, short = 0
  for (const s of t) for (const o of plan.objectives) {
    seats += per
    if (s.gaps.some(g => g.objectiveId === o.id)) { short += per; continue }
    const row = s.norah.filter(r => r.objectiveId === o.id)
    short += row.length ? Math.max(...row.map(r => r.shortage)) : 0
  }
  const stats = derive(plan).allianceStats
  const overCap = Object.values(stats).filter(x => x.count > x.capacity).length
  return { errors: a.summary.errors, unresolved: a.summary.unresolved, leaderGap, capitalGap, norahShort: seats ? short / seats : 0, overCap }
}

function battleDay(plan, r, draws = 20) {
  const out = []
  for (let i = 0; i < draws; i++) {
    const next = structuredClone(plan)
    next.players = next.players.map(p => {
      const miss = Math.min(0.5, Math.max(0.03, p.attendancePercent == null ? 0.15 : 1 - p.attendancePercent / 100))
      return r() < miss ? { ...p, availability: [] } : p
    })
    const m = metrics(next)
    out.push({ ...m, ok: m.capitalGap === 0 && m.norahShort <= 0.1 })
  }
  const mean = k => out.reduce((n, x) => n + x[k], 0) / out.length
  return { leaderGap: mean('leaderGap'), capitalGap: mean('capitalGap'), norahShort: mean('norahShort'), ok: out.filter(x => x.ok).length / out.length }
}

// Structural invariants that must hold for every generated plan.
function invariants(plan) {
  const bad = []
  const d = derive(plan)
  const placed = [...d.placement.keys()]
  if (new Set(placed).size !== placed.length) bad.push('player placed twice')
  const want = new Set([...plan.selection.participants, ...plan.selection.reserves])
  for (const id of placed) if (!want.has(id)) bad.push('placed player is not selected')
  for (const [lid, t] of Object.entries(plan.teams)) if (!d.leaderIds.has(lid) || [...t.joiners, ...t.dedicated].includes(lid)) bad.push('team/leader inconsistency')
  return bad
}

const q = (a, f) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * f))] }
const mean = a => a.reduce((n, x) => n + x, 0) / (a.length || 1)
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))) }

export function runMonteCarlo({ trials = 300, seed = 1, datasets = [56, 180] } = {}) {
  const report = { trials, seed, datasets: {}, invariantViolations: [] }
  for (const dataset of datasets) {
    const rows = []
    for (let i = 0; i < trials; i++) {
      const r = rng(seed * 100003 + dataset * 1009 + i)
      const base = baseline(dataset, r)
      const t0 = performance.now()
      const smart = smartPlan(base)
      const ms = performance.now() - t0
      const naive = naivePlan(base)
      for (const [name, plan] of [['smart', smart], ['naive', naive]]) for (const v of invariants(plan)) report.invariantViolations.push({ dataset, trial: i, name, v })
      rows.push({ ms, smart: { ...metrics(smart), day: battleDay(smart, r) }, naive: { ...metrics(naive), day: battleDay(naive, r) }, objectives: base.objectives.length })
    }
    const col = (who, f) => rows.map(x => f(x[who]))
    const summarise = who => ({
      noBlockingErrors: mean(col(who, m => m.errors === 0 ? 1 : 0)),
      meanErrors: mean(col(who, m => m.errors)),
      meanLeaderGapShare: mean(col(who, m => m.leaderGap)),
      meanCapitalGapShare: mean(col(who, m => m.capitalGap)),
      meanNorahShortShare: mean(col(who, m => m.norahShort)),
      overCapacityTrials: mean(col(who, m => m.overCap > 0 ? 1 : 0)),
      battleDaySuccess: mean(col(who, m => m.day.ok)),
      battleDayCapitalGap: mean(col(who, m => m.day.capitalGap)),
      battleDayNorahShort: mean(col(who, m => m.day.norahShort)),
    })
    const paired = f => { const d = rows.map(x => f(x.smart) - f(x.naive)); return { mean: mean(d), se: sd(d) / Math.sqrt(d.length) } }
    report.datasets[dataset] = {
      smart: summarise('smart'), naive: summarise('naive'),
      pairedDifference: { battleDaySuccess: paired(m => m.day.ok), battleDayCapitalGap: paired(m => m.day.capitalGap), norahShortShare: paired(m => m.norahShort) },
      planMsP50: q(rows.map(x => x.ms), 0.5), planMsP95: q(rows.map(x => x.ms), 0.95),
    }
  }
  return report
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [trials = 300, seed = 1, out = 'docs/frostdragon-v27-montecarlo.json'] = process.argv.slice(2)
  const report = runMonteCarlo({ trials: Number(trials), seed: Number(seed) })
  writeFileSync(out, JSON.stringify(report, null, 2))
  for (const [ds, r] of Object.entries(report.datasets)) {
    console.log(`\n=== ${ds} applicants, ${report.trials} trials ===`)
    console.table({ smart: r.smart, naive: r.naive })
    console.log('paired smart - naive:', JSON.stringify(r.pairedDifference), `plan time p50/p95 ${r.planMsP50.toFixed(0)}/${r.planMsP95.toFixed(0)} ms`)
  }
  console.log('invariant violations:', report.invariantViolations.length, report.invariantViolations.slice(0, 3))
}
