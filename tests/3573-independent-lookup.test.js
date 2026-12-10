import test from 'node:test';
import assert from 'node:assert/strict';
import {independentLookup,independentLookupPath} from '../roster-site/server/independentLookup.js';
const env={WHITEOUTSTATS_API_KEY:'wos_test'};
const input={action:'alliance',state:3573,tag:'ARC',wait:25};
test('direct retrieval needs no Supabase and reserves before fetching roster',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{calls.push(url);assert.equal(options.redirect,'error');return new Response(JSON.stringify(url.endsWith('/usage')?{ok:true}:{fresh:true,members:[]}));};
 const result=await independentLookup(input,{env,shared:async()=>true,probe:async()=>true,fetcher,reserve:async()=>{calls.push('reserve');return true;}});
 assert.equal(result.status,200);
 assert.deepEqual(calls,['https://api.whiteoutstats.com/v1/usage','reserve','https://api.whiteoutstats.com/v1/alliances/3573/ARC?include=info,roster&wait=25']);
});
test('budget denial and protection failure stop upstream retrieval',async()=>{
 for(const [reserve,status] of [[async()=>false,429],[async()=>{throw Error('offline')},503]]){
  let calls=0;
  const result=await independentLookup(input,{env,shared:async()=>true,probe:async()=>true,reserve,fetcher:async()=>{calls++;return new Response('{}')}});
  assert.equal(result.status,status);assert.equal(calls,1);
 }
});
test('invalid routes and mismatched player identity are rejected',async()=>{
 assert.equal(independentLookupPath({...input,tag:'../usage'}),null);
 assert.equal(independentLookupPath({action:'player_details',state:0,fid:'1234'}),null);
 assert.equal(independentLookupPath({action:'player_details',state:3581,fid:'1234'}),'/players/1234?include=base,heroes,ranks,chief_gear','approved: details are available for any state');
 assert.equal(independentLookupPath({action:'player_details',state:3581,fid:'12'}),null);
 assert.equal(independentLookupPath({action:'rankings',state:3573,board:'kills',limit:100}),'/states/3573/ranks?board=kills&limit=100');
 const result=await independentLookup({action:'player_details',state:3573,fid:'1234'},{env,shared:async()=>true,probe:async()=>true,reserve:async()=>true,fetcher:async()=>new Response(JSON.stringify({player:{kid:3573,fid:'5678'}}))});
 assert.equal(result.status,502);
});

test('probe denial prevents all provider calls',async()=>{
 const result=await independentLookup(input,{env,shared:async()=>true,probe:async()=>false,fetcher:()=>assert.fail('provider contacted')});
 assert.equal(result.status,429);
});

test('shared account denial prevents provider calls',async()=>{
 const result=await independentLookup(input,{env,probe:async()=>true,shared:async()=>false,fetcher:()=>assert.fail('provider contacted')});
 assert.equal(result.status,429);
});

test('provider timeout consumes the booked request and returns no fresh data',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{
  calls.push(url);
  assert.ok(options.signal instanceof AbortSignal);
  if(url.endsWith('/usage'))return Response.json({ok:true});
  throw new DOMException('Timed out','TimeoutError');
 };
 const result=await independentLookup(input,{env,shared:async()=>true,probe:async()=>true,fetcher,reserve:async()=>true});
 assert.equal(result.status,502);
 assert.equal('data' in result.data,false);
 assert.equal(calls.length,2,'the timed-out roster call is not retried');
});
