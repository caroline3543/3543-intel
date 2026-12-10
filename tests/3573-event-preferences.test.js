import test from 'node:test';
import assert from 'node:assert/strict';
import {DEVICE_SCOPE, readEventPrefs, resolveAlliance, saveEventPrefs, shouldShowAllianceHint} from '../src/services/eventPreferences.js';

const memory = () => { const map = new Map(); return {getItem:key => map.has(key) ? map.get(key) : null, setItem:(key, value) => map.set(key, String(value)), removeItem:key => map.delete(key), map}; };

test('each organiser has an independent alliance preference on a shared device', () => {
  const storage = memory();
  saveEventPrefs(storage, 'leaderb', {alliance:'HOT'});
  saveEventPrefs(storage, 'leaderd', {alliance:'BAD'});
  assert.equal(readEventPrefs(storage, 'leaderb').alliance, 'HOT');
  assert.equal(readEventPrefs(storage, 'leaderd').alliance, 'BAD');
  assert.equal(readEventPrefs(storage, 'leadera').alliance, '', 'the state coordinator is unaffected');
  saveEventPrefs(storage, 'leaderb', {alliance:'ARC'});
  assert.equal(readEventPrefs(storage, 'leaderd').alliance, 'BAD');
});

test('preferences survive a reload and keep the hint dismissed', () => {
  const storage = memory();
  assert.equal(shouldShowAllianceHint(readEventPrefs(storage, 'x1')), true);
  saveEventPrefs(storage, 'x1', {alliance:'HOT', hintDismissed:true});
  const reloaded = readEventPrefs(storage, 'x1');
  assert.deepEqual(reloaded, {alliance:'HOT', hintDismissed:true});
  assert.equal(shouldShowAllianceHint(reloaded), false);
});

test('the hint shows once and stops when dismissed or when an alliance is chosen', () => {
  assert.equal(shouldShowAllianceHint({alliance:'', hintDismissed:false}), true);
  assert.equal(shouldShowAllianceHint({alliance:'', hintDismissed:true}), false);
  assert.equal(shouldShowAllianceHint({alliance:'HOT', hintDismissed:false}), false);
});

test('the device-wide legacy filter is adopted by the device scope only', () => {
  const storage = memory();
  storage.setItem('caroline3573-events-alliance', 'RKG');
  assert.equal(readEventPrefs(storage, DEVICE_SCOPE).alliance, 'BAD', 'a renamed alliance maps to its current tag');
  assert.equal(readEventPrefs(storage, 'leaderb').alliance, '', 'a named organiser never inherits it');
});

test('an unavailable remembered alliance falls back to All alliances with an explanation', () => {
  assert.deepEqual(resolveAlliance('HOT', ['ARC', 'HOT']), {alliance:'HOT', notice:''});
  const result = resolveAlliance('ZZZ', ['ARC', 'HOT']);
  assert.equal(result.alliance, '');
  assert.match(result.notice, /ZZZ is no longer available/);
  assert.deepEqual(resolveAlliance('RKG', ['ARC', 'BAD']), {alliance:'BAD', notice:''});
});

test('storage failures never break the screen and are reported', () => {
  const broken = {getItem() { throw Error('blocked'); }, setItem() { throw Error('full'); }};
  assert.deepEqual(readEventPrefs(broken, 'x1'), {alliance:'', hintDismissed:false});
  assert.equal(saveEventPrefs(broken, 'x1', {alliance:'HOT'}).stored, false);
});
