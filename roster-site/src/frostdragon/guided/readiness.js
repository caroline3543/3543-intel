import { derive, assignedLeaderIds, hasScope } from './plan.js'
import { availabilityAt, battleSlots, clock, clockRange, mergeWindows } from './time.js'
import { healingScore } from './scoring.js'

// Everything here is derived from the plan; nothing is stored. Scheduled availability is
// never presented as actual attendance.

export function activeLeaderAt(plan, objectiveId, slot) {
  const cfg = plan.leaders[objectiveId]
  if (!cfg) return null
  const handover = cfg.handovers.find(h => h.from <= slot.start && h.to >= slot.end)
  if (handover) return { leaderId: handover.leaderId, source: 'handover' }
  return cfg.primary ? { leaderId: cfg.primary, source: 'primary' } : null
}

function windowsOf(plan, player) { return mergeWindows(player.availability, plan.event.battle) }
export function availabilityFor(plan, player, slot) { return availabilityAt(windowsOf(plan, player), slot) }

// Unique concurrent Norah matching. Candidates are tried regular → dedicated → shared, but the
// matching is a global maximum (augmenting paths), so a greedy dead end can never hide a valid assignment.
export function matchNorah(plan, d, rallies, slot) {
  const byAlliance = new Map()
  for (const rally of rallies) {
    if (!rally.alliance) continue
    byAlliance.set(rally.alliance, [...(byAlliance.get(rally.alliance) ?? []), rally])
  }
  const results = []
  for (const [alliance, group] of [...byAlliance].sort(([a], [b]) => a.localeCompare(b))) {
    const sharedPool = Object.entries(plan.shared).filter(([, a]) => a === alliance).map(([id]) => id).sort()
    const slots = []
    const leaders = new Set(group.map(r => r.leaderId))
    const ok = id => {
      const p = d.byId.get(id)
      return p && p.norahL5 === true && !leaders.has(id) && availabilityFor(plan, p, slot) === 'full'
    }
    for (const rally of group.sort((a, b) => a.objectiveId.localeCompare(b.objectiveId))) {
      const team = plan.teams[rally.leaderId] ?? { joiners: [], dedicated: [] }
      const candidates = [
        ...team.joiners.filter(ok).map(id => ({ id, source: 'regular' })),
        ...team.dedicated.filter(ok).map(id => ({ id, source: 'dedicated' })),
        ...sharedPool.filter(ok).map(id => ({ id, source: 'shared' })),
      ]
      for (let k = 0; k < plan.event.norahPerRally; k++) slots.push({ rally, candidates, taken: null })
    }
    const owner = new Map()
    const augment = (slotIndex, seen) => {
      for (const c of slots[slotIndex].candidates) {
        if (seen.has(c.id)) continue
        seen.add(c.id)
        if (!owner.has(c.id) || augment(owner.get(c.id), seen)) { owner.set(c.id, slotIndex); slots[slotIndex].taken = c; return true }
      }
      return false
    }
    // Fix up `taken` after reassignments: rebuild from owner map.
    slots.forEach((_, i) => augment(i, new Set()))
    for (const s of slots) s.taken = null
    for (const [id, i] of owner) slots[i].taken = slots[i].candidates.find(c => c.id === id)
    for (const rally of group) {
      const mine = slots.filter(s => s.rally === rally)
      const matched = mine.filter(s => s.taken).map(s => s.taken)
      const unconfirmed = [...(plan.teams[rally.leaderId]?.joiners ?? []), ...(plan.teams[rally.leaderId]?.dedicated ?? []), ...sharedPool]
        .filter(id => { const p = d.byId.get(id); return p && p.norahL5 == null && availabilityFor(plan, p, slot) === 'full' })
      results.push({ ...rally, alliance, matched, shortage: plan.event.norahPerRally - matched.length, unconfirmed })
    }
  }
  return results
}

export function analyse(plan) {
  const d = derive(plan)
  const battle = plan.event.battle
  const slots = battleSlots(battle)
  const exceptions = []
  const push = e => exceptions.push({ ackable: e.severity !== 'error', ...e, acknowledged: plan.acks.find(a => a.key === e.key) ?? null })
  const name = id => d.byId.get(id)?.username ?? id
  if (!hasScope(plan)) push({ key: 'strategy:empty', severity: 'error', stage: 'objectives', title: 'Nothing is planned yet',
    why: 'A battle plan needs at least one objective or support responsibility.', action: 'Choose an objective, or a support job such as personal points.' })
  const tyrantId = plan.tyrant?.candidateId
  const capitalLead = plan.leaders.capital?.primary
  if (tyrantId && plan.objectives.some(o => o.id === 'capital') && tyrantId !== capitalLead) push({ key: `tyrant:${tyrantId}`, severity: 'warning', stage: 'objectives', title: `${name(tyrantId)} is the Tyrant candidate but does not lead the Capital rally`,
    why: 'Occupation credit goes to the rally captain, so the candidate should lead the Capital.', action: `Make ${name(tyrantId)} the Capital primary leader, or accept this.` })
  if (tyrantId && !plan.objectives.some(o => o.id === 'capital')) push({ key: `tyrant:${tyrantId}`, severity: 'warning', stage: 'objectives', title: 'A Tyrant candidate is set but the Capital is not being attacked',
    why: 'The Tyrant path needs the Capital.', action: 'Switch the Capital on, or clear the candidate.' })

  // --- Structural errors -------------------------------------------------------------------
  for (const [alliance, s] of Object.entries(d.allianceStats)) {
    if (s.overCapacity) push({ key: `capacity:${alliance}`, severity: 'error', stage: 'alliances', alliance,
      title: `${alliance} has ${s.count} players but only ${s.capacity} places`,
      why: 'An alliance cannot field more than its capacity, so some players could not take part.',
      action: 'Move a team or a shared player to another alliance, or swap someone out.' })
  }
  for (const [leaderId, t] of Object.entries(plan.teams)) {
    if (!t.alliance) push({ key: `unplaced:${leaderId}`, severity: 'error', stage: 'alliances',
      title: `${name(leaderId)}'s team is not in an alliance`,
      why: 'Players must know which alliance to fight in.', action: 'Open Allocation and place this team.' })
  }
  const seenPlace = new Map()
  for (const [leaderId, t] of Object.entries(plan.teams)) {
    for (const id of [...t.joiners, ...t.dedicated]) {
      if (seenPlace.has(id) || assignedLeaderIds(plan).has(id)) push({ key: `duplicate:${id}`, severity: 'error', stage: 'teams',
        title: `${name(id)} is in more than one place`, why: 'One player cannot take two assignments.', action: 'Remove one of the assignments.' })
      seenPlace.set(id, leaderId)
    }
  }
  for (const id of Object.keys(plan.shared)) if (seenPlace.has(id) || assignedLeaderIds(plan).has(id)) {
    push({ key: `duplicate:${id}`, severity: 'error', stage: 'teams', title: `${name(id)} is both in a team and in a shared pool`,
      why: 'Shared support must be separate from teams.', action: 'Remove one of the assignments.' })
  }

  // --- Objectives over time ---------------------------------------------------------------
  const timeline = slots.map(slot => {
    const rallies = []
    const gaps = []
    const byLeader = new Map()
    for (const objective of plan.objectives) {
      const active = activeLeaderAt(plan, objective.id, slot)
      if (!active) { gaps.push({ objectiveId: objective.id, reason: 'unassigned' }); continue }
      byLeader.set(active.leaderId, [...(byLeader.get(active.leaderId) ?? []), objective.id])
      const leader = d.byId.get(active.leaderId)
      const avail = availabilityFor(plan, leader, slot)
      if (avail !== 'full') { gaps.push({ objectiveId: objective.id, leaderId: active.leaderId, reason: avail === 'unknown' ? 'unknown' : 'absent' }); continue }
      rallies.push({ objectiveId: objective.id, leaderId: active.leaderId, alliance: plan.teams[active.leaderId]?.alliance ?? null, source: active.source })
    }
    const doubles = [...byLeader].filter(([, o]) => o.length > 1)
    const norah = matchNorah(plan, d, rallies, slot)
    return { slot, rallies, gaps, doubles, norah }
  })

  // Collapse consecutive identical findings into exact intervals.
  const collapse = (items, sameKey) => {
    const out = []
    for (const item of items) {
      const last = out.at(-1)
      if (last && last.key === sameKey(item) && last.end === item.slot.start) { last.end = item.slot.end; last.items.push(item) }
      else out.push({ key: sameKey(item), start: item.slot.start, end: item.slot.end, items: [item] })
    }
    return out
  }
  const objectiveName = id => plan.objectives.find(o => o.id === id)?.name ?? id

  for (const objective of plan.objectives) {
    const rows = timeline.flatMap(t => t.gaps.filter(g => g.objectiveId === objective.id).map(g => ({ slot: t.slot, ...g })))
    for (const run of collapse(rows, r => `${r.reason}:${r.leaderId ?? ''}`)) {
      const first = run.items[0]
      const unassigned = first.reason === 'unassigned'
      const key = `gap:${objective.id}:${run.start}`
      const flexible = (plan.leaders[objective.id]?.flexible ?? []).filter(id => run.items.every(r => availabilityFor(plan, d.byId.get(id), r.slot) === 'full'))
      push({ key, severity: first.reason === 'unknown' ? 'verify' : 'warning', stage: 'objectives', objective: objective.id, interval: { start: run.start, end: run.end },
        title: unassigned ? `${objectiveName(objective.id)} has no rally leader ${clockRange(run)} UTC`
          : first.reason === 'unknown' ? `${name(first.leaderId)} has not confirmed times for ${objectiveName(objective.id)}`
            : `${objectiveName(objective.id)} has no leader ${clockRange(run)} UTC`,
        why: unassigned ? 'Nobody is responsible for this objective, so no rallies would start.'
          : first.reason === 'unknown' ? 'Unknown is not the same as available. Ask them to confirm.'
            : `${name(first.leaderId)} is not available then and nobody takes over.`,
        action: flexible.length ? `${flexible.map(name).join(', ')} could help as flexible support, but that is conditional. Schedule a replacement to be sure.` : 'Schedule a replacement leader for this time.',
        names: first.leaderId ? [name(first.leaderId)] : [] })
    }
  }
  for (const run of collapse(timeline.filter(t => t.doubles.length).flatMap(t => t.doubles.map(([leaderId, objs]) => ({ slot: t.slot, leaderId, objs }))), r => r.leaderId)) {
    const f = run.items[0]
    push({ key: `double:${f.leaderId}:${run.start}`, severity: 'error', stage: 'objectives', interval: { start: run.start, end: run.end },
      title: `${name(f.leaderId)} is leading ${f.objs.map(objectiveName).join(' and ')} at the same time (${clockRange(run)} UTC)`,
      why: 'One leader cannot run two rallies at once.', action: 'Give one of these objectives a different leader for this time.' })
  }

  // --- Norah ---------------------------------------------------------------------------------
  const norahRows = timeline.flatMap(t => t.norah.filter(r => r.shortage > 0).map(r => ({ slot: t.slot, ...r })))
  const groups = new Map()
  for (const row of norahRows) { const k = `${row.alliance}:${row.leaderId}:${row.objectiveId}`; groups.set(k, [...(groups.get(k) ?? []), row]) }
  for (const [, rows] of groups) {
    for (const run of collapse(rows, r => String(r.shortage))) {
      const f = run.items[0]
      const before = timeline.find(t => t.slot.end === run.start)?.norah.find(r => r.leaderId === f.leaderId && r.objectiveId === f.objectiveId)
      const leaving = before ? before.matched.filter(m => !f.matched.some(x => x.id === m.id)).map(m => name(m.id)) : []
      push({ key: `norah:${f.alliance}:${f.objectiveId}:${f.leaderId}:${run.start}`, severity: 'warning', stage: 'readiness',
        alliance: f.alliance, objective: f.objectiveId, leaderId: f.leaderId, interval: { start: run.start, end: run.end }, shortage: f.shortage,
        title: `${name(f.leaderId)} needs ${f.shortage === 1 ? 'one more Norah joiner' : f.shortage + ' more Norah joiners'} ${clockRange(run)} UTC (${objectiveName(f.objectiveId)}, ${f.alliance})`,
        why: leaving.length ? `${leaving.length === 1 ? 'One leaves' : leaving.length === 2 ? 'Two leave' : leaving.length + ' leave'} at ${clock(run.start)}: ${leaving.join(', ')}.` : `Only ${plan.event.norahPerRally - f.shortage} of ${plan.event.norahPerRally} eligible Norah joiners are available.`,
        action: 'Find an eligible replacement and review donor impact.',
        names: leaving, unconfirmed: f.unconfirmed.map(name) })
    }
  }

  // --- Participants, resources, preferences --------------------------------------------------
  if (d.unallocated.length) push({ key: 'unallocated', severity: 'warning', stage: 'teams', title: `${d.unallocated.length} selected players are not on a team`,
    why: 'They would not know what to do in the battle.', action: 'Add them to a team or a shared pool.', names: d.unallocated.slice(0, 8).map(name) })
  for (const alliance of plan.event.alliances) {
    const members = [...d.placement].filter(([, p]) => p.alliance === alliance).map(([id]) => d.byId.get(id)).filter(Boolean)
    const low = members.filter(m => { const h = healingScore(m, plan.healingTargets); return h != null && h < 50 })
    const unknown = members.filter(m => m.meat == null || m.wood == null)
    if (low.length) push({ key: `healing:${alliance}`, severity: 'warning', stage: 'readiness', alliance, title: `${low.length} ${alliance} players are below half their healing target`,
      why: 'They may run out of healing resources during a long battle.', action: 'Ask them to top up, or accept the risk.', names: low.slice(0, 8).map(m => m.username) })
    if (unknown.length) push({ key: `resources-unknown:${alliance}`, severity: 'verify', stage: 'readiness', alliance, title: `${unknown.length} ${alliance} players have not shared meat or wood`,
      why: 'Unknown is not the same as zero.', action: 'Ask them to confirm their resources.', names: unknown.slice(0, 8).map(m => m.username) })
    const stat = d.allianceStats[alliance]
    if (plan.event.supportMinimum && alliance !== plan.event.primary && stat.count < plan.event.supportMinimum) {
      push({ key: `support:${alliance}`, severity: 'warning', stage: 'alliances', alliance, title: `${alliance} has ${stat.count} players, below its support minimum of ${plan.event.supportMinimum}`,
        why: 'Support alliances need enough players to do their job.', action: 'Move a team or shared players here.' })
    }
  }
  if (plan.event.joinersPerTeam > 0) {
    for (const [leaderId, t] of Object.entries(plan.teams)) if (t.joiners.length < plan.event.joinersPerTeam) {
      push({ key: `short-team:${leaderId}`, severity: 'warning', stage: 'teams', title: `${name(leaderId)}'s team has ${t.joiners.length} of ${plan.event.joinersPerTeam} joiners`,
        why: 'A short team starts smaller rallies.', action: 'Add joiners from the unallocated pool.' })
    }
  }
  const prefs = []
  for (const [id, place] of d.placement) {
    const p = d.byId.get(id)
    const mate = p?.preferredTeammateId && d.placement.get(p.preferredTeammateId)
    if (mate && (mate.leaderId ?? mate.alliance) !== (place.leaderId ?? place.alliance)) prefs.push(id)
  }
  if (prefs.length) push({ key: 'preferences', severity: 'info', stage: 'teams', title: `${prefs.length} preferred teammates are on different teams`, why: 'Preferences are optional.', action: 'Move them together if it is easy.', names: prefs.map(name) })

  // --- Alliance coverage and exact handovers ---------------------------------------------------
  const coverage = {}
  for (const alliance of plan.event.alliances) {
    const members = [...d.placement].filter(([, p]) => p.alliance === alliance).map(([id]) => d.byId.get(id)).filter(Boolean)
    const bars = slots.map(slot => {
      const full = members.filter(m => availabilityFor(plan, m, slot) === 'full')
      return { slot, headcount: full.length, tier: Math.round(full.reduce((s, m) => s + (m.tierScore ?? 0), 0) * 10) / 10,
        norah: full.filter(m => m.norahL5 === true).length, unknown: members.filter(m => availabilityFor(plan, m, slot) === 'unknown').length }
    })
    const events = new Map()
    for (const m of members) for (const w of windowsOf(plan, m) ?? []) {
      for (const [time, dir] of [[w.start, 'arriving'], [w.end, 'leaving']]) {
        if (time <= battle.start || time >= battle.end) continue
        if (!events.has(time)) events.set(time, { time, arriving: [], leaving: [] })
        events.get(time)[dir].push({ id: m.id, name: m.username, leader: d.leaderIds.has(m.id), norah: m.norahL5 === true })
      }
    }
    coverage[alliance] = { bars, handovers: [...events.values()].sort((a, b) => a.time - b.time), members: members.length,
      minHeadcount: bars.length ? Math.min(...bars.map(b => b.headcount)) : 0, minTier: bars.length ? Math.min(...bars.map(b => b.tier)) : 0 }
  }

  const severityOrder = { error: 0, verify: 1, warning: 2, info: 3 }
  exceptions.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || (a.interval?.start ?? 0) - (b.interval?.start ?? 0) || a.key.localeCompare(b.key))
  const open = exceptions.filter(e => !e.acknowledged)
  return {
    derived: d, timeline, coverage, exceptions,
    summary: {
      errors: exceptions.filter(e => e.severity === 'error').length,
      unresolved: open.filter(e => e.severity === 'warning' || e.severity === 'verify').length,
      acknowledged: exceptions.filter(e => e.acknowledged).length,
      info: exceptions.filter(e => e.severity === 'info').length,
    },
  }
}

// Candidates that could fix a Norah shortage. Each is simulated against the whole plan, so donor
// impact and new problems are real, not estimated. Nothing is applied here.
export function norahRepairs(plan, exception, apply, limit = 6) {
  const d = derive(plan)
  const slotsInRange = battleSlots(plan.event.battle).filter(s => s.start >= exception.interval.start && s.end <= exception.interval.end)
  const baseline = analyse(plan)
  const baseKeys = new Set(baseline.exceptions.map(e => e.key))
  const target = plan.teams[exception.leaderId]
  if (!target?.alliance) return []
  const results = []
  const used = new Set()
  for (const t of baseline.timeline) if (slotsInRange.some(s => s.start === t.slot.start)) for (const r of t.norah) for (const m of r.matched) used.add(m.id)
  for (const p of plan.players) {
    if (p.norahL5 !== true || d.leaderIds.has(p.id) || plan.locks.players.includes(p.id)) continue
    if (!d.participants.has(p.id) && !d.reserves.has(p.id)) continue
    if (!slotsInRange.every(s => availabilityFor(plan, p, s) === 'full')) continue
    const place = d.placement.get(p.id)
    if (place && (place.leaderId === exception.leaderId) && place.kind !== 'shared') continue
    if (place?.alliance && place.alliance !== target.alliance) continue
    const source = !place ? (d.reserves.has(p.id) ? 'reserve' : 'unallocated') : place.kind === 'shared' ? 'shared pool' : `${place.kind} on ${d.byId.get(place.leaderId)?.username}'s team`
    let next
    try { next = apply(plan, p.id, exception.leaderId) } catch { continue }
    const after = analyse(next)
    const shortageAfter = after.timeline.filter(t => slotsInRange.some(s => s.start === t.slot.start)).reduce((max, t) => Math.max(max, ...t.norah.filter(r => r.leaderId === exception.leaderId && r.objectiveId === exception.objective).map(r => r.shortage), 0), 0)
    if (shortageAfter >= exception.shortage) continue
    const created = after.exceptions.filter(e => !baseKeys.has(e.key) && (e.severity === 'error' || e.severity === 'warning'))
    if (created.some(e => e.severity === 'error')) continue
    const rank = { unallocated: 0, reserve: 1, 'shared pool': 2 }[source] ?? 3
    results.push({ player: p, source, rank, needsTransfer: Boolean(p.homeAlliance && p.homeAlliance !== target.alliance), shortageAfter,
      donorImpact: created.map(e => e.title), plan: next })
  }
  return results.sort((a, b) => a.shortageAfter - b.shortageAfter || a.donorImpact.length - b.donorImpact.length || a.rank - b.rank || a.player.id.localeCompare(b.player.id)).slice(0, limit)
}
