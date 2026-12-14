import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rosterIndex, applyPast, saved, ledgerAttendance, summaries } from '../roster-site/src/events/history.js';
import {
  analyse,
  summary,
  steps,
  toRecord,
  fromRecord,
  recalc,
  rosterFrom,
  search,
  parseLine,
  label,
  emptyTotals,
  emptyText,
} from '../roster-site/src/events/recorder.js';
import { sharedData } from '../roster-site/shared/workspace.js';

const people = [
  ...['Aster', 'Briar', 'Cedar', 'Dawn', 'Ember', 'Finch', 'Gale', 'Hazel'].map((n, i) => ({
    id: 'p' + i,
    username: n,
    allianceTag: 'ARC',
    fid: String(100000 + i),
  })),
  { id: 'e1', username: 'Echo', allianceTag: 'ARC', fid: '200001' },
  { id: 'e2', username: 'Echo', allianceTag: 'HOT', fid: '200002' },
  { id: 'l1', username: '༺ŁΔĐ¥ ĦΔŽΜΔŦ༻', allianceTag: 'ARC', fid: '300001' },
  { id: 'r1', username: 'Луна', allianceTag: 'ARC', fid: '300002', pastUsernames: ['Moon'] },
];
const index = rosterIndex(people);
const draft = (patch = {}) => ({
  v2: true,
  state: '3573',
  id: 'rec',
  kind: 'foundry',
  date: '2025-03-01',
  time: '',
  alliance: 'ARC',
  legion: 1,
  note: '',
  separate: [],
  mode: 'full',
  step: 'review',
  totals: emptyTotals(),
  calc: {},
  text: emptyText(),
  partial: {},
  notes: {},
  roles: {},
  rosterKey: '',
  ...patch,
});
const w = sharedData({ players: people, foundry: { eventPlans: {}, eventArchives: {} } });
const save = (d) => applyPast(w, { ...toRecord(d, index, null), version: 'v1' });

test('complete record saves as a full roster with the existing statuses', () => {
  const d = draft({
    totals: { ca: 3, sa: 1, cb: 1, sn: 1, ce: 1 },
    text: { ca: 'Aster\nBriar\nCedar', sa: 'Dawn', cb: 'Ember', sn: 'Finch', ce: 'Gale' },
    notes: { p4: 'Work' },
  });
  const s = summary(d, index, null);
  assert.equal(s.complete, true);
  const e = saved(save(d))[0];
  assert.equal(e.method, 'full');
  assert.deepEqual(
    e.rows.map((r) => [r.id, r.role, r.status]),
    [
      ['p0', 'join', 'attended'],
      ['p1', 'join', 'attended'],
      ['p2', 'join', 'attended'],
      ['p3', 'sub', 'participated'],
      ['p4', 'join', 'no-show'],
      ['p6', 'join', 'excused'],
      ['p5', 'sub', 'not-called'],
    ],
  );
  assert.equal(e.rows.find((r) => r.id === 'p4').note, 'Work');
  assert.equal(e.rows.find((r) => r.id === 'p4').confirmed, true);
  assert.equal(ledgerAttendance(e).rate, 80);
  // Not called up never counts against reliability.
  assert.equal(summaries([e]).get('p5').total, 0);
});

test('unknown or short totals save an incomplete record without a rate', () => {
  const d = draft({ totals: { ca: 3, sa: null, cb: 1, sn: null, ce: 0 }, text: { ...emptyText(), ca: 'Aster\nBriar', cb: 'Ember' } });
  const s = summary(d, index, null);
  assert.equal(s.complete, false);
  assert.equal(s.missing, 1);
  const e = saved(save(d))[0];
  assert.equal(e.method, 'known');
  assert.equal(ledgerAttendance(e).rate, null);
  assert.deepEqual(e.totals, { ca: 3, sa: null, cb: 1, sn: null, ce: 0 });
});

test('absences only keeps the absent method', () => {
  const d = draft({ mode: 'absent', totals: { ...emptyTotals(), cb: 2, ce: 0 }, text: { ...emptyText(), cb: 'Ember\nFinch' } });
  assert.deepEqual(steps(d), ['event', 'totals', 'cb', 'review']);
  const e = saved(save(d))[0];
  assert.equal(e.method, 'absent');
  assert.equal(ledgerAttendance(e).status, 'Absences only');
});

test('duplicates, ambiguous, unmatched and conflicting names are reported and not counted', () => {
  const d = draft({ alliance: 'WAR', totals: { ...emptyTotals(), ca: 4 }, text: { ...emptyText(), ca: 'Aster\naster\nEcho\nBriarr\nGale', cb: 'Gale' } });
  const a = analyse(d, 'ca', index, null);
  assert.equal(a.n, 1);
  assert.equal(a.dup.length, 1);
  assert.deepEqual(a.unresolved.map((e) => e.state), ['ambiguous', 'unmatched']);
  assert.deepEqual(a.conf, [{ id: 'p6', other: 'cb' }]);
  assert.ok(summary(d, index, null).errors >= 4);
});

test('an ID or the alliance settles a shared name', () => {
  assert.equal(analyse(draft({ text: { ...emptyText(), ca: 'Echo' } }), 'ca', index, null).ok[0].p.id, 'e1');
  assert.deepEqual(parseLine('3. Echo · 200002'), { text: 'Echo', fid: '200002' });
  const byId = draft({ text: { ...emptyText(), ca: 'Echo · 200002' } });
  assert.equal(analyse(byId, 'ca', index, null).ok[0].p.id, 'e2');
  assert.equal(label(index, index.byId.get('e1')), 'Echo · 200001');
  assert.equal(label(index, index.byId.get('p0')), 'Aster');
  const byId2 = draft({ text: { ...emptyText(), ca: '300002' } });
  assert.equal(analyse(byId2, 'ca', index, null).ok[0].p.id, 'r1');
  const former = draft({ text: { ...emptyText(), ca: 'Moon' } });
  assert.equal(analyse(former, 'ca', index, null).ok[0].p.id, 'r1');
});

test('search finds names that are hard to type', () => {
  assert.equal(search(index, 'lady')[0].id, 'l1');
  assert.equal(search(index, 'luna')[0].id, 'r1');
  assert.equal(search(index, 'Briarr')[0].id, 'p1');
  assert.equal(search(index, '100003')[0].id, 'p3');
});

test('a roster fills the one blank total as calculated and never marks substitutes', () => {
  const roster = rosterFrom({ key: 'r', roles: { p0: 'join', p1: 'join', p2: 'join', p3: 'sub', p4: 'sub' } }, index);
  const d = draft({ rosterKey: 'r', totals: { ...emptyTotals(), ca: 2, ce: 0, sa: 1 } });
  const next = recalc(d, roster);
  assert.equal(next.totals.cb, 1);
  assert.equal(next.totals.sn, 1);
  assert.deepEqual(next.calc, { cb: true, sn: true });
  // Clearing the roster clears calculated values.
  assert.equal(recalc({ ...d, ...next }, null).totals.cb, null);
});

test('saved records reopen in the guided flow; unsupported statuses stay in the original editor', () => {
  const d = draft({
    totals: { ca: 1, sa: 0, cb: 1, sn: 0, ce: 0 },
    text: { ...emptyText(), ca: 'Echo · 200001', cb: 'Ember' },
  });
  const e = saved(save(d))[0];
  const back = fromRecord(e, index);
  assert.equal(back.text.ca, 'Echo · 200001');
  assert.equal(back.baseVersion, 'v1');
  assert.deepEqual(back.totals, e.totals);
  assert.equal(fromRecord({ ...e, rows: [{ id: 'p0', role: 'join', status: 'pending' }] }, index), null);
  const legacy = fromRecord({ ...e, totals: undefined, method: 'known' }, index);
  assert.deepEqual(legacy.totals, emptyTotals());
});

test('guided records pass the shared workspace validation used by the server', async () => {
  const { validateWorkspace } = await import('../roster-site/shared/workspace.js');
  for (const d of [
    draft({ totals: { ca: 1, sa: 1, cb: 1, sn: 1, ce: 1 }, text: { ca: 'Aster', sa: 'Dawn', cb: 'Ember', sn: 'Finch', ce: 'Gale' } }),
    draft({ mode: 'absent', totals: { ...emptyTotals(), cb: 1, ce: 1 }, text: { ...emptyText(), cb: 'Ember', ce: 'Gale' } }),
    draft({ kind: 'castle', alliance: '', legion: null, text: { ...emptyText(), ca: 'Aster', cb: 'Ember' } }),
  ]) {
    const e = saved(save(d))[0];
    assert.doesNotThrow(() => validateWorkspace({ ...w, foundry: { ...w.foundry, registrations: {}, registeredUnder: {}, teams: {}, assignments: {}, imports: [], pastEvents: { [e.id]: e } } }));
  }
});

test('remembered corrections match by list role; exact unique names still win', () => {
  const idx = { ...index, aliases: { 'echo|sub': 'e2', 'fang|join': 'p5' } };
  const sub = draft({ text: { ...emptyText(), sn: 'Echo' } });
  const a = analyse(sub, 'sn', idx, null);
  assert.equal(a.ok[0].p.id, 'e2');
  assert.equal(a.ok[0].how, 'alias');
  // In a combatant list "Echo" is still ambiguous (alliance WAR, so no tie-break).
  assert.equal(analyse(draft({ alliance: 'WAR', text: { ...emptyText(), ca: 'Echo' } }), 'ca', idx, null).unresolved.length, 1);
  assert.equal(analyse(draft({ text: { ...emptyText(), ca: 'fang' } }), 'ca', idx, null).ok[0].p.id, 'p5');
  // A unique exact name is never overridden by a remembered match.
  const idx2 = { ...index, aliases: { 'aster|join': 'p1' } };
  assert.equal(analyse(draft({ text: { ...emptyText(), ca: 'Aster' } }), 'ca', idx2, null).ok[0].p.id, 'p0');
});

test('names typed without special letters match a single player', () => {
  const a = analyse(draft({ text: { ...emptyText(), ca: 'Lady Hazmat' } }), 'ca', index, null);
  assert.equal(a.ok[0].p.id, 'l1');
  assert.equal(a.ok[0].how, 'loose');
});

test('saving stores remembered corrections in the workspace and not on the record', () => {
  const d = draft({ totals: { ...emptyTotals(), ca: 1 }, text: { ...emptyText(), ca: 'Aster' } });
  const next = applyPast(w, { ...toRecord(d, index, null), version: 'v1', rememberedMatches: { 'echo|sub': 'e2', 'bad key': 'x' } });
  assert.deepEqual(next.foundry.attendanceAliases, { 'echo|sub': 'e2' });
  assert.equal('rememberedMatches' in saved(next)[0], false);
  assert.equal(applyPast(w, { ...toRecord(d, index, null), version: 'v1' }).foundry.attendanceAliases, undefined);
});

test('only the event limit blocks; a roster overrun is a warning', async () => {
  const { overLimit, totalsWarnings } = await import('../roster-site/src/events/recorder.js');
  const over = draft({ totals: { ...emptyTotals(), ca: 31 } });
  assert.equal(overLimit(over), true);
  assert.match(totalsWarnings(over, null)[0], /30 combatants each legion allows/);
  const roster = rosterFrom({ key: 'r', roles: { p0: 'join', p1: 'join' } }, index);
  const d = draft({ totals: { ...emptyTotals(), ca: 3 } });
  assert.equal(overLimit(d), false);
  assert.match(totalsWarnings(d, roster)[0], /2 combatants on the registration roster/);
});
