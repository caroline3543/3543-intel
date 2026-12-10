import test from 'node:test';
import assert from 'node:assert/strict';
import {v3Workspace} from '../roster-site/src/v3Fixture.js';
import {cycleLabel, cycleOptions, defaultCycleKey, resolveSlotInCycle} from '../src/services/plannerContext.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const w = v3Workspace(NOW);

test('cycle options list the shared cycles of an event type, newest first, with upcoming marked', () => {
  const options = cycleOptions(w, 'canyon', NOW);
  assert.deepEqual(options.map(option => option.date), ['2026-12-12', '2026-11-28']);
  assert.equal(options[0].upcoming, true);
  assert.equal(options[1].upcoming, false);
  assert.equal(cycleLabel(options[0], NOW), '12 Dec 2026 · Upcoming');
  assert.equal(cycleLabel(options[1], NOW), '28 Nov 2026 · Completed');
});

test('the relevant upcoming event opens by default', () => {
  assert.equal(defaultCycleKey(w, 'canyon', 'HOT', 1, NOW), 'canyon:2026-12-12:1');
  // An alliance with no planner of its own still lands on the soonest upcoming cycle.
  assert.equal(defaultCycleKey(w, 'canyon', 'LUN', 1, NOW), 'canyon:2026-12-12:1');
});

test('changing alliance or legion resolves that slot\'s own planner in the same cycle', () => {
  const cycle = 'canyon:2026-12-12:1';
  const hot1 = resolveSlotInCycle(w, {kind:'canyon', alliance:'HOT', legion:1, cycle}, NOW);
  const hot2 = resolveSlotInCycle(w, {kind:'canyon', alliance:'HOT', legion:2, cycle}, NOW);
  const arc1 = resolveSlotInCycle(w, {kind:'canyon', alliance:'ARC', legion:1, cycle}, NOW);
  assert.equal(new Set([hot1.occurrenceId, hot2.occurrenceId, arc1.occurrenceId]).size, 3);
  assert.deepEqual([hot1.current, hot2.current, arc1.current], [true, true, true]);
  assert.equal(hot1.label, 'Ready');
  assert.equal(hot2.label, 'Planning');
  assert.equal(resolveSlotInCycle(w, {kind:'canyon', alliance:'LUN', legion:1, cycle}, NOW), null, 'no planner in this cycle: nothing is invented');
});

test('a previous cycle resolves to the retained, read-only history of that alliance and legion', () => {
  const old = resolveSlotInCycle(w, {kind:'canyon', alliance:'HOT', legion:1, cycle:'canyon:2026-11-28:1'}, NOW);
  assert.equal(old.current, false);
  assert.equal(old.retained, true);
  assert.equal(Object.keys(old.plan.registrations).length, 30);
  assert.equal(resolveSlotInCycle(w, {kind:'canyon', alliance:'HOT', legion:2, cycle:'canyon:2026-11-28:1'}, NOW), null);
});

test('when planning data was not retained only the attendance is shown, never a fabricated roster or teams', () => {
  const stripped = structuredClone(w);
  stripped.foundry.eventArchives = {};
  const old = resolveSlotInCycle(stripped, {kind:'canyon', alliance:'HOT', legion:1, cycle:'canyon:2026-11-28:1'}, NOW);
  assert.equal(old.retained, false);
  assert.equal(old.plan, null);
  assert.equal(old.label, 'Attendance only');
});
