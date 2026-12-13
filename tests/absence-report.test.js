import test from 'node:test';
import assert from 'node:assert/strict';
import {absenceReport} from '../roster-site/src/events/absenceReport.js';

const row = (id, username, role, status, power, result = status) =>
  ({id, player: {username}, record: role === 'sub' ? {role, calledUp: true, result} : {role, result}, status, power});
const event = rows => ({kind: 'foundry', alliance: 'HOT', legion: 2, start: Date.UTC(2026, 11, 13, 2), plan: {},
  rows, metrics: {rate: Math.round(100 * rows.filter(r => r.record.role === 'join' && r.status === 'attended').length /
    rows.filter(r => r.record.role === 'join' && ['attended', 'no-show'].includes(r.status)).length), pending: 0}});

test('absence report follows the organiser format, absent players by power', () => {
  const rows = [row('a', 'Pepper', 'join', 'no-show', 5910), row('b', 'Kaiba', 'join', 'no-show', 13467),
    row('c', 'Ace', 'join', 'attended', 20000), row('d', 'Bo', 'join', 'attended', 19000)];
  assert.equal(absenceReport(event(rows)), [
    'Foundry | HOT · Legion 2', '13 Dec 2026 · 02:00 UTC', '',
    'Attendance summary', '• Attendance rate: 50%', '• Absent troop power: 19.38K', '• Net troop power lost: 33%', '',
    'Absent (2)', '• Kaiba (13.47K)', '• Pepper (5.91K)'].join('\n'));
});

test('substitutes are counted with the power they added, never named', () => {
  const rows = [row('a', 'Pepper', 'join', 'no-show', 6000), row('c', 'Ace', 'join', 'attended', 14000),
    row('s', 'Secret Sub', 'sub', 'attended', 4000)];
  const text = absenceReport(event(rows));
  assert.match(text, /• Substitutes: 1\n• Substitute power added: 4.00K\n• Net troop power lost: 10%/);
  assert.doesNotMatch(text, /Secret Sub/);
});

test('unknown power reads as Unknown, and a player without power is listed without a figure', () => {
  const text = absenceReport(event([row('a', 'Juniper', 'join', 'no-show', null), row('c', 'Ace', 'join', 'attended', 100)]));
  assert.match(text, /• Absent troop power: Unknown/);
  assert.match(text, /• Juniper$/m);
  assert.doesNotMatch(text, /Net troop power/);
});

test('Excused appears with names only when someone is excused; Absent is left out when nobody is absent', () => {
  const none = absenceReport(event([row('c', 'Ace', 'join', 'attended', 100)]));
  assert.doesNotMatch(none, /Absent|Excused/);
  const text = absenceReport(event([row('c', 'Ace', 'join', 'attended', 100), row('x', 'Wren', 'join', 'excused', 50),
    row('y', 'Aster', 'join', 'excused', 60)]));
  assert.doesNotMatch(text, /Absent/);
  assert.match(text, /\n\nExcused \(2\)\n• Aster\n• Wren$/);
});
