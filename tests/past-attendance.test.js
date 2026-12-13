import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPast,
  validate,
  remaining,
  duplicate,
  summaries,
  rosterIndex,
  matchList,
  kinds,
  stateWide,
  legionKind,
  saved,
  plannerHistory,
} from '../roster-site/src/events/history.js';
import { mergeWorkspace, sharedData } from '../roster-site/shared/workspace.js';
import { indexLeadershipEvents } from '../src/services/eventLeadership.js';
const w = sharedData({
  players: [
    { id: 'a', username: 'Renamed', allianceTag: 'HOT', pastUsernames: ['Ferjügn'] },
    { id: 'b', username: 'Echo' },
    { id: 'c', username: 'Echo' },
  ],
  foundry: { eventPlans: {}, eventArchives: {} },
});
const e = {
  id: 'e',
  version: '1',
  state: '3573',
  date: '2025-01-01',
  time: '',
  kind: 'foundry',
  legion: 1,
  alliance: 'ARC',
  method: 'absent',
  rows: [{ role: 'join', id: 'a', name: 'Ferjügn', status: 'no-show', confirmed: true, note: 'Work' }],
};
for (const kind of Object.keys(kinds))
  test(kind + ' historical record without battle time or plans', () => {
    const next = applyPast(w, {
      ...e,
      kind,
      alliance: stateWide(kind) ? '' : 'ARC',
      legion: legionKind(kind) ? 1 : null,
    });
    assert.equal(saved(next)[0].time, '');
    assert.equal(saved(next)[0].rows.length, 1);
    assert.equal(saved(next)[0].rows[0].note, 'Work');
    assert.deepEqual(next.players, w.players);
    assert.deepEqual(indexLeadershipEvents(next), []);
  });
test('same context only, date-only warns, known separate times allowed', () => {
  for (const patch of [
    { legion: 2 },
    { kind: 'canyon' },
    { alliance: 'HOT' },
    { state: '3739' },
    { date: '2025-02-01' },
  ])
    assert.equal(duplicate(e, { ...e, id: 'f', ...patch }), false);
  assert.ok(duplicate(e, { ...e, id: 'f', time: '12:00' }));
  assert.ok(!duplicate({ ...e, time: '10:00' }, { ...e, id: 'f', time: '12:00' }));
  assert.throws(() => applyPast(applyPast(w, e), { ...e, id: 'f' }));
  assert.throws(() => applyPast(w, { ...e, state: '3739' }));
  assert.throws(() => validate({ ...e, date: '2999-11-01' }));
});
test('role-specific bulk attendance and confirmed missed call-ups', () => {
  const rows = ['pending', 'unknown', 'excused', 'no-show', 'not-called', 'participated'].map(
    (status, i) => ({ id: String(i), role: i > 3 ? 'sub' : 'join', status }),
  );
  assert.deepEqual(
    remaining(rows).map((x) => x.status),
    ['attended', 'unknown', 'excused', 'no-show', 'not-called', 'participated'],
  );
  assert.throws(() => validate({ ...e, rows: [{ id: 'a', role: 'sub', status: 'no-show' }] }));
  assert.throws(() => validate({ ...e, rows: [...e.rows, ...e.rows] }));
  const subs = Array.from({ length: 20 }, (_, i) => ({ role: 'sub', id: String(i), status: 'not-called' }));
  assert.throws(() => validate({ ...e, method: 'full', rows: subs }));
  validate({ ...e, kind: 'tal', method: 'full', rows: subs });
});
test('confirmed commitments, exclusions, event filter and incomplete coverage', () => {
  const events = ['attended', 'participated', 'no-show', 'unknown', 'excused', 'not-called', 'pending'].map(
    (status, i) => ({
      ...e,
      id: String(i),
      kind: i === 0 ? 'canyon' : 'foundry',
      method: i === 2 ? 'absent' : 'full',
      rows: [{ id: 'a', status }],
    }),
  );
  const a = summaries([...events, events[0]]).get('a');
  assert.deepEqual([a.total, a.rate, a.excluded, a.partial], [3, '67%', 4, 3]);
  assert.equal(summaries(events, 'foundry').get('a').rate, '50%');
  assert.equal(summaries(events, '', true).get('a').rate, '100%');
  assert.equal(summaries(events.slice(3)).get('a').rate, 'Not enough attendance history');
});
test('aliases, ambiguous names, mixed TSV and historical player identity', () => {
  const index = rosterIndex(w.players);
  assert.equal(matchList('Ferjugn', index, 1, 'join')[0].player.id, 'a');
  assert.throws(() => matchList('Echo', index, 1, 'join'));
  assert.equal(matchList('Ferjugn\t3456\t1\tSubstitute', index, 1, 'join')[0].role, 'sub');
  assert.throws(() => matchList('Ferjugn\t\t2\tCombatant', index, 1, 'join'));
});
test('correction replaces a contribution, stale updates and simultaneous edits conflict', () => {
  const base = applyPast(w, e),
    edit = { ...e, version: '2', baseVersion: '1', rows: [{ ...e.rows[0], status: 'excused' }] };
  const mine = applyPast(base, edit),
    other = applyPast(base, { ...e, version: '3', baseVersion: '1', note: 'Test' });
  assert.equal(summaries(saved(mine)).get('a').total, 0);
  assert.equal(mergeWorkspace(base, mine, other).conflicts.length, 1);
  assert.throws(() => applyPast(mine, { ...edit, version: '4' }));
  assert.equal(saved(applyPast(mine, { ...edit, deleted: true, version: '5', baseVersion: '2' })).length, 0);
  assert.equal(saved(mine).length, 1);
});
test('planner substitutes count only recorded participation', () => {
  const list = plannerHistory(
    [
      {
        key: 'p',
        start: 123456,
        rows: [
          { id: 'a', record: { role: 'sub' }, status: 'attended' },
          { id: 'b', record: { role: 'sub' }, status: 'not-called' },
        ],
      },
    ],
    '3573',
    Date.now(),
  );
  assert.equal(summaries(list).get('a').hits, 1);
  assert.equal(summaries(list).get('b').total, 0);
});
test('planner history keeps attendance rate and power lost to absences and regained by substitutes', () => {
  const rows = [
    { id: 'a', record: { role: 'join' }, status: 'attended', power: 100 },
    { id: 'b', record: { role: 'join' }, status: 'no-show', power: 40 },
    { id: 'c', record: { role: 'sub', calledUp: true, result: 'attended' }, status: 'attended', power: 30 },
  ];
  const [h] = plannerHistory(
    [{ key: 'p', start: 123456, plan: {}, rows, metrics: { rate: 50, pending: 0 } }],
    '3573',
    Date.now(),
  );
  assert.equal(h.rate, 50);
  assert.equal(h.power.noShows.value, 40);
  assert.equal(h.power.substitutes.value, 30);
  assert.equal(h.power.net, -10, '130 available − 140 registered');
  assert.equal(h.power.retained, 93);
  const [recorded] = plannerHistory([{ key: 'q', start: 1, rows: [] }], '3573', Date.now());
  assert.equal(recorded.rate, null);
  assert.equal(recorded.power, null);
});
