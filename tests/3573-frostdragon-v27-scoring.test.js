import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { DEFAULT_WEIGHTS, DEFAULT_HEALING_TARGETS, METRICS, healingScore, healingDetail, validateHealingTargets, parseAmount, formatAmount, normaliseWeights, scoreAll, scorePlayer, poolContext, rankByScore } from '../roster-site/src/frostdragon/guided/scoring.js'
import { recommendShortlist } from '../roster-site/src/frostdragon/guided/shortlist.js'

const load = n => parseApplicantFile(JSON.parse(readFileSync(new URL(`../roster-site/src/frostdragon/guided/fixtures/applicants-${n}.json`, import.meta.url))))
const f180 = load(180)

test('weights normalise, reject negatives and all-zero', () => {
  const w = normaliseWeights(DEFAULT_WEIGHTS)
  assert.ok(Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1) < 1e-9)
  assert.ok(Math.abs(w.lab - 30 / 95) < 1e-12, 'ratios are kept: 30:25:20:10:10')
  assert.equal(METRICS.length, 5, 'five weighted metrics only')
  assert.deepEqual(Object.keys(DEFAULT_WEIGHTS).sort(), ['availability', 'city', 'healing', 'lab', 'tier'])
  assert.throws(() => normaliseWeights({ ...DEFAULT_WEIGHTS, lab: -1 }))
  assert.throws(() => normaliseWeights(Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map(k => [k, 0]))))
  assert.deepEqual(normaliseWeights({ lab: 3, tier: 1 }).lab, 0.75)
})

test('healing: average of meat and wood attainment, each capped at 100%', () => {
  const t = { meat: 100, wood: 200 }
  assert.equal(healingScore({ meat: 50, wood: 400 }, t), 75, '50% and capped 100% average to 75%')
  assert.equal(healingScore({ meat: 900, wood: 900 }, t), 100, 'above target gives no bonus')
  assert.equal(healingScore({ meat: 100, wood: 200 }, t), 100, 'exactly at target')
  assert.equal(healingScore({ meat: 0, wood: 0 }, t), 0, 'confirmed zero is a real zero')
  assert.equal(healingScore({ meat: 0, wood: 400 }, t), 50)
  assert.equal(healingScore({ meat: null, wood: 400 }, t), null, 'missing is never zero')
})

test('healing worked example: 500M/500M targets, 15% weight, 400M meat and 300M wood gives 10.5 of 15', () => {
  const t = { meat: 500e6, wood: 500e6 }
  const d = healingDetail({ meat: 400e6, wood: 300e6 }, t)
  assert.ok(Math.abs(d.meat.attainment - 0.8) < 1e-12)
  assert.ok(Math.abs(d.wood.attainment - 0.6) < 1e-12)
  assert.ok(Math.abs(d.suitability - 0.7) < 1e-12)
  assert.ok(Math.abs(d.suitability * 15 - 10.5) < 1e-9)
  assert.equal(d.meat.shortfall, 100e6)
  assert.equal(d.wood.shortfall, 200e6)
  assert.equal(d.status, 'below-both')
})

test('healing: missing resources are named, the assessment is incomplete, and targets are only thresholds', () => {
  const t = { meat: 100, wood: 100 }
  const d = healingDetail({ meat: 50, wood: null }, t)
  assert.deepEqual(d.missing, ['wood'])
  assert.equal(d.complete, false)
  assert.equal(d.suitability, null)
  assert.deepEqual(healingDetail({ meat: undefined, wood: undefined }, t).missing, ['meat', 'wood'])
  assert.equal(healingDetail({ meat: -5, wood: 10 }, t).complete, false, 'negative amounts are invalid, not zero')
  assert.equal(healingDetail({ meat: 0, wood: 0 }, t).complete, true)
})

test('healing targets are validated and parse M/B units into plain units', () => {
  assert.throws(() => validateHealingTargets({ meat: 0, wood: 5 }))
  assert.throws(() => validateHealingTargets({ meat: -1, wood: 5 }))
  assert.throws(() => validateHealingTargets({ meat: NaN, wood: 5 }))
  assert.doesNotThrow(() => validateHealingTargets({ meat: 500e6, wood: 1.5e9 }))
  assert.equal(parseAmount('500M'), 500e6)
  assert.equal(parseAmount('1.5B'), 1.5e9)
  assert.equal(parseAmount('750000000'), 750e6)
  assert.equal(parseAmount('abc'), null)
  assert.equal(parseAmount('-4M'), null)
  assert.equal(formatAmount(500e6), '500M')
  assert.equal(formatAmount(1.5e9), '1.5B')
})

test('changing a target recalculates every score without touching stored player data', () => {
  const { battle } = f180.event
  const ctx = poolContext(f180.players)
  const p = f180.players.find(x => x.meat != null && x.wood != null && x.meat > 0)
  const before = scorePlayer(p, ctx, battle, DEFAULT_WEIGHTS, { meat: p.meat * 10, wood: p.wood * 10 })
  const after = scorePlayer(p, ctx, battle, DEFAULT_WEIGHTS, { meat: p.meat, wood: p.wood })
  assert.ok(after.score > before.score)
  assert.equal(after.contributions.find(c => c.key === 'healing').value, 100)
})

test('missing evidence lowers coverage and is not treated as zero data', () => {
  const { battle } = f180.event
  const ctx = poolContext(f180.players)
  const p = f180.players.find(x => x.meat == null)
  const s = scorePlayer(p, ctx, battle, DEFAULT_WEIGHTS)
  assert.ok(s.coverage < 1 && s.ceiling > s.score)
  assert.equal(s.contributions.find(c => c.key === 'healing').missing, true)
  // Lab rank is never added alongside score (no double weighting): only one lab contribution exists.
  assert.equal(s.contributions.filter(c => c.key === 'lab').length, 1)
})

test('shortlist: 180 applicants, 120 places, 9 leaders, no duplicates, explained', () => {
  const { battle, targetLeaders, capacityPerAlliance } = f180.event
  const scores = scoreAll(f180.players, battle, DEFAULT_WEIGHTS)
  const r = recommendShortlist(f180.players, scores, { battle, targetParticipants: 120, targetLeaders: 9, minNorah: 9, capacityTotal: 180, waitlistSize: 12 })
  assert.equal(r.participants.length, 120)
  assert.equal(new Set([...r.participants, ...r.waitlist]).size, 132)
  assert.ok(r.participants.filter(id => f180.players.find(p => p.id === id).potentialLeader).length >= 9)
  assert.ok(r.participants.every(id => r.reasons[id]?.length))
  assert.ok(r.participants.includes('35730000'), 'locked applicant is always kept')
  // Deterministic.
  const again = recommendShortlist(f180.players, scores, { battle, targetParticipants: 120, targetLeaders: 9, minNorah: 9, capacityTotal: 180, waitlistSize: 12 })
  assert.deepEqual(again.participants, r.participants)
})

test('a lower-ranked candidate is selected for the Norah target and the reason names who they displaced', () => {
  const { battle } = f180.event
  const players = f180.players.map(p => ({ ...p, norahL5: p.id === '35730150' || p.id === '35730151' ? true : false }))
  const scores = scoreAll(players, battle, DEFAULT_WEIGHTS)
  const r = recommendShortlist(players, scores, { battle, targetParticipants: 30, targetLeaders: 3, minNorah: 2, capacityTotal: 180 })
  const norah = r.participants.filter(id => players.find(p => p.id === id).norahL5)
  assert.equal(norah.length, 2)
  assert.ok(r.swaps.length >= 1 && r.swaps[0].reason.includes('Norah'))
})

test('infeasible targets are reported instead of hidden', () => {
  const { battle } = f180.event
  const players = f180.players.map(p => ({ ...p, norahL5: false, potentialLeader: false }))
  const scores = scoreAll(players, battle, DEFAULT_WEIGHTS)
  const r = recommendShortlist(players, scores, { battle, targetParticipants: 500, targetLeaders: 5, minNorah: 3, capacityTotal: 180 })
  const keys = r.shortfalls.map(s => s.key)
  assert.deepEqual(keys.sort(), ['capacity', 'leaders', 'norah'].sort())
})

test('confirmed absence is excluded; unknown availability is kept and flagged', () => {
  const { battle } = f180.event
  const players = f180.players.map((p, i) => i === 3 ? { ...p, availability: [] } : i === 4 ? { ...p, availability: null } : p)
  const scores = scoreAll(players, battle, DEFAULT_WEIGHTS)
  const r = recommendShortlist(players, scores, { battle, targetParticipants: 180, targetLeaders: 0, minNorah: 0, capacityTotal: 180 })
  assert.ok(!r.participants.includes(players[3].id))
  assert.ok(r.participants.includes(players[4].id))
})

test('ties break by game ID so ranking never reorders', () => {
  const { battle } = f180.event
  const twins = [{ ...f180.players[7], id: '90000002' }, { ...f180.players[7], id: '90000001' }]
  const ranked = rankByScore(twins, scoreAll(twins, battle, DEFAULT_WEIGHTS))
  assert.deepEqual(ranked.map(p => p.id), ['90000001', '90000002'])
})
