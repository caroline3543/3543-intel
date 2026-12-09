import { availabilityAt } from './availability.js'

const JOINERS_PER_RALLY = 3

// Each supplied rally must be active during this same interval. Pool entries
// represent explicit proximity and timing evidence for a player/rally pair.
export function matchConcurrentNorahRallies(rallies, players, interval) {
  const sortedRallies = [...rallies].sort((a, b) => a.id.localeCompare(b.id))
  const activeLeaderIds = new Set(sortedRallies.map(rally => rally.leaderId))
  const playersById = new Map(players.map(player => [player.id, player]))
  const uncertainties = []
  const slots = sortedRallies.flatMap(rally => {
    const confirmed = new Set()
    for (const entry of rally.pool) {
      const player = playersById.get(entry.playerId)
      if (!player || player.battleAlliance !== rally.battleAlliance ||
          player.norahL5 !== true || activeLeaderIds.has(player.id) ||
          availabilityAt(player.availability, interval) !== 'confirmed') continue
      if (entry.compatibility === 'confirmed') {
        confirmed.add(player.id)
      } else if (entry.compatibility === 'unknown') {
        uncertainties.push({ rallyId: rally.id, playerId: player.id })
      }
    }
    const candidates = [...confirmed].sort()
    return Array.from({ length: JOINERS_PER_RALLY }, () => ({ rallyId: rally.id, candidates }))
  })

  const slotByPlayer = new Map()
  function assign(slot, visited) {
    for (const playerId of slot.candidates) {
      if (visited.has(playerId)) continue
      visited.add(playerId)
      const previousSlot = slotByPlayer.get(playerId)
      if (!previousSlot || assign(previousSlot, visited)) {
        slotByPlayer.set(playerId, slot)
        return true
      }
    }
    return false
  }
  for (const slot of slots) assign(slot, new Set())

  const allocations = new Map(sortedRallies.map(rally => [rally.id, []]))
  for (const [playerId, slot] of slotByPlayer) allocations.get(slot.rallyId).push(playerId)
  return {
    rallies: [...allocations].map(([rallyId, joinerIds]) => ({
      rallyId,
      joinerIds: joinerIds.sort(),
      shortage: JOINERS_PER_RALLY - joinerIds.length,
    })),
    shortage: slots.length - slotByPlayer.size,
    uncertainties,
  }
}
