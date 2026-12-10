import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {member,rosterResponse,boardResponse,T} from './helpers/intelligenceFixture.js';

// Intelligence profile + Hero gear browser checks (synthetic provider data).
const port=process.env.PORT||'4273',origin='http://127.0.0.1:'+port;
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'ignore'});
const stamp='2026-12-08T09:00:00.000Z',own={players:[],settings:{stateId:'3573'},events:[],customRoles:[]};
const calls=[];let browser;
const FID=String(800000000+3581*1000+0);
const slot=(s,troop,enh,mas,q=4)=>({eid:`10${s}${troop}${q}00`,enhancement_level:enh,refine_level:mas});
const heroes=n=>Array.from({length:n},(_,i)=>({id:50010+i,name:'Hero '+(i+1)+' with a rather long name',level:80-i,position:i+1,
 gear:[slot(1,1,60+i*8,i),slot(4,1,70+i*6,i+1),slot(2,1,50+i*10,2),...(i===1?[]:[slot(3,1,40+i*5,3)])]}));
let heroList=heroes(5);
const details=(at=T(11),cached=T(10))=>({retrieved_at:at,data:{ok:true,chief_id:FID,cached_at:cached,player:{chief_id:FID,fid:FID,kid:3581,nick_name:'P3581_0'},heroes:heroList}});
async function open(width,height){
 const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<1100});
 const page=await context.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
 await page.route('**/api/**',route=>{
  const {pathname}=new URL(route.request().url());
  if(pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
  if(pathname==='/api/workspace')return route.fulfill({json:{data:own,revision:1,updatedAt:stamp}});
  if(pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
  if(pathname==='/api/membership-refresh')return route.fulfill({json:{refresh:null}});
  if(pathname==='/api/lookup'){
   const body=JSON.parse(route.request().postData()||'{}');calls.push(body);
   if(body.action==='alliance')return route.fulfill({json:rosterResponse(body.state,body.tag,Array.from({length:10},(_,i)=>member(body.state,i)),{at:T(10)})});
   if(body.action==='rankings'&&body.board==='alliance_power')return route.fulfill({json:{retrieved_at:T(10),data:{ok:true,kid:body.state,board:'alliance_power',rows:[{chief_id:'1',nick_name:'Alpha',abbr:'AAA',rank:1,score:9e8}]}}});
   if(body.action==='rankings')return route.fulfill({json:boardResponse(body.state,Array.from({length:10},(_,i)=>({fid:String(800000000+body.state*1000+i),name:'P'+i,tag:'AAA',score:10_428_476-i*1234})),{at:T(10)})});
   if(body.action==='player_details'){if(globalThis.failDetails)return route.fulfill({status:502,json:{error:'provider down'}});return route.fulfill({json:details()});}
   return route.fulfill({status:404,json:{error:'not scripted'}});
  }
  return route.fulfill({status:503,json:{}});
 });
 await page.goto(origin);await page.waitForLoadState('networkidle');
 const tour=page.getByRole('dialog',{name:/Load your alliances/i});
 if(await tour.isVisible().catch(()=>false))await tour.getByRole('button',{name:'Skip'}).click();
 return {page,errors,context};
}
const noOverflow=async(page,w,where)=>{const sw=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(sw<=w,where+': page overflow '+sw+' > '+w);};
try{
 for(let a=0;;a++){try{if((await fetch(origin)).ok)break;}catch{}if(a===79)throw Error('server');await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
 const widths=process.env.WIDTHS?process.env.WIDTHS.split(',').map(Number):[320,390,768,1024,1440];
 const shots=process.env.SHOTS||null;
 for(const w of widths){
  calls.length=0;heroList=heroes(5);
  const {page,errors,context}=await open(w,w<600?800:900);
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Intelligence',exact:true}).click();
  await page.getByRole('button',{name:'Add alliances'}).first().click();
  await page.getByLabel('State number').fill('3581');await page.getByLabel('Alliance tag').fill('AAA');
  await page.getByRole('button',{name:/^Add 1 alliance/}).click();
  await page.getByText(/1 of 1 alliances refreshed/).waitFor();
  await page.getByRole('tab',{name:/Players/}).click();
  // one tap on a troop type, one tap on a tier: no expansion needed
  const profile=page.locator('.intel-card').first();
  await profile.waitFor();
  assert.equal(await page.locator('.intel-profile').count(),0,'card is collapsed');
  if(shots)await page.screenshot({path:shots+'/profile-'+w+'.png'});
  // quick stats + two-decimal power
  await profile.locator('.intel-card-main').click();assert.match(await profile.locator('.intel-stats').innerText(),/\d+\.\d\d[MBK]/,'city power shows two decimals @'+w);
  // tap whole troop card -> selector -> pick -> closes -> shown, no Save button
  await profile.getByRole('button',{name:/Edit infantry tier/}).click();
  assert.equal(await profile.getByRole('button',{name:/^Save/}).count(),0,'no Save button');
  const group=profile.getByRole('group',{name:'Infantry tier'});
  const pick=group.locator('button[aria-pressed=false]').nth(1);
  const label=(await pick.innerText()).trim();
  await pick.click();
  await group.waitFor({state:'detached'});
  assert.match(await profile.getByRole('button',{name:/Edit infantry tier/}).getAttribute('aria-label'),new RegExp(label),'card shows the confirmed tier');
  await page.reload();await page.waitForLoadState('networkidle');
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Intelligence',exact:true}).click();
  await page.getByRole('tab',{name:/Players/}).click();
  await profile.waitFor();
  assert.match(await profile.getByRole('button',{name:/Edit infantry tier/}).getAttribute('aria-label'),new RegExp(label),'tier survives a reload');
  // Hero gear row permanently visible, no request on render
  assert.equal(calls.filter(c=>c.action==='player_details').length,0,'no automatic gear retrieval');
  await profile.locator('.intel-card-main').click();
  assert.equal(await profile.getByRole('button',{name:/Edit infantry tier/}).count(),1,'tiers are shown once');
  const row=profile.getByRole('button',{name:/Hero gear/});
  await row.scrollIntoViewIfNeeded();
  await row.click();
  const view=page.getByTestId('hero-gear');await view.waitFor();
  assert.match(await view.innerText(),/No equipment information available/);
  await view.getByRole('button',{name:'Retrieve hero gear'}).click();
  await page.getByText('Successfully updated.').waitFor();
  assert.equal(calls.filter(c=>c.action==='player_details').length,1);
  const rowsN=await view.locator('tbody tr').count();assert.equal(rowsN,5,'all five heroes visible @'+w);
  await noOverflow(page,w,'matrix @'+w);
  const scroller=view.locator('.hg-scroll');
  const {sw,cw}=await scroller.evaluate(e=>({sw:e.scrollWidth,cw:e.clientWidth}));
  if(w<=390)assert.ok(sw>cw,'matrix scrolls locally on narrow widths');
  await page.waitForLoadState('networkidle');await page.waitForTimeout(300);
  const loaded=await view.locator('.portrait img').evaluateAll(l=>l.filter(i=>i.complete&&i.naturalWidth>0).length);
  assert.ok(loaded>=1,'hero artwork renders in the matrix @'+w);
  if(shots)await page.screenshot({path:shots+'/gear-equipment-'+w+'.png'});
  // slot inspector, no stacked modals
  await view.getByRole('button',{name:/Goggles: enhancement/}).first().click();
  await view.getByRole('region',{name:/Goggles details/}).waitFor();
  assert.equal(await page.locator('[role=dialog]').count(),0,'inspector is not a modal');
  // export: every hero is in the image, downloaded when the platform cannot share files
  const [dl]=await Promise.all([page.waitForEvent('download'),view.getByRole('button',{name:/Share hero gear as an image/}).click()]);
  const path=await dl.path();const {statSync,readFileSync}=await import('node:fs');
  assert.ok(statSync(path).size>3000,'export is a real image');
  const png=readFileSync(path);assert.equal(png.readUInt32BE(16),960*2,'export width');assert.ok(png.readUInt32BE(20)>=(156+5*84+86)*2,'export includes all five heroes');
  if(shots)await dl.saveAs(shots+'/gear-export-'+w+'.png');
  await page.getByText('Image downloaded.').waitFor();
  // swap view: no new request, preference persists
  const before=calls.length;
  await view.getByTestId('gear-swap').click();
  await view.locator('.hg-chart').waitFor();
  assert.equal(calls.length,before,'swap does not refetch');
  if(shots)await page.screenshot({path:shots+'/gear-chart-'+w+'.png'});
  const fillW=await view.locator('.hg-fill').first().evaluate(e=>e.getBoundingClientRect().width);
  assert.ok(fillW>20,'chart bars have visible width @'+w);
  await view.getByRole('radio',{name:'Mastery'}).click();
  assert.equal(calls.length,before,'metric switch does not refetch');
  await noOverflow(page,w,'chart @'+w);
  assert.equal(await page.evaluate(()=>localStorage.getItem('caroline3573_gear_view')),'chart');
  // back restores the profile
  await view.getByRole('button',{name:/Back to player profile/}).click();
  await page.locator('.intel-profile').first().waitFor();
  // failed refresh keeps cached data visible
  globalThis.failDetails=true;
  await page.locator('.intel-profile').first().getByRole('button',{name:/Hero gear/}).click();
  assert.equal(await page.getByTestId('hero-gear').getAttribute('data-view'),'chart','view preference restored');
  await page.getByTestId('hero-gear').getByRole('button',{name:'Refresh hero gear'}).click();
  await page.getByText(/Unable to refresh/).waitFor();
  assert.equal(await page.getByTestId('hero-gear').locator('.hg-row').count(),5,'cached heroes remain after a failed refresh');
  globalThis.failDetails=false;
  assert.deepEqual(errors,[],'no console errors @'+w);
  console.log('ok @'+w);
  await context.close();
 }
 console.log('hero gear browser checks passed');
}finally{await browser?.close();server.kill();}
