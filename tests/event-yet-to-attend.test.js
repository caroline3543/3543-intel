import test from 'node:test';
import assert from 'node:assert/strict';
import {yetToAttend} from '../roster-site/src/events/yetToAttend.js';

const p = (id, tag = 'HOT') => ({id, username: 'P' + id, allianceTag: tag});
const w = (id, metrics) => ({id, metrics});

test('lists members with misses and no attendance, most misses first, then never-registered members', () => {
  const out = yetToAttend([p(1), p(2), p(3), p(4), p(5, 'AUR')],
    [w(1, {attended: 2, noShows: 1}), w(2, {attended: 0, noShows: 3}), w(3, {attended: 0, noShows: 1}), w(5, {noShows: 4})], ['HOT']);
  assert.deepEqual(out.map((r) => [r.id, r.detail]), [
    ['2', 'Missed 3 events · none attended'], ['3', 'Missed 1 event · none attended'], ['4', 'Not registered for any event']]);
});

test('pending registrations and substitutes who played are not counted as absent', () => {
  const out = yetToAttend([p(1), p(2)], [w(1, {attended: 0, noShows: 0, pending: 5}), w(2, {attended: 0, participated: 1})], ['HOT']);
  assert.deepEqual(out, []);
});

test('the copied list includes everyone, numbered, with the reason', async () => {
  const {yetToAttendText} = await import('../roster-site/src/events/yetToAttend.js');
  const rows = yetToAttend([p(1), p(2)], [w(1, {attended: 0, noShows: 2})], ['HOT']);
  assert.equal(yetToAttendText(rows, 'HOT'), 'Yet to attend · HOT (2)\n1. P1 — Missed 2 events · none attended\n2. P2 — Not registered for any event');
});
