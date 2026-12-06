import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:4256';
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4256','--strictPort'],{stdio:'ignore'});
const out=process.env.TAL_PLANNER_CAPTURES;
let browser;
try{
  for(let i=0;;i++){
    if(await fetch(origin).then(r=>r.ok).catch(()=>false))break;
    if(i>=60)throw Error('Preview server unavailable');
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  if(out)await mkdir(out,{recursive:true});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  for(const width of [390,1024,1440]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<1100});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/event-preview.html?event=tal');
    await page.getByRole('combobox',{name:/Working on legion/}).selectOption('ARC:1');
    const roles=page.getByRole('group',{name:'Filter TAL roles'});
    const subs=roles.getByRole('button',{name:'Substitutes',exact:true});
    await subs.click();
    assert.equal(await subs.getAttribute('aria-pressed'),'true');
    await page.getByText('Lumen',{exact:true}).waitFor();
    assert.equal(await page.getByText('Northvale',{exact:true}).count(),0);
    await page.getByRole('button',{name:/Manage$/}).first().click();
    await page.getByRole('button',{name:/Select (shown|visible|filtered|all)/i}).first().click();
    const bar=page.getByRole('region',{name:'Bulk player actions'});
    await bar.getByRole('status').filter({hasText:'1 selected'}).waitFor();
    await bar.getByRole('button',{name:'More'}).click();
    await bar.getByRole('button',{name:'Manage locks'}).click();
    await bar.getByRole('button',{name:/Lock$/}).first().click();
    await bar.getByText(/locking registration for 1 players/).waitFor();
    await bar.getByRole('button',{name:'Confirm',exact:true}).click();
    const state=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('3573-event-preview-fixture-v1-tal')).talPlan);
    const [combatant,sub]=state.teams[0].members;
    assert.equal(combatant.role,'combatant');
    assert.equal(sub.role,'substitute');
    assert.equal(sub.registrationLocked,true);
    assert.equal(combatant.registrationLocked,undefined);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    if(out)await page.screenshot({path:out+'/'+width+'-tal-selection.png'});
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('TAL substitute bulk selection and independent registration lock passed at three sizes.');
}finally{
  await browser?.close();
  server.kill();
}
