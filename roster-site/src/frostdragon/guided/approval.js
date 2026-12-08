import { analyse } from './readiness.js'
import { computeStages } from './stages.js'
import { derive } from './plan.js'
import { clock } from './time.js'

const SNAPSHOT_KEYS = ['event', 'selection', 'objectives', 'leaders', 'teams', 'shared', 'acks', 'weights', 'healingTargets']

export function approvalBlockers(plan) {
  const a = analyse(plan)
  const stages = computeStages(plan, a)
  const blockers = []
  if (a.summary.errors) blockers.push(`${a.summary.errors} blocking ${a.summary.errors === 1 ? 'error' : 'errors'} must be fixed.`)
  if (a.summary.unresolved) blockers.push(`${a.summary.unresolved} ${a.summary.unresolved === 1 ? 'warning needs' : 'warnings need'} a decision: fix it or acknowledge it with a reason.`)
  for (const row of stages.rows.slice(0, 4)) if (row.status !== 'done') blockers.push(`"${row.name}" is not finished.`)
  return { blockers, analysis: a }
}

// The snapshot is a frozen JSON string. Nothing downstream mutates it; repairs happen in a draft.
export function approvePlan(plan, actor = 'Organiser', now = Date.now()) {
  if (plan.approval && plan.approval.editing !== true) throw new Error('This plan is already approved.')
  const { blockers } = approvalBlockers(plan)
  if (blockers.length) throw new Error(blockers[0])
  const snapshot = JSON.stringify(Object.fromEntries(SNAPSHOT_KEYS.map(k => [k, plan[k]])))
  const previous = plan.approval ? [...(plan.approval.history ?? []), { version: plan.approval.version, at: plan.approval.at, by: plan.approval.by }] : []
  return { ...structuredClone(plan), revision: plan.revision + 1,
    approval: { version: (plan.approval?.version ?? 0) + 1, snapshot, at: now, by: actor, editing: false, history: previous, revisionApproved: plan.revision } }
}

export function startDraftRepair(plan) {
  if (!plan.approval) throw new Error('Approve a plan before repairing it.')
  return { ...structuredClone(plan), revision: plan.revision + 1, approval: { ...plan.approval, editing: true } }
}

export function approvedPlan(plan) { return plan.approval ? JSON.parse(plan.approval.snapshot) : null }

// Exact changes between the approved snapshot and the working draft, in names.
export function changesFromApproved(plan) {
  const approved = approvedPlan(plan)
  if (!approved) return []
  const d = derive(plan)
  const name = id => d.byId.get(id)?.username ?? id
  const where = (src, id) => {
    if (src.leaders && Object.values(src.leaders).some(l => l.primary === id)) return 'leader'
    for (const [leaderId, t] of Object.entries(src.teams)) {
      if (leaderId === id) return `leader · ${src.teams[leaderId].alliance ?? 'unplaced'}`
      if (t.joiners.includes(id)) return `${name(leaderId)}'s team · ${t.alliance ?? 'unplaced'}`
      if (t.dedicated.includes(id)) return `${name(leaderId)}'s replacements · ${t.alliance ?? 'unplaced'}`
    }
    return src.shared[id] !== undefined ? `shared · ${src.shared[id] ?? 'unplaced'}` : 'unallocated'
  }
  const ids = new Set([...approved.selection.participants, ...approved.selection.reserves, ...plan.selection.participants, ...plan.selection.reserves])
  const changes = []
  for (const id of [...ids].sort()) {
    const was = where(approved, id)
    const now = where(plan, id)
    if (was !== now) changes.push({ id, name: name(id), was, now })
  }
  return changes
}

// ---- Transfers and instructions (generated from the approved snapshot only) -------------------

export function allocationTable(plan) {
  const source = plan.approval ? approvedPlan(plan) : null
  if (!source) return []
  const byId = new Map(plan.players.map(p => [p.id, p]))
  const rows = []
  for (const [leaderId, t] of Object.entries(source.teams)) {
    rows.push({ id: leaderId, role: 'Rally leader', team: leaderId, alliance: t.alliance })
    for (const id of t.joiners) rows.push({ id, role: 'Joiner', team: leaderId, alliance: t.alliance })
    for (const id of t.dedicated) rows.push({ id, role: 'Dedicated replacement', team: leaderId, alliance: t.alliance })
  }
  for (const [id, alliance] of Object.entries(source.shared)) rows.push({ id, role: 'Shared support', team: null, alliance })
  return rows.map(r => ({ ...r, player: byId.get(r.id), name: byId.get(r.id)?.username ?? r.id, home: byId.get(r.id)?.homeAlliance ?? '' }))
}

export function transferGroups(plan) {
  const rows = allocationTable(plan)
  const groups = new Map()
  for (const r of rows) {
    const key = r.home === r.alliance ? `stay:${r.alliance}` : `${r.home || 'unknown'}->${r.alliance}`
    if (!groups.has(key)) groups.set(key, { key, from: r.home || 'Unknown', to: r.alliance, stay: r.home === r.alliance, players: [] })
    groups.get(key).players.push(r)
  }
  return [...groups.values()].sort((a, b) => Number(a.stay) - Number(b.stay) || a.key.localeCompare(b.key))
}

export const DEFAULT_TEMPLATES = {
  transfer: 'Hello {names}. Please move from {from} to {to} before {deadline} UTC so you can fight with {to} in the Frostdragon Tyrant battle on {date}. Reply here when you have moved.',
  stay: 'Hello {names}. You stay in {to} for the Frostdragon Tyrant battle on {date}. Please be online from {start} UTC.',
  dragonite: 'Dragonite duty for the Frostdragon Tyrant battle on {date}: collect resources for the alliance crystal skills. Start from {start} UTC.',
  team: '{leader} leads {objectives}. Joiners: {joiners}. Replacements: {replacements}. Alliance: {alliance}.',
}

export function renderTemplate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`))
}

export function transferMessage(plan, group, template = DEFAULT_TEMPLATES) {
  const fmtDate = new Date(plan.event.battle.start).toISOString().slice(0, 10)
  return renderTemplate(group.stay ? template.stay : template.transfer, {
    names: group.players.map(p => p.name).join(', '), from: group.from, to: group.to,
    deadline: `${new Date(plan.event.deadlines.dispatch).toISOString().slice(0, 10)} ${clock(plan.event.deadlines.dispatch)}`,
    date: fmtDate, start: clock(plan.event.battle.start),
  })
}

export function teamMessage(plan, leaderId, template = DEFAULT_TEMPLATES) {
  const source = approvedPlan(plan)
  const name = id => plan.players.find(p => p.id === id)?.username ?? id
  const objectives = source.objectives.filter(o => {
    const l = source.leaders[o.id]
    return l && (l.primary === leaderId || l.handovers.some(h => h.leaderId === leaderId) || l.flexible.includes(leaderId))
  }).map(o => {
    const l = source.leaders[o.id]
    if (l.primary === leaderId) return `${o.name} (primary)`
    const h = l.handovers.find(x => x.leaderId === leaderId)
    return h ? `${o.name} ${clock(h.from)}–${clock(h.to)} UTC` : `${o.name} (flexible support)`
  })
  const t = source.teams[leaderId]
  return renderTemplate(template.team, { leader: name(leaderId), objectives: objectives.join(', ') || 'no objective',
    joiners: t.joiners.map(name).join(', ') || 'none', replacements: t.dedicated.map(name).join(', ') || 'none', alliance: t.alliance })
}

export function dragoniteMessage(plan, template = DEFAULT_TEMPLATES) {
  if (!plan.support?.dragonite) return null
  return renderTemplate(template.dragonite ?? DEFAULT_TEMPLATES.dragonite, { date: new Date(plan.event.battle.start).toISOString().slice(0, 10), start: clock(plan.event.battle.start) })
}

// Consolidated strategy summary, owned by Approval. Buffs are potential only, never guaranteed or simultaneous.
export function strategySummary(plan) {
  const lines = []
  const name = id => plan.players.find(p => p.id === id)?.username ?? id
  for (const o of plan.objectives) {
    const lead = plan.leaders[o.id]?.primary
    const alliance = lead ? plan.teams[lead]?.alliance ?? 'alliance not set' : null
    lines.push(`${o.name}: ${lead ? `${name(lead)}, ${alliance}` : 'no leader yet'}`)
  }
  const jobs = [['dragonite', 'Dragonite'], ['reinforcements', 'Reinforcements'], ['flexible', 'Flexible support'], ['personalPoints', 'Personal points']].filter(([k]) => plan.support?.[k]).map(([, l]) => l)
  if (jobs.length) lines.push(`Additional responsibilities: ${jobs.join(', ')}`)
  if (plan.tyrant?.candidateId) lines.push(`Preferred Tyrant candidate: ${name(plan.tyrant.candidateId)}`)
  const buffs = {}
  for (const o of plan.objectives) if (o.id.startsWith('spire-')) { const lead = plan.leaders[o.id]?.primary; const al = lead ? plan.teams[lead]?.alliance : null; if (al) (buffs[al] ??= []).push(`+20% ${({ 'spire-1': 'Health', 'spire-2': 'Defence', 'spire-3': 'Lethality', 'spire-4': 'Attack' })[o.id]}`) }
  const buffLine = Object.entries(buffs).map(([al, b]) => `${al}: ${b.join(', ')}`).join('; ')
  return { lines, buffLine: buffLine ? `Potential buffs (not guaranteed or necessarily simultaneous): ${buffLine}` : null }
}
