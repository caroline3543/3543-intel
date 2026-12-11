import test from 'node:test';
import assert from 'node:assert/strict';
import {analyseRosterImport, describeEntry, exceptionById} from './rosterImportAnalysis.js';
import {rosterPasteHeader} from './parseRosterPaste.js';

const H = rosterPasteHeader + '\n';
const analyse = (body, state = {}, legion = 1, options) => analyseRosterImport(H + body, legion, state, options);
const open = a => a.exceptions.filter(e => e.status === 'open');

test('Cute Nacho: reported as a possible duplicate with the complete entry recommended', () => {
  const a = analyse('Cute Nacho\t\t1\t\nCute Nacho\t4483\t1\tUnassigned');
  const [ex] = open(a);
  assert.equal(open(a).length, 1);
  assert.equal(ex.kind, 'duplicate');
  assert.equal(ex.title, 'Possible duplicate');
  assert.equal(ex.description, 'Cute Nacho appears twice. One entry is incomplete.');
  assert.equal(ex.recommended.line, 3);
  assert.deepEqual(describeEntry(ex.recommended), {name: 'Cute Nacho', power: '4,483 troop power', registration: 'Unassigned', legion: 1});
  assert.equal(ex.held, true);
  assert.equal(a.summary.needsReview, 1);
  // Unresolved: neither copy is forwarded, but nothing is lost.
  assert.deepEqual(a.forward, []);
  assert.equal(a.held.length, 2);
});

test('Keep complete entry forwards only the complete entry and records what was set aside', () => {
  const first = analyse('Cute Nacho\t\t1\t\nCute Nacho\t4483\t1\tUnassigned');
  const id = open(first)[0].id;
  const a = analyse('Cute Nacho\t\t1\t\nCute Nacho\t4483\t1\tUnassigned', {decisions: {[id]: {action: 'keep-recommended'}}});
  assert.equal(open(a).length, 0);
  assert.deepEqual(a.forward.map(r => [r.name, r.power, r.registration, r.line]), [['Cute Nacho', 4483, 'unassigned', 3]]);
  assert.equal(a.discarded.length, 1);
  assert.equal(a.discarded[0].line, 2);
  assert.equal(a.discarded[0].raw, 'Cute Nacho\t\t1\t');
  assert.match(a.discarded[0].reason, /incomplete/i);
  assert.equal(a.summary.needsReview, 0);
});

test('Keep separate forwards both entries on the organiser’s say-so', () => {
  const body = 'Cute Nacho\t\t1\t\nCute Nacho\t4483\t1\tUnassigned';
  const id = open(analyse(body))[0].id;
  const a = analyse(body, {decisions: {[id]: {action: 'keep-separate'}}});
  assert.equal(open(a).length, 0);
  assert.equal(a.forward.length, 2);
});

test('exact duplicate rows are removed automatically and counted', () => {
  const a = analyse('Alice\t100\t1\tCombatant\nBob\t200\t1\tSubstitute\nAlice\t100\t1\tCombatant\nAlice\t100\t1\tCombatant');
  assert.deepEqual(a.forward.map(r => r.name), ['Alice', 'Bob']);
  assert.equal(a.summary.exactDuplicatesRemoved, 2);
  assert.deepEqual(a.exactDuplicates[0].removedLines.sort(), [4, 5]);
  assert.equal(open(a).length, 0);
  // The first occurrence keeps its source line.
  assert.equal(a.forward[0].line, 2);
});

test('compatibility ignores username case-insensitivity: names must match exactly after Unicode normalisation', () => {
  const composed = 'Café', decomposed = 'Café';
  const a = analyse(`${composed}\t5\t1\tCombatant\n${decomposed}\t5\t1\tCombatant`);
  assert.equal(a.forward.length, 1);
  assert.equal(a.summary.exactDuplicatesRemoved, 1);
});

test('conflicting troop power is never merged silently', () => {
  const a = analyse('Alice\t4483\t1\tCombatant\nAlice\t5120\t1\tCombatant');
  const [ex] = open(a);
  assert.equal(ex.kind, 'conflict');
  assert.deepEqual(ex.conflicts, ['power']);
  assert.equal(ex.recommended, null);
  assert.equal(ex.description, 'Alice appears twice with different troop power.');
  assert.deepEqual(a.forward, []);
  const used = analyse('Alice\t4483\t1\tCombatant\nAlice\t5120\t1\tCombatant', {decisions: {[ex.id]: {action: 'use', line: 3}}});
  assert.deepEqual(used.forward.map(r => r.power), [5120]);
  assert.equal(used.discarded[0].line, 2);
});

test('conflicting registration statuses are never merged silently', () => {
  const a = analyse('Alice\t4483\t1\tCombatant\nAlice\t4483\t1\tSubstitute');
  const [ex] = open(a);
  assert.deepEqual(ex.conflicts, ['registration']);
  assert.equal(ex.description, 'Alice appears twice with different registration.');
  assert.equal(ex.recommended, null);
});

test('power and registration can conflict together', () => {
  const [ex] = open(analyse('Alice\t1\t1\tCombatant\nAlice\t2\t1\tSubstitute'));
  assert.deepEqual(ex.conflicts, ['power', 'registration']);
  assert.equal(ex.description, 'Alice appears twice with different troop power and registration.');
});

test('a partial entry with unknown registration and missing power is compatible with a complete one', () => {
  const a = analyse('Alice\t\t1\t\nAlice\t900\t1\tCombatant');
  assert.equal(open(a)[0].kind, 'duplicate');
  assert.equal(open(a)[0].recommended.power, 900);
});

test('complementary partial entries are offered as a combined entry, not merged silently', () => {
  const a = analyse('Alice\t900\t1\t\nAlice\t\t1\tSubstitute');
  const [ex] = open(a);
  assert.equal(ex.kind, 'duplicate');
  assert.equal(ex.variant, 'complementary');
  assert.equal(ex.description, 'Alice appears twice. Each entry has details the other is missing.');
  assert.equal(ex.recommended.power, 900);
  assert.equal(ex.recommended.registration, 'substitute');
  assert.deepEqual(a.forward, []);
  const kept = analyse('Alice\t900\t1\t\nAlice\t\t1\tSubstitute', {decisions: {[ex.id]: {action: 'keep-recommended'}}});
  assert.deepEqual(kept.forward.map(r => [r.power, r.registration]), [[900, 'substitute']]);
});

test('similar but distinct usernames stay separate and never block', () => {
  const a = analyse('Cute Nacho\t100\t1\tCombatant\ncute nacho\t200\t1\tSubstitute\nCute  Nacho\t300\t1\tCombatant\nCute Nachos\t400\t1\tCombatant');
  assert.equal(a.forward.length, 4);
  assert.equal(open(a).length, 0);
  assert.equal(a.advisories.length, 1);
  assert.equal(a.advisories[0].kind, 'similar-name');
  assert.deepEqual(a.advisories[0].rows.map(r => r.name).sort(), ['Cute  Nacho', 'Cute Nacho', 'cute nacho']);
  assert.equal(a.summary.needsReview, 0);
});

test('an unrelated name that merely resembles another is not treated as the same player', () => {
  const a = analyse('Luna\t100\t1\tCombatant\nLuna2\t100\t1\tCombatant\nLunar\t100\t1\tCombatant');
  assert.equal(a.forward.length, 3);
  assert.equal(a.advisories.length, 0);
});

test('same username in both legions is normal when only one legion holds the player', () => {
  const a = analyse('Alice\t100\t1\tCombatant\nAlice\t100\t2\tOther legion\nBob\t5\t1\tUnassigned\nBob\t5\t2\tUnassigned');
  assert.equal(open(a).length, 0);
  assert.equal(a.forward.length, 4);
});

test('a player registered to participate in both legions is a cross-legion conflict', () => {
  const [ex] = open(analyse('Alice\t100\t1\tCombatant\nAlice\t100\t2\tSubstitute'));
  assert.equal(ex.kind, 'conflict');
  assert.deepEqual(ex.conflicts, ['legion']);
  assert.match(ex.description, /both legions/);
});

test('rows without usernames are never grouped or deduplicated, and are listed for review but still forwarded', () => {
  const a = analyse('\t1016736711\t1\tCombatant\n\t1016736711\t1\tCombatant\nAlice\t5\t1\tCombatant');
  assert.equal(a.summary.exactDuplicatesRemoved, 0);
  assert.equal(a.forward.length, 3);
  const unnamed = open(a).filter(e => e.kind === 'unnamed');
  assert.equal(unnamed.length, 2);
  assert.equal(unnamed[0].held, false);
  assert.equal(unnamed[0].title, 'Name not read');
  const ack = analyse('\t1016736711\t1\tCombatant', {acknowledged: {'paste:2': '\t1016736711\t1\tCombatant'}});
  assert.equal(open(ack).length, 0);
  assert.equal(ack.forward.length, 1);
});

test('explicit player IDs identify the same player across different spellings', () => {
  const header = 'Username\tTroop power\tLegion\tRegistration\tFID\n';
  const a = analyseRosterImport(header + 'Alice\t\t1\t\t77\nAlicia\t500\t1\tCombatant\t77', 1);
  assert.equal(open(a).length, 1);
  assert.equal(open(a)[0].kind, 'duplicate');
});

test('one malformed row never stops the valid rows being processed', () => {
  const a = analyse('Alice\t100\t1\tCombatant\nBob\tabc\t1\tCombatant\nCara\t\t1\t\nDan\t5\t9\tCombatant\n\t\t\tCombatant\nFay\t7\t1\tSubstitute');
  assert.deepEqual(a.forward.map(r => r.name), ['Alice', 'Cara', '', 'Fay']);
  const malformed = open(a).filter(e => e.kind === 'malformed');
  assert.deepEqual(malformed.map(e => e.line), [3, 5]);
  assert.equal(malformed[0].held, true);
  assert.deepEqual(a.held.map(h => h.line).sort(), [3, 5]);
  assert.equal(a.summary.recognised, 4);
});

test('editing a malformed row fixes it; the source line is kept', () => {
  const body = 'Bob\tabc\t1\tCombatant\nAlice\t5\t1\tCombatant';
  const first = analyse(body);
  const ex = open(first).find(e => e.kind === 'malformed');
  const raw = 'Bob\tabc\t1\tCombatant';
  const a = analyse(body, {edits: {[ex.rowId]: {raw, fields: {name: 'Bob', power: '4,100', legion: '1', registration: 'Combatant'}}}});
  assert.equal(open(a).length, 0);
  const bob = a.forward.find(r => r.name === 'Bob');
  assert.equal(bob.power, 4100);
  assert.equal(bob.line, 2);
  assert.equal(bob.raw, raw);
  assert.equal(bob.edited, true);
});

test('an invalid edit leaves the row malformed rather than guessing', () => {
  const body = 'Bob\tabc\t1\tCombatant';
  const rowId = open(analyse(body))[0].rowId;
  const a = analyse(body, {edits: {[rowId]: {raw: body, fields: {name: 'Bob', power: 'nope', legion: '1', registration: 'Combatant'}}}});
  assert.equal(open(a)[0].kind, 'malformed');
});

test('an edit made against different source text is ignored once that line changes', () => {
  const a = analyse('Alice\t100\t1\tCombatant', {edits: {'paste:2': {raw: 'Alice\t999\t1\tCombatant', fields: {name: 'Zed', power: '1', legion: '1', registration: 'Combatant'}}}});
  assert.equal(a.forward[0].name, 'Alice');
  assert.equal(a.forward[0].edited, undefined);
});

test('excluded entries are removed from the import but remain listed', () => {
  const body = 'Alice\t100\t1\tCombatant\nBob\tabc\t1\tCombatant';
  const bob = open(analyse(body)).find(e => e.kind === 'malformed');
  const a = analyse(body, {excluded: {[bob.rowId]: 'Bob\tabc\t1\tCombatant'}});
  assert.equal(open(a).length, 0);
  assert.equal(a.discarded.some(d => d.line === 3 && /excluded/i.test(d.reason)), true);
  assert.equal(a.forward.length, 1);
});

test('a decision made for one set of entries lapses if those entries change', () => {
  const id = open(analyse('Alice\t\t1\t\nAlice\t5\t1\tCombatant'))[0].id;
  const changed = analyse('Alice\t\t1\t\nAlice\t6\t1\tCombatant', {decisions: {[id]: {action: 'keep-recommended'}}});
  assert.equal(open(changed).length, 1);
});

test('summary counts only what is relevant and counts each role once', () => {
  const rows = [];
  for (let i = 0; i < 30; i++) rows.push(`C${i}\t${1000 + i}\t1\tCombatant`);
  for (let i = 0; i < 9; i++) rows.push(`S${i}\t${500 + i}\t1\tSubstitute`);
  rows.push('U1\t10\t1\tUnassigned', 'U2\t\t1\tUnassigned', 'O1\t10\t1\tOther legion');
  const a = analyse(rows.join('\n'));
  assert.equal(a.summary.combatants, 30);
  assert.equal(a.summary.substitutes, 9);
  assert.equal(a.summary.unassigned, 2);
  assert.equal(a.summary.otherLegion, 1);
  assert.equal(a.summary.missingPower, 1);
  assert.equal(a.summary.unknownRegistration, 0);
  assert.equal(a.summary.recognised, 42);
  assert.equal(a.summary.exactDuplicatesRemoved, 0);
  assert.equal(a.summary.needsReview, 0);
  assert.deepEqual(a.warnings, []);
});

test('30 combatants and 10 substitutes fit the legion; 31 and 11 raise a plain warning but do not block', () => {
  const build = (c, s) => [...Array(c).keys()].map(i => `C${i}\t1\t1\tCombatant`).concat([...Array(s).keys()].map(i => `S${i}\t1\t1\tSubstitute`)).join('\n');
  const limits = {join: 30, sub: 10};
  assert.deepEqual(analyse(build(30, 10), {}, 1, {limits}).warnings, []);
  const over = analyse(build(31, 11), {}, 1, {limits});
  assert.equal(over.warnings.length, 2);
  assert.match(over.warnings[0].message, /31 combatants/);
  assert.match(over.warnings[1].message, /11 substitutes/);
  assert.equal(over.forward.length, 42);
});

test('both legions are summarised separately', () => {
  const a = analyse('A\t1\t1\tCombatant\nB\t1\t1\tSubstitute\nC\t1\t2\tCombatant\nD\t1\t2\tOther legion');
  assert.deepEqual(a.summary.legions[1], {combatants: 1, substitutes: 1, total: 2});
  assert.deepEqual(a.summary.legions[2], {combatants: 1, substitutes: 0, total: 2});
});

test('unstated registration is reported as unknown and pending review, never as unassigned', () => {
  const a = analyse('A\t5\t1\t\nB\t5\t1\t');
  assert.equal(a.summary.unknownRegistration, 2);
  assert.equal(a.summary.unassigned, 0);
});

test('incomplete roster: a handful of rows is analysed with no error', () => {
  const a = analyse('A\t5\t1\tCombatant\nB');
  assert.equal(a.forward.length, 2);
  assert.equal(a.summary.missingPower, 1);
});

test('oversized lists report the overflow without rejecting the import', () => {
  const body = Array.from({length: 320}, (_, i) => `P${i}\t${i + 1}\t1\tCombatant`).join('\n');
  const a = analyse(body);
  assert.equal(a.summary.recognised, 300);
  assert.equal(a.overflow, 20);
});

test('analysis is deterministic and does not mutate its inputs', () => {
  const state = {decisions: {}, edits: {}};
  const frozen = JSON.stringify(state);
  const one = analyse('A\t\t1\t\nA\t5\t1\tCombatant', state);
  const two = analyse('A\t\t1\t\nA\t5\t1\tCombatant', state);
  assert.deepEqual(one, two);
  assert.equal(JSON.stringify(state), frozen);
});

test('exceptionById finds an exception by id', () => {
  const a = analyse('A\t\t1\t\nA\t5\t1\tCombatant');
  assert.equal(exceptionById(a, open(a)[0].id), open(a)[0]);
  assert.equal(exceptionById(a, 'nope'), undefined);
});

test('empty input yields an empty, error-free analysis', () => {
  const a = analyseRosterImport('', 1);
  assert.deepEqual(a.forward, []);
  assert.equal(a.summary.recognised, 0);
  assert.equal(a.exceptions.length, 0);
});
