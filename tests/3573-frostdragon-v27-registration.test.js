import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseApplicantFile, exportApplicants, previewImport } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan, reduce } from '../roster-site/src/frostdragon/guided/plan.js'

const raw = JSON.parse(readFileSync(new URL('../roster-site/src/frostdragon/guided/fixtures/applicants-56.json', import.meta.url)))
const step = (plan, type, ...args) => reduce(plan, { type, args })
const fresh = () => createPlan(parseApplicantFile(raw), 'applicants-56')

test('export then re-import reproduces the same players (Helios ids round-trip)', () => {
  const plan = fresh()
  const again = parseApplicantFile(JSON.parse(JSON.stringify(exportApplicants(plan))))
  assert.equal(again.players.length, plan.players.length)
  const a = [...plan.players].sort((x, y) => x.id.localeCompare(y.id)), b = [...again.players].sort((x, y) => x.id.localeCompare(y.id))
  assert.deepEqual(b.map(p => [p.id, p.username, p.availability, p.cityPower, p.norahL5]), a.map(p => [p.id, p.username, p.availability, p.cityPower, p.norahL5]))
})

test('upsertPlayer adds a new registration but refuses a duplicate id', () => {
  const plan = fresh()
  const p = { ...plan.players[0], id: '99999999', username: 'Newcomer', locked: false }
  const next = step(plan, 'upsertPlayer', p)
  assert.equal(next.players.length, plan.players.length + 1)
  assert.equal(plan.players.length, 56, 'the old plan is untouched')
  assert.throws(() => step(next, 'upsertPlayer', p), /already registered/)
})

test('upsertPlayer in edit mode changes the response but keeps the lock', () => {
  const plan = fresh()
  const id = plan.players[3].id
  plan.players[3].locked = true // a registration locked by the leader
  const edited = step(plan, 'upsertPlayer', { ...plan.players[3], username: 'Renamed' }, { editing: true })
  const p = edited.players.find(x => x.id === id)
  assert.equal(p.username, 'Renamed'); assert.equal(p.locked, true)
  assert.throws(() => step(plan, 'upsertPlayer', { ...plan.players[0], id: 'nope' }, { editing: true }), /no longer exists/)
})

test('attendance only accepts the four defined states', () => {
  const plan = fresh(); const id = plan.players[0].id
  assert.equal(step(plan, 'setAttendance', id, 'no-show').attendance[id], 'no-show')
  assert.throws(() => step(plan, 'setAttendance', id, 'maybe'), /Choose participated/)
})

test('transfer status records membership and dispatch independently', () => {
  const plan = fresh(); const id = plan.players[0].id
  const a = step(plan, 'setTransferStatus', id, { dispatch: 'sent' })
  assert.equal(a.transfers[id].dispatch, 'sent'); assert.equal(a.transfers[id].membership, 'unknown')
  const b = step(a, 'setTransferStatus', id, { membership: 'confirmed', at: 123 })
  assert.equal(b.transfers[id].dispatch, 'sent'); assert.equal(b.transfers[id].membershipAt, 123)
})

test('intelligence snapshots can be added and removed without touching the plan teams', () => {
  const plan = fresh()
  const a = step(plan, 'addSnapshot', { id: 's1', label: 'Opponent A', source: 'manual' })
  assert.equal(a.intel.snapshots.length, 1)
  assert.deepEqual(a.teams, plan.teams)
  assert.equal(step(a, 'removeSnapshot', 's1').intel.snapshots.length, 0)
})

test('previewImport reports adds, changes and problems before anything is applied', () => {
  const plan = fresh()
  plan.players.forEach(p => { p.locked = false })
  const incoming = plan.players.map(p => ({ ...p }))
  incoming[0] = { ...incoming[0], cityPower: (incoming[0].cityPower ?? 0) + 1 }          // changed
  incoming[1] = { ...incoming[1], username: 'Locked change' }
  plan.players[1].locked = true                                                          // conflict
  incoming.push({ ...incoming[2], id: '88888888', username: 'Brand new' })              // added
  const pv = previewImport(plan.players, incoming)
  assert.deepEqual(pv.added.map(p => p.id), ['88888888'])
  assert.deepEqual(pv.changed.map(c => c.id), [plan.players[0].id])
  assert.deepEqual(pv.conflicts.map(c => c.id), [plan.players[1].id])
  assert.deepEqual(pv.changed[0].fields, ['cityPower'])
})
