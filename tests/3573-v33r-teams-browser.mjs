// Automated browser walkthroughs for Reusable Event Planners V3.3 corrective refinement.
// These are scripted Playwright runs standing in for four leader profiles. They are NOT testing with real people.
//
// Run:  cd roster-site && BUILD_PROFILE_FIXTURE=1 ../node_modules/.bin/vite build && cd ..
//       node tests/3573-v33r-teams-browser.mjs        (V33R_PORT, V33R_SHOTS optional)
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {plannerKey} from '../src/services/eventPlanner.js';
import {fixture} from './helpers/v33rFixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');

const port=process.env.V33R_PORT||'4311';
const origin=`http://127.0.0.1:${port}`;
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'ignore'});
const shots=process.env.V33R_SHOTS||join(tmpdir(),'v33r-shots');
const results=[];let browser;

async function open(width,workspace,{theme='dark',legion=2,height=900}={}){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:width<=430,hasTouch:width<=430,permissions:['clipboard-read','clipboard-write']});
  await ctx.addInitScript(([key,value,t])=>{if(!sessionStorage.getItem(key))sessionStorage.setItem(key,value);document.addEventListener('DOMContentLoaded',()=>{if(t==='light')document.documentElement.dataset.plannerTheme='light'})},['3573-event-preview-fixture-v1',JSON.stringify(workspace),theme]);
  const page=await ctx.newPage();page.setDefaultTimeout(8000);
  const problems=[];page.on('pageerror',e=>problems.push(e.message));page.on('console',m=>m.type()==='error'&&problems.push(m.text()));
  await page.goto(origin+'/event-preview.html');
  await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:'Foundry',exact:true}).click();
  await page.getByRole('group',{name:'Legion'}).getByRole('button',{name:'Legion '+legion}).click();
  await page.getByRole('button',{name:'Teams',exact:true}).first().click();
  await page.locator('[data-teams-workspace]').waitFor();
  return {ctx,page,problems};
}
const shot=async(page,name)=>{await mkdir(shots,{recursive:true});await page.screenshot({path:join(shots,name+'.png'),fullPage:true})};
const fits=async(page,label)=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),label+' overflows horizontally');
const barText=async(page,team)=>(await page.locator(`[data-team-bar="${team}"]`).innerText()).replace(/\s+/g,' ');
const toast=page=>page.locator('[data-toast]');
async function scenario(name,fn){
  const t=performance.now();
  try{await fn();results.push([name,'pass',Math.round(performance.now()-t)]);console.log('ok   '+name)}
  catch(error){results.push([name,'FAIL',Math.round(performance.now()-t),String(error.message).split('\n')[0]]);console.log('FAIL '+name+'\n     '+String(error.stack||error).split('\n').slice(0,4).join('\n     '))}
}
async function ready(){for(let i=0;i<60;i++){try{if((await fetch(origin+'/event-preview.html')).ok)return}catch{}await new Promise(r=>setTimeout(r,250))}throw Error('preview server did not start')}

try{
  await ready();browser=await chromium.launch();

  await scenario('A first-time organiser: one obvious next step from empty plan to prepared teams',async()=>{
    const {ctx,page,problems}=await open(390,fixture({teamed:false}));
    assert.equal(await page.locator('[data-tw-primary]').innerText(),'Create teams');
    assert.equal(await page.getByRole('button',{name:'Apply teams'}).count(),0,'no apply button before a preview exists');
    await shot(page,'390-dark-empty');await fits(page,'empty');
    await page.locator('[data-tw-primary]').click();
    await page.locator('[data-tw-preview]').waitFor();
    assert.equal(await page.locator('[data-team]').count(),0,'a preview creates no teams');
    assert.equal(await page.getByRole('button',{name:'Apply teams'}).count(),1,'exactly one Apply teams button');
    await shot(page,'390-dark-preview');await fits(page,'preview');
    await page.getByRole('button',{name:'Apply teams'}).click();
    await page.locator('[data-team]').first().waitFor();
    assert.equal(await page.locator('[data-team]').count(),2);
    await toast(page).getByText('Teams updated').waitFor();
    assert.equal(await page.locator('[data-tw-primary]').innerText(),'Review plan','"Ready" never appears: the next action is named');
    assert.doesNotMatch(await page.locator('body').innerText(),/\bReady\b/);
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('Exact troop power: Blue 35,421, Yellow 35,306, difference 115, never millions',async()=>{
    const {ctx,page,problems}=await open(390,fixture());
    assert.match(await barText(page,'Blue'),/35,421/);
    assert.match(await barText(page,'Yellow'),/35,306/);
    assert.match(await page.locator('[data-tw-difference]').innerText(),/Difference 115/);
    const body=await page.locator('[data-teams-workspace]').innerText();
    assert.doesNotMatch(body,/0\.04M|\d\.\d+\s?[KMB]\b/,'no abbreviated power anywhere in the workspace');
    await page.locator('[data-team="Blue"] .tw-teambtn').click();
    const kaiba=page.locator('[data-team="Blue"] [data-player]',{hasText:'Kaiba'});
    assert.match(await kaiba.innerText(),/13,467/);
    assert.match(await page.locator('[data-team="Blue"]').innerText(),/Frankie’s Pet[\s\S]*6,364/);
    await shot(page,'390-dark-expanded');await fits(page,'expanded');
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('B experienced organiser: move with projected impact, undo, lock, no hidden changes',async()=>{
    const {ctx,page,problems}=await open(1280,fixture());
    await page.locator('[data-team="Blue"] .tw-teambtn').click();
    await page.getByRole('button',{name:'Actions for Kaiba'}).click();
    await page.getByRole('menuitem',{name:'Move player'}).click();
    await page.getByRole('button',{name:'Yellow'}).first().click();
    const impact=page.locator('[data-tw-impact]').first();
    await impact.waitFor();
    assert.match(await impact.innerText(),/35,421/);assert.match(await impact.innerText(),/21,954/);
    assert.match(await barText(page,'Blue'),/35,421/,'a preview changes nothing');
    await shot(page,'1280-dark-move-preview');
    await impact.getByRole('button',{name:'Move',exact:true}).click();
    await toast(page).getByText('Player moved').waitFor();
    assert.match(await barText(page,'Blue'),/21,954/);assert.match(await barText(page,'Yellow'),/48,773/);
    await toast(page).getByRole('button',{name:'Undo'}).click();
    await page.waitForFunction(()=>/35,421/.test(document.querySelector('[data-team-bar="Blue"]').innerText));
    assert.match(await barText(page,'Yellow'),/35,306/);
    await page.getByRole('button',{name:'Actions for Sooner'}).click();
    await page.getByRole('menuitem',{name:'Lock player'}).click();
    await page.getByRole('button',{name:'Actions for Sooner'}).click();
    await page.getByRole('menuitem',{name:'Unlock player'}).waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('B experienced organiser: edit team identity keeps members and power',async()=>{
    const {ctx,page,problems}=await open(1280,fixture());
    await page.getByRole('button',{name:'Edit team Blue'}).click();
    await page.getByLabel('Team name').fill('Defence');
    await page.getByRole('button',{name:/Use colour/}).nth(2).click();
    await shot(page,'1280-dark-edit-team');
    await page.getByRole('button',{name:'Apply',exact:true}).click();
    await page.locator('[data-team] .tw-teamtitle',{hasText:'Defence'}).waitFor();
    assert.match(await barText(page,'Blue'),/Defence[\s\S]*35,421/,'renaming keeps the stable team id, members and power');
    await page.getByRole('button',{name:'Edit team Yellow'}).click();
    await page.getByLabel('Team name').fill('Defence');
    assert.match(await page.locator('[role=alert]').last().innerText(),/name/i);
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('C international mobile: language chips, long names, no overflow at 320-430',async()=>{
    for(const width of [320,390,430]){
      const {ctx,page,problems}=await open(width,fixture());
      const blue=await page.locator('[data-team="Blue"]').innerText();
      assert.match(blue,/EN 3/);assert.match(blue,/ES 3/);
      await page.getByRole('button',{name:'Edit team Blue'}).click();
      await page.getByLabel('Team name').fill('防衛 Défense Légion Ünïtéd Fôrcés');
      await page.getByRole('button',{name:'Apply',exact:true}).click();
      await page.locator('[data-team] .tw-teamtitle',{hasText:'防衛'}).waitFor();
      await page.locator('[data-team] .tw-teambtn').first().click();
      await fits(page,'long name at '+width);
      const small=await page.evaluate(()=>[...document.querySelectorAll('[data-teams-workspace] button')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height<43.5&&e.getBoundingClientRect().width<43.5).map(e=>e.getAttribute('aria-label')||e.innerText));
      assert.deepEqual(small,[],'targets below 44px at '+width);
      assert.deepEqual(problems,[]);await ctx.close();
    }
  });

  await scenario('D replacement organiser: honest sync states and retry, announcement names the battle time',async()=>{
    const {ctx,page,problems}=await open(390,fixture());
    for(const [state,label] of [['syncing','Syncing…'],['failed','Sync failed'],['synced','Synced'],[undefined,'Saved on this device']]){
      await page.evaluate(s=>globalThis.__3573PreviewSync(s),state);
      await page.waitForFunction(l=>document.querySelector('[data-sync-status]')?.innerText.includes(l),label);
      if(state==='failed')await shot(page,'390-dark-sync-failed');
    }
    await page.evaluate(()=>globalThis.__3573PreviewSync('failed'));
    await page.getByRole('button',{name:'Retry'}).click();
    assert.equal(await page.evaluate(()=>globalThis.__3573RetryCount),1,'Retry calls the sync controller');
    await page.evaluate(()=>globalThis.__3573PreviewSync(undefined));
    await page.getByRole('button',{name:'Review plan'}).first().click();
    const text=await page.getByRole('textbox',{name:'Announcement'}).inputValue();
    assert.match(text,/Battle time: 2099-01-01 20:00 UTC/);assert.match(text,/Blue/);
    await shot(page,'390-dark-review');await fits(page,'review');
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('Responsive and theme captures: no overflow at 390/430/768/1280 in dark and light',async()=>{
    for(const theme of ['dark','light'])for(const width of [390,430,768,1280]){
      const {ctx,page,problems}=await open(width,fixture(),{theme});
      await page.locator('[data-team="Blue"] .tw-teambtn').click();
      await shot(page,`${width}-${theme}-prepared`);await fits(page,`prepared ${theme}`);
      await page.getByRole('button',{name:'Actions for Kaiba'}).click();
      await shot(page,`${width}-${theme}-menu`);await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'Edit team Blue'}).click();
      await shot(page,`${width}-${theme}-customise`);await fits(page,`customise ${theme}`);
      await page.getByRole('button',{name:'Cancel'}).click();
      assert.deepEqual(problems,[]);await ctx.close();
    }
  });
}finally{
  await browser?.close();server?.kill();
  const failed=results.filter(r=>r[1]!=='pass');
  await mkdir(shots,{recursive:true});await writeFile(join(shots,'results.json'),JSON.stringify(results,null,1));
  console.log(`\n${results.length-failed.length}/${results.length} passed`);
  if(failed.length)process.exitCode=1;
}
