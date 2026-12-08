import { DEFAULT_WEIGHTS, DEFAULT_HEALING_TARGETS, normaliseWeights, validateHealingTargets } from './scoring.js'
import { sumTierPower, isHelios } from './tiers.js'

// One plan feeds every stage. Everything shown downstream is derived from this object,
// so a change here updates every stage. Actions are pure: they return a new plan or throw
// an Error with a plain-language message and leave the old plan untouched.

export const STAGES = ['selection', 'objectives', 'teams', 'alliances', 'readiness', 'approval']
export const DEFAULT_OBJECTIVES = [
  { id: 'capital', name: 'Capital', kind: 'capital' },
  { id: 'spire-1', name: 'Spire 1', kind: 'spire' },
  { id: 'spire-2', name: 'Spire 2', kind: 'spire' },
  { id: 'spire-3', name: 'Spire 3', kind: 'spire' },
]

export function createPlan(parsed, datasetKey) {
  const e = parsed.event
  return {
    version: 1, revision: 0, datasetKey,
    event: {
      applicantId: e.applicantId, date: e.date, battle: e.battle, alliances: e.alliances, primary: e.alliances[0],
      capacity: e.capacityPerAlliance, targetParticipants: e.targetParticipants, targetLeaders: e.targetLeaders,
      minNorah: Math.min(e.targetParticipants, 3 * Math.max(1, e.targetLeaders)), norahPerRally: 3,
      reservesTarget: Math.max(4, Math.round(e.targetParticipants * 0.1)), joinersPerTeam: 0, supportMinimum: 0,
      deadlines: { signup: e.battle.start - 6 * 86400000, dispatch: e.battle.start - 86400000, battle: e.battle.start },
    },
    players: parsed.players,
    weights: { ...DEFAULT_WEIGHTS }, healingTargets: { ...DEFAULT_HEALING_TARGETS }, strategy: 'primary',
    selection: { participants: [], reserves: [], reasons: {}, approved: false, kept: [], excluded: [] },
    objectives: DEFAULT_OBJECTIVES.map(o => ({ ...o })),
    leaders: {},          // objectiveId -> { primary, handovers:[{leaderId,from,to}], flexible:[] }
    extraLeaders: [],     // participants promoted to leader who are not flagged potentialLeader
    teams: {},            // leaderId -> { joiners:[], dedicated:[], alliance }
    shared: {},           // playerId -> alliance (shared support pools stay in their alliance)
    locks: { players: [], teams: [] },
    acks: [], reviewed: {}, baselines: {}, approval: null, scenarios: [], attendance: {}, audit: [],
  }
}

const clone = plan => structuredClone(plan)
const fail = text => { throw new Error(text) }
const objectiveOf = (plan, id) => plan.objectives.find(o => o.id === id) ?? fail('That objective no longer exists.')
const playerOf = (plan, id) => plan.players.find(p => p.id === id) ?? fail('That player is not an applicant.')

function slotOf(plan, objectiveId) {
  return (plan.leaders[objectiveId] ??= { primary: null, handovers: [], flexible: [] })
}

export function assignedLeaderIds(plan) {
  const ids = new Set()
  for (const slot of Object.values(plan.leaders)) {
    if (slot.primary) ids.add(slot.primary)
    slot.handovers.forEach(h => ids.add(h.leaderId))
    slot.flexible.forEach(id => ids.add(id))
  }
  return ids
}

export function isParticipant(plan, id) { return plan.selection.participants.includes(id) }
export function isLeaderCandidate(plan, player) { return player.potentialLeader || plan.extraLeaders.includes(player.id) }

function bumpAfter(plan, note) {
  plan.revision += 1
  if (note) plan.audit = [...plan.audit.slice(-199), { revision: plan.revision, note }]
  return plan
}

function assertEditable(plan) {
  if (plan.approval && plan.approval.editing !== true) fail('The approved plan is locked. Start a draft repair to change it.')
}

// Remove a leader from every objective slot (used before re-assigning and when they leave the plan).
function clearLeader(plan, leaderId) {
  for (const slot of Object.values(plan.leaders)) {
    if (slot.primary === leaderId) slot.primary = null
    slot.handovers = slot.handovers.filter(h => h.leaderId !== leaderId)
    slot.flexible = slot.flexible.filter(id => id !== leaderId)
  }
}

function dissolveIfUnassigned(plan, leaderId) {
  if (assignedLeaderIds(plan).has(leaderId)) return 0
  const team = plan.teams[leaderId]
  delete plan.teams[leaderId]
  return team ? team.joiners.length + team.dedicated.length : 0
}

function removeFromTeams(plan, ids) {
  const set = new Set(ids)
  for (const team of Object.values(plan.teams)) {
    team.joiners = team.joiners.filter(id => !set.has(id))
    team.dedicated = team.dedicated.filter(id => !set.has(id))
  }
  for (const id of ids) delete plan.shared[id]
}

export const actions = {
  setEvent(plan, patch) {
    assertEditable(plan)
    const next = clone(plan)
    const e = { ...next.event, ...patch }
    for (const key of ['capacity', 'targetParticipants', 'targetLeaders', 'minNorah', 'norahPerRally', 'reservesTarget', 'joinersPerTeam', 'supportMinimum']) {
      if (!Number.isSafeInteger(e[key]) || e[key] < 0) fail('Counts must be whole numbers, zero or more.')
    }
    if (e.capacity < 1 || e.norahPerRally < 1) fail('Capacity and Norah per rally must be at least 1.')
    if (!e.alliances.includes(e.primary)) fail('The primary alliance must be one of the participating alliances.')
    if (new Set(e.alliances).size !== e.alliances.length || e.alliances.length < 1) fail('List each participating alliance once.')
    next.event = e
    return bumpAfter(next, 'Event settings changed')
  },
  setWeights(plan, weights, healingTargets = plan.healingTargets) {
    assertEditable(plan)
    normaliseWeights(weights)
    validateHealingTargets(healingTargets)
    const next = clone(plan)
    next.weights = { ...weights }
    next.healingTargets = { ...healingTargets }
    return bumpAfter(next, 'Priorities changed')
  },
  setStrategy(plan, strategy) {
    const next = clone(plan); next.strategy = strategy; return bumpAfter(next, 'Strategy changed')
  },
  applyShortlist(plan, shortlist) {
    assertEditable(plan)
    const next = clone(plan)
    const was = new Set(next.selection.participants)
    next.selection = { ...next.selection, participants: [...shortlist.participants], reserves: [...shortlist.reserves],
      reasons: { ...shortlist.reasons }, approved: false, basis: shortlist.basis ?? null, shortfalls: shortlist.shortfalls ?? [] }
    // Anyone who left the shortlist leaves every leadership role and team; others keep their work.
    const now = new Set(shortlist.participants)
    const reserve = new Set(shortlist.reserves)
    const leaving = [...was].filter(id => !now.has(id))
    for (const id of leaving) clearLeader(next, id)
    removeFromTeams(next, leaving)
    for (const id of Object.keys(next.teams)) if (!now.has(id)) dissolveIfUnassigned(next, id)
    for (const id of Object.keys(next.shared)) if (!now.has(id) && !reserve.has(id)) delete next.shared[id]
    return bumpAfter(next, 'Shortlist recommended')
  },
  setParticipantState(plan, id, state) { // 'participant' | 'reserve' | 'out'
    assertEditable(plan)
    playerOf(plan, id)
    if (plan.locks.players.includes(id) && state === 'out') fail('Unlock this player before removing them.')
    const next = clone(plan)
    const s = next.selection
    s.participants = s.participants.filter(x => x !== id)
    s.reserves = s.reserves.filter(x => x !== id)
    s.kept = s.kept.filter(x => x !== id)
    s.excluded = s.excluded.filter(x => x !== id)
    if (state === 'participant') { s.participants.push(id); s.kept.push(id); s.reasons[id] = ['Added by you.'] }
    if (state === 'reserve') { s.reserves.push(id); s.reasons[id] = ['Reserve chosen by you.'] }
    if (state === 'out') { s.excluded.push(id); delete s.reasons[id] }
    if (state !== 'participant') {
      clearLeader(next, id)
      removeFromTeams(next, [id])
      dissolveIfUnassigned(next, id)
      if (state === 'out') delete next.shared[id]
    }
    s.approved = false
    return bumpAfter(next, `Player ${id} set to ${state}`)
  },
  approveSelection(plan) {
    const next = clone(plan)
    if (!next.selection.participants.length) fail('Choose participants before approving.')
    next.selection.approved = true
    return bumpAfter(next, 'Participants and reserves approved')
  },
  promoteLeader(plan, id) {
    assertEditable(plan)
    if (!isParticipant(plan, id)) fail('Only selected participants can lead rallies.')
    const next = clone(plan)
    if (!next.extraLeaders.includes(id)) next.extraLeaders.push(id)
    return bumpAfter(next, `Player ${id} promoted to leader candidate`)
  },
  addObjective(plan, name) {
    assertEditable(plan)
    const label = String(name ?? '').trim()
    if (!label || label.length > 40) fail('Give the objective a short name.')
    if (plan.objectives.some(o => o.name.toLowerCase() === label.toLowerCase())) fail('An objective with that name already exists.')
    const next = clone(plan)
    next.objectives.push({ id: `obj-${plan.objectives.length + 1}-${plan.revision}`, name: label, kind: 'custom' })
    return bumpAfter(next, `Objective ${label} added`)
  },
  // The alliance leader says how many spires they want and which ones. The Capital is always attacked.
  // Spires are listed in priority order: stronger leaders are proposed for earlier objectives.
  setSpires(plan, numbers) {
    assertEditable(plan)
    if (!Array.isArray(numbers) || numbers.some(n => !Number.isInteger(n) || n < 1 || n > 8)) fail('Choose spires between 1 and 8.')
    if (new Set(numbers).size !== numbers.length) fail('Each spire can be chosen once.')
    const next = clone(plan)
    const keep = new Set(numbers.map(n => `spire-${n}`))
    for (const o of plan.objectives) if (o.kind === 'spire' && !keep.has(o.id)) delete next.leaders[o.id]
    const existing = new Map(plan.objectives.map(o => [o.id, o]))
    next.objectives = [
      ...plan.objectives.filter(o => o.kind === 'capital'),
      ...numbers.map(n => existing.get(`spire-${n}`) ?? { id: `spire-${n}`, name: `Spire ${n}`, kind: 'spire' }),
      ...plan.objectives.filter(o => o.kind === 'custom'),
    ]
    for (const id of Object.keys(next.teams)) dissolveIfUnassigned(next, id)
    return bumpAfter(next, `Spires set to ${numbers.length ? numbers.join(', ') : 'none'}`)
  },
  removeObjective(plan, objectiveId) {
    assertEditable(plan)
    objectiveOf(plan, objectiveId)
    const next = clone(plan)
    next.objectives = next.objectives.filter(o => o.id !== objectiveId)
    delete next.leaders[objectiveId]
    for (const id of Object.keys(next.teams)) dissolveIfUnassigned(next, id)
    return bumpAfter(next, 'Objective removed')
  },
  // role 'primary' replaces any current primary (they return to unallocated); handovers need an exact interval.
  assignLeader(plan, { objectiveId, leaderId, role = 'primary', from, to }) {
    assertEditable(plan)
    objectiveOf(plan, objectiveId)
    const player = playerOf(plan, leaderId)
    if (!isParticipant(plan, leaderId)) fail('Only approved participants can lead rallies.')
    if (!isLeaderCandidate(plan, player)) fail(`${player.username} is not marked as a potential rally leader. Promote them first.`)
    if (plan.locks.players.includes(leaderId) && assignedLeaderIds(plan).has(leaderId)) fail('Unlock this leader before moving them.')
    const next = clone(plan)
    const hadTeam = Boolean(next.teams[leaderId])
    const before = [...assignedLeaderIds(next)].filter(id => id !== leaderId)
    // One role per leader per objective; moving a leader keeps their team intact.
    if (role === 'primary') {
      const prev = slotOf(next, objectiveId).primary
      if (prev && prev !== leaderId) { /* displaced leader becomes unallocated; handled below */ }
    }
    clearLeader(next, leaderId)
    const slot = slotOf(next, objectiveId)
    if (role === 'primary') slot.primary = leaderId
    else if (role === 'flexible') slot.flexible.push(leaderId)
    else if (role === 'handover') {
      if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) fail('Choose when this leader starts and ends.')
      if (from < plan.event.battle.start || to > plan.event.battle.end) fail('A handover must sit inside the battle window.')
      slot.handovers.push({ leaderId, from, to })
      slot.handovers.sort((a, b) => a.from - b.from)
      for (let i = 1; i < slot.handovers.length; i++) if (slot.handovers[i].from < slot.handovers[i - 1].to) fail('Two handovers on one objective cannot overlap.')
    } else fail('Choose primary, scheduled replacement or flexible support.')
    next.teams[leaderId] ??= { joiners: [], dedicated: [], alliance: null }
    // Keep any previously-displaced leader's team only if they remain assigned somewhere.
    for (const id of before) if (!assignedLeaderIds(next).has(id)) dissolveIfUnassigned(next, id)
    removeFromTeams(next, [leaderId])
    return bumpAfter(next, `${player.username} ${hadTeam ? 'moved to' : 'assigned to'} ${objectiveOf(next, objectiveId).name}`)
  },
  unassignLeader(plan, leaderId) {
    assertEditable(plan)
    if (plan.locks.players.includes(leaderId)) fail('Unlock this leader before removing them.')
    const next = clone(plan)
    clearLeader(next, leaderId)
    const returned = dissolveIfUnassigned(next, leaderId)
    return bumpAfter(next, `Leader ${leaderId} unassigned; ${returned} team members returned`)
  },
  // Move players into a team as regular joiners or dedicated replacements, or to the unallocated pool.
  moveToTeam(plan, { ids, leaderId, role = 'joiner' }) {
    assertEditable(plan)
    if (!plan.teams[leaderId]) fail('That team does not exist. Assign the leader to an objective first.')
    const moving = ids.filter(id => id !== leaderId)
    for (const id of moving) {
      if (!isParticipant(plan, id) && !plan.selection.reserves.includes(id)) fail('Only approved participants and reserves can join a team.')
      if (plan.locks.players.includes(id)) fail(`${playerOf(plan, id).username} is locked. Unlock to move.`)
      if (assignedLeaderIds(plan).has(id)) fail(`${playerOf(plan, id).username} leads a team and cannot join another.`)
      if (role === 'joiner' && plan.selection.reserves.includes(id)) fail('Reserves can be dedicated or shared replacements, not regular joiners.')
    }
    const next = clone(plan)
    removeFromTeams(next, moving)
    next.teams[leaderId][role === 'dedicated' ? 'dedicated' : 'joiners'].push(...moving)
    return bumpAfter(next, `${moving.length} moved to team ${leaderId} as ${role}`)
  },
  moveToShared(plan, { ids, alliance }) {
    assertEditable(plan)
    if (alliance !== null && !plan.event.alliances.includes(alliance)) fail('Choose a participating alliance.')
    for (const id of ids) {
      if (assignedLeaderIds(plan).has(id)) fail(`${playerOf(plan, id).username} leads a team and cannot join a shared pool.`)
      if (plan.locks.players.includes(id)) fail(`${playerOf(plan, id).username} is locked. Unlock to move.`)
      if (!isParticipant(plan, id) && !plan.selection.reserves.includes(id)) fail('Only approved participants and reserves can join a shared pool.')
    }
    const next = clone(plan)
    removeFromTeams(next, ids)
    for (const id of ids) next.shared[id] = alliance
    return bumpAfter(next, `${ids.length} moved to the ${alliance} shared pool`)
  },
  unallocate(plan, ids) {
    assertEditable(plan)
    for (const id of ids) if (plan.locks.players.includes(id)) fail(`${playerOf(plan, id).username} is locked. Unlock to move.`)
    const next = clone(plan)
    removeFromTeams(next, ids)
    return bumpAfter(next, `${ids.length} returned to unallocated`)
  },
  // Atomic swap of two players' placements (team/role or shared pool), preserving each one's lock check.
  swapPlayers(plan, aId, bId) {
    assertEditable(plan)
    for (const id of [aId, bId]) if (plan.locks.players.includes(id)) fail(`${playerOf(plan, id).username} is locked. Unlock to swap.`)
    const next = clone(plan)
    const place = id => {
      for (const [leaderId, t] of Object.entries(next.teams)) {
        if (t.joiners.includes(id)) return { kind: 'joiner', leaderId }
        if (t.dedicated.includes(id)) return { kind: 'dedicated', leaderId }
      }
      return next.shared[id] ? { kind: 'shared', alliance: next.shared[id] } : { kind: 'none' }
    }
    const [pa, pb] = [place(aId), place(bId)]
    const put = (id, p) => {
      if (p.kind === 'joiner' || p.kind === 'dedicated') next.teams[p.leaderId][p.kind === 'joiner' ? 'joiners' : 'dedicated'].push(id)
      else if (p.kind === 'shared') next.shared[id] = p.alliance
    }
    removeFromTeams(next, [aId, bId])
    put(aId, pb); put(bId, pa)
    return bumpAfter(next, `Swapped ${aId} and ${bId}`)
  },
  setTeamAlliance(plan, leaderId, alliance) {
    assertEditable(plan)
    if (!plan.teams[leaderId]) fail('That team does not exist.')
    if (alliance !== null && !plan.event.alliances.includes(alliance)) fail('Choose a participating alliance.')
    if (plan.locks.teams.includes(leaderId)) fail('This team is locked. Unlock it to move it.')
    const next = clone(plan)
    next.teams[leaderId].alliance = alliance
    return bumpAfter(next, `Team ${leaderId} placed in ${alliance ?? 'no alliance'}`)
  },
  setSharedAlliance(plan, id, alliance) {
    assertEditable(plan)
    if (!(id in plan.shared)) fail('That player is not in a shared pool.')
    const next = clone(plan); next.shared[id] = alliance
    return bumpAfter(next, `Shared player ${id} placed in ${alliance}`)
  },
  setLock(plan, kind, id, locked) { // kind 'players' | 'teams'
    const next = clone(plan)
    const list = next.locks[kind].filter(x => x !== id)
    if (locked) list.push(id)
    next.locks[kind] = list
    return bumpAfter(next, `${kind === 'teams' ? 'Team' : 'Player'} ${id} ${locked ? 'locked' : 'unlocked'}`)
  },
  acknowledge(plan, { key, reason, actor = 'Organiser', at = Date.now() }) {
    if (!String(reason ?? '').trim()) fail('Say why this warning is acceptable.')
    const next = clone(plan)
    next.acks = [...next.acks.filter(a => a.key !== key), { key, reason: reason.trim(), actor, at }]
    return bumpAfter(next, `Warning acknowledged: ${key}`)
  },
  withdrawAcknowledgement(plan, key) {
    const next = clone(plan); next.acks = next.acks.filter(a => a.key !== key)
    return bumpAfter(next, 'Acknowledgement withdrawn')
  },
  markReviewed(plan, stage, fingerprint) {
    const next = clone(plan)
    next.baselines[stage] = fingerprint
    next.reviewed[stage] = true
    return next
  },
  // Registration: add or correct an applicant by game ID. Assignments and locks follow the ID.
  upsertPlayer(plan, player, { editing = false } = {}) {
    assertEditable(plan)
    const existing = plan.players.find(x => x.id === player.id)
    if (editing && !existing) fail('That registration no longer exists.')
    if (!editing && existing) fail('This player is already registered. Edit their existing response.')
    const next = clone(plan)
    next.players = editing ? next.players.map(x => x.id === player.id ? { ...player, locked: x.locked } : x) : [...next.players, player]
    return bumpAfter(next, `${editing ? 'Corrected' : 'Added'} registration ${player.id}`)
  },
  importApplicants(plan, { added, changed }) {
    assertEditable(plan)
    const next = clone(plan)
    const byId = new Map(next.players.map(p => [p.id, p]))
    for (const p of added) { if (byId.has(p.id)) fail('An imported applicant is already registered.'); byId.set(p.id, p) }
    for (const p of changed) byId.set(p.id, { ...p, locked: byId.get(p.id)?.locked ?? false })
    next.players = [...byId.values()]
    return bumpAfter(next, `Imported ${added.length} new and ${changed.length} changed applicants`)
  },
  // The following record facts about an approved plan; they never alter the plan itself, so they stay allowed after approval.
  setTemplates(plan, templates) { const next = clone(plan); next.templates = { ...templates }; return next },
  setTransferStatus(plan, id, patch) {
    const next = clone(plan)
    next.transfers = { ...(next.transfers ?? {}), [id]: { membership: 'unknown', dispatch: 'not-sent', ...(next.transfers?.[id] ?? {}), ...patch, ...(patch.membership ? { membershipAt: patch.at ?? Date.now() } : {}) } }
    return next
  },
  setAttendance(plan, id, status) {
    if (!['participated', 'no-show', 'excused', 'unknown'].includes(status)) fail('Choose participated, no-show, excused or unknown.')
    const next = clone(plan); next.attendance = { ...next.attendance, [id]: status }; return next
  },
  addSnapshot(plan, snapshot) {
    const next = clone(plan)
    next.intel = { snapshots: [...(next.intel?.snapshots ?? []), Object.freeze(snapshot)] }
    return next
  },
  removeSnapshot(plan, id) {
    const next = clone(plan); next.intel = { snapshots: (next.intel?.snapshots ?? []).filter(s => s.id !== id) }; return next
  },
  fn(plan, transform) { return transform(plan) },
  replace(plan, replacement) { return { ...clone(replacement), revision: plan.revision + 1 } },
}

export function reduce(plan, action) {
  const handler = actions[action.type]
  if (!handler) throw new Error(`Unknown action ${action.type}`)
  return handler(plan, ...(action.args ?? []))
}

// ---- Derived views ----------------------------------------------------------------------

export function derive(plan) {
  const byId = new Map(plan.players.map(p => [p.id, p]))
  const participants = new Set(plan.selection.participants)
  const reserves = new Set(plan.selection.reserves)
  const leaderIds = assignedLeaderIds(plan)
  const placement = new Map() // id -> { kind, leaderId?, alliance }
  for (const leaderId of leaderIds) placement.set(leaderId, { kind: 'leader', leaderId, alliance: plan.teams[leaderId]?.alliance ?? null })
  for (const [leaderId, t] of Object.entries(plan.teams)) {
    for (const id of t.joiners) if (!placement.has(id)) placement.set(id, { kind: 'joiner', leaderId, alliance: t.alliance })
    for (const id of t.dedicated) if (!placement.has(id)) placement.set(id, { kind: 'dedicated', leaderId, alliance: t.alliance })
  }
  for (const [id, alliance] of Object.entries(plan.shared)) if (!placement.has(id)) placement.set(id, { kind: 'shared', alliance })

  const unallocated = plan.selection.participants.filter(id => !placement.has(id) && !leaderIds.has(id))
  const unassignedLeaders = plan.selection.participants.filter(id => {
    const p = byId.get(id); return p && isLeaderCandidate(plan, p) && !leaderIds.has(id)
  })
  const unusedReserves = plan.selection.reserves.filter(id => !placement.has(id))

  const teamStats = {}
  for (const [leaderId, t] of Object.entries(plan.teams)) {
    const memberIds = [leaderId, ...t.joiners, ...t.dedicated]
    const members = memberIds.map(id => byId.get(id)).filter(Boolean)
    const regular = [byId.get(leaderId), ...t.joiners.map(id => byId.get(id))].filter(Boolean)
    teamStats[leaderId] = {
      leaderId, alliance: t.alliance, size: memberIds.length,
      regularCount: t.joiners.length, dedicatedCount: t.dedicated.length,
      tier: sumTierPower(members), cityPower: [...new Map(members.map(m => [m.id, m.cityPower ?? 0])).values()].reduce((a, b) => a + b, 0),
      norah: members.filter(m => m.norahL5 === true).length, norahUnknown: members.filter(m => m.norahL5 == null).length,
      helios: heliosByType(members), regularIds: regular.map(m => m.id),
    }
  }
  const allianceStats = {}
  for (const alliance of plan.event.alliances) {
    const members = []
    const teams = []
    for (const [id, p] of placement) if (p.alliance === alliance) members.push(byId.get(id))
    for (const [leaderId, t] of Object.entries(plan.teams)) if (t.alliance === alliance) teams.push(leaderId)
    const unique = [...new Map(members.filter(Boolean).map(m => [m.id, m])).values()]
    allianceStats[alliance] = {
      alliance, count: unique.length, capacity: plan.event.capacity, free: plan.event.capacity - unique.length,
      overCapacity: unique.length > plan.event.capacity, teams,
      sharedCount: unique.filter(m => placement.get(m.id)?.kind === 'shared').length,
      tier: sumTierPower(unique), cityPower: unique.reduce((s, m) => s + (m.cityPower ?? 0), 0),
      norah: unique.filter(m => m.norahL5 === true).length, helios: heliosByType(unique),
    }
  }
  return { byId, participants, reserves, leaderIds, placement, unallocated, unassignedLeaders, unusedReserves, teamStats, allianceStats }
}

function heliosByType(players) {
  return {
    INF: players.filter(p => isHelios(p.troops?.infantry)).length,
    LAN: players.filter(p => isHelios(p.troops?.lancer)).length,
    MM: players.filter(p => isHelios(p.troops?.marksman)).length,
  }
}

export function battleAllianceOf(plan, id) {
  const d = derive(plan)
  return d.placement.get(id)?.alliance ?? null
}

// ---- Undo / redo ------------------------------------------------------------------------

export function createHistory(plan) { return { present: plan, past: [], future: [] } }

export function applyToHistory(history, action) {
  const present = reduce(history.present, action) // throws and leaves history untouched on failure
  return { present, past: [...history.past.slice(-99), history.present], future: [] }
}

export function undo(history) {
  if (!history.past.length) return history
  return { present: history.past.at(-1), past: history.past.slice(0, -1), future: [history.present, ...history.future] }
}

export function redo(history) {
  if (!history.future.length) return history
  return { present: history.future[0], past: [...history.past, history.present], future: history.future.slice(1) }
}
