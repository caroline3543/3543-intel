import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerAttendance} from '../roster-site/src/events/history.js';

const rows = (...counts) => counts.flatMap(([status, n]) => Array(n).fill({status}));

test('planner battles use their calculated rate; colour bands follow the approved thresholds', () => {
  assert.deepEqual(ledgerAttendance({planner: true, rate: 90, rows: []}), {rate: 90, status: null, tone: 'good'});
  assert.equal(ledgerAttendance({planner: true, rate: 89, rows: []}).tone, 'warn');
  assert.equal(ledgerAttendance({planner: true, rate: 80, rows: []}).tone, 'warn');
  assert.equal(ledgerAttendance({planner: true, rate: 79, rows: []}).tone, 'low');
  assert.equal(ledgerAttendance({planner: true, rate: 70, rows: []}).tone, 'low');
});

test('incomplete records show a status, never a percentage', () => {
  const cases = [
    [{planner: true, rate: 80, rows: rows(['attended', 4], ['pending', 1])}, 'Needs review', 'review'],
    [{method: 'full', rows: rows(['attended', 5], ['pending', 1])}, 'Needs review', 'review'],
    [{method: 'absent', rows: rows(['no-show', 3])}, 'Absences only', 'muted'],
    [{method: 'known', rows: rows(['attended', 7], ['no-show', 1])}, 'Partial record', 'muted'],
    [{method: 'full', rows: rows(['attended', 5], ['unknown', 1])}, 'Partial record', 'muted'],
    [{method: 'full', rows: []}, 'No records', 'muted'],
  ];
  for (const [e, status, tone] of cases) assert.deepEqual(ledgerAttendance(e), {rate: null, status, tone}, status);
});

test('a complete reviewed roster gets its rate from attended and absent combatants', () => {
  assert.equal(ledgerAttendance({method: 'full', rows: rows(['attended', 27], ['participated', 1], ['no-show', 2], ['excused', 1])}).rate, 93);
});
