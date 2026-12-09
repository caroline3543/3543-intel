import test from 'node:test'
import assert from 'node:assert/strict'
import { validateBattleDetails, normaliseClock, toFormValues } from '../roster-site/src/frostdragon/guided/battleDetails.js'
import { buildApplicantFile } from '../roster-site/src/frostdragon/liveApplicants.js'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan, actions } from '../roster-site/src/frostdragon/guided/plan.js'

const ok = (o = {}) => validateBattleDetails({ date: '2026-12-13', start: '12:00', end: '18:00', deadlineDate: '', deadlineTime: '', ...o })

test('clock times are accepted in common forms and stored as 24 hour HH:MM', () => {
  assert.equal(normaliseClock('9:00'), '09:00'); assert.equal(normaliseClock('0900'), '09:00'); assert.equal(normaliseClock(' 18:30 '), '18:30')
  for (const bad of ['', '24:00', '12:60', '6pm', '12', 'ab:cd']) assert.equal(normaliseClock(bad), null, bad)
})

test('invalid dates and times are rejected with a field message', () => {
  assert.equal(ok({ date: '2026-02-31' }).errors.date.length > 0, true)
  assert.equal(ok({ date: '' }).ok, false)
  assert.ok(ok({ start: '25:00' }).errors.start)
  assert.ok(ok({ end: '12:00' }).errors.end, 'equal start and end')
})

test('an end before the start is an overnight battle that ends the next day', () => {
  const r = ok({ start: '22:00', end: '02:00' })
  assert.equal(r.ok, true); assert.equal(r.value.overnight, true)
  assert.equal(r.value.battle.end - r.value.battle.start, 4 * 3600000)
  assert.equal(ok().value.overnight, false)
})

test('registration deadline: optional, needs both parts, must precede the battle', () => {
  assert.equal(ok().value.registrationDeadline, null)
  assert.equal(ok({ deadlineDate: '2026-12-12', deadlineTime: '20:00' }).value.registrationDeadline, Date.parse('2026-12-12T20:00:00Z'))
  assert.ok(ok({ deadlineDate: '2026-12-12' }).errors.deadlineTime)
  assert.ok(ok({ deadlineTime: '20:00' }).errors.deadlineDate)
  assert.ok(ok({ deadlineDate: '2026-12-13', deadlineTime: '12:00' }).errors.deadlineDate, 'not before the start')
})

const plan = () => {
  const file = buildApplicantFile({ battle: { date: '2026-12-13', start: '12:00', end: '18:00' }, alliances: ['ARC', 'HOT'], candidates: [{ id: '35730001', username: 'Alpha', availability: [{ start: Date.parse('2026-12-13T13:00:00Z'), end: Date.parse('2026-12-13T16:00:00Z') }], norahL5: true }], players: [] })
  return createPlan(parseApplicantFile(file), 'live')
}

test('setBattleDetails moves the date with availability, sets the deadline and clears "not confirmed"', () => {
  const p = { ...plan() }; p.event = { ...p.event, battleUnconfirmed: true }
  const next = actions.setBattleDetails(p, { date: '2026-12-20', start: '12:00', end: '18:00', deadlineDate: '2026-12-19', deadlineTime: '18:00' })
  assert.equal(next.event.date, '2026-12-20'); assert.equal(next.event.battleUnconfirmed, false)
  assert.equal(next.event.registrationDeadline, Date.parse('2026-12-19T18:00:00Z'))
  assert.equal(next.players[0].availability[0].start, Date.parse('2026-12-20T13:00:00Z'))
  assert.equal(next.players[0].availability[0].end, Date.parse('2026-12-20T16:00:00Z'))
})

test('setBattleDetails refuses bad input in plain words and changes nothing', () => {
  const p = plan()
  assert.throws(() => actions.setBattleDetails(p, { date: 'soon', start: '12:00', end: '18:00' }), /calendar date/)
  assert.equal(p.event.date, '2026-12-13')
})

test('an overnight applicant file keeps after-midnight availability on the next day', () => {
  const file = buildApplicantFile({ battle: { date: '2026-12-13', start: '22:00', end: '02:00' }, alliances: ['ARC'], candidates: [{ id: '35730001', username: 'Alpha', availability: [{ start: Date.parse('2026-12-13T23:00:00Z'), end: Date.parse('2026-12-14T01:00:00Z') }] }], players: [] })
  const parsed = parseApplicantFile(file)
  assert.equal(parsed.ok, true, parsed.errors?.join())
  assert.equal(parsed.event.battle.end - parsed.event.battle.start, 4 * 3600000)
  assert.deepEqual(parsed.players[0].availability, [{ start: Date.parse('2026-12-13T23:00:00Z'), end: Date.parse('2026-12-14T01:00:00Z') }])
  assert.equal(toFormValues({ date: '2026-12-13', battle: parsed.event.battle, registrationDeadline: null }).end, '02:00')
})

test('a placeholder date is flagged unconfirmed in the plan', () => {
  const file = buildApplicantFile({ battle: { date: '2026-12-13', start: '12:00', end: '18:00' }, unconfirmed: true, alliances: ['ARC'], candidates: [], players: [] })
  assert.equal(createPlan(parseApplicantFile(file), 'live').event.battleUnconfirmed, true)
})
