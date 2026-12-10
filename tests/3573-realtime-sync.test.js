import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {createRealtimeBell,bellStats} from '../roster-site/src/realtimeBell.js';
import {shareStructure} from '../roster-site/src/structuralSharing.js';
import {syncIndicator} from '../roster-site/src/components/workspaceState.js';
import {realtimeSession,resetRealtimeSessionCache,REALTIME_TOPIC} from '../supabase/functions/caroline3573-workspace/realtimeSession.ts';
import realtimeTokenHandler from '../roster-site/api/realtime-token.js';
import {sessionToken} from '../roster-site/server/access.js';
import {sharedData} from '../roster-site/shared/workspace.js';
import {workspaceServer} from './support/workspaceServer.js';

const player=(id,extra={})=>({id,fid:{a:'12345',b:'23456',c:'34567'}[id],username:id,notes:'',voice:false,...extra});
const seed=()=>sharedData({players:[player('a'),player('b'),player('c')],events:[],customRoles:[],settings:{stateId:'3573'},talPlan:{records:{},teams:[]}});
const wait=(ms=0)=>new Promise(done=>setTimeout(done,ms));
const until=async(check,ms=1500)=>{const end=Date.now()+ms;while(Date.now()<end){if(check())return true;await wait(5);}return check();};
function leader(server,{cache,live=false}={}){
 let saved=cache;
 const c=createSharedWorkspace({initial:sharedData({players:[],events:[],customRoles:[],settings:{stateId:'3573'}}),cache:{read:async()=>saved,write:async v=>{saved=structuredClone(v);}},request:(...args)=>server.request(...args)});
 const unsubscribe=server.onBell(revision=>{if(live!==false)setTimeout(()=>c.noteRevision(revision),0);});
 return {c,get saved(){return saved;},unsubscribe,set live(value){live=value;}};
}
const edit=(c,id,patch)=>c.update(data=>({...data,players:data.players.map(p=>p.id===id?{...p,...patch}:p)}));
const remove=(c,id)=>c.update(data=>({...data,players:data.players.filter(p=>p.id!==id)}));
const player_=(c,id)=>c.getState().local.players.find(p=>p.id===id);
async function pair(){
 const server=workspaceServer(seed());
 const a=leader(server,{live:true}),b=leader(server,{live:true});
 await a.c.initialize();await b.c.initialize();
 return {server,a,b};
}

test('a leader edit reaches the other leader without any manual or periodic sync',async()=>{
 const {server,a,b}=await pair();
 const before=server.log.length;
 await edit(a.c,'a',{notes:'Rally at 8'});
 assert.ok(await until(()=>player_(b.c,'a')?.notes==='Rally at 8'),'leader B should receive the edit');
 // One push, one revision check by B; no polling loop.
 await wait(100);
 assert.deepEqual(server.log.slice(before),['GET:since','POST','GET:since']);
 assert.equal(b.c.getState().revision,server.revision);
});

test('with a live channel a local edit is pushed in one request, without a revision check first',async()=>{
 const {server,a,b}=await pair();
 b.live=false;a.c.setLive(true);await wait(30);
 const before=server.log.length;
 await edit(a.c,'a',{notes:'fast'});
 assert.ok(await until(()=>server.revision===2));
 await until(()=>!a.c.getState().syncing);
 assert.deepEqual(server.log.slice(before),['POST']);
 // Without the channel the revision check still happens first.
 a.c.setLive(false);const mark=server.log.length;
 await edit(a.c,'a',{notes:'slow'});
 assert.ok(await until(()=>server.revision===3));
 assert.deepEqual(server.log.slice(mark,mark+2),['GET:since','POST']);
});
test('a stale fast push is merged as a conflict, never lost or overwritten',async()=>{
 const {server,a,b}=await pair();
 a.c.setLive(true);b.live=false;a.live=false;await wait(20);
 await edit(b.c,'b',{notes:'B changed b'});await b.c.sync({manual:false}); // server moves on; A was not told
 await edit(a.c,'a',{notes:'A changed a'});
 assert.ok(await until(()=>server.data.players.find(p=>p.id==='a').notes==='A changed a',3000));
 assert.equal(server.data.players.find(p=>p.id==='b').notes,'B changed b');
 assert.equal(player_(a.c,'b').notes,'B changed b');
});
test('own announcements cause no extra requests (no feedback loop)',async()=>{
 const {server,a,b}=await pair();
 await edit(a.c,'a',{notes:'x'});await until(()=>server.revision===2&&!a.c.getState().syncing&&b.c.getState().revision===2&&!b.c.getState().syncing);
 await wait(100);
 const settled=server.log.length;
 for(let i=0;i<5;i++)a.c.noteRevision(2);
 await wait(150);
 assert.equal(server.log.length,settled);
});

test('simultaneous edits to different fields of one player both survive',async()=>{
 const {server,a,b}=await pair();
 b.live=false;a.live=false;
 await edit(a.c,'a',{notes:'From A'});await edit(b.c,'a',{voice:true});
 await a.c.sync({manual:false});await b.c.sync({manual:false});await a.c.sync({manual:false});
 for(const l of [a,b]){const p=player_(l.c,'a');assert.equal(p.notes,'From A');assert.equal(p.voice,true);}
 assert.equal(a.c.getState().conflicts.length,0);assert.equal(b.c.getState().conflicts.length,0);
 assert.equal(server.data.players.find(p=>p.id==='a').notes,'From A');
});

test('conflicting edits to the same field are held for a deliberate choice, never dropped',async()=>{
 const {a,b}=await pair();
 a.live=false;b.live=false;
 await edit(a.c,'a',{notes:'A'});await edit(b.c,'a',{notes:'B'});await edit(b.c,'b',{notes:'B also edited b'});
 await a.c.sync({manual:false});await b.c.sync({manual:false});
 assert.equal(b.c.getState().conflicts.length,1);
 assert.equal(player_(b.c,'a').notes,'B','local edit is retained while the conflict waits');
 assert.equal(player_(b.c,'b').notes,'B also edited b');
 await b.c.resolve('shared');
 await b.c.sync({manual:false});
 assert.equal(player_(b.c,'a').notes,'A');
});

test('deletions propagate, and a deletion racing an edit is surfaced instead of lost',async()=>{
 const {server,a,b}=await pair();
 await remove(a.c,'c');
 assert.ok(await until(()=>!player_(b.c,'c')));
 b.live=false;a.live=false;
 await remove(a.c,'b');await edit(b.c,'b',{notes:'still needed'});
 await a.c.sync({manual:false});await b.c.sync({manual:false});
 assert.equal(b.c.getState().conflicts.length,1);
 assert.equal(player_(b.c,'b').notes,'still needed');
 assert.equal(server.data.players.some(p=>p.id==='b'),false);
});

test('offline edits survive a reload and sync on reconnection',async()=>{
 const {server,a}=await pair();
 server.offline=true;
 await edit(a.c,'a',{notes:'typed offline'});
 await a.c.sync({manual:true});
 assert.ok(a.c.getState().issue,'failure is reported');
 assert.equal(a.c.getState().local.players[0].notes,'typed offline');
 // "Reload": a new engine restores from the durable device copy.
 const reloaded=leader(server,{cache:a.saved,live:true});a.c.dispose();
 await reloaded.c.initialize();
 assert.equal(player_(reloaded.c,'a').notes,'typed offline');
 server.offline=false;
 await reloaded.c.wake();
 assert.equal(server.data.players.find(p=>p.id==='a').notes,'typed offline');
 assert.equal(reloaded.c.getState().revision,server.revision);
});

test('retry after a lost response does not create a second revision',async()=>{
 const {server,a}=await pair();
 const original=server.request.bind(server);let dropped=false;
 server.request=async(method,input)=>{const result=await original(method,input);if(method==='POST'&&!dropped){dropped=true;throw Error('response lost');}return result;};
 await edit(a.c,'a',{notes:'once'});
 await a.c.sync({manual:true});
 await a.c.wake();
 assert.equal(server.revision,2);
 assert.equal(a.c.getState().local.players[0].notes,'once');
});

test('announcements missed while the channel was down are recovered on reconnection',async()=>{
 const {server,a,b}=await pair();
 b.live=false; // channel down: no bells reach B
 await edit(a.c,'a',{notes:'missed'});await until(()=>server.revision===2);
 await wait(50);
 assert.notEqual(player_(b.c,'a').notes,'missed');
 b.c.setLive(true); // reconnection reconciles immediately
 assert.ok(await until(()=>player_(b.c,'a')?.notes==='missed'));
});

test('an announcement arriving mid-sync is followed up, not lost',async()=>{
 const {server,a,b}=await pair();
 const original=b.c;let release;const gate=new Promise(done=>{release=done;});
 const slow=server.request.bind(server);
 server.request=async(method,input)=>{if(method==='GET'&&input?.revision!=null&&!release.used){release.used=true;await gate;}return slow(method,input);};
 const running=original.sync({manual:false});
 await edit(a.c,'a',{notes:'late'});await until(()=>server.revision===2);
 original.noteRevision(2);
 release();await running;
 assert.ok(await until(()=>player_(b.c,'a')?.notes==='late'));
});

test('remote updates keep the identity of unchanged records so open editors are not reset',async()=>{
 const {a,b}=await pair();
 const before=b.c.getState();
 let seen=[];const stable=createSharedWorkspace({initial:sharedData({players:[],events:[],customRoles:[],settings:{stateId:'3573'}}),cache:{read:async()=>undefined,write:async()=>{}},request:(...x)=>a.c&&workspaceServerRef.request(...x),onChange:v=>seen.push(v)});
 const workspaceServerRef=workspaceServer(seed());
 await stable.initialize();
 const first=seen.at(-1);
 await workspaceServerRef.request('POST',{revision:1,data:{...workspaceServerRef.data,players:workspaceServerRef.data.players.map(p=>p.id==='a'?{...p,notes:'changed'}:p)}});
 await stable.sync({manual:false});
 const second=seen.at(-1);
 assert.notEqual(second,first);
 assert.equal(second.players[1],first.players[1],'untouched player keeps its object identity');
 assert.equal(second.players[2],first.players[2]);
 assert.notEqual(second.players[0],first.players[0]);
 assert.ok(before);
});

test('structural sharing returns the previous value when nothing changed',()=>{
 const prev={a:[{id:1,x:1}],b:{c:2}};
 assert.equal(shareStructure(prev,structuredClone(prev)),prev);
 const next=structuredClone(prev);next.b.c=3;
 const shared=shareStructure(prev,next);
 assert.equal(shared.a,prev.a);assert.notEqual(shared,prev);assert.equal(shared.b.c,3);
});

test('wake clears an error backoff so reconnection retries at once',async()=>{
 const {server,a}=await pair();
 server.offline=true;await edit(a.c,'a',{notes:'q'});await a.c.sync({manual:false});
 assert.ok(a.c.getState().issue);
 server.offline=false;
 await a.c.sync({manual:false}); // still inside the backoff window: skipped
 assert.equal(server.data.players[0].notes,'');
 await a.c.wake();
 assert.equal(server.data.players[0].notes,'q');
});

test('persisted live state is never trusted after a restart',async()=>{
 const {server,a}=await pair();
 a.c.setLive(true);await edit(a.c,'a',{notes:'persist'});await a.c.sync({manual:true});
 const again=leader(server,{cache:a.saved});await again.c.initialize();
 assert.equal(again.c.getState().live,false);
});

// ---- realtime bell controller -------------------------------------------------------------
function harness(overrides={}){
 const timers=[];const opened=[];const states=[];const revisions=[];
 let clock=1_000_000;
 const bell=createRealtimeBell({
  now:()=>clock,
  schedule:(fn,ms)=>{const timer={fn,ms,live:true};timers.push(timer);return timer;},
  cancel:timer=>{if(timer)timer.live=false;},
  fetchSession:overrides.fetchSession||(async()=>({url:'https://x.supabase.co',anonKey:'anon',token:'t'+clock,expiresAt:clock+600000,topic:REALTIME_TOPIC})),
  openChannel:args=>{const handle={args,closed:false,close(){handle.closed=true;}};opened.push(handle);return handle;},
  onRevision:r=>revisions.push(r),onState:s=>states.push(s),
 });
 return {bell,timers,opened,states,revisions,advance:ms=>{clock+=ms;},fire:()=>{const due=timers.filter(t=>t.live);for(const t of due){t.live=false;t.fn();}}};
}
test('exactly one subscription exists however often start is called',async()=>{
 const h=harness();const base=bellStats.active;
 h.bell.start();h.bell.start();h.bell.start();await wait();
 assert.equal(h.opened.length,1);assert.equal(bellStats.active-base,1);
 h.bell.stop();h.bell.start();await wait();
 assert.equal(h.opened.length,2);assert.equal(h.opened[0].closed,true);assert.equal(bellStats.active-base,1);
 h.bell.stop();assert.equal(bellStats.active-base,0);
});
test('state follows the channel and only valid revisions are forwarded',async()=>{
 const h=harness();h.bell.start();await wait();
 assert.equal(h.bell.state,'connecting');
 h.opened[0].args.onStatus('SUBSCRIBED');assert.equal(h.bell.state,'live');
 h.opened[0].args.onRevision(7);h.opened[0].args.onRevision('8');h.opened[0].args.onRevision(-1);h.opened[0].args.onRevision(NaN);h.opened[0].args.onRevision(undefined);
 assert.deepEqual(h.revisions,[7]);
 h.opened[0].args.onStatus('CHANNEL_ERROR');assert.equal(h.bell.state,'degraded');
 h.opened[0].args.onStatus('SUBSCRIBED');assert.equal(h.bell.state,'live');
});
test('a channel that stays down is rebuilt with a fresh token',async()=>{
 const h=harness();h.bell.start();await wait();h.opened[0].args.onStatus('SUBSCRIBED');
 h.opened[0].args.onStatus('TIMED_OUT');
 h.fire();await wait();
 assert.equal(h.opened.length,2);assert.equal(h.opened[0].closed,true);
});
test('tokens are refreshed before they expire and never exposed beyond the transport',async()=>{
 let n=0;const h=harness({fetchSession:async()=>({url:'u',anonKey:'k',token:'token'+(++n),expiresAt:1_000_000+600000*n,topic:REALTIME_TOPIC})});
 h.bell.start();await wait();
 assert.equal(await h.opened[0].args.getToken(),'token1');
 h.advance(5*60*1000);assert.equal(await h.opened[0].args.getToken(),'token1');
 h.advance(3*60*1000);assert.equal(await h.opened[0].args.getToken(),'token2');
});
test('unconfigured or unauthorised realtime degrades quietly and retries later',async()=>{
 for(const failure of [{status:503,code:'realtime_unconfigured'},{status:401}]){
  const h=harness({fetchSession:async()=>{throw Object.assign(Error('no'),failure);}});
  h.bell.start();await wait();
  assert.equal(h.bell.state,'unavailable');assert.equal(h.opened.length,0);
  assert.ok(h.timers.some(t=>t.live&&t.ms>=60000));
 }
});
test('a transient 503 from the session endpoint retries with backoff instead of giving up',async()=>{
 const h=harness({fetchSession:async()=>{throw Object.assign(Error('x'),{status:503,code:'realtime_unavailable'});}});
 h.bell.start();await wait();
 assert.equal(h.bell.state,'degraded');assert.ok(h.timers.some(t=>t.live&&t.ms===2000));
});
test('transient token failures retry with exponential backoff',async()=>{
 const h=harness({fetchSession:async()=>{throw Error('network');}});
 h.bell.start();await wait();
 const waits=[];for(let i=0;i<4;i++){const t=h.timers.filter(x=>x.live).at(-1);waits.push(t.ms);h.fire();await wait();}
 assert.deepEqual(waits,[2000,4000,8000,16000]);
 assert.equal(h.bell.state,'degraded');
});
test('a hidden app closes its socket and resumes when visible',async()=>{
 const h=harness();h.bell.start();await wait();
 h.bell.suspend();assert.equal(h.opened[0].closed,true);assert.equal(h.bell.state,'idle');
 h.bell.start();await wait();assert.equal(h.opened.length,2);
});

// ---- security -----------------------------------------------------------------------------
function authClients(calls){
 const admin={auth:{admin:{
  generateLink:async args=>{calls.push(['generateLink',args.email]);return {data:{user:{id:'u1',app_metadata:calls.metadata?{workspace:'3573-leaders'}:{}},properties:{hashed_token:'h'}},error:null};},
  updateUserById:async(id,patch)=>{calls.push(['updateUserById',patch]);calls.metadata=true;return {error:null};},
 }}};
 const anon={auth:{verifyOtp:async args=>{calls.push(['verifyOtp',args.type]);return {data:{session:{access_token:'jwt.'+calls.length,expires_at:Math.floor(Date.now()/1000)+3600}},error:null};}}};
 return {admin,anon};
}
test('the realtime session is minted by Supabase Auth, scoped by trusted app_metadata, and reused',async()=>{
 resetRealtimeSessionCache();const calls=[];const {admin,anon}=authClients(calls);
 const first=await realtimeSession(admin,anon);
 assert.equal(first.topic,REALTIME_TOPIC);assert.ok(first.token.startsWith('jwt.'));
 assert.deepEqual(calls.find(c=>c[0]==='updateUserById')[1],{app_metadata:{workspace:'3573-leaders'}},'workspace claim set with the service role only');
 const again=await realtimeSession(admin,anon);
 assert.equal(again.token,first.token,'cached session reused (Auth rate-limits verification per address)');
 assert.equal(calls.filter(c=>c[0]==='verifyOtp').length,1);
 const later=await realtimeSession(admin,anon,Date.now()+45*60*1000);
 assert.notEqual(later.token,first.token,'refreshed before expiry');
 await assert.rejects(realtimeSession({auth:{admin:{generateLink:async()=>({error:new Error('down')})}}},anon,Date.now()+99*3600*1000));
});
test('simultaneous requests in one instance share a single Auth mint',async()=>{
 resetRealtimeSessionCache();const calls=[];const {admin,anon}=authClients(calls);
 const results=await Promise.all([realtimeSession(admin,anon),realtimeSession(admin,anon),realtimeSession(admin,anon)]);
 assert.equal(new Set(results.map(r=>r.token)).size,1,'every caller gets the same session');
 assert.equal(calls.filter(c=>c[0]==='generateLink').length,1,'one link, so one caller cannot invalidate another');
 assert.equal(calls.filter(c=>c[0]==='verifyOtp').length,1);
});
test('a link superseded by another instance (otp_expired) is minted again instead of failing',async()=>{
 resetRealtimeSessionCache();const calls=[];const {admin,anon}=authClients(calls);
 let verifies=0;
 // Another isolate called generateLink for the same user between our generateLink and verifyOtp.
 anon.auth.verifyOtp=async()=>{verifies++;calls.push(['verifyOtp']);
  if(verifies<3)return {data:{session:null},error:Object.assign(new Error('Email link is invalid or has expired'),{code:'otp_expired',status:403})};
  return {data:{session:{access_token:'jwt.ok',expires_at:Math.floor(Date.now()/1000)+3600}},error:null};};
 const session=await realtimeSession(admin,anon,Date.now(),{sleep:async()=>{}});
 assert.equal(session.token,'jwt.ok');
 assert.equal(calls.filter(c=>c[0]==='generateLink').length,3,'a fresh link for each attempt');
});
test('only otp_expired is retried, and a persistent failure still surfaces',async()=>{
 resetRealtimeSessionCache();const calls=[];const {admin,anon}=authClients(calls);
 anon.auth.verifyOtp=async()=>{calls.push(['verifyOtp']);return {data:{session:null},error:Object.assign(new Error('rate limited'),{code:'over_request_rate_limit',status:429})};};
 await assert.rejects(realtimeSession(admin,anon,Date.now(),{sleep:async()=>{}}),/rate limited/);
 assert.equal(calls.filter(c=>c[0]==='verifyOtp').length,1,'other errors are not retried');
 resetRealtimeSessionCache();calls.length=0;
 anon.auth.verifyOtp=async()=>{calls.push(['verifyOtp']);return {data:{session:null},error:Object.assign(new Error('Email link is invalid or has expired'),{code:'otp_expired'})};};
 await assert.rejects(realtimeSession(admin,anon,Date.now(),{sleep:async()=>{}}),/expired/);
 assert.equal(calls.filter(c=>c[0]==='verifyOtp').length,4,'bounded: first try plus three retries');
 // A failed mint must not be cached or leave a stuck in-flight promise.
 anon.auth.verifyOtp=async()=>({data:{session:{access_token:'jwt.later',expires_at:Math.floor(Date.now()/1000)+3600}},error:null});
 assert.equal((await realtimeSession(admin,anon,Date.now(),{sleep:async()=>{}})).token,'jwt.later');
});
function call(handler,{method='POST',cookie,origin='https://leaders.example',env={}}={}){
 const prior={...process.env};Object.assign(process.env,env);
 const res={code:null,body:null,headers:{},setHeader(k,v){this.headers[k]=v;},status(c){this.code=c;return this;},json(b){this.body=b;return this;}};
 const req={method,headers:{host:'leaders.example',origin,cookie:cookie||''}};
 return Promise.resolve(handler(req,res)).then(()=>{for(const k of Object.keys(process.env))if(!(k in prior))delete process.env[k];Object.assign(process.env,prior);return res;});
}
test('the token endpoint requires a signed-in leader on the same origin and never leaks credentials',async()=>{
 const env={SESSION_SECRET:'s'.repeat(40),ACCESS_PASSWORD_HASH:'salt:'+'a'.repeat(64),GAME_API_URL:'https://example-project.supabase.co',GAME_API_PUBLIC_KEY:'anon-public',GAME_SITE_TOKEN:'t'.repeat(40)};
 const cookie='__Host-caroline_access='+sessionToken(env);
 assert.equal((await call(realtimeTokenHandler,{env})).code,401);
 assert.equal((await call(realtimeTokenHandler,{env,cookie,origin:'https://evil.example'})).code,403);
 assert.equal((await call(realtimeTokenHandler,{env,cookie,method:'GET'})).code,405);
 const original=globalThis.fetch;let sent;
 globalThis.fetch=async(url,init)=>{sent={url,init};return new Response(JSON.stringify({token:'jwt.x',expiresAt:Date.now()+3600000,topic:REALTIME_TOPIC}),{status:200});};
 try{
  const ok=await call(realtimeTokenHandler,{env,cookie});
  assert.equal(ok.code,200);assert.deepEqual(Object.keys(ok.body).sort(),['anonKey','expiresAt','token','topic','url']);
  assert.equal(JSON.parse(sent.init.body).action,'realtime-session');
  assert.ok(String(sent.url).endsWith('/functions/v1/caroline3573-realtime'),'sessions come from the dedicated function, never the workspace function: '+sent.url);
  assert.equal(sent.init.headers['x-caroline-site-key'],env.GAME_SITE_TOKEN);
  const text=JSON.stringify(ok.body);
  for(const secret of [env.SESSION_SECRET,env.GAME_SITE_TOKEN,env.ACCESS_PASSWORD_HASH])assert.ok(!text.includes(secret));
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'x'}),{status:503});
  assert.equal((await call(realtimeTokenHandler,{env,cookie})).body.code,'realtime_unavailable','a failed session request is transient, not a missing configuration');
  globalThis.fetch=async()=>new Response(JSON.stringify({token:'jwt',expiresAt:Date.now(),topic:'workspace:other'}),{status:200});
  assert.equal((await call(realtimeTokenHandler,{env,cookie})).code,503,'a session for any other topic is refused');
 }finally{globalThis.fetch=original;}
 assert.equal((await call(realtimeTokenHandler,{env:{...env,GAME_API_URL:undefined},cookie})).code,503);
});
test('the migration announces only a revision and grants receive-only access to one topic',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261211000000_3573_workspace_revision_bell.sql',import.meta.url),'utf8');
 assert.match(sql,/jsonb_build_object\('revision', new\.revision\)/);
 assert.doesNotMatch(sql,/new\.data|old\.data|to_jsonb\(new\)/);
 assert.match(sql,/for select to authenticated/);
 assert.match(sql,/app_metadata' ->> 'workspace'\) = '3573-leaders'/);
 assert.doesNotMatch(sql,/for (insert|update|delete|all)/i);
 assert.match(sql,/realtime\.topic\(\)\) = 'workspace:3573-leaders'/);
 assert.match(sql,/exception when others then/);
 assert.match(sql,/revoke all on function caroline_sync\.announce_workspace_revision/);
});

// ---- status indicator ---------------------------------------------------------------------
test('the status indicator reports exactly the five required states',()=>{
 const base={joined:true,realtime:'live',online:true,dirty:false,syncing:false,conflicts:[]};
 const kind=patch=>syncIndicator({...base,...patch}).kind;
 assert.equal(kind({}),'live');
 assert.equal(kind({syncing:true}),'syncing');
 assert.equal(kind({dirty:true}),'pending');
 assert.equal(kind({dirty:true,syncing:true}),'syncing');
 assert.equal(kind({online:false,dirty:true}),'offline');
 assert.equal(kind({issue:'x',issueKind:'storage'}),'failed');
 assert.equal(kind({issue:'x',issueKind:'offline',online:false}),'offline');
 assert.equal(kind({conflicts:[{}]}),'review');
 assert.equal(syncIndicator({joined:false}),null);
});

test('the header uses the five explicit user-facing states and never calls unconfirmed changes synced',()=>{
 const base={joined:true,realtime:'live',online:true,dirty:false,syncing:false,conflicts:[]};
 const label=patch=>syncIndicator({...base,...patch}).label;
 assert.equal(label({}),'Up to date');
 assert.equal(label({syncing:true}),'Sharing changes…');
 assert.equal(label({dirty:true}),'Saved on this device');
 assert.equal(label({dirty:true,online:false}),'Saved on this device');
 assert.equal(label({conflicts:[{}],dirty:true}),'Another organiser made a change');
 assert.equal(label({issue:'x',issueKind:'storage',dirty:true}),'Not shared yet');
 assert.match(syncIndicator({...base,dirty:true}).title,/haven’t been shared yet/i);
 assert.equal(syncIndicator({...base,online:false}).label,'Up to date','a clean device that is offline still holds the last confirmed copy');
 assert.match(syncIndicator({...base,online:false}).title,/last shared copy/i);
});
