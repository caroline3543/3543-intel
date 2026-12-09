import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {member,rosterResponse,boardResponse,T} from './helpers/intelligenceFixture.js';

const origin='http://127.0.0.1:4272';
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4272','--strictPort'],{stdio:'ignore'});
const stamp='2026-12-08T09:00:00.000Z';
const own={players:[],settings:{stateId:'3573'},events:[],customRoles:[]};
const calls=[];
let browser;
const roster=(state,tag)=>{
  const members=Array.from({length:60},(_,i)=>member(state,i,{name:i===3?'An extraordinarily long commander name that must wrap rather than overflow':undefined}));
  return rosterResponse(state,tag,members,{at:T(10)});
};
const board=state=>boardResponse(state,Array.from({length:100},(_,i)=>({fid:String(800000000+state*1000+i),name:'P'+state+'_'+i,tag:'AAA',score:10_428_476-i*1234})),{at:T(10),cachedAt:T(9)});
async function open(width,height){
  const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<1100});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('**/api/**',route=>{
    const {pathname}=new URL(route.request().url());
    if(pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
    if(pathname==='/api/workspace')return route.fulfill({json:{data:own,revision:1,updatedAt:stamp}});
    if(pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
    if(pathname==='/api/membership-refresh')return route.fulfill({json:{refresh:null}});
    if(pathname==='/api/lookup'){
      const body=JSON.parse(route.request().postData()||'{}');calls.push(body);
      if(body.action==='alliance')return route.fulfill({json:roster(body.state,body.tag)});
      if(body.action==='rankings'&&body.board==='alliance_power')return route.fulfill({json:{retrieved_at:T(10),data:{ok:true,kid:body.state,board:'alliance_power',rows:[{chief_id:'1',nick_name:'Alpha Wolves',abbr:'AAA',rank:1,score:900000000},{chief_id:'2',nick_name:'Beta',abbr:'BBB',rank:2,score:800000000}]}}});
      if(body.action==='rankings')return route.fulfill({json:board(body.state)});
      return route.fulfill({status:404,json:{error:'not scripted'}});
    }
    return route.fulfill({status:503,json:{}});
  });
  await page.goto(origin);
  await page.waitForLoadState('networkidle');
  const tour=page.getByRole('dialog',{name:/Load your alliances/i});
  if(await tour.isVisible().catch(()=>false))await tour.getByRole('button',{name:'Skip'}).click();
  return {page,errors,context};
}
try{
  for(let a=0;;a++){try{if((await fetch(origin)).ok)break;}catch{}if(a===79)throw Error('server');await new Promise(r=>setTimeout(r,250));}
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
  const widths=process.env.WIDTHS?process.env.WIDTHS.split(',').map(Number):[320,375,390,430,600,768,834,1024,1194,1280,1440];
  const shots=process.env.SHOTS||null;
  const overflow=async(page,w,where)=>{const sw=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(sw<=w,where+': horizontal overflow '+sw+' > '+w);};
  const clipped=async(page,where)=>{
    const bad=await page.evaluate(()=>[...document.querySelectorAll('main *, .caroline-content *')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&(r.right>window.innerWidth+1||r.left<-1);}).slice(0,3).map(el=>el.tagName+'.'+String(el.className).slice(0,40)));
    assert.deepEqual(bad,[],where+': elements outside the viewport');
  };
  const small=async(page,where)=>{
    const bad=await page.evaluate(()=>[...document.querySelectorAll('button,select,input:not([type=checkbox]):not([type=radio]),[role=tab]')].filter(el=>{const r=el.getBoundingClientRect();const st=getComputedStyle(el);return r.width>0&&st.visibility!=='hidden'&&(r.height<43.5)&&!el.closest('dialog:not([open])');}).slice(0,4).map(el=>(el.getAttribute('aria-label')||el.textContent||el.tagName).trim().slice(0,30)+' '+Math.round(el.getBoundingClientRect().height)));
    assert.deepEqual(bad,[],where+': touch targets under 44px');
  };
  const {page,errors,context}=await open(1280,900);
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await nav.getByRole('button',{name:'Intelligence',exact:true}).click();
  await page.getByRole('tab',{name:/Alliances/}).waitFor();
  // empty state first
  assert.match(await page.locator('main').innerText(),/No alliances/i);
  // add by picking from the state's board
  await page.getByRole('button',{name:'Add alliances'}).first().click();
  await page.getByLabel('State number').fill('3581');
  await page.getByRole('button',{name:/Find alliances/}).click();
  await page.getByText('Alpha Wolves').waitFor();
  await page.getByRole('group',{name:'Alliances'}).getByText('[AAA]').click();
  await page.getByRole('button',{name:/^Add 1 alliance/}).click();
  await page.getByText(/1 of 1 alliances refreshed/).waitFor();
  assert.deepEqual(calls.map(c=>c.action+':'+(c.board||c.tag||'')),['rankings:alliance_power','alliance:AAA','rankings:labyrinth'],'one request per step, no extra lookups');
  assert.ok(calls.every(c=>c.action!=='player_details'&&c.action!=='player'),'no per-player lookups without a manual locate');
  // players: exact scores, no abbreviation
  await page.getByRole('tab',{name:/Players/}).click();
  await page.getByText('10,428,476',{exact:true}).first().waitFor();
  assert.ok(await page.getByText('An extraordinarily long commander name',{exact:false}).count()>0);
  // capture, collection, checkpoint
  await page.getByRole('tab',{name:/Snapshots/}).click();
  await page.getByRole('button',{name:'Capture roster'}).click();
  const dlg=page.getByRole('dialog',{name:'Capture roster'});
  await dlg.getByLabel('Event (optional collection)').fill('Frostdragon Test');
  await dlg.getByRole('button',{name:/^Capture/}).last().click();
  await page.getByText(/Roster captured\. 60 players/).waitFor();
  assert.ok(await page.getByText('Frostdragon Test',{exact:false}).count()>0);
  for(const t of ['Strength','Movements','History','Roster']){await page.getByRole('tab',{name:t,exact:true}).click();await page.waitForTimeout(150);}
  // keyboard: arrow keys move between tabs
  await page.getByRole('tab',{name:'Roster',exact:true}).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('role')),'tab');
  // compare integration
  await nav.getByRole('button',{name:'Compare',exact:true}).click();
  await page.getByRole('button',{name:'Saved intel'}).click();
  await page.getByLabel('Comparison source Side A').selectOption({index:1});
  await page.getByLabel('Comparison source Side B').selectOption({index:2});
  await page.getByText('83,393,256').first().waitFor();
  // persistence across reload (IndexedDB)
  await page.reload();await page.waitForLoadState('networkidle');
  await nav.getByRole('button',{name:'Intelligence',exact:true}).click();
  await page.getByText('[AAA]').first().waitFor();
  assert.equal(await page.getByText(/1 tracked alliance/).count()>0,true,'tracked alliance survives a reload');
  assert.deepEqual(errors,[],'no console errors');
  await context.close();

  // responsive sweep over every view, sidebar expanded and collapsed
  for(const w of widths)for(const collapsed of [false,true]){
    const {page,errors,context}=await open(w,w<600?800:900);
    if(collapsed){const t=page.getByRole('button',{name:'Collapse sidebar'});if(await t.isVisible().catch(()=>false))await t.click();}
    const go=async n=>{const b=page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:n,exact:true});await b.click();};
    await go('Intelligence');
    // seed through the UI so every view is checked with real content
    await page.getByRole('button',{name:'Add alliances'}).first().click();
    await page.getByLabel('State number').fill('3581');
    await page.getByLabel('Alliance tag').fill('AAA');
    await page.getByRole('button',{name:/^Add 1 alliance/}).click();
    await page.getByText(/1 of 1 alliances refreshed/).waitFor();
    await page.getByRole('tab',{name:/Snapshots/}).click();
    await page.getByRole('button',{name:'Capture roster'}).click();
    await page.getByRole('dialog',{name:'Capture roster'}).getByRole('button',{name:/^Capture/}).last().click();
    await page.getByText(/Roster captured/).waitFor();
    await page.getByRole('button',{name:/Snapshots/}).first().click().catch(()=>{});
    for(const tab of ['Alliances','Players','Snapshots','Changes']){
      await page.getByRole('tab',{name:new RegExp(tab)}).click();await page.waitForTimeout(120);
      const where=tab+' @'+w+(collapsed?' collapsed':'');
      await overflow(page,w,where);await clipped(page,where);await small(page,where);
      if(shots&&!collapsed)await page.screenshot({path:shots+'/'+tab.toLowerCase()+'-'+w+'.png'});
    }
    console.log('ok @'+w+(collapsed?' collapsed':''));
    assert.deepEqual(errors,[],'no console errors @'+w);
    await context.close();
  }
  console.log('intelligence browser checks passed');
}finally{await browser?.close();server.kill();}
