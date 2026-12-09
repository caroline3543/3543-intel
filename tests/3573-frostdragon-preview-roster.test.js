import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readPreviewRoster } from '../roster-site/src/frostdragon/previewRoster.js'

const player = { fid: '1234', username: 'Fixture Player', allianceTag: 'ARC', furnaceLevel: 'FC8',
  troops: { infantry: 'Helios FC8', lancer: '<invalid>' }, privateNotes: 'private',
  providerRankings: { labyrinth: { rank: 5, score: 12000, internal: 'private' } } }
const snapshot = { state: 3573, source: 'Fixture', retrievedAt: '2025-01-01T00:00:00Z', players: [player] }

test('preview snapshot retains only validated game statistics', () => {
  const { players: [clean] } = readPreviewRoster(snapshot)
  assert.equal(clean.username, player.username)
  assert.deepEqual(clean.troops, { infantry: 'Helios FC8' })
  assert.deepEqual(clean.providerRankings.labyrinth, { rank: 5, score: 12000 })
  assert.equal(Object.hasOwn(clean, 'privateNotes'), false)
})

test('preview snapshot rejects the wrong state, bad dates and duplicate IDs', () => {
  assert.throws(() => readPreviewRoster({ ...snapshot, state: 3739 }), /State 3573/)
  assert.throws(() => readPreviewRoster({ ...snapshot, retrievedAt: 'not-a-date' }), /timestamp/)
  assert.throws(() => readPreviewRoster({ ...snapshot, players: [player, player] }), /unique game ID/)
})
