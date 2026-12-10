import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {createRealtimeBell,bellStats} from '../roster-site/src/realtimeBell.js';
import {shareStructure} from '../roster-site/src/structuralSharing.js';
import {syncIndicator} from '../roster-site/src/components/workspaceState.js';
import {mintRealtimeToken,realtimeConfig,REALTIME_TOPIC} from '../roster-site/server/realtimeToken.js';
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
const decode=part=>JSON.parse(Buffer.from(part,'base64url'));
test('realtime tokens are short-lived, signed, and scoped to one receive-only topic',()=>{
 const env={GAME_API_URL:'https://nrksysaynoklqzhyhnmd.supabase.co',GAME_API_PUBLIC_KEY:'anon-public',GAME_SITE_TOKEN:'x'.repeat(40),REALTIME_JWT_SECRET:'s'.repeat(40)};
 const config=realtimeConfig(env);
 assert.ok(config);
 const {token,expiresAt}=mintRealtimeToken({actor:'abc123',workspaceId:'3573-leaders'},config,Date.UTC(2026,11,10));
 const [h,p,sig]=token.split('.');
 assert.equal(createHmac('sha256',config.secret).update(h+'.'+p).digest('base64url'),sig);
 const claims=decode(p);
 assert.deepEqual(Object.keys(claims).sort(),['aud','exp','iat','role','sub','workspace']);
 assert.equal(claims.role,'authenticated');assert.equal(claims.workspace,'3573-leaders');
 assert.ok(claims.exp-claims.iat<=600);assert.equal(expiresAt,claims.exp*1000);
 assert.match(claims.sub,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.ok(!token.includes('abc123'),'raw actor id is not exposed');
 assert.equal(realtimeConfig({...env,REALTIME_JWT_SECRET:'short'}),null);
 assert.equal(realtimeConfig({...env,REALTIME_JWT_SECRET:undefined}),null);
 // Preview builds must never reach the production project.
 assert.equal(realtimeConfig({...env,VERCEL_ENV:'preview'}),null);
});
test('the migration announces only a revision and grants receive-only access to one topic',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261211000000_3573_workspace_revision_bell.sql',import.meta.url),'utf8');
 assert.match(sql,/jsonb_build_object\('revision', new\.revision\)/);
 assert.doesNotMatch(sql,/new\.data|old\.data|to_jsonb\(new\)/);
 assert.match(sql,/for select to authenticated/);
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
 assert.equal(kind({conflicts:[{}]}),'pending');
 assert.equal(syncIndicator({joined:false}),null);
});
