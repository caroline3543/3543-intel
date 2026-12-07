import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseApplicantFile, previewImport } from '../roster-site/src/frostdragon/guided/fixture.js'
import { tierScore, tierValue, normaliseTierId, sumTierPower } from '../roster-site/src/frostdragon/guided/tiers.js'
import { mergeWindows, availabilityAt, utcMs } from '../roster-site/src/frostdragon/guided/time.js'

const load = n => JSON.parse(readFileSync(new URL(`../roster-site/src/frostdragon/guided/fixtures/applicants-${n}.json`, import.meta.url)))

test('both supplied fixtures import without duplicate IDs', () => {
  for (const [n, count] of [[56, 56], [180, 180]]) {
    const result = parseApplicantFile(load(n))
    assert.equal(result.ok, true, result.errors?.join('; '))
    assert.equal(result.players.length, count)
    assert.equal(new Set(result.players.map(p => p.id)).size, count)
  }
})

test('tier score reproduces the existing Foundry formula', () => {
  // T10 FC8 -> 110, Helios FC8 -> 135 (existing tables); average of three, one decimal.
  assert.equal(tierValue('T10 FC8'), 110)
  assert.equal(tierValue(normaliseTierId('H8')), 135)
  assert.equal(tierScore({ infantry: 'Helios FC8', lancer: 'T10 FC8', marksman: 'Helios FC8' }), 126.7)
  assert.equal(tierScore({ infantry: 'Helios FC8', lancer: '', marksman: 'Helios FC8' }), null)
  assert.deepEqual(sumTierPower([{ tierScore: 100 }, { tierScore: null }, { tierScore: 20.5 }]), { total: 120.5, known: 2, unknown: 1 })
})

test('duplicate IDs, bad windows and bad resources are rejected atomically', () => {
  const base = load(56)
  const dup = structuredClone(base); dup.players[1].id = dup.players[0].id
  assert.match(parseApplicantFile(dup).errors.join(), /more than once/)
  const bad = structuredClone(base); bad.players[0].availabilityUTC = [['18:00', '12:00']]
  assert.match(parseApplicantFile(bad).errors.join(), /not a valid UTC/)
  const res = structuredClone(base); res.players[0].meat = -4
  assert.match(parseApplicantFile(res).errors.join(), /whole numbers/)
  assert.equal(parseApplicantFile({ schemaVersion: 2 }).ok, false)
})

test('null availability is unknown, empty is confirmed absence, windows are unioned', () => {
  const battle = { start: utcMs('2026-12-13', '12:00'), end: utcMs('2026-12-13', '18:00') }
  const slot = { start: utcMs('2026-12-13', '14:00'), end: utcMs('2026-12-13', '14:30') }
  assert.equal(availabilityAt(mergeWindows(null, battle), slot), 'unknown')
  assert.equal(availabilityAt(mergeWindows([], battle), slot), 'none')
  const merged = mergeWindows([{ start: battle.start, end: slot.end }, { start: slot.start, end: battle.end }], battle)
  assert.equal(merged.length, 1)
  // 14:15–15:45 counts only the 14:30 and 15:00 slots as full.
  const w = mergeWindows([{ start: utcMs('2026-12-13', '14:15'), end: utcMs('2026-12-13', '15:45') }], battle)
  const full = [['14:00', '14:30'], ['14:30', '15:00'], ['15:00', '15:30'], ['15:30', '16:00']].filter(([a, b]) => availabilityAt(w, { start: utcMs('2026-12-13', a), end: utcMs('2026-12-13', b) }) === 'full')
  assert.deepEqual(full, [['14:30', '15:00'], ['15:00', '15:30']])
})

test('import preview separates added, changed and locked conflicts', () => {
  const existing = parseApplicantFile(load(56)).players
  const incoming = structuredClone(existing)
  incoming[1].labScore += 1
  incoming.push({ ...incoming[2], id: '35739999' })
  incoming[0].labScore += 1 // player 0 (humberfloob) is locked in the fixture
  const preview = previewImport(existing, incoming)
  assert.equal(preview.added.length, 1)
  assert.equal(preview.changed.length, 1)
  assert.equal(preview.conflicts.length, 1)
})
