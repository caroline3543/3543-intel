import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';

const origin='http://127.0.0.1:4251';
const output=process.env.ADAPTIVE_CAPTURE_DIR;
if(output)await mkdir(output,{recursive:true});
const server=spawn('./node_modules/.bin/vite',['roster-site','--host','127.0.0.1','--port','4251','--strictPort'],{stdio:'ignore'});
const tags=['ARC','HOT','BAD','WAR','LUN'];
const timestamp='2026-12-06T00:00:00.000Z';
const players=Array.from({length:36},(_,index)=>({
  id:String(index+1),fid:String(820000001+index),username:'Fixture '+String(index+1).padStart(2,'0'),
  allianceTag:tags[index%tags.length],allianceRank:'R4',furnaceLevel:'FC5',power:120000000-index,
  troops:{infantry:'Helios',lancer:'T10',marksman:'Helios'},membershipLastSuccessfulAt:timestamp
}));
const fixture={players,settings:{stateId:'3573'},events:[],customRoles:[]};
let browser;
try{
  for(let attempt=0;;attempt++){
    try{if((await fetch(origin)).ok)break;}catch{}
    if(attempt===79)throw Error('Preview server unavailable');
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  const isWebKit=process.argv.includes('--webkit');
  browser=await (isWebKit?webkit:chromium).launch({executablePath:isWebKit?undefined:process.env.CHROMIUM_EXECUTABLE_PATH});
  const capture=async(page,name)=>{if(output)await page.screenshot({path:output+'/'+name+'.png'});};
  for(const [width,height] of [[375,812],[390,844],[430,932],[768,1024],[1024,768],[1440,900]]){
    const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<1100,deviceScaleFactor:1});
    const errors=[],writes=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/api/**',route=>{
      const request=route.request(),{pathname}=new URL(request.url());
      if(!['GET','HEAD'].includes(request.method()))writes.push(pathname);
      if(pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
      if(pathname==='/api/workspace')return route.fulfill({json:{data:fixture,revision:1,updatedAt:timestamp}});
      if(pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
      if(pathname==='/api/membership-refresh')return route.fulfill({json:{refresh:null}});
      return route.fulfill({status:503,json:{}});
    });
    await page.goto(origin);
    await page.getByText('36 active players',{exact:true}).waitFor();
    const tour=page.getByRole('dialog',{name:/Load your alliances/i});
    if(await tour.isVisible())await tour.getByRole('button',{name:'Skip'}).click();
    const nav=page.getByRole('navigation',{name:'Main navigation'});
    assert.equal(await nav.evaluate(el=>getComputedStyle(el).position),width<768?'fixed':'sticky');
    assert.equal(await nav.getByRole('button',{name:'Members'}).getAttribute('aria-current'),'page');
    const navigationMetrics=await nav.locator('.caroline-nav-items button').evaluateAll(buttons=>buttons.map(button=>{
      const bounds=button.getBoundingClientRect();
      const label=button.querySelector('span');
      const textBox=label.getBoundingClientRect();
      return {fontSize:parseFloat(getComputedStyle(label).fontSize),width:bounds.width,height:bounds.height,
        fits:getComputedStyle(label).display==='none'||textBox.left>=bounds.left&&textBox.right<=bounds.right&&textBox.top>=bounds.top&&textBox.bottom<=bounds.bottom};
    }));
    assert.ok(navigationMetrics.every(button=>button.width>=44&&button.height>=44&&button.fits));
    if(!process.env.NAV_TYPE_BASELINE)assert.ok(navigationMetrics.every(button=>button.fontSize>=(width<768?12:14)));
    if(output)console.log('Navigation metrics at '+width+'×'+height+': '+JSON.stringify(navigationMetrics));
    const cards=page.locator('.caroline-roster-cards > article');
    await cards.nth(1).waitFor();
    const first=await cards.first().boundingBox(),second=await cards.nth(1).boundingBox();
    if(width<768){
      assert.equal(first.x,second.x);
      assert.ok(second.y>first.y);
      const bar=await nav.boundingBox();
      assert.ok(Math.abs(bar.y+bar.height-height)<2);
    }else{
      // The grid adapts its column count to the Members column: <640px one, 640-1199 two, 1200+ three.
      const available=await page.locator('.caroline-roster-cards').evaluate(el=>el.getBoundingClientRect().width);
      const columns=available>=1200?3:available>=640?2:1;
      assert.equal(first.y===second.y,columns>=2,'columns '+columns+' at '+width);
      if(columns>=2)assert.ok(second.x>=first.x+first.width);
      else assert.ok(second.y>=first.y+first.height);
      const sidebar=await nav.boundingBox();
      assert.ok(first.x>=sidebar.x+sidebar.width);
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    if(width===390)await capture(page,'3573-iteration3-iphone');
    if(width===768)await capture(page,'3573-iteration3-ipad-portrait');
    if(width===1024)await capture(page,'3573-iteration3-ipad-landscape');
    const trigger=cards.first().getByRole('button',{name:/^Open /});
    await trigger.focus();
    await page.keyboard.press('Enter');
    const profileName=/Player profile:/;
    const dialog=page.getByRole('dialog',{name:profileName});
    const inspector=page.getByRole('region',{name:profileName});
    const panel=width<1024?dialog:inspector;
    await panel.waitFor();
    assert.equal(await panel.getAttribute('aria-modal'),width<1024?'true':null);
    assert.equal(await page.evaluate(()=>document.body.style.overflow),width<1024?'hidden':'');
    if(width<1024){
      await page.keyboard.press('Shift+Tab');
      assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)));
      await page.keyboard.press('Tab');
      assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)));
    }
    if(width===390)await capture(page,'3573-iteration3-iphone-profile');
    if(width===1440){
      const list=await page.locator('.caroline-roster-column').boundingBox();
      const detail=await panel.boundingBox();
      assert.ok(detail.x>=list.x+list.width);
      await capture(page,'3573-iteration3-desktop');
      await cards.nth(1).getByRole('button',{name:/^Open /}).click();
      const secondName=(await cards.nth(1).getByRole('button',{name:/^Open /}).getAttribute('aria-label')).slice(5);
      await page.getByRole('region',{name:'Player profile: '+secondName,exact:true}).waitFor();
      await page.keyboard.press('Escape');
      await inspector.waitFor({state:'detached'});
      await trigger.click();
      await inspector.getByRole('button',{name:'Edit identity'}).click();
      await inspector.getByRole('textbox',{name:'Nickname'}).fill('Unsaved fixture draft');
      await page.setViewportSize({width:820,height:430});
      await dialog.waitFor();
      assert.equal(await dialog.getByRole('textbox',{name:'Nickname'}).inputValue(),'Unsaved fixture draft');
      const resized=await dialog.boundingBox();
      assert.ok(resized.y>=0&&resized.y+resized.height<=431);
      await page.setViewportSize({width:720,height:450});
      assert.equal(await nav.evaluate(el=>getComputedStyle(el).position),'fixed','200% effective desktop width should reflow');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),720);
      await page.setViewportSize({width,height});
      await inspector.waitFor();
      assert.equal(await inspector.getByRole('textbox',{name:'Nickname'}).inputValue(),'Unsaved fixture draft');
      assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
      await inspector.getByRole('button',{name:'Cancel',exact:true}).click();
    }
    await panel.evaluate(el=>el.focus());
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'detached'});
    assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
    assert.deepEqual(writes,[]);
    assert.deepEqual(errors,[]);
    console.log('Adaptive navigation, roster, profile and focus verified at '+width+'×'+height);
    await page.close();
  }
}finally{
  await browser?.close();
  server.kill();
}
