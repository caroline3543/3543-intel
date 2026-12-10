// Live acceptance run against a real, isolated Supabase project (synthetic data only).
//   LIVE_SUPABASE_URL=https://<ref>.supabase.co LIVE_ANON_KEY=... LIVE_SITE_TOKEN=... \
//   node tests/3573-realtime-live.mjs roster-site/dist-realtime
// The real api/workspace.js and api/realtime-token.js handlers run locally; the browser connects directly to
// Supabase Realtime. Latency below is therefore real network latency from this machine.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {startLive} from './support/liveServer.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const {LIVE_SUPABASE_URL:supabaseUrl,LIVE_ANON_KEY:anonKey,LIVE_SITE_TOKEN:siteToken}=process.env;
assert.ok(supabaseUrl&&anonKey&&siteToken,'LIVE_SUPABASE_URL, LIVE_ANON_KEY and LIVE_SITE_TOKEN are required');
const dist=resolve(process.argv[2]||'roster-site/dist-realtime');
const live=await startLive({dist,page:'realtime-preview.html',supabaseUrl,anonKey,siteToken});
// In the sandbox the browser must reach Supabase through the egress proxy (set LIVE_PROXY); loopback stays direct.
const proxy=process.env.LIVE_PROXY?{server:process.env.LIVE_PROXY,bypass:'127.0.0.1,localhost'}:undefined;
const browser=await chromium.launch({proxy});
const results=[],errors=[];
const check=async(name,fn)=>{try{await fn();results.push({name,ok:true});console.log('PASS',name);}catch(e){results.push({name,ok:false});console.log('FAIL',name,'\n ',e.message.split('\n').slice(0,3).join('\n  '));}};
async function leader(name,{signedIn=true,query=''}={}){
 const context=await browser.newContext({viewport:{width:430,height:900},ignoreHTTPSErrors:Boolean(proxy)});
 if(signedIn){live.cookieHeader();await context.route('**/api/**',route=>route.continue({headers:{...route.request().headers(),'x-test-leader':'1'}}));}
 await context.addInitScript(()=>{const Native=window.WebSocket;window.__sockets=[];window.__bells=[];window.WebSocket=class extends Native{constructor(...a){super(...a);window.__sockets.push(this);this.addEventListener('message',()=>window.__bells.push(Date.now()));}};});
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(name+': '+e.message));
 const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');
 const frames=[];cdp.on('Network.webSocketFrameReceived',e=>frames.push(e.response.opcode===2?Buffer.from(e.response.payloadData,'base64').toString('utf8'):e.response.payloadData));
 await page.goto(live.origin+'/'+query);
 return {name,context,page,frames,cdp};
}
const openSockets=l=>l.page.evaluate(()=>window.__sockets.filter(s=>s.readyState<=1).length);
const untilLive=(l,timeout=20000)=>l.page.waitForFunction(()=>document.querySelector('[data-testid=sync-indicator]')?.dataset.syncState==='live'&&document.querySelector('[data-testid=sync-detail]')?.dataset.realtime==='live',null,{timeout});
const notes=(l,id)=>l.page.locator(`[data-player=${id}] input[aria-label^="Notes"]`);
const pct=(v,p)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.ceil(v.length*p)-1)];
const stamp=Date.now().toString(36);

const A=await leader('alice'),B=await leader('bob');
await check('two leaders open the workspace and each holds one authorised realtime connection',async()=>{
 await untilLive(A);await untilLive(B);
 assert.equal(await openSockets(A),1);assert.equal(await openSockets(B),1);
 assert.equal(await A.page.locator('[data-player]').count(),40);
});
const latencies=[],stages=[];
await check('Leader A edits and Leader B sees it automatically: end-to-end latency measured (20 trials)',async()=>{
 for(let i=0;i<20;i++){
  const value=`${stamp}-${i}`;
  await B.page.evaluate(v=>{window.__t=null;const el=document.querySelector('[data-player=p3] input[aria-label^="Notes"]');const poll=()=>{if(el.value===v){window.__t=Date.now();return;}requestAnimationFrame(poll);};poll();},value);
  const sent=await A.page.evaluate(()=>Date.now());
  await notes(A,'p3').fill(value);
  await B.page.waitForFunction(()=>window.__t!==null,null,{timeout:15000,polling:'raf'});
  const done=await B.page.evaluate(()=>window.__t);latencies.push(done-sent);
  const bells=await B.page.evaluate(s=>window.__bells.filter(t=>t>=s-50),sent);stages.push({total:done-sent,firstFrame:bells.length?bells[0]-sent:null});
  await A.page.waitForTimeout(400);
 }
 console.log('  stage timing (ms from keystroke): '+stages.map(x=>x.total+'/frame@'+x.firstFrame).join('  '));
 console.log(`  latency ms: min ${Math.min(...latencies)} p50 ${pct(latencies,.5)} p95 ${pct(latencies,.95)} max ${Math.max(...latencies)} (all: ${latencies.join(', ')})`);
 assert.ok(pct(latencies,.95)<2000,'p95 under two seconds');
});
await check('simultaneous edits to different fields of one player are both preserved',async()=>{
 await Promise.all([notes(A,'p5').fill('alice '+stamp),B.page.getByLabel('Voice chat for Player 5').check()]);
 await A.page.waitForFunction(()=>document.querySelector('[data-player=p5] input[type=checkbox]').checked,null,{timeout:20000});
 await B.page.waitForFunction(s=>document.querySelector('[data-player=p5] input[aria-label^="Notes"]').value==='alice '+s,stamp,{timeout:20000});
});
await check('deletions propagate',async()=>{
 await A.page.getByLabel('Remove Player 7').click();
 await B.page.waitForFunction(()=>!document.querySelector('[data-player=p7]'),null,{timeout:20000});
});
await check('remote edits do not disturb focus, caret, scroll or filter',async()=>{
 const list=B.page.getByTestId('list');await B.page.getByLabel('Filter players').fill('Player');
 await list.evaluate(el=>{el.scrollTop=300;});const field=notes(B,'p20');await field.scrollIntoViewIfNeeded();
 const scroll=await list.evaluate(el=>el.scrollTop);await field.click();await B.page.keyboard.type('mid-typing');
 await field.evaluate(el=>{el.__m=1;el.setSelectionRange(4,4);});
 await notes(A,'p30').fill('remote '+stamp);
 await B.page.waitForFunction(s=>document.querySelector('[data-player=p30] input[aria-label^="Notes"]')?.value==='remote '+s,stamp,{timeout:20000});
 assert.equal(await field.evaluate(el=>el===document.activeElement&&el.__m===1&&el.selectionStart===4),true);
 assert.equal(await list.evaluate(el=>el.scrollTop),scroll);
 assert.equal(await B.page.getByLabel('Filter players').inputValue(),'Player');
});
await check('realtime frames carry only revision numbers',async()=>{
 // Supabase Realtime v2 sends broadcasts as binary frames; the payload is the JSON object after the header.
 const bodies=B.frames.filter(t=>t.includes('workspace:3573-leaders')&&t.includes('"revision"'));
 assert.ok(bodies.length>10,'revision frames received: '+bodies.length+' of '+B.frames.length+' frames; sample: '+JSON.stringify(B.frames.slice(0,2).map(f=>f.slice(0,200))));
 // Binary frames hold a short header (topic, event, metadata) and then the JSON payload as the last object; text frames are a
 // JSON array [join_ref, ref, topic, event, {event, payload, type}]. Realtime adds a message id to the payload itself.
 const revisionPayload=t=>t.startsWith('[')?JSON.parse(t)[4]?.payload:JSON.parse(t.slice(t.lastIndexOf('{')));
 for(const t of bodies){
  const payload=revisionPayload(t);
  assert.deepEqual(Object.keys(payload).sort(),['id','revision'],t.slice(0,200));
  assert.ok(Number.isSafeInteger(payload.revision)&&payload.revision>=0,'revision is an integer');
  assert.match(payload.id,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,'id is Realtime\'s message uuid');
 }
 assert.ok(!B.frames.some(f=>/Player \d|remote |alice|outage/.test(f)),'no workspace content in any frame');
});
await check('unauthorised clients cannot get a session or join the private topic',async()=>{
 const anon=await leader('nobody',{signedIn:false});await anon.page.waitForTimeout(1500);
 assert.equal(await anon.page.locator('[data-player]').count(),0);
 assert.equal(await anon.page.evaluate(async()=>(await fetch('/api/realtime-token',{method:'POST'})).status),401);
 const ws=supabaseUrl.replace('https','wss')+'/realtime/v1/websocket?apikey='+anonKey+'&vsn=2.0.0';
 async function join(token,topic='realtime:workspace:3573-leaders'){
  return new Promise(done=>{const s=new WebSocket(ws);const heard=[];
   s.onopen=()=>s.send(JSON.stringify(['1','1',topic,'phx_join',{config:{private:true,broadcast:{self:false},presence:{enabled:false}},access_token:token}]));
   s.onmessage=e=>{const m=JSON.parse(e.data);if(m[3]==='phx_reply'&&m[1]==='1')done({status:m[4].status,reason:JSON.stringify(m[4].response).slice(0,120),heard});else heard.push(m[3]);};
   setTimeout(()=>done({status:'timeout',heard}),8000);});
 }
 const withAnonKeyOnly=await join(anonKey);
 console.log('  anon key only ->',withAnonKeyOnly.status,withAnonKeyOnly.reason);
 assert.notEqual(withAnonKeyOnly.status,'ok','the public anon key alone cannot join the private topic');
 // A genuine Supabase user without the workspace claim must also be refused.
 const signup=await fetch(supabaseUrl+'/auth/v1/signup',{method:'POST',headers:{apikey:anonKey,'content-type':'application/json'},body:'{}'});
 const session=await signup.json();
 if(session.access_token){
  const other=await join(session.access_token);console.log('  authenticated user without workspace claim ->',other.status,other.reason);
  assert.notEqual(other.status,'ok','an authenticated user without the workspace claim is refused');
 }else console.log('  (anonymous sign-ins disabled on this project: status',signup.status+')');
 await anon.context.close();
});
await check('reloads and repeated foreground events never multiply subscriptions',async()=>{
 for(let i=0;i<8;i++)await B.page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('online'));});
 await B.page.waitForTimeout(800);assert.equal(await openSockets(B),1);
 await B.page.reload();await untilLive(B);await B.page.reload();await untilLive(B);
 assert.equal(await openSockets(B),1,'one live socket after two reloads');
});
await check('a Supabase/API outage does not stop local editing; edits survive reload and sync afterwards',async()=>{
 const C=await leader('carol');await untilLive(C);
 live.flags.apiDown=true;
 await notes(C,'p11').fill('outage '+stamp);
 await C.page.waitForFunction(()=>['pending','failed','offline'].includes(document.querySelector('[data-testid=sync-indicator]')?.dataset.syncState),null,{timeout:20000});
 await C.page.reload();await notes(C,'p11').waitFor();
 assert.equal(await notes(C,'p11').inputValue(),'outage '+stamp);
 live.flags.apiDown=false;await C.page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await A.page.waitForFunction(s=>document.querySelector('[data-player=p11] input[aria-label^="Notes"]').value==='outage '+s,stamp,{timeout:30000});
 await C.context.close();
});
await check('the page raised no errors',async()=>assert.deepEqual(errors,[]));
const avg=a=>a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length):0;
console.log('\nleader API round trips (local handler -> Supabase function): GET avg',avg(live.stats.getMs),'ms over',live.stats.getMs.length,'| POST avg',avg(live.stats.postMs),'ms over',live.stats.postMs.length);
console.log('HTTP calls through the leader API:',JSON.stringify({workspaceCalls:live.stats.workspaceCalls,tokenCalls:live.stats.tokenCalls,gets:live.stats.gets,posts:live.stats.posts}));
await browser.close();await live.close();
const failed=results.filter(r=>!r.ok);console.log(`\n${results.length-failed.length}/${results.length} checks passed`);process.exit(failed.length?1:0);
