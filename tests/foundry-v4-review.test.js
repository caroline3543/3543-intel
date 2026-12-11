import test from 'node:test';
import assert from 'node:assert/strict';
import {addPerformance, removePerformance, addGroup, validateGroup, addNote, undo, canUndo, mergeReviews, sanitiseDraft, empty, CATEGORIES, HISTORY_LIMIT, removeGroup} from '../src/services/foundryV4/review.js';
import {generateMessages, copyAllText} from '../src/services/foundryV4/battlePlan.js';

test('bulk: several players and categories in one save, one entry each', () => {
  const {review, added} = addPerformance(empty(), {players:['a', 'b', 'c'], categories:['Gathering', 'Looting'], by:'Org1', at:'t1', id:'1'});
  assert.equal(added, 6); assert.equal(Object.keys(review.performance).length, 6);
});
test('two organisers recording the same thing dedupe with provenance', () => {
  let {review} = addPerformance(empty(), {players:['a'], categories:['Gathering'], by:'Org1', at:'t1', id:'1'});
  const second = addPerformance(review, {players:['a'], categories:['Gathering'], by:'Org2', at:'t2', id:'2'});
  assert.equal(second.merged, 1); assert.equal(Object.keys(second.review.performance).length, 1);
  assert.deepEqual(second.review.performance['a|Gathering'].by.map(e => e.by), ['Org1', 'Org2']);
  assert.equal(addPerformance(second.review, {players:['a'], categories:['Gathering'], by:'Org2', id:'3'}).added, 0);
});
test('unknown categories are ignored; empty selections save nothing', () => {
  assert.equal(addPerformance(empty(), {players:['a'], categories:['Made up']}).added, 0);
  assert.equal(addPerformance(empty(), {players:[], categories:['Gathering']}).added, 0);
  assert.equal(CATEGORIES.length, 8);
});
test('undo restores the previous state, repeatedly', () => {
  let r = addPerformance(empty(), {players:['a'], categories:['Looting'], id:'1'}).review;
  r = addNote(r, {text:'Boiler held well', id:'n1'});
  assert.ok(canUndo(r));
  r = undo(r).review; assert.equal(r.notes.length, 0);
  r = undo(r).review; assert.equal(Object.keys(r.performance).length, 0); assert.equal(canUndo(r), false);
});
test('edit/remove performance entries', () => {
  const r = addPerformance(empty(), {players:['a', 'b'], categories:['Burning'], id:'1'}).review;
  assert.equal(Object.keys(removePerformance(r, ['a|Burning']).performance).join(), 'b|Burning');
});
test('coordination groups need two players and a context; pairs are never inferred', () => {
  assert.match(validateGroup({players:['a'], context:'x'}), /two players/);
  assert.match(validateGroup({players:['a', 'b'], context:' '}), /what the group did/);
  assert.match(addGroup(empty(), {players:['a', 'a'], context:'x'}).error, /two players/);
  const {review} = addGroup(empty(), {players:['b', 'a', 'c'], context:'Held Prototype together', notes:'Called by voice', id:'g1'});
  assert.deepEqual(review.coordination[0].players, ['a', 'b', 'c']);
  assert.equal(removeGroup(review, 'g1').coordination.length, 0);
  assert.equal(addPerformance(empty(), {players:['a', 'b'], categories:['Communication'], id:'x'}).review.coordination.length, 0);
});
test('history is bounded', () => {
  let r = empty();
  for (let i = 0; i < HISTORY_LIMIT + 10; i++) r = addNote(r, {text:'n' + i, id:'n' + i});
  assert.equal(r.history.length, HISTORY_LIMIT);
});
test('merging two organisers keeps both sets and combines provenance', () => {
  const a = addPerformance(empty(), {players:['a'], categories:['Gathering'], by:'O1', id:'1'}).review;
  const b = addPerformance(empty(), {players:['a', 'b'], categories:['Gathering'], by:'O2', id:'2'}).review;
  const m = mergeReviews(a, b);
  assert.equal(Object.keys(m.performance).length, 2); assert.equal(m.performance['a|Gathering'].by.length, 2);
});
test('drafts are sanitised', () => {
  assert.deepEqual(sanitiseDraft({players:[1, 'b'], categories:['Gathering', 'zz'], note:5}), {players:['1', 'b'], categories:['Gathering'], note:''});
  assert.deepEqual(sanitiseDraft(null), {players:[], categories:[], note:''});
});
test('review data is private: never present in generated player messages', () => {
  const secret = 'SECRET-ORGANISER-NOTE';
  const review = addNote(addPerformance(empty(), {players:['a'], categories:['Gathering'], id:'1'}).review, {text:secret, id:'n'});
  const plan = {teamCount:4, teams:{a:'Blue'}, assignments:{}, v4:{review, strategy:null}};
  const all = generateMessages(plan, {names:{a:'Ana'}}).map(m => m.text).join('\n') + copyAllText(generateMessages(plan, {names:{a:'Ana'}}));
  assert.ok(!all.includes(secret) && !all.includes('Gathering'));
});
