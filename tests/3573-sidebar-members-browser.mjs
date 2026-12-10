import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:4271';
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4271','--strictPort'],{stdio:'ignore'});
const tags=['ARC','HOT','BAD','WAR','LUN'];
const timestamp='2026-12-06T00:00:00.000Z';
const players=Array.from({length:36},(_,index)=>({
  id:String(index+1),fid:String(820000001+index),username:'Fixture '+String(index+1).padStart(2,'0'),
  allianceTag:tags[index%tags.length],allianceRank:'R4',furnaceLevel:'FC'+(1+index%9),power:120000000-index,
  troops:{infantry:'Helios',lancer:'T10',marksman:'Helios'},membershipLastSuccessfulAt:timestamp
}));
const fixture={players,settings:{stateId:'3573'},events:[],customRoles:[]};
let browser;
async function open(width,height,preload){
  const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<1100});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',route=>{
    const {pathname}=new URL(route.request().url());
    if(pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
    if(pathname==='/api/workspace')return route.fulfill({json:{data:fixture,revision:1,updatedAt:timestamp}});
    if(pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
    if(pathname==='/api/membership-refresh')return route.fulfill({json:{refresh:null}});
    return route.fulfill({status:503,json:{}});
  });
  if(preload)await page.addInitScript(preload);
  await page.goto(origin);
  await page.getByText('36 active players',{exact:true}).waitFor();
  const tour=page.getByRole('dialog',{name:/Load your alliances/i});
  if(await tour.isVisible())await tour.getByRole('button',{name:'Skip'}).click();
  return {page,errors,context};
}
const columns=page=>page.locator('.caroline-roster-cards > article').evaluateAll(cards=>new Set(cards.map(c=>Math.round(c.getBoundingClientRect().left))).size);
const noOverflow=async(page,width)=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,'no horizontal overflow at '+width);
try{
  for(let attempt=0;;attempt++){try{if((await fetch(origin)).ok)break;}catch{}if(attempt===79)throw Error('server');await new Promise(r=>setTimeout(r,250));}
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});

  // --- Desktop: own column, collapse, persistence, tooltips, reclaimed space ---
  {
    const {page,errors,context}=await open(1400,800);
    const nav=page.getByRole('navigation',{name:'Main navigation'});
    const toggle=nav.getByRole('button',{name:'Collapse sidebar'});
    const box=await nav.boundingBox();
    assert.equal(box.x,0);assert.equal(Math.round(box.width),200);assert.ok(Math.abs(box.height-800)<2,'sidebar is full height');
    const content=page.locator('.caroline-content');
    assert.ok((await content.boundingBox()).x>=200,'content starts after the sidebar column');
    assert.equal(await columns(page),2);
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    // filters and scroll survive a collapse
    await page.getByRole('button',{name:/^HOT/}).first().click();
    await page.getByText(/Showing 7 of 7 players|Showing \d+ of 7 players/).first().waitFor();
    await page.evaluate(()=>window.scrollTo(0,120));
    const widthBefore=(await content.boundingBox()).width;
    await toggle.click();
    await page.waitForFunction(()=>Math.round(document.querySelector('.caroline-navigation').getBoundingClientRect().width)===64);
    assert.equal(await nav.getByRole('button',{name:'Expand sidebar'}).getAttribute('aria-expanded'),'false');
    assert.ok((await content.boundingBox()).width>widthBefore+130,'main content reclaims the space');
    assert.equal(await columns(page),3,'card grid adds a column');
    assert.equal(await page.getByRole('button',{name:/^HOT/}).first().getAttribute('aria-pressed'),'true','filter preserved');
    assert.ok(await page.evaluate(()=>window.scrollY)>0,'scroll position preserved');
    assert.equal(await nav.getByText('Members',{exact:true}).isVisible(),false,'labels hidden when collapsed');
    for(const name of ['Members','Events','Compare','Changes']){
      const b=nav.getByRole('button',{name,exact:true});
      assert.ok((await b.boundingBox()).width>=44,name+' stays a 44px target');
    }
    const events=nav.getByRole('button',{name:'Events',exact:true});
    await events.hover();
    assert.equal(await events.evaluate(el=>getComputedStyle(el,'::after').content),'"Events"','tooltip shows the label');
    await noOverflow(page,1400);
    // preference persists
    await page.reload();
    await page.getByText('36 active players',{exact:true}).waitFor();
    await page.waitForFunction(()=>Math.round(document.querySelector('.caroline-navigation').getBoundingClientRect().width)===64);
    assert.equal(await page.evaluate(()=>localStorage.getItem('caroline3573_nav_collapsed')),'1');
    // same sidebar on every section
    for(const [name,label] of [['Events','Events'],['Compare','Compare'],['Changes','Changes'],['Members','Members']]){
      await nav.getByRole('button',{name,exact:true}).click();
      assert.equal(await nav.getByRole('button',{name:label,exact:true}).getAttribute('aria-current'),'page');
      const b=await nav.boundingBox();assert.equal(Math.round(b.width),64);assert.equal(b.x,0);
      await noOverflow(page,1400);
    }
    await nav.getByRole('button',{name:'Expand sidebar'}).click();
    await page.waitForFunction(()=>Math.round(document.querySelector('.caroline-navigation').getBoundingClientRect().width)===200);
    assert.equal(await page.evaluate(()=>localStorage.getItem('caroline3573_nav_collapsed')),'0');
    assert.deepEqual(errors,[]);
    await context.close();
  }

  // --- Members toolbar ---
  for(const width of [390,768,1024,1440]){
    const {page,errors,context}=await open(width,width<768?844:900);
    assert.equal(await page.getByRole('region',{name:'Saved roster views'}).count(),0);
    assert.equal(await page.getByText('Saved views',{exact:true}).count(),0);
    const sort=page.getByRole('combobox',{name:'Sort roster'});
    const options=await sort.locator('option').allTextContents();
    assert.deepEqual(options,['Name','City power','Labyrinth','Troop tiers','Furnace','Kills','Labyrinth score','Needs review']);
    const first=()=>page.locator('.caroline-roster-cards > article').first().innerText();
    await sort.selectOption('furnace');
    const direction=page.getByRole('button',{name:/Reverse sort direction/});
    assert.match(await direction.getAttribute('aria-label'),/descending/);
    const high=await first();
    await direction.click();
    assert.match(await direction.getAttribute('aria-label'),/ascending/);
    assert.notEqual(await first(),high,'direction reverses the order');
    // alliance chips are all visible: wrapped, never clipped
    const group=page.getByRole('group',{name:'Filter by alliance'});
    const clipped=await group.evaluate(el=>[...el.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect(),g=el.getBoundingClientRect();return r.right>g.right+0.5||r.left<g.left-0.5;}).length);
    assert.equal(clipped,0,'no clipped alliance chips at '+width);
    assert.ok(await group.getByRole('button',{name:/^ARC · /}).isVisible());
    await noOverflow(page,width);
    const nav=page.getByRole('navigation',{name:'Main navigation'});
    if(width<768){
      assert.equal(await nav.evaluate(el=>getComputedStyle(el).position),'fixed');
      assert.equal(await nav.getByRole('button',{name:/sidebar/}).count()>0?await nav.getByRole('button',{name:/sidebar/}).isVisible():false,false,'no collapse control on mobile');
      assert.equal(await nav.getByText('Members',{exact:true}).isVisible(),true,'labels shown in the bottom bar');
    }
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('PASS sidebar column, collapse, persistence, tooltips, Members toolbar and responsive grid');
}finally{await browser?.close();server.kill();}
