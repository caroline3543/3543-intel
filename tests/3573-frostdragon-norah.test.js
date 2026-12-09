import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchConcurrentNorahRallies } from '../roster-site/src/frostdragon/norahCoverage.js'

const interval = { start: 0, end: 100 }
const players = Array.from({ length: 6 }, (_, index) => ({
  id: String(index + 1), battleAlliance: 'ARC', availability: [interval], norahL5: true,
}))
const rally = (id, candidates, compatibility = 'confirmed') => ({
  id, battleAlliance: 'ARC', leaderId: 'captain',
  pool: candidates.map(playerId => ({ playerId, compatibility })),
})

test('concurrent shared pools cannot use any joiner twice', () => {
  const pool = ['1', '2', '3', '4', '5']
  const result = matchConcurrentNorahRallies([rally('a', pool), rally('b', pool)], players, interval)
  assert.equal(result.shortage, 1)
  assert.equal(new Set(result.rallies.flatMap(item => item.joinerIds)).size, 5)
})

test('matching reallocates shared joiners to cover the more constrained rally', () => {
  const result = matchConcurrentNorahRallies([
    rally('a', ['1', '2', '3', '4', '5', '6']), rally('b', ['1', '2', '3']),
  ], players, interval)
  assert.deepEqual(result.rallies.map(item => item.joinerIds), [['4', '5', '6'], ['1', '2', '3']])
})

test('unknown compatibility stays provisional and cross-alliance players are excluded', () => {
  const result = matchConcurrentNorahRallies([
    rally('a', ['1', '2', '3']),
    rally('b', ['4', '5', '6'], 'unknown'),
  ], players.map(player => player.id === '6' ? { ...player, battleAlliance: 'HOT' } : player), interval)
  assert.equal(result.shortage, 3)
  assert.deepEqual(result.uncertainties.map(item => item.playerId), ['4', '5'])
})

test('a concurrent rally leader cannot fill another rally’s joiner slot', () => {
  const result = matchConcurrentNorahRallies([
    { ...rally('a', ['1', '2', '3']), leaderId: '4' },
    rally('b', ['4', '5', '6']),
  ], players, interval)
  assert.equal(result.shortage, 1)
  assert.deepEqual(result.rallies[1].joinerIds, ['5', '6'])
})
