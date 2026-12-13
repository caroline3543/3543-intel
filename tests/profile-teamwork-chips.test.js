import test from 'node:test';
import assert from 'node:assert/strict';
import {normaliseRallyPreferences} from '../src/services/talTeamPreferences.js';
import {links, change, components} from '../src/services/relationships.js';

// teamworkChange lives in a JSX module; the same rule is checked here through the normaliser it uses.
const apply = (prefs, id, key, value) => {
  const values = {...prefs.players?.[id]}; if (value === undefined) delete values[key]; else values[key] = value;
  return {...prefs, ...normaliseRallyPreferences({...prefs, players: {...prefs.players, [id]: values}})};
};

test('unassessed traits stay Unknown and other stored fields survive a chip change', () => {
  const prefs = {players: {a: {voice: true}}, pairs: [['a', 'b']], rules: {}, drafts: {keep: 1}, libraries: {x: 1}};
  const next = apply(prefs, 'a', 'reliable', false);
  assert.equal(next.players.a.reliable, false);
  assert.equal(next.players.a.strategy, undefined, 'never assessed is not No');
  assert.deepEqual(next.drafts, {keep: 1});
  assert.deepEqual(next.libraries, {x: 1});
  const cleared = apply(next, 'a', 'voice', undefined);
  assert.equal(cleared.players.a.voice, undefined, 'Unknown clears the stored value');
  assert.deepEqual(cleared.pairs, [['a', 'b']]);
});

test('relationships stay reciprocal and contradictory mandatory rules are refused', () => {
  let prefs = change({}, 'a', ['b'], 'together');
  assert.ok(links(prefs).some(([x, y, t]) => [x, y].sort().join() === 'a,b' && t === 'together'));
  prefs = change(prefs, 'b', ['c'], 'together');
  assert.equal(change(prefs, 'a', ['c'], 'apart'), null, 'a must stay with c through b');
  assert.equal(components(['a', 'b', 'c'], prefs).contradiction, false);
});
