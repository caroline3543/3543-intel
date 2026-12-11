import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRosterPaste, validateEntryFields, MAX_PASTE_ROWS, rosterPasteHeader} from './parseRosterPaste.js';
import {parsePastedRoster} from './rosterScreenshotModel.js';

const H = rosterPasteHeader + '\n';
const shape = r => ({name: r.name, power: r.power, legion: r.legion, registration: r.registration, line: r.line});

test('Cute Nacho: partial and complete entries both parse; nothing is rejected', () => {
  const text = H + 'Cute Nacho\t\t1\t\nCute Nacho\t4483\t1\tUnassigned';
  const {rows, errors} = parseRosterPaste(text, 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map(shape), [
    {name: 'Cute Nacho', power: null, legion: 1, registration: 'unknown', line: 2},
    {name: 'Cute Nacho', power: 4483, legion: 1, registration: 'unassigned', line: 3},
  ]);
  assert.deepEqual(rows[0].missing, ['power', 'registration']);
  assert.deepEqual(rows[1].missing, []);
});

test('source row text and line number are preserved, including trailing tabs', () => {
  const {rows} = parseRosterPaste(H + '\nCute Nacho\t\t1\t\n\nAlice\t10\t2\tCombatant', 1);
  assert.equal(rows[0].line, 3);
  assert.equal(rows[0].raw, 'Cute Nacho\t\t1\t');
  assert.equal(rows[0].rowId, 'paste:3');
  assert.equal(rows[1].line, 5);
});

test('missing troop power is null, never zero; missing registration is unknown, never unassigned', () => {
  const {rows} = parseRosterPaste(H + 'A\t\t1\t\nB\t\t\t\nC', 1);
  for (const row of rows) {
    assert.equal(row.power, null);
    assert.equal(row.registration, 'unknown');
  }
});

test('username-only rows are accepted as partial entries', () => {
  for (const text of [H + 'Alice', H + 'Alice\t\t\t', 'Alice', 'Alice\t']) {
    const {rows, errors} = parseRosterPaste(text, 2);
    assert.deepEqual(errors, [], JSON.stringify(text));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, 'Alice');
    assert.equal(rows[0].legion, 2);
    assert.equal(rows[0].legionAssumed, true);
    assert.deepEqual(rows[0].missing, ['power', 'registration']);
  }
});

test('username and legion without power or registration', () => {
  const {rows, errors} = parseRosterPaste(H + 'Alice\t\t2\t', 1);
  assert.deepEqual(errors, []);
  assert.equal(rows[0].legion, 2);
  assert.equal(rows[0].legionAssumed, false);
});

test('missing leading, middle and trailing fields keep their column positions', () => {
  const {rows, errors} = parseRosterPaste(H + '\t4483\t1\tCombatant\nAlice\t\t\tCombatant\nBob\t900\t2\t\nCarl\t900', 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map(r => [r.name, r.power, r.legion, r.registration]), [
    ['', 4483, 1, 'combatant'],
    ['Alice', null, 1, 'combatant'],
    ['Bob', 900, 2, 'unknown'],
    ['Carl', 900, 1, 'unknown'],
  ]);
});

test('consecutive tabs are not collapsed', () => {
  const {rows} = parseRosterPaste(H + 'Alice\t\t2\tSubstitute', 1);
  assert.equal(rows[0].power, null);
  assert.equal(rows[0].legion, 2);
  assert.equal(rows[0].registration, 'substitute');
});

test('Windows, Unix and old Mac line endings', () => {
  for (const eol of ['\r\n', '\n']) {
    const {rows, errors} = parseRosterPaste(['Username\tTroop power\tLegion\tRegistration', 'A\t\t1\t', 'B\t5\t1\tCombatant'].join(eol) + eol, 1);
    assert.deepEqual(errors, []);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].raw, 'A\t\t1\t');
  }
});

test('Unicode usernames survive in partial rows', () => {
  const names = ['김사', '雪☆莉', '𝓒𝓾𝓽𝓮 𝓝𝓪𝓬𝓱𝓸', 'ᴄᴜᴛᴇ ɴᴀᴄʜᴏ', 'A² · B³', 'Ωmega ✦ Ξ', 'Ünïcödé 🐉', 'Cute  Nacho'];
  for (const name of names) {
    const {rows, errors} = parseRosterPaste(H + name + '\t\t1\t', 1);
    assert.deepEqual(errors, [], name);
    assert.equal(rows[0].name, name, name);
    const full = parseRosterPaste(H + name + '\t9,100\t2\tSubstitute', 1);
    assert.equal(full.rows[0].name, name);
    assert.equal(full.rows[0].power, 9100);
  }
});

test('one malformed row never blocks the valid rows around it', () => {
  const text = H + 'Alice\t100\t1\tCombatant\nBob\tabc\t1\tCombatant\nCara\t\t1\t\nDan\t5\t7\tCombatant\nEve\t5\t1\tmaybe\nFay\t7\t1\tSubstitute';
  const {rows, errors} = parseRosterPaste(text, 1);
  assert.deepEqual(rows.map(r => r.name), ['Alice', 'Cara', 'Fay']);
  assert.deepEqual(errors.map(e => e.line), [3, 5, 6]);
});

test('malformed rows keep their source and a prefilled draft for editing', () => {
  const {errors} = parseRosterPaste(H + 'Bob\tabc\t2\tCombatant', 1);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].raw, 'Bob\tabc\t2\tCombatant');
  assert.equal(errors[0].code, 'power');
  assert.deepEqual(errors[0].draft, {name: 'Bob', power: 'abc', legion: '2', registration: 'Combatant', fid: ''});
  assert.match(errors[0].message, /whole number/i);
  assert.doesNotMatch(errors[0].message, /structured unread-name/);
});

test('oversized lists are capped and reported, never wholly rejected', () => {
  const lines = Array.from({length: MAX_PASTE_ROWS + 25}, (_, i) => `Player ${i}\t${1000 + i}\t1\tCombatant`);
  const result = parseRosterPaste(H + lines.join('\n'), 1);
  assert.equal(result.rows.length, MAX_PASTE_ROWS);
  assert.equal(result.overflow, 25);
  assert.deepEqual(result.errors, []);
});

test('rows well beyond the old 100-row limit are accepted', () => {
  const lines = Array.from({length: 120}, (_, i) => `Player ${i}\t${1000 + i}\t1\tCombatant`);
  assert.equal(parseRosterPaste(H + lines.join('\n'), 1).rows.length, 120);
});

test('tab-only and blank lines are not data', () => {
  const {rows, errors} = parseRosterPaste(H + '\t\t\t\n\nAlice\n   \n', 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map(r => [r.name, r.line]), [['Alice', 4]]);
});

test('unidentifiable but populated rows are kept for review rather than dropped', () => {
  const {rows, errors} = parseRosterPaste(H + '\t\t1\tCombatant', 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map(r => [r.name, r.power, r.legion, r.registration]), [['', null, 1, 'combatant']]);
  assert.deepEqual(rows[0].missing, ['name', 'power']);
});

test('structured legion and registration headings still apply', () => {
  const {rows} = parseRosterPaste('Legion 2: Substitutes\nAlice\nBob\t55', 1);
  assert.deepEqual(rows.map(r => [r.name, r.power, r.legion, r.registration]), [['Alice', null, 2, 'substitute'], ['Bob', 55, 2, 'substitute']]);
});

test('validateEntryFields powers the in-place editor', () => {
  assert.deepEqual(validateEntryFields({name: ' Alice ', power: '4,483', legion: '2', registration: 'Combatant'}, 1).row,
    {name: 'Alice', power: 4483, legion: 2, legionAssumed: false, registration: 'combatant', fid: null, missing: []});
  assert.equal(validateEntryFields({name: 'Alice', power: '', legion: '', registration: ''}, 1).row.power, null);
  assert.equal(validateEntryFields({name: 'Alice', power: '12x', legion: '', registration: ''}, 1).error.field, 'power');
  assert.equal(validateEntryFields({name: 'Alice', power: '', legion: '3', registration: ''}, 1).error.field, 'legion');
  assert.equal(validateEntryFields({name: 'Alice', power: '', legion: '', registration: 'maybe'}, 1).error.field, 'registration');
});

test('the strict registration-workspace parser still blocks on a bad row (unchanged contract)', () => {
  assert.ok(parsePastedRoster('Bob, 100\nAlice, abc').error);
  assert.ok(parsePastedRoster(Array(101).fill('Alice, 100').join('\n')).error);
});

test('a tab-padded row ending in a status word is data, not a section heading', () => {
  // "\t\t\tCombatant" trims to "Combatant". It must not become a heading that assigns
  // Combatant to every later row that has no registration of its own.
  const {rows, errors} = parseRosterPaste(H + '\t\t\tCombatant\nAlice\t100\t1\t\nBob', 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map(r => [r.name, r.registration]), [['', 'combatant'], ['Alice', 'unknown'], ['Bob', 'unknown']]);
});

test('real headings without tabs still set the section', () => {
  const {rows} = parseRosterPaste('Combatants\nAlice\nSubstitutes\nBob', 1);
  assert.deepEqual(rows.map(r => [r.name, r.registration]), [['Alice', 'combatant'], ['Bob', 'substitute']]);
});
