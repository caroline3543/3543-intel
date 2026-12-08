import { analyse } from './readiness.js'
import { derive, hasScope } from './plan.js'
import { clock } from './time.js'

export const STAGE_INFO = [
  { id: 'strategy', number: 0, name: 'Define battle strategy', short: 'Strategy', purpose: 'Choose your objectives and support jobs.' },
  { id: 'selection', number: 1, name: 'Select participants', short: 'Participants', purpose: 'Choose who should fight.' },
  { id: 'objectives', number: 2, name: 'Assign rally leaders', short: 'Leadership', purpose: 'Decide who leads each objective.' },
  { id: 'teams', number: 3, name: 'Build rally teams', short: 'Teams', purpose: 'Give each leader suitable joiners.' },
  { id: 'alliances', number: 4, name: 'Allocate alliances', short: 'Allocation', purpose: 'Decide where complete teams fight.' },
  { id: 'readiness', number: 5, name: 'Check battle readiness', short: 'Readiness', purpose: 'Make sure the plan works throughout battle.' },
  { id: 'approval', number: 6, name: 'Approve and share', short: 'Approval', purpose: 'Approve and communicate responsibilities.' },
]

const hash = text => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return (h >>> 0).toString(36) }
const sorted = a => [...a].sort()

// What each stage owns. A stage is "stale" when anything owned by an earlier stage changed after it was finished.
function ownedData(plan) {
  return {
    strategy: [plan.objectives.map(o => o.id), plan.support, plan.tyrant, plan.spireTargets ?? {}],
    selection: [sorted(plan.selection.participants), sorted(plan.selection.reserves)],
    objectives: [plan.leaders, plan.extraLeaders],
    teams: [Object.entries(plan.teams).map(([id, t]) => [id, sorted(t.joiners), sorted(t.dedicated)]).sort(), Object.entries(plan.shared).sort()],
    alliances: [Object.entries(plan.teams).map(([id, t]) => [id, t.alliance]).sort(), Object.entries(plan.shared).sort()],
    readiness: [plan.acks.map(a => a.key).sort()],
    approval: [],
  }
}

export function upstreamFingerprints(plan) {
  const own = ownedData(plan)
  const out = {}
  let acc = ''
  for (const { id } of STAGE_INFO) {
    out[id] = hash(acc)
    acc += JSON.stringify(own[id])
  }
  return out
}

export function computeStages(plan, analysis = analyse(plan)) {
  const d = analysis.derived
  const open = (stage, severity) => analysis.exceptions.filter(e => e.stage === stage && !e.acknowledged && (!severity || severity.includes(e.severity)))
  const slotsCount = Object.keys(plan.leaders).length
  const chosen = new Set([...plan.selection.participants, ...plan.selection.reserves, ...plan.selection.excluded])
  const noReservesLeft = plan.players.every(p => chosen.has(p.id))
  const teamsReady = hasScope(plan) && (plan.objectives.length === 0 || Object.keys(plan.teams).length > 0)
  const criteria = {
    strategy: [
      { text: plan.objectives.length ? `${plan.objectives.length} objective${plan.objectives.length === 1 ? '' : 's'} chosen` : 'Choose an objective or a support job', met: hasScope(plan) },
    ],
    selection: [
      { text: `${plan.selection.participants.length} participants chosen`, met: plan.selection.participants.length > 0 },
      { text: noReservesLeft ? 'No spare applicants are left to hold in reserve' : `${plan.selection.reserves.length} reserves chosen`,
        met: plan.selection.reserves.length > 0 || plan.event.reservesTarget === 0 || noReservesLeft },
      { text: 'Participants and reserves approved', met: plan.selection.approved },
    ],
    objectives: [
      { text: `${plan.objectives.filter(o => plan.leaders[o.id]?.primary).length} of ${plan.objectives.length} objectives have a primary leader`, met: hasScope(plan) && plan.objectives.every(o => plan.leaders[o.id]?.primary) },
      { text: 'Gaps in leader coverage reviewed', met: hasScope(plan) && (plan.objectives.length === 0 || slotsCount > 0) && open('objectives').length === 0 },
    ],
    teams: [
      { text: `${d.unallocated.length} selected players still unallocated`, met: teamsReady && d.unallocated.length === 0 },
      { text: 'Team shortages reviewed', met: teamsReady && open('teams', ['warning', 'verify']).length === 0 },
    ],
    alliances: [
      { text: `${Object.values(plan.teams).filter(t => t.alliance).length} of ${Object.keys(plan.teams).length} teams placed`, met: teamsReady && Object.values(plan.teams).every(t => t.alliance) },
      { text: 'Every shared player has an alliance', met: Object.values(plan.shared).every(Boolean) },
      { text: 'No alliance is over capacity', met: Object.values(d.allianceStats).every(s => !s.overCapacity) },
    ],
    readiness: [
      { text: `${analysis.summary.errors} blocking errors`, met: teamsReady && analysis.summary.errors === 0 },
      { text: `${analysis.summary.unresolved} warnings still to review`, met: teamsReady && analysis.summary.unresolved === 0 },
    ],
    approval: [{ text: 'Battle plan approved', met: Boolean(plan.approval) && plan.approval.editing !== true }],
  }
  const fp = upstreamFingerprints(plan)
  const rows = STAGE_INFO.map(info => {
    const list = criteria[info.id]
    const met = list.every(c => c.met)
    // "In progress" only once real work exists for that stage; vacuously-true criteria must not look like progress.
    const hasWork = {
      strategy: hasScope(plan),
      selection: plan.selection.participants.length > 0,
      objectives: d.leaderIds.size > 0,
      teams: Object.values(plan.teams).some(t => t.joiners.length || t.dedicated.length) || Object.keys(plan.shared).length > 0,
      alliances: Object.values(plan.teams).some(t => t.alliance) || Object.values(plan.shared).some(Boolean),
      readiness: Object.keys(plan.teams).length > 0 && plan.acks.length > 0,
      approval: Boolean(plan.approval),
    }[info.id]
    const started = hasWork
    const baseline = plan.baselines[info.id]
    let status = met ? 'done' : started ? 'progress' : 'todo'
    if (met && baseline && baseline !== fp[info.id]) status = 'review'
    return { ...info, status, criteria: list, fingerprint: fp[info.id] }
  })
  // A stage cannot be "done" while an earlier one is unfinished; downstream work is shown as needing attention.
  let blocked = false
  for (const row of rows) {
    if (blocked && row.status === 'done') row.status = 'review'
    if (row.status !== 'done') blocked = true
  }
  const next = rows.find(r => r.status !== 'done') ?? rows.at(-1)
  return { rows, next, analysis }
}

// Record baselines the first time a stage is complete, so later upstream changes can mark it for review.
export function syncBaselines(plan, rows = computeStages(plan).rows) {
  let next = plan
  for (const row of rows) {
    const met = row.criteria.every(c => c.met)
    if (met && plan.baselines[row.id] === undefined && row.status === 'done') {
      next = next === plan ? { ...plan, baselines: { ...plan.baselines } } : next
      next.baselines[row.id] = row.fingerprint
    }
    if (!met && plan.baselines[row.id] !== undefined) {
      next = next === plan ? { ...plan, baselines: { ...plan.baselines } } : next
      delete next.baselines[row.id]
    }
  }
  return next
}

export function describeChange(plan, previous) {
  // Used for the "what changed" summary after an upstream edit.
  const d = derive(plan)
  const p = derive(previous)
  const lines = []
  for (const id of d.participants) if (!p.participants.has(id)) lines.push(`${d.byId.get(id).username} joined the shortlist`)
  for (const id of p.participants) if (!d.participants.has(id)) lines.push(`${p.byId.get(id).username} left the shortlist`)
  return lines
}

export const formatUtc = ms => `${clock(ms)} UTC`
