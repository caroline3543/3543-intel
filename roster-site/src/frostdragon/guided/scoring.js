import { coveredMs, mergeWindows } from './time.js'

// Five weighted metrics. Strategic qualifications (leader suitability, Norah, voice, troop qualifications) stay out of the score.
export const DEFAULT_WEIGHTS = { lab: 30, tier: 25, availability: 20, healing: 10, city: 10 }
// Healing targets are configurable and independent. These defaults are illustrative, not game rules.
// Stored in plain units (1M = 1,000,000; 1B = 1,000,000,000). Organisers set their own targets.
export const DEFAULT_HEALING_TARGETS = { meat: 500_000_000, wood: 500_000_000 }
export const UNIT = { K: 1e3, M: 1e6, B: 1e9 }
// Parse "500M", "1.5B", "750000000" into plain units; null when invalid.
export function parseAmount(text) {
  const m = /^\s*([0-9]+(?:\.[0-9]+)?)\s*([kKmMbB]?)\s*$/.exec(String(text ?? ''))
  if (!m) return null
  const v = Number(m[1]) * (m[2] ? UNIT[m[2].toUpperCase()] : 1)
  return Number.isFinite(v) ? Math.round(v) : null
}
export function formatAmount(n) {
  if (n == null) return '—'
  const trim = x => String(Math.round(x * 100) / 100)
  return n >= 1e9 ? `${trim(n / 1e9)}B` : n >= 1e6 ? `${trim(n / 1e6)}M` : n >= 1e3 ? `${trim(n / 1e3)}K` : String(n)
}

export const METRICS = [
  { key: 'lab', label: 'Lab performance', help: 'Lab score. Rank is shown but never counted twice.' },
  { key: 'tier', label: 'Tier Troop Power', help: 'Quality of highest troop tiers, not quantities.' },
  { key: 'availability', label: 'Availability', help: 'Share of the battle with confirmed availability.' },
  { key: 'healing', label: 'Healing resources', help: 'Meat and wood against your targets. Extra gives no bonus.' },
  { key: 'city', label: 'City power', help: 'Broad development proxy.' },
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
    if (!Number.isFinite(targets?.[key]) || targets[key] <= 0) throw new RangeError(`The ${key} target must be a number above zero.`)
  }
  return targets
}

// Healing suitability: average of meat and wood attainment, each min(1, amount/target) and capped at 100%.
// A confirmed zero counts as 0% attainment. Missing data is never zero: the player is incomplete and the
// missing resource is named. Full precision is kept; callers round for display only.
export function healingDetail(player, targets = DEFAULT_HEALING_TARGETS) {
  const part = (amount, target) => {
    if (amount == null) return { amount: null, target, attainment: null, shortfall: null, missing: true }
    if (!Number.isFinite(amount) || amount < 0) return { amount, target, attainment: null, shortfall: null, missing: true, invalid: true }
    return { amount, target, attainment: Math.min(1, amount / target), shortfall: Math.max(0, target - amount), missing: false }
  }
  const meat = part(player.meat, targets.meat)
  const wood = part(player.wood, targets.wood)
  const missing = [meat.missing && 'meat', wood.missing && 'wood'].filter(Boolean)
  const known = [meat, wood].filter(x => !x.missing)
  // Documented policy: an incomplete pair earns no healing points and lowers coverage; it is never treated as zero.
  const suitability = missing.length ? null : (meat.attainment + wood.attainment) / 2
  return { meat, wood, missing, complete: !missing.length, suitability, known: known.length,
    status: missing.length ? 'incomplete' : meat.attainment >= 1 && wood.attainment >= 1 ? 'met' : meat.attainment < 1 && wood.attainment < 1 ? 'below-both' : meat.attainment < 1 ? 'below-meat' : 'below-wood' }
}

// 0–100, or null when either resource is missing.
export function healingScore(player, targets = DEFAULT_HEALING_TARGETS) {
  const d = healingDetail(player, targets)
  return d.suitability == null ? null : 100 * d.suitability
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

// Whole-number percentages that always add to 100 (largest remainder), for display only.
export function displayPercents(weights) {
  const n = normaliseWeights(weights)
  const raw = METRICS.map(({ key }) => ({ key, v: n[key] * 100 }))
  const out = Object.fromEntries(raw.map(r => [r.key, Math.floor(r.v)]))
  let left = 100 - Object.values(out).reduce((a, b) => a + b, 0)
  for (const r of [...raw].sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)) || a.key.localeCompare(b.key))) { if (left <= 0) break; out[r.key]++; left-- }
  return out
}
