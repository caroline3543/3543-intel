import { healingDetail } from './scoring.js'

// Resource screening, run first in Roster progress.
// - reject: complete resource data and below the minimum meat or wood, and not valuable elsewhere.
// - rescue: below the minimum but strong on everything else. Not rejected: the organiser may arrange a farm or resources.
// - unknown: a resource figure is missing. Never treated as zero, never rejected automatically.
// "Strong elsewhere" is the score on the non-healing metrics only, so a resource gap cannot hide or inflate it.
export const VALUABLE_PERCENTILE = 0.75

export function otherScore(score) {
  let points = 0, weight = 0
  for (const c of score.contributions) {
    if (c.key === 'healing' || c.points == null) continue
    points += c.points; weight += c.weight
  }
  return weight > 0 ? points / weight : null // 0..100 over the metrics that have evidence
}

export function screenResources(plan, scores) {
  const sel = plan.selection
  const protectedIds = new Set([...(sel.kept ?? []), ...plan.locks.players, plan.tyrant?.candidateId].filter(Boolean))
  const others = plan.players.map(p => otherScore(scores.get(p.id))).filter(v => v != null).sort((a, b) => a - b)
  const cut = others.length ? others[Math.min(others.length - 1, Math.floor(others.length * VALUABLE_PERCENTILE))] : Infinity
  const out = { reject: [], rescue: [], unknown: [], ok: 0, valuableCut: cut }
  for (const p of plan.players) {
    const d = healingDetail(p, plan.healingTargets)
    if (!d.complete) { out.unknown.push(p.id); continue }
    if (d.status === 'met') { out.ok++; continue }
    const other = otherScore(scores.get(p.id))
    const valuable = other != null && other >= cut
    if (valuable) out.rescue.push(p.id)
    else if (!protectedIds.has(p.id) && (sel.participants.includes(p.id) || !sel.excluded.includes(p.id))) out.reject.push(p.id)
  }
  return out
}
