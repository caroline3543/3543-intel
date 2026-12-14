import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerStatus, recordStatus, calendarItems, monthGrid, weekOf, shiftMonth} from '../roster-site/src/events/calendarModel.js';

const H = 3600000, NOW = Date.UTC(2026, 11, 14, 7, 13);
const past = (metrics) => ({key: 'k', kind: 'foundry', alliance: 'HOT', legion: 1, start: NOW - 5 * H, metrics, current: false});

test('a finished battle asks for attendance; progress is never a percentage', () => {
  assert.deepEqual(plannerStatus(past({registered: 30, resolved: 0, pending: 30, rate: null}), NOW), {action: 'Record attendance', outstanding: true});
  const s = plannerStatus(past({registered: 30, resolved: 18, pending: 12, rate: 80}), NOW);
  assert.equal(s.action, 'Continue attendance');
  assert.equal(s.note, '18 of 30 marked');
});

test('completed attendance shows the percentage with the 90 / 80 colour bands', () => {
  assert.deepEqual(plannerStatus(past({registered: 30, resolved: 30, pending: 0, rate: 83}), NOW), {note: '83% attended', tone: 'warn', rate: 83});
  assert.equal(plannerStatus(past({registered: 30, resolved: 30, pending: 0, rate: 93}), NOW).tone, 'good');
});

test('attendance waits one hour after the start', () => {
  const e = {...past({registered: 30, resolved: 0, pending: 30}), start: NOW - 30 * 60000};
  assert.equal(plannerStatus(e, NOW).note, 'Attendance opens 1 h after start');
});

test('manual records with pending rows ask to continue; complete ones show their rate', () => {
  assert.equal(recordStatus({method: 'full', rows: [{status: 'attended'}, {status: 'pending'}]}).action, 'Continue attendance');
  assert.equal(recordStatus({method: 'full', rows: Array(9).fill({status: 'attended'}).concat({status: 'no-show'})}).note, '90% attended');
});

test('items are filtered by alliance and sorted by time', () => {
  const items = calendarItems({now: NOW, alliance: 'HOT',
    events: [past({registered: 0}), {...past({}), key: 'x', alliance: 'AUR'}],
    records: [{id: 'r1', kind: 'canyon', date: '2026-12-06', time: '14:00', alliance: 'HOT', rows: []}]});
  assert.deepEqual(items.map((i) => i.id), ['r:r1', 'p:k']);
});

test('month grids are whole Monday-first weeks; weeks and month shifts stay in UTC', () => {
  const g = monthGrid('2026-12-13');
  assert.equal(g[0], '2026-11-30');
  assert.equal(g.length % 7, 0);
  assert.equal(g.at(-1), '2027-01-03');
  assert.deepEqual([weekOf('2026-12-13')[0], weekOf('2026-12-13')[6]], ['2026-12-07', '2026-12-13']);
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
});

test('Local moves the day and time to the device clock; UTC stays the default', async () => {
  process.env.TZ = 'Pacific/Auckland';
  const {inZone} = await import('../roster-site/src/events/calendarModel.js');
  const item = {id: 'p:1', source: 'planner', start: Date.UTC(2026, 11, 13, 19, 0), date: '2026-12-13', time: '19:00'};
  assert.equal(inZone([item], NOW, false).items[0].date, '2026-12-13');
  const local = inZone([item], NOW, true);
  assert.deepEqual([local.items[0].date, local.items[0].time, local.today], ['2026-12-14', '08:00', '2026-12-14']);
});
