// Browser acceptance for Reusable Event Planners V3.3: the four leadership walkthroughs, failure paths and screenshots.
//
// Run:  cd roster-site && BUILD_PROFILE_FIXTURE=1 ../node_modules/.bin/vite build && cd ..
//       node tests/3573-v33-teams-browser.mjs
// Serves roster-site/dist with `vite preview` and drives event-preview.html (sandboxed, per-tab workspace).
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {plannerKey,plannerSlot} from '../src/services/eventPlanner.js';
const {chromium}=createRequire(import.meta.url)('playwright');

const port=process.env.V33_PORT||'4203';
const origin=process.env.V33_ORIGIN||`http://127.0.0.1:${port}`;
const server=process.env.V33_ORIGIN?null:spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'ignore'});
const shots=process.env.V33_SHOTS||join(tmpdir(),'v33-shots');
const sizes={390:{width:390,height:844},430:{width:430,height:932},768:{width:768,height:1024},1280:{width:1280,height:900}};
const results=[];let browser;

const langs=['en','en','ko','en','pl','ru','en','ar','en','ko'];
function fixture({combatants=28,withPower=26,subs=2,start='2099-01-01'}={}){
  const total=combatants+subs;
  const players=Array.from({length:total+2},(_,i)=>({id:'sample-'+i,username:['Northvale','Juniper','Solace','Ember','Tides','Kite','Lumen','Cypress','Aster','Wren','Birch','Harbor','Quill','Mistral','Onyx','Pike','Rune','Sable','Thorn','Umber','Vale','Willow','Xenon','Yarrow','Zephyr','Alder','Briar','Cinder','Drift','Ember2','Fable','Gale','Hazel'][i%33]+(i>=33?i:''),
    fid:String(357301200+i),allianceTag:'ARC',allianceRank:['R3','R2','R4','R3','R1','R3','R5'][i%7],furnaceLevel:'FC6',gameLanguage:langs[i%langs.length],languages:[{en:'English',ko:'Korean',pl:'Polish',ru:'Russian',ar:'Arabic'}[langs[i%langs.length]]]}));
  const slot=plannerSlot(null,'foundry','ARC',1);
  slot.registrations=Object.fromEntries(players.slice(0,total).map((p,i)=>[p.id,i<combatants?'join':'sub']));
  slot.registeredUnder=Object.fromEntries(players.slice(0,total).map(p=>[p.id,'ARC']));
  slot.teamCount=4;
  slot.powerByPlayer=Object.fromEntries(players.slice(0,withPower).map((p,i)=>[p.id,(40-i)*1000000+i*1234]));
  if(start){slot.date=start;slot.time='12:00'}
  const canyon=plannerSlot(null,'canyon','ARC',1);
  canyon.registrations=Object.fromEntries(players.slice(0,12).map(p=>[p.id,'join']));
  canyon.registeredUnder=Object.fromEntries(players.slice(0,12).map(p=>[p.id,'ARC']));
  canyon.powerByPlayer=Object.fromEntries(players.slice(0,12).map((p,i)=>[p.id,(20-i)*1e9/10]));
  return {players,foundry:{eventPlans:{[plannerKey('foundry','ARC',1)]:slot,[plannerKey('canyon','ARC',1)]:canyon}}};
}
async function open(profile,workspace,{kind='Foundry'}={}){
  const ctx=await browser.newContext({viewport:sizes[profile]??profile,deviceScaleFactor:1,isMobile:(sizes[profile]?.width??9999)<=430,hasTouch:(sizes[profile]?.width??9999)<=430,permissions:['clipboard-read','clipboard-write']});
  await ctx.addInitScript(([key,value])=>{if(!sessionStorage.getItem(key))sessionStorage.setItem(key,value)},['3573-event-preview-fixture-v1',JSON.stringify(workspace)]);
  const page=await ctx.newPage();page.setDefaultTimeout(8000);
  const problems=[];page.on('pageerror',e=>problems.push(e.message));page.on('console',m=>m.type()==='error'&&problems.push(m.text()));
  await page.goto(origin+'/event-preview.html');
  await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:kind,exact:true}).click();
  await page.getByRole('button',{name:'Teams',exact:true}).first().click();
  await page.locator('[data-teams-workspace]').waitFor();
  return {ctx,page,problems};
}
const shot=async(page,name)=>{await mkdir(shots,{recursive:true});await page.screenshot({path:join(shots,name+'.png'),fullPage:true})};
const status=page=>page.locator('[data-tw-status]').innerText();
async function scenario(name,fn){
  if(process.env.V33_ONLY&&!name.includes(process.env.V33_ONLY))return;
  const t=performance.now();
  try{await fn();results.push([name,'pass',Math.round(performance.now()-t)]);console.log('ok   '+name)}
  catch(error){results.push([name,'FAIL',Math.round(performance.now()-t),String(error.message).split('\n')[0]]);console.log('FAIL '+name+'\n     '+String(error.stack||error).split('\n').slice(0,4).join('\n     '))}
}
const teamNames=async page=>page.locator('[data-team] .tw-teamtitle').allInnerTexts();
const memberCount=async(page,team)=>Number((await page.locator(`[data-team="${team}"] .tw-teambtn .tw-sub`).first().innerText()).match(/^(\d+)/)[1]);
async function prepareTeams(page,{count}={}){
  if(count)await page.getByLabel('Number of teams').selectOption(String(count));
  await page.getByRole('button',{name:'Preview teams'}).click();
  await page.locator('[data-tw-preview]').waitFor();
}

async function ready(){for(let i=0;i<60;i++){try{if((await fetch(origin+'/event-preview.html')).ok)return}catch{}await new Promise(r=>setTimeout(r,250))}throw Error('preview server did not start')}
try{
  await ready();
  browser=await chromium.launch();

  await scenario('A novice: incomplete roster still gets teams, with unassigned and missing power counted separately',async()=>{
    const {ctx,page,problems}=await open(390,fixture({combatants:12,withPower:7,subs:1}));
    const counts=await page.locator('[data-tw-counts]').innerText();
    assert.match(counts,/12 combatants · 0 assigned · 12 unassigned · 5 players have no power recorded/);
    await page.getByLabel('Number of teams').selectOption('3');
    await shot(page,'390-new');
    await page.getByRole('button',{name:'Preview teams'}).click();
    const summary=await page.locator('[data-tw-preview-summary]').innerText();
    assert.match(summary,/12 players move/);assert.match(summary,/5 without power/);
    assert.equal(await page.locator('[data-team]').count(),0,'a preview creates no teams');
    await shot(page,'390-preview');
    await page.getByRole('button',{name:'Apply teams'}).click();
    await page.locator('[data-team]').first().waitFor();
    assert.equal(await page.locator('[data-team]').count(),3);
    await page.waitForFunction(()=>/Saved on this device/.test(document.querySelector('[data-tw-status]').innerText));
    assert.doesNotMatch(await status(page),/Synced/,'a sandbox host must never claim shared sync');
    const total=(await Promise.all(['Blue','Yellow','Green'].map(t=>memberCount(page,t)))).reduce((a,b)=>a+b,0);assert.equal(total,12);
    await page.getByRole('button',{name:'Review plan'}).click();
    assert.equal(await page.locator('[data-tw-blockers]').count(),0,'a freshly applied plan has buildings, so nothing blocks sharing');
    await page.getByText(/No blockers/).waitFor();
    assert.match(await page.locator('[data-tw-warnings]').innerText(),/no power recorded/);
    await page.getByRole('button',{name:'Assign buildings'}).click();
    await page.getByText('opening assignments').waitFor();
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('B veteran: custom strength, lock, leader resolution and operation-specific undo',async()=>{
    const {ctx,page,problems}=await open(1280,fixture());
    await prepareTeams(page);
    await page.getByRole('button',{name:'Apply teams'}).click();
    await page.locator('[data-team="Blue"]').waitFor();
    const before=await Promise.all(['Blue','Yellow','Green','Pink'].map(t=>memberCount(page,t)));
    assert.equal(before.reduce((a,b)=>a+b,0),28);
    await page.getByRole('button',{name:'Balance settings'}).click();
    await page.getByRole('radio',{name:'Custom strength'}).click();
    await page.getByLabel('Relative weight for Blue').fill('2');
    await page.getByRole('button',{name:'Preview teams'}).click();
    const table=await page.locator('.tw-table').innerText();assert.match(table,/Blue/);
    await shot(page,'1280-custom-preview');
    await page.getByRole('button',{name:'Apply teams'}).click();
    await page.waitForFunction(()=>!document.querySelector('[data-tw-preview]'));
    // open Blue, lock a player, make leader, then try to move the leader
    await page.locator('[data-team="Blue"] .tw-teambtn').click();
    const first=page.locator('[data-team="Blue"] .tw-player').first();
    const name=(await first.locator('.tw-name').innerText()).replace(/ Leader| Locked/g,'');
    await first.getByRole('button',{name:/^Move player/}).click();
    await first.getByRole('button',{name:'Make team leader'}).click();
    assert.match(await page.locator('[data-team="Blue"] .tw-teambtn').innerText(),/Leader/);
    await page.locator('[data-team="Blue"] .tw-player').first().getByRole('button',{name:/^Move player/}).click();
    await page.locator('[data-team="Blue"] .tw-player').first().getByRole('button',{name:/Yellow/}).click();
    await page.getByText(/leads Blue/).waitFor();
    assert.equal(await page.locator('[data-team="Blue"] .tw-player',{hasText:name}).count(),1,'leader did not move silently');
    await page.getByRole('button',{name:'Keep leader'}).click();
    // lock someone else and prove rebalance keeps them
    const second=page.locator('[data-team="Blue"] .tw-player').nth(1);
    const lockedName=(await second.locator('.tw-name').innerText()).trim();
    await second.getByRole('button',{name:/^Lock /}).click();
    await page.locator('[data-team="Blue"] .tw-player',{hasText:lockedName}).getByText('Locked').waitFor();
    await page.getByRole('button',{name:'Balance settings'}).click().catch(()=>{});
    await page.getByRole('button',{name:'Preview teams'}).click();
    await page.getByRole('button',{name:'Apply teams'}).click();
    await page.waitForFunction(()=>!document.querySelector('[data-tw-preview]'));
    assert.equal(await page.locator('[data-team="Blue"] .tw-player',{hasText:lockedName}).count(),1,'locked player stays');
    // move a different player then undo only that move
    const mover=page.locator('[data-team="Yellow"] .tw-teambtn');await mover.click();
    const yname=(await page.locator('[data-team="Yellow"] .tw-player').first().locator('.tw-name').innerText()).trim();
    await page.locator('[data-team="Yellow"] .tw-player').first().getByRole('button',{name:/^Move player/}).click();
    await page.locator('[data-team="Yellow"] .tw-player').first().getByRole('button',{name:/Green/}).click();
    await page.locator('[data-team="Green"] .tw-teambtn').click();
    assert.equal(await page.locator('[data-team="Green"] .tw-player',{hasText:yname}).count(),1);
    await page.locator('[data-tw-undo]').click();
    await page.waitForFunction(n=>!![...document.querySelectorAll('[data-team="Yellow"] .tw-player')].find(e=>e.innerText.includes(n)),yname);
    assert.equal(await page.locator('[data-team="Blue"] .tw-player',{hasText:lockedName}).count(),1,'undo did not touch other edits');
    await shot(page,'1280-prepared');
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('C international mobile: custom identity, long names, announcement uses names and goes stale',async()=>{
    const {ctx,page,problems}=await open(430,fixture());
    await prepareTeams(page);await page.getByRole('button',{name:'Apply teams'}).click();
    await page.locator('[data-team="Blue"]').waitFor();
    const blueBefore=await memberCount(page,'Blue');
    await page.getByRole('button',{name:'Edit team Blue'}).click();
    const dialog=page.getByRole('dialog',{name:'Edit team'});
    await dialog.getByLabel('Team name').fill('防衛 Défense Légion Ünïtéd Fôrcés');
    await dialog.getByRole('button',{name:'Use colour #E26B73'}).click();
    await shot(page,'430-edit-team');
    await dialog.getByLabel('Team name').fill('Yellow');
    assert.match(await dialog.innerText(),/unique team name/);
    assert.equal(await dialog.getByRole('button',{name:'Apply changes'}).isDisabled(),true);
    await dialog.getByLabel('Team name').fill('防衛 Défense Légion Ünïtéd Fôrcés');
    await dialog.getByRole('button',{name:'Apply changes'}).click();
    await page.locator('[data-team="Blue"] .tw-teamtitle',{hasText:'防衛'}).waitFor();
    assert.equal(await memberCount(page,'Blue'),blueBefore,'identity edit moves nobody');
    const dot=await page.locator('[data-team="Blue"] .tw-dot').first().evaluate(e=>getComputedStyle(e).backgroundColor);assert.equal(dot,'rgb(226, 107, 115)');
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);assert.ok(overflow<=0,'long name must not overflow: '+overflow);
    await page.getByRole('button',{name:'Review plan'}).click();
    await page.getByRole('radio',{name:'Detailed'}).click();
    await page.getByRole('button',{name:'Copy announcement'}).click();
    const clip=await page.evaluate(()=>navigator.clipboard.readText());
    assert.match(clip,/防衛 Défense Légion Ünïtéd Fôrcés \(\d+\)/);assert.doesNotMatch(clip,/^Blue \(/m);
    // stale: edit the draft, then change the plan
    await page.getByRole('textbox',{name:'Announcement'}).fill(clip+'\nBring your gear.');
    await page.locator('[data-team="Green"] .tw-teambtn').click();
    await page.locator('[data-team="Green"] .tw-player').first().getByRole('button',{name:/^Move player/}).click();
    await page.locator('[data-team="Green"] .tw-player').first().getByRole('button',{name:/Pink/}).click();
    await page.locator('[data-tw-stale]').waitFor();
    assert.match(await page.getByRole('textbox',{name:'Announcement'}).inputValue(),/Bring your gear/,'organiser edit kept');
    await page.getByRole('button',{name:'Use the current plan'}).click();
    assert.equal(await page.locator('[data-tw-stale]').count(),0);
    await shot(page,'430-review');
    // buildings use the custom name and colour
    await page.getByRole('button',{name:'Assign buildings'}).click();
    await page.getByText(/防衛 Défense Légion Ünïtéd Fôrcés · opening assignments/).waitFor();
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('D replacement: withdrawals are flagged not reassigned; stale preview and failed save are honest',async()=>{
    const ws=fixture();
    const {ctx,page,problems}=await open(768,ws);
    await prepareTeams(page);await page.getByRole('button',{name:'Apply teams'}).click();
    await page.locator('[data-team="Blue"]').waitFor();
    const counts=await Promise.all(['Blue','Yellow','Green','Pink'].map(t=>memberCount(page,t)));
    // another organiser withdraws a player
    const slot=ws.foundry.eventPlans[plannerKey('foundry','ARC',1)];
    await page.evaluate(([occ])=>globalThis.__3573RemoteEdit({kind:'foundry',alliance:'ARC',legion:1,expectedOccurrenceId:occ,roleChanges:[{id:'sample-3',role:'out',expectedRole:'join'}]}),[slot.occurrenceId]);
    await page.locator('[data-tw-changes]').waitFor();
    assert.match(await page.locator('[data-tw-changes]').innerText(),/1 registration change/);
    assert.match(await page.locator('[data-tw-changes]').innerText(),/is no longer registered/);
    assert.match(await page.locator('[data-tw-changes]').innerText(),/substitutes are available/);
    const after=await Promise.all(['Blue','Yellow','Green','Pink'].map(t=>memberCount(page,t)));
    assert.equal(counts.reduce((a,b)=>a+b,0)-after.reduce((a,b)=>a+b,0),1,'only the withdrawn player left their team');
    await shot(page,'768-changes');
    // stale preview
    await page.getByRole('button',{name:'Balance settings'}).click();
    await page.getByRole('button',{name:'Preview teams'}).click();
    await page.locator('[data-tw-preview]').waitFor();
    await page.evaluate(([occ])=>globalThis.__3573RemoteEdit({kind:'foundry',alliance:'ARC',legion:1,expectedOccurrenceId:occ,teamOp:{id:'remote-op-0001',type:'lock',playerIds:['sample-5'],locked:true}}),[slot.occurrenceId]);
    await page.getByText('Preview again').first().waitFor();
    assert.equal(await page.getByRole('button',{name:'Apply teams'}).isDisabled(),true);
    await page.getByRole('button',{name:'Cancel'}).click();
    // failed save: the host drops the write
    await page.evaluate(()=>{globalThis.__3573TeamFaults={drop:1}});
    await page.locator('[data-team="Pink"] .tw-teambtn').click();
    const row=page.locator('[data-team="Pink"] .tw-player').first();
    const name=(await row.locator('.tw-name').innerText()).trim();
    await row.getByRole('button',{name:/^Move player/}).click();
    await row.getByRole('button',{name:/Blue/}).click();
    assert.match(await status(page),/Saving on this device/);
    await page.waitForFunction(()=>/Save failed/.test(document.querySelector('[data-tw-status]').innerText),null,{timeout:6000});
    assert.match(await page.locator('.tw-alert').first().innerText(),/Not saved/);
    assert.equal(await page.locator('[data-team="Pink"] .tw-player',{hasText:name}).count(),1,'failed save leaves the player where they were');
    // retry works
    await page.locator('[data-team="Pink"] .tw-player',{hasText:name}).first().getByRole('button',{name:/^Move player/}).click();
    await page.locator('[data-team="Pink"] .tw-player',{hasText:name}).first().getByRole('button',{name:/Blue/}).click();
    await page.waitForFunction(()=>/Saved on this device/.test(document.querySelector('[data-tw-status]').innerText));
    assert.equal(await page.locator('[data-team="Pink"] .tw-player',{hasText:name}).count(),0);
    assert.deepEqual(problems,[]);await ctx.close();
  });

  await scenario('Sync wording: Synced only when the host says so; failure keeps device copy',async()=>{
    const {ctx,page}=await open(390,fixture());
    await prepareTeams(page);await page.getByRole('button',{name:'Apply teams'}).click();
    await page.locator('[data-team="Blue"]').waitFor();
    for(const [state,pattern] of [[undefined,/^Saved on this device$/],['syncing',/Syncing/],['pending',/Not shared yet/],['failed',/Sync failed\. Changes stay on this device/],['synced',/Saved on this device · Synced/]]){
      await page.evaluate(s=>globalThis.__3573PreviewSync(s),state);
      await page.waitForFunction(p=>new RegExp(p).test(document.querySelector('[data-tw-status]').innerText),pattern.source);
    }
    await ctx.close();
  });

  await scenario('Accessibility: keyboard reaches team toggles, targets are at least 44px, no horizontal overflow at 320-1280',async()=>{
    for(const width of [320,390,768,1280]){
      const {ctx,page}=await open({width,height:900},fixture());
      await prepareTeams(page);await page.getByRole('button',{name:'Apply teams'}).click();
      await page.locator('[data-team="Blue"] .tw-teambtn').click();
      const small=await page.evaluate(()=>[...document.querySelectorAll('[data-teams-workspace] button,[data-teams-workspace] select,[data-teams-workspace] input:not([type=checkbox])')].filter(e=>e.offsetParent&&(e.getBoundingClientRect().height<43.5)).map(e=>(e.getAttribute('aria-label')||e.innerText||e.id).slice(0,30)));
      assert.deepEqual(small,[],'targets under 44px at '+width);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'overflow at '+width);
      await page.locator('[data-team="Blue"] .tw-teambtn').focus();await page.keyboard.press('Enter');
      assert.equal(await page.locator('[data-team="Blue"] .tw-teambtn').getAttribute('aria-expanded'),'false');
      await ctx.close();
    }
  });

  await scenario('Expanded state is remembered on this device and Canyon uses the same workspace',async()=>{
    const {ctx,page}=await open(390,fixture());
    await prepareTeams(page);await page.getByRole('button',{name:'Apply teams'}).click();
    await page.locator('[data-team="Green"] .tw-teambtn').click();
    await page.reload();
    await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:'Foundry',exact:true}).click();
    await page.getByRole('button',{name:'Teams',exact:true}).first().click();
    assert.equal(await page.locator('[data-team="Green"] .tw-teambtn').getAttribute('aria-expanded'),'true');
    await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:'Canyon Clash',exact:true}).click();
    await page.getByRole('button',{name:'Teams',exact:true}).first().click();
    await page.locator('[data-teams-workspace]').waitFor();
    assert.equal(await page.getByRole('button',{name:'Assign buildings'}).count(),0,'Canyon has no building step');
    await ctx.close();
  });
  await scenario('Preserved V3 behaviour: pre-select leaders, swap two whole teams',async()=>{
    const {ctx,page,problems}=await open(390,fixture());
    await page.getByLabel('Number of teams').selectOption('4');
    await page.locator('[data-tw-leaders] summary').click();
    await page.getByRole('group',{name:'Team leaders'}).getByRole('button',{name:'Northvale'}).click();
    await page.getByRole('group',{name:'Team leaders'}).getByRole('button',{name:'Juniper'}).click();
    await prepareTeams(page);await page.getByRole('button',{name:'Apply teams'}).click();
    await page.locator('[data-team="Blue"]').waitFor();
    const leaders=(await page.locator('[data-team] .tw-teambtn').allInnerTexts()).join(' ');
    assert.match(leaders,/Leader Northvale/);assert.match(leaders,/Leader Juniper/);
    const blue=await memberCount(page,'Blue'),pink=await memberCount(page,'Pink');
    await page.getByRole('button',{name:'Balance settings'}).click();
    await page.locator('[data-tw-swap-teams] summary').click();
    await page.getByLabel('First team').selectOption('Blue');await page.getByLabel('Second team').selectOption('Pink');
    await page.getByRole('button',{name:'Swap teams',exact:true}).click();
    await page.waitForFunction(()=>/Saved on this device/.test(document.querySelector('[data-tw-status]').innerText));
    assert.equal(await memberCount(page,'Blue'),pink);assert.equal(await memberCount(page,'Pink'),blue);
    assert.deepEqual(problems,[]);await ctx.close();
  });
  await scenario('Responsive captures: every state at 390, 430, 768 and 1280 with no overflow',async()=>{
    for(const width of [390,430,768,1280]){
      const ws=fixture();
      const slot=ws.foundry.eventPlans[plannerKey('foundry','ARC',1)];
      const {ctx,page,problems}=await open(width,ws);
      const fits=async label=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),label+' overflows at '+width);
      await shot(page,width+'-state-new');await fits('new');
      await prepareTeams(page);await shot(page,width+'-state-preview');await fits('preview');
      await page.getByRole('button',{name:'Apply teams'}).click();await page.locator('[data-team="Blue"]').waitFor();
      await page.locator('[data-team="Blue"] .tw-teambtn').click();await page.locator('[data-team="Blue"] .tw-player').first().getByRole('button',{name:/^Move player/}).click();
      await shot(page,width+'-state-prepared');await fits('prepared');
      await page.getByRole('button',{name:'Edit team Blue'}).click();await shot(page,width+'-state-edit');await fits('edit');
      await page.getByRole('dialog',{name:'Edit team'}).getByRole('button',{name:'Cancel'}).click();
      await page.evaluate(([occ])=>globalThis.__3573RemoteEdit({kind:'foundry',alliance:'ARC',legion:1,expectedOccurrenceId:occ,roleChanges:[{id:'sample-3',role:'out',expectedRole:'join'}]}),[slot.occurrenceId]);
      await page.locator('[data-tw-changes]').waitFor();await shot(page,width+'-state-changes');await fits('changes');
      await page.getByRole('button',{name:'Review plan'}).click();await shot(page,width+'-state-review');await fits('review');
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
