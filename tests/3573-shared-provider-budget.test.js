import test from 'node:test';
import assert from 'node:assert/strict';
import {reserveSharedProviderCredits} from '../src/services/sharedProviderBudget.js';
const env={KV_REST_API_URL:'https://test.upstash.io',KV_REST_API_TOKEN:'test'};
test('shared reservation uses weighted credits and identical account keys for both callers',async()=>{
 const commands=[];
 const fetcher=async(url,opts)=>{commands.push(JSON.parse(opts.body));return new Response('{"result":1}');};
 await Promise.all([2,20].map(credits=>reserveSharedProviderCredits({env,credits,fetcher,now:86400000})));
 assert.deepEqual(commands.map(c=>c.slice(2)),[[2,'3573:account:day:1','3573:account:minute:1440',2],[2,'3573:account:day:1','3573:account:minute:1440',20]]);
});
test('denied, malformed and unavailable reservations fail closed',async()=>{
 const call=(fetcher,credits=1)=>reserveSharedProviderCredits({env,credits,fetcher});
 assert.equal(await call(async()=>new Response('{"result":0}')),false);
 await assert.rejects(call(async()=>new Response('{"result":null}')));
 await assert.rejects(call(async()=>new Response('{}',{status:503})));
 await assert.rejects(call(async()=>{throw Error('offline')}));
 for(const n of [0,51,1.5,NaN])await assert.rejects(call(()=>assert.fail('unexpected network request'),n));
});
