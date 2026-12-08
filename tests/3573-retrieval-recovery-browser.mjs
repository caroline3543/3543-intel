import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');

// Scenarios against the real app with a signed-in leader and mocked /api routes:
//   A. shared storage and Sheets down, provider fine  -> saved on the device, survives reload
//   B. provider rejects our credential                -> plain message, roster untouched, diagnostics recorded
//   C. three of five alliances succeed                -> partial wording, retry offered
const origin='http://127.0.0.1:4193';
const output=process.env.RECOVERY_CAPTURE_DIR||'docs/incident-3573-retrieval/evidence';
await mkdir(output,{recursive:true});
const server=spawn('./node_modules/.bin/vite',['roster-site','--host','127.0.0.1','--port','4193','--strictPort'],{stdio:'ignore'});
const TAGS=['ARC','HOT','RKG','WAR','LUN'];
const errors=[];
const players=TAGS.map((allianceTag,index)=>({
  id:String(index+1),username:'Fixture '+(index+1),fid:String(820000001+index),allianceTag,notes:'organiser note '+index,troops:{},
  membershipLastSuccessfulAt:new Date(Date.now()-5*86400000).toISOString(),
}));
const fixture={players,settings:{stateId:'3573'},events:[],customRoles:[]};
const rosterFor=(tag,index)=>({source:'whiteoutstats',retrieved_at:new Date().toISOString(),data:{
  ok:true,fresh:true,kid:3573,tag,cached_at:new Date(Date.now()-1000).toISOString(),alliance:{kid:3573,abbr:tag,count:2},
  members:[{chief_id:String(820000001+index),kid:3573,nick_name:'Fixture '+(index+1)},{chief_id:String(830000001+index),kid:3573,nick_name:'Recruit '+tag}],
}});
const ndjson=(events)=>events.map(event=>JSON.stringify(event)).join('\n')+'\n';
function refreshBody(scenario){
  const correlationId='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  if(scenario==='auth'){
    const results=TAGS.map(tag=>({tag,status:502,category:'auth_rejected',providerStatus:401,attempts:1,durationMs:210,received:null,accepted:0}));
    return ndjson([{type:'started',correlationId},...TAGS.map(tag=>({type:'alliance',tag,verified:false,category:'auth_rejected'})),
      {type:'result',status:502,data:{error:'x',category:'auth_rejected',correlationId,retrieval:{correlationId,mode:'direct',results,remote:'unavailable'}}}]);
  }
  const ok=scenario==='partial'?['ARC','HOT','RKG']:TAGS;
  const results=TAGS.map((tag,i)=>ok.includes(tag)?{tag,status:200,category:null,providerStatus:null,attempts:1,durationMs:300,received:2,accepted:2}
    :{tag,status:502,category:'server_error',providerStatus:503,attempts:2,durationMs:3100,received:null,accepted:0});
  const snapshots=Object.fromEntries(ok.map(tag=>[tag,rosterFor(tag,TAGS.indexOf(tag))]));
  return ndjson([{type:'started',correlationId},...TAGS.map(tag=>({type:'alliance',tag,verified:ok.includes(tag),category:ok.includes(tag)?null:'server_error'})),
    {type:'result',status:200,data:{persistence:'pending',succeeded:ok,unavailable:TAGS.filter(tag=>!ok.includes(tag)),found:ok.length*2,snapshots,
      retrieval:{correlationId,mode:'direct',received:ok.length*2,accepted:ok.length*2,results,remote:'unavailable'}}}]);
}
let browser;
try{
  for(let i=0;i<80;i++){
    try{if((await fetch(origin)).ok)break;}catch{}
    if(i===79)throw Error('Preview server unavailable');
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
  for(const scenario of ['recovery','auth','partial']){
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(scenario+': '+error.message));
    let cloudDown=false,refreshCalls=0;
    await page.route('**/api/**',route=>{
      const {pathname}=new URL(route.request().url());
      if(pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
      if(pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
      if(pathname==='/api/membership-refresh')return route.fulfill({json:{refresh:null}});
      if(pathname==='/api/workspace')return cloudDown?route.fulfill({status:503,json:{code:'storage_restricted'}}):
        route.fulfill({json:{data:fixture,revision:1,updatedAt:new Date().toISOString()}});
      if(pathname==='/api/player-spreadsheet')return cloudDown?route.fulfill({status:503,json:{error:'sheets unavailable'}}):
        route.fulfill({json:{connected:false}});
      if(pathname==='/api/priority-roster-refresh'){
        refreshCalls++;
        return route.fulfill({status:200,headers:{'content-type':'application/x-ndjson'},body:refreshBody(scenario)});
      }
      return route.fulfill({status:503,json:{error:'mock'}});
    });
    const skipTour=async()=>{const tour=page.getByRole('dialog',{name:/Load your alliances/i});if(await tour.isVisible().catch(()=>false))await tour.getByRole('button',{name:'Skip'}).click();};
    await page.goto(origin);
    await skipTour();
    await page.getByText('5 active players',{exact:true}).waitFor();
    cloudDown=true;                                   // from here Supabase and Google Sheets are both unavailable
    await page.getByRole('button',{name:'More workspace actions'}).click();
    const panel=page.getByRole('dialog',{name:'Workspace'});
    await panel.getByRole('button',{name:'Refresh player data',exact:true}).click();
    if(scenario==='recovery'){
      await panel.getByText(/Player information saved locally\. Cross-device sync is unavailable\./).first().waitFor({timeout:15000});
      await panel.locator('summary').filter({hasText:'Player updates'}).click();
      await panel.getByText(/Player data on this device · saved on this device/).waitFor();
      await panel.getByText(/Last complete roster refresh · /).waitFor();
      await page.screenshot({path:`${output}/browser-A-supabase-sheets-down.png`});
      await page.getByRole('button',{name:'Close Workspace'}).click();
      await page.getByText('10 active players',{exact:true}).waitFor({timeout:10000});
      await page.reload();                            // browser reload while the cloud is still down
      await skipTour();
      await page.getByText('10 active players',{exact:true}).waitFor({timeout:15000});
      assert.equal(refreshCalls,1,'one refresh only');
    }
    if(scenario==='auth'){
      await panel.getByText(/rejected our authentication/).first().waitFor({timeout:15000});
      await panel.getByText(/Your existing roster is unchanged\./).first().waitFor();
      await panel.locator('summary').filter({hasText:'Refresh history'}).click();
      await panel.locator('summary').filter({hasText:'Technical details'}).first().click();
      await panel.getByText('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee').first().waitFor();
      await panel.getByText(/auth_rejected \(HTTP 401\)/).first().waitFor();
      assert.equal(await panel.getByRole('button',{name:'Refresh player data',exact:true}).isEnabled(),true,'refresh stays available');
      await page.screenshot({path:`${output}/browser-B-auth-rejected.png`});
      await page.getByRole('button',{name:'Close Workspace'}).click();
      await page.getByText('5 active players',{exact:true}).waitFor();     // roster untouched
    }
    if(scenario==='partial'){
      await panel.getByText(/3 of 5 alliance lists refreshed/).first().waitFor({timeout:15000});
      await panel.getByText(/Retry WAR, LUN/).first().waitFor();
      await panel.getByRole('button',{name:'Retry failed alliances'}).waitFor();
      await panel.locator('summary').filter({hasText:'Player updates'}).click();
      await panel.getByText(/Last complete roster refresh · not yet recorded on this device/).waitFor();
      await page.screenshot({path:`${output}/browser-C-partial.png`});
      await page.getByRole('button',{name:'Close Workspace'}).click();
      await page.getByText('8 active players',{exact:true}).waitFor();     // 5 + 3 new recruits; failed alliances untouched
    }
    await context.close();
    console.log('scenario passed:',scenario);
  }
  assert.deepEqual(errors,[],'no page errors');
  console.log('retrieval recovery browser scenarios passed');
}finally{
  await browser?.close();
  server.kill();
}
