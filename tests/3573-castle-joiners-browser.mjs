import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium,webkit} from 'playwright';
import {commitCastleOperation} from '../roster-site/server/castleOperation.js';
import {createRequire} from 'node:module';
import {castleBoard,castleRecords} from '../src/services/castleJoiners.js';

const origin='http://127.0.0.1:4201';
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4201','--strictPort'],{stdio:'inherit'});
const captures=process.env.CASTLE_CAPTURES||'castle-joiners-captures';
const make=(id,tag,keys,norah=false,membershipStatus)=>({id,username:'Player '+id.toUpperCase(),allianceTag:tag,
  languages:id==='a'?['English']:[],troops:Object.fromEntries(keys.map(key=>[key,'Helios FC8'])),joinerHeroes:norah?[{hero:'Norah',skillLevel:5}]:[],membershipStatus});
const troops=['infantry','lancer','marksman'];
const players=[make('a','HOT',troops,true),make('b','HOT',['infantry','marksman'],true),make('c','HOT',troops),
  make('d','HOT',['lancer','infantry']),make('e','HOT',['marksman']),make('f','hot',troops),
  make('g','HOT',troops,true,'transferred_out'),make('h','HOT',[]),...['ARC','RKG','WAR','LUN'].map(tag=>make(tag,tag,[]))];
let snapshot={revision:1,data:{players,events:[],customRoles:[],settings:{stateId:'3573'}}};
let unavailable=false;
const axePath=process.env.CASTLE_AXE ? createRequire(import.meta.url).resolve('axe-core/axe.min.js') : null;
let gate=null;
let browser;
const webkitMode=process.argv.includes('--webkit');
const errors=[];
const cases=[];
async function launch(width,colorScheme='dark') {
  let draftScope='fixture-'+width;
  const context=await browser.newContext({viewport:{width,height:width===820?1100:width>=1100?1000:884},isMobile:width<600,hasTouch:width<1100,colorScheme,
    reducedMotion:'reduce',permissions:webkitMode?[]:['clipboard-read','clipboard-write']});
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const request=route.request();
    const url=new URL(request.url());
    if(url.pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader',draftScope}});
    if(url.pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
    if(url.pathname==='/api/workspace'&&request.method()==='GET')
      return route.fulfill({json:Number(url.searchParams.get('revision'))===snapshot.revision ? {unchanged:true} : snapshot});
    if(url.pathname==='/api/castle-availability'&&request.method()==='POST'){
      if(gate)await gate;
      if(unavailable){return route.fulfill({status:503,json:{error:'Could not confirm availability.'}});}
      const {status,...json}=await commitCastleOperation(request.postDataJSON(),'test-'+width,async()=>snapshot,async(revision,data)=>{
        if(revision!==snapshot.revision)return {conflict:true,...snapshot};
        snapshot={revision:revision+1,data};return snapshot;
      });
      return route.fulfill({status,json});
    }
    return route.fulfill({status:503,json:{error:'Synthetic workspace'}});
  });
  return {context,page,setScope:value=>{draftScope=value;}};
}

async function open(page) {
  await page.goto(origin);
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await nav.waitFor();
  const skip=page.getByRole('button',{name:'Skip',exact:true});
  if(await skip.isVisible())await skip.click();
  await nav.getByRole('button',{name:'Events',exact:true}).click();
  await page.getByRole('button',{name:/^Castle Battle/}).click();
  const finder=page.getByRole('region',{name:'Castle Battle Joiner Finder'});
  await finder.waitFor();
  return finder;
}
const count=(finder,n)=>finder.getByRole('heading',{name:n+' matching '+(n===1?'joiner':'joiners'),exact:true});
const row=(finder,id)=>finder.locator('[data-player="'+id+'"]');
const mark=(finder,id,status)=>row(finder,id).getByRole('button',{name:'Player '+id.toUpperCase()+' availability: '+status,exact:true});
const filter=(finder,label)=>finder.getByRole('group',{name:'Availability filter'}).getByRole('button',{name:label,exact:true});
const troop=(finder,label)=>finder.getByRole('button',{name:new RegExp('^\\d+ '+label)});

async function capture(page,label){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:captures+'/'+label+'.png'});
}
async function timeClick(page,target,id,next){
  await page.evaluate(({id,next})=>{
    window.statusLatency=undefined;
    const row=document.querySelector('[data-player="'+id+'"]');
    row.querySelector('[data-status]').addEventListener('click',()=>{
      const start=performance.now();
      const observer=new MutationObserver(()=>{
        if(row.querySelector('[data-status]').dataset.status===next){window.statusLatency=performance.now()-start;observer.disconnect();}
      });
      observer.observe(row,{attributes:true,subtree:true});
    },{once:true,capture:true});
  },{id,next});
  await target.click();
  await page.waitForFunction(()=>Number.isFinite(window.statusLatency));
  cases.push(await page.evaluate(()=>window.statusLatency));
}
const button = (scope,name)=>scope.getByRole('button',{name,exact:true});
async function alliances(finder,tags) {
  await finder.getByRole('button',{name:/^Alliance:/}).click();
  const dialog=finder.getByRole('dialog',{name:'Alliances'});
  if(tags==='all') await button(dialog,'Select all').click();
  else for (const checkbox of await dialog.getByRole('checkbox').all())
    await checkbox.setChecked(tags.includes(await checkbox.evaluate(el=>el.parentElement.textContent.trim())));
  await button(dialog,'Done').click();
}

async function audit(page) {
  if (!axePath) return;
  await page.addScriptTag({path:axePath});
  const violations=await page.evaluate(async()=>{
    const {violations}=await window.axe.run('.castle-finder',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});
    return violations.map(({id,nodes})=>({id,nodes:nodes.map(node=>node.target)}));
  });
  assert.deepEqual(violations,[]);
}

try {
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
  await mkdir(captures,{recursive:true});
  browser=await (webkitMode?webkit:chromium).launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  const device=await launch(390);
  const {page:a}=device;
  let af=await open(a);
  await alliances(af,['HOT']);
  assert.deepEqual(await af.locator('.castle-troops strong').allTextContents(),['4','3','4']);
  await count(af,5).waitFor();
  await troop(af,'Infantry').click();await troop(af,'Marksmen').click();await count(af,3).waitFor();
  await af.getByRole('switch',{name:'Norah joiners only'}).click();await count(af,2).waitFor();
  await af.getByRole('switch',{name:'Norah joiners only'}).click();
  await alliances(af,['hot']);await count(af,1).waitFor();
  await alliances(af,['HOT','hot']);await count(af,4).waitFor();
  await button(af,'Copy matching usernames').click();
  if (!webkitMode) assert.equal(await a.evaluate(()=>navigator.clipboard.readText()),'Player A [HOT]\nPlayer B [HOT]\nPlayer C [HOT]\nPlayer F [hot]');
  await alliances(af,'all');
  await count(af,4).waitFor();
  await alliances(af,['HOT']);

  const {page:b}=await launch(820);
  const bf=await open(b);
  await alliances(bf,['HOT']);
  await filter(bf,'Available').click();await count(bf,0).waitFor();
  let unblock;
  gate=new Promise(resolve=>{unblock=resolve;});
  try {
    await timeClick(a,mark(af,'a','Unknown'),'a','available');
    assert.equal(snapshot.revision,1,'UI must change before the network confirms');
  } finally {unblock();gate=null;}
  await count(bf,1).waitFor({timeout:12000});
  await button(af,'Player A full battle').click();
  await button(af,'Player A voice chat').click();
  await af.getByRole('button',{name:'1 full battle',exact:true}).waitFor();
  await af.getByRole('button',{name:'1 voice chat',exact:true}).waitFor();
  await mark(af,'a','Available').click();await mark(af,'a','Unavailable').waitFor();
  assert.equal(await button(af,'Player A full battle').getAttribute('aria-pressed'),'false');
  assert.equal(await button(af,'Player A voice chat').getAttribute('aria-pressed'),'true');
  await mark(af,'a','Unavailable').click();await mark(af,'a','Unknown').waitFor();

  await button(af,'Player A readiness details').click();
  const details=af.getByRole('dialog',{name:'Player A readiness'});
  await details.getByLabel('From').fill('12:00');
  await details.getByLabel('Until').fill('14:00');
  await details.getByLabel('Voice chat').selectOption('declined');
  await button(details,'Save readiness').click();
  await af.getByText('Partial · 12:00–14:00 UTC').waitFor();
  assert.equal(await a.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Player A readiness details');
  await af.getByRole('button',{name:/^More filters/}).click();
  const filters=af.getByRole('dialog',{name:'Joiner filters'});
  await filters.getByRole('checkbox',{name:'Partial availability'}).check();
  await filters.getByLabel('Language').selectOption('English');
  await filters.getByLabel('Voice chat').selectOption('unconfirmed');
  await filters.getByLabel('Search players').fill('Player A');
  await button(filters,'Done').click();await count(af,1).waitFor();
  await af.getByRole('button',{name:/^More filters/}).click();
  await button(filters,'Reset filters').click();
  await a.keyboard.press('Escape');await count(af,3).waitFor();

  await button(af,'Select').click();
  await button(af,'Select all visible').click();
  await filter(af,'Available').click();
  await af.getByText('0 selected',{exact:true}).waitFor();
  await filter(af,'All').click();
  await row(af,'b').getByRole('checkbox').check();
  await row(af,'c').getByRole('checkbox').check();
  await button(af,'Confirm full battle').click();
  await button(af,'2 full battle').waitFor();
  assert.equal(await button(af,'Player A full battle').getAttribute('aria-pressed'),'false');
  await button(af,'Undo').click();await button(af,'0 full battle').waitFor();
  await button(af,'More bulk actions').click();
  await button(af.getByRole('dialog',{name:'Bulk readiness'}),'Mark unavailable').click();
  await mark(af,'b','Unavailable').waitFor();
  await capture(a,'390-bulk-selection');
  await button(af,'Deselect all').click();
  assert.ok(await button(af,'Confirm voice').isDisabled());
  await button(af,'Exit selection').click();

  await af.getByText(/Synced/).waitFor();
  unavailable=true;
  await button(af,'Player B voice chat').click();
  await af.getByText(/Waiting to sync/).waitFor();
  assert.equal(await button(af,'Player B voice chat').getAttribute('aria-pressed'),'true');
  assert.equal(castleRecords(castleBoard(snapshot.data)).b.voice,'unknown');
  device.setScope('different-signed-session');
  af=await open(a);await mark(af,'b','Unavailable').waitFor();
  assert.equal(await button(af,'Player B voice chat').getAttribute('aria-pressed'),'false');
  device.setScope('fixture-390');
  af=await open(a);await af.getByText(/Waiting to sync/).waitFor();
  assert.equal(await button(af,'Player B voice chat').getAttribute('aria-pressed'),'true');
  unavailable=false;
  await button(af,'Retry').click();await af.getByText(/Synced/).waitFor();
  await filter(bf,'All').click();
  await bf.getByRole('button',{name:'1 voice chat',exact:true}).waitFor({timeout:12000});
  await button(af,'Dismiss readiness message').click();
  await a.evaluate(()=>window.scrollTo(0,0));
  await capture(a,'390-dark');
  await a.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  const lastAction = button(af,'Player C voice chat');
  await lastAction.scrollIntoViewIfNeeded();
  assert.ok(await lastAction.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
  }));
  await capture(a,'390-readiness-rows');
  await audit(a);
  await capture(b,'820-ipad-dark');

  await af.getByText('Battle availability',{exact:true}).click();
  await button(af,'Start new battle').click();
  await button(af.getByRole('dialog',{name:'Start new Castle Battle?'}),'Start battle').click();
  await mark(af,'b','Unknown').waitFor();
  assert.equal(await button(af,'Player B voice chat').getAttribute('aria-pressed'),'false');
  assert.equal(castleBoard(snapshot.data).battles.initial.records.b.voice,'confirmed');
  assert.deepEqual(snapshot.data.players,players);

  for(const [width,theme] of [[320,'dark'],[820,'light'],[1440,'light'],[1440,'dark']]){
    const {page}=await launch(width,theme);
    const finder=await open(page);
    await alliances(finder,['HOT']);
    await count(finder,5).waitFor();
    await capture(page,width+'-'+theme);
    if(width===1440) await audit(page);
    await page.close();
  }
  if (!webkitMode) {
    const extraPlayers=Array.from({length:660},(_,index)=>make('perf-'+index,index%2?'HOT':'ARC',troops));
    snapshot={revision:snapshot.revision+1,data:{...snapshot.data,players:[...players,...extraPlayers]}};
    const {page}=await launch(820);
    const finder=await open(page);
    await alliances(finder,'all');
    await count(finder,666).waitFor();
    await timeClick(page,mark(finder,'a','Unknown'),'a','available');
    await finder.getByText(/Synced/).waitFor();
    await page.close();
  }
  assert.deepEqual(errors,[]);
  assert.ok(cases.every(ms=>ms<100),'Optimistic display exceeded 100 ms: '+cases);
  console.log(JSON.stringify({status:'PASS',widths:[320,390,820,1440],tapToDomMs:cases.map(x=>Math.round(x*10)/10),axeChecked:Boolean(axePath)}));
}finally{await browser?.close();server.kill();}
