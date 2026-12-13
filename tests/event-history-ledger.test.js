import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerAttendance} from '../roster-site/src/events/history.js';

const rows = (...counts) => counts.flatMap(([status, n]) => Array(n).fill({status}));

test('planner battles use their calculated rate; colour bands follow the approved thresholds', () => {
  assert.deepEqual(ledgerAttendance({planner: true, rate: 90, noShows: 3, rows: []}), {rate: 90, label: 'Attendance', tone: 'good', absent: 3});
  assert.equal(ledgerAttendance({planner: true, rate: 89, rows: []}).tone, 'warn');
  assert.equal(ledgerAttendance({planner: true, rate: 75, rows: []}).tone, 'warn');
  assert.equal(ledgerAttendance({planner: true, rate: 74, rows: []}).tone, 'low');
  assert.equal(ledgerAttendance({planner: true, rate: 80, rows: rows(['pending', 2])}).label, 'Partial');
});

test('unknown or incomplete attendance is never shown as a percentage', () => {
  for (const e of [{method: 'absent', rows: rows(['no-show', 3])}, {method: 'known', rows: rows(['attended', 7], ['no-show', 1])},
    {method: 'full', rows: rows(['attended', 5], ['pending', 1])}, {method: 'full', rows: []}, {planner: true, rate: null, rows: []}]) {
    const a = ledgerAttendance(e);
    assert.equal(a.rate, null, JSON.stringify(e));
    assert.equal(a.tone, 'unknown');
  }
  assert.equal(ledgerAttendance({method: 'absent', rows: rows(['no-show', 3])}).label, 'Absences only');
  assert.equal(ledgerAttendance({method: 'full', rows: []}).absent, null, 'no records: absences unknown');
});

test('a complete reviewed roster gets its rate from attended and absent combatants', () => {
  const a = ledgerAttendance({method: 'full', rows: rows(['attended', 27], ['participated', 1], ['no-show', 2], ['excused', 1])});
  assert.equal(a.rate, 93);
  assert.equal(a.absent, 2);
});
