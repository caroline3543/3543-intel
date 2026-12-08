import { derive, assignedLeaderIds, isLeaderCandidate } from './plan.js'
import { availabilityFor, activeLeaderAt } from './readiness.js'
import { battleSlots, coveredMs, mergeWindows } from './time.js'

const byId = (a, b) => a.id.localeCompare(b.id)

const strength = p => p.tierScore ?? -1
const coverage = (plan, p) => coveredMs(mergeWindows(p.availability, plan.event.battle))

// Leaders are designated by people; this only proposes. The Capital goes to the strongest leader
// (highest Tier Troop Power) who is available for at least half of the battle, then each spire in the
// order the alliance leader listed them. Gaps in a primary's availability are filled with the strongest
// candidate who covers that exact gap. Every proposal carries a plain-language reason.
export function suggestLeaders(plan) {
  const d = derive(plan)
  const slots = battleSlots(plan.event.battle)
  const battleMs = slots.length * (slots[0] ? slots[0].end - slots[0].start : 1)
  const candidates = d.unassignedLeaders.map(id => d.byId.get(id)).sort((a, b) =>
    strength(b) - strength(a) || coverage(plan, b) - coverage(plan, a) || byId(a, b))
  const free = new Set(candidates.map(c => c.id))
  const proposals = []
  const take = (leader, role, from, to, objective, reason) => {
    free.delete(leader.id)
    proposals.push({ objectiveId: objective.id, leaderId: leader.id, role, ...(from ? { from, to } : {}), reason })
  }
  const power = p => p.tierScore == null ? 'Tier Troop Power not shared' : `Tier Troop Power ${p.tierScore.toFixed(1)}`
  const open = plan.objectives.filter(o => !plan.leaders[o.id]?.primary)
  for (const objective of open) {
    const list = candidates.filter(c => free.has(c.id))
    if (!list.length) break
    const firstChoice = list.find(c => battleMs > 0 && coverage(plan, c) >= battleMs / 2) ?? list.slice().sort((a, b) => coverage(plan, b) - coverage(plan, a))[0]
    const primary = firstChoice
    const rank = objective.kind === 'capital' ? 'Strongest available leader' : 'Next strongest available leader'
    take(primary, 'primary', null, null, objective, `${rank} (${power(primary)}).`)
    const mine = new Set(slots.filter(s => availabilityFor(plan, primary, s) === 'full').map(s => s.start))
    let gapStart = null
    const gaps = []
    for (const s of slots) {
      if (!mine.has(s.start)) gapStart ??= s.start
      else if (gapStart != null) { gaps.push([gapStart, s.start]); gapStart = null }
    }
    if (gapStart != null) gaps.push([gapStart, plan.event.battle.end])
    for (const [from, to] of gaps) {
      const inGap = slots.filter(s => s.start >= from && s.end <= to)
      const sub = candidates.find(c => free.has(c.id) && inGap.every(s => availabilityFor(plan, c, s) === 'full'))
      if (sub) take(sub, 'handover', from, to, objective, `Available for the whole gap in ${primary.username}'s time.`)
    }
  }
  // Remaining leaders (up to the event's target) become flexible support, spread across objectives.
  const already = assignedLeaderIds(plan).size + proposals.length
  const wanted = Math.max(0, plan.event.targetLeaders - already)
  const objectives = plan.objectives
  let n = 0
  for (const c of candidates) {
    if (n >= wanted || !objectives.length) break
    if (!free.has(c.id)) continue
    take(c, 'flexible', null, null, objectives[n % objectives.length], 'Spare leader: conditional support, not a scheduled takeover.')
    n += 1
  }
  const unused = candidates.filter(c => free.has(c.id))
  return { proposals, unused: unused.map(c => c.id) }
}

// Half-hour stretches of an objective where nobody confirmed is leading.
export function coverageGaps(plan, objectiveId) {
  const gaps = []
  let cur = null
  for (const s of battleSlots(plan.event.battle)) {
    const a = activeLeaderAt(plan, objectiveId, s)
    const ok = a && availabilityFor(plan, plan.players.find(p => p.id === a.leaderId), s) === 'full'
    if (!ok) { if (cur && cur.to === s.start) cur.to = s.end; else { cur = { from: s.start, to: s.end }; gaps.push(cur) } }
  }
  return gaps
}

// Who can stand in. For each uncovered stretch: leaders who are confirmed for all of it. Plus backups for
// the whole objective: how many half hours each unassigned leader could cover.
export function substitutesFor(plan, objectiveId) {
  const d = derive(plan)
  const slots = battleSlots(plan.event.battle)
  const cfg = plan.leaders[objectiveId] ?? { primary: null, handovers: [], flexible: [] }
  const taken = new Set([cfg.primary, ...cfg.handovers.map(h => h.leaderId)])
  const pool = [...new Set([...d.unassignedLeaders, ...cfg.flexible])].filter(id => !taken.has(id)).map(id => d.byId.get(id))
  const gaps = coverageGaps(plan, objectiveId).map(g => {
    const inGap = slots.filter(s => s.start >= g.from && s.end <= g.to)
    const candidates = pool.filter(p => inGap.every(s => availabilityFor(plan, p, s) === 'full'))
      .sort((a, b) => strength(b) - strength(a) || byId(a, b)).map(p => p.id)
    const partial = pool.filter(p => !candidates.includes(p) && inGap.some(s => availabilityFor(plan, p, s) === 'full'))
      .map(p => ({ id: p.id, covers: inGap.filter(s => availabilityFor(plan, p, s) === 'full').length, of: inGap.length }))
      .sort((a, b) => b.covers - a.covers || a.id.localeCompare(b.id))
    return { ...g, candidates, partial: partial.slice(0, 3) }
  })
  const backups = pool.map(p => ({ id: p.id, covers: slots.filter(s => availabilityFor(plan, p, s) === 'full').length, of: slots.length }))
    .filter(b => b.covers > 0).sort((a, b) => b.covers - a.covers || a.id.localeCompare(b.id)).slice(0, 4)
  return { gaps, backups }
}

export function applyLeaderProposals(plan, proposals, reduceFn) {
  return proposals.reduce((current, p) => reduceFn(current, { type: 'assignLeader', args: [p] }), plan)
}

// Deal shortlisted joiners to teams: Norah-eligible players first (so every team can staff rallies), then by
// Tier Troop Power in snake order so teams stay balanced. Locked players stay where they are. The waitlist is
// never allocated; only shortlisted players are placed.
export function suggestTeams(plan) {
  const d = derive(plan)
  const leaders = [...d.leaderIds].filter(id => plan.teams[id]).sort()
  if (!leaders.length) return { teams: {}, notes: ['Assign rally leaders first.'] }
  const locked = new Set(plan.locks.players)
  const teams = Object.fromEntries(leaders.map(id => [id, { joiners: plan.teams[id].joiners.filter(x => locked.has(x)), alliance: plan.teams[id].alliance }]))
  const placed = new Set([...leaders, ...Object.values(teams).flatMap(t => t.joiners)])
  const pool = plan.selection.participants.filter(id => !placed.has(id)).map(id => d.byId.get(id)).sort((a, b) => (b.tierScore ?? -1) - (a.tierScore ?? -1) || byId(a, b))
  const cap = plan.event.joinersPerTeam > 0 ? plan.event.joinersPerTeam : Math.ceil((pool.length + leaders.reduce((n, id) => n + teams[id].joiners.length, 0)) / leaders.length)
  const stats = id => {
    const members = [d.byId.get(id), ...teams[id].joiners.map(x => d.byId.get(x))]
    return { size: teams[id].joiners.length, norah: members.filter(m => m.norahL5 === true).length,
      tier: members.reduce((s, m) => s + (m.tierScore ?? 0), 0) }
  }
  const mateTeam = player => leaders.find(id => teams[id].joiners.includes(player.preferredTeammateId) || id === player.preferredTeammateId)
  const place = player => {
    const open = leaders.filter(id => stats(id).size < cap)
    if (!open.length) return false
    const mate = mateTeam(player)
    let pick = mate && open.includes(mate) ? mate : null
    pick ??= [...open].sort((a, b) => {
      const sa = stats(a), sb = stats(b)
      return (player.norahL5 === true ? sa.norah - sb.norah : 0) || sa.tier - sb.tier || a.localeCompare(b)
    })[0]
    teams[pick].joiners.push(player.id)
    return true
  }
  const left = []
  for (const p of [...pool.filter(p => p.norahL5 === true), ...pool.filter(p => p.norahL5 !== true)]) if (!place(p)) left.push(p)
  return { teams, notes: left.length ? [`${left.length} shortlisted players did not fit the team size.`] : [] }
}

export function applyTeamSuggestion(plan, suggestion) {
  const next = structuredClone(plan)
  for (const [leaderId, t] of Object.entries(suggestion.teams)) {
    next.teams[leaderId] = { ...next.teams[leaderId], joiners: t.joiners }
  }
  next.revision += 1
  next.audit = [...next.audit.slice(-199), { revision: next.revision, note: 'Teams suggested' }]
  return next
}
