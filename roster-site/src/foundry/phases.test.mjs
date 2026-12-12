import test from 'node:test'
import assert from 'node:assert/strict'
import { owner, sites, points, assess, strategyCopy } from './phases.js'
test('opening windows, inheritance and explicit omissions', () => {
  const p = { orders: { '0-boiler': 'Blue', '15-boiler': 'leave', '30-boiler': 'defer' } }
  assert.deepEqual(
    [0, 15, 30].map((t) => sites.filter((s) => owner(p, s, t) !== 'closed').length),
    [8, 11, 11],
  )
  assert.equal(owner(p, sites[0], 0), 'Blue')
  assert.equal(owner(p, sites[0], 15), 'leave')
  assert.equal(owner(p, sites[0], 30), 'defer')
  assert.equal(points(sites[5], 90, true), 90000)
  assert.equal(points(sites[0], -5), 0)
})
test('reuse excludes player state, handover supersedes inheritance', () => {
  const p = {
    gather: true,
    handover: 'Yellow',
    orders: { '0-boiler': 'Blue', '0-iv': 'Blue' },
    teams: { private: 'Blue' },
    powerByPlayer: { private: 1 },
  }
  const copy = strategyCopy(p)
  p.orders['0-boiler'] = 'leave'
  assert.equal(owner(copy, sites[0], 15), 'Blue')
  assert.equal(owner(copy, sites[0], 30), 'Yellow')
  assert.deepEqual(assess(copy, ['Blue', 'Yellow']).spread, ['Blue'])
  assert.ok(!JSON.stringify(copy).includes('private'))
})
import { mergeWorkspace, sharedData } from '../../shared/workspace.js'
import { createPlannerUndo, undoPlannerChange } from '../planner/plannerUndo.js'
test('two organisers merge distinct sites, simultaneous Boiler edits require review', () => {
  const workspace = (orders) => sharedData({ foundry: { eventPlans: { slot: { strategy: { orders } } } } })
  const b = workspace({}),
    m = workspace({ '0-boiler': 'Blue' })
  const ok = mergeWorkspace(b, m, workspace({ '0-one': 'Yellow' }))
  assert.deepEqual(ok.conflicts, [])
  assert.deepEqual(ok.data.foundry.eventPlans.slot.strategy.orders, { '0-one': 'Yellow', '0-boiler': 'Blue' })
  assert.deepEqual(mergeWorkspace(b, m, workspace({ '0-boiler': 'leave' })).conflicts[0].path.slice(-2), [
    'orders',
    '0-boiler',
  ])
})
test('stale restore cannot overwrite another organiser', () => {
  const before = { occurrenceId: 'a' },
    after = { ...before, strategy: { mode: 'Simple' } }
  assert.equal(
    undoPlannerChange({ ...after, strategy: { mode: 'Advanced' } }, createPlannerUndo(before, after)),
    null,
  )
})
import { briefing, message } from './orders.js'
test('private data excluded, phases coalesced and change-only output preserves names', () => {
  const a = {
    strategy: { note: 'SECRET', orders: { '0-boiler': 'Blue' } },
    teams: { a: 'Blue' },
    teamLeaders: { Blue: 'a' },
    relationships: 'SECRET',
  }
  const rows = (name) => briefing(a, [{ id: 'Blue', name: 'Sea' }], [{ id: 'a', name }], 'ARC', 1)
  const out = message(rows('Říse'), rows('Frost'), 'Players', false, true)
  assert.match(out, /Říse/)
  assert.match(out, /Frost/)
  assert.match(out, /unchanged/)
  assert.match(rows('Frost').dutiesBlue, /0–60/)
  assert.ok(!JSON.stringify(rows('Frost')).includes('SECRET'))
})
import { suggest, gatheringNames } from './phases.js'
test('coverage suggestion preserves omissions, respects unlocks and reserves gatherers', () => {
  const plan = {
    gather: true,
    partial: true,
    gatherers: { a: true },
    orders: { '0-boiler': 'Blue', '0-iv': 'leave', '0-one': 'defer' },
  }
  const teams = [
    { id: 'Blue', power: 40 },
    { id: 'Yellow', power: 50 },
  ]
  const opening = suggest(plan, 0, teams)
  assert.equal(Object.keys(opening).length, 5)
  assert.equal(opening['0-iv'], undefined)
  assert.equal(opening['0-one'], undefined)
  assert.equal(opening['0-core'], undefined)
  assert.ok(Object.values(suggest(plan, 30, teams)).every((id) => id === 'Yellow'))
  assert.deepEqual(
    gatheringNames(
      plan,
      { teams: { a: 'Blue', b: 'Blue', c: 'Yellow' } },
      ['a', 'b', 'c'].map((id) => ({ name: id, id })),
    ),
    ['a'],
  )
})
import { outstanding, omissionKey } from './phases.js'
test('intentional omissions need one acknowledgement and only relevant changes invalidate it', () => {
  const strategy = { orders: Object.fromEntries(sites.map((s) => [s.opens + '-' + s.id, 'leave'])) }
  const plan = { strategy, teams: { a: 'Blue' }, registrations: { a: 'join' }, teamLeaders: { Blue: 'a' } }
  assert.ok(outstanding(plan).includes('Review coverage'))
  strategy.ack = omissionKey(strategy)
  strategy.note = 'handover'
  assert.deepEqual(outstanding(plan), ['Review the incomplete roster'])
  strategy.orders['30-one'] = 'defer'
  assert.ok(outstanding(plan).includes('Review coverage'))
})
