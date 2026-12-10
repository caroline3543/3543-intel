import { battleSlots, availabilityAt, mergeWindows } from './time.js'
import { rankByScore } from './scoring.js'
import { isHelios } from './tiers.js'

// Eligibility here is only what the data can prove. Unknown availability stays eligible but
// flagged for verification; confirmed absence for the entire battle is the only exclusion.
export function eligibility(player, battle) {
  const windows = mergeWindows(player.availability, battle)
  if (windows && !windows.length) return { eligible: false, reason: 'Not available at any point in the battle.' }
  return { eligible: true, unknown: windows == null }
}

// Recommend one complete shortlist. Deterministic; manual choices (locked, excluded, kept) are protected.
// Returns the shortlist, the reason each player is in, and any target that cannot be met.
export function recommendShortlist(players, scores, options) {
  const { battle, targetParticipants, targetLeaders, minNorah, capacityTotal, waitlistSize = 0,
    keep = [], exclude = [] } = options
  const excluded = new Set(exclude)
  const kept = new Set([...keep, ...players.filter(p => p.locked).map(p => p.id)])
  const reasons = new Map()
  const shortfalls = []
  const swaps = []
  const note = (id, text) => reasons.set(id, [...(reasons.get(id) ?? []), text])

  const pool = rankByScore(players.filter(p => !excluded.has(p.id) && (kept.has(p.id) || eligibility(p, battle).eligible)), scores)
  const rank = new Map(pool.map((p, i) => [p.id, i + 1]))
  const size = Math.min(targetParticipants, capacityTotal)
  if (targetParticipants > capacityTotal) shortfalls.push({ key: 'capacity', text: `The target of ${targetParticipants} is above the ${capacityTotal} places the alliances can hold. Aiming for ${capacityTotal}.` })
  if (pool.length < size) shortfalls.push({ key: 'applicants', text: `Only ${pool.length} eligible applicants for ${size} places.` })

  const chosen = new Map()
  const add = (player, reason) => { if (!chosen.has(player.id) && chosen.size < size) { chosen.set(player.id, player); note(player.id, reason) } }

  for (const player of pool) if (kept.has(player.id)) add(player, 'Kept: locked or chosen by you.')

  const leaderCount = () => [...chosen.values()].filter(p => p.potentialLeader).length
  for (const player of pool) {
    if (leaderCount() >= targetLeaders) break
    if (player.potentialLeader) add(player, `Potential rally leader needed (${leaderCount() + 1} of ${targetLeaders}).`)
  }
  if (leaderCount() < targetLeaders) shortfalls.push({ key: 'leaders', text: `Only ${leaderCount()} potential rally leaders are available for the ${targetLeaders} needed.` })

  for (const player of pool) add(player, `Ranked ${rank.get(player.id)} by suitability.`)

  // Norah requirement: swap in the best Norah L5 applicants for the lowest-scored players who are not protected.
  const norahCount = () => [...chosen.values()].filter(p => p.norahL5 === true).length
  const protectedIds = id => kept.has(id) || chosen.get(id)?.potentialLeader
  const outsideNorah = pool.filter(p => p.norahL5 === true && !chosen.has(p.id))
  for (const incoming of outsideNorah) {
    if (norahCount() >= minNorah) break
    const outgoing = [...chosen.values()].reverse().find(p => p.norahL5 !== true && !protectedIds(p.id))
    if (!outgoing) break
    chosen.delete(outgoing.id)
    reasons.delete(outgoing.id)
    chosen.set(incoming.id, incoming)
    const why = `Chosen over higher-ranked ${outgoing.username} (rank ${rank.get(outgoing.id)}) because ${minNorah} Norah L5 joiners are needed.`
    note(incoming.id, why)
    swaps.push({ in: incoming.id, out: outgoing.id, reason: why })
  }
  if (norahCount() < minNorah) {
    const unknown = pool.filter(p => p.norahL5 == null).length
    shortfalls.push({ key: 'norah', text: `Only ${norahCount()} confirmed Norah L5 players for the ${minNorah} needed.${unknown ? ` ${unknown} more have not said — ask them.` : ''}` })
  }

  const participants = rankByScore([...chosen.values()], scores)
  // Waitlist suggestions are optional, never allocated, and never an auto-reject of anyone else.
  const waitlist = pool.filter(p => !chosen.has(p.id)).slice(0, waitlistSize)
  for (const p of waitlist) note(p.id, `Waitlist suggestion: next best at rank ${rank.get(p.id)}.`)
  const lowerRanked = participants.filter(p => rank.get(p.id) > size).map(p => p.id)
  return {
    participants: participants.map(p => p.id), waitlist: waitlist.map(p => p.id),
    reasons: Object.fromEntries([...reasons]), shortfalls, swaps, lowerRanked, rank: Object.fromEntries(rank),
  }
}

export function selectionSummary(players, ids, battle) {
  const set = new Set(ids)
  const chosen = players.filter(p => set.has(p.id))
  const slots = battleSlots(battle)
  return {
    count: chosen.length,
    leaders: chosen.filter(p => p.potentialLeader).length,
    norah: chosen.filter(p => p.norahL5 === true).length,
    norahUnknown: chosen.filter(p => p.norahL5 == null).length,
    helios: { INF: chosen.filter(p => isHelios(p.troops?.infantry)).length, LAN: chosen.filter(p => isHelios(p.troops?.lancer)).length, MM: chosen.filter(p => isHelios(p.troops?.marksman)).length },
    unknownAvailability: chosen.filter(p => p.availability == null).length,
    fullBattle: chosen.filter(p => slots.every(s => availabilityAt(mergeWindows(p.availability, battle), s) === 'full')).length,
  }
}
