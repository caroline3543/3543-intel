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
 Object.assign(process.env,{SESSION_SECRET:'s'.repeat(40),ACCESS_PASSWORD_HASH:'salt:hash',GAME_API_URL:'https://example.supabase.co',GAME_API_PUBLIC_KEY:'test',GAME_SITE_TOKEN:'test',VERCEL_ENV:'production'});
 const payload={data:{ok:true,fresh:true,kid:3573,tag,cached_at:at,alliance:{kid:3573,abbr:tag,count:0},members:[]}};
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
   assert.deepEqual(merged.workspace.players,local.players);
   assert.equal(merged.workspace.settings.lastApiRefresh.scope,'Priority alliance rosters');
   const streamed=[];
   req.body.progress=true;
   await handler(req,{setHeader(){},write(data){streamed.push(JSON.parse(data));},end(){}});
   delete req.body.progress;
   assert.deepEqual(streamed.map(event=>event.type),['started','alliance','result']);
   assert.deepEqual(streamed[1],{type:'alliance',tag,verified:true});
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
