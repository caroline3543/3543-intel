import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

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
      return url.origin===fixture.origin && !url.pathname.startsWith('/api/') &&
        ['GET','HEAD'].includes(route.request().method()) ? route.continue() : route.abort();
    });
    await page.goto(fixture.href);
    const button=name=>page.getByRole('button',{name,exact:true});
    const heading=page.getByRole('heading',{name:event,exact:true});
    await page.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:event,exact:true}).click();
    await heading.waitFor();
    const capture=async name=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),event+' '+width+' '+name);
      const content=page.locator('.stage9-import-content');
      if(await content.count())assert.ok(await content.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+' import overflow');
      await page.screenshot({path:output+'/'+(event==='Foundry'?'foundry':'canyon')+'-'+width+'-'+name+'.png',fullPage:true,animations:'disabled'});
    };

    const menu=button('Planner options');
    await menu.click();
    await button('Reset planner').waitFor();
    await capture('overflow');
    await button('Reset planner').click();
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
    page.once('dialog',dialog=>dialog.dismiss());
    await button('Update troop power').click();
    assert.equal(await draftPlayer.getAttribute('aria-pressed'),'true');
    assert.equal(await button('Import roster').count(),0);
    await capture('manual-registration');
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
    for(const name of ['Northvale','Juniper','Solace','Ember']){
      await guided.getByRole('button',{name:new RegExp(name)}).click();
    }
    await guided.getByRole('button',{name:'Next: substitutes'}).click();
    await guided.getByRole('button',{name:/Lumen/}).click();
    await guided.getByRole('button',{name:'Next: troop power'}).click();
    await button('Review registration').click();
    await button('Confirm registration').click();
    await page.locator('.legion-player').first().waitFor();
    assert.equal(await page.locator('.legion-player').count(),5);
    assert.equal(await page.getByTestId('combatant-power').innerText(),event==='Foundry'?'31,090':'5.27B');
    await button('Add players').click();
    await capture('populated');
    await page.getByText(/Event schedule ·/).click();
    await page.getByRole('textbox',{name:'Event date (UTC)'}).waitFor();
    await capture('schedule');
    await button('Teams').click();
    const balance=button('Auto-Balance 4 Teams');
    await balance.click();
    await page.locator('[data-team-card]').first().waitFor();
    await capture('squad-balancer');
    assert.deepEqual(errors,[]);
    console.log(event+' layout verified at '+width+'px');
    await page.close();
  }
} finally {
  await browser?.close();
  server?.kill();
}
