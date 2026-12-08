import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../roster-site/api/priority-roster-refresh.js';
import {sessionToken} from '../roster-site/server/access.js';
import {preparePriorityRefresh} from '../roster-site/server/priorityRosterRefresh.js';
import {membershipAction} from '../roster-site/src/components/workspaceState.js';
import {PRIORITY_ALLIANCES} from '../src/services/state3573Alliances.js';

test('verified provider roster survives storage 402, but provider 402 never becomes success',async()=>{
 const oldFetch=globalThis.fetch, oldEnv={...process.env};
 const tag=PRIORITY_ALLIANCES[0], at=new Date().toISOString();
 Object.assign(process.env,{SESSION_SECRET:'s'.repeat(40),ACCESS_PASSWORD_HASH:'salt:hash',GAME_API_URL:'https://example.supabase.co',GAME_API_PUBLIC_KEY:'test',GAME_SITE_TOKEN:'test',VERCEL_ENV:'production',STATE_3573_DIRECT_LOOKUP_ENABLED:'0'});
 const payload={data:{ok:true,fresh:true,kid:3573,tag,cached_at:at,alliance:{kid:3573,abbr:tag,count:1},members:[{chief_id:'1000001',nick_name:'Fixture',kid:3573}]}};
 let providerStatus=200, calls=[], failBeforeRead=true;
 globalThis.fetch=async(url,options)=>{
   calls.push(url);
   if(url.endsWith('/caroline3573'))return new Response(JSON.stringify(payload),{status:providerStatus});
   const body=JSON.parse(options.body);
   if(!failBeforeRead&&body.action==='workspace-operation-lease')return new Response(JSON.stringify({acquired:true}));
   if(!failBeforeRead&&body.action==='read')return new Response(JSON.stringify({priorityApply:true}));
   return new Response('{}',{status:402});
 };
 const req={method:'POST',headers:{host:'example.test',origin:'https://example.test',cookie:'__Host-caroline_access='+sessionToken()},body:{tags:[tag]}};
 const invoke=async()=>{let status,body;await handler(req,{setHeader(){},status(n){status=n;return this;},json(v){body=v;return this;}});return {status,body};};
 try{
   const result=await invoke();
   assert.equal(result.status,200);
   assert.equal(result.body.persistence,'pending');
   assert.deepEqual(result.body.succeeded,[tag]);
   assert.ok(calls.some(url=>url.endsWith('/caroline3573')));
   const local={players:[{id:'manual',username:'Manual',notes:'keep'}],settings:{}};
   const merged=preparePriorityRefresh(local,new Map(Object.entries(result.body.snapshots)));
   assert.deepEqual(merged.workspace.players[0],local.players[0],'manual organiser data is untouched');
   assert.equal(merged.workspace.players.length,2,'the verified member is added alongside it');
   assert.equal(merged.workspace.settings.lastApiRefresh.scope,'Priority alliance rosters');
   const streamed=[];
   req.body.progress=true;
   await handler(req,{setHeader(){},write(data){streamed.push(JSON.parse(data));},end(){}});
   delete req.body.progress;
   assert.deepEqual(streamed.map(event=>event.type),['started','alliance','result']);
   assert.deepEqual(streamed[1],{type:'alliance',tag,verified:true,category:null});
   assert.equal(streamed[2].data.persistence,'pending');
   failBeforeRead=false;
   const afterRead=await invoke();
   assert.equal(afterRead.status,200);
   assert.equal(afterRead.body.persistence,'pending');
   assert.deepEqual(afterRead.body.snapshots,result.body.snapshots);
   providerStatus=402;
   const restricted=await invoke();
   assert.equal(restricted.status,503);
   assert.equal(restricted.body.code,'storage_restricted');
   req.headers.cookie='';
   const count=calls.length;
   assert.equal((await invoke()).status,401);
   assert.equal(calls.length,count);
 }finally{globalThis.fetch=oldFetch;for(const k of Object.keys(process.env))if(!(k in oldEnv))delete process.env[k];Object.assign(process.env,oldEnv);}
});
test('storage error does not disable manual refresh; rate limits and conflicts still do',()=>{
 const membership={error:'Storage unavailable'};
 assert.equal(membershipAction({membership,refreshing:false,blocked:false,result:'storage'}).disabled,false);
 assert.equal(membershipAction({membership,refreshing:false,blocked:false,result:'limit'}).disabled,true);
 assert.equal(membershipAction({membership,refreshing:false,blocked:true,result:'storage'}).disabled,true);
});

test('opted-in production retrieves directly under Supabase 402 and never retries a stale provider roster',async t=>{
 const {default:lookup}=await import('../roster-site/api/lookup.js');
 const [freshTag,staleTag]=PRIORITY_ALLIANCES;
 const settings={
  SESSION_SECRET:'s'.repeat(40),ACCESS_PASSWORD_HASH:'salt:hash',VERCEL_ENV:'production',
  STATE_3573_DIRECT_LOOKUP_ENABLED:'1',WHITEOUTSTATS_API_KEY:'wos_fixture',
  KV_REST_API_URL:'https://example.upstash.io',KV_REST_API_TOKEN:'fixture',
  GAME_API_URL:'https://example.supabase.co',GAME_API_PUBLIC_KEY:'fixture',GAME_SITE_TOKEN:'fixture',
 };
 const previous=Object.fromEntries(Object.keys(settings).map(key=>[key,process.env[key]]));
 Object.assign(process.env,settings);
 t.after(()=>{
  for(const [key,value] of Object.entries(previous)){
   if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
 });

 const calls=[];
 let reservation=1, providerStatus=200;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const address=new URL(url);calls.push(address.pathname);
  if(address.hostname==='example.supabase.co'){
   assert.equal(address.pathname,'/functions/v1/caroline3573-workspace','unexpected provider bridge fallback');
   assert.equal(JSON.parse(options.body).operation,'acquire','unexpected shared write');
   return Response.json({}, {status:402});
  }
  if(address.hostname==='example.upstash.io')return Response.json({result:reservation});
  assert.equal(address.hostname,'api.whiteoutstats.com');
  if(address.pathname==='/v1/usage')return Response.json({ok:true,daily:{limit:5000,used:20,remaining:4980},minute:{limit:60,used:2,remaining:58}});
  const tag=address.pathname.split('/').at(-1);
  return Response.json({ok:true,fresh:tag!==staleTag,refresh:'queued',retry_after:0,kid:3573,tag,cached_at:new Date().toISOString(),alliance:{kid:3573,abbr:tag,count:1},members:[{chief_id:'1000001',kid:3573,nick_name:'Fixture'}]},{status:providerStatus});
 });
 const req={method:'POST',headers:{host:'example.test',origin:'https://example.test',cookie:'__Host-caroline_access='+sessionToken()}};
 async function invoke(route,body,headers=req.headers){
  let status,payload;
  await route({...req,headers,body},{setHeader(){},status(n){status=n;return this;},json(v){payload=v;return this;}});
  return {status,body:payload};
 }
 const after=await invoke(handler,{tags:[freshTag,staleTag,freshTag]});
 assert.equal(after.status,200);
 assert.equal(after.body.persistence,'pending');
 assert.deepEqual(after.body.succeeded,[freshTag]);
 assert.deepEqual(after.body.unavailable,[staleTag]);
 assert.deepEqual(Object.keys(after.body.snapshots),[freshTag]);
 for(const tag of [freshTag,staleTag])assert.equal(calls.filter(path=>path.endsWith('/'+tag)).length,1);

 const search={action:'alliance',state:3573,tag:freshTag};
 calls.length=0;
 providerStatus=429;
 assert.equal((await invoke(lookup,search)).status,429);
 assert.equal(calls.filter(path=>path.endsWith('/'+freshTag)).length,1);
 assert.ok(calls.every(path=>!path.startsWith('/functions/')));
 providerStatus=401;
 assert.equal((await invoke(lookup,search)).status,502,'a provider credential failure must not sign the leader out');
 calls.length=0;
 reservation=0;
 assert.equal((await invoke(lookup,search)).status,429);
 assert.deepEqual(calls,['/']);
 assert.equal((await invoke(lookup,search,{...req.headers,origin:'https://other.test'})).status,403);
 assert.equal((await invoke(lookup,search,{...req.headers,cookie:''})).status,401);
 assert.deepEqual(calls,['/']);
});

test('production retrieves directly unless switched off; preview needs its own opt-in',async()=>{
 // Intentional change (incident 2026-12): the old production opt-in was never set,
 // which left "independent" retrieval dormant. Production is now on by default
 // with an explicit kill switch (=0); preview stays opt-in so it cannot spend the
 // shared provider allowance by accident.
 const {independentLookupEnabled}=await import('../roster-site/server/independentLookup.js');
 assert.equal(independentLookupEnabled({VERCEL_ENV:'production'}),true);
 assert.equal(independentLookupEnabled({VERCEL_ENV:'production',STATE_3573_DIRECT_LOOKUP_ENABLED:'0'}),false);
 assert.equal(independentLookupEnabled({VERCEL_ENV:'preview',STATE_3573_DIRECT_LOOKUP_ENABLED:'1'}),false);
 assert.equal(independentLookupEnabled({VERCEL_ENV:'preview',INDEPENDENT_API_PREVIEW:'1'}),true);
 assert.equal(independentLookupEnabled({VERCEL_ENV:'production',STATE_3573_DIRECT_LOOKUP_ENABLED:'1'}),true);
});
