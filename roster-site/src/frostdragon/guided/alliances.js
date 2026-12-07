import { derive } from './plan.js'
import { availabilityFor } from './readiness.js'
import { battleSlots } from './time.js'

export const STRATEGIES = [
  { id: 'primary', label: 'Strongest primary alliance', plain: 'Put the most Tier Troop Power into the primary alliance while support alliances still meet their minimums.' },
  { id: 'coverage', label: 'Sustained battle coverage', plain: 'Keep as many players as possible available in every half hour of the battle, in every alliance.' },
  { id: 'balanced', label: 'Balanced alliances', plain: 'Make alliances as even as possible in combined Tier Troop Power.' },
  { id: 'transfers', label: 'Fewest transfers', plain: 'Keep players in their home alliance wherever the plan allows.' },
]

// Lightweight evaluator used by the search. It mirrors the real checks (capacity, availability
// slots, transfers) without cloning the whole plan on every candidate move.
function prepare(plan) {
  const d = derive(plan)
  const slots = battleSlots(plan.event.battle)
  const alliances = plan.event.alliances
  const person = id => {
    const p = d.byId.get(id)
    return { id, tier: p.tierScore ?? 0, home: p.homeAlliance, full: slots.map(s => availabilityFor(plan, p, s) === 'full'), norah: p.norahL5 === true }
  }
  const units = Object.entries(plan.teams).map(([leaderId, t]) => ({
    leaderId, locked: plan.locks.teams.includes(leaderId), fixed: null,
    people: [leaderId, ...t.joiners, ...t.dedicated].map(person),
  })).sort((a, b) => a.leaderId.localeCompare(b.leaderId))
  const sharedPeople = Object.keys(plan.shared).map(id => ({ ...person(id), locked: plan.locks.players.includes(id), current: plan.shared[id] })).sort((a, b) => a.id.localeCompare(b.id))
  return { d, slots, alliances, units, sharedPeople, capacity: plan.event.capacity, primary: plan.event.primary, supportMin: plan.event.supportMinimum }
}

function placeShared(ctx, counts, assignment) {
  const free = Object.fromEntries(ctx.alliances.map(a => [a, ctx.capacity - (counts[a] ?? 0)]))
  const out = {}
  for (const p of ctx.sharedPeople) {
    let target = p.locked && p.current ? p.current : null
    if (!target && p.home && ctx.alliances.includes(p.home) && free[p.home] > 0) target = p.home
    target ??= [...ctx.alliances].sort((a, b) => free[b] - free[a] || a.localeCompare(b))[0]
    out[p.id] = target
    free[target] -= 1
  }
  return out
}

function evaluate(ctx, assignment, strategy) {
  const counts = Object.fromEntries(ctx.alliances.map(a => [a, 0]))
  const members = Object.fromEntries(ctx.alliances.map(a => [a, []]))
  let transfers = 0
  for (const u of ctx.units) {
    const a = assignment[u.leaderId]
    if (!a) continue
    counts[a] += u.people.length
    members[a].push(...u.people)
    transfers += u.people.filter(p => p.home && p.home !== a).length
  }
  const sharedPlacement = placeShared(ctx, counts, assignment)
  for (const p of ctx.sharedPeople) {
    const a = sharedPlacement[p.id]
    counts[a] += 1; members[a].push(p)
    if (p.home && p.home !== a) transfers += 1
  }
  let overflow = 0
  for (const a of ctx.alliances) overflow += Math.max(0, counts[a] - ctx.capacity)
  const bars = {}
  for (const a of ctx.alliances) {
    bars[a] = ctx.slots.map((_, i) => ({ head: members[a].filter(p => p.full[i]).length, tier: members[a].filter(p => p.full[i]).reduce((s, p) => s + p.tier, 0) }))
  }
  const minHead = a => Math.min(...bars[a].map(b => b.head))
  const minTier = a => Math.min(...bars[a].map(b => b.tier))
  const total = a => members[a].reduce((s, p) => s + p.tier, 0)
  const supportShort = ctx.alliances.filter(a => a !== ctx.primary).reduce((s, a) => s + Math.max(0, ctx.supportMin - counts[a]), 0)
  const allMinHead = Math.min(...ctx.alliances.map(minHead))
  const sumMinHead = ctx.alliances.reduce((s, a) => s + minHead(a), 0)
  const spread = Math.max(...ctx.alliances.map(total)) - Math.min(...ctx.alliances.map(total))
  // Tuples compare lexicographically; larger is better. Feasibility always comes first.
  const base = [-overflow, -supportShort]
  const tuple = {
    primary: [...base, minTier(ctx.primary), total(ctx.primary), allMinHead, -transfers],
    coverage: [...base, allMinHead, sumMinHead, -transfers],
    balanced: [...base, -Math.round(spread * 10), allMinHead, -transfers],
    transfers: [...base, -transfers, allMinHead],
  }[strategy]
  return { tuple, counts, transfers, overflow, supportShort, minHead: Object.fromEntries(ctx.alliances.map(a => [a, minHead(a)])),
    total: Object.fromEntries(ctx.alliances.map(a => [a, Math.round(total(a) * 10) / 10])), sharedPlacement }
}

const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false }

// Joint search over every team and alliance at once: greedy baseline, then bounded local search
// (single moves and pair swaps). Deterministic: fixed iteration order, game-ID tie-breaks.
export function suggestAlliances(plan, strategy = plan.strategy, { budget = 4000 } = {}) {
  const ctx = prepare(plan)
  const fixedLocked = u => (u.locked && plan.teams[u.leaderId].alliance) ? plan.teams[u.leaderId].alliance : null
  const movable = ctx.units.filter(u => !fixedLocked(u))
  const start = Object.fromEntries(ctx.units.map(u => [u.leaderId, fixedLocked(u)]))

  const need = ctx.units.reduce((n, u) => n + u.people.length, 0) + ctx.sharedPeople.length
  const infeasible = need > ctx.capacity * ctx.alliances.length
    ? [`There are ${need} players to place but only ${ctx.capacity * ctx.alliances.length} places across ${ctx.alliances.length} alliances.`] : []

  // Greedy baseline: largest combined Tier Troop Power first, into the alliance with the most room
  // (the primary alliance first under the primary strategy).
  const greedy = { ...start }
  const load = Object.fromEntries(ctx.alliances.map(a => [a, 0]))
  for (const u of ctx.units) if (greedy[u.leaderId]) load[greedy[u.leaderId]] += u.people.length
  const order = [...movable].sort((a, b) => b.people.reduce((s, p) => s + p.tier, 0) - a.people.reduce((s, p) => s + p.tier, 0) || a.leaderId.localeCompare(b.leaderId))
  for (const u of order) {
    const options = [...ctx.alliances].sort((x, y) => (strategy === 'primary' ? (y === ctx.primary) - (x === ctx.primary) : 0)
      || (strategy === 'transfers' ? 0 : load[x] - load[y]) || x.localeCompare(y))
    const best = strategy === 'transfers'
      ? options.sort((x, y) => u.people.filter(p => p.home && p.home !== x).length - u.people.filter(p => p.home && p.home !== y).length || x.localeCompare(y)).find(a => load[a] + u.people.length <= ctx.capacity)
      : options.find(a => load[a] + u.people.length <= ctx.capacity)
    const pick = best ?? [...ctx.alliances].sort((x, y) => load[x] - load[y] || x.localeCompare(y))[0]
    greedy[u.leaderId] = pick
    load[pick] += u.people.length
  }
  const baseline = evaluate(ctx, greedy, strategy)

  let current = { ...greedy }
  let score = baseline
  let evaluations = 1
  let improved = true
  while (improved && evaluations < budget) {
    improved = false
    for (const u of movable) {
      for (const a of ctx.alliances) {
        if (a === current[u.leaderId] || evaluations >= budget) continue
        const trial = { ...current, [u.leaderId]: a }
        const result = evaluate(ctx, trial, strategy); evaluations++
        if (better(result.tuple, score.tuple)) { current = trial; score = result; improved = true }
      }
    }
    for (let i = 0; i < movable.length; i++) for (let j = i + 1; j < movable.length; j++) {
      const x = movable[i].leaderId, y = movable[j].leaderId
      if (current[x] === current[y] || evaluations >= budget) continue
      const trial = { ...current, [x]: current[y], [y]: current[x] }
      const result = evaluate(ctx, trial, strategy); evaluations++
      if (better(result.tuple, score.tuple)) { current = trial; score = result; improved = true }
    }
  }
  const moves = ctx.units.filter(u => plan.teams[u.leaderId].alliance !== current[u.leaderId]).map(u => ({ leaderId: u.leaderId, from: plan.teams[u.leaderId].alliance, to: current[u.leaderId] }))
  return {
    strategy, assignment: current, shared: score.sharedPlacement, moves,
    baseline: { tuple: baseline.tuple, ...summary(baseline) }, result: { tuple: score.tuple, ...summary(score) },
    beatsBaseline: better(score.tuple, baseline.tuple), evaluations,
    status: infeasible.length ? 'infeasible' : evaluations >= budget ? 'budget-reached' : 'local-optimum',
    statusText: infeasible.length ? infeasible[0] : evaluations >= budget ? 'Search stopped at its time budget; this is the best plan found, not proven best.' : 'No single move or swap improves this plan. It is a good plan, not proven to be the best possible.',
    infeasible,
  }
}
const summary = r => ({ counts: r.counts, transfers: r.transfers, minHead: r.minHead, total: r.total, overflow: r.overflow })

export function applyAllianceSuggestion(plan, suggestion) {
  const next = structuredClone(plan)
  for (const [leaderId, alliance] of Object.entries(suggestion.assignment)) if (next.teams[leaderId] && alliance) next.teams[leaderId].alliance = alliance
  for (const [id, alliance] of Object.entries(suggestion.shared)) if (id in next.shared && !next.locks.players.includes(id)) next.shared[id] = alliance
  next.revision += 1
  next.audit = [...next.audit.slice(-199), { revision: next.revision, note: `Alliances suggested (${suggestion.strategy})` }]
  return next
}

// What a move would do to every alliance, before anything is applied.
export function previewTeamMove(plan, leaderId, toAlliance, reduceFn) {
  const before = derive(plan).allianceStats
  const next = reduceFn(plan, { type: 'setTeamAlliance', args: [leaderId, toAlliance] })
  const after = derive(next).allianceStats
  const t = derive(next).teamStats[leaderId]
  return {
    alliances: plan.event.alliances.map(a => ({ alliance: a, before: before[a], after: after[a],
      deltaTier: Math.round((after[a].tier.total - before[a].tier.total) * 10) / 10,
      deltaCity: after[a].cityPower - before[a].cityPower, deltaCount: after[a].count - before[a].count })),
    transfers: t ? [...plan.teams[leaderId].joiners, ...plan.teams[leaderId].dedicated, leaderId].filter(id => { const h = derive(next).byId.get(id)?.homeAlliance; return h && h !== toAlliance }).length : 0,
    leaves: before[plan.teams[leaderId].alliance ?? ''] ? plan.teams[leaderId].alliance : null,
  }
}
