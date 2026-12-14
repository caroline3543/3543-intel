import test from 'node:test';
import assert from 'node:assert/strict';
import {normaliseBattle, battleSummary, attendanceTone} from '../roster-site/src/events/battleInfo.js';

test('older events without battle details show nothing, never invented values', () => {
  assert.deepEqual(battleSummary({kind: 'foundry'}), {result: '', tone: '', opponent: ''});
  assert.equal(normaliseBattle({opponentTag: ' ', result: 'maybe'}, 'foundry'), null);
});

test('the ledger shows the result and a compact opponent line without brackets', () => {
  const e = {kind: 'foundry', battle: {opponentTag: '[ICE]', opponentName: 'Frostfang', opponentState: '3512', result: 'victory'}};
  assert.deepEqual(battleSummary(e), {result: 'Victory', tone: 'win', opponent: 'ICE · 3512'});
  assert.deepEqual(battleSummary({kind: 'canyon', battle: {result: 'defeat'}}), {result: 'Defeat', tone: 'loss', opponent: ''});
});

test('an unknown result or a missing tag stays quiet', () => {
  assert.deepEqual(battleSummary({kind: 'foundry', battle: {result: 'unknown', opponentState: '3498'}}), {result: '', tone: '', opponent: 'State 3498'});
});

test('Castle Battle uses Held and Lost; other results are not accepted for it', () => {
  assert.equal(battleSummary({kind: 'castle', battle: {result: 'held'}}).result, 'Held');
  assert.equal(normaliseBattle({result: 'victory'}, 'castle'), null);
});

test('scores keep only whole, non-negative numbers', () => {
  assert.deepEqual(normaliseBattle({ourScore: '12480', theirScore: 'abc'}, 'foundry'), {ourScore: 12480});
});

test('attendance colour bands: green 90%+, gold 80–89%, red below 80%', () => {
  assert.deepEqual([95, 90, 89, 80, 79, 70].map(attendanceTone), ['good', 'good', 'warn', 'warn', 'low', 'low']);
});
