import { OBJECTIVE_CATALOG, objectiveImpact, reduce } from './plan.js'

// The approved Dragon Crypt arrangement. Plan ids are the existing catalogue ids so saved plans stay compatible.
// `dir` is where the objective sits relative to the Capital; `tone` selects the semantic colour in redesign.css.
export const BATTLEFIELD = [
  { id: 'spire-2', pos: 'north', dir: 'North', name: 'Shield Spire', short: 'Shield Spire', stat: 'Defence', reward: '+20%', rewardText: '+20% troop defence', tone: 'defence', kind: 'spire' },
  { id: 'spire-4', pos: 'west', dir: 'West', name: 'Blade Spire', short: 'Blade Spire', stat: 'Attack', reward: '+20%', rewardText: '+20% troop attack', tone: 'attack', kind: 'spire' },
  { id: 'capital', pos: 'centre', dir: 'Centre', name: 'Frostdragon Capital', short: 'Capital', stat: 'Tyrant title', reward: 'Tyrant title', rewardText: 'Tyrant title · 30-day reign', tone: 'attack', kind: 'capital' },
  { id: 'spire-3', pos: 'east', dir: 'East', name: 'Dragonbane Spire', short: 'Dragonbane', stat: 'Lethality', reward: '+20%', rewardText: '+20% troop lethality', tone: 'lethality', kind: 'spire' },
  { id: 'spire-1', pos: 'south', dir: 'South', name: 'Life Spire', short: 'Life Spire', stat: 'Health', reward: '+20%', rewardText: '+20% troop health', tone: 'health', kind: 'spire' },
]
export const OBJECTIVE_IDS = OBJECTIVE_CATALOG.map(o => o.id) // canonical order used by the plan
export const BY_ID = Object.fromEntries(BATTLEFIELD.map(o => [o.id, o]))
const VALID = new Set(OBJECTIVE_IDS)

export const MODES = [['objectives', 'Battle objectives'], ['points', 'Personal points only']]

// Summary order follows the plan's order (Capital first, then the Spires) so it never reshuffles while selecting.
export const inPlanOrder = ids => OBJECTIVE_IDS.filter(id => ids.includes(id))

export const toggleObjective = (ids, id) => VALID.has(id) ? inPlanOrder(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]) : ids

// What the plan says today. Custom objectives (added later in Registration) are not part of the battlefield draft.
export function strategyFromPlan(plan) {
  const objectives = inPlanOrder(plan.objectives.map(o => o.id))
  const points = plan.support?.personalPoints === true
  return { mode: objectives.length === 0 && points ? 'points' : 'objectives', objectives }
}

// Confirmation is possible with at least one battlefield objective, or when Personal points only is the active mode.
export const canConfirm = ({ mode, objectives }) => mode === 'points' || objectives.length > 0

export const sanitiseDraft = raw => {
  if (!raw || typeof raw !== 'object') return null
  const mode = raw.mode === 'points' ? 'points' : 'objectives'
  if (!Array.isArray(raw.objectives)) return null
  return { mode, objectives: inPlanOrder(raw.objectives.filter(id => VALID.has(id))) }
}

// Everything the confirmation would switch off, with the work that would be set aside (existing safeguard).
export function confirmImpact(plan, draft) {
  const want = new Set(draft.mode === 'points' ? [] : draft.objectives)
  const keepCustom = draft.mode !== 'points' // other objectives added in Registration are only set aside by Personal points only
  const off = plan.objectives.map(o => o.id).filter(id => !want.has(id) && !(keepCustom && !VALID.has(id)))
  const parts = off.map(id => objectiveImpact(plan, id))
  const uniq = f => [...new Set(parts.flatMap(f))]
  return { off, leaders: uniq(p => p.leaders), members: uniq(p => p.members), alliances: uniq(p => p.alliances), hasWork: parts.some(p => p.hasWork) }
}

// Pure plan transform for the Confirm action. Only the active strategy is written; the inactive draft is simply not applied.
// Existing leaders and teams of a switched-off objective are archived by the plan itself and restored if it comes back.
export function applyStrategy(plan, draft) {
  const want = new Set(draft.mode === 'points' ? [] : draft.objectives)
  let next = plan
  if (draft.mode === 'points') for (const id of plan.objectives.map(o => o.id)) if (!VALID.has(id)) next = reduce(next, { type: 'setObjectiveActive', args: [id, false] })
  for (const id of OBJECTIVE_IDS) {
    const isOn = next.objectives.some(o => o.id === id)
    if (isOn !== want.has(id)) next = reduce(next, { type: 'setObjectiveActive', args: [id, want.has(id)] })
  }
  const points = draft.mode === 'points'
  if ((next.support?.personalPoints === true) !== points) next = reduce(next, { type: 'setSupport', args: [{ personalPoints: points }] })
  return next
}

export const selectionAnnouncement = ids => ids.length ? `${ids.length} ${ids.length === 1 ? 'objective' : 'objectives'} selected: ${ids.map(id => BY_ID[id].name).join(', ')}.` : 'No objectives selected.'
