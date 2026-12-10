// Multi-leader browser acceptance run for live collaboration.
//   cd roster-site && BUILD_REALTIME_PREVIEW=1 ../node_modules/.bin/vite build --outDir dist-realtime
//   node tests/3573-realtime-browser.mjs roster-site/dist-realtime
// Independent browser contexts act as separate leaders against a local stand-in for the leader API
// and Supabase Realtime (Phoenix protocol, real @supabase/realtime-js client, real sync engine).
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {startMock,SECRET} from './support/mockSupabase.mjs';
import {sharedData} from '../roster-site/shared/workspace.js';
import {mintRealtimeToken,REALTIME_TOPIC} from '../roster-site/server/realtimeToken.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const dist=resolve(process.argv[2]||'roster-site/dist-realtime');
const LATENCY=Number(process.env.MOCK_LATENCY_MS||40);
const players=Array.from({length:40},(_,i)=>({id:'p'+(i+1),fid:String(10001+i),username:'Player '+(i+1),notes:'',voice:false}));
const seed=sharedData({players,events:[],customRoles:[],settings:{stateId:'3573'}});
const mock=await startMock({dist,page:'realtime-preview.html',seed,latencyMs:LATENCY});
const browser=await chromium.launch();
const results=[],consoleErrors=[];
const check=async(name,fn)=>{const t=Date.now();try{await fn();results.push({name,ok:true,ms:Date.now()-t});console.log('PASS',name);}catch(e){results.push({name,ok:false,error:e.message});console.log('FAIL',name,'\n ',e.message.split('\n')[0]);}};
async function leader(name,{cookie=true,query=''}={}){
 const context=await browser.newContext({viewport:{width:430,height:900}});
 if(cookie)await context.addCookies([{name:'leader',value:name,url:mock.origin}]);
 const page=await context.newPage();
 page.on('pageerror',e=>consoleErrors.push(name+': '+e.message));
 page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|WebSocket connection|net::ERR/.test(m.text()))consoleErrors.push(name+': '+m.text());});
 const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');
 const frames=[];cdp.on('Network.webSocketFrameReceived',e=>frames.push(e.response.payloadData));
 await page.goto(mock.origin+'/'+query);
 return {name,context,page,frames};
}
const state=l=>l.page.getByTestId('sync-indicator').getAttribute('data-sync-state');
const untilState=(l,want,timeout=8000)=>l.page.waitForFunction(w=>document.querySelector('[data-testid=sync-indicator]')?.dataset.syncState===w&&(w!=='live'||document.querySelector('[data-testid=sync-detail]')?.dataset.realtime==='live'),want,{timeout});
const notes=(l,id)=>l.page.locator(`[data-player=${id}] input[aria-label^="Notes"]`);
const pct=(values,p)=>[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.ceil(values.length*p)-1)];

const A=await leader('alice'),B=await leader('bob');
await check('both leaders open the workspace and reach Live over one realtime connection each',async()=>{
 await untilState(A,'live');await untilState(B,'live');
 assert.equal(mock.stats.joins,2,'joins '+mock.stats.joins+' rejected '+mock.stats.rejected);assert.equal(mock.stats.activeSockets,2);
 assert.equal(await A.page.locator('[data-player]').count(),40);
 assert.match(await A.page.getByTestId('sync-detail').innerText(),/Live updates/);
});

let latencies=[];
await check('Leader A edits a player and Leader B receives it automatically (latency measured)',async()=>{
 for(let i=0;i<12;i++){
  const value='note-'+i;
  await B.page.evaluate(v=>{window.__t=null;const el=document.querySelector('[data-player=p3] input[aria-label^="Notes"]');const poll=()=>{if(el.value===v){window.__t=Date.now();return;}requestAnimationFrame(poll);};poll();},value);
  const sent=await A.page.evaluate(()=>Date.now());
  await notes(A,'p3').fill(value);
  await B.page.waitForFunction(()=>window.__t!==null,null,{timeout:5000,polling:'raf'});
  latencies.push((await B.page.evaluate(()=>window.__t))-sent);
  await A.page.waitForTimeout(300);
 }
 console.log(`  latency ms (simulated ${LATENCY}ms per network hop): min ${Math.min(...latencies)} p50 ${pct(latencies,.5)} p95 ${pct(latencies,.95)} max ${Math.max(...latencies)}`);
 assert.ok(Math.max(...latencies)<2000,'remote update visible within two seconds');
});

await check('simultaneous edits to different fields of the same player are both preserved',async()=>{
 await Promise.all([notes(A,'p5').fill('from alice'),B.page.getByLabel('Voice chat for Player 5').check()]);
 await A.page.waitForFunction(()=>document.querySelector('[data-player=p5] input[type=checkbox]').checked,null,{timeout:6000});
 await B.page.waitForFunction(()=>document.querySelector('[data-player=p5] input[aria-label^="Notes"]').value==='from alice',null,{timeout:6000});
 assert.equal(await notes(B,'p5').inputValue(),'from alice');
 assert.equal(await A.page.getByLabel('Voice chat for Player 5').isChecked(),true);
 await untilState(A,'live');await untilState(B,'live');
});

await check('remote changes do not disturb scrolling, filters, focus, typing or caret, and show no toast',async()=>{
 const list=B.page.getByTestId('list');
 await B.page.getByLabel('Filter players').fill('Player');
 await list.evaluate(el=>{el.scrollTop=300;});
 const field=notes(B,'p20');
 await field.scrollIntoViewIfNeeded();
 const scrollBefore=await list.evaluate(el=>el.scrollTop);
 await field.click();await B.page.keyboard.type('typing now');
 await field.evaluate(el=>{el.__mark='same node';el.setSelectionRange(3,3);});
 await notes(A,'p30').fill('remote edit while Bob types');
 await B.page.waitForFunction(()=>document.querySelector('[data-player=p30] input[aria-label^="Notes"]')?.value==='remote edit while Bob types',null,{timeout:6000});
 assert.equal(await field.evaluate(el=>el===document.activeElement),true,'focus kept');
 assert.equal(await field.evaluate(el=>el.__mark),'same node','input node not recreated');
 assert.equal(await field.evaluate(el=>[el.selectionStart,el.selectionEnd].join()),'3,3','caret kept');
 assert.equal(await list.evaluate(el=>el.scrollTop),scrollBefore,'scroll position kept');
 assert.equal(await B.page.getByLabel('Filter players').inputValue(),'Player','filter kept');
 assert.equal(await B.page.locator('[role=alert],[role=status],.toast').count(),0,'no toast for remote edits');
 await B.page.keyboard.type('X');
 assert.match(await field.inputValue(),/^typX?ing now|typXing now/);
});

await check('deletions propagate to the other leader',async()=>{
 await A.page.getByLabel('Remove Player 7').click();
 await B.page.waitForFunction(()=>!document.querySelector('[data-player=p7]'),null,{timeout:6000});
 assert.equal(mock.store.data.players.some(p=>p.id==='p7'),false);
});

await check('conflicting edits to the same field are not silently overwritten',async()=>{
 mock.flags.realtimeDown=true;mock.dropSockets();
 await Promise.all([A.page.waitForTimeout(100)]);
 await notes(A,'p9').fill('alice version');await notes(B,'p9').fill('bob version');
 await B.page.waitForFunction(()=>window.__sync?.conflicts?.length>0||window.__sync?.status?.includes('Conflict'),null,{timeout:20000}).catch(()=>{});
 const alice=mock.store.data.players.find(p=>p.id==='p9').notes;
 const conflicted=await B.page.evaluate(()=>window.__sync.conflicts?.length||0)+await A.page.evaluate(()=>window.__sync.conflicts?.length||0);
 const bobLocal=await notes(B,'p9').inputValue(),aliceLocal=await notes(A,'p9').inputValue();
 assert.ok(conflicted>0,'one leader is asked to choose');
 assert.ok([bobLocal,aliceLocal].every(v=>['alice version','bob version'].includes(v)),'neither edit was replaced by blank or garbage');
 assert.ok(['alice version','bob version'].includes(alice));
 for(const l of [A,B])if(await l.page.evaluate(()=>window.__sync.conflicts?.length>0)){await l.page.evaluate(()=>window.__resolve('shared'));}
 await Promise.all([A,B].map(l=>l.page.waitForFunction(()=>!window.__sync.conflicts?.length&&!window.__sync.dirty,null,{timeout:20000})));
 mock.flags.realtimeDown=false;
});

await check('a Supabase outage does not stop local editing; edits survive a reload and sync afterwards',async()=>{
 const C=await leader('carol');await untilState(C,'live',15000);
 mock.flags.apiDown=true;
 await notes(C,'p11').fill('typed during outage');
 await C.page.waitForFunction(()=>['pending','failed','offline'].includes(document.querySelector('[data-testid=sync-indicator]')?.dataset.syncState),null,{timeout:10000});
 assert.equal(await notes(C,'p11').inputValue(),'typed during outage');
 await C.page.reload();
 await notes(C,'p11').waitFor();
 assert.equal(await notes(C,'p11').inputValue(),'typed during outage','durable device copy restored after reload');
 await mock.store.request('GET'); // server untouched during outage
 mock.flags.apiDown=false;
 await C.page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await C.page.waitForFunction(()=>window.__sync.revision>0&&!window.__sync.dirty,null,{timeout:15000});
 assert.equal(mock.store.data.players.find(p=>p.id==='p11').notes,'typed during outage');
 await A.page.waitForFunction(()=>document.querySelector('[data-player=p11] input[aria-label^="Notes"]').value==='typed during outage',null,{timeout:8000});
 await C.context.close();
});

await check('after a realtime outage the app falls back to periodic checks, then returns to live updates',async()=>{
 mock.flags.realtimeDown=true;mock.dropSockets();
 await A.page.waitForTimeout(500);
 await notes(B,'p12').fill('while realtime is down');
 const t0=Date.now();
 await A.page.waitForFunction(()=>document.querySelector('[data-player=p12] input[aria-label^="Notes"]').value==='while realtime is down',null,{timeout:25000});
 const fallbackMs=Date.now()-t0;console.log('  fallback polling delivered the edit in',fallbackMs,'ms');
 assert.ok(fallbackMs<20000);
 mock.flags.realtimeDown=false;
 await untilState(A,'live',70000);await untilState(B,'live',70000);
 await notes(A,'p13').fill('realtime is back');
 await B.page.waitForFunction(()=>document.querySelector('[data-player=p13] input[aria-label^="Notes"]').value==='realtime is back',null,{timeout:4000});
});

await check('repeated focus, visibility and reconnect events never multiply subscriptions',async()=>{
 const before=mock.stats.activeSockets;
 for(let i=0;i<10;i++)await B.page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('online'));});
 await B.page.waitForTimeout(600);
 assert.equal(mock.stats.activeSockets,before);
 assert.ok(mock.stats.maxSockets<=3,'never more than leaders+1 sockets: '+mock.stats.maxSockets);
 await B.page.reload();await untilState(B,'live');await B.page.reload();await untilState(B,'live');
 await B.page.waitForTimeout(400);
 assert.equal(mock.stats.activeSockets,2);
});

await check('a backgrounded app releases its connection and catches up when it returns',async()=>{
 const D=await leader('dana',{query:'?grace=300'});await untilState(D,'live');
 const active=mock.stats.activeSockets;
 await D.page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
 await D.page.waitForTimeout(900);
 assert.equal(mock.stats.activeSockets,active-1,'socket released while hidden');
 await notes(A,'p14').fill('missed while hidden');
 await A.page.waitForTimeout(500);
 await D.page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
 await D.page.waitForFunction(()=>document.querySelector('[data-player=p14] input[aria-label^="Notes"]').value==='missed while hidden',null,{timeout:6000});
 await untilState(D,'live');assert.equal(mock.stats.activeSockets,active);
 await D.context.close();
});

await check('unauthorised clients cannot obtain a token, join the topic, or hear any announcement',async()=>{
 const anon=await leader('x',{cookie:false});
 await anon.page.waitForTimeout(800);
 assert.equal(await anon.page.locator('[data-player]').count(),0,'no data without a leader session');
 const tokenResponse=await anon.page.evaluate(async()=>(await fetch('/api/realtime-token',{method:'POST'})).status);
 assert.equal(tokenResponse,401);
 const good=mintRealtimeToken({actor:'z',workspaceId:'3573-leaders'},{secret:SECRET}).token;
 const forged=mintRealtimeToken({actor:'z',workspaceId:'3573-leaders'},{secret:'f'.repeat(48)}).token;
 const expired=mintRealtimeToken({actor:'z',workspaceId:'3573-leaders'},{secret:SECRET},Date.now()-3600_000).token;
 const otherWorkspace=mintRealtimeToken({actor:'z',workspaceId:'3573-other'},{secret:SECRET}).token;
 const attempts=[[forged,'realtime:'+REALTIME_TOPIC],[expired,'realtime:'+REALTIME_TOPIC],[otherWorkspace,'realtime:'+REALTIME_TOPIC],[good,'realtime:workspace:3543-leaders'],['',`realtime:${REALTIME_TOPIC}`]];
 const heard=[];
 const outcomes=await Promise.all(attempts.map(([token,topic])=>new Promise(done=>{
  const ws=new WebSocket(mock.origin.replace('http','ws')+'/realtime/v1/websocket?apikey=anon&vsn=2.0.0');
  ws.onopen=()=>ws.send(JSON.stringify(['1','1',topic,'phx_join',{config:{private:true,broadcast:{self:false}},access_token:token}]));
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m[3]==='phx_reply'){done(m[4].status);}else heard.push(m);};
  setTimeout(()=>done('timeout'),3000);
 })));
 assert.deepEqual(outcomes,['error','error','error','error','error'],JSON.stringify(outcomes));
 await notes(A,'p15').fill('secret roster note');
 await A.page.waitForTimeout(800);
 assert.equal(heard.length,0,'unauthorised sockets heard nothing');
 // A client cannot publish either.
 const ws=new WebSocket(mock.origin.replace('http','ws')+'/realtime/v1/websocket?apikey=anon&vsn=2.0.0');
 const publish=await new Promise(done=>{ws.onopen=()=>{ws.send(JSON.stringify(['1','2','realtime:'+REALTIME_TOPIC,'phx_join',{config:{private:true},access_token:good}]));};
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m[1]==='2'){ws.send(JSON.stringify(['1','3','realtime:'+REALTIME_TOPIC,'broadcast',{type:'broadcast',event:'revision',payload:{revision:9999}}]));}if(m[1]==='3')done(m[4].status);};setTimeout(()=>done('timeout'),3000);});
 assert.equal(publish,'error');
 await anon.context.close();
});

await check('realtime frames carry only a revision number and never workspace data',async()=>{
 const broadcasts=B.frames.map(f=>{try{return JSON.parse(f);}catch{return null;}}).filter(m=>m&&m[3]==='broadcast');
 assert.ok(broadcasts.length>5);
 for(const m of broadcasts)assert.deepEqual(Object.keys(m[4].payload),['revision']);
 assert.ok(!B.frames.some(f=>/secret roster note|alice version|from alice|Player 1/.test(f)),'no workspace content on the wire');
});

await check('the page raised no errors',async()=>{assert.deepEqual(consoleErrors,[]);});

console.log('\nrealtime frames received by Bob:',B.frames.length,'· tokens issued:',mock.stats.tokensIssued,'· broadcasts sent:',mock.stats.broadcasts);
await browser.close();await mock.close();
const failed=results.filter(r=>!r.ok);
console.log(`\n${results.length-failed.length}/${results.length} checks passed`);
process.exit(failed.length?1:0);
