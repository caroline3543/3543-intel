import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  availabilityAt, battleHandovers, battleSlots, normalizeAvailability,
} from '../roster-site/src/frostdragon/availability.js'

const time = (hours, minutes = 0) => Date.UTC(2026, 11, 20, hours, minutes)
const battle = { start: time(12), end: time(18) }
const window = (start, end) => ({ start, end })

test('only complete half-hour coverage is confirmed', () => {
  const windows = normalizeAvailability([window(time(14, 15), time(15, 45))], battle)
  const slots = battleSlots(battle)
  assert.deepEqual(
    slots.filter(slot => availabilityAt(windows, slot) === 'confirmed').map(slot => slot.start),
    [time(14, 30), time(15)],
  )
  assert.equal(availabilityAt(windows, slots[4]), 'partial')
  assert.equal(availabilityAt(null, slots[0]), 'unknown')
  assert.equal(availabilityAt([], slots[0]), 'unavailable')
})

test('merged windows produce exact handovers with no overlap or touching-window double count', () => {
  const players = [
    { id: '1', name: 'Atlas', rallyLeader: true, availability: [
      window(time(11), time(14)), window(time(13), time(14, 15)),
      window(time(14, 15), time(15, 45)),
    ] },
    { id: '2', name: 'Nova', availability: [window(time(15, 45), time(19))] },
    { id: '3', name: 'Mira', availability: null },
  ]
  assert.deepEqual(battleHandovers(players, battle), [{
    time: time(15, 45),
    arriving: [{ id: '2', name: 'Nova', rallyLeader: false }],
    leaving: [{ id: '1', name: 'Atlas', rallyLeader: true }],
  }])
})

test('invalid timestamps are rejected before clipping', () => {
  assert.throws(() => normalizeAvailability([window(time(21), time(20))], battle), RangeError)
  assert.throws(() => battleSlots(window(time(18), time(12))), RangeError)
})
