import { availabilityAt, battleSlots, normalizeAvailability } from './availability.js'

export const ALLIANCES = ['ARC', 'HOT', 'RKG', 'WAR', 'LUN']

export function emptyDraft() {
  return { version: 1, settings: {
    primary: 'ARC', support: [], signup: '', dispatch: '', start: '', end: '',
    capacity: '', minimum: '',
  }, candidates: [] }
}

export function utcInput(value) {
  return value ? Date.parse(value + 'Z') : NaN
}

export function battleWindow(settings) {
  const start = utcInput(settings.start)
  const end = utcInput(settings.end)
  return Number.isFinite(start) && end > start && end - start <= 86400000 ? { start, end } : null
}

export function moveCandidate(draft, id, destination, partnerId) {
  const { settings, candidates } = draft
  const player = candidates.find(candidate => candidate.id === id)
  const partner = candidates.find(candidate => candidate.id === partnerId)
  if (!player || player.locked || (partnerId && (!partner || partner.locked || partner === player))) {
    throw new Error('Select unlocked candidates.')
  }
  if (partner) destination = partner.alliance
  if (destination && ![settings.primary, ...settings.support].includes(destination)) {
    throw new Error('Choose a participating alliance.')
  }
  if (destination && !partner && player.alliance !== destination) {
    const capacity = Number(settings.capacity)
    if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error('Set the roster capacity first.')
    if (candidates.filter(candidate => candidate.alliance === destination).length >= capacity) {
      throw new Error('This roster is full. Choose a player to swap.')
    }
  }
  return { ...draft, candidates: candidates.map(candidate => {
    if (candidate === player) return { ...candidate, alliance: destination }
    if (candidate === partner) return { ...candidate, alliance: player.alliance }
    return candidate
  }) }
}

export function deriveCoverage(draft) {
  const battle = battleWindow(draft.settings)
  if (!battle) return []
  const slots = battleSlots(battle)
  return [draft.settings.primary, ...draft.settings.support].map(alliance => {
    const roster = draft.candidates.filter(candidate => candidate.alliance === alliance)
      .map(candidate => ({ ...candidate, availability: normalizeAvailability(candidate.availability, battle) }))
    const intervals = slots.map(slot => ({
      ...slot,
      confirmed: roster.filter(candidate => availabilityAt(candidate.availability, slot) === 'confirmed').length,
      unknown: roster.filter(candidate => candidate.availability === null).length,
    }))
    return { alliance, roster, intervals, minimum: Math.min(...intervals.map(slot => slot.confirmed)) }
  })
}

export function coverageRecommendations(draft, interval, alliance) {
  const baseline = deriveCoverage(draft)
  const target = baseline.find(row => row.alliance === alliance)
  if (!target || !interval) return []
  const before = target.intervals.find(slot => slot.start === interval.start)
  if (!before) return []
  const battle = battleWindow(draft.settings)
  const outgoing = draft.candidates.filter(candidate => candidate.alliance === alliance && !candidate.locked
    && availabilityAt(normalizeAvailability(candidate.availability, battle), interval) !== 'confirmed')
  const incoming = draft.candidates.filter(candidate => candidate.alliance !== alliance && !candidate.locked
    && availabilityAt(normalizeAvailability(candidate.availability, battle), interval) === 'confirmed')
  const recommendations = []
  for (const candidate of incoming) {
    const attempts = candidate.alliance ? outgoing : [null, ...outgoing]
    for (const exchange of attempts) {
      let plan
      try {
        plan = moveCandidate(draft, candidate.id, alliance, exchange?.id)
      } catch {
        continue
      }
      const after = deriveCoverage(plan)
      const impacts = after.map(row => ({
        alliance: row.alliance,
        before: baseline.find(original => original.alliance === row.alliance).minimum,
        after: row.minimum,
      }))
      const coverageAfter = after.find(row => row.alliance === alliance).intervals.find(slot => slot.start === interval.start)
      if (coverageAfter.confirmed <= before.confirmed) continue
      if (impacts.some(impact => impact.alliance !== alliance && impact.after < Math.min(impact.before, Number(draft.settings.minimum)))) continue
      recommendations.push({ candidate, exchange, impacts, plan, before: before.confirmed, after: coverageAfter.confirmed })
    }
  }
  return recommendations.sort((a, b) => b.after - a.after || Number(Boolean(a.exchange)) - Number(Boolean(b.exchange))
    || a.candidate.id.localeCompare(b.candidate.id) || (a.exchange?.id ?? '').localeCompare(b.exchange?.id ?? '')).slice(0, 5)
}
