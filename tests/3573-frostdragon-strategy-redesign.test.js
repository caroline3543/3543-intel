import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlan, reduce, hasScope, OBJECTIVE_CATALOG } from '../roster-site/src/frostdragon/guided/plan.js'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { computeStages } from '../roster-site/src/frostdragon/guided/stages.js'
import { BATTLEFIELD, applyStrategy, canConfirm, confirmImpact, sanitiseDraft, strategyFromPlan, toggleObjective } from '../roster-site/src/frostdragon/guided/strategyModel.js'
import fixture from '../roster-site/src/frostdragon/guided/fixtures/applicants-56.json' with { type: 'json' }

const livePlan = () => createPlan(parseApplicantFile(fixture), 'live') // live plans start with nothing chosen
const ids = plan => plan.objectives.map(o => o.id)
const ALL = OBJECTIVE_CATALOG.map(o => o.id)

test('battlefield keeps the approved cross arrangement, rewards and ids', () => {
  const at = Object.fromEntries(BATTLEFIELD.map(o => [o.pos, o]))
  assert.deepEqual(Object.keys(at).sort(), ['centre', 'east', 'north', 'south', 'west'])
  assert.equal(at.north.name, 'Shield Spire'); assert.equal(at.west.name, 'Blade Spire'); assert.equal(at.east.name, 'Dragonbane Spire'); assert.equal(at.south.name, 'Life Spire'); assert.equal(at.centre.name, 'Frostdragon Capital')
  assert.deepEqual([at.north.rewardText, at.west.rewardText, at.east.rewardText, at.south.rewardText], ['+20% troop defence', '+20% troop attack', '+20% troop lethality', '+20% troop health'])
  assert.deepEqual(BATTLEFIELD.map(o => o.id).sort(), [...ALL].sort())
  // plan ids are the existing catalogue ids, so saved plans stay compatible
  assert.equal(OBJECTIVE_CATALOG.find(o => o.id === at.north.id).stat, 'Defence')
  assert.equal(OBJECTIVE_CATALOG.find(o => o.id === at.west.id).stat, 'Attack')
})

test('every combination of the five objectives can be selected and applied', () => {
  for (let mask = 0; mask < 32; mask++) {
    const pick = ALL.filter((_, i) => mask & (1 << i))
    const next = applyStrategy(livePlan(), { mode: 'objectives', objectives: pick })
    assert.deepEqual(ids(next).sort(), [...pick].sort(), `mask ${mask}`)
    assert.equal(canConfirm({ mode: 'objectives', objectives: pick }), pick.length > 0)
    assert.equal(hasScope(next), pick.length > 0)
  }
})

test('there is no mandatory Capital and no cap of two Spires', () => {
  const spires = ALL.filter(id => id !== 'capital')
  assert.ok(canConfirm({ mode: 'objectives', objectives: spires }))
  assert.equal(applyStrategy(livePlan(), { mode: 'objectives', objectives: spires }).objectives.length, 4)
  assert.ok(canConfirm({ mode: 'objectives', objectives: ['capital'] }))
})

test('toggle is symmetric, ordered and ignores unknown ids', () => {
  let s = []
  s = toggleObjective(s, 'spire-3'); s = toggleObjective(s, 'capital')
  assert.deepEqual(s, ['capital', 'spire-3'])
  assert.deepEqual(toggleObjective(s, 'capital'), ['spire-3'])
  assert.deepEqual(toggleObjective(s, 'nonsense'), s)
})

test('personal points only confirms with no objective and is exclusive with objectives', () => {
  assert.equal(canConfirm({ mode: 'points', objectives: [] }), true)
  const points = applyStrategy(livePlan(), { mode: 'points', objectives: ['capital', 'spire-1'] }) // inactive draft is not persisted
  assert.deepEqual(ids(points), []); assert.equal(points.support.personalPoints, true)
  assert.equal(hasScope(points), true)
  assert.deepEqual(strategyFromPlan(points), { mode: 'points', objectives: [] })
  const back = applyStrategy(points, { mode: 'objectives', objectives: ['capital'] })
  assert.equal(back.support.personalPoints, false); assert.deepEqual(ids(back), ['capital'])
})

test('strategy completes the first stage only once confirmed', () => {
  const plan = livePlan()
  assert.equal(computeStages(plan).rows[0].status, 'todo')
  assert.equal(computeStages(applyStrategy(plan, { mode: 'objectives', objectives: ['spire-2'] })).rows[0].status, 'done')
  assert.equal(computeStages(applyStrategy(plan, { mode: 'points', objectives: [] })).rows[0].status, 'done')
})

test('applying a strategy preserves registrations and the shortlist', () => {
  const plan = livePlan()
  const next = applyStrategy(plan, { mode: 'objectives', objectives: ['capital', 'spire-4'] })
  assert.equal(next.players.length, plan.players.length)
  assert.deepEqual(next.selection, plan.selection)
})

test('removing an objective with assigned leaders reports the impact and archives (not deletes) the work', () => {
  let plan = applyStrategy(livePlan(), { mode: 'objectives', objectives: ['capital', 'spire-2'] })
  const leader = plan.players.find(p => p.potentialLeader)
  plan = reduce(plan, { type: 'setParticipantState', args: [leader.id, 'shortlisted'] })
  plan = reduce(plan, { type: 'assignLeader', args: [{ objectiveId: 'spire-2', leaderId: leader.id, role: 'primary' }] })
  const draft = { mode: 'objectives', objectives: ['capital'] }
  const impact = confirmImpact(plan, draft)
  assert.equal(impact.hasWork, true); assert.deepEqual(impact.off, ['spire-2']); assert.deepEqual(impact.leaders, [leader.id])
  const applied = applyStrategy(plan, draft)
  assert.ok(applied.inactive['spire-2'], 'assignment is archived so it can be restored')
  const restored = applyStrategy(applied, { mode: 'objectives', objectives: ['capital', 'spire-2'] })
  assert.equal(restored.leaders['spire-2'].primary, leader.id)
})

test('no change when the draft matches the plan, no impact when nothing is set aside', () => {
  const plan = applyStrategy(livePlan(), { mode: 'objectives', objectives: ['capital'] })
  assert.equal(confirmImpact(plan, { mode: 'objectives', objectives: ['capital', 'spire-1'] }).hasWork, false)
  assert.deepEqual(ids(applyStrategy(plan, { mode: 'objectives', objectives: ['capital'] })), ['capital'])
})

test('stored drafts are validated', () => {
  assert.equal(sanitiseDraft(null), null); assert.equal(sanitiseDraft({ mode: 'x' }), null)
  assert.deepEqual(sanitiseDraft({ mode: 'points', objectives: ['spire-9', 'spire-1', 'capital'] }), { mode: 'points', objectives: ['capital', 'spire-1'] })
  assert.deepEqual(sanitiseDraft({ mode: 'weird', objectives: [] }), { mode: 'objectives', objectives: [] })
})

test('legacy demo plans (four default objectives) still load as an objectives strategy', () => {
  const demo = createPlan(parseApplicantFile(fixture), 'applicants-56')
  assert.equal(strategyFromPlan(demo).mode, 'objectives'); assert.ok(strategyFromPlan(demo).objectives.length >= 1)
})
