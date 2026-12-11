import test from 'node:test';
import assert from 'node:assert/strict';
import {summariseImport} from './reviewSummary.js';
import {describeReason,describeSaveOutcome} from './saveCopy.js';
import {SAVE_STATES as S} from './importSaver.js';
import {prepareScreenshotImport} from '../foundry/screenshotImportPlan.js';
import {plannerKey,plannerSlot} from '../../../src/services/eventPlanner.js';
import {ALLIANCE,KIND,LEGION,OCCURRENCE,fixtureWorkspace} from './importSaverHarness.mjs';

const context = {kind: KIND, alliance: ALLIANCE, legion: LEGION, expectedOccurrenceId: OCCURRENCE};
const row = (id, patch = {}) => ({id, name: 'Player ' + id.slice(1), alliance: ALLIANCE, power: 1_000_000, previousPower: null, role: null, ...patch});

test('counts are calculated from the pending changes: 98 players, 30 combatants, 9 substitutes', () => {
  const workspace = fixtureWorkspace();
  const rows = Array.from({length: 98}, (_, i) => row('p' + i, {role: i < 30 ? 'join' : i < 39 ? 'sub' : null, power: 1_000_000 + i}));
  const preview = prepareScreenshotImport(workspace.foundry, context, rows, 'both');
  assert.ok(!preview.error, preview.error);
  const summary = summariseImport(preview, {storage: workspace.foundry, kind: KIND, alliance: ALLIANCE, legion: LEGION});
  const count = id => summary.all.find(category => category.id === id).count;
  assert.equal(count('new'), 98);
  assert.equal(count('registrations'), 39);
  assert.equal(count('updated'), 0);
  assert.equal(count('conflicts'), 0);
  assert.equal(count('teams'), 0);
  assert.deepEqual(summary.categories.map(category => category.id), ['registrations', 'new'], 'only categories that apply are listed, consequential first');
});

test('genuinely changing values show before and after; routine first records do not', () => {
  const workspace = fixtureWorkspace();
  const slot = plannerSlot(workspace.foundry, KIND, ALLIANCE, LEGION);
  workspace.foundry.eventPlans[plannerKey(KIND, ALLIANCE, LEGION)] = {...slot, powerByPlayer: {p0: 3_000_000}};
  const preview = prepareScreenshotImport(workspace.foundry, context, [row('p0', {power: 3_500_000, previousPower: 3_000_000}), row('p1')], 'powers');
  const summary = summariseImport(preview, {storage: workspace.foundry, kind: KIND, alliance: ALLIANCE, legion: LEGION});
  const updated = summary.categories.find(category => category.id === 'updated');
  assert.deepEqual([updated.rows[0].before, updated.rows[0].after], [3_000_000, 3_500_000]);
  assert.equal(summary.categories.find(category => category.id === 'new').rows[0].before, undefined);
});

test('cross-legion moves and team changes are surfaced as consequential', () => {
  const workspace = fixtureWorkspace();
  const base = plannerSlot(workspace.foundry, KIND, ALLIANCE, LEGION);
  workspace.foundry.eventPlans[plannerKey(KIND, ALLIANCE, LEGION)] = {...base, registrations: {p5: 'join'}, registeredUnder: {p5: ALLIANCE}, teams: {p5: 'Blue'}, assignments: {p5: 'Boiler'}};
  workspace.foundry.eventPlans[plannerKey(KIND, ALLIANCE, 2)] = {...base, occurrenceId: 'occ-2', registrations: {p9: 'join'}, registeredUnder: {p9: ALLIANCE}, teams: {p9: 'Green'}, assignments: {p9: 'Mine'}};
  const rows = [row('p5', {role: 'sub', power: null}), row('p9', {role: 'join', power: null, alliance: ALLIANCE})];
  const preview = prepareScreenshotImport(workspace.foundry, context, rows, 'roles');
  assert.ok(!preview.error, preview.error);
  const summary = summariseImport(preview, {storage: workspace.foundry, kind: KIND, alliance: ALLIANCE, legion: LEGION});
  assert.equal(summary.all.find(category => category.id === 'conflicts').count, 1);
  assert.deepEqual(summary.all.find(category => category.id === 'teams').rows.map(r => [r.id, r.team]).sort(), [['p5', 'Blue'], ['p9', 'Green']]);
  assert.equal(summary.categories[0].id, 'conflicts', 'conflicts are listed first');
});

test('every outcome has copy and a way forward; no state leaves the organiser without an action', () => {
  const cases = [
    [{state: S.fullySaved}, 'Import saved', []],
    [{state: S.savedPending, reason: 'unavailable'}, 'Saved on this device', ['retrySync', 'continueOffline']],
    [{state: S.syncFailed, reason: 'storage'}, 'Saved on this device', ['retrySync', 'continueOffline']],
    [{state: S.conflict}, 'Another organiser changed this roster', ['retrySync', 'continueOffline']],
    [{state: S.localFailed, reason: 'device'}, 'Import couldn’t be saved', ['tryAgain', 'back']],
    [{state: S.localFailed, reason: 'roster-changed', stale: true}, 'Import couldn’t be saved', ['back']],
    [{state: S.localFailed, notSaved: true}, 'That import wasn’t saved', ['tryAgain', 'back']],
    [{state: S.uncertain}, 'We couldn’t confirm whether your changes were saved.', ['verify', 'back']],
  ];
  for (const [outcome, title, actions] of cases) {
    const copy = describeSaveOutcome(outcome);
    assert.equal(copy.title, title);
    assert.deepEqual(copy.actions, actions);
  }
  assert.equal(describeSaveOutcome({state: S.savedPending}).body, 'Other organisers cannot see these changes yet.');
  assert.equal(describeSaveOutcome({state: S.localFailed, reason: 'device'}).body, 'Your import draft is still available.');
  assert.match(describeReason({state: S.syncFailed, reason: 'storage'}), /limited/);
});
