import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan, reduce, derive, migratePlan, CAPACITY_PER_ALLIANCE, createHistory, applyToHistory, undo, redo } from '../roster-site/src/frostdragon/guided/plan.js'
import { scoreAll, displayPercents, DEFAULT_WEIGHTS } from '../roster-site/src/frostdragon/guided/scoring.js'
import { recommendShortlist } from '../roster-site/src/frostdragon/guided/shortlist.js'
import { suggestLeaders, suggestTeams, applyTeamSuggestion } from '../roster-site/src/frostdragon/guided/suggest.js'
import { suggestAlliances, applyAllianceSuggestion } from '../roster-site/src/frostdragon/guided/alliances.js'
import { computeStages } from '../roster-site/src/frostdragon/guided/stages.js'

const load = n => parseApplicantFile(JSON.parse(readFileSync(new URL(`../roster-site/src/frostdragon/guided/fixtures/applicants-${n}.json`, import.meta.url))))
const step = (plan, type, ...args) => reduce(plan, { type, args })
function shortlisted(n = 180) {
  let plan = createPlan(load(n), `applicants-${n}`)
  const scores = scoreAll(plan.players, plan.event.battle, plan.weights, plan.healingTargets)
  const short = recommendShortlist(plan.players, scores, { battle: plan.event.battle, targetParticipants: plan.event.targetParticipants, targetLeaders: plan.event.targetLeaders,
    minNorah: plan.event.minNorah, capacityTotal: plan.event.capacity * plan.event.alliances.length, waitlistSize: 6 })
  return step(plan, 'applyShortlist', short)
}

test('capacity is fixed at 60 per alliance and the roster cap is alliances × 60', () => {
  const plan = createPlan(load(180), 'applicants-180')
  assert.equal(plan.event.capacity, CAPACITY_PER_ALLIANCE)
  assert.throws(() => step(plan, 'setEvent', { capacity: 50 }))
  const two = step(plan, 'setAllianceCount', 2)
  assert.equal(two.event.alliances.length, 2)
  let full = step(two, 'setParticipantState', two.players[0].id, 'shortlisted')
  for (const p of two.players.slice(1, 120)) full = step(full, 'setParticipantState', p.id, 'shortlisted')
  assert.equal(full.selection.participants.length, 120)
  assert.throws(() => step(full, 'setParticipantState', two.players[120].id, 'shortlisted'), /full/)
})

test('alliance count: bounded by configured alliances, integers only, confirmation when it displaces teams or roster', () => {
  const plan = shortlisted()
  assert.throws(() => step(plan, 'setAllianceCount', 0))
  assert.throws(() => step(plan, 'setAllianceCount', 1.5))
  assert.throws(() => step(plan, 'setAllianceCount', plan.event.allianceOptions.length + 1))
  assert.throws(() => step(plan, 'setAllianceCount', 1), /Confirm/, 'roster of 120 does not fit one alliance without confirmation')
  const kept = step(plan, 'setAllianceCount', 1, true)
  assert.equal(kept.event.alliances.length, 1)
  assert.equal(kept.selection.participants.length, 120, 'roster is never silently trimmed')
  const back = step(kept, 'setAllianceCount', 3)
  assert.equal(back.event.alliances.length, 3)
  assert.equal(back.event.targetParticipants, plan.event.targetParticipants, 'targets are never auto-overwritten')
})

test('statuses are independent of qualifications; transitions clear leader and team placement; undo and redo', () => {
  let plan = shortlisted()
  plan = step(plan, 'approveSelection')
  for (const p of suggestLeaders(plan).proposals) plan = step(plan, 'assignLeader', p)
  plan = applyTeamSuggestion(plan, suggestTeams(plan))
  const onTeam = Object.values(plan.teams).flatMap(t => t.joiners)[0]
  const out = step(plan, 'setParticipantState', onTeam, 'waitlisted')
  assert.ok(out.selection.waitlist.includes(onTeam))
  assert.ok(!Object.values(out.teams).some(t => t.joiners.includes(onTeam)), 'a waitlisted player is not allocated')
  assert.equal(out.selection.approved, false, 'changing the roster needs approval again')
  assert.equal(Object.keys(out.teams).length, Object.keys(plan.teams).length, 'teams are kept')
  const rej = step(out, 'setParticipantState', onTeam, 'rejected')
  assert.ok(rej.selection.excluded.includes(onTeam) && !rej.selection.waitlist.includes(onTeam))
  const back = step(rej, 'setParticipantState', onTeam, 'unreviewed')
  assert.ok(![...back.selection.participants, ...back.selection.waitlist, ...back.selection.excluded].includes(onTeam))
  let h = createHistory(plan)
  h = applyToHistory(h, { type: 'setParticipantState', args: [onTeam, 'rejected'] })
  assert.ok(undo(h).present.selection.participants.includes(onTeam))
  assert.ok(redo(undo(h)).present.selection.excluded.includes(onTeam))
})

test('waitlist swap is capacity-safe and keeps the team slot; waitlisted players are never allocated', () => {
  let plan = shortlisted()
  plan = step(plan, 'approveSelection')
  for (const p of suggestLeaders(plan).proposals) plan = step(plan, 'assignLeader', p)
  plan = applyTeamSuggestion(plan, suggestTeams(plan))
  assert.ok(plan.selection.waitlist.length > 0)
  const d = derive(plan)
  for (const id of plan.selection.waitlist) assert.ok(!d.placement.has(id))
  const leaderId = Object.keys(plan.teams).find(id => plan.teams[id].joiners.length)
  const outId = plan.teams[leaderId].joiners[0]
  const inId = plan.selection.waitlist[0]
  const swapped = step(plan, 'replacePlayer', { outId, inId })
  assert.equal(swapped.selection.participants.length, plan.selection.participants.length, 'roster size unchanged')
  assert.ok(swapped.teams[leaderId].joiners.includes(inId) && !swapped.teams[leaderId].joiners.includes(outId))
  assert.ok(swapped.selection.waitlist.includes(outId))
  assert.throws(() => step(plan, 'replacePlayer', { outId: leaderId, inId }), /leader/i)
  assert.throws(() => step(plan, 'replacePlayer', { outId, inId: outId }))
})

test('an empty waitlist never blocks stages; reserves no longer exist in any derived view', () => {
  let plan = shortlisted()
  plan = { ...plan, selection: { ...plan.selection, waitlist: [] } }
  const stages = computeStages(plan).rows
  assert.ok(stages.every(r => r.criteria.every(c => !/reserve/i.test(c.text))))
  assert.equal('reserves' in plan.selection, false)
  assert.equal('shared' in plan, false)
  assert.equal('reservesTarget' in plan.event, false)
})

test('allocation never exceeds 60 per alliance, including after alliance suggestions', () => {
  let plan = shortlisted()
  plan = step(plan, 'approveSelection')
  for (const p of suggestLeaders(plan).proposals) plan = step(plan, 'assignLeader', p)
  plan = applyTeamSuggestion(plan, suggestTeams(plan))
  plan = applyAllianceSuggestion(plan, suggestAlliances(plan, 'balanced'))
  for (const s of Object.values(derive(plan).allianceStats)) assert.ok(s.count <= CAPACITY_PER_ALLIANCE)
})

test('shortlist recommendation: waitlist is optional, never allocated, and rejected players are never recommended', () => {
  const plan = createPlan(load(180), 'applicants-180')
  const scores = scoreAll(plan.players, plan.event.battle, plan.weights, plan.healingTargets)
  const rejected = plan.players[3].id
  const r = recommendShortlist(plan.players, scores, { battle: plan.event.battle, targetParticipants: 60, targetLeaders: 4, minNorah: 4, capacityTotal: 180, waitlistSize: 0, exclude: [rejected] })
  assert.deepEqual(r.waitlist, [])
  assert.ok(!r.participants.includes(rejected))
  const r2 = recommendShortlist(plan.players, scores, { battle: plan.event.battle, targetParticipants: 60, targetLeaders: 4, minNorah: 4, capacityTotal: 180, waitlistSize: 5 })
  assert.equal(r2.waitlist.length, 5)
  assert.ok(r2.waitlist.every(id => !r2.participants.includes(id)))
  const impossible = recommendShortlist(plan.players, scores, { battle: plan.event.battle, targetParticipants: 500, targetLeaders: 400, minNorah: 400, capacityTotal: 120 })
  assert.ok(impossible.shortfalls.some(s => s.key === 'capacity') && impossible.participants.length <= 120, 'shortages explained, never inflated')
})

test('weights display as five whole percentages that add to 100; healing targets persist through setWeights', () => {
  const pct = displayPercents(DEFAULT_WEIGHTS)
  assert.equal(Object.keys(pct).length, 5)
  assert.equal(Object.values(pct).reduce((a, b) => a + b, 0), 100)
  const plan = createPlan(load(56), 'applicants-56')
  const next = step(plan, 'setWeights', { ...DEFAULT_WEIGHTS, lab: 50 }, { meat: 700e6, wood: 1.2e9 })
  assert.deepEqual(next.healingTargets, { meat: 700e6, wood: 1.2e9 })
  assert.throws(() => step(plan, 'setWeights', { lab: 0, tier: 0, availability: 0, healing: 0, city: 0 }, plan.healingTargets))
  assert.throws(() => step(plan, 'setWeights', DEFAULT_WEIGHTS, { meat: -1, wood: 5 }))
  const restored = JSON.parse(JSON.stringify(next))
  assert.deepEqual(restored.healingTargets, next.healingTargets, 'survives export and import')
})

test('changing weights or targets never changes manual or approved selections', () => {
  let plan = shortlisted(56)
  plan = step(plan, 'approveSelection')
  const before = JSON.stringify(plan.selection)
  const next = step(plan, 'setWeights', { ...DEFAULT_WEIGHTS, lab: 90 }, { meat: 1e9, wood: 1e9 })
  assert.equal(JSON.stringify(next.selection), before)
  assert.equal(next.selection.approved, true)
})

test('migration: reserves become the waitlist, dedicated replacements stay on teams, shared players become unallocated; nothing lost', () => {
  const plan = shortlisted()
  const legacy = JSON.parse(JSON.stringify(plan))
  const [a, b, c] = legacy.selection.participants.slice(-3)
  legacy.selection.participants = legacy.selection.participants.filter(x => ![a, b, c].includes(x))
  legacy.selection.reserves = [...legacy.selection.waitlist]; delete legacy.selection.waitlist
  const leader = Object.keys(legacy.teams)[0] ?? 'x'
  legacy.teams = { [leader]: { joiners: [], dedicated: [], alliance: 'ARC' } }
  legacy.selection.participants.push(a, b)
  legacy.teams[leader].dedicated = [a]
  legacy.shared = { [b]: 'ARC' }
  legacy.event.reservesTarget = 5; legacy.weights.attendance = 5
  const { plan: m, notes } = migratePlan(legacy)
  assert.equal(m.selection.waitlist.length, plan.selection.waitlist.length)
  assert.ok(m.teams[leader].joiners.includes(a))
  assert.equal('shared' in m, false)
  assert.ok(m.selection.participants.includes(b), 'shared-pool player stays shortlisted')
  assert.ok(derive(m).unallocated.includes(b))
  assert.equal('reservesTarget' in m.event, false)
  assert.equal('attendance' in m.weights, false)
  assert.ok(notes.length >= 2)
  assert.equal(JSON.stringify(legacy).includes('"reserves"'), true, 'the original object is untouched')
  assert.equal(migratePlan(m).plan.selection.waitlist.length, m.selection.waitlist.length, 'idempotent')
})
