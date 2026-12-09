import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:4185';
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4185','--strictPort'],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch();
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844}});
  const errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(req.method()!=='GET')writes.push(path);
   await route.fulfill({status:path==='/api/session'?200:503,contentType:'application/json',body:JSON.stringify(path==='/api/session'?{authenticated:true}:{error:'Storage unavailable',code:'storage_restricted'})});
  });
  await page.addInitScript(()=>{
   const at=new Date().toISOString(),tag='ARC';
   localStorage.setItem('caroline3573_preferences_v1',JSON.stringify({tutorialSeen:true}));
   sessionStorage.setItem('caroline3573:temporary-rosters:v1',JSON.stringify({at:Date.now(),entries:[[tag,{data:{ok:true,fresh:true,kid:3573,tag,cached_at:at,alliance:{kid:3573,abbr:tag,count:1},members:[{chief_id:'12345678',kid:3573,nick_name:'Fresh Player',power:123456789}]}}]]}));
  });
  await page.goto(origin);
  const region=page.getByRole('region',{name:'Temporary game data'});
  await region.waitFor();
  await region.getByText('Fresh Player',{exact:true}).first().waitFor();
  const views=region.getByRole('group',{name:'Temporary data views'});
  for(const [label,planner] of [['Compare',null],['Foundry','Foundry'],['Canyon Clash','Canyon Clash']]){
   await views.getByRole('button',{name:label,exact:true}).click();
   if(planner)await region.getByRole('combobox',{name:planner+' registration alliance'}).waitFor();
   assert.ok(await region.isVisible());
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
  await page.close();
 }
}finally{await browser?.close();server.kill();}
