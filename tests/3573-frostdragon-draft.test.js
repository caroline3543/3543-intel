import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coverageRecommendations, deriveCoverage, emptyDraft, moveCandidate } from '../roster-site/src/frostdragon/draft.js'

function fixture() {
  const draft = emptyDraft()
  Object.assign(draft.settings, { support: ['HOT'], capacity: '1', minimum: '1',
    start: '2026-12-20T12:00', end: '2026-12-20T18:00' })
  draft.candidates = [
    { id: '1', alliance: 'ARC', availability: null },
    { id: '2', alliance: 'HOT', locked: true, availability: null },
    { id: '3', alliance: '', availability: [{ start: Date.UTC(2026, 11, 20, 12), end: Date.UTC(2026, 11, 20, 18) }] },
  ]
  return draft
}

test('capacity and locks apply to moves and atomic swaps', () => {
  const draft = fixture()
  assert.throws(() => moveCandidate(draft, '3', 'ARC'), /full/)
  assert.throws(() => moveCandidate(draft, '3', undefined, '2'), /unlocked/)
  const updated = moveCandidate(draft, '3', undefined, '1')
  assert.deepEqual(updated.candidates.map(player => player.alliance), ['', 'HOT', 'ARC'])
  assert.equal(draft.candidates[0].alliance, 'ARC')
})

test('recommendations cover the actual interval and show all alliance impacts', () => {
  const draft = fixture()
  const interval = deriveCoverage(draft)[0].intervals.at(-1)
  const [option] = coverageRecommendations(draft, interval, 'ARC')
  assert.equal(option.candidate.id, '3')
  assert.equal(option.exchange.id, '1')
  assert.deepEqual(option.impacts, [
    { alliance: 'ARC', before: 0, after: 1 }, { alliance: 'HOT', before: 0, after: 0 },
  ])
})
