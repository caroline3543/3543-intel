import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {commitCastleOperation} from '../roster-site/server/castleOperation.js';
import {castleBoard} from '../src/services/castleJoiners.js';

const origin='http://127.0.0.1:4201';
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4201','--strictPort'],{stdio:'inherit'});
const captures=process.env.CASTLE_CAPTURES||'castle-joiners-captures';
const make=(id,tag,keys,norah=false,membershipStatus)=>({id,username:'Player '+id.toUpperCase(),allianceTag:tag,
  troops:Object.fromEntries(keys.map(key=>[key,'Helios FC8'])),joinerHeroes:norah?[{hero:'Norah',skillLevel:5}]:[],membershipStatus});
const troops=['infantry','lancer','marksman'];
const players=[make('a','HOT',troops,true),make('b','HOT',['infantry','marksman'],true),make('c','HOT',troops),
  make('d','HOT',['lancer','infantry']),make('e','HOT',['marksman']),make('f','hot',troops),
  make('g','HOT',troops,true,'transferred_out'),make('h','HOT',[]),...['ARC','RKG','WAR','LUN'].map(tag=>make(tag,tag,[]))];
let snapshot={revision:1,data:{players,events:[],customRoles:[],settings:{stateId:'3573'}}};
let failNext=false;
let gate=null;
let browser;
const errors=[];
const cases=[];
async function launch(width) {
  const context=await browser.newContext({viewport:{width,height:884},isMobile:true,hasTouch:true,
    reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const request=route.request();
    const url=new URL(request.url());
    if(url.pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
    if(url.pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
    if(url.pathname==='/api/workspace'&&request.method()==='GET')
      return route.fulfill({json:Number(url.searchParams.get('revision'))===snapshot.revision ? {unchanged:true} : snapshot});
    if(url.pathname==='/api/castle-availability'&&request.method()==='POST'){
      if(gate)await gate;
      if(failNext){failNext=false;return route.fulfill({status:503,json:{error:'Could not confirm availability.'}});}
      const {status,...json}=await commitCastleOperation(request.postDataJSON(),'test-'+width,async()=>snapshot,async(revision,data)=>{
        if(revision!==snapshot.revision)return {conflict:true,...snapshot};
        snapshot={revision:revision+1,data};return snapshot;
      });
      return route.fulfill({status,json});
    }
    return route.fulfill({status:503,json:{error:'Synthetic workspace'}});
  });
  return {context,page};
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
  await page.screenshot({path:captures+'/'+label+'.png',fullPage:true});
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
try {
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
  await mkdir(captures,{recursive:true});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  const {page:a}=await launch(390);
  const af=await open(a);
  const alliance=af.getByRole('combobox',{name:'Alliance'});
  await alliance.selectOption('HOT');
  assert.deepEqual(await af.locator('.castle-troops strong').allTextContents(),['4','3','4']);
  await count(af,5).waitFor();
  await troop(af,'Infantry').click();await troop(af,'Marksmen').click();await count(af,3).waitFor();
  await capture(a,'390-finder');
  await af.getByRole('switch',{name:'Norah joiners only'}).click();await count(af,2).waitFor();
  await af.getByRole('switch',{name:'Norah joiners only'}).click();
  await alliance.selectOption('hot');await count(af,1).waitFor();
  assert.equal(await row(af,'a').count(),0);
  await alliance.selectOption('');await count(af,4).waitFor();
  await af.getByRole('button',{name:'Copy 4 usernames',exact:true}).click();
  assert.equal(await a.evaluate(()=>navigator.clipboard.readText()),'Player A [HOT]\nPlayer B [HOT]\nPlayer C [HOT]\nPlayer F [hot]');
  await alliance.selectOption('HOT');
  assert.equal(await troop(af,'Infantry').getAttribute('aria-pressed'),'true');
  const {page:b}=await launch(428);
  const bf=await open(b);
  await bf.getByRole('combobox',{name:'Alliance'}).selectOption('HOT');
  await filter(bf,'Available').click();await count(bf,0).waitFor();
  let unblock;
  gate=new Promise(resolve=>{unblock=resolve;});
  try {
    await timeClick(a,mark(af,'a','Unknown'),'a','available');
    assert.equal(snapshot.revision,1,'UI must change before the network confirms');
    assert.equal(await row(af,'a').locator('button[data-status]').getAttribute('data-status'),'available');
  } finally {unblock();gate=null;}
  await count(bf,1).waitFor({timeout:12000});
  await af.getByRole('button',{name:'Undo',exact:true}).waitFor();
  await timeClick(a,mark(af,'a','Available'),'a','unavailable');
  await af.getByText('Player A · Unavailable',{exact:true}).waitFor();
  await filter(af,'Unavailable').click();await count(af,1).waitFor();
  await mark(af,'a','Unavailable').click();await count(af,0).waitFor();
  await af.getByRole('button',{name:'Undo',exact:true}).waitFor();
  await af.getByRole('button',{name:'Undo',exact:true}).click();await count(af,1).waitFor();
  await af.getByText('Player A · Unavailable',{exact:true}).waitFor();
  const refreshed=await open(a);
  assert.equal(await refreshed.getByRole('combobox',{name:'Alliance'}).inputValue(),'HOT');
  assert.equal(await troop(refreshed,'Infantry').getAttribute('aria-pressed'),'true');
  await mark(refreshed,'a','Unavailable').waitFor();
  failNext=true;
  await mark(refreshed,'a','Unavailable').click();
  await refreshed.getByRole('alert').getByText('Could not confirm availability.').waitFor();
  await mark(refreshed,'a','Unavailable').waitFor();
  await refreshed.getByRole('button',{name:'Retry',exact:true}).click();
  await refreshed.getByText('Player A · Available',{exact:true}).waitFor();
  await row(refreshed,'a').getByRole('button',{name:'Reset Player A to Unknown'}).click();
  await refreshed.getByText('Player A · Unknown',{exact:true}).waitFor();
  await mark(refreshed,'b','Unknown').click();
  await refreshed.getByText('Player B · Available',{exact:true}).waitFor();
  await mark(refreshed,'c','Unknown').click();
  await refreshed.getByText('Player C · Available',{exact:true}).waitFor();
  await mark(refreshed,'c','Available').click();
  await refreshed.getByText('Player C · Unavailable',{exact:true}).waitFor();
  await refreshed.getByRole('button',{name:'Dismiss availability message',exact:true}).click();
  await capture(a,'390-availability');
  await refreshed.getByText('Battle availability',{exact:true}).click();
  await refreshed.getByRole('button',{name:'Start new battle'}).click();
  await refreshed.getByText('New Castle Battle started.').waitFor();
  await mark(refreshed,'b','Unknown').waitFor();
  assert.equal(castleBoard(snapshot.data).battles.initial.records.b.status,'available');
  assert.equal(await filter(bf,'Available').getAttribute('aria-pressed'),'true');
  await count(bf,0).waitFor({timeout:12000});
  await filter(bf,'All').click();
  await troop(bf,'Infantry').click();await troop(bf,'Marksmen').click();
  await capture(b,'428-new-battle');
  const {page:small}=await launch(320);
  const sf=await open(small);
  await sf.getByRole('combobox',{name:'Alliance'}).selectOption('HOT');
  await troop(sf,'Infantry').click();await troop(sf,'Marksmen').click();
  await capture(small,'320-finder');
  assert.deepEqual(errors,[]);
  assert.ok(cases.every(ms=>ms<100),'Optimistic display exceeded 100 ms: '+cases);
  console.log(JSON.stringify({status:'PASS',widths:[320,390,428],tapToDomMs:cases.map(x=>Math.round(x*10)/10)}));
}finally{await browser?.close();server.kill();}
