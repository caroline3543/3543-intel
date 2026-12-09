import test from 'node:test'
import assert from 'node:assert/strict'
import { buildApplicantFile, windowsWithin } from '../roster-site/src/frostdragon/liveApplicants.js'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan } from '../roster-site/src/frostdragon/guided/plan.js'

const battle = { date: '2026-12-13', start: '12:00', end: '18:00' }
const ms = t => Date.parse(`2026-12-13T${t}:00Z`)
const candidates = [
  { id: '35730001', username: 'Alpha', availability: [{ start: ms('10:00'), end: ms('15:30') }], norahL5: true, alliance: '' },
  { id: '35730002', username: 'Beta', availability: null, norahL5: false, alliance: '' },
]
const players = [{ fid: 35730001, username: 'Alpha', allianceTag: 'ARC', furnaceLevel: 'FC8', troops: { infantry: 'T10', lancer: 'T10', marksman: 'T9' }, providerRankings: { labyrinth: { rank: 4, score: 1200 } }, power: 99999999 }]

test('windows are clipped to the battle and unknown stays unknown', () => {
  assert.deepEqual(windowsWithin([{ start: ms('10:00'), end: ms('15:30') }], { start: ms('12:00'), end: ms('18:00') }), [['12:00', '15:30']])
  assert.equal(windowsWithin(null, { start: 0, end: 1 }), null)
})

test('registrations become a valid applicant file using only data that exists', () => {
  const file = buildApplicantFile({ battle, registrationDeadline: '2026-12-12T12:00', alliances: ['ARC', 'HOT'], candidates, players })
  const parsed = parseApplicantFile(file)
  assert.equal(parsed.ok, true, parsed.errors?.join())
  const [a, b] = parsed.players
  assert.equal(a.homeAlliance, 'ARC'); assert.equal(a.labRank, 4); assert.equal(a.norahL5, true)
  assert.equal(a.cityPower, null); assert.equal(a.meat, null); assert.equal(a.wood, null)
  assert.equal(a.availability.length, 1)
  assert.equal(b.availability, null); assert.equal(b.homeAlliance, ''); assert.equal(b.tierScore, null)
})

test('the registration deadline reaches the plan; without one the default stays', () => {
  const withDeadline = createPlan(parseApplicantFile(buildApplicantFile({ battle, registrationDeadline: '2026-12-12T12:00', alliances: ['ARC'], candidates, players })), 'live')
  assert.equal(withDeadline.event.deadlines.dispatch, Date.parse('2026-12-12T12:00:00Z'))
  const without = createPlan(parseApplicantFile(buildApplicantFile({ battle, alliances: ['ARC'], candidates, players })), 'live')
  assert.equal(without.event.deadlines.dispatch, without.event.battle.start - 86400000)
})

test('no registrations gives an empty but valid plan', () => {
  const parsed = parseApplicantFile(buildApplicantFile({ battle, alliances: ['ARC'], candidates: [], players }))
  assert.equal(parsed.ok, true); assert.equal(parsed.players.length, 0)
})
