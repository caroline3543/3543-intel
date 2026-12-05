import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {castleBoard,castleRecords} from '../src/services/castleJoiners.js';

const {CASTLE_QA_ORIGIN:origin,CASTLE_QA_PASSWORD:password,CASTLE_QA_SHARE:share,
  CASTLE_QA_PROXY_SPKI:spki,HTTPS_PROXY:proxy}=process.env;
assert.match(origin||'',/^https:\/\/3573-caroline-[a-z0-9-]+-sunfire-castle-planner\.vercel\.app$/);
assert.ok(password&&share,'The protected preview and its QA credentials are required.');
const browser=await chromium.launch({proxy:proxy?{server:proxy}:undefined,args:spki?['--ignore-certificate-errors-spki-list='+spki]:[]});
const destination=process.env.CASTLE_CAPTURES||'castle-joiners-hosted';
const patchFields=['allianceTag','membershipStatus','troops','joinerHeroes'];
async function getWorkspace(context) {
  const response=await context.request.get(origin+'/api/workspace');
  assert.equal(response.status(),200);
  const result=await response.json();
  assert.ok(result.data.players.length>=2&&result.data.players.every(p=>/^QA /.test(p.username)),
    'Fixture edits are only allowed in the existing synthetic QA workspace');
  return result;
}

async function connect(){
  const context=await browser.newContext({viewport:{width:428,height:926},reducedMotion:'reduce',isMobile:true,hasTouch:true});
  assert.equal((await context.request.get(origin+'/?_vercel_share='+encodeURIComponent(share))).status(),200);
  const denied=await context.request.post(origin+'/api/castle-availability',{headers:{Origin:origin},data:{}});
  assert.equal(denied.status(),401);
  const login=await context.request.post(origin+'/api/session',{headers:{Origin:origin},data:{password}});
  assert.equal(login.status(),200);
  const crossOrigin=await context.request.post(origin+'/api/castle-availability',{headers:{Origin:'https://other.example'},data:{}});
  assert.equal(crossOrigin.status(),403);
  return context;
}

async function save(context,revision,data){
  const response=await context.request.post(origin+'/api/workspace',{headers:{Origin:origin},data:{revision,data}});
  assert.equal(response.status(),200,'The isolated workspace fixture save must succeed');
  return response.json();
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
  await finder.getByRole('button',{name:/^Alliance:/}).click();
  const alliances=finder.getByRole('dialog',{name:'Alliances'});
  for(const checkbox of await alliances.getByRole('checkbox').all())
    await checkbox.setChecked((await checkbox.evaluate(el=>el.parentElement.textContent.trim()))==='HOT');
  await alliances.getByRole('button',{name:'Done',exact:true}).click();
  return finder;
}
const mark=(finder,name,status)=>finder.getByRole('button',{name:name+' availability: '+status,exact:true});
let writer;
let original;
let fixturePlayers=[];
let fixtureSaved=false;
let finalRevision;
let latency;
try{
  await mkdir(destination,{recursive:true});
  writer=await connect();
  const reader=await connect();
  original=await getWorkspace(writer);
  fixturePlayers=original.data.players.slice(0,2);
  const seed=structuredClone(original.data);
  seed.players=seed.players.map(p=>fixturePlayers.some(row=>row.id===p.id)?
    {...p,allianceTag:'HOT',membershipStatus:'active',troops:{infantry:'Helios FC8',marksman:'Helios FC8'},joinerHeroes:[{hero:'Norah',skillLevel:5}]}:p);
  const seeded=await save(writer,original.revision,seed);
  fixtureSaved=true;
  const a=await writer.newPage(),b=await reader.newPage();
  const [af,bf]=await Promise.all([open(a),open(b)]);
  await af.getByText('Battle availability',{exact:true}).click();
  await af.getByRole('button',{name:'Start new battle'}).click();
  await af.getByRole('dialog',{name:'Start new Castle Battle?'}).getByRole('button',{name:'Start battle',exact:true}).click();
  await af.getByText('Synced',{exact:true}).waitFor();
  const [first]=fixturePlayers;
  await mark(af,first.username,'Unknown').evaluate(button=>{
    button.addEventListener('click',()=>{
      const start=performance.now();
      const observer=new MutationObserver(()=>{
        if(button.dataset.status==='available'){
          window.castleTapToDom=performance.now()-start;
          requestAnimationFrame(()=>requestAnimationFrame(()=>{window.castleTapToFrame=performance.now()-start;}));
          observer.disconnect();
        }
      });
      observer.observe(button,{attributes:true});
    },{once:true,capture:true});
  });
  await mark(af,first.username,'Unknown').click();
  await mark(af,first.username,'Available').waitFor();
  await a.waitForFunction(()=>Number.isFinite(window.castleTapToFrame));
  latency=await a.evaluate(()=>[window.castleTapToDom,window.castleTapToFrame].map(x=>Math.round(x*10)/10));
  await mark(bf,first.username,'Available').waitFor({timeout:16000});
  await bf.getByRole('group',{name:'Availability filter'}).getByRole('button',{name:'Available',exact:true}).click();
  await bf.getByRole('heading',{name:'1 matching joiner',exact:true}).waitFor();
  await b.screenshot({path:destination+'/428-cross-device.png',fullPage:true});
  const fresh=await open(b);
  await mark(fresh,first.username,'Available').waitFor();
  const after=await getWorkspace(reader);
  const board=castleBoard(after.data);
  assert.ok(after.revision>=seeded.revision+2);
  assert.equal(castleRecords(board)[first.id].status,'available');
  assert.ok(castleRecords(board)[first.id].updatedBy);
  await af.getByRole('button',{name:'Undo',exact:true}).click();
  await mark(fresh,first.username,'Unknown').waitFor({timeout:16000});
}finally{
  try {
    if(fixtureSaved){
      const latest=await getWorkspace(writer);
      const undo=structuredClone(latest.data);
      const prior=original.data.settings.castleAvailability;
      if(prior===undefined)delete undo.settings.castleAvailability;
      else undo.settings.castleAvailability=prior;
      undo.players=undo.players.map(player=>{
        const before=fixturePlayers.find(row=>row.id===player.id);
        if(!before)return player;
        for(const field of patchFields){
          if(Object.hasOwn(before,field))player[field]=before[field];else delete player[field];
        }
        return player;
      });
      finalRevision=(await save(writer,latest.revision,undo)).revision;
    }
  }finally{await browser.close();}
}
console.log(JSON.stringify({status:'PASS',devices:2,initialRevision:original.revision,finalRevision,
  tapToDomMs:latency[0],tapToFrameMs:latency[1],fixtureRestored:true,productionWrites:0}));
