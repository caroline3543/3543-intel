import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {plannerKey,plannerSlot} from '../src/services/eventPlanner.js';

const origin=process.env.EVENT_PREVIEW_ORIGIN || 'http://127.0.0.1:4186';
const fixture=new URL('/event-preview.html',origin);
const server=process.env.EVENT_PREVIEW_ORIGIN ? null : spawn('./node_modules/.bin/vite',
  ['preview','roster-site','--host','127.0.0.1','--port','4186','--strictPort'],{stdio:'inherit'});
const output=process.env.PLANNER_CAPTURE_DIR || 'planner-layout-captures';
let browser;
try {
  for(let attempt=0;attempt<40;attempt++){
    try{if((await fetch(fixture)).ok)break;}catch{}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  await mkdir(output,{recursive:true});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  for(const width of [320,390,430,820,1180,1280])for(const event of ['Foundry','Canyon Clash']){
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<=430});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.href==='https://registration-fixture.invalid/avatar.png')return route.fulfill({contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38"><rect width="38" height="38" fill="#487b9d"/><circle cx="19" cy="15" r="8" fill="#d8edf8"/><circle cx="19" cy="38" r="14" fill="#d8edf8"/></svg>'});
      return url.origin===fixture.origin && !url.pathname.startsWith('/api/') &&
        ['GET','HEAD'].includes(route.request().method()) ? route.continue() : route.abort();
    });
    await page.goto(fixture.href);
    const button=name=>page.getByRole('button',{name,exact:true});
    const heading=page.getByRole('heading',{name:event,exact:true});
    await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:event,exact:true}).click();
    await heading.waitFor();
    const capture=async name=>{
      const viewport=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,
        overflowing:[...document.querySelectorAll('button,input,select,summary')].filter(el=>el.getBoundingClientRect().right>innerWidth)
          .slice(0,5).map(el=>el.getAttribute('aria-label')||el.textContent.trim())}));
      assert.ok(viewport.scroll<=viewport.width,event+' '+width+' '+name+' '+JSON.stringify(viewport));
      const content=page.locator('.stage9-import-content');
      if(await content.count())assert.ok(await content.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+' import overflow');
      const registration=page.locator('.registration-dialog[open]');
      if(await registration.count()){
        const geometry=await registration.evaluate(el=>{
          const content=el.querySelector('.registration-content');
          const footer=el.querySelector('.registration-footer');
          const box=footer.getBoundingClientRect();
          const scrollAreas=[...el.querySelectorAll('*')].filter(node=>/^(auto|scroll)$/.test(getComputedStyle(node).overflowY));
          return {fit:el.scrollWidth<=innerWidth&&content.scrollWidth<=content.clientWidth+1,
            footer:box.bottom<=innerHeight+1&&box.top>=content.getBoundingClientRect().bottom-1,
            scrollAreas:scrollAreas.length, safePadding:parseFloat(getComputedStyle(footer).paddingBottom)};
        });
        assert.deepEqual({...geometry,safePadding:geometry.safePadding>=8},{fit:true,footer:true,scrollAreas:1,safePadding:true},name);
      }
      await page.screenshot({path:output+'/'+(event==='Foundry'?'foundry':'canyon')+'-'+width+'-'+name+'.png',fullPage:!(await registration.count()),animations:'disabled'});
    };

    const menu=button('Planner options');
    await menu.click();
    await button('Reset current planner').waitFor();
    await capture('overflow');
    if(width===320){
      const widerFont=await page.addStyleTag({content:'.planner-view-switch button { font-family: DejaVu Sans, monospace; font-size:14px; }'});
      assert.ok(await page.locator('.planner-view-switch').evaluate(control=>control.scrollWidth<=control.clientWidth));
      await capture('overflow-wide-font');
      await widerFont.evaluate(el=>el.remove());
    }
    await button('Reset current planner').click();
    await button('Confirm reset').click();
    await page.getByRole('heading',{name:'Your roster is empty'}).waitFor();
    assert.equal(await page.locator('.legion-player').count(),0);
    assert.equal(await page.getByRole('searchbox',{name:'Search roster'}).count(),0);
    assert.equal(await page.getByRole('combobox',{name:'Sort roster'}).count(),0);
    assert.equal(await button('Select').count(),0);
    await capture('empty');
    await button('Teams').click();
    assert.ok(await button('Auto-Balance 4 Teams').isDisabled());
    await button('Players').click();

    await button('Update troop power').click();
    await button('Paste troop power only').waitFor();
    await button('Manually record troop power').waitFor();
    await capture('power-options');
    await button('Add players').click();
    assert.equal(await button('Paste troop power only').count(),0);
    await button('Manually register players').waitFor();
    await capture('add-options');
    await button('Manually register players').click();
    const guided=page.getByRole('region',{name:'Guided registration'});
    await guided.waitFor();
    const draftPlayer=guided.getByRole('button',{name:/Northvale/});
    await draftPlayer.click();
    assert.equal(await button('Import roster').count(),0);
    await guided.getByRole('button',{name:'Selected',exact:true}).click();
    assert.equal(await guided.locator('.registration-player').count(),1);
    await capture('registration-combatants-selected');
    page.once('dialog',dialog=>dialog.dismiss());
    await guided.getByRole('button',{name:'Cancel',exact:true}).click();
    assert.equal(await draftPlayer.getAttribute('aria-pressed'),'true');
    await page.reload();
    await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:event,exact:true}).click();
    await button('Resume registration').click();
    assert.equal(await draftPlayer.getAttribute('aria-pressed'),'true');
    page.once('dialog',dialog=>dialog.accept());
    await guided.getByRole('button',{name:'Cancel',exact:true}).click();

    await button('Import roster').click();
    const dialog=page.getByRole('dialog',{name:'Roster import workspace'});
    const list=dialog.getByRole('textbox',{name:'Player list'});
    const paste='Northvale|1520000000|1|Combatant\nJuniper|1385000000|1|Combatant\nSolace|1250000000|1|Combatant\nEmber|1115000000|1|Combatant\nLumen|710000000|1|Substitute';
    await list.fill(paste);
    await capture('registration-import');
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await button('Import roster').click();
    await list.waitFor();
    assert.equal(await list.inputValue(),paste);
    await dialog.getByRole('button',{name:'Match players'}).click();
    const review=dialog.getByRole('region',{name:'Review imported players'});
    await review.waitFor();
    await capture('identity-matching');
    await dialog.getByRole('button',{name:'Close',exact:true}).click();

    await button('Manually register players').click();
    await capture('registration-combatants');
    for(const name of ['Northvale','Juniper','Solace','Ember']){
      await guided.getByRole('button',{name:new RegExp(name)}).click();
    }
    await guided.getByRole('button',{name:'Next: Substitutes'}).click();
    assert.equal(await guided.getByRole('button',{name:/Northvale/}).count(),0);
    await guided.getByRole('button',{name:/Lumen/}).click();
    await guided.getByRole('button',{name:/Lumen/}).click();
    assert.equal(await guided.getByRole('button',{name:/Lumen/}).getAttribute('aria-pressed'),'false');
    await guided.getByRole('button',{name:/Lumen/}).click();
    if(event==='Foundry')await guided.getByRole('button',{name:/Wren/}).click();
    await capture('registration-substitutes');
    await guided.getByRole('button',{name:'Next: Troop power'}).click();
    const power=page.getByRole('region',{name:'Participant troop power'});
    if(event==='Foundry'){
      await power.getByRole('button',{name:'Missing power',exact:true}).click();
      await power.getByRole('textbox',{name:'Draft troop power for Wren'}).waitFor();
      assert.equal(await power.getByRole('textbox',{name:'Draft troop power for Northvale'}).count(),0);
      await capture('registration-missing-power');
      await power.getByRole('button',{name:'All players',exact:true}).click();
    }
    const original=event==='Foundry'?'3630':'1520000000';
    const field=power.getByRole('textbox',{name:'Draft troop power for Northvale'});
    await field.fill('');
    assert.equal(await field.inputValue(),'');
    await field.fill('1234567890');
    assert.equal(await power.locator('.registration-summary small').first().getAttribute('title'),event==='Foundry'?'1234595350':'4984567890');
    await power.getByRole('button',{name:'Back',exact:true}).click();
    await guided.getByRole('button',{name:'Next: Troop power'}).click();
    assert.equal(await field.inputValue(),'1234567890');
    await power.getByRole('button',{name:'Paste troop power',exact:true}).click();
    await power.getByRole('textbox',{name:'Username and event troop power'}).fill('Northvale\t'+original);
    await power.getByRole('button',{name:'Apply to draft'}).click();
    assert.equal(await field.inputValue(),original);
    await power.getByRole('button',{name:'Paste troop power',exact:true}).click();
    if(width<=430){
      const dialog=page.locator('.registration-dialog');
      await page.setViewportSize({width,height:590});
      await dialog.evaluate(el=>el.style.setProperty('--registration-safe-bottom','34px'));
      await page.waitForFunction(()=>{
        const footer=document.querySelector('.registration-footer');
        return visualViewport.height===590 && footer?.getBoundingClientRect().bottom<=innerHeight+1;
      });
      await capture('registration-power-short-viewport');
      assert.ok(await dialog.locator('.registration-footer').evaluate(el=>parseFloat(getComputedStyle(el).paddingBottom)>=34));
      await dialog.evaluate(el=>el.style.removeProperty('--registration-safe-bottom'));
      await page.setViewportSize({width,height:900});
    }
    await capture('registration-power');
    await button('Review registration').click();
    const reviewRegistration=page.getByRole('region',{name:'Registration review'});
    assert.equal(await reviewRegistration.locator('details:not([open])').count(),2);
    await capture('registration-review');
    await reviewRegistration.locator('summary').first().click();
    await reviewRegistration.getByText('Northvale',{exact:true}).waitFor();
    await capture('registration-review-expanded');
    await button('Save registration').click();
    await page.locator('.legion-player').first().waitFor();
    assert.equal(await page.locator('.legion-player').count(),event==='Foundry'?6:5);
    assert.equal(await page.getByTestId('combatant-power').innerText(),event==='Foundry'?'31,090':'5.27B');
    await capture('populated');
    await page.reload();
    await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:event,exact:true}).click();
    await button('Edit participants').waitFor();
    assert.equal(await page.locator('.legion-player').count(),event==='Foundry'?6:5);
    await page.getByText(/Event schedule ·/).click();
    await page.getByRole('textbox',{name:'Event date (UTC)'}).waitFor();
    await capture('schedule');
    await button('Teams').click();
    const balance=button('Auto-Balance 4 Teams');
    await balance.click();
    await page.locator('[data-team-card]').first().waitFor();
    await capture('squad-balancer');
    if(width===430){
      const kind=event==='Foundry'?'foundry':'canyon';
      const slot=plannerKey(kind,'ARC',1);
      const snapshot=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('3573-event-preview-fixture-v1')));
      const extra=Array.from({length:42},(_,index)=>({id:'capacity-'+index,username:'Capacity '+index,allianceTag:'ARC'}));
      const longName='Sółace燈𐌰𐌱𐌲LongUsernameWithoutAnySpaces長い名前';
      Object.assign(extra[41],{username:longName,avatarUrl:'https://registration-fixture.invalid/avatar.png'});
      snapshot.players.push(...extra);
      const plan={...plannerSlot(snapshot.foundry,kind,'ARC',1),date:'',time:'',
        registrations:Object.fromEntries(extra.slice(0,40).map((p,index)=>[p.id,index<30?'join':'sub'])),
        registeredUnder:Object.fromEntries(extra.slice(0,40).map(p=>[p.id,'ARC']))};
      snapshot.foundry.eventPlans[slot]=plan;
      await page.evaluate(data=>sessionStorage.setItem('3573-event-preview-fixture-v1',JSON.stringify(data)),snapshot);
      await page.reload();
      await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:event,exact:true}).click();
      for(const [title,maximum] of [['Combatants',30],['Substitutes',10]]){
        const bar=page.locator('[aria-label="'+title+' registration"]');
        await bar.waitFor();
        assert.equal(await bar.getAttribute('aria-valuenow'),String(maximum));
        assert.ok(await bar.evaluate(el=>el.firstElementChild.offsetWidth===el.offsetWidth&&el.offsetWidth>0));
      }
      await capture('full-registration');
      await button('Edit participants').click();
      await guided.getByRole('searchbox').fill(longName);
      const candidate=guided.getByRole('button',{name:new RegExp(longName)});
      assert.ok(await candidate.isDisabled());
      await candidate.locator('img').evaluate(img=>img.decode());
      assert.equal(await candidate.locator('strong').innerText(),longName);
      assert.ok(await candidate.locator('strong').evaluate(el=>el.scrollWidth<=el.clientWidth));
      await capture('registration-long-username');
      await guided.getByRole('button',{name:'Next: Substitutes'}).click();
      await guided.getByRole('searchbox').fill(longName);
      assert.ok(await guided.getByRole('button',{name:new RegExp(longName)}).isDisabled());
      await guided.getByRole('button',{name:'Cancel',exact:true}).click();
    }
    assert.deepEqual(errors,[]);
    console.log(event+' layout verified at '+width+'px');
    await page.close();
  }
} finally {
  await browser?.close();
  server?.kill();
}
