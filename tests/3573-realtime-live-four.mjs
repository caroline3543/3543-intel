// Four-leader live acceptance run against a real, isolated Supabase project (synthetic data only).
// Reseed the workspace to 40 players (id pN, username "Player N", empty notes) before every run, then:
//   LIVE_SUPABASE_URL=https://<ref>.supabase.co LIVE_ANON_KEY=... LIVE_SITE_TOKEN=... \
//   node tests/3573-realtime-live-four.mjs roster-site/dist-realtime [results.json]
// The real api/workspace.js and api/realtime-token.js handlers run locally; each browser connects directly to
// Supabase Realtime. Latency is real network latency from this machine; all four pages share one clock.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startLive} from './support/liveServer.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const {LIVE_SUPABASE_URL:supabaseUrl,LIVE_ANON_KEY:anonKey,LIVE_SITE_TOKEN:siteToken}=process.env;
assert.ok(supabaseUrl&&anonKey&&siteToken,'LIVE_SUPABASE_URL, LIVE_ANON_KEY and LIVE_SITE_TOKEN are required');
const dist=resolve(process.argv[2]||'roster-site/dist-realtime');
const outFile=process.argv[3];
const live=await startLive({dist,page:'realtime-preview.html',supabaseUrl,anonKey,siteToken});
const proxy=process.env.LIVE_PROXY?{server:process.env.LIVE_PROXY,bypass:'127.0.0.1,localhost'}:undefined;
const browser=await chromium.launch({proxy});
const results=[],errors=[],report={startedAt:new Date().toISOString()};
const check=async(name,fn)=>{try{await fn();results.push({name,ok:true});console.log('PASS',name);}catch(e){results.push({name,ok:false,error:e.message.split('\n')[0]});console.log('FAIL',name,'\n ',e.message.split('\n').slice(0,3).join('\n  '));}};
async function leader(name){
 const context=await browser.newContext({viewport:{width:430,height:900},ignoreHTTPSErrors:Boolean(proxy)});
 live.cookieHeader();await context.route('**/api/**',route=>route.continue({headers:{...route.request().headers(),'x-test-leader':'1'}}));
 await context.addInitScript(()=>{const Native=window.WebSocket;window.__sockets=[];window.WebSocket=class extends Native{constructor(...a){super(...a);window.__sockets.push(this);}};});
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(name+': '+e.message));
 const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');
 const frames=[];cdp.on('Network.webSocketFrameReceived',e=>frames.push(e.response.opcode===2?Buffer.from(e.response.payloadData,'base64').toString('utf8'):e.response.payloadData));
 await page.goto(live.origin+'/');
 return {name,context,page,frames};
}
const openSockets=l=>l.page.evaluate(()=>window.__sockets.filter(s=>s.readyState<=1).length);
const untilLive=(l,timeout=25000)=>l.page.waitForFunction(()=>document.querySelector('[data-testid=sync-indicator]')?.dataset.syncState==='live'&&document.querySelector('[data-testid=sync-detail]')?.dataset.realtime==='live',null,{timeout});
const notes=(l,id)=>l.page.locator(`[data-player=${id}] input[aria-label^="Notes"]`);
const valueOf=(l,id)=>notes(l,id).inputValue();
const pct=(v,p)=>v.length?[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.ceil(v.length*p)-1)]:null;
const summary=v=>({n:v.length,min:Math.min(...v),p50:pct(v,.5),p95:pct(v,.95),max:Math.max(...v)});
const stamp=Date.now().toString(36);
const names=['alice','bob','carol','dan'];

// Opening all four at the same instant is the condition that once made two leaders race for one Auth link.
const t0=Date.now();
const L=await Promise.all(names.map(leader));
await check('four leaders open at the same instant and each holds one authorised realtime connection',async()=>{
 await Promise.all(L.map(l=>untilLive(l)));
 report.allLiveMs=Date.now()-t0;
 for(const l of L)assert.equal(await openSockets(l),1,l.name+' holds one socket');
 for(const l of L)assert.equal(await l.page.locator('[data-player]').count(),40,l.name+' sees 40 players');
});

const fanout={};for(const n of names)fanout[n]=[];
await check('every leader edits in turn and the other three see it automatically (40 edits, 120 observations)',async()=>{
 for(let round=0;round<10;round++)for(let w=0;w<4;w++){
  const writer=L[w],observers=L.filter((_,i)=>i!==w),value=`${stamp}-r${round}-${writer.name}`;
  await Promise.all(observers.map(o=>o.page.evaluate(v=>{window.__t=null;const el=document.querySelector('[data-player=p3] input[aria-label^="Notes"]');const poll=()=>{if(el.value===v){window.__t=Date.now();return;}requestAnimationFrame(poll);};poll();},value)));
  const sent=await writer.page.evaluate(()=>Date.now());
  await notes(writer,'p3').fill(value);
  await Promise.all(observers.map(o=>o.page.waitForFunction(()=>window.__t!==null,null,{timeout:15000,polling:'raf'})));
  for(const o of observers)fanout[writer.name].push((await o.page.evaluate(()=>window.__t))-sent);
  await writer.page.waitForTimeout(350);
 }
 const all=Object.values(fanout).flat();report.fanoutMs=summary(all);report.fanoutByWriter=Object.fromEntries(names.map(n=>[n,summary(fanout[n])]));
 console.log('  fan-out latency ms:',JSON.stringify(report.fanoutMs));
 console.log('  by writer:',JSON.stringify(report.fanoutByWriter));
 assert.ok(pct(all,.95)<2000,'p95 under two seconds');
});

await check('all four edit different players at the same instant and all four converge on every edit (5 rounds)',async()=>{
 const converge=[];
 for(let round=0;round<5;round++){
  const ids=['p10','p11','p12','p13'].map((id,i)=>[id,`${stamp}-c${round}-${names[i]}`]);
  const sent=Date.now();
  await Promise.all(L.map((l,i)=>notes(l,ids[i][0]).fill(ids[i][1])));
  await Promise.all(L.map(l=>l.page.waitForFunction(pairs=>pairs.every(([id,v])=>document.querySelector(`[data-player=${id}] input[aria-label^="Notes"]`)?.value===v),ids,{timeout:25000,polling:'raf'})));
  converge.push(Date.now()-sent);await L[0].page.waitForTimeout(400);
 }
 report.convergenceMs=summary(converge);console.log('  convergence ms:',JSON.stringify(report.convergenceMs));
});

await check('two leaders edit the same field at once: no silent divergence',async()=>{
 const [a,b]=[L[0],L[1]];
 await Promise.all([notes(a,'p15').fill('alice-'+stamp),notes(b,'p15').fill('bob-'+stamp)]);
 await a.page.waitForTimeout(12000);
 const values=await Promise.all(L.map(l=>valueOf(l,'p15')));
 const states=await Promise.all(L.map(l=>l.page.evaluate(()=>document.querySelector('[data-testid=sync-indicator]')?.dataset.syncState)));
 report.sameFieldConflict={values,states,converged:new Set(values).size===1};
 console.log('  same-field values:',JSON.stringify(values),'states:',JSON.stringify(states));
 // Either every leader ends on the same value, or at least one leader is explicitly asking for a decision.
 assert.ok(report.sameFieldConflict.converged||states.some(s=>s!=='live'),'divergent values with every indicator reporting live');
});
// Resolve any conflict the previous check left open so later checks start from a clean state.
await Promise.all(L.map(l=>l.page.evaluate(()=>window.__resolve?.('shared')).catch(()=>{})));
await L[0].page.waitForTimeout(1500);

await check('a leader who goes offline keeps editing, then rejoins and everyone converges',async()=>{
 const dan=L[3],others=L.slice(0,3);
 await dan.context.setOffline(true);
 await notes(dan,'p20').fill('dan-offline-'+stamp);
 await notes(others[0],'p21').fill('alice-while-dan-away-'+stamp);
 await notes(others[1],'p22').fill('bob-while-dan-away-'+stamp);
 await others[2].page.waitForFunction(s=>document.querySelector('[data-player=p22] input[aria-label^="Notes"]')?.value==='bob-while-dan-away-'+s,stamp,{timeout:20000});
 await dan.context.setOffline(false);await dan.page.evaluate(()=>window.dispatchEvent(new Event('online')));
 const want=[['p20','dan-offline-'+stamp],['p21','alice-while-dan-away-'+stamp],['p22','bob-while-dan-away-'+stamp]];
 const t=Date.now();
 await Promise.all(L.map(l=>l.page.waitForFunction(pairs=>pairs.every(([id,v])=>document.querySelector(`[data-player=${id}] input[aria-label^="Notes"]`)?.value===v),want,{timeout:40000,polling:'raf'})));
 report.rejoinMs=Date.now()-t;console.log('  rejoin convergence ms:',report.rejoinMs);
});

await check('after all of that, every leader shows the same revision and one live socket',async()=>{
 await Promise.all(L.map(l=>untilLive(l)));
 await L[0].page.waitForTimeout(2500);
 const revisions=await Promise.all(L.map(l=>l.page.getByTestId('sync-detail').innerText().then(t=>t.match(/revision (\d+)/)?.[1])));
 report.finalRevisions=revisions;console.log('  revisions:',revisions.join(', '));
 assert.equal(new Set(revisions).size,1,'identical revision on all four');
 for(const l of L)assert.equal(await openSockets(l),1,l.name+' still holds one socket');
});

await check('realtime frames carry only a revision number and Realtime\'s message id',async()=>{
 let total=0;
 for(const l of L){
  const bodies=l.frames.filter(t=>t.includes('workspace:3573-leaders')&&t.includes('"revision"'));
  assert.ok(bodies.length>10,l.name+' received revision frames: '+bodies.length+' of '+l.frames.length);total+=bodies.length;
  for(const t of bodies){const p=t.startsWith('[')?JSON.parse(t)[4]?.payload:JSON.parse(t.slice(t.lastIndexOf('{')));assert.deepEqual(Object.keys(p).sort(),['id','revision'],t.slice(0,160));assert.ok(Number.isSafeInteger(p.revision));}
  assert.ok(!l.frames.some(f=>/Player \d|alice|bob|dan-offline|while-dan/.test(f)),l.name+': no workspace content in any frame');
 }
 report.revisionFrames=total;
});

await check('the pages raised no errors',async()=>assert.deepEqual(errors,[]));
const avg=a=>a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length):0;
report.api={...live.stats,getAvgMs:avg(live.stats.getMs),postAvgMs:avg(live.stats.postMs)};delete report.api.getMs;delete report.api.postMs;
console.log('\nHTTP calls through the leader API:',JSON.stringify(report.api));
await browser.close();await live.close();
const failed=results.filter(r=>!r.ok);report.checks=results;report.passed=results.length-failed.length;report.total=results.length;
if(outFile)writeFileSync(outFile,JSON.stringify(report,null,1));
console.log(`\n${report.passed}/${report.total} checks passed`);process.exit(failed.length?1:0);
