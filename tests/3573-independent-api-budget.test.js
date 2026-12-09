import test from 'node:test';
import assert from 'node:assert/strict';
import {reserveIndependentCredit} from '../roster-site/server/independentApiBudget.js';
const env={KV_REST_API_URL:'https://test.upstash.io',KV_REST_API_TOKEN:'test'};
const usage={ok:true,daily:{limit:5000,used:20,remaining:4980},minute:{limit:60,used:2,remaining:58}};
test('Redis reservation sends one atomic command with verified usage and shared buckets',async()=>{
 const fetcher=async(url,opts)=>{
  assert.equal(url,env.KV_REST_API_URL);
  const command=JSON.parse(opts.body);
  assert.equal(command[0],'EVAL');
  assert.equal(command[2],4);
  assert.deepEqual(command.slice(3),['3573:site:1','3573:provider:day:1','3573:provider:minute:1440','3573:site:hour:24',20,2]);
  return new Response(JSON.stringify({result:1}));
 };
 assert.equal(await reserveIndependentCredit({usage,env,fetcher,now:86400000}),true);
});
test('denial and invalid responses never grant credit',async()=>{
 const call=fetcher=>reserveIndependentCredit({usage,env,fetcher});
 assert.equal(await call(async()=>new Response('{"result":0}')),false);
 await assert.rejects(call(async()=>new Response('{"result":null}')));
 await assert.rejects(call(async()=>new Response('{}',{status:503})));
 await assert.rejects(reserveIndependentCredit({usage:{},env,fetcher:()=>assert.fail('unexpected request')}));
 await assert.rejects(reserveIndependentCredit({usage,env:{...env,KV_REST_API_URL:'https://other.example'},fetcher:()=>assert.fail('unexpected request')}));
});
