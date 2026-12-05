import test from 'node:test';
import assert from 'node:assert/strict';
import {accessContext, cookie, sessionToken} from '../roster-site/server/access.js';
import handler from '../roster-site/api/session.js';
import {findProfilePlayers, readProfileDraft, writeProfileDraft} from '../roster-site/src/organiserProfile.js';

test('profile search uses stable IDs and keeps the current roster identity', () => {
  const players = [
    {id: 'first', fid: '35730001', username: 'Nova 3573', allianceTag: 'HOT'},
    {id: 'second', fid: '35730002', username: 'ノヴァ', allianceTag: 'ARC'},
  ];
  assert.equal(findProfilePlayers(players, '35730002')[0].id, 'second');
  assert.equal(findProfilePlayers(players, 'ＮＯＶＡ')[0].id, 'first');
  const changed = [{...players[1], username: 'Luna', allianceTag: 'WAR'}];
  assert.deepEqual(findProfilePlayers(changed, '35730002'), changed);
  assert.deepEqual(findProfilePlayers(changed, 'ノヴァ'), []);
});

test('local profile drafts are scoped, verified and fail closed on storage errors', () => {
  const rows = new Map();
  const storage = {getItem: key => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, value), removeItem: key => rows.delete(key)};
  const draft = {base: {name: 'Leader', playerId: null}, next: {name: 'Leader', playerId: 'permanent-id'}};
  assert.equal(writeProfileDraft(storage, 'session-a', draft), true);
  assert.deepEqual(readProfileDraft(storage, 'session-a'), draft);
  assert.equal(readProfileDraft(storage, 'session-b'), null);
  assert.equal(writeProfileDraft({}, 'session-a', draft), false);
  assert.equal(writeProfileDraft(storage, null, draft), false);
  assert.equal(writeProfileDraft(storage, 'session-a', null), true);
  assert.equal(readProfileDraft(storage, 'session-a'), null);
});

test('real profile endpoint checks expected identity and preserves permissions and the organiser principal', async t => {
  const env = {SESSION_SECRET: 'test-only-organiser-session-credential-1234', ACCESS_PASSWORD_HASH: 'test:hash',
    GAME_API_URL: 'https://fixture.invalid', GAME_API_PUBLIC_KEY: 'test', GAME_SITE_TOKEN: 'test', VERCEL_ENV: 'production'};
  const prior = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {for (const [key, value] of Object.entries(prior)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }});
  let unavailable = true;
  const upstream = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.role, 'leader');
    assert.equal(body.workspaceId, '3573-leaders');
    return unavailable ? Response.json({}, {status: 503}) :
      Response.json({data: {players: [{id: 'r5-id', allianceRank: 'R5'}]}});
  });
  const token = sessionToken(env, Date.now(), false, 'Caroline');
  const headers = {origin: 'https://fixture.invalid', host: 'fixture.invalid', cookie: cookie(token)};
  const initial = accessContext({headers}, env);
  async function patch(fields, requestHeaders = headers) {
    return handler({method: 'PATCH', headers: requestHeaders, body: fields}, {
      setHeader(key, value) {if (key === 'Set-Cookie') this.cookie = value;},
      status(code) {this.code = code; return this;}, json(data) {return {code: this.code, data, cookie: this.cookie};},
    });
  }
  const change = {name: 'New name', playerId: 'r5-id', expected: {name: 'Caroline', playerId: null, principal: initial.actor}};
  assert.equal((await patch(change, {...headers, cookie: ''})).code, 401);
  assert.equal((await patch(change, {...headers, origin: 'https://other.invalid'})).code, 403);
  assert.equal((await patch({...change, expected: {name: 'Stale', playerId: null}})).code, 409);
  const replacementSession = cookie(sessionToken(env, Date.now(), false, 'Caroline'));
  assert.equal((await patch(change, {...headers, cookie: replacementSession})).code, 409);
  assert.equal(upstream.mock.callCount(), 0);
  assert.equal((await patch(change)).code, 503);
  const nameOnly = await patch({name: 'Display only', playerId: null, expected: change.expected});
  assert.equal(nameOnly.data.playerId, null);
  assert.equal(upstream.mock.callCount(), 1);
  unavailable = false;
  assert.equal((await patch({...change, playerId: 'unknown-player'})).code, 404);
  const saved = await patch({...change, role: 'admin'});
  assert.equal(saved.code, 200);
  const updated = accessContext({headers: {cookie: saved.cookie}}, env);
  assert.equal(updated.role, initial.role);
  assert.equal(updated.workspaceId, initial.workspaceId);
  assert.equal(updated.actor, initial.actor);
  assert.equal(updated.playerId, 'r5-id');
  assert.equal(updated.organiser, 'New name');
  const unlink = await patch({name: 'New name', playerId: null, expected: {name: 'New name', playerId: 'r5-id'}},
    {...headers, cookie: saved.cookie});
  assert.equal(unlink.data.playerId, null);
  assert.equal(upstream.mock.callCount(), 3);
});
