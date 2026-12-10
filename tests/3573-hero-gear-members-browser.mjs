import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
// Members profile: Hero gear row sits directly under the troop tiers and opens the shared subview. Needs BUILD_PROFILE_FIXTURE=1.
const port=4274,origin='http://127.0.0.1:'+port;
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'ignore'});
let browser;
try{
 for(let a=0;;a++){try{if((await fetch(origin+'/profile-preview.html')).ok)break;}catch{}if(a===79)throw Error('server');await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
 for(const w of (process.env.WIDTHS?process.env.WIDTHS.split(',').map(Number):[320,428,1280])){
  const page=await browser.newPage({viewport:{width:w,height:850}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/profile-preview.html');
  const profile=page.getByRole('dialog',{name:/Player profile/});await profile.waitFor();
  const body=profile.locator('.soft-profile-body');
  const order=await body.evaluate(b=>[...b.querySelectorAll(':scope > *')].slice(0,3).map(e=>e.getAttribute('data-testid')||e.querySelector('[data-testid]')?.getAttribute('data-testid')||e.textContent.slice(0,12)));
  assert.ok(order.some(x=>x==='hero-gear-row'),'Hero gear row is among the first sections: '+order);
  const idx=order.findIndex(x=>x==='hero-gear-row');assert.ok(idx===1,'Hero gear row directly under troop tiers (index '+idx+')');
  await profile.getByTestId('hero-gear-row').click();
  const view=profile.getByTestId('hero-gear');await view.waitFor();
  assert.match(await view.innerText(),/Arena defence team/);
  assert.equal(await profile.getByText('Troop tiers').count(),0,'subview replaces the profile body');
  await view.getByRole('button',{name:'Back to player profile'}).click();
  await profile.getByTestId('hero-gear-row').waitFor();
  assert.ok(await profile.getByRole('button',{name:/Edit infantry tier/}).isVisible(),'profile restored');
  const sw=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(sw<=w,'no page overflow @'+w);
  assert.deepEqual(errors,[]);
  console.log('ok members @'+w);await page.close();
 }
 console.log('members hero gear checks passed');
}finally{await browser?.close();server.kill();}
