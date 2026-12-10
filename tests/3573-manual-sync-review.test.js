import assert from 'node:assert/strict';
import test from 'node:test';
import {reviewManualSync, planApprovedManualSync} from '../roster-site/shared/manualSyncReview.js';

const rows = record => new Map([['10001', record]]);
const fields = ['infantry', 'languages'];

test('combines independent app and spreadsheet field changes', () => {
  const base = rows({infantry: 'FC5', languages: ['English']});
  const local = rows({infantry: 'Helios', languages: ['English']});
  const shared = rows({infantry: 'FC5', languages: ['English', 'Arabic']});
  const review = reviewManualSync(base, local, shared, fields);
  const plan = planApprovedManualSync([
    {entry: review[0], choice: 'local'}, {entry: review[1], choice: 'shared'}
  ], review);
  assert.deepEqual(plan.outgoing, [
    {recordId: '10001', field: 'infantry', expected: 'FC5', value: 'Helios'}
  ]);
  assert.deepEqual(plan.incoming, [
    {recordId: '10001', field: 'languages', expected: ['English'], value: ['English', 'Arabic']}
  ]);
});

test('stale approvals and deferred conflicts leave unrelated approvals usable', () => {
  const base = rows({infantry: 'FC5', languages: ['English']});
  const local = rows({infantry: 'Helios', languages: ['English']});
  const review = reviewManualSync(base, local, rows({infantry: 'FC5', languages: null}), fields);
  const fresh = reviewManualSync(base, local, rows({infantry: 'FC8', languages: null}), fields);
  const approvals = [{entry: review[0], choice: 'local'}, {entry: review[1], choice: 'shared'}];
  const plan = planApprovedManualSync(approvals, fresh);
  assert.deepEqual(plan.stale, [review[0]]);
  assert.equal(plan.outgoing.length, 0);
  assert.equal(plan.incoming[0].value, null);
  const deferred = planApprovedManualSync([{entry: fresh[0], choice: 'skip'}, approvals[1]], fresh);
  assert.deepEqual(deferred.deferred, [fresh[0]]);
  assert.equal(deferred.incoming.length, 1);
});

test('treats unbased differences as conflicts and missing rows or cells as absent', () => {
  const local = rows({infantry: 'Helios', languages: ['English']});
  assert.deepEqual(reviewManualSync(new Map(), local, new Map(), fields), []);
  const review = reviewManualSync(new Map(), local, rows({infantry: null}), fields);
  assert.equal(review.length, 1);
  assert.equal(review[0].kind, 'conflict');
  assert.equal(review[0].baseKnown, false);
});
