// Builds a Frostdragon applicant file from data the live app already holds: the saved registrations in the
// Frostdragon draft, enriched with each player's roster record. Nothing is invented. Anything the roster does
// not hold (meat, wood, voice chat, city power) is left blank and shows as "not shared" in the planner.
const hhmm = ms => new Date(ms).toISOString().slice(11, 16)
const clean = value => (value === '' || value == null ? null : value)
const whole = value => { const n = Number(String(value ?? '').replace(/\D/g, '')); return Number.isSafeInteger(n) && n > 0 ? n : null }

export function windowsWithin(windows, battle) {
  if (!Array.isArray(windows)) return null
  return windows.map(w => [Math.max(w.start, battle.start), Math.min(w.end, battle.end)]).filter(([s, e]) => e > s).map(([s, e]) => [hhmm(s), hhmm(e)])
}

export function applicantRow(candidate, player, battle) {
  const p = player ?? {}
  const ranks = p.providerRankings?.labyrinth
  // meat, wood and city power are not held by the roster: explicit nulls mean "not shared", never zero.
  const row = { id: String(candidate.id), username: candidate.username || p.username || p.alias || String(candidate.id), meat: null, wood: null, cityPower: null }
  if (p.allianceTag) row.homeAlliance = p.allianceTag
  const furnace = whole(p.furnaceLevel); if (furnace) row.furnace = furnace
  const tiers = { INF: clean(p.troops?.infantry), LAN: clean(p.troops?.lancer), MM: clean(p.troops?.marksman) }
  if (tiers.INF || tiers.LAN || tiers.MM) row.tiers = tiers
  const rank = Number(ranks?.rank ?? p.providerDetails?.ranks?.labyrinth_rank); if (Number.isSafeInteger(rank) && rank > 0) row.labRank = rank
  const score = Number(ranks?.score ?? p.providerDetails?.ranks?.labyrinth); if (Number.isSafeInteger(score) && score >= 0) row.labScore = score
  if (p.potentialLeader === true || (Array.isArray(p.roles) && p.roles.includes('Rally Lead'))) row.potentialLeader = true
  if (candidate.norahL5 === true || candidate.norahL5 === false) row.norahL5 = candidate.norahL5
  const windows = windowsWithin(candidate.availability, battle); if (windows) row.availabilityUTC = windows
  return row
}

// battle: { date: 'YYYY-MM-DD', start: 'HH:MM', end: 'HH:MM' } in UTC. registrationDeadline: 'YYYY-MM-DDTHH:MM' UTC or ''.
export function buildApplicantFile({ battle, registrationDeadline = '', alliances, candidates = [], players = [], unconfirmed = false }) {
  const startMs = Date.parse(`${battle.date}T${battle.start}:00Z`)
  let endMs = Date.parse(`${battle.date}T${battle.end}:00Z`)
  if (endMs < startMs) endMs += 86400000 // overnight battle
  const byFid = new Map(players.filter(p => p.fid).map(p => [String(p.fid), p]))
  return {
    schemaVersion: 1, synthetic: false,
    event: { date: battle.date, battleUTC: [battle.start, battle.end], alliances, ...(unconfirmed ? { battleUnconfirmed: true } : {}), ...(registrationDeadline ? { registrationDeadlineUTC: registrationDeadline } : {}) },
    players: candidates.map(c => applicantRow(c, byFid.get(String(c.id)), { start: startMs, end: endMs })),
  }
}
