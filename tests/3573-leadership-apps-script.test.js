import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import {leadershipAppsScriptConfig, readAppsScriptDirectories} from '../roster-site/server/leadershipAppsScript.js';

const secret = 'ab'.repeat(32);
const config = leadershipAppsScriptConfig({
  LEADERSHIP_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/example/exec',
  LEADERSHIP_SYNC_SECRET: secret,
});

test('Vercel signs the exact operation and fetches the redirected response without forwarding the signature', async () => {
  let calls = 0;
  const grids = Array.from({length: 6}, () => []);
  assert.deepEqual(await readAppsScriptDirectories(config, async (url, options) => {
    if (++calls === 1) {
      const {operation, at, nonce, signature} = JSON.parse(options.body);
      assert.equal(operation, 'read-directories');
      assert.equal(signature, createHmac('sha256', secret).update(JSON.stringify([operation, at, nonce])).digest('hex'));
      return new Response(null, {status: 302, headers: {location: 'https://script.googleusercontent.com/macros/echo'}});
    }
    assert.equal(url.origin, 'https://script.googleusercontent.com');
    assert.equal(options.body, undefined);
    return Response.json({grids});
  }), grids);
  assert.equal(calls, 2);
  await assert.rejects(readAppsScriptDirectories(config, async () => new Response(null, {
    status: 302, headers: {location: 'https://example.org/'},
  })), /Unexpected/);
});

test('Apps Script rejects invalid signatures, stale requests and replay before reaching Sheets', () => {
  const properties = new Map([['LEADERSHIP_SYNC_SECRET', secret], ['LEADERSHIP_WORKBOOK_ID', 'isolated']]);
  let calls = 0;
  const context = vm.createContext({
    ContentService: {MimeType: {JSON: 'json'}, createTextOutput: output => ({setMimeType: () => JSON.parse(output)})},
    PropertiesService: {getScriptProperties: () => ({
      getProperty: key => properties.get(key), setProperty: (key, value) => properties.set(key, value),
    })},
    Utilities: {computeHmacSha256Signature: (message, key) => [...createHmac('sha256', key).update(message).digest()]},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => {}})},
    Sheets: {Spreadsheets: {Values: {batchGet(id, options) {
      calls++;
      assert.equal(id, 'isolated');
      assert.equal(options.ranges.length, 6);
      assert.equal(options.valueRenderOption, 'FORMULA');
      return {valueRanges: Array.from({length: 6}, () => ({values: []}))};
    }}}},
  });
  vm.runInContext(readFileSync(new URL('../roster-site/apps-script/Code.gs', import.meta.url), 'utf8'), context);
  const make = (at, nonce = 'f'.repeat(32), operation = 'read-directories') => ({
    operation, at, nonce, signature: createHmac('sha256', secret).update(JSON.stringify([operation, at, nonce])).digest('hex'),
  });
  const send = body => context.doPost({postData: {contents: JSON.stringify(body)}});
  assert.equal(send({...make(Date.now()), signature: 'a'.repeat(64)}).error, 'denied');
  assert.equal(send(make(Date.now() - 70000)).error, 'denied');
  assert.equal(send(make(Date.now(), 'f'.repeat(32), 'write')).error, 'denied');
  assert.equal(calls, 0);
  const request = make(Date.now());
  assert.equal(send(request).grids.length, 6);
  assert.equal(send(request).error, 'denied');
  assert.equal(calls, 1);
});
