import { coveredMs, mergeWindows } from './time.js'

export const DEFAULT_WEIGHTS = { lab: 30, tier: 25, availability: 20, city: 10, healing: 10, attendance: 5, norah: 0, voice: 0 }
// Healing targets are configurable and independent. These defaults are illustrative, not game rules.
export const DEFAULT_HEALING_TARGETS = { meat: 1_000_000_000, wood: 1_000_000_000 }

export const METRICS = [
  { key: 'lab', label: 'Lab performance', help: 'Lab score. Rank is shown but never counted twice.' },
  { key: 'tier', label: 'Tier Troop Power', help: 'Quality of highest troop tiers, not quantities.' },
  { key: 'availability', label: 'Availability', help: 'Share of the battle with confirmed availability.' },
  { key: 'city', label: 'City Power', help: 'Broad development proxy.' },
  { key: 'healing', label: 'Healing readiness', help: 'Meat and wood against your targets. Extra gives no bonus.' },
  { key: 'attendance', label: 'Attendance', help: 'Past attendance, when known.' },
  { key: 'norah', label: 'Norah L5', help: 'Confirmed Norah level 5 joiner skill.' },
  { key: 'voice', label: 'Voice chat', help: 'Confirmed voice chat.' },
]

const TIER_MIN = 66
const TIER_MAX = 148

// Weights are relative. Negative values and an all-zero set are rejected, never silently fixed.
export function normaliseWeights(weights) {
  const entries = METRICS.map(({ key }) => [key, Number(weights?.[key] ?? 0)])
  if (entries.some(([, value]) => !Number.isFinite(value) || value < 0)) throw new RangeError('Weights must be zero or more.')
  const total = entries.reduce((sum, [, value]) => sum + value, 0)
  if (total <= 0) throw new RangeError('Give at least one priority a weight above zero.')
  return Object.fromEntries(entries.map(([key, value]) => [key, value / total]))
}

export function validateHealingTargets(targets) {
  for (const key of ['meat', 'wood']) {
    if (!Number.isSafeInteger(targets?.[key]) || targets[key] <= 0) throw new RangeError(`The ${key} target must be a whole number above zero.`)
  }
  return targets
}

// Healing = 100 * min(1, meat/targetMeat, wood/targetWood). Unknown resources give null, never zero.
export function healingScore(player, targets = DEFAULT_HEALING_TARGETS) {
  if (player.meat == null || player.wood == null) return null
  return 100 * Math.min(1, player.meat / targets.meat, player.wood / targets.wood)
}

export function poolContext(players) {
  return {
    maxLab: Math.max(1, ...players.map(p => p.labScore ?? 0)),
    maxCity: Math.max(1, ...players.map(p => p.cityPower ?? 0)),
    maxRank: Math.max(1, ...players.map(p => p.labRank ?? 0)),
  }
}

// 0–100 per metric, or null when there is no evidence.
export function metricValues(player, ctx, battle, healingTargets) {
  const windows = mergeWindows(player.availability, battle)
  return {
    lab: player.labScore != null ? 100 * player.labScore / ctx.maxLab
      : player.labRank != null ? 100 * (1 - (player.labRank - 1) / ctx.maxRank) : null,
    tier: player.tierScore != null ? Math.max(0, Math.min(100, 100 * (player.tierScore - TIER_MIN) / (TIER_MAX - TIER_MIN))) : null,
    availability: windows ? 100 * coveredMs(windows) / (battle.end - battle.start) : null,
    city: player.cityPower != null ? 100 * player.cityPower / ctx.maxCity : null,
    healing: healingScore(player, healingTargets),
    attendance: player.attendancePercent,
    norah: player.norahL5 == null ? null : player.norahL5 ? 100 : 0,
    voice: player.voice == null ? null : player.voice ? 100 : 0,
  }
}

// Points are earned only from known evidence. `coverage` is the share of the weighting backed
// by evidence; `ceiling` is the best this player could reach if the unknowns were all perfect.
// Players below 80% coverage are marked not comparable.
export function scorePlayer(player, ctx, battle, weights, healingTargets = DEFAULT_HEALING_TARGETS) {
  const w = normaliseWeights(weights)
  const values = metricValues(player, ctx, battle, healingTargets)
  let score = 0
  let known = 0
  const contributions = METRICS.map(({ key, label }) => {
    const value = values[key]
    const points = value == null ? null : w[key] * value
    if (w[key] > 0) {
      if (points != null) { score += points; known += w[key] }
    }
    return { key, label, weight: w[key], value, points, missing: w[key] > 0 && value == null }
  })
  const missingWeight = 1 - known
  return {
    score: Math.round(score * 10) / 10,
    coverage: Math.round(known * 1000) / 1000,
    ceiling: Math.round((score + missingWeight * 100) * 10) / 10,
    comparable: known >= 0.8,
    contributions,
  }
}

export function scoreAll(players, battle, weights, healingTargets) {
  const ctx = poolContext(players)
  return new Map(players.map(p => [p.id, scorePlayer(p, ctx, battle, weights, healingTargets)]))
}

// Stable ranking: score desc, then game ID asc. Used everywhere so ties never reorder between renders.
export function rankByScore(players, scores) {
  return [...players].sort((a, b) => scores.get(b.id).score - scores.get(a.id).score || a.id.localeCompare(b.id))
}
