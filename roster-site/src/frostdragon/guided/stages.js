import { analyse } from './readiness.js'
import { derive, hasScope } from './plan.js'
import { clock } from './time.js'

export const STAGE_INFO = [
  { id: 'strategy', number: 1, name: 'Battle strategy', short: 'Strategy', purpose: 'Select the objectives: Capital, Spires or personal points.' },
  { id: 'selection', number: 2, name: 'Registration', short: 'Registration', purpose: 'Review applicants, shortlist joiners and choose rally leaders.' },
  { id: 'teams', number: 3, name: 'Teams and allocation', short: 'Teams', purpose: 'Build each leader\'s team and place it in an alliance.' },
  { id: 'readiness', number: 4, name: 'Battle readiness', short: 'Readiness', purpose: 'Make sure the plan works throughout battle.' },
  { id: 'approval', number: 5, name: 'Approve and share', short: 'Approval', purpose: 'Approve and communicate responsibilities.' },
]

// A build can expose only the first N stages (VITE_FD_MAX_STAGE). Later stages are hidden, not removed.
export const STAGE_LIMIT = Number(import.meta.env?.VITE_FD_MAX_STAGE) || STAGE_INFO.length
export const stageAvailable = id => (STAGE_INFO.find(s => s.id === id)?.number ?? 0) <= STAGE_LIMIT

const hash = text => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return (h >>> 0).toString(36) }
const sorted = a => [...a].sort()

// What each stage owns. A stage is "stale" when anything owned by an earlier stage changed after it was finished.
function ownedData(plan) {
  return {
    strategy: [plan.objectives.map(o => o.id), plan.support, plan.tyrant, plan.spireTargets ?? {}],
    selection: [sorted(plan.selection.participants), sorted(plan.selection.waitlist), plan.event.alliances, plan.leaders, plan.extraLeaders],
    teams: [Object.entries(plan.teams).map(([id, t]) => [id, sorted(t.joiners), t.alliance]).sort()],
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
  const chosen = new Set([...plan.selection.participants, ...plan.selection.waitlist, ...plan.selection.excluded])
  const teamsReady = hasScope(plan) && (plan.objectives.length === 0 || Object.keys(plan.teams).length > 0)
  const criteria = {
    strategy: [
      { text: plan.objectives.length ? `${plan.objectives.length} objective${plan.objectives.length === 1 ? '' : 's'} chosen` : 'Choose at least one objective', met: hasScope(plan) },
    ],
    selection: [
      { text: `${plan.selection.participants.length} of ${plan.event.targetParticipants ?? '—'} shortlisted`, met: plan.selection.participants.length > 0 },
      { text: 'Roster approved', met: plan.selection.approved },
      { text: `${plan.objectives.filter(o => plan.leaders[o.id]?.primary).length} of ${plan.objectives.length} objectives have a rally leader`, met: hasScope(plan) && plan.objectives.every(o => plan.leaders[o.id]?.primary) },
      { text: 'Gaps in leader coverage reviewed', met: hasScope(plan) && (plan.objectives.length === 0 || slotsCount > 0) && open('selection').length === 0 },
    ],
    teams: [
      { text: `${d.unallocated.length} selected players still unallocated`, met: teamsReady && d.unallocated.length === 0 },
      { text: 'Team shortages reviewed', met: teamsReady && open('teams', ['warning', 'verify']).length === 0 },
      { text: `${Object.values(plan.teams).filter(t => t.alliance).length} of ${Object.keys(plan.teams).length} teams placed in an alliance`, met: teamsReady && Object.values(plan.teams).every(t => t.alliance) },
      { text: 'No alliance is over capacity', met: Object.values(d.allianceStats).every(s => !s.overCapacity) },
    ],
    readiness: [
      { text: `${analysis.summary.errors} blocking errors`, met: teamsReady && analysis.summary.errors === 0 },
      { text: `${analysis.summary.unresolved} warnings still to review`, met: teamsReady && analysis.summary.unresolved === 0 },
    ],
    approval: [{ text: 'Battle plan approved', met: Boolean(plan.approval) && plan.approval.editing !== true }],
  }
  const fp = upstreamFingerprints(plan)
  const rows = STAGE_INFO.filter(info => info.number <= STAGE_LIMIT).map(info => {
    const list = criteria[info.id]
    const met = list.every(c => c.met)
    // "In progress" only once real work exists for that stage; vacuously-true criteria must not look like progress.
    const hasWork = {
      strategy: hasScope(plan),
      selection: plan.selection.participants.length > 0 || d.leaderIds.size > 0,
      teams: Object.values(plan.teams).some(t => t.joiners.length || t.alliance),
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
