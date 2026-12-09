// Intervals use UTC epoch milliseconds and are start-inclusive, end-exclusive.
// null denotes unknown availability. An empty array denotes confirmed absence.
const HALF_HOUR = 30 * 60 * 1000

function assertInterval({ start, end }) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) {
    throw new RangeError('Expected a positive interval with whole UTC timestamps')
  }
}

export function normalizeAvailability(windows, battle) {
  assertInterval(battle)
  if (windows === null) return null

  const sorted = windows.map(window => {
    assertInterval(window)
    return {
      start: Math.max(window.start, battle.start),
      end: Math.min(window.end, battle.end),
    }
  }).filter(window => window.start < window.end)
    .sort((first, second) => first.start - second.start)

  const merged = []
  for (const window of sorted) {
    const previous = merged.at(-1)
    if (previous && window.start <= previous.end) {
      previous.end = Math.max(previous.end, window.end)
    } else {
      merged.push(window)
    }
  }
  return merged
}

export function availabilityAt(windows, interval) {
  assertInterval(interval)
  if (windows === null) return 'unknown'
  if (windows.some(window => window.start <= interval.start && window.end >= interval.end)) {
    return 'confirmed'
  }
  if (windows.some(window => window.start < interval.end && window.end > interval.start)) {
    return 'partial'
  }
  return 'unavailable'
}

export function battleSlots(battle) {
  assertInterval(battle)
  const slots = []
  for (let start = battle.start; start < battle.end; start += HALF_HOUR) {
    slots.push({ start, end: Math.min(start + HALF_HOUR, battle.end) })
  }
  return slots
}

export function battleHandovers(players, battle) {
  assertInterval(battle)
  const handovers = new Map()
  function record(time, direction, player) {
    if (time <= battle.start || time >= battle.end) return
    if (!handovers.has(time)) handovers.set(time, { time, arriving: [], leaving: [] })
    handovers.get(time)[direction].push({
      id: player.id,
      name: player.name,
      rallyLeader: player.rallyLeader === true,
    })
  }

  for (const player of players) {
    const windows = normalizeAvailability(player.availability, battle)
    for (const { start, end } of windows ?? []) {
      record(start, 'arriving', player)
      record(end, 'leaving', player)
    }
  }
  return [...handovers.values()].sort((first, second) => first.time - second.time)
}
