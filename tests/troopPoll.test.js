import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture, fixturePlayers} from './troopPoll.fixtures.js';
import {
  answerKey, answerStatus, applyTroopChanges, buildDirectory, buildReview, confirmedChanges, conflictingAnswers, emptyDraft, emptyHistory,
  expectedCount, isDowngrade, pushHistory, recordedIds, redo, removeRespondent, resolveConflict, searchDirectory, setExpected, toggleRespondent,
  totals, troopsVerified, undo, changeId, allianceCounts, currentTier,
} from '../src/services/troopPoll.js';
import {readTroopPollDraft, validDraft, writeTroopPollDraft, TROOP_POLL_DRAFT_KEY} from '../src/services/troopPollDraft.js';

const KEY = answerKey('infantry', 'Helios FC8');
const memory = () => { const m = new Map(); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m}; };

test('fixtures: 669 directory players and a 300-person answer', () => {
  assert.equal(fixturePlayers().length, 669);
  assert.equal(fixture.poll.answers[0].ids.length, 300);
  assert.equal(new Set(fixture.poll.answers[0].ids).size, 300);
});

test('recording is by stable id, toggles, and never duplicates within an answer', () => {
  let d = emptyDraft();
  d = toggleRespondent(d, KEY, 'fixture-0002');
  d = toggleRespondent(d, KEY, 'fixture-0003'); // same username "Duplicate", different player
  assert.deepEqual(recordedIds(d, KEY), ['fixture-0002', 'fixture-0003']);
  d = toggleRespondent(d, KEY, 'fixture-0002');
  assert.deepEqual(recordedIds(d, KEY), ['fixture-0003']);
  // a player may appear in several troop-type answers
  d = toggleRespondent(d, answerKey('lancer', 'Helios FC8'), 'fixture-0003');
  assert.deepEqual(totals(d), {players: 1, answers: 2});
});

test('300 respondents recorded quickly and counted', () => {
  let d = emptyDraft();
  for (const id of fixture.poll.answers[0].ids) d = toggleRespondent(d, KEY, id);
  for (const id of fixture.poll.answers[0].ids) d = toggleRespondent(d, KEY, id); // repeated rapid toggling
  assert.equal(recordedIds(d, KEY).length, 0);
  for (const id of fixture.poll.answers[0].ids) d = toggleRespondent(d, KEY, id);
  d = setExpected(d, KEY, 300);
  assert.equal(recordedIds(d, KEY).length, 300);
  assert.equal(answerStatus(d, KEY), 'matched');
  d = setExpected(d, KEY, 299);
  assert.equal(answerStatus(d, KEY), 'in-progress');
  assert.equal(answerStatus(d, answerKey('marksman', 'FC8')), 'not-started');
});

test('expected counts are independent per answer and sanitised', () => {
  let d = setExpected(emptyDraft(), KEY, '12');
  d = setExpected(d, answerKey('lancer', 'FC8'), 5);
  assert.equal(expectedCount(d, KEY), 12);
  assert.equal(expectedCount(d, answerKey('lancer', 'FC8')), 5);
  assert.equal(expectedCount(setExpected(d, KEY, '-4'), KEY), null);
  assert.equal(expectedCount(setExpected(d, KEY, 'abc'), KEY), null);
  assert.equal(expectedCount(setExpected(d, KEY, 99999), KEY), 1000);
  assert.equal(expectedCount(setExpected(d, KEY, ''), KEY), null);
});

test('search: decorative, duplicate, previous names, ids and nickname', () => {
  const dir = buildDirectory(fixturePlayers());
  assert.equal(dir.entries.length, 669);
  assert.equal(searchDirectory(dir, 'decorative')[0].entry.id, 'fixture-0001', 'decorations are ignored');
  const dup = searchDirectory(dir, 'duplicate');
  assert.equal(dup.length, 2);
  assert.ok(dup.every(r => r.entry.duplicate));
  assert.notEqual(dup[0].entry.alliance, dup[1].entry.alliance);
  const old = searchDirectory(dir, 'oldname');
  assert.equal(old.length, 1);
  assert.equal(old[0].via, 'previous');
  assert.equal(old[0].entry.id, 'fixture-0004');
  const byFid = searchDirectory(dir, '820000005');
  assert.equal(byFid[0].entry.id, 'fixture-0005');
  assert.equal(searchDirectory(dir, 'fixture-0006')[0].entry.id, 'fixture-0006');
  const withNick = buildDirectory([{id: 'n1', fid: '1', username: 'Real', alias: 'Shorty', allianceTag: 'ARC'}]);
  assert.equal(searchDirectory(withNick, 'short')[0].entry.id, 'n1');
  assert.equal(searchDirectory(dir, 'zzzz-no-match').length, 0);
});

test('search filters by alliance and hides recorded respondents', () => {
  const dir = buildDirectory(fixturePlayers());
  const arc = searchDirectory(dir, '', {alliance: 'ARC'});
  assert.ok(arc.length > 100 && arc.every(r => r.entry.alliance === 'ARC'));
  const hidden = new Set([arc[0].entry.id]);
  assert.equal(searchDirectory(dir, '', {alliance: 'ARC', hidden}).length, arc.length - 1);
  const counts = allianceCounts(dir, ['ARC', 'HOT', 'BAD', 'WAR', 'LUN']);
  assert.equal(counts.all, 669);
  assert.equal(counts.tags.reduce((s, [, n]) => s + n, 0), 669, 'RKG fixture players count as BAD');
});

test('transferred-out players are not offered', () => {
  const players = fixturePlayers(); players[7].membershipStatus = 'transferred_out';
  assert.equal(buildDirectory(players).entries.length, 668);
});

test('conflicting tiers coexist, are flagged, and are never silently replaced', () => {
  let d = toggleRespondent(emptyDraft(), KEY, 'fixture-0001');
  d = toggleRespondent(d, answerKey('infantry', 'FC6'), 'fixture-0001');
  assert.deepEqual(recordedIds(d, KEY), ['fixture-0001']);
  assert.deepEqual(conflictingAnswers(d, 'fixture-0001', 'infantry', 'FC6'), ['Helios FC8']);
  assert.deepEqual(conflictingAnswers(d, 'fixture-0001', 'lancer', 'FC6'), []);
  const review = buildReview(d, fixturePlayers());
  assert.equal(review.conflicts.length, 1);
  assert.equal(review.changes.length, 0, 'conflicted fields are not proposed');
  d = resolveConflict(d, 'fixture-0001', 'infantry', 'FC6');
  assert.deepEqual(recordedIds(d, KEY), []);
  const after = buildReview(d, fixturePlayers());
  assert.equal(after.conflicts.length, 0);
  assert.equal(after.changes[0].tier, 'FC6');
});

test('review: previous and proposed tiers, downgrades, unchanged, missing, count mismatch', () => {
  const players = fixturePlayers(); // infantry FC7, lancer FC8, marksman Unknown
  let d = emptyDraft();
  d = toggleRespondent(d, KEY, 'fixture-0005');                              // FC7 -> Helios FC8 (upgrade)
  d = toggleRespondent(d, answerKey('lancer', 'FC8'), 'fixture-0005');       // already FC8
  d = toggleRespondent(d, answerKey('infantry', 'FC5'), 'fixture-0006');     // FC7 -> FC5 (downgrade)
  d = toggleRespondent(d, answerKey('marksman', 'FC8'), 'fixture-0007');     // unknown -> FC8
  d = toggleRespondent(d, KEY, 'fixture-9999');                              // not in directory
  d = setExpected(d, KEY, 5);
  const r = buildReview(d, players);
  assert.equal(r.changes.length, 3);
  assert.equal(r.unchanged.length, 1);
  assert.equal(r.missing.length, 1);
  assert.equal(r.players, 3);
  const up = r.changes.find(c => c.id === 'fixture-0005'), down = r.changes.find(c => c.id === 'fixture-0006'), unk = r.changes.find(c => c.id === 'fixture-0007');
  assert.deepEqual([up.from, up.tier, up.downgrade], ['FC7', 'Helios FC8', false]);
  assert.deepEqual([down.from, down.tier, down.downgrade], ['FC7', 'FC5', true]);
  assert.deepEqual([unk.from, unk.tier, unk.downgrade], [null, 'FC8', false]);
  assert.deepEqual(r.mismatched, [{key: KEY, recorded: 2, expected: 5}]);
  // downgrades are held back until explicitly approved
  assert.equal(confirmedChanges(r, new Set()).length, 2);
  assert.equal(confirmedChanges(r, new Set([changeId(down)])).length, 3);
});

test('tier ordering uses the existing definitions; unknown labels are never judged', () => {
  assert.equal(isDowngrade('Helios FC8', 'FC8'), true);
  assert.equal(isDowngrade('FC8', 'Helios FC5'), false);
  assert.equal(isDowngrade('T12', 'T10'), true);
  assert.equal(isDowngrade('Custom tier', 'FC1'), false);
  assert.equal(isDowngrade(null, 'FC1'), false);
  assert.equal(currentTier({troops: {infantry: 'Unknown'}}, 'infantry'), null);
  assert.equal(currentTier({}, 'lancer'), null);
});

test('commit: only confirmed fields change; nonrespondents and unrelated fields are untouched', () => {
  const players = fixturePlayers();
  const data = {players, events: [{id: 'e'}], settings: {stateId: '3573'}};
  let d = toggleRespondent(emptyDraft(), KEY, 'fixture-0005');
  d = toggleRespondent(d, answerKey('lancer', 'FC8'), 'fixture-0005'); // same as current: not a change
  const review = buildReview(d, players);
  const out = applyTroopChanges(data, confirmedChanges(review, new Set()), '2026-12-09T10:00:00.000Z');
  assert.equal(out.applied.length, 1);
  const changed = out.data.players.find(p => p.id === 'fixture-0005');
  assert.equal(changed.troops.infantry, 'Helios FC8');
  assert.equal(changed.troops.lancer, 'FC8');
  assert.equal(changed.username, players[4].username);
  assert.equal(changed.troopTiersChangedAt, '2026-12-09T10:00:00.000Z');
  for (const p of out.data.players) if (p.id !== 'fixture-0005') assert.equal(p, players.find(x => x.id === p.id), 'same object: untouched');
  assert.equal(out.data.events, data.events);
  assert.ok(troopsVerified(out.data, out.applied));
  assert.ok(!troopsVerified(data, out.applied));
});

test('commit detects concurrent edits and missing players instead of overwriting', () => {
  const players = fixturePlayers();
  let d = toggleRespondent(emptyDraft(), KEY, 'fixture-0005');
  d = toggleRespondent(d, KEY, 'fixture-0006');
  d = toggleRespondent(d, KEY, 'fixture-0008');
  const changes = confirmedChanges(buildReview(d, players), new Set());
  // someone else changed 0005's infantry and removed 0008 after the review
  const latest = {players: players.filter(p => p.id !== 'fixture-0008').map(p => p.id === 'fixture-0005' ? {...p, troops: {...p.troops, infantry: 'FC8'}} : p)};
  const out = applyTroopChanges(latest, changes, 'now');
  assert.deepEqual(out.applied.map(c => c.id), ['fixture-0006']);
  assert.deepEqual(out.stale.map(c => [c.id, c.current]), [['fixture-0005', 'FC8']]);
  assert.deepEqual(out.missing.map(c => c.id), ['fixture-0008']);
  assert.equal(out.data.players.find(p => p.id === 'fixture-0005').troops.infantry, 'FC8', 'the other organiser keeps their change');
});

test('the whole 300-respondent poll applies without touching nonrespondents', () => {
  const players = fixturePlayers();
  let d = emptyDraft();
  for (const id of fixture.poll.answers[0].ids) d = toggleRespondent(d, KEY, id);
  const review = buildReview(d, players);
  assert.equal(review.changes.length, 300);
  const out = applyTroopChanges({players}, confirmedChanges(review, new Set()), 'now');
  assert.equal(out.applied.length, 300);
  const responded = new Set(fixture.poll.answers[0].ids);
  for (const p of out.data.players) {
    if (responded.has(p.id)) assert.equal(p.troops.infantry, 'Helios FC8');
    else assert.equal(p, players.find(x => x.id === p.id));
  }
});

test('undo and redo over answers', () => {
  let d = emptyDraft(), h = emptyHistory();
  const edit = fn => { h = pushHistory(h, d.answers); d = fn(d); };
  edit(x => toggleRespondent(x, KEY, 'a')); edit(x => toggleRespondent(x, KEY, 'b'));
  let step = undo(h, d.answers); h = step.history; d = {...d, answers: step.answers};
  assert.deepEqual(recordedIds(d, KEY), ['a']);
  step = redo(h, d.answers); h = step.history; d = {...d, answers: step.answers};
  assert.deepEqual(recordedIds(d, KEY), ['a', 'b']);
  assert.equal(redo(h, d.answers), null);
  edit(x => removeRespondent(x, KEY, 'a'));
  assert.equal(redo(h, d.answers), null, 'a new edit clears redo');
});

test('draft persists locally, survives a reload and tolerates corrupt or full storage', () => {
  const storage = memory();
  let d = toggleRespondent(emptyDraft(), KEY, 'fixture-0005'); d = setExpected(d, KEY, 3);
  assert.equal(writeTroopPollDraft({...d, tier: 'FC8'}, storage, () => '2026-12-09T09:00:00.000Z'), true);
  const back = readTroopPollDraft(storage);
  assert.equal(back.savedAt, '2026-12-09T09:00:00.000Z');
  assert.deepEqual(back.draft.answers[KEY], {ids: ['fixture-0005'], expected: 3});
  assert.equal(back.draft.tier, 'FC8');
  storage.setItem(TROOP_POLL_DRAFT_KEY, '{nope');
  assert.equal(readTroopPollDraft(storage), null);
  assert.equal(validDraft({draft: {answers: {'bogus|x': {ids: ['a']}, [KEY]: {ids: ['a', 'a', 5], expected: -3}}}}).draft.answers[KEY].ids.length, 1);
  assert.equal(writeTroopPollDraft(d, {setItem() { throw Error('quota'); }, removeItem() {}}), false);
  writeTroopPollDraft(emptyDraft(), storage);
  assert.equal(readTroopPollDraft(storage), null, 'an empty draft is removed');
});
