import { utcMs } from './time.js'
import { normaliseTierId, tierScore, isHelios } from './tiers.js'

const ID = /^[1-9][0-9]{3,14}$/
const nonNegInt = v => (v === null ? null : Number.isSafeInteger(v) && v >= 0 ? v : undefined)
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const clockOf = ms => new Date(ms).toISOString().slice(11, 16)


// One applicant row -> a validated player, or a plain-language error. Shared by file import and the registration form.
export function normalisePlayer(row, date, where = 'This applicant', battle = null) {
  const id = String(row?.id ?? '')
  if (!ID.test(id)) return { error: `${where}: the game ID must be 4–15 digits.` }
  if (typeof row.username !== 'string' || !row.username.trim() || row.username.length > 64) return { error: `${where}: a name is required.` }
  let availability = null
  if (row.availabilityUTC != null) {
    if (!Array.isArray(row.availabilityUTC)) return { error: `${where}: availability must be a list of time windows.` }
    availability = []
    const overnight = Boolean(battle) && new Date(battle.end).getUTCDate() !== new Date(battle.start).getUTCDate()
    for (const pair of row.availabilityUTC) {
      if (!Array.isArray(pair) || !TIME.test(pair[0]) || !TIME.test(pair[1])) {
        return { error: `${where}: availability window ${JSON.stringify(pair)} is not a valid UTC start and end.` }
      }
      // In an overnight battle, clock times before the battle starts belong to the next day.
      const dayOf = t => overnight && t < clockOf(battle.start) ? 86400000 : 0
      const start = utcMs(date, pair[0]) + dayOf(pair[0])
      const end = utcMs(date, pair[1]) + dayOf(pair[1])
      if (end <= start) return { error: `${where}: availability window ${JSON.stringify(pair)} is not a valid UTC start and end.` }
      availability.push({ start, end })
    }
  }
  const meat = nonNegInt(row.meat)
  const wood = nonNegInt(row.wood)
  const city = nonNegInt(row.cityPower)
  if (meat === undefined || wood === undefined || city === undefined) return { error: `${where}: meat, wood and City Power must be whole numbers, zero, or blank.` }
  const troops = { infantry: normaliseTierId(row.tiers?.INF), lancer: normaliseTierId(row.tiers?.LAN), marksman: normaliseTierId(row.tiers?.MM) }
  const score = tierScore(troops)
  return {
    warning: score === null ? `${where}: troop tiers are incomplete, so no Tier Troop Power is shown.` : null,
    player: {
      id, username: row.username.trim(), potentialLeader: row.potentialLeader === true,
      homeAlliance: typeof row.homeAlliance === 'string' ? row.homeAlliance : '',
      furnaceLevel: Number.isSafeInteger(row.furnace) ? `FC${row.furnace}` : undefined,
      troops, tierScore: score, heliosCount: Object.values(troops).filter(isHelios).length,
      labScore: Number.isSafeInteger(row.labScore) ? row.labScore : null,
      labRank: Number.isSafeInteger(row.labRank) ? row.labRank : null,
      cityPower: city, meat, wood,
      norahL5: row.norahL5 === true ? true : row.norahL5 === false ? false : null,
      voice: row.voice === true ? true : row.voice === false ? false : null,
      availability, attendancePercent: Number.isFinite(row.attendancePercent) ? row.attendancePercent : null,
      languages: Array.isArray(row.languages) ? row.languages.map(String) : [],
      preferredTeammateId: row.preferredTeammateId ? String(row.preferredTeammateId) : null,
      locked: row.locked === true,
    },
  }
}

const heliosId = tier => { const m = String(tier ?? '').match(/^Helios FC(\d+)$/); return m ? `H${m[1]}` : tier }
const hhmm = ms => { const d = new Date(ms); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}` }

// The same versioned JSON the importer reads, so an export always round-trips.
export function exportApplicants(plan) {
  return { schemaVersion: 1, synthetic: false, event: {
    applicantId: plan.event.applicantId, date: plan.event.date, battleUTC: [hhmm(plan.event.battle.start), hhmm(plan.event.battle.end)],
    alliances: plan.event.alliances, targetParticipants: plan.event.targetParticipants, targetLeaders: plan.event.targetLeaders, capacityPerAlliance: plan.event.capacity },
  players: plan.players.map(p => ({ id: p.id, username: p.username, potentialLeader: p.potentialLeader, homeAlliance: p.homeAlliance,
    furnace: p.furnaceLevel ? Number(p.furnaceLevel.slice(2)) : null, tiers: { INF: heliosId(p.troops.infantry), LAN: heliosId(p.troops.lancer), MM: heliosId(p.troops.marksman) },
    labScore: p.labScore, labRank: p.labRank, cityPower: p.cityPower, norahL5: p.norahL5, voice: p.voice, meat: p.meat, wood: p.wood,
    availabilityUTC: p.availability == null ? null : p.availability.map(w => [hhmm(w.start), hhmm(w.end)]),
    attendancePercent: p.attendancePercent, languages: p.languages, preferredTeammateId: p.preferredTeammateId, locked: p.locked })) }
}

// Fields a leader must still chase. Never guessed.
export function missingDetails(p) {
  const out = []
  if (p.availability == null) out.push('times')
  if (p.norahL5 == null) out.push('Norah')
  if (p.meat == null || p.wood == null) out.push('meat/wood')
  if (p.tierScore == null) out.push('troop tiers')
  if (p.labScore == null && p.labRank == null) out.push('Lab')
  return out
}

// Versioned, validated import. Returns { ok, errors, warnings, event, players }; nothing is
// committed until the caller applies the result, so a bad file can never half-load.
export function parseApplicantFile(input) {
  const errors = []
  const warnings = []
  if (!input || typeof input !== 'object') return { ok: false, errors: ['This is not a Frostdragon applicant file.'], warnings }
  if (input.schemaVersion !== 1) errors.push(`Unsupported schema version ${input.schemaVersion}. Expected 1.`)
  const ev = input.event
  if (!ev || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date ?? '') || !Array.isArray(ev.battleUTC) || !TIME.test(ev.battleUTC[0]) || !TIME.test(ev.battleUTC[1])) {
    errors.push('The event needs a date and a UTC battle start and end time.')
  }
  if (!Array.isArray(input.players) || input.players.length > 1000) errors.push('The file needs a list of at most 1,000 applicants.')
  if (errors.length) return { ok: false, errors, warnings }

  const battle = { start: utcMs(ev.date, ev.battleUTC[0]), end: utcMs(ev.date, ev.battleUTC[1]) }
  if (battle.end === battle.start) return { ok: false, errors: ['The battle must end after it starts.'], warnings }
  if (battle.end < battle.start) battle.end += 86400000 // ends after midnight, on the next day

  const seen = new Set()
  const players = []
  input.players.forEach((row, index) => {
    const where = `Applicant ${index + 1}${row?.username ? ` (${row.username})` : ''}`
    const result = normalisePlayer(row, ev.date, where, battle)
    if (result.error) return errors.push(result.error)
    if (seen.has(result.player.id)) return errors.push(`${where}: game ID ${result.player.id} appears more than once.`)
    seen.add(result.player.id)
    if (result.warning) warnings.push(result.warning)
    players.push(result.player)
  })
  for (const player of players) {
    if (player.preferredTeammateId && !seen.has(player.preferredTeammateId)) {
      warnings.push(`${player.username}: preferred teammate ${player.preferredTeammateId} is not an applicant.`)
      player.preferredTeammateId = null
    }
  }
  if (errors.length) return { ok: false, errors, warnings }
  return {
    ok: true, errors, warnings, players,
    event: {
      applicantId: String(ev.applicantId ?? ''), date: ev.date, battle,
      alliances: Array.isArray(ev.alliances) && ev.alliances.length ? ev.alliances.map(String) : ['ARC', 'HOT'],
      targetParticipants: ev.targetParticipants ?? 56, targetLeaders: ev.targetLeaders ?? 6,
      capacityPerAlliance: ev.capacityPerAlliance ?? 60,
      battleUnconfirmed: ev.battleUnconfirmed === true,
      registrationDeadline: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(ev.registrationDeadlineUTC ?? '') ? Date.parse(`${ev.registrationDeadlineUTC}:00Z`) : null,
    },
  }
}

// Import preview against the existing registrations: what would be added, changed, or conflict.
export function previewImport(existing, incoming) {
  const byId = new Map(existing.map(p => [p.id, p]))
  const added = []
  const changed = []
  const conflicts = []
  for (const player of incoming) {
    const old = byId.get(player.id)
    if (!old) { added.push(player); continue }
    const diffs = ['username', 'labScore', 'cityPower', 'norahL5', 'meat', 'wood'].filter(k => old[k] !== player[k])
    if (JSON.stringify(old.availability) !== JSON.stringify(player.availability)) diffs.push('availability')
    if (!diffs.length) continue
    ;(old.locked ? conflicts : changed).push({ id: player.id, name: player.username, fields: diffs })
  }
  return { added, changed, conflicts }
}
