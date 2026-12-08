import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseApplicantFile } from '../roster-site/src/frostdragon/guided/fixture.js'
import { createPlan, reduce, derive, objectiveImpact, hasScope } from '../roster-site/src/frostdragon/guided/plan.js'
import { scoreAll } from '../roster-site/src/frostdragon/guided/scoring.js'
import { recommendShortlist } from '../roster-site/src/frostdragon/guided/shortlist.js'
import { analyse } from '../roster-site/src/frostdragon/guided/readiness.js'
import { computeStages } from '../roster-site/src/frostdragon/guided/stages.js'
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

test('setSpires: chosen spires follow in order and the Capital is left alone', () => {
  const plan = approved()
  const a = step(plan, 'setSpires', [2, 4])
  assert.deepEqual(a.objectives.map(o => o.id), ['capital', 'spire-2', 'spire-4'])
  assert.deepEqual(step(plan, 'setSpires', []).objectives.map(o => o.id), ['capital'])
  assert.throws(() => step(plan, 'setSpires', [5]), /between 1 and 4/)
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

// ---- V2.6 strategy: Capital optional, four spires, support-only plans, archive and restore ----
const IDS = ['capital', 'spire-1', 'spire-2', 'spire-3', 'spire-4']
test('all 32 objective subsets are valid; inactive objectives never require leaders', () => {
  const base = approved()
  for (let mask = 0; mask < 32; mask++) {
    let plan = base
    IDS.forEach((id, i) => { plan = step(plan, 'setObjectiveActive', id, Boolean(mask & (1 << i))) })
    const want = IDS.filter((_, i) => mask & (1 << i))
    assert.deepEqual(plan.objectives.map(o => o.id), want, `mask ${mask}`)
    const stages = computeStages(plan).rows
    const lead = stages.find(s => s.id === 'selection')
    if (want.length === 0) assert.equal(lead.criteria[3].met, false, 'empty subset is never done without support')
    assert.equal(analyse(plan).summary.errors > 0 || want.length > 0, true)
  }
})
test('an empty plan is never ready; support or personal points make it valid', () => {
  let plan = step(step(step(step(step(approved(), 'setObjectiveActive', 'capital', false), 'setObjectiveActive', 'spire-1', false), 'setObjectiveActive', 'spire-2', false), 'setObjectiveActive', 'spire-3', false), 'setObjectiveActive', 'spire-4', false)
  assert.equal(hasScope(plan), false)
  assert.ok(analyse(plan).exceptions.some(e => e.key === 'strategy:empty' && e.severity === 'error'))
  plan = step(plan, 'setSupport', { personalPoints: true })
  assert.ok(hasScope(plan))
  assert.equal(analyse(plan).exceptions.some(e => e.key === 'strategy:empty'), false)
  const st = computeStages(plan).rows
  assert.ok(st.find(s => s.id === 'selection').criteria[3].met, 'support-only plan needs no leaders')
  assert.throws(() => step(plan, 'setSupport', { nonsense: true }), /Unknown support/)
})
test('capital-only and four-spires-only plans', () => {
  const cap = step(approved(), 'setSpires', [])
  assert.deepEqual(cap.objectives.map(o => o.id), ['capital'])
  const four = step(step(approved(), 'setCapital', false), 'setSpires', [1, 2, 3, 4])
  assert.deepEqual(four.objectives.map(o => o.id), ['spire-1', 'spire-2', 'spire-3', 'spire-4'])
})
test('removal preview, cancel, confirm archives, and re-enabling restores safely', () => {
  let plan = apply(approved(), suggestLeaders(approved()).proposals)
  const lead = plan.leaders['spire-2'].primary
  const impact = objectiveImpact(plan, 'spire-2')
  assert.ok(impact.freedLeaders.includes(lead))
  const before = JSON.stringify(plan)
  objectiveImpact(plan, 'spire-2')
  assert.equal(JSON.stringify(plan), before, 'preview/cancel change nothing')
  const off = step(plan, 'setObjectiveActive', 'spire-2', false)
  assert.equal(off.leaders['spire-2'], undefined)
  assert.equal(off.teams[lead], undefined)
  assert.ok(off.inactive['spire-2'])
  const on = step(off, 'setObjectiveActive', 'spire-2', true)
  assert.equal(on.leaders['spire-2'].primary, lead)
  assert.ok(on.teams[lead])
  assert.equal(on.inactive['spire-2'], undefined)
  // If the old leader now leads elsewhere, they are not restored over that job.
  const moved = step(off, 'assignLeader', { objectiveId: 'spire-1', leaderId: lead, role: 'primary' })
  const again = step(moved, 'setObjectiveActive', 'spire-2', true)
  assert.equal(again.leaders['spire-2'].primary, null)
  assert.equal(again.leaders['spire-1'].primary, lead)
})
test('Tyrant candidate who does not lead the Capital raises an ackable warning', () => {
  let plan = apply(approved(), suggestLeaders(approved()).proposals)
  const other = plan.leaders['spire-1'].primary
  plan = step(plan, 'setTyrantCandidate', other)
  const w = analyse(plan).exceptions.find(e => e.key === `tyrant:${other}`)
  assert.ok(w && w.ackable && w.severity === 'warning')
  plan = step(plan, 'setTyrantCandidate', plan.leaders.capital.primary)
  assert.equal(analyse(plan).exceptions.some(e => e.key.startsWith('tyrant:')), false)
  assert.throws(() => step(plan, 'setTyrantCandidate', 'nobody'), /not an applicant/)
})

test('choosing a preferred Tyrant candidate shortlists them automatically and protects them from rejection', () => {
  let plan = approved()
  plan = step(plan, 'setParticipantState', plan.selection.participants[0], 'unreviewed')
  const outsider = plan.players.find(p => !plan.selection.participants.includes(p.id)).id
  plan = step(plan, 'setTyrantCandidate', outsider)
  assert.ok(plan.selection.participants.includes(outsider))
  assert.ok(plan.selection.kept.includes(outsider))
  assert.throws(() => step(plan, 'setParticipantState', outsider, 'rejected'), /preferred Tyrant candidate/)
  plan = step(plan, 'setTyrantCandidate', null)
  plan = step(plan, 'setParticipantState', outsider, 'rejected')
  assert.equal(plan.selection.participants.includes(outsider), false)
})

test('presets are editable starting points and keep archived work', () => {
  let plan = apply(approved(), suggestLeaders(approved()).proposals)
  const spire = plan.leaders['spire-1'].primary
  const sp = step(plan, 'applyPreset', 'points')
  assert.deepEqual(sp.objectives, [])
  assert.equal(sp.support.personalPoints, true)
  assert.ok(sp.inactive['spire-1'], 'work archived, not deleted')
  const back = step(sp, 'applyPreset', 'both')
  assert.equal(back.leaders['spire-1'].primary, spire)
  assert.deepEqual(step(plan, 'applyPreset', 'spires').objectives.map(o => o.id), ['spire-1', 'spire-2', 'spire-3', 'spire-4'])
  assert.throws(() => step(plan, 'applyPreset', 'nope'), /Unknown preset/)
})
test('spire target alliance and optional locations are validated, never assumed', () => {
  const plan = approved()
  assert.deepEqual(plan.locations, { map: {}, evidence: '' })
  const t = step(plan, 'setSpireTarget', { objectiveId: 'spire-2', alliance: plan.event.alliances[1] })
  assert.equal(t.spireTargets['spire-2'], plan.event.alliances[1])
  assert.throws(() => step(plan, 'setSpireTarget', { objectiveId: 'capital', alliance: plan.event.alliances[0] }), /Only spires/)
  assert.throws(() => step(plan, 'setSpireTarget', { objectiveId: 'spire-1', alliance: 'ZZZ' }), /participating/)
  assert.throws(() => step(plan, 'setLocations', { map: { 'spire-1': 'North', 'spire-2': 'North' }, evidence: 'x' }), /one spire only/)
  assert.throws(() => step(plan, 'setLocations', { map: { 'spire-1': 'North' }, evidence: '' }), /evidence/)
  assert.equal(step(plan, 'setLocations', { map: { 'spire-1': 'North' }, evidence: 'map v1' }).locations.map['spire-1'], 'North')
})

test('strategy summary and Dragonite instructions belong to Approval and reflect the plan', async () => {
  const { strategySummary, dragoniteMessage } = await import('../roster-site/src/frostdragon/guided/approval.js')
  let plan = apply(approved(), suggestLeaders(approved()).proposals)
  assert.equal(dragoniteMessage(plan), null)
  plan = step(plan, 'setSupport', { dragonite: true })
  assert.match(dragoniteMessage(plan), /Dragonite duty/)
  const s = strategySummary(plan)
  assert.ok(s.lines.some(l => l.startsWith('Capital:')))
  assert.ok(s.lines.some(l => /Additional responsibilities: Dragonite/.test(l)))
})
