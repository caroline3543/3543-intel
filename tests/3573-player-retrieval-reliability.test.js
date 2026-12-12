import test from 'node:test';
import assert from 'node:assert/strict';
import handler, {retryControl} from '../roster-site/api/priority-roster-refresh.js';
import {sessionToken} from '../roster-site/server/access.js';
import {independentLookupEnabled} from '../roster-site/server/independentLookup.js';
import {PRIORITY_ALLIANCES} from '../src/services/state3573Alliances.js';

// Controlled fixtures for every failure the incident could plausibly involve.
// No test here contacts a real provider, database or spreadsheet.
const SECRET_VALUES = ['wos_fixture_secret_key', 'redis-fixture-token', 'supabase-fixture-anon-key', 'site-fixture-token'];
const ENV = {
  SESSION_SECRET: 's'.repeat(40), ACCESS_PASSWORD_HASH: 'salt:hash', VERCEL_ENV: 'production',
  WHITEOUTSTATS_API_KEY: SECRET_VALUES[0],
  KV_REST_API_URL: 'https://fixture.upstash.io', KV_REST_API_TOKEN: SECRET_VALUES[1],
  GAME_API_URL: 'https://fixture.supabase.co', GAME_API_PUBLIC_KEY: SECRET_VALUES[2], GAME_SITE_TOKEN: SECRET_VALUES[3],
};
const members = (tag, count = 2) => Array.from({length: count}, (_, i) =>
  ({chief_id: String(1000000 + PRIORITY_ALLIANCES.indexOf(tag) * 100 + i), nick_name: tag + ' player ' + i, kid: 3573, power: 1000 + i}));
const roster = (tag, count = 2, extra = {}) => ({
  ok: true, fresh: true, kid: 3573, tag, cached_at: new Date().toISOString(),
  alliance: {kid: 3573, abbr: tag, count}, members: members(tag, count), ...extra,
});
const usage = () => ({ok: true, daily: {limit: 5000, used: 20, remaining: 4980}, minute: {limit: 60, used: 2, remaining: 58}});

function harness(t, overrides = {}) {
  const previous = {};
  const settings = {...ENV, ...overrides.env};
  for (const key of new Set([...Object.keys(ENV), ...Object.keys(settings)])) previous[key] = process.env[key];
  for (const [key, value] of Object.entries(settings)) value === undefined ? delete process.env[key] : (process.env[key] = value);
  const calls = [], logs = [], sleeps = [];
  const state = {supabase: 'up', provider: tag => Response.json(roster(tag)), usage: () => Response.json(usage()), gate: null,
    redis: () => Response.json({result: 1}), ...overrides.state};
  const originalSleep = retryControl.sleep;
  retryControl.sleep = async ms => { sleeps.push(ms); };
  t.mock.method(console, 'log', (...args) => logs.push(args.join(' ')));
  t.mock.method(console, 'warn', (...args) => logs.push(args.join(' ')));
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const address = new URL(url);
    const record = {host: address.hostname, path: address.pathname, tag: address.pathname.split('/').at(-1), method: options.method ?? 'GET'};
    calls.push(record);
    if (address.hostname === 'fixture.upstash.io') return state.redis();
    if (address.hostname === 'fixture.supabase.co') {
      const body = JSON.parse(options.body ?? '{}');
      if (state.supabase === 'throw') throw new TypeError('fetch failed');
      if (state.supabase === '402') return new Response('{}', {status: 402});
      if (state.supabase === '503') return new Response('{}', {status: 503});
      if (body.operation === 'acquire') return Response.json({acquired: true});
      if (body.action === 'read') return Response.json({priorityApply: true});
      if (body.action === 'priority-roster-apply') {
        const tags = Object.keys(body.snapshots);
        return Response.json({succeeded: tags, unavailable: [], found: tags.length * 2, missing: 0, queued: 0});
      }
      return Response.json({});
    }
    if (/google|sheets/.test(address.hostname + address.pathname)) throw new TypeError('sheets must never be called');
    assert.equal(address.hostname, 'api.whiteoutstats.com', 'unexpected host ' + address.hostname);
    if (address.pathname === '/v1/usage') return state.usage();
    if (state.gate) await state.gate;
    return state.provider(record.tag, calls.filter(c => c.host === 'api.whiteoutstats.com' && c.tag === record.tag).length);
  });
  t.after(() => {
    retryControl.sleep = originalSleep;
    for (const [key, value] of Object.entries(previous)) value === undefined ? delete process.env[key] : (process.env[key] = value);
  });
  const headers = {host: 'example.test', origin: 'https://example.test', cookie: '__Host-caroline_access=' + sessionToken()};
  async function invoke(body = {}, requestHeaders = headers) {
    let status, payload; const responseHeaders = {};
    await handler({method: 'POST', headers: requestHeaders, body},
      {setHeader(k, v) { responseHeaders[k.toLowerCase()] = v; }, status(n) { status = n; return this; }, json(v) { payload = v; return this; }});
    return {status, body: payload, headers: responseHeaders};
  }
  const providerCalls = tag => calls.filter(c => c.host === 'api.whiteoutstats.com' && c.path !== '/v1/usage' && (!tag || c.tag === tag));
  return {calls, logs, sleeps, state, invoke, providerCalls};
}

test('production uses direct retrieval by default, with an explicit kill switch', () => {
  assert.equal(independentLookupEnabled({VERCEL_ENV: 'production'}), true);
  assert.equal(independentLookupEnabled({VERCEL_ENV: 'production', STATE_3573_DIRECT_LOOKUP_ENABLED: '1'}), true);
  assert.equal(independentLookupEnabled({VERCEL_ENV: 'production', STATE_3573_DIRECT_LOOKUP_ENABLED: '0'}), false);
  assert.equal(independentLookupEnabled({VERCEL_ENV: 'preview'}), false, 'preview stays opt-in');
  assert.equal(independentLookupEnabled({VERCEL_ENV: 'preview', INDEPENDENT_API_PREVIEW: '1'}), true);
  assert.equal(independentLookupEnabled({VERCEL_ENV: 'production', INDEPENDENT_API_PREVIEW: '1'}), true);
});

test('1. all services operational: retrieval verified and saved remotely', async t => {
  const h = harness(t);
  const result = await h.invoke({});
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.succeeded.sort(), [...PRIORITY_ALLIANCES].sort());
  assert.notEqual(result.body.persistence, 'pending');
  assert.equal(result.body.retrieval.remote, 'saved');
  assert.match(result.body.retrieval.correlationId, /^[0-9a-f-]{36}$/);
  assert.equal(result.headers['x-correlation-id'], result.body.retrieval.correlationId);
  assert.equal(result.body.retrieval.results.length, PRIORITY_ALLIANCES.length);
  assert.ok(result.body.retrieval.results.every(r => r.received === 2 && r.accepted === 2 && r.attempts === 1 && r.category === null));
});

for (const mode of ['402', '503', 'throw']) {
  test(`2. Supabase unavailable (${mode}): retrieval still succeeds and is reported as saved locally only`, async t => {
    const h = harness(t, {state: {supabase: mode}});
    const result = await h.invoke({});
    assert.equal(result.status, 200);
    assert.equal(result.body.persistence, 'pending');
    assert.equal(result.body.succeeded.length, PRIORITY_ALLIANCES.length);
    assert.equal(Object.keys(result.body.snapshots).length, PRIORITY_ALLIANCES.length);
    assert.equal(result.body.retrieval.remote, 'unavailable');
    assert.equal(h.providerCalls().length, PRIORITY_ALLIANCES.length);
  });
}

test('3/4. Google Sheets unavailable (alone and with Supabase): retrieval never touches Sheets', async t => {
  for (const supabase of ['up', 'throw']) {
    const h = harness(t, {state: {supabase}});
    const result = await h.invoke({});
    assert.equal(result.status, 200);
    assert.equal(result.body.succeeded.length, PRIORITY_ALLIANCES.length);
    assert.ok(h.calls.every(c => !/google|sheet/i.test(c.host + c.path)));
  }
});

test('5. provider rejects authentication: never a 401/403 to the browser, classified, nothing merged', async t => {
  for (const where of ['roster', 'usage']) {
    const rejected = () => new Response('{"error":"bad key"}', {status: 401});
    const h = harness(t, where === 'roster' ? {state: {provider: rejected}} : {state: {usage: rejected}});
    const result = await h.invoke({});
    assert.equal(result.status, 502, where);
    assert.equal(result.body.category, 'auth_rejected', where);
    assert.equal(result.body.snapshots, undefined);
    assert.ok(h.sleeps.length === 0, 'authentication failures are never retried');
    assert.ok(result.body.retrieval.results.every(r => r.category === 'auth_rejected'));
  }
});

test('6. provider rate limit honours a short Retry-After once, and reports a long one', async t => {
  let first = true;
  const h = harness(t, {state: {provider: tag => {
    if (tag === 'ARC' && first) { first = false; return new Response('{}', {status: 429, headers: {'Retry-After': '2'}}); }
    return Response.json(roster(tag));
  }}});
  const ok = await h.invoke({tags: ['ARC']});
  assert.equal(ok.status, 200);
  assert.deepEqual(h.sleeps, [2000]);
  assert.equal(ok.body.retrieval.results[0].attempts, 2);

  const long = harness(t, {state: {provider: () => new Response('{}', {status: 429, headers: {'Retry-After': '120'}})}});
  const limited = await long.invoke({tags: ['ARC']});
  assert.equal(limited.status, 429);
  assert.equal(limited.body.category, 'rate_limited');
  assert.equal(limited.body.retrieval.results[0].retryAfterMs, 120000);
  assert.equal(long.sleeps.length, 0, 'a long Retry-After is reported, not slept through');
  assert.equal(long.providerCalls('ARC').length, 1);
});

test('7. provider timeout: one bounded retry, then a categorised failure', async t => {
  const timeout = () => { throw new DOMException('Timed out', 'TimeoutError'); };
  const flaky = harness(t, {state: {provider: (tag, n) => n === 1 ? timeout() : Response.json(roster(tag))}});
  assert.equal((await flaky.invoke({tags: ['ARC']})).status, 200);
  const dead = harness(t, {state: {provider: timeout}});
  const result = await dead.invoke({tags: ['ARC']});
  assert.equal(result.status, 502);
  assert.equal(result.body.category, 'timeout');
  assert.equal(dead.providerCalls('ARC').length, 2, 'exactly one retry');
});

test('8. malformed provider responses are rejected without merging', async t => {
  const html = harness(t, {state: {provider: () => new Response('<html><body>Bad gateway</body></html>', {status: 200, headers: {'content-type': 'text/html'}})}});
  const a = await html.invoke({tags: ['ARC']});
  assert.equal(a.status, 502);
  assert.equal(a.body.category, 'unexpected_response');
  assert.equal(a.body.snapshots, undefined);
  const array = harness(t, {state: {provider: () => Response.json([1, 2, 3])}});
  assert.equal((await array.invoke({tags: ['ARC']})).body.category, 'schema_changed');
  const incomplete = harness(t, {state: {provider: tag => Response.json(roster(tag, 3, {members: members(tag, 2)}))}});
  const c = await incomplete.invoke({tags: ['ARC']});
  assert.equal(c.status, 502);
  assert.equal(c.body.category, 'unverified');
});

test('9. empty roster is never authoritative', async t => {
  const h = harness(t, {state: {provider: tag => Response.json(roster(tag, 0))}});
  const result = await h.invoke({tags: ['ARC']});
  assert.equal(result.status, 502);
  assert.equal(result.body.category, 'empty_roster');
  assert.equal(result.body.snapshots, undefined);
  assert.equal(result.body.retrieval.results[0].received, 0);
  assert.equal(result.body.retrieval.results[0].accepted, 0);
});

test('10. partial success: good alliances update, failed ones are named with a reason', async t => {
  const h = harness(t, {state: {supabase: 'throw', provider: tag =>
    ['WAR', 'LUN'].includes(tag) ? new Response('{}', {status: 503}) : Response.json(roster(tag))}});
  const result = await h.invoke({});
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.succeeded.sort(), ['ARC', 'BAD', 'HOT']);
  assert.deepEqual(result.body.unavailable.sort(), ['LUN', 'WAR']);
  assert.deepEqual(Object.keys(result.body.snapshots).sort(), ['ARC', 'BAD', 'HOT']);
  const failed = result.body.retrieval.results.filter(r => r.category);
  assert.deepEqual(failed.map(r => [r.tag, r.category, r.providerStatus]).sort(), [['LUN', 'server_error', 503], ['WAR', 'server_error', 503]]);
});

test('11. duplicate refresh attempts are refused while one is running', async t => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const h = harness(t, {state: {gate, supabase: 'throw'}});
  const first = h.invoke({tags: ['ARC']});
  await new Promise(resolve => setImmediate(resolve));
  const second = await h.invoke({tags: ['ARC']});
  assert.equal(second.status, 423);
  assert.equal(second.body.category, 'busy');
  release();
  assert.equal((await first).status, 200);
  assert.equal(h.providerCalls('ARC').length, 1, 'one provider call, not two');
  assert.equal((await h.invoke({tags: ['ARC']})).status, 200, 'the guard is released afterwards');
});

test('14. recovery after the provider is restored', async t => {
  let down = true;
  const h = harness(t, {state: {supabase: 'throw', provider: tag => down ? new Response('{}', {status: 503}) : Response.json(roster(tag))}});
  const failed = await h.invoke({tags: ['ARC']});
  assert.equal(failed.status, 502);
  assert.equal(failed.body.snapshots, undefined);
  down = false;
  const recovered = await h.invoke({tags: ['ARC']});
  assert.equal(recovered.status, 200);
  assert.deepEqual(recovered.body.succeeded, ['ARC']);
});

test('credit guard denial is categorised and spends no provider roster credit', async t => {
  const paused = harness(t, {state: {redis: () => Response.json({result: 0})}});
  const a = await paused.invoke({tags: ['ARC']});
  assert.equal(a.status, 429);
  assert.equal(a.body.category, 'budget_paused');
  assert.equal(paused.providerCalls().length, 0);
  const broken = harness(t, {state: {redis: () => new Response('nope', {status: 500})}});
  const b = await broken.invoke({tags: ['ARC']});
  assert.equal(b.status, 503);
  assert.equal(b.body.category, 'budget_unavailable');
});

test('20. diagnostics and responses never expose secrets; signed-out and cross-origin requests are refused', async t => {
  const h = harness(t, {state: {supabase: '503'}});
  const result = await h.invoke({});
  const bad = harness(t, {state: {provider: () => new Response('{}', {status: 401})}});
  const failure = await bad.invoke({});
  const everything = JSON.stringify([result, failure]) + h.logs.join('\n') + bad.logs.join('\n');
  for (const secret of SECRET_VALUES) assert.equal(everything.includes(secret), false, 'leaked a secret value');
  assert.doesNotMatch(everything, /Bearer|apikey|x-caroline-site-key/i);
  assert.ok(h.logs.some(line => line.includes('"event":"player_refresh_alliance"')), 'structured events are logged');
  assert.ok(h.logs.some(line => line.includes('"event":"player_refresh_summary"')));
  const outsider = harness(t);
  const before = outsider.calls.length;
  assert.equal((await outsider.invoke({}, {...outsider.headers ?? {}, host: 'example.test', origin: 'https://example.test', cookie: ''})).status, 401);
  assert.equal((await outsider.invoke({}, {host: 'example.test', origin: 'https://evil.test', cookie: '__Host-caroline_access=' + sessionToken()})).status, 403);
  assert.equal(outsider.calls.length, before, 'no provider or storage call before authorisation');
});

test('rejectionDetail reports only fixed flags and cache age, never provider text', async () => {
  const {rejectionDetail,diagnosticEvent}=await import('../roster-site/server/retrievalDiagnostics.js');
  const now=Date.parse('2026-12-12T00:00:00Z');
  const detail=rejectionDetail({ok:true,fresh:false,cached_at:'2026-12-11T00:00:00Z',members:[{name:'Secret'}]},now);
  assert.deepEqual(detail,{freshFlag:'false',okFlag:'true',completeFlag:'missing',cachedAgeMin:1440});
  assert.equal(JSON.stringify(diagnosticEvent({...detail,members:[{name:'Secret'}]})).includes('Secret'),false);
  assert.deepEqual(rejectionDetail(null,now),{freshFlag:'missing',okFlag:'missing',completeFlag:'missing'});
});
