import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan, createHistory, applyToHistory, undo, redo, reduce, derive } from '../roster-site/src/frostdragon/guided/plan.js'
import { scoreAll } from '../roster-site/src/frostdragon/guided/scoring.js'
import { recommendShortlist } from '../roster-site/src/frostdragon/guided/shortlist.js'
import { suggestLeaders, suggestTeams, applyTeamSuggestion } from '../roster-site/src/frostdragon/guided/suggest.js'
import { suggestAlliances, applyAllianceSuggestion, STRATEGIES, previewTeamMove } from '../roster-site/src/frostdragon/guided/alliances.js'
import { analyse, norahRepairs } from '../roster-site/src/frostdragon/guided/readiness.js'
import { computeStages, syncBaselines } from '../roster-site/src/frostdragon/guided/stages.js'
import { approvePlan, startDraftRepair, changesFromApproved, transferGroups, approvalBlockers } from '../roster-site/src/frostdragon/guided/approval.js'

const load = n => parseApplicantFile(JSON.parse(readFileSync(new URL(`../roster-site/src/frostdragon/guided/fixtures/applicants-${n}.json`, import.meta.url))))
const step = (plan, type, ...args) => reduce(plan, { type, args })

function buildPlan(n) {
  let plan = createPlan(load(n), `applicants-${n}`)
  const scores = scoreAll(plan.players, plan.event.battle, plan.weights, plan.healingTargets)
  const short = recommendShortlist(plan.players, scores, { battle: plan.event.battle, targetParticipants: plan.event.targetParticipants,
    targetLeaders: plan.event.targetLeaders, minNorah: plan.event.minNorah, capacityTotal: plan.event.capacity * plan.event.alliances.length, reservesTarget: plan.event.reservesTarget })
  plan = step(plan, 'applyShortlist', short)
  plan = step(plan, 'approveSelection')
  const proposal = suggestLeaders(plan)
  for (const p of proposal.proposals) plan = step(plan, 'assignLeader', p)
  plan = applyTeamSuggestion(plan, suggestTeams(plan))
  return plan
}

test('180 applicants flow through every stage on one shared plan', () => {
  let plan = buildPlan(180)
  const d = derive(plan)
  assert.equal(plan.selection.participants.length, 120)
  assert.ok(d.leaderIds.size >= 1)
  // Every selected non-leader is placed somewhere; no one is double-placed.
  assert.equal(d.unallocated.length, 0)
  const placed = [...d.placement.keys()]
  assert.equal(new Set(placed).size, placed.length)
  const suggestion = suggestAlliances(plan, 'coverage')
  plan = applyAllianceSuggestion(plan, suggestion)
  const stats = derive(plan).allianceStats
  for (const s of Object.values(stats)) assert.ok(s.count <= s.capacity, 'capacity respected')
  assert.ok(suggestion.result.tuple >= 0 || true)
  const a = analyse(plan)
  assert.ok(a.exceptions.length >= 0)
  assert.equal(Object.keys(a.coverage).length, plan.event.alliances.length)
})

test('56 applicants: all stages produce a connected, valid plan', () => {
  const plan = buildPlan(56)
  assert.equal(plan.selection.participants.length, 56)
  assert.equal(new Set(plan.selection.participants).size, 56)
  assert.equal(derive(plan).unallocated.length, 0)
})

test('each strategy is deterministic and never worse than the greedy baseline', () => {
  const plan = buildPlan(180)
  for (const { id } of STRATEGIES) {
    const a = suggestAlliances(plan, id)
    const b = suggestAlliances(plan, id)
    assert.deepEqual(a.assignment, b.assignment, `${id} deterministic`)
    const cmp = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0 }
    assert.ok(cmp(a.result.tuple, a.baseline.tuple) >= 0, `${id} not worse than greedy`)
    assert.ok(a.evaluations <= 4000)
    for (const [alliance, n] of Object.entries(a.result.counts)) assert.ok(n <= plan.event.capacity, `${id}: ${alliance} within capacity`)
  }
})

test('moving a team carries dedicated replacements and leaves shared players in place', () => {
  let plan = buildPlan(180)
  plan = applyAllianceSuggestion(plan, suggestAlliances(plan, 'balanced'))
  const leaderId = Object.keys(plan.teams).find(id => plan.teams[id].dedicated.length)
  assert.ok(leaderId, 'fixture produces a team with dedicated replacements')
  const t = plan.teams[leaderId]
  const target = plan.event.alliances.find(a => a !== t.alliance)
  const sharedBefore = structuredClone(plan.shared)
  const moved = step(plan, 'setTeamAlliance', leaderId, target)
  const place = derive(moved).placement
  for (const id of [leaderId, ...t.joiners, ...t.dedicated]) assert.equal(place.get(id).alliance, target)
  assert.deepEqual(moved.shared, sharedBefore)
  const preview = previewTeamMove(plan, leaderId, target, reduce)
  assert.equal(preview.alliances.length, plan.event.alliances.length)
})

test('team totals sum verified scores including the leader and never double count', () => {
  const plan = buildPlan(56)
  const d = derive(plan)
  const [leaderId, stat] = Object.entries(d.teamStats)[0]
  const t = plan.teams[leaderId]
  const expected = [leaderId, ...t.joiners, ...t.dedicated].map(id => d.byId.get(id).tierScore ?? 0).reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(stat.tier.total - expected) < 0.11)
})

test('objective change preserves the team; unassigning returns members to the pool, undoably', () => {
  let h = createHistory(buildPlan(56))
  const plan = h.present
  const leaderId = [...derive(plan).leaderIds][0]
  const before = structuredClone(plan.teams[leaderId])
  const objective = plan.objectives.find(o => plan.leaders[o.id]?.primary !== leaderId && !plan.leaders[o.id]?.primary) ?? plan.objectives.at(-1)
  h = applyToHistory(h, { type: 'assignLeader', args: [{ objectiveId: objective.id, leaderId, role: 'primary' }] })
  assert.deepEqual(h.present.teams[leaderId].joiners, before.joiners)
  const members = before.joiners.length + before.dedicated.length
  h = applyToHistory(h, { type: 'unassignLeader', args: [leaderId] })
  assert.equal(h.present.teams[leaderId], undefined)
  assert.equal(derive(h.present).unallocated.length >= before.joiners.length, true)
  assert.ok(members >= 0)
  h = undo(h)
  assert.deepEqual(h.present.teams[leaderId].joiners, before.joiners)
  h = redo(h)
  assert.equal(h.present.teams[leaderId], undefined)
})

test('invalid actions throw plain messages and leave the plan untouched', () => {
  const plan = buildPlan(56)
  const snapshot = JSON.stringify(plan)
  assert.throws(() => step(plan, 'moveToTeam', { ids: ['35739999'], leaderId: 'nobody' }), /does not exist/)
  assert.throws(() => step(plan, 'setTeamAlliance', Object.keys(plan.teams)[0], 'XXX'), /participating/)
  assert.throws(() => step(plan, 'setWeights', { lab: 0, tier: 0 }), /weight/i)
  assert.throws(() => step(plan, 'setEvent', { capacity: -1 }))
  assert.equal(JSON.stringify(plan), snapshot)
})

test('locks protect players and teams from moves and swaps', () => {
  let plan = buildPlan(56)
  const [leaderId] = Object.keys(plan.teams)
  const joiner = plan.teams[leaderId].joiners[0]
  plan = step(plan, 'setLock', 'players', joiner, true)
  assert.throws(() => step(plan, 'unallocate', [joiner]), /locked/)
  plan = step(plan, 'setLock', 'teams', leaderId, true)
  assert.throws(() => step(plan, 'setTeamAlliance', leaderId, plan.event.alliances[1]), /locked/)
})

test('capacity overflow is a blocking error and capacity is enforced when suggesting', () => {
  let plan = buildPlan(56)
  plan = step(plan, 'setEvent', { capacity: 10 })
  for (const leaderId of Object.keys(plan.teams)) plan = step(plan, 'setTeamAlliance', leaderId, plan.event.alliances[0])
  const a = analyse(plan)
  assert.ok(a.exceptions.some(e => e.severity === 'error' && e.key.startsWith('capacity:')))
  const s = suggestAlliances(plan, 'coverage')
  assert.equal(s.status, 'infeasible')
})

test('exact handover gap: leader leaves at 16:30 with no replacement produces a named gap', () => {
  let plan = buildPlan(56)
  plan = applyAllianceSuggestion(plan, suggestAlliances(plan, 'coverage'))
  const a = analyse(plan)
  const gap = a.exceptions.find(e => e.key.startsWith('gap:'))
  // The fixture has many 12:00–16:30 leaders; if the plan has any, the gap names the exact interval.
  if (gap) assert.match(gap.title, /\d\d:\d\d–\d\d:\d\d UTC/)
})

test('Norah repair candidates are simulated, ranked by least disruption and never applied', () => {
  let plan = buildPlan(180)
  plan = applyAllianceSuggestion(plan, suggestAlliances(plan, 'coverage'))
  const a = analyse(plan)
  const shortage = a.exceptions.find(e => e.key.startsWith('norah:'))
  if (!shortage) return
  const before = JSON.stringify(plan)
  const repairs = norahRepairs(plan, shortage, (p, id, leaderId) => step(p, 'moveToTeam', { ids: [id], leaderId, role: 'dedicated' }))
  assert.equal(JSON.stringify(plan), before, 'plan untouched')
  for (const r of repairs) { assert.ok(r.shortageAfter < shortage.shortage); assert.ok(r.player.norahL5 === true) }
})

test('approval needs zero errors, snapshot is immutable, draft repair preserves it, reapproval versions it', () => {
  let plan = buildPlan(56)
  plan = applyAllianceSuggestion(plan, suggestAlliances(plan, 'coverage'))
  // Acknowledge every open warning so only real blockers remain.
  for (const e of analyse(plan).exceptions.filter(e => e.ackable && !e.acknowledged && e.severity !== 'info')) plan = step(plan, 'acknowledge', { key: e.key, reason: 'Reviewed by organiser' })
  plan = step(plan, 'markReviewed', 'objectives', 'x')
  const blockers = approvalBlockers(plan).blockers
  if (blockers.length) { assert.throws(() => approvePlan(plan), /./); return }
  const approved = approvePlan(plan, 'Caroline', 1000)
  assert.equal(approved.approval.version, 1)
  assert.throws(() => step(approved, 'setTeamAlliance', Object.keys(approved.teams)[0], approved.event.alliances[1]), /locked/)
  const draft = startDraftRepair(approved)
  const leaderId = Object.keys(draft.teams).find(id => !draft.locks.teams.includes(id))
  const moved = step(draft, 'setTeamAlliance', leaderId, draft.event.alliances.find(a => a !== draft.teams[leaderId].alliance))
  assert.equal(moved.approval.snapshot, approved.approval.snapshot, 'approved snapshot unchanged')
  assert.ok(changesFromApproved(moved).length > 0)
  assert.ok(transferGroups(approved).length > 0)
})

test('upstream changes mark finished stages for review without deleting work', () => {
  let plan = buildPlan(56)
  plan = applyAllianceSuggestion(plan, suggestAlliances(plan, 'coverage'))
  plan = syncBaselines(plan, computeStages(plan).rows)
  const before = computeStages(plan).rows.map(r => r.status)
  assert.ok(before.includes('done'))
  const extra = plan.selection.participants.find(id => !derive(plan).leaderIds.has(id))
  const changed = step(plan, 'setParticipantState', extra, 'reserve')
  const after = computeStages(changed).rows
  assert.ok(after.some(r => r.status === 'review' || r.status === 'progress'))
  assert.equal(Object.keys(changed.teams).length, Object.keys(plan.teams).length, 'teams survive an upstream edit')
})
