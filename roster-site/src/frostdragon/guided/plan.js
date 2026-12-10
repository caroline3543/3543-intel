import { validateBattleDetails } from './battleDetails.js'
import { DEFAULT_WEIGHTS, DEFAULT_HEALING_TARGETS, normaliseWeights, validateHealingTargets } from './scoring.js'
import { sumTierPower, isHelios } from './tiers.js'

// One plan feeds every stage. Everything shown downstream is derived from this object,
// so a change here updates every stage. Actions are pure: they return a new plan or throw
// an Error with a plain-language message and leave the old plan untouched.

export const STAGES = ['strategy', 'selection', 'teams', 'readiness', 'approval']
// V2.6 mechanics are provisional: names, buffs and durations come from the handover and are not yet verified in-game.
export const OBJECTIVE_CATALOG = [
  { id: 'capital', name: 'Capital', kind: 'capital', buff: 'Tyrant title · personal rewards', duration: 'Whole battle', beneficiary: 'The occupying alliance', purpose: 'Required to claim the Tyrant.' },
  { id: 'spire-1', name: 'Life Spire', kind: 'spire', stat: 'Health', color: '#91cbb2', blurb: 'Improve troop survivability.', detail: 'Useful for sustained combat and holding objectives.', buff: '+20% Health', duration: '30 min', beneficiary: 'alliance-wide', purpose: 'Potential alliance-wide buff.' },
  { id: 'spire-2', name: 'Shield Spire', kind: 'spire', stat: 'Defence', color: '#91b5df', blurb: 'Strengthen troop defence.', detail: 'Useful when defending against repeated rallies.', buff: '+20% Defence', duration: '30 min', beneficiary: 'alliance-wide', purpose: 'Potential alliance-wide buff.' },
  { id: 'spire-3', name: 'Dragonbane Spire', kind: 'spire', stat: 'Lethality', color: '#d8a0a0', blurb: 'Increase troop lethality.', detail: 'Useful for offensive combat.', buff: '+20% Lethality', duration: '30 min', beneficiary: 'alliance-wide', purpose: 'Potential alliance-wide buff.' },
  { id: 'spire-4', name: 'Blade Spire', kind: 'spire', stat: 'Attack', color: '#d6b77c', blurb: 'Increase troop attack.', detail: 'Useful for offensive rallies.', buff: '+20% Attack', duration: '30 min', beneficiary: 'alliance-wide', purpose: 'Potential alliance-wide buff.' },
]
export const DEFAULT_OBJECTIVES = OBJECTIVE_CATALOG.slice(0, 4).map(({ id, name, kind }) => ({ id, name, kind }))
export const CAPACITY_PER_ALLIANCE = 60 // fixed event rule: maximum players one alliance can field
export const MAX_ALLIANCES = 5 // up to five alliances can enter; names beyond the supplied ones are placeholders the organiser can ignore
export const padAllianceOptions = list => { const out = [...list]; while (out.length < MAX_ALLIANCES) out.push(`Alliance ${out.length + 1}`); return out }
export const SUPPORT_KEYS = ['dragonite', 'reinforcements', 'flexible', 'personalPoints']

export function createPlan(parsed, datasetKey) {
  const e = parsed.event
  return {
    version: 1, revision: 0, datasetKey,
    event: {
      applicantId: e.applicantId, date: e.date, battle: e.battle, alliances: e.alliances, primary: e.alliances[0],
      capacity: CAPACITY_PER_ALLIANCE, allianceOptions: padAllianceOptions(e.alliances), targetParticipants: e.targetParticipants, targetLeaders: e.targetLeaders,
      minNorah: Math.min(e.targetParticipants, 3 * Math.max(1, e.targetLeaders)), norahPerRally: 3,
      joinersPerTeam: 0, supportMinimum: 0,
      registrationDeadline: e.registrationDeadline ?? null, battleUnconfirmed: e.battleUnconfirmed === true,
      deadlines: { signup: e.battle.start - 6 * 86400000, dispatch: e.registrationDeadline ?? e.battle.start - 86400000, battle: e.battle.start },
    },
    players: parsed.players,
    weights: { ...DEFAULT_WEIGHTS }, healingTargets: { ...DEFAULT_HEALING_TARGETS }, strategy: 'primary',
    selection: { participants: [], waitlist: [], reasons: {}, approved: false, kept: [], excluded: [] },
    // The live plan starts with nothing chosen so Battle strategy is a real first step; the demo keeps its starting set.
    objectives: datasetKey === 'live' ? [] : DEFAULT_OBJECTIVES.map(o => ({ ...o })),
    spireTargets: {},     // spire objectiveId -> target alliance (who the spire buff is for)
    locations: { map: {}, evidence: '' }, // optional verified compass positions; never defaulted
    inactive: {},         // objectiveId -> { cfg, teams } archived when an objective is switched off
    support: { dragonite: false, reinforcements: false, flexible: false, personalPoints: false },
    tyrant: { primaryAlliance: e.alliances[0], candidateId: null },
    leaders: {},          // objectiveId -> { primary, handovers:[{leaderId,from,to}], flexible:[] }
    extraLeaders: [],     // participants promoted to leader who are not flagged potentialLeader
    teams: {},            // leaderId -> { joiners:[], alliance }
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

// What switching an objective off would change, shown before the user confirms.
export function objectiveImpact(plan, objectiveId) {
  const cfg = plan.leaders[objectiveId] ?? { primary: null, handovers: [], flexible: [] }
  const ids = [cfg.primary, ...cfg.handovers.map(h => h.leaderId), ...cfg.flexible].filter(Boolean)
  const elsewhere = new Set()
  for (const [oid, s] of Object.entries(plan.leaders)) if (oid !== objectiveId) { if (s.primary) elsewhere.add(s.primary); s.handovers.forEach(h => elsewhere.add(h.leaderId)); s.flexible.forEach(i => elsewhere.add(i)) }
  const freed = ids.filter(id => !elsewhere.has(id))
  const members = freed.flatMap(id => plan.teams[id] ? plan.teams[id].joiners : [])
  const alliances = [...new Set(freed.map(id => plan.teams[id]?.alliance).filter(Boolean))]
  return { leaders: ids, freedLeaders: freed, members, alliances, hasWork: ids.length > 0 }
}
export function hasScope(plan) { return plan.objectives.length > 0 || SUPPORT_KEYS.some(k => plan.support?.[k]) }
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
  return team ? team.joiners.length : 0
}

function removeFromTeams(plan, ids) {
  const set = new Set(ids)
  for (const team of Object.values(plan.teams)) {
    team.joiners = team.joiners.filter(id => !set.has(id))
  }
}

export const actions = {
  setEvent(plan, patch) {
    assertEditable(plan)
    const next = clone(plan)
    const e = { ...next.event, ...patch }
    for (const key of ['targetParticipants', 'targetLeaders', 'minNorah', 'norahPerRally', 'joinersPerTeam', 'supportMinimum']) {
      if (!Number.isSafeInteger(e[key]) || e[key] < 0) fail('Counts must be whole numbers, zero or more.')
    }
    if (e.capacity !== CAPACITY_PER_ALLIANCE) fail(`Each alliance holds ${CAPACITY_PER_ALLIANCE} players. This is fixed.`)
    if (e.norahPerRally < 1) fail('Norah per rally must be at least 1.')
    if (!e.alliances.includes(e.primary)) fail('The primary alliance must be one of the participating alliances.')
    if (new Set(e.alliances).size !== e.alliances.length || e.alliances.length < 1) fail('List each participating alliance once.')
    next.event = e
    return bumpAfter(next, 'Event settings changed')
  },
  // Battle date, UTC times and registration deadline. Moving the date keeps every clock time the same, so applicant
  // availability and leader handovers move with the battle instead of silently falling outside it.
  setBattleDetails(plan, input) {
    assertEditable(plan)
    const check = validateBattleDetails(input)
    if (!check.ok) fail(Object.values(check.errors)[0])
    const { date, battle, registrationDeadline } = check.value
    const next = clone(plan)
    const shift = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${plan.event.date}T00:00:00Z`)
    if (shift) {
      for (const p of next.players) if (p.availability) p.availability = p.availability.map(w => ({ start: w.start + shift, end: w.end + shift }))
      for (const slot of Object.values(next.leaders)) slot.handovers = slot.handovers.map(h => ({ ...h, from: h.from + shift, to: h.to + shift }))
    }
    next.event = { ...next.event, date, battle, registrationDeadline, battleUnconfirmed: false,
      deadlines: { signup: battle.start - 6 * 86400000, dispatch: registrationDeadline ?? battle.start - 86400000, battle: battle.start } }
    return bumpAfter(next, 'Battle details changed')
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
    next.selection = { ...next.selection, participants: [...shortlist.participants], waitlist: [...(shortlist.waitlist ?? [])],
      reasons: { ...shortlist.reasons }, approved: false, basis: shortlist.basis ?? null, shortfalls: shortlist.shortfalls ?? [] }
    // Anyone who left the shortlist leaves every leadership role and team; others keep their work.
    const now = new Set(shortlist.participants)
    const leaving = [...was].filter(id => !now.has(id))
    for (const id of leaving) clearLeader(next, id)
    removeFromTeams(next, leaving)
    for (const id of Object.keys(next.teams)) if (!now.has(id)) dissolveIfUnassigned(next, id)
    return bumpAfter(next, 'Shortlist recommended')
  },
  // States: 'shortlisted' | 'waitlisted' | 'rejected' | 'unreviewed' (old names participant/reserve/out/applied still accepted).
  setParticipantState(plan, id, state) {
    assertEditable(plan)
    playerOf(plan, id)
    state = { participant: 'shortlisted', reserve: 'waitlisted', out: 'rejected', applied: 'unreviewed' }[state] ?? state
    if (!['shortlisted', 'waitlisted', 'rejected', 'unreviewed'].includes(state)) fail('Choose shortlisted, waitlisted, rejected or unreviewed.')
    if (plan.locks.players.includes(id) && state !== 'shortlisted') fail('Unlock this player before changing their status.')
    if (state !== 'shortlisted' && plan.tyrant?.candidateId === id) fail('This player is your preferred Tyrant candidate. Change the candidate in Battle strategy first.')
    const next = clone(plan)
    const s = next.selection
    if (state === 'shortlisted' && !s.participants.includes(id)) {
      const cap = next.event.alliances.length * CAPACITY_PER_ALLIANCE
      if (s.participants.length >= cap) fail(`The roster is full: ${next.event.alliances.length} ${next.event.alliances.length === 1 ? 'alliance holds' : 'alliances hold'} ${cap} players. Waitlist or reject someone first.`)
    }
    s.participants = s.participants.filter(x => x !== id)
    s.waitlist = s.waitlist.filter(x => x !== id)
    s.kept = s.kept.filter(x => x !== id)
    s.excluded = s.excluded.filter(x => x !== id)
    if (state === 'shortlisted') { s.participants.push(id); s.kept.push(id); s.reasons[id] = ['Shortlisted by you.'] }
    else if (state === 'waitlisted') { s.waitlist.push(id); s.kept.push(id); s.reasons[id] = ['Waitlisted by you.'] }
    else if (state === 'rejected') { s.excluded.push(id); delete s.reasons[id] }
    else delete s.reasons[id]
    if (state !== 'shortlisted') {
      clearLeader(next, id)
      removeFromTeams(next, [id])
      dissolveIfUnassigned(next, id)
    }
    s.approved = false
    return bumpAfter(next, `Player ${id} set to ${state}`)
  },
  // Swap a shortlisted player for a waitlisted one. The newcomer takes the same team place.
  replacePlayer(plan, { outId, inId }) {
    assertEditable(plan)
    if (!isParticipant(plan, outId)) fail('Only shortlisted players can be replaced.')
    if (!plan.selection.waitlist.includes(inId)) fail('Only waitlisted players can come in.')
    if (assignedLeaderIds(plan).has(outId)) fail('Rally leaders are replaced from Registration, because their team and objectives change too.')
    if (plan.locks.players.includes(outId)) fail(`${playerOf(plan, outId).username} is locked. Unlock to replace.`)
    const next = clone(plan)
    const s = next.selection
    s.participants = s.participants.map(x => x === outId ? inId : x)
    s.waitlist = [...s.waitlist.filter(x => x !== inId), outId]
    s.kept = [...s.kept.filter(x => x !== outId && x !== inId), inId]
    for (const t of Object.values(next.teams)) t.joiners = t.joiners.map(x => x === outId ? inId : x)
    s.reasons[inId] = [`Replaced ${playerOf(plan, outId).username} from the waitlist.`]
    delete s.reasons[outId]
    return bumpAfter(next, `${inId} replaced ${outId}`)
  },
  approveSelection(plan) {
    const next = clone(plan)
    if (!next.selection.participants.length) fail('Choose participants before approving.')
    next.selection.approved = true
    return bumpAfter(next, 'Roster approved')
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
  // Switch one standard objective on or off. Off archives its leaders and teams so switching back on restores them.
  setObjectiveActive(plan, objectiveId, on) {
    assertEditable(plan)
    const std = OBJECTIVE_CATALOG.find(o => o.id === objectiveId)
    const isOn = plan.objectives.some(o => o.id === objectiveId)
    if (!std && !isOn) fail('That objective no longer exists.')
    if (Boolean(on) === isOn) return plan
    const next = clone(plan)
    if (on) {
      const order = OBJECTIVE_CATALOG.map(o => o.id)
      const std2 = { id: std.id, name: std.name, kind: std.kind }
      next.objectives = [...next.objectives.filter(o => order.includes(o.id)), std2].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
        .concat(next.objectives.filter(o => !order.includes(o.id)))
      const saved = next.inactive[objectiveId]
      delete next.inactive[objectiveId]
      let restored = 0
      if (saved) {
        const taken = () => assignedLeaderIds(next)
        const ok = id => isParticipant(next, id) && !taken().has(id)
        const slot = slotOf(next, objectiveId)
        const cfg = saved.cfg
        if (cfg.primary && ok(cfg.primary)) { slot.primary = cfg.primary; restored++ }
        for (const h of cfg.handovers) if (ok(h.leaderId)) { slot.handovers.push({ ...h }); restored++ }
        for (const id of cfg.flexible) if (ok(id)) { slot.flexible.push(id); restored++ }
        for (const [leaderId, team] of Object.entries(saved.teams)) {
          if (!assignedLeaderIds(next).has(leaderId) || next.teams[leaderId]) continue
          const free = id => isParticipant(next, id)
          const used = new Set([...Object.values(next.teams).flatMap(t => t.joiners), ...assignedLeaderIds(next)])
          next.teams[leaderId] = { alliance: team.alliance, joiners: team.joiners.filter(id => free(id) && !used.has(id)) }
        }
        for (const id of assignedLeaderIds(next)) next.teams[id] ??= { joiners: [], alliance: null }
      }
      return bumpAfter(next, `${std.name} switched on${restored ? `; ${restored} earlier assignment${restored === 1 ? '' : 's'} restored` : ''}`)
    }
    const name = objectiveOf(plan, objectiveId).name
    const cfg = next.leaders[objectiveId] ?? { primary: null, handovers: [], flexible: [] }
    const before = new Set(Object.keys(next.teams))
    next.objectives = next.objectives.filter(o => o.id !== objectiveId)
    delete next.leaders[objectiveId]
    const archivedTeams = {}
    for (const id of before) {
      const team = next.teams[id]
      dissolveIfUnassigned(next, id)
      if (team && !next.teams[id]) archivedTeams[id] = team
    }
    if (cfg.primary || cfg.handovers.length || cfg.flexible.length) next.inactive[objectiveId] = { cfg, teams: archivedTeams }
    return bumpAfter(next, `${name} switched off; assignments kept in case you switch it back on`)
  },
  setCapital(plan, on) { return actions.setObjectiveActive(plan, 'capital', on) },
  // Choose exactly which spires (1-4) are attacked, independent of the Capital.
  setSpires(plan, numbers) {
    assertEditable(plan)
    if (!Array.isArray(numbers) || numbers.some(n => !Number.isInteger(n) || n < 1 || n > 4)) fail('Choose spires between 1 and 4.')
    if (new Set(numbers).size !== numbers.length) fail('Each spire can be chosen once.')
    let next = plan
    for (let n = 1; n <= 4; n++) next = actions.setObjectiveActive(next, `spire-${n}`, numbers.includes(n))
    return next
  },
  setTyrantAlliance(plan, alliance) {
    assertEditable(plan)
    if (!plan.event.alliances.includes(alliance)) fail('Choose one of the participating alliances.')
    const next = clone(plan)
    next.tyrant = { ...(next.tyrant ?? {}), primaryAlliance: alliance, candidateId: next.tyrant?.candidateId ?? null }
    return bumpAfter(next, `Capital alliance set to ${alliance}`)
  },
  setSpireTarget(plan, { objectiveId, alliance }) {
    assertEditable(plan)
    if (!/^spire-\d$/.test(objectiveId)) fail('Only spires have a target alliance.')
    if (!plan.event.alliances.includes(alliance)) fail('Choose one of the participating alliances.')
    const next = clone(plan)
    next.spireTargets = { ...(next.spireTargets ?? {}), [objectiveId]: alliance }
    return bumpAfter(next, `${objectiveOf(plan, objectiveId).name} targets ${alliance}`)
  },
  // Optional, evidence-labelled compass positions. Each direction can be used once; nothing is assumed.
  setLocations(plan, { map, evidence }) {
    assertEditable(plan)
    const dirs = ['North', 'East', 'South', 'West']
    const vals = Object.values(map ?? {}).filter(Boolean)
    if (vals.some(d => !dirs.includes(d))) fail('Choose North, East, South or West.')
    if (new Set(vals).size !== vals.length) fail('Each direction can be used for one spire only.')
    if (vals.length && !String(evidence ?? '').trim()) fail('Add an evidence reference (a screenshot or game version) before saving locations.')
    const next = clone(plan)
    next.locations = { map: { ...map }, evidence: String(evidence ?? '').trim() }
    return bumpAfter(next, 'Battlefield locations recorded')
  },
  // Presets are editable starting points, not recommendations. Returns the same plan if nothing would change.
  applyPreset(plan, preset) {
    assertEditable(plan)
    const want = { capital: { capital: true, spires: [] }, both: { capital: true, spires: [1, 2, 3, 4] }, spires: { capital: false, spires: [1, 2, 3, 4] }, points: { capital: false, spires: [], personalPoints: true } }[preset]
    if (!want) fail('Unknown preset.')
    let next = actions.setObjectiveActive(plan, 'capital', want.capital)
    next = actions.setSpires(next, want.spires)
    if (want.personalPoints) next = actions.setSupport(next, { personalPoints: true })
    return next
  },
  setSupport(plan, patch) {
    assertEditable(plan)
    for (const [k, v] of Object.entries(patch)) if (!SUPPORT_KEYS.includes(k) || typeof v !== 'boolean') fail('Unknown support responsibility.')
    const next = clone(plan)
    next.support = { ...next.support, ...patch }
    return bumpAfter(next, 'Support responsibilities changed')
  },
  setTyrantCandidate(plan, candidateId) {
    assertEditable(plan)
    if (candidateId != null) playerOf(plan, candidateId)
    let next = clone(plan)
    // The preferred Tyrant candidate is shortlisted automatically, so choosing one never needs a second step.
    if (candidateId != null && !isParticipant(plan, candidateId)) {
      if (plan.locks.players.includes(candidateId)) fail('Unlock this player before choosing them as the Tyrant candidate.')
      next = actions.setParticipantState(plan, candidateId, 'shortlisted')
      next = clone(next)
      next.selection.reasons[candidateId] = ['Preferred Tyrant candidate, shortlisted automatically.']
    }
    next.tyrant = { ...(next.tyrant ?? { primaryAlliance: plan.event.primary }), candidateId: candidateId ?? null }
    return bumpAfter(next, candidateId ? 'Tyrant candidate chosen and shortlisted' : 'Tyrant candidate cleared')
  },
  removeObjective(plan, objectiveId) {
    assertEditable(plan)
    const o = objectiveOf(plan, objectiveId)
    if (OBJECTIVE_CATALOG.some(c => c.id === objectiveId)) return actions.setObjectiveActive(plan, objectiveId, false)
    const next = clone(plan)
    next.objectives = next.objectives.filter(x => x.id !== objectiveId)
    delete next.leaders[objectiveId]
    for (const id of Object.keys(next.teams)) dissolveIfUnassigned(next, id)
    return bumpAfter(next, `${o.name} removed`)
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
    next.teams[leaderId] ??= { joiners: [], alliance: null }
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
  // Move shortlisted players into a team as joiners.
  moveToTeam(plan, { ids, leaderId }) {
    assertEditable(plan)
    if (!plan.teams[leaderId]) fail('That team does not exist. Assign the leader to an objective first.')
    const moving = ids.filter(id => id !== leaderId)
    for (const id of moving) {
      if (!isParticipant(plan, id)) fail('Only shortlisted players can join a team. Promote waitlisted players first.')
      if (plan.locks.players.includes(id)) fail(`${playerOf(plan, id).username} is locked. Unlock to move.`)
      if (assignedLeaderIds(plan).has(id)) fail(`${playerOf(plan, id).username} leads a team and cannot join another.`)
    }
    const next = clone(plan)
    removeFromTeams(next, moving)
    next.teams[leaderId].joiners.push(...moving)
    return bumpAfter(next, `${moving.length} moved to team ${leaderId}`)
  },
  unallocate(plan, ids) {
    assertEditable(plan)
    for (const id of ids) if (plan.locks.players.includes(id)) fail(`${playerOf(plan, id).username} is locked. Unlock to move.`)
    const next = clone(plan)
    removeFromTeams(next, ids)
    return bumpAfter(next, `${ids.length} returned to unallocated`)
  },
  // Atomic swap of two players' team places, preserving each one's lock check.
  swapPlayers(plan, aId, bId) {
    assertEditable(plan)
    for (const id of [aId, bId]) if (plan.locks.players.includes(id)) fail(`${playerOf(plan, id).username} is locked. Unlock to swap.`)
    const next = clone(plan)
    const place = id => { for (const [leaderId, t] of Object.entries(next.teams)) if (t.joiners.includes(id)) return leaderId; return null }
    const [pa, pb] = [place(aId), place(bId)]
    removeFromTeams(next, [aId, bId])
    if (pb) next.teams[pb].joiners.push(aId)
    if (pa) next.teams[pa].joiners.push(bId)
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
  // How many alliances enter. Teams placed in an alliance that drops out become unplaced, so that needs confirming.
  setAllianceCount(plan, count, confirmed = false) {
    assertEditable(plan)
    const options = plan.event.allianceOptions ?? plan.event.alliances
    if (!Number.isSafeInteger(count) || count < 1 || count > options.length) fail(`Choose between 1 and ${options.length} alliances.`)
    const keep = options.slice(0, count)
    const hit = Object.entries(plan.teams).filter(([, t]) => t.alliance && !keep.includes(t.alliance)).map(([id]) => id)
    if (hit.length && !confirmed) fail(`${hit.length} ${hit.length === 1 ? 'team is' : 'teams are'} placed in an alliance that would leave. Confirm to move ${hit.length === 1 ? 'it' : 'them'} back to unplaced.`)
    const cap = count * CAPACITY_PER_ALLIANCE
    if (plan.selection.participants.length > cap && !confirmed) fail(`${plan.selection.participants.length} players are shortlisted but ${count} ${count === 1 ? 'alliance holds' : 'alliances hold'} ${cap}. Confirm to keep them while you reduce the roster.`)
    const next = clone(plan)
    next.event.alliances = keep
    if (!keep.includes(next.event.primary)) next.event.primary = keep[0]
    if (!keep.includes(next.tyrant.primaryAlliance)) next.tyrant.primaryAlliance = keep[0]
    for (const [k, v] of Object.entries(next.spireTargets ?? {})) if (!keep.includes(v)) delete next.spireTargets[k]
    for (const id of hit) next.teams[id].alliance = null
    return bumpAfter(next, `${count} ${count === 1 ? 'alliance' : 'alliances'} entering`)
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
  const waitlist = new Set(plan.selection.waitlist)
  const leaderIds = assignedLeaderIds(plan)
  const placement = new Map() // id -> { kind, leaderId?, alliance }
  for (const leaderId of leaderIds) placement.set(leaderId, { kind: 'leader', leaderId, alliance: plan.teams[leaderId]?.alliance ?? null })
  for (const [leaderId, t] of Object.entries(plan.teams)) {
    for (const id of t.joiners) if (!placement.has(id)) placement.set(id, { kind: 'joiner', leaderId, alliance: t.alliance })
  }

  const unallocated = plan.selection.participants.filter(id => !placement.has(id) && !leaderIds.has(id))
  const unassignedLeaders = plan.selection.participants.filter(id => {
    const p = byId.get(id); return p && isLeaderCandidate(plan, p) && !leaderIds.has(id)
  })

  const teamStats = {}
  for (const [leaderId, t] of Object.entries(plan.teams)) {
    const memberIds = [leaderId, ...t.joiners]
    const members = memberIds.map(id => byId.get(id)).filter(Boolean)
    const regular = [byId.get(leaderId), ...t.joiners.map(id => byId.get(id))].filter(Boolean)
    teamStats[leaderId] = {
      leaderId, alliance: t.alliance, size: memberIds.length,
      regularCount: t.joiners.length,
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
      tier: sumTierPower(unique), cityPower: unique.reduce((s, m) => s + (m.cityPower ?? 0), 0),
      norah: unique.filter(m => m.norahL5 === true).length, helios: heliosByType(unique),
    }
  }
  return { byId, participants, waitlist, leaderIds, placement, unallocated, unassignedLeaders, teamStats, allianceStats }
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

// Bring a saved plan from the old model (reserves, dedicated replacements, shared pools, eight weighted metrics)
// to the current one without losing anyone. Former reserves become the waitlist; former dedicated replacements who
// were shortlisted stay on their team as joiners; shared-pool players stay shortlisted and become unallocated.
export function migratePlan(plan) {
  const next = structuredClone(plan)
  const notes = []
  const sel = next.selection
  const wait = new Set(sel.waitlist ?? [])
  if (sel.reserves) {
    for (const id of sel.reserves) wait.add(id)
    if (sel.reserves.length) notes.push(`${sel.reserves.length} former ${sel.reserves.length === 1 ? 'reserve is' : 'reserves are'} now on the waitlist.`)
    delete sel.reserves
  }
  const inTeam = new Set(Object.values(next.teams).flatMap(t => t.joiners))
  let movedDedicated = 0
  for (const [leaderId, t] of Object.entries(next.teams)) {
    for (const id of t.dedicated ?? []) {
      if (sel.participants.includes(id) && !inTeam.has(id)) { t.joiners.push(id); inTeam.add(id); movedDedicated++ } else if (!sel.participants.includes(id)) wait.add(id)
    }
    delete t.dedicated
  }
  if (movedDedicated) notes.push(`${movedDedicated} dedicated ${movedDedicated === 1 ? 'replacement is' : 'replacements are'} now regular ${movedDedicated === 1 ? 'joiner' : 'joiners'} on their team.`)
  const shared = Object.keys(next.shared ?? {}).filter(id => sel.participants.includes(id) && !inTeam.has(id))
  if (shared.length) notes.push(`${shared.length} shared-pool ${shared.length === 1 ? 'player is' : 'players are'} unallocated and need a team.`)
  delete next.shared
  for (const id of sel.participants) wait.delete(id)
  sel.waitlist = [...wait]
  delete next.event.reservesTarget
  next.event.capacity = CAPACITY_PER_ALLIANCE
  next.event.allianceOptions = padAllianceOptions(next.event.allianceOptions ?? next.event.alliances)
  for (const k of ['attendance', 'norah', 'voice']) delete next.weights?.[k]
  return { plan: next, notes }
}
