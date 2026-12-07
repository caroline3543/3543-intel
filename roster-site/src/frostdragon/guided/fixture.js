import { utcMs } from './time.js'
import { normaliseTierId, tierScore, isHelios } from './tiers.js'

const ID = /^[1-9][0-9]{3,14}$/
const nonNegInt = v => (v === null ? null : Number.isSafeInteger(v) && v >= 0 ? v : undefined)
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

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
  if (!(battle.end > battle.start)) return { ok: false, errors: ['The battle must end after it starts.'], warnings }

  const seen = new Set()
  const players = []
  input.players.forEach((row, index) => {
    const where = `Applicant ${index + 1}${row?.username ? ` (${row.username})` : ''}`
    const id = String(row?.id ?? '')
    if (!ID.test(id)) return errors.push(`${where}: the game ID must be 4–15 digits.`)
    if (seen.has(id)) return errors.push(`${where}: game ID ${id} appears more than once.`)
    seen.add(id)
    if (typeof row.username !== 'string' || !row.username.trim() || row.username.length > 64) return errors.push(`${where}: a name is required.`)

    let availability = null
    if (row.availabilityUTC != null) {
      if (!Array.isArray(row.availabilityUTC)) return errors.push(`${where}: availability must be a list of time windows.`)
      availability = []
      for (const pair of row.availabilityUTC) {
        if (!Array.isArray(pair) || !TIME.test(pair[0]) || !TIME.test(pair[1]) || pair[1] <= pair[0]) {
          return errors.push(`${where}: availability window ${JSON.stringify(pair)} is not a valid UTC start and end.`)
        }
        availability.push({ start: utcMs(ev.date, pair[0]), end: utcMs(ev.date, pair[1]) })
      }
    }
    const meat = nonNegInt(row.meat)
    const wood = nonNegInt(row.wood)
    const city = nonNegInt(row.cityPower)
    if (meat === undefined || wood === undefined || city === undefined) return errors.push(`${where}: meat, wood and City Power must be whole numbers, zero, or blank.`)
    const troops = { infantry: normaliseTierId(row.tiers?.INF), lancer: normaliseTierId(row.tiers?.LAN), marksman: normaliseTierId(row.tiers?.MM) }
    const score = tierScore(troops)
    if (score === null) warnings.push(`${where}: troop tiers are incomplete, so no Tier Troop Power is shown.`)
    players.push({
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
    })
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
