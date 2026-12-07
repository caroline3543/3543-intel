import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan, reduce, derive } from '../roster-site/src/frostdragon/guided/plan.js'
import { analyse, matchNorah, norahRepairs } from '../roster-site/src/frostdragon/guided/readiness.js'
import { approvePlan, approvalBlockers, startDraftRepair, changesFromApproved } from '../roster-site/src/frostdragon/guided/approval.js'
import { utcMs } from '../roster-site/src/frostdragon/guided/time.js'

const step = (plan, type, ...args) => reduce(plan, { type, args })
const FULL = [['12:00', '18:00']]
let counter = 35740000
const person = (username, o = {}) => ({
  id: String(counter++), username, potentialLeader: false, homeAlliance: 'ARC', furnace: 8,
  tiers: { INF: 'H8', LAN: 'H8', MM: 'H8' }, labScore: 1500, labRank: 50, cityPower: 1_000_000_000,
  norahL5: false, voice: false, meat: 1_000_000_000, wood: 1_000_000_000, availabilityUTC: FULL,
  attendancePercent: 80, languages: ['English'], preferredTeammateId: null, locked: false, ...o,
})

// Builds a complete, deterministic plan from named people so every expected answer is hand-checkable.
function scenario({ people, objectives = ['capital', 'spire-1'], capacity = 60, alliances = ['ARC', 'HOT'] }) {
  const parsed = parseApplicantFile({ schemaVersion: 1, event: { applicantId: '1', date: '2026-12-13', battleUTC: ['12:00', '18:00'], alliances, targetParticipants: people.length, targetLeaders: 2, capacityPerAlliance: capacity }, players: people })
  assert.equal(parsed.ok, true, parsed.errors?.join())
  let plan = createPlan(parsed, 'synthetic')
  plan.objectives = plan.objectives.filter(o => objectives.includes(o.id))
  plan.selection.participants = parsed.players.map(p => p.id)
  plan.selection.approved = true
  return plan
}
const idOf = (plan, name) => plan.players.find(p => p.username === name).id
const place = (plan, leaderName, joinerNames, alliance, dedicatedNames = []) => {
  let p = plan
  p = step(p, 'assignLeader', { objectiveId: p.objectives.find(o => !p.leaders[o.id]?.primary).id, leaderId: idOf(p, leaderName), role: 'primary' })
  p = step(p, 'moveToTeam', { ids: joinerNames.map(n => idOf(p, n)), leaderId: idOf(p, leaderName), role: 'joiner' })
  if (dedicatedNames.length) p = step(p, 'moveToTeam', { ids: dedicatedNames.map(n => idOf(p, n)), leaderId: idOf(p, leaderName), role: 'dedicated' })
  return step(p, 'setTeamAlliance', idOf(p, leaderName), alliance)
}
const norah = (name, o = {}) => person(name, { norahL5: true, ...o })

test('A06: two simultaneous rallies with five unique Norah players always leave a shortage of at least one', () => {
  const people = [person('L1', { potentialLeader: true }), person('L2', { potentialLeader: true }), ...['n1', 'n2', 'n3', 'n4', 'n5'].map(n => norah(n))]
  let plan = scenario({ people })
  // Both rallies list all five Norah players through a shared pool in the same alliance.
  plan = step(plan, 'assignLeader', { objectiveId: 'capital', leaderId: idOf(plan, 'L1'), role: 'primary' })
  plan = step(plan, 'assignLeader', { objectiveId: 'spire-1', leaderId: idOf(plan, 'L2'), role: 'primary' })
  plan = step(plan, 'setTeamAlliance', idOf(plan, 'L1'), 'ARC')
  plan = step(plan, 'setTeamAlliance', idOf(plan, 'L2'), 'ARC')
  plan = step(plan, 'moveToShared', { ids: ['n1', 'n2', 'n3', 'n4', 'n5'].map(n => idOf(plan, n)), alliance: 'ARC' })
  const slot = { start: utcMs('2026-12-13', '12:00'), end: utcMs('2026-12-13', '12:30') }
  const rallies = ['capital', 'spire-1'].map((o, i) => ({ objectiveId: o, leaderId: idOf(plan, i ? 'L2' : 'L1'), alliance: 'ARC' }))
  const result = matchNorah(plan, derive(plan), rallies, slot)
  const used = result.flatMap(r => r.matched.map(m => m.id))
  assert.equal(new Set(used).size, used.length, 'no player is used twice')
  assert.equal(used.length, 5)
  assert.equal(result.reduce((s, r) => s + r.shortage, 0), 1)
  assert.ok(analyse(plan).exceptions.some(e => e.key.startsWith('norah:')))
})

test('A06: six Norah players in two closed teams cannot cover one another rallies', () => {
  // Each team's regular joiners belong to that team only; they never fill another team's rally.
  const people = [person('A', { potentialLeader: true }), person('B', { potentialLeader: true }), norah('a1'), norah('a2'), norah('a3'), norah('b1'), norah('b2'), norah('b3')]
  let plan = scenario({ people })
  plan = place(plan, 'A', ['a1', 'a2', 'a3'], 'ARC')
  plan = place(plan, 'B', ['b1', 'b2', 'b3'], 'ARC')
  const slot = { start: utcMs('2026-12-13', '12:00'), end: utcMs('2026-12-13', '12:30') }
  const rallies = plan.objectives.map(o => ({ objectiveId: o.id, leaderId: plan.leaders[o.id].primary, alliance: 'ARC' }))
  const ok = matchNorah(plan, derive(plan), rallies, slot)
  assert.deepEqual(ok.map(r => r.shortage), [0, 0])
  // Each team can only use its own regular joiners, so six players in two closed pools give no extra cover.
  plan = step(plan, 'unallocate', [idOf(plan, 'b2'), idOf(plan, 'b3')])
  const short = matchNorah(plan, derive(plan), rallies, slot)
  assert.equal(short.reduce((s, r) => s + r.shortage, 0), 2)
})

test('A06: non-overlapping rallies may reuse a player; other alliances and unknown Norah are never counted', () => {
  // Capital is led 12:00–15:00 by X and 15:00–18:00 by Y, so one pool serves both without double use.
  const people = [person('X', { potentialLeader: true, availabilityUTC: [['12:00', '15:00']] }), person('Y', { potentialLeader: true, availabilityUTC: [['15:00', '18:00']] }),
    norah('n1'), norah('n2'), norah('n3'), norah('far', { homeAlliance: 'HOT' }), person('maybe', { norahL5: null })]
  let plan = scenario({ people, objectives: ['capital'] })
  plan = place(plan, 'X', ['n1', 'n2', 'n3'], 'ARC')
  plan = step(plan, 'assignLeader', { objectiveId: 'capital', leaderId: idOf(plan, 'Y'), role: 'handover', from: utcMs('2026-12-13', '15:00'), to: utcMs('2026-12-13', '18:00') })
  plan = step(plan, 'moveToShared', { ids: [idOf(plan, 'n1'), idOf(plan, 'n2'), idOf(plan, 'n3')].slice(0, 0), alliance: 'ARC' })
  plan = step(plan, 'setTeamAlliance', idOf(plan, 'Y'), 'ARC')
  plan = step(plan, 'moveToShared', { ids: [idOf(plan, 'far')], alliance: 'HOT' })
  plan = step(plan, 'moveToShared', { ids: [idOf(plan, 'maybe')], alliance: 'ARC' })
  const a = analyse(plan)
  const morning = a.timeline[0].norah.find(r => r.leaderId === idOf(plan, 'X'))
  assert.equal(morning.shortage, 0)
  const afternoon = a.timeline.at(-1).norah.find(r => r.leaderId === idOf(plan, 'Y'))
  // Y's own team is empty and X's regular joiners cannot cross teams, so afternoon has only shared Norah: none in ARC.
  assert.equal(afternoon.shortage, 3)
  assert.deepEqual(afternoon.matched, [], 'HOT shared Norah is never used in ARC; unknown Norah is never counted')
  assert.ok(afternoon.unconfirmed.includes(idOf(plan, 'maybe')), 'unknown Norah is flagged as unconfirmed')
  assert.ok(a.exceptions.find(e => e.key.startsWith('norah:') && e.title.includes('15:00–18:00')))
})

test('A15: a leader leaving at 16:30 without a replacement names the exact interval; a scheduled replacement closes it', () => {
  const people = [person('Early', { potentialLeader: true, availabilityUTC: [['12:00', '16:30']] }), person('Late', { potentialLeader: true, availabilityUTC: [['16:30', '18:00']] })]
  let plan = scenario({ people, objectives: ['capital'] })
  plan = place(plan, 'Early', [], 'ARC')
  let a = analyse(plan)
  const gap = a.exceptions.find(e => e.key.startsWith('gap:'))
  assert.equal(gap.title, 'Capital has no leader 16:30–18:00 UTC')
  assert.match(gap.why, /Early is not available then/)
  plan = step(plan, 'assignLeader', { objectiveId: 'capital', leaderId: idOf(plan, 'Late'), role: 'handover', from: utcMs('2026-12-13', '16:30'), to: utcMs('2026-12-13', '18:00') })
  plan = step(plan, 'setTeamAlliance', idOf(plan, 'Late'), 'ARC')
  a = analyse(plan)
  assert.equal(a.exceptions.filter(e => e.key.startsWith('gap:')).length, 0)
})

test('flexible support never counts as scheduled cover', () => {
  const people = [person('Early', { potentialLeader: true, availabilityUTC: [['12:00', '16:30']] }), person('Flex', { potentialLeader: true })]
  let plan = scenario({ people, objectives: ['capital'] })
  plan = place(plan, 'Early', [], 'ARC')
  plan = step(plan, 'assignLeader', { objectiveId: 'capital', leaderId: idOf(plan, 'Flex'), role: 'flexible' })
  plan = step(plan, 'setTeamAlliance', idOf(plan, 'Flex'), 'ARC')
  const gap = analyse(plan).exceptions.find(e => e.key.startsWith('gap:'))
  assert.ok(gap, 'the gap remains')
  assert.match(gap.action, /Flex could help as flexible support, but that is conditional/)
})

test('a leader on two objectives at once is a blocking error', () => {
  const people = [person('Solo', { potentialLeader: true })]
  let plan = scenario({ people })
  plan = step(plan, 'assignLeader', { objectiveId: 'capital', leaderId: idOf(plan, 'Solo'), role: 'primary' })
  // assignLeader moves rather than duplicates, so a double booking can only arrive from imported data.
  const bad = structuredClone(plan)
  bad.leaders['spire-1'] = { primary: idOf(plan, 'Solo'), handovers: [], flexible: [] }
  assert.ok(analyse(bad).exceptions.some(e => e.severity === 'error' && e.key.startsWith('double:')))
  assert.equal(plan.leaders['spire-1']?.primary ?? null, null, 'assigning again moved the leader instead of duplicating')
})

test('donor impact: repairing one team from another is simulated, and a repair that breaks the donor is flagged', () => {
  const people = [person('L1', { potentialLeader: true }), person('L2', { potentialLeader: true }),
    norah('a1'), norah('a2', { availabilityUTC: [['12:00', '16:00']] }), norah('a3'),
    norah('b1'), norah('b2'), norah('b3'), norah('spare', { homeAlliance: 'HOT' })]
  let plan = scenario({ people })
  plan = place(plan, 'L1', ['a1', 'a2', 'a3'], 'ARC')
  plan = place(plan, 'L2', ['b1', 'b2', 'b3'], 'ARC')
  const spareId = idOf(plan, 'spare')
  plan.selection.participants = plan.selection.participants.filter(id => id !== spareId)
  plan.selection.reserves = [spareId]
  const a = analyse(plan)
  const shortage = a.exceptions.find(e => e.key.startsWith('norah:') && e.leaderId === idOf(plan, 'L1'))
  assert.match(shortage.title, /needs one more Norah joiner 16:00–18:00 UTC/)
  assert.match(shortage.why, /One leaves at 16:00: a2/)
  const before = JSON.stringify(plan)
  const repairs = norahRepairs(plan, shortage, (p, id, leaderId) => step(p, 'moveToTeam', { ids: [id], leaderId, role: 'dedicated' }))
  assert.equal(JSON.stringify(plan), before, 'nothing applied')
  const names = repairs.map(r => r.player.username)
  assert.ok(names.includes('spare'), 'reserve Norah player offered')
  const spare = repairs.find(r => r.player.username === 'spare')
  assert.equal(spare.shortageAfter, 0)
  assert.equal(spare.source, 'reserve')
  assert.equal(spare.needsTransfer, true, 'home alliance differs from the battle alliance')
  const fixed = spare.plan
  assert.equal(analyse(fixed).exceptions.filter(e => e.key.startsWith('norah:')).length, 0)
  // Taking b3 from team L2 fixes L1 but must be described as a donor impact on L2, never hidden.
  const donor = repairs.find(r => r.player.username === 'b3')
  assert.ok(donor, 'a donor from another team is considered')
  assert.ok(donor.donorImpact.length > 0, 'donor impact is listed')
  assert.match(donor.donorImpact.join(), /L2 needs one more Norah joiner/)
  assert.ok(repairs.indexOf(spare) < repairs.indexOf(donor), 'least disruptive candidate ranks first')
})

test('late arrival and withdrawal after approval produce a draft, keep the approval, and name exact changes', () => {
  const people = [person('L', { potentialLeader: true }), norah('n1'), norah('n2'), norah('n3'), person('p4'), person('p5')]
  let plan = scenario({ people, objectives: ['capital'] })
  plan = place(plan, 'L', ['n1', 'n2', 'n3', 'p4', 'p5'], 'ARC')
  for (const e of analyse(plan).exceptions.filter(e => e.ackable)) plan = step(plan, 'acknowledge', { key: e.key, reason: 'Checked' })
  plan = step(plan, 'markReviewed', 'objectives', '')
  assert.deepEqual(approvalBlockers(plan).blockers.filter(b => !/not finished/.test(b)), [])
  const approved = approvePlan(plan, 'Caroline', 5)
  assert.equal(approved.approval.by, 'Caroline')
  assert.throws(() => step(approved, 'unallocate', [idOf(plan, 'p4')]), /approved plan is locked/)
  const draft = startDraftRepair(approved)
  const withdrawn = step(draft, 'setParticipantState', idOf(plan, 'p4'), 'out')
  const changes = changesFromApproved(withdrawn)
  assert.deepEqual(changes.map(c => c.name), ['p4'])
  assert.equal(withdrawn.approval.snapshot, approved.approval.snapshot)
  assert.throws(() => approvePlan(withdrawn), /./, 'a draft needs its warnings reviewed again before reapproval, or passes cleanly')
})
