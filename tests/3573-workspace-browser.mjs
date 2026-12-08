import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';

const origin='http://127.0.0.1:4192';
const output=process.env.WORKSPACE_CAPTURE_DIR||'workspace-captures';
await mkdir(output,{recursive:true});
const server=spawn('./node_modules/.bin/vite',['roster-site','--host','127.0.0.1','--port','4192','--strictPort'],{stdio:'ignore'});
const errors=[];
const players=['ARC','HOT','RKG','WAR','LUN'].map((allianceTag,index)=>({
  id:String(index+1),username:'Fixture '+(index+1),fid:String(820000001+index),allianceTag,notes:'',troops:{},
  membershipLastSuccessfulAt:new Date().toISOString()
}));
const fixture={players,settings:{stateId:'3573'},events:[],customRoles:[]};
const url='https://docs.google.com/spreadsheets/d/test/private';
let browser;
try{
  for(let i=0;i<80;i++){
    try{if((await fetch(origin)).ok)break;}catch{}
    if(i===79)throw Error('Preview server unavailable');
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  browser=await (process.argv.includes('--webkit')?webkit:chromium).launch({
    executablePath:process.argv.includes('--webkit')?undefined:process.env.CHROMIUM_EXECUTABLE_PATH
  });
  for(const [width,height] of [[375,812],[390,844],[430,932],[768,1024],[1024,768],[1440,900]]){
    const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<1100,acceptDownloads:true});
    page.on('pageerror',error=>errors.push(error.message));
    let fails=false,empty=false,refreshes=0,workspaceReads=0,revision=1,sheetSyncs=0;
    await page.route('**/api/**',route=>{
      const request=route.request(),{pathname,searchParams}=new URL(request.url());
      if(pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
      if(pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
      if(pathname==='/api/membership-refresh')return route.fulfill({json:{refresh:null}});
      if(pathname==='/api/workspace'){
        workspaceReads++;
        return fails?route.fulfill({status:503,json:{code:'storage_restricted',error:'database raw failure 42P01'}}):
          route.fulfill({json:{data:fixture,revision,updatedAt:new Date(Date.now()-12*60000).toISOString()}});
      }
      if(pathname==='/api/player-spreadsheet'&&request.method()==='POST'){
        sheetSyncs++;
        return route.fulfill({json:{connected:true,canSync:true,preview:true,url}});
      }
      if(pathname==='/api/player-spreadsheet')return route.fulfill({json:{
        connected:true,canSync:true,url,lastSyncedAt:new Date().toISOString(),
        ...(empty&&searchParams.get('fallback')==='1'&&{players})
      }});
      if(pathname==='/api/priority-roster-refresh'){
        refreshes++;
        return route.fulfill({status:429,json:{error:'internal provider 429 object'}});
      }
      return route.fulfill({status:503,json:{error:'mock'}});
    });
    await page.goto(origin);
    const tour=page.getByRole('dialog',{name:/Load your alliances/i});
    if(await tour.isVisible())await tour.getByRole('button',{name:'Skip'}).click();
    await page.getByText('5 active players',{exact:true}).waitFor();
    if(await tour.isVisible())await tour.getByRole('button',{name:'Skip'}).click();
    const open=page.getByRole('button',{name:'More workspace actions'});
    await open.click();
    const panel=page.getByRole('dialog',{name:'Workspace'});
    await panel.getByRole('button',{name:'Refresh player data',exact:true}).waitFor();
    const regions=await panel.locator(':scope > .ws-card').count();
    assert.ok(regions>=5);
    assert.deepEqual(await panel.locator('.ws-refresh,.ws-services,.ws-transfer,.ws-actions,.ws-signout')
      .evaluateAll(cards=>cards.map(card=>card.className.split(' ').at(-1))),
      ['ws-refresh','ws-services','ws-transfer','ws-actions','ws-signout']);
    const spreadsheet=panel.locator('summary').filter({hasText:'Player spreadsheet'});
    await spreadsheet.getByText('Connected',{exact:true}).waitFor();
    await spreadsheet.click();
    await panel.getByRole('link',{name:'Open player spreadsheet'}).waitFor();
    await panel.getByRole('button',{name:'Sync spreadsheet changes'}).click();
    await panel.getByText(/Connection checked/).waitFor();
    assert.equal(sheetSyncs,1);
    const refreshButton=panel.getByRole('button',{name:'Refresh player data',exact:true});
    assert.equal(await refreshButton.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(245, 173, 54)');
    assert.ok((await refreshButton.boundingBox()).height>=44);
    if(width===1440){
      await page.keyboard.press('Escape');
      await panel.waitFor({state:'detached'});
      assert.equal(await open.evaluate(element=>document.activeElement===element),true);
      await page.evaluate(()=>{document.documentElement.style.zoom='200%';});
      await open.click();
      await refreshButton.waitFor();
      const fit=await panel.evaluate(element=>element.scrollWidth<=element.clientWidth+1);
      assert.ok(fit,'Workspace must stay within its panel at 200% zoom');
      await page.screenshot({path:output+'/workspace-1440-zoom.png'});
      await page.evaluate(()=>{document.documentElement.style.zoom='';});
    }
    await panel.getByRole('button',{name:'Close Workspace'}).click();
    await page.evaluate(()=>{
      const original=window.fetch.bind(window);
      const events=[];
      window.fixtureTags=[];
      window.finishFixtureRefresh=()=>events.shift()?.();
      window.fetch=(url, options)=>{
        if(url!=='/api/priority-roster-refresh'||window.fixtureTags.length>=2)return original(url,options);
        const {tags}=JSON.parse(options.body);
        window.fixtureTags.push(tags);
        const encoder=new TextEncoder();
        return Promise.resolve(new Response(new ReadableStream({start(controller){
          const send=event=>controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));
          const first=window.fixtureTags.length===1;
          send({type:'alliance',tag:tags[0],verified:true});
          events.push(()=>{
            const succeeded=first?tags.slice(0,-1):tags;
            const unavailable=first?tags.slice(-1):[];
            send({type:'result',status:200,data:{succeeded,unavailable,found:5,missing:0,queued:0}});
            controller.close();
          });
        }}),{headers:{'Content-Type':'application/x-ndjson'}}));
      };
    });
    await page.getByRole('button',{name:'Refresh player data from Members'}).click();
    await open.click();
    await panel.getByText('1 of 5 alliances responded',{exact:true}).waitFor();
    await panel.getByText('ARC · Received',{exact:true}).waitFor();
    await panel.getByText('HOT · Checking',{exact:true}).waitFor();
    await page.screenshot({path:output+'/workspace-'+width+'-progress.png'});
    await page.evaluate(()=>window.finishFixtureRefresh());
    await panel.getByRole('button',{name:'Retry failed alliances'}).click();
    // The cross-tab refresh lock is acquired asynchronously, so the request follows the click.
    await page.waitForFunction(()=>window.fixtureTags.length>=2);
    assert.deepEqual(await page.evaluate(()=>window.fixtureTags[1]),['LUN']);
    revision++;
    await page.evaluate(()=>window.finishFixtureRefresh());
    await panel.getByRole('status').filter({hasText:/1 of 1 alliance lists refreshed.*No changes to player names/}).waitFor();
    await panel.locator('summary').filter({hasText:'Refresh history'}).click();
    await panel.getByText(/4 of 5 alliance lists refreshed/).waitFor();
    await panel.locator('summary').filter({hasText:'Refresh history'}).click();
    await spreadsheet.click();
    await panel.getByRole('button',{name:'Sync spreadsheet changes'}).waitFor();
    assert.equal(await panel.getByText('Refresh usernames',{exact:true}).count(),0);
    assert.equal(await panel.getByText('Planning spreadsheet',{exact:true}).count(),0);
    assert.equal(await panel.getByRole('link',{name:'Open player spreadsheet'}).getAttribute('href'),url);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await page.screenshot({path:output+'/workspace-'+width+'-healthy.png'});
    await spreadsheet.click();
    await panel.locator('summary').filter({hasText:'Cross-device sync'}).click();
    await panel.getByText('Up to date',{exact:true}).waitFor();
    await panel.getByRole('button',{name:'Backups',exact:true}).click();
    const download=page.waitForEvent('download');
    await panel.getByRole('button',{name:'Download current device backup'}).click();
    assert.match((await download).suggestedFilename(),/^3573-device-backup/);
    await page.screenshot({path:output+'/workspace-'+width+'-details.png'});
    await panel.getByRole('button',{name:'Export roster',exact:true}).click();
    await panel.getByRole('button',{name:'Current Members filters'}).waitFor();
    await panel.getByRole('combobox',{name:'Alliance to export'}).selectOption('HOT');
    assert.equal(await panel.getByRole('button',{name:'Export alliance'}).isEnabled(),true);
    await panel.getByRole('button',{name:'Export roster',exact:true}).click();
    await panel.getByRole('button',{name:'Backups',exact:true}).click();
    await panel.getByRole('button',{name:'Refresh player data'}).click();
    await panel.getByRole('status').filter({hasText:/reached the current update limit/}).waitFor();
    assert.equal(await panel.getByRole('button',{name:'Refresh temporarily paused'}).isDisabled(),true);
    assert.equal(refreshes,1);
    assert.doesNotMatch(await panel.innerText(),/internal provider|429/);
    await panel.locator('summary').filter({hasText:'Cross-device sync'}).click();
    await panel.getByRole('button',{name:'Backups',exact:true}).click();
    await page.screenshot({path:output+'/workspace-'+width+'-paused.png'});
    await panel.getByRole('button',{name:'Close Workspace'}).click();
    fails=true;
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await open.click();
    await panel.locator('summary').filter({hasText:'Cross-device sync'}).click();
    await panel.getByRole('heading',{name:'Saving changes is temporarily limited'}).waitFor();
    await spreadsheet.getByText('Connected',{exact:true}).waitFor();
    assert.equal(await panel.getByRole('button',{name:'Refresh temporarily paused'}).count(),1);
    assert.doesNotMatch(await panel.innerText(),/42P01|raw failure/);
    assert.ok(workspaceReads>=2);
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('caroline-shared-workspace',1);
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result,tx=db.transaction('workspace','readwrite'),table=tx.objectStore('workspace');
        const loaded=table.get('3573-leaders');
        loaded.onsuccess=()=>{
          const cached=loaded.result;
          cached.local.players[0].notes='Unsynchronised device edit';
          table.put(cached,'3573-leaders');
        };
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onerror=()=>reject(tx.error);
      };
    }));
    await page.reload();
    await open.click();
    await panel.getByRole('heading',{name:'Changes waiting to sync'}).waitFor();
    assert.deepEqual(await panel.locator('.ws-services,.ws-risk,.ws-transfer').evaluateAll(cards=>cards.map(card=>card.className.split(' ').at(-1))),
      ['ws-services','ws-risk','ws-transfer']);
    await panel.getByRole('button',{name:'Download device backup',exact:true}).waitFor();
    await panel.evaluate(element=>{element.scrollTop=0;});
    await page.screenshot({path:output+'/workspace-'+width+'-waiting.png'});
    await panel.getByRole('button',{name:'Sign out',exact:true}).scrollIntoViewIfNeeded();
    await page.screenshot({path:output+'/workspace-'+width+'-sharing.png'});
    await panel.getByRole('button',{name:'Sign out',exact:true}).click();
    await panel.getByRole('button',{name:'Stay signed in'}).waitFor();
    await page.close();
  }
  const fallback=await browser.newPage({viewport:{width:390,height:844}});
  await fallback.route('**/api/**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
    if(url.pathname==='/api/player-spreadsheet'&&url.searchParams.has('fallback'))return route.fulfill({json:{connected:true,canSync:false,players,url:'https://docs.google.com/spreadsheets/d/test/private'}});
    return route.fulfill({status:503,json:{error:'internal details'}});
  });
  await fallback.goto(origin);
  await fallback.getByRole('heading',{name:'Using spreadsheet data'}).waitFor();
  await fallback.getByText('Fixture 1',{exact:true}).waitFor();
  assert.equal(await fallback.getByRole('navigation',{name:'Main navigation'}).count(),0);
  await fallback.close();
  assert.deepEqual(errors,[]);
  console.log('PASS Workspace mobile screenshots, permission gates, quota feedback, backup and read-only fallback');
}finally{
  await browser?.close();
  server.kill();
}
