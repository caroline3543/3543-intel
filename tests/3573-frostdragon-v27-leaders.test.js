import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan, reduce, derive } from '../roster-site/src/frostdragon/guided/plan.js'
import { scoreAll } from '../roster-site/src/frostdragon/guided/scoring.js'
import { recommendShortlist } from '../roster-site/src/frostdragon/guided/shortlist.js'
import { suggestLeaders, substitutesFor, coverageGaps } from '../roster-site/src/frostdragon/guided/suggest.js'

const step = (plan, type, ...args) => reduce(plan, { type, args })
function approved(n = 180) {
  let plan = createPlan(parseApplicantFile(JSON.parse(readFileSync(new URL(`../roster-site/src/frostdragon/guided/fixtures/applicants-${n}.json`, import.meta.url)))), `applicants-${n}`)
  const scores = scoreAll(plan.players, plan.event.battle, plan.weights, plan.healingTargets)
  plan = step(plan, 'applyShortlist', recommendShortlist(plan.players, scores, { battle: plan.event.battle, targetParticipants: plan.event.targetParticipants,
    targetLeaders: plan.event.targetLeaders, minNorah: plan.event.minNorah, capacityTotal: plan.event.capacity * plan.event.alliances.length, reservesTarget: plan.event.reservesTarget }))
  return step(plan, 'approveSelection')
}
const apply = (plan, proposals) => proposals.reduce((p, x) => step(p, 'assignLeader', x), plan)

test('setSpires: Capital is always kept and the chosen spires follow in order', () => {
  const plan = approved()
  const a = step(plan, 'setSpires', [2, 5])
  assert.deepEqual(a.objectives.map(o => o.id), ['capital', 'spire-2', 'spire-5'])
  assert.deepEqual(step(plan, 'setSpires', []).objectives.map(o => o.id), ['capital'])
  assert.throws(() => step(plan, 'setSpires', [9]), /between 1 and 8/)
  assert.throws(() => step(plan, 'setSpires', [1, 1]), /once/)
})

test('removing a spire releases its leaders and keeps the others', () => {
  let plan = apply(approved(), suggestLeaders(approved()).proposals)
  const had = plan.leaders['spire-3'].primary
  assert.ok(had)
  plan = step(plan, 'setSpires', [1, 2])
  assert.equal(plan.leaders['spire-3'], undefined)
  assert.ok(derive(plan).unassignedLeaders.includes(had), 'the displaced leader is free again')
  assert.ok(plan.leaders['spire-1'].primary)
})

test('the Capital goes to the strongest available leader; spires follow by strength', () => {
  const plan = approved()
  const { proposals } = suggestLeaders(plan)
  const primaries = proposals.filter(p => p.role === 'primary')
  assert.equal(primaries[0].objectiveId, 'capital')
  const d = derive(plan)
  const power = id => d.byId.get(id).tierScore ?? -1
  assert.ok(primaries.length >= 2)
  const capital = power(primaries[0].leaderId)
  for (const p of primaries.slice(1)) assert.ok(capital >= power(p.leaderId), 'no spire leader outranks the Capital leader')
  // Every proposal explains itself in plain words.
  assert.ok(proposals.every(p => typeof p.reason === 'string' && p.reason.length > 10))
})

test('suggested leaders respect the number of spires the alliance leader chose', () => {
  const plan = step(approved(), 'setSpires', [1])
  const { proposals } = suggestLeaders(plan)
  assert.deepEqual([...new Set(proposals.filter(p => p.role === 'primary').map(p => p.objectiveId))].sort(), ['capital', 'spire-1'])
})

test('substitutes: each uncovered stretch lists leaders confirmed for all of it, and backups are ranked', () => {
  const base = approved()
  let plan = base
  // Primary only; any gap in their availability must be reported with candidates who truly cover it.
  const primary = suggestLeaders(plan).proposals.find(p => p.role === 'primary')
  plan = step(plan, 'assignLeader', primary)
  const subs = substitutesFor(plan, primary.objectiveId)
  const gaps = coverageGaps(plan, primary.objectiveId)
  assert.equal(subs.gaps.length, gaps.length)
  for (const g of subs.gaps) for (const id of g.candidates) assert.ok(!plan.leaders[primary.objectiveId].handovers.some(h => h.leaderId === id) && id !== primary.leaderId)
  for (let i = 1; i < subs.backups.length; i++) assert.ok(subs.backups[i - 1].covers >= subs.backups[i].covers)
})
