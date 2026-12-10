import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlan, reduce } from '../roster-site/src/frostdragon/guided/plan.js'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { scoreAll } from '../roster-site/src/frostdragon/guided/scoring.js'
import { screenResources, otherScore } from '../roster-site/src/frostdragon/guided/screening.js'
import file from '../roster-site/src/frostdragon/guided/fixtures/applicants-180.json' with { type: 'json' }

const plan0 = () => createPlan(parseApplicantFile(file), 'applicants-180')
const scoresOf = p => scoreAll(p.players, p.event.battle, p.weights, p.healingTargets)

test('screening separates reject, rescue and unknown, and never rejects missing data', () => {
  const plan = plan0(); const s = screenResources(plan, scoresOf(plan))
  const all = new Set([...s.reject, ...s.rescue, ...s.unknown])
  assert.equal(all.size, s.reject.length + s.rescue.length + s.unknown.length)
  for (const id of s.unknown) { const p = plan.players.find(x => x.id === id); assert.ok(p.meat == null || p.wood == null) }
  for (const id of s.reject) { const p = plan.players.find(x => x.id === id); assert.ok(p.meat < plan.healingTargets.meat || p.wood < plan.healingTargets.wood) }
  assert.equal(s.reject.length + s.rescue.length + s.unknown.length + s.ok, plan.players.length)
})

test('rescue players are strong on the non-healing metrics; rejects are not', () => {
  const plan = plan0(); plan.healingTargets = { meat: 1_500_000_000, wood: 1_500_000_000 }
  const sc = scoresOf(plan); const s = screenResources(plan, sc)
  assert.ok(s.rescue.length > 0 && s.reject.length > 0)
  for (const id of s.rescue) assert.ok(otherScore(sc.get(id)) >= s.valuableCut)
  for (const id of s.reject) assert.ok(otherScore(sc.get(id)) < s.valuableCut)
})

test('players you chose or locked are never auto-rejected', () => {
  let plan = plan0(); plan.healingTargets = { meat: 1_500_000_000, wood: 1_500_000_000 }
  const first = screenResources(plan, scoresOf(plan)).reject[0]
  plan = reduce(plan, { type: 'setParticipantState', args: [first, 'shortlisted'] })
  assert.equal(screenResources(plan, scoresOf(plan)).reject.includes(first), false)
})
