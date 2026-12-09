import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {chromium,webkit} from 'playwright';
import {plannerKey} from '../src/services/eventPlanner.js';

const port=process.argv.includes('--webkit')?4255:4254,origin='http://127.0.0.1:'+port;
const fixtureServer=spawn('./node_modules/.bin/vite',['roster-site','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'ignore'});
const output=process.env.PLAYER_MANAGEMENT_CAPTURE_DIR;
const at=new Date().toISOString();
const date=new Date(Date.now()+7*86_400_000).toISOString().slice(0,10);
const destination=plannerKey('foundry','ARC',1);
const workspace={
  players:[
    {id:'first',fid:'35730001',username:'새봄',alias:'North Star',pastUsernames:['Earlier name'],allianceTag:'ARC',allianceRank:'R4',
      membershipLastSuccessfulAt:at,troops:{infantry:'Helios FC6',lancer:'T10'},joinerHeroes:[{hero:'Norah',skillLevel:5}]},
    {id:'second',fid:'35730002',username:'New Spring',alias:'North Star',allianceTag:'HOT',membershipLastSuccessfulAt:at,troops:{infantry:'T9'}},
    {id:'third',fid:'35730003',username:'Held Player',allianceTag:'ARC',membershipLastSuccessfulAt:at,troops:{infantry:'Helios FC6',lancer:'T10'}},
  ],
  settings:{stateId:'3573',castleAvailability:{active:'fixture',battles:{fixture:{records:{third:{status:'unavailable'}}}}}},
  foundry:{eventPlans:{[destination]:{occurrenceId:destination+':scheduled',date,time:'14:00',registrations:{},registeredUnder:{},teams:{},assignments:{}}}},
  events:[],customRoles:[],
};
const webKit=process.argv.includes('--webkit');
let browser;

try{
  if(output)await mkdir(output,{recursive:true});
  function capture(page,name){return output?page.screenshot({path:output+'/'+name+'.png'}):Promise.resolve();}
  for(let attempt=0;;attempt++){
    if(await fetch(origin).then(r=>r.ok).catch(()=>false))break;
    if(attempt>=60)throw Error('Vite did not start');
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  browser=await (webKit?webkit:chromium).launch({executablePath:webKit?undefined:process.env.CHROMIUM_EXECUTABLE_PATH});
  for(const [width,height] of [[320,720],[390,844],[768,1024],[1024,768],[1440,900]]){
    if(process.env.PLAYER_TEST_WIDTH&&width!==Number(process.env.PLAYER_TEST_WIDTH))continue;
    let state=structuredClone(workspace),revision=1,writes=0,outage=false,signedIn=true,workspaceReads=0;
    const context=await browser.newContext({viewport:{width,height},hasTouch:width<=1024,isMobile:width<600});
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>localStorage.setItem('caroline3573_preferences_v1',JSON.stringify({tutorialSeen:true})));
    await page.route('**/api/**',async route=>{
      const request=route.request(),{pathname}=new URL(request.url());
      if(pathname==='/api/session')return route.fulfill({json:signedIn?{authenticated:true,role:'leader',organiser:'Example',
        draftScope:{workspace:'3573-leaders',principal:'player-search-fixture'}}:{authenticated:false,role:null}});
      if(pathname==='/api/workspace'){
        workspaceReads++;
        if(outage)return route.fulfill({status:503,json:{code:'storage_restricted',error:'fixture diagnostic'}});
        if(request.method()==='POST'){
          const content=request.postDataJSON();
          assert.equal(content.revision,revision);
          writes++;
          state=content.encoded?JSON.parse(gunzipSync(Buffer.from(content.encoded,'base64')).toString('utf8')):content.data;
          revision++;
          return route.fulfill({json:{confirmed:true,updatedAt:at,revision}});
        }
        return route.fulfill({json:{data:state,updatedAt:at,revision}});
      }
      if(pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
      if(pathname==='/api/membership-refresh')return route.fulfill({json:{refresh:null}});
      return route.fulfill({status:503,json:{}});
    });
    await page.goto(origin);
    await page.getByText('3 active players',{exact:true}).waitFor();
    const nav=page.getByRole('navigation',{name:'Main navigation'});
    await nav.getByRole('button',{name:'Compare'}).click();
    const trigger=page.getByRole('button',{name:'Find a player',exact:true});
    await trigger.focus();await page.keyboard.press('Enter');
    const search=page.getByRole('dialog',{name:'Find a player'}),input=search.getByRole('combobox');
    await input.waitFor();
    assert.ok(await input.evaluate(el=>el===document.activeElement));
    await input.fill('3573000');
    await search.getByText('No matching players found.').waitFor();
    await search.getByRole('button',{name:'Clear player search'}).click();
    await input.fill('North Star');
    const results=search.getByRole('option');
    assert.equal(await results.count(),2);
    await results.filter({hasText:'ID 35730001'}).waitFor();
    if(width===320){
      // A short visual viewport leaves room for only one result, as with an on-screen keyboard.
      await page.setViewportSize({width,height:240});
      await input.press('ArrowDown');
      await input.press('ArrowDown');
      await input.press('ArrowUp');
      const selected=results.filter({hasText:'ID 35730001'});
      const selectedBox=await selected.boundingBox();
      const headerBox=await search.locator('header').boundingBox();
      assert.ok(selectedBox.y>=headerBox.y+headerBox.height,'Keyboard selection must clear the sticky heading');
      await page.setViewportSize({width,height});
    }
    if(width===390)await capture(page,'3573-iteration4-iphone-search');
    if(width===768)await capture(page,'3573-iteration4-ipad-search');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await input.fill('Earlier name');
    await page.keyboard.press('ArrowDown');
    assert.ok(await input.getAttribute('aria-activedescendant'));
    await page.keyboard.press('Enter');
    await search.getByRole('button',{name:'View profile'}).click();
    const profile=page.getByRole('dialog',{name:'Player profile: 새봄'});
    await profile.waitFor();
    await profile.getByRole('button',{name:'Close profile'}).click();
    await profile.waitFor({state:'detached'});
    assert.equal(await nav.getByRole('button',{name:'Compare'}).getAttribute('aria-current'),'page');
    assert.ok(await trigger.evaluate(el=>el===document.activeElement));
    await trigger.click();await input.fill('35730001');await results.first().click();
    if(width===1440){
      if(!webKit){
        await context.grantPermissions(['clipboard-read','clipboard-write']);
        await search.getByRole('button',{name:'Copy player ID'}).click();
        await search.getByText('Player ID copied.').waitFor();
        assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'35730001');
      }
      await search.getByRole('button',{name:'View changes'}).click();
      await search.getByRole('heading',{name:'Changes',exact:true}).waitFor();
      await search.getByRole('button',{name:'‹ Player actions'}).click();
      await capture(page,'3573-iteration4-desktop-actions');
      await search.getByRole('button',{name:'Edit profile'}).click();
      await profile.getByRole('textbox',{name:'Nickname'}).waitFor();
      await profile.getByRole('button',{name:'Cancel',exact:true}).click();
      await profile.getByRole('button',{name:'Close profile'}).click();
      await trigger.click();await input.fill('35730001');await results.first().click();
      await search.getByRole('button',{name:'Add to event plan'}).click();
      const confirm=search.getByRole('button',{name:'Confirm registration'});
      assert.equal(await confirm.isDisabled(),true);
      await search.getByLabel('Destination').selectOption(destination);
      assert.equal(await confirm.isDisabled(),true);
      await search.getByLabel('Registration role').selectOption('sub');
      assert.equal(writes,0);
      await confirm.click();
      try{await search.getByText('Shared roster changes verified.').waitFor();}
      catch(error){console.error({dialog:await search.innerText(),writes,revision,errors});throw error;}
      assert.equal(writes,1);
      assert.equal(state.foundry.eventPlans[destination].registrations.first,'sub');
      assert.equal(Object.keys(state.foundry.eventPlans[destination].teams).length,0);
    }
    await page.keyboard.press('Escape');
    await search.waitFor({state:'detached'});
    await nav.getByRole('button',{name:'Members'}).click();
    const views=page.getByRole('region',{name:'Saved roster views'});
    await views.getByRole('button',{name:'Helios players'}).click();
    await page.getByText(/Showing 2 of 2 players/).waitFor();
    await page.getByRole('button',{name:'☷ Options',exact:true}).click();
    await page.getByRole('button',{name:/^Filters/}).click();
    const filters=page.getByRole('dialog',{name:'Roster filters'});
    await filters.getByLabel('Current Castle Battle availability').selectOption('unknown');
    await filters.getByRole('checkbox',{name:/Norah/}).check();
    await filters.getByRole('button',{name:'Show 1 players'}).click();
    await views.getByText('Manage views',{exact:true}).click();
    await views.getByRole('button',{name:'Save current view'}).click();
    await views.getByLabel('View name').fill('Castle candidates');
    await views.getByRole('button',{name:'Save view',exact:true}).click();
    await views.getByText('View saved on this device.').waitFor();
    await page.reload();
    await views.getByRole('button',{name:'Castle candidates',exact:true}).click();
    await page.getByText(/Showing 1 of 1 players/).waitFor();
    assert.equal(await page.getByRole('button',{name:'Open 새봄',exact:true}).count(),1);
    if(width===390)await capture(page,'3573-iteration4-iphone-views');
    await views.getByText('Manage views',{exact:true}).click();
    await views.getByRole('button',{name:'Rename Castle candidates'}).click();
    await views.getByLabel('View name').fill('Norah candidates');
    await views.getByRole('button',{name:'Save view',exact:true}).click();
    await views.getByRole('button',{name:'Delete Norah candidates'}).click();
    await views.getByText('View deleted.').waitFor();
    assert.equal(await views.getByRole('button',{name:'Norah candidates',exact:true}).count(),0);
    if(width===390){
      outage=true;
      await page.reload();
      await trigger.click();
      await search.getByText('Showing previously retrieved players.').waitFor();
      await input.fill('새봄');
      await results.first().click();
      assert.equal(await search.getByRole('button',{name:'Add to event plan'}).count(),0);
      const reads=workspaceReads;
      outage=false;
      await search.getByRole('button',{name:'Close player search'}).click();
      await page.getByRole('button',{name:'More workspace actions'}).click();
      const panel=page.getByRole('dialog',{name:'Workspace'});
      await panel.locator('summary').filter({hasText:'Cross-device sync'}).click();
      await panel.getByRole('button',{name:'Check shared changes'}).click();
      await panel.getByText('Up to date',{exact:true}).waitFor();
      assert.ok(workspaceReads>reads);
      await panel.getByRole('button',{name:'Close Workspace'}).click();
      await trigger.click();await input.fill('새봄');await results.first().click();
      await search.getByRole('button',{name:'Add to event plan'}).waitFor();
      signedIn=false;
      await page.reload();
      await page.getByRole('heading',{name:/Caroline.s roster/}).waitFor();
      assert.equal(await trigger.count(),0);
    }
    assert.deepEqual(errors,[]);
    assert.equal(writes,width===1440?1:0);
    console.log('Search, identity, scope and saved views verified at '+width+'×'+height);
    await context.close();
  }
}finally{
  await browser?.close();
  fixtureServer.kill();
}
