import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyDraft, loadAllocationScenario, saveRegistration } from '../roster-site/src/frostdragon/draft.js'

const player = { id: '1234', username: 'Atlas', availability: null, norahL5: null }

test('registration corrections preserve the existing alliance and lock', () => {
  const draft = saveRegistration(emptyDraft(), player)
  draft.candidates[0] = { ...draft.candidates[0], alliance: 'ARC', locked: true }
  const corrected = saveRegistration(draft, { ...player, norahL5: true, availability: [{ start: 1, end: 2 }] }, true)
  assert.equal(corrected.candidates[0].alliance, 'ARC')
  assert.equal(corrected.candidates[0].locked, true)
  assert.equal(corrected.candidates[0].norahL5, true)
  assert.equal(draft.candidates[0].availability, null)
  assert.throws(() => saveRegistration(draft, player), /already registered/)
  assert.throws(() => saveRegistration(draft, { ...player, availability: [{ start: 2, end: 1 }] }, true), /windows/)
})

test('scenario application retains current evidence, new players and event settings', () => {
  const base = emptyDraft()
  base.settings.capacity = '2'
  const scenario = { candidates: [{ ...player, alliance: 'ARC' }] }
  const edited = saveRegistration(saveRegistration(base, player), { ...player, username: 'Atlas updated', norahL5: true }, true)
  const current = saveRegistration(edited, { ...player, id: '5678' })
  const loaded = loadAllocationScenario(current, scenario)
  assert.deepEqual(loaded.candidates.map(row => [row.id, row.username, row.norahL5, row.alliance]),
    [['1234', 'Atlas updated', true, 'ARC'], ['5678', 'Atlas', null, '']])
  assert.equal(loaded.settings, current.settings)
  assert.equal(current.candidates[0].alliance, '')
})

test('incompatible scenarios leave the draft untouched', () => {
  const draft = saveRegistration(emptyDraft(), player)
  draft.settings.capacity = '1'
  draft.candidates[0].locked = true
  assert.throws(() => loadAllocationScenario(draft, { candidates: [{ ...player, alliance: 'ARC' }] }), /locked/)
  draft.candidates[0].locked = false
  assert.throws(() => loadAllocationScenario(draft, { candidates: [{ ...player, alliance: 'HOT' }] }), /outside/)
  draft.candidates.push({ ...player, id: '5678', alliance: 'ARC' })
  assert.throws(() => loadAllocationScenario(draft, { candidates: [{ ...player, alliance: 'ARC' }] }), /capacity/)
  assert.equal(draft.candidates[0].alliance, '')
})
