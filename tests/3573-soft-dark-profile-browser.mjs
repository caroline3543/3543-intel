import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium, webkit} from 'playwright';

const port = 4182;
const origin = `http://127.0.0.1:${port}`;
const server = spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
const route = '/profile-preview.html';
const captures = process.env.PROFILE_CAPTURE_DIR || 'profile-review-captures';
const order = ['Troop tiers','Quick stats','Last recorded event power','Last known location','Alliance rank','Last 4 alliance movements','Identity','Joiner heroes','Teamwork','Event reliability','Officer notes','More'];
const webkitOnly = process.argv.includes('--webkit');
async function checkReliabilityFill(profile, name, percent) {
  const bar = profile.getByRole('progressbar',{name:name+' reliability'});
  assert.equal(await bar.getAttribute('aria-valuenow'),String(percent));
  const {width, fill, color, accent} = await bar.evaluate(track => {
    const fill = track.querySelector('.reliability-fill');
    const accent = getComputedStyle(track).getPropertyValue('--profile-accent').trim();
    const probe = document.createElement('span');
    probe.style.color = accent;
    track.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return {width:track.getBoundingClientRect().width, fill:fill.getBoundingClientRect().width,
      color:getComputedStyle(fill).backgroundColor, accent:expected};
  });
  assert.ok(width > 0 && Math.abs(fill - width * percent / 100) <= 1, name + ' fill width');
  assert.equal(color,accent,name + ' fill colour');
}
async function checkReliabilityEdges(page, engine) {
  await page.goto(origin+route+'?reliability-edge');
  const profile = page.getByRole('dialog',{name:/Player profile/});
  await profile.getByText('Event reliability',{exact:true}).click();
  await checkReliabilityFill(profile,'Foundry',100);
  await checkReliabilityFill(profile,'Canyon Clash',0);
  await profile.locator('.event-reliability').screenshot({path:captures+'/reliability-edges-'+engine+'-428.png'});
}
let browser;
try {
  await mkdir(captures,{recursive:true});
  let ready = false;
  for(let i=0;i<40;i++) {
    try {ready = (await fetch(origin+route)).ok;} catch {}
    if(ready)break;
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  assert.equal(ready,true);
  browser = await (webkitOnly ? webkit : chromium).launch({headless:true});
  const edgePage = await browser.newPage({viewport:{width:428,height:850}});
  await checkReliabilityEdges(edgePage,webkitOnly ? 'webkit' : 'chromium');
  if (webkitOnly) {
    await edgePage.goto(origin+route);
    const profile = edgePage.getByRole('dialog',{name:/Player profile/});
    await profile.getByText('Event reliability',{exact:true}).click();
    await checkReliabilityFill(profile,'Foundry',75);
    await checkReliabilityFill(profile,'Canyon Clash',50);
    await edgePage.goto(origin+route+'?sparse');
    await profile.getByText('Event reliability',{exact:true}).click();
    assert.equal(await profile.getByRole('progressbar').count(),0);
    assert.equal(await profile.locator('.reliability-track .reliability-fill').count(),0);
    console.log('Event reliability fills verified in WebKit at 428px');
  }
  await edgePage.close();
  for(const width of webkitOnly ? [] : [320,428,1280]) {
    const context = await browser.newContext({viewport:{width,height:850},permissions:['clipboard-read','clipboard-write']});
    const page = await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+route);
    const profile=page.getByRole('dialog',{name:/Player profile/});
    await profile.waitFor();
    assert.deepEqual(await profile.locator('.soft-profile-body > section > .soft-profile-card-heading > h3, .soft-profile-body > .event-reliability > summary').allTextContents(),order);
    assert.equal(await profile.getByRole('button',{name:/Copy player ID/}).count(),1);
    for(const event of ['Foundry','TAL','Canyon Clash']) await profile.locator('.soft-profile-stats.event-stats').getByText(event,{exact:true}).waitFor();
    assert.equal(await profile.locator('details[open]').count(),0);
    assert.doesNotMatch(await profile.innerText(),/Battle roles|Check username with API|Rally setup|Troop inventory/i);
    assert.equal(await profile.evaluate(element=>element.scrollWidth<=element.clientWidth),true);
    if(width===428) {
      const capture=async(name,heading)=>{
        if(heading)await profile.getByRole('heading',{name:heading,exact:true}).evaluate(element=>element.closest('section').scrollIntoView({block:'start'}));
        await page.screenshot({path:`${captures}/3573-soft-dark-${name}.png`});
      };
      await capture('top');
      await capture('middle','Alliance rank');
      await capture('bottom','Joiner heroes');
    }
    const reliability=profile.locator('.event-reliability');
    const reliabilityToggle=reliability.getByText('Event reliability',{exact:true});
    await reliabilityToggle.click();
    await reliability.getByText('7 of 10 attended',{exact:true}).waitFor();
    await checkReliabilityFill(profile,'Foundry',75);
    await checkReliabilityFill(profile,'Canyon Clash',50);
    if(width===428)await reliability.screenshot({path:captures+'/reliability-overview-428.png'});
    await reliability.getByText('Attendance history',{exact:true}).click();
    const foundry=reliability.locator('.reliability-timeline').first();
    assert.equal(await foundry.locator('.reliability-occurrences button').count(),8);
    await foundry.getByRole('button',{name:'Older',exact:true}).click();
    assert.equal(await foundry.locator('.reliability-occurrences button').count(),2);
    await foundry.getByRole('button',{name:'Newer',exact:true}).click();
    await foundry.locator('.reliability-occurrences button[data-attendance="excused"]').last().click();
    await foundry.getByRole('region',{name:'Attendance occurrence'}).getByText('Excused',{exact:true}).waitFor();
    assert.equal(await profile.evaluate(element=>element.scrollWidth<=element.clientWidth),true);
    if(width===428)await reliability.screenshot({path:captures+'/reliability-history-428.png'});
    await reliabilityToggle.click();
    await profile.getByRole('button',{name:/Edit infantry tier/}).click();
    await profile.getByRole('group',{name:'Infantry tier',exact:true}).getByRole('button',{name:'FC7',exact:true}).click();
    await profile.getByText('Tiers last changed just now').waitFor();
    await profile.getByRole('button',{name:/Copy player ID/}).click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'357300012');
    await profile.getByRole('button',{name:'Copy coordinates'}).click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'X: 432 · Y: 618');
    await profile.getByRole('button',{name:'R4',exact:true}).click();
    assert.equal(await profile.getByRole('button',{name:'R4',exact:true}).getAttribute('aria-pressed'),'true');
    await profile.getByRole('switch',{name:'Voice chat'}).click();
    assert.equal(await profile.getByRole('switch',{name:'Voice chat'}).getAttribute('aria-checked'),'false');
    const notes=profile.locator('section').filter({has:page.getByRole('heading',{name:'Officer notes',exact:true})});
    await notes.getByRole('button',{name:'Edit',exact:true}).click();
    await notes.getByRole('textbox',{name:'Officer notes'}).fill('Saved in the fixture');
    await notes.getByRole('button',{name:'Save notes'}).click();
    await notes.getByText('Saved in the fixture').waitFor();
    await profile.getByText('Heroes & gear',{exact:true}).click();
    await profile.getByText('Total hero power').waitFor();
    await page.keyboard.press('Escape');
    await profile.waitFor({state:'hidden'});
    await page.goto(origin+route+'?sparse&readonly');
    await profile.waitFor();
    assert.equal(await profile.evaluate(element=>element.scrollWidth<=element.clientWidth),true);
    assert.ok(await profile.getByText('Not recorded',{exact:true}).count() > 5);
    await profile.getByText('Event reliability',{exact:true}).click();
    await profile.locator('.reliability-ring').getByText('–',{exact:true}).waitFor();
    assert.equal(await profile.getByRole('progressbar').count(),0);
    if(width===428)await profile.locator('.event-reliability').screenshot({path:captures+'/reliability-empty-428.png'});
    assert.equal(await profile.getByRole('button',{name:/Edit infantry tier/}).isEnabled(),false);
    assert.equal(await profile.getByRole('switch',{name:'Voice chat'}).isEnabled(),false);
    assert.equal(await profile.getByRole('button',{name:'Edit identity'}).count(),0);
    assert.deepEqual(errors,[]);
    console.log(`Soft Dark profile verified at ${width}px`);
    await context.close();
  }
} finally {await browser?.close();server.kill();}
