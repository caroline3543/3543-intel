import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {applyAttendanceOperation} from '../src/services/eventAttendance.js';
import {plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';

const origin=process.env.EVENT_PREVIEW_ORIGIN||'http://127.0.0.1:4197';
const server=process.env.EVENT_PREVIEW_ORIGIN?null:spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4197','--strictPort'],{stdio:'inherit'});
const captures=process.env.COMMAND_CAPTURES||'command-centre-captures';
const axeScript=process.env.PLAN_ORGANISERS_AXE?createRequire(import.meta.url).resolve('axe-core/axe.min.js'):null;
async function checkOrganisersA11y(page,selector){
  if(!axeScript)return;
  if(!await page.evaluate(()=>Boolean(window.axe)))await page.addScriptTag({path:axeScript});
  const issues=await page.evaluate(async scope=>(await window.axe.run(scope,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(node=>node.target)})),selector);
  assert.deepEqual(issues,[]);
}
const now=Date.now();
const before=new Date(now-8*86400000);
const after=new Date(now+3*86400000);
const start=stamp=>stamp.toISOString().slice(0,16);
const names=['Northvale of the Northern Lights 燈','Juniper','Ember','Lumen'];
let data={players:names.map((username,id)=>({id:String(id+1),username,allianceTag:id===0?'HOT':'ARC',
  avatarUrl:id===0?'https://command-fixture.invalid/avatar.svg':undefined})),settings:{stateId:'3573'},events:[],customRoles:[]};
const roles={'1':'join','2':'join','3':'join','4':'sub'};
for(const [kind,alliance,legion,stamp] of [['foundry','ARC',1,before],['canyon','HOT',2,after],['foundry','HOT',2,new Date(+after+86400000)]]){
  const occurrenceId=plannerKey(kind,alliance,legion);
  const [date,time]=start(stamp).split('T');
  data=updateEventPlanner(data,{kind,alliance,legion,plan:{occurrenceId,date,time,registrations:roles,registeredUnder:{},
    teams:{'1':'Blue','2':'Blue','3':'Pink'},assignments:{'1':'Boiler'}},
    powers:[{id:'1',value:200000000},{id:'2',value:150000000},{id:'4',value:90000000}]},now-10*86400000);
}
const occurrenceId=plannerKey('foundry','ARC',1);
data.foundry.eventPlans[occurrenceId].attribution={
  createdBy:null,createdAt:null,
  lastEditedBy:{name:'Fixture organiser',playerId:'1',username:'Former Northvale',alliance:'LUN'},
  lastEditedAt:'2026-12-03T10:00:00.000Z',
};
data.foundry.eventPlans[plannerKey('foundry','HOT',2)].attribution={
  createdBy:{name:'Plan founder',playerId:'1',username:'Historic name',alliance:'ARC'},
  createdAt:'2026-12-02T08:00:00.000Z',
  primaryOrganiser:{name:names[0],playerId:'1',alliance:'HOT'},
  supportingOrganisers:[{name:'Juniper',playerId:'2'},{name:'Ember',playerId:'3'}],
  lastEditedBy:{name:'Second organiser'},lastEditedAt:'2026-12-03T13:00:00.000Z',
  activity:[{at:'2026-12-03T13:00:00.000Z',editor:{name:'Second organiser'},fields:['teams']}],
  versions:[{at:'2026-12-03T13:00:00.000Z',editor:{name:'Second organiser'},plan:{teams:{}}}],
};
for(const [index,result] of ['no-show','attended','excused','attended'].entries()){
  Object.assign(data.players[index].plannerAttendance[occurrenceId],{result,calledUp:index===3});
}
const canyonId=plannerKey('canyon','ARC',2);
const [canyonDate,canyonTime]=start(new Date(now-5*86400000)).split('T');
data=updateEventPlanner(data,{kind:'canyon',alliance:'ARC',legion:2,plan:{
  occurrenceId:canyonId,date:canyonDate,time:canyonTime,registrations:roles,registeredUnder:{},teams:{},
},powers:[{id:'1',value:200000000},{id:'2',value:150000000},{id:'3',value:50000000}]},now-10*86400000);
for(const [index,result] of ['no-show','attended','attended',''].entries()){
  Object.assign(data.players[index].plannerAttendance[canyonId],{result,calledUp:false});
}
let revision=1;
let browser;
const attach=async (page,storage)=>{
  await page.route('https://command-fixture.invalid/avatar.svg',route=>route.fulfill({contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#39536b"/><circle cx="20" cy="15" r="7" fill="#9ce0c3"/><path d="M8 35a12 12 0 0 1 24 0" fill="#9ce0c3"/></svg>'}));
  await page.route('**/api/**',async route=>{
    const request=route.request(), path=new URL(request.url()).pathname;
    if(path==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
    if(path==='/api/transfers')return route.fulfill({json:{events:[]}});
    if(path==='/api/workspace'&&storage.offline)return route.fulfill({status:503,json:{code:'storage_restricted'}});
    if(path==='/api/workspace'&&request.method()==='GET')
      return route.fulfill({json:{data,revision,updatedAt:new Date().toISOString()}});
    const action=request.method()==='POST'&&request.postDataJSON()?.attendance;
    if(path==='/api/workspace'&&action){
      const result=applyAttendanceOperation(data,action,'fixture-organiser');
      data=result.workspace;revision++;
      return route.fulfill({json:{changed:result.changed,revision}});
    }
    return route.fulfill({status:503,json:{error:'Synthetic workspace'}});
  });
};
try{
  for(let i=0;i<60;i++){
    try{if((await fetch(origin)).ok)break;}catch{}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  await mkdir(captures,{recursive:true});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  for(const width of [320,428,820,1280]){
    const context=await browser.newContext({viewport:{width,height:960},timezoneId:'Pacific/Auckland',reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const storage={offline:false};
    await attach(page,storage);
    await page.goto(origin);
    const tour=page.getByRole('dialog',{name:/Load your alliances/i});
    const navigation=page.getByRole('navigation',{name:'Main navigation'});
    await navigation.waitFor();
    if(await tour.isVisible())await tour.getByRole('button',{name:'Skip'}).click();
    await navigation.getByRole('button',{name:'Events'}).click();
    const capture=async label=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' overflow at '+width);
      await page.screenshot({path:captures+'/'+width+'-'+label+'.png',fullPage:true});
    };
    const section=page.getByRole('region',{name:'Events',exact:true});
    await section.getByRole('heading',{name:'Events',exact:true}).waitFor();
    const tabs=section.getByRole('navigation',{name:'Events views'});
    assert.deepEqual(await tabs.getByRole('button').allTextContents(),['Events','Calendar','Reliability']);
    assert.equal(await tabs.getByRole('button',{name:'Events',exact:true}).getAttribute('aria-pressed'),'true');
    assert.deepEqual(await section.locator('.events-card-heading strong').allTextContents(),['Canyon Clash','Foundry','Castle Battle','Tundra Arms League']);
    assert.ok(await section.getByRole('button',{name:/^Castle Battle/}).isEnabled());
    assert.equal(await section.getByText(/Needs attention|Recently completed|Attendance complete|Event planners/).count(),0);
    const foundry=section.getByRole('article',{name:'Foundry',exact:true});
    const canyon=section.getByRole('article',{name:'Canyon Clash',exact:true});
    assert.match(await foundry.locator('.events-legion-row').innerText(),/^ARC · Legion 1\s+1 no-show\s+50%$/);
    await capture('events');
    await canyon.getByRole('button',{name:'Collapse Canyon Clash attendance'}).click();
    assert.equal(await canyon.locator('.events-legion-row').count(),0);
    await canyon.getByRole('button',{name:'Expand Canyon Clash attendance'}).click();
    assert.equal(await canyon.locator('.events-legion-row').count(),1);
    await foundry.getByRole('button',{name:/ARC · Legion 1/}).click();
    await foundry.getByText('eligible combatants attended').waitFor();
    const profile=foundry.getByRole('button',{name:new RegExp(names[0])});
    await profile.locator('img').evaluate(img=>img.decode());
    await foundry.getByRole('button',{name:'Copy summary'}).click();
    assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/1 no-show: Northvale/);
    await capture('expanded');
    await profile.click();
    const playerProfile=page.getByRole(width>=1024?'region':'dialog',{name:/Player profile: Northvale/});
    await playerProfile.getByRole('button',{name:'Close profile'}).click();
    await page.getByRole('button',{name:'← Back to Events'}).click();
    await foundry.getByRole('list',{name:'Absent players'}).waitFor();
    await canyon.getByRole('button',{name:/ARC · Legion 2/}).click();
    assert.equal(await section.locator('.events-legion-row[aria-expanded=true]').count(),1);
    assert.equal(await foundry.getByRole('list',{name:'Absent players'}).count(),0);
    let releaseDetails;
    const waitForDetails=new Promise(resolve=>{releaseDetails=resolve;});
    await page.route('**/assets/LeadershipReports-*.js',async route=>{
      await waitForDetails;
      await route.continue();
    },{times:1});
    try {
      await canyon.getByRole('button',{name:'Event details'}).click();
      await section.getByRole('status').filter({hasText:'Opening details'}).waitFor();
      await capture('report-loading');
    } finally {
      releaseDetails();
    }
    const canyonReport=section.getByRole('article',{name:'Event attendance report'});
    await canyonReport.getByText('−200M',{exact:true}).waitFor();
    await canyonReport.getByRole('img',{name:'50% power retained'}).waitFor();
    await capture('power-impact');
    await canyonReport.getByRole('button',{name:'Back to events'}).click();
    await foundry.getByRole('button',{name:/ARC · Legion 1/}).click();
    await foundry.getByRole('button',{name:'Event details'}).click();
    const report=section.getByRole('article',{name:'Event attendance report'});
    await report.getByRole('img',{name:'1 of 2 eligible combatants attended'}).waitFor();
    await report.getByText('50%',{exact:true}).waitFor();
    await report.getByText('3/3 recorded',{exact:true}).waitFor();
    await report.getByText('200M · Reliability 0/2',{exact:true}).waitFor();
    await report.getByRole('button',{name:'Copy absence report'}).click();
    assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/Absent: Northvale/);
    await capture('event-details');
    await report.getByText('Absent combatants',{exact:false}).first().click();
    assert.equal(await report.getByRole('button',{name:'Copy absence report'}).isVisible(),false);
    await capture('absences-collapsed');
    await report.getByText('Absent combatants',{exact:false}).first().click();
    await report.getByRole('button',{name:'Copy leadership report'}).click();
    assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/Combatant attendance: 50%/);
    if(width===428){
      await page.evaluate(()=>Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,
        value:async()=>{throw new DOMException('Permission denied','NotAllowedError');}}));
      await report.getByRole('button',{name:'Copy leadership report'}).click();
      await report.getByText('Select the report text to copy',{exact:true}).waitFor();
      const manual=report.getByRole('textbox',{name:'Copy leadership report text'});
      assert.match(await manual.inputValue(),/Combatant attendance: 50%/);
      await page.evaluate(()=>delete navigator.clipboard.writeText);
      await report.getByRole('button',{name:'Copy leadership report'}).click();
      await manual.waitFor({state:'detached'});
    }
    await report.getByText('View breakdown',{exact:true}).click();
    await report.getByText('350M · 2/3 readings',{exact:true}).waitFor();
    await capture('power-breakdown');
    await report.getByText('Team attendance',{exact:true}).click();
    await report.getByText(/historical team assignment snapshot is unavailable/).waitFor();
    await report.getByRole('button',{name:'Back to events'}).click();
    await foundry.getByRole('list',{name:'Absent players'}).waitFor();
    await tabs.getByRole('button',{name:'Calendar',exact:true}).click();
    assert.equal(await tabs.getByRole('button',{name:'Calendar',exact:true}).getAttribute('aria-pressed'),'true');
    const upcoming=section.getByRole('button',{name:/Canyon Clash HOT · Legion 2/});
    await upcoming.getByText(/UTC$/).waitFor();
    await capture('calendar');
    await section.getByLabel('Alliance',{exact:true}).selectOption('ARC');
    await section.getByText('No upcoming events scheduled.').waitFor();
    await capture('calendar-empty');
    await tabs.getByRole('button',{name:'Reliability',exact:true}).click();
    assert.equal(await tabs.getByRole('button',{name:'Reliability',exact:true}).getAttribute('aria-pressed'),'true');
    assert.deepEqual(await section.getByRole('heading',{level:3}).allTextContents(),['Alliance attendance','Repeat no-shows']);
    await section.getByRole('progressbar',{name:'ARC combatant attendance'}).waitFor();
    assert.equal(await section.locator('.events-alliance-row').count(),1);
    await section.locator('.events-repeat summary').getByText(names[0],{exact:true}).click();
    await section.getByRole('button',{name:/Foundry · ARC · Legion 1/}).waitFor();
    await capture('reliability-expanded');
    await section.getByLabel('Alliance',{exact:true}).selectOption('');
    assert.equal(await section.locator('.events-alliance-row').count(),5);
    await section.getByLabel('Unavailable',{exact:true}).first().waitFor();
    await section.locator('.events-repeat[open] summary').click();
    await capture('reliability');
    await section.getByRole('button',{name:'Attendance history & trends'}).click();
    await section.getByRole('heading',{name:'Event archive'}).waitFor();
    await section.getByRole('button',{name:/Foundry · ARC · Legion 1/}).click();
    const archiveReport=section.getByRole('article',{name:'Event attendance report'});
    await archiveReport.getByRole('button',{name:'Back to archive'}).waitFor();
    assert.equal(await section.getByRole('button',{name:'‹ Back to Reliability'}).count(),0);
    await archiveReport.getByRole('button',{name:'Back to archive'}).click();
    await section.getByRole('button',{name:'Comparisons',exact:true}).click();
    await section.getByLabel('Group by').selectOption('legion');
    await section.locator('summary').filter({hasText:'ARC · Legion 1'}).click();
    await section.getByRole('progressbar',{name:'ARC · Legion 1 combatant attendance'}).waitFor();
    await section.getByLabel('Alliance',{exact:true}).selectOption('ARC');
    await tabs.getByRole('button',{name:'Events',exact:true}).click();
    await page.getByRole('button',{name:'Canyon Clash',exact:true}).click();
    await page.getByRole('combobox',{name:'Canyon Clash registration alliance'}).selectOption('HOT');
    await page.getByRole('button',{name:'Legion 2',exact:true}).click();
    const canyonOrganisers=page.getByRole('region',{name:'HOT · Legion 2 organisers'});
    await canyonOrganisers.getByRole('button',{name:'Plan organisers'}).click();
    await canyonOrganisers.getByText('No edit recorded',{exact:true}).waitFor();
    await page.getByRole('button',{name:/Back to Events/}).click();
    await foundry.getByRole('button',{name:'Foundry',exact:true}).click();
    await page.getByRole('heading',{name:'Foundry',exact:true}).waitFor();
    await page.getByRole('combobox',{name:'Foundry registration alliance'}).selectOption('ARC');
    const attribution=page.getByRole('region',{name:'ARC · Legion 1 organisers'});
    const toggle=attribution.getByRole('button',{name:'Plan organisers'});
    const manage=attribution.getByRole('button',{name:'Manage',exact:true});
    await attribution.getByText('No organiser assigned',{exact:true}).filter({visible:true}).waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await attribution.getByText('Activity history',{exact:true}).isVisible(),false);
    assert.ok((await manage.boundingBox()).height>=44);
    if(width===428)await attribution.screenshot({path:captures+'/organisers-iphone-collapsed.png'});
    const teamsTab=page.getByRole('group',{name:'Planner views'}).getByRole('button',{name:'Teams',exact:true});
    await teamsTab.click();
    await page.getByRole('button',{name:'Show editable message'}).click();
    const teamDraft=page.getByRole('textbox',{name:'Editable team message'});
    await teamDraft.fill('Unsaved team note');
    await toggle.press('Enter');
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    await attribution.getByText('Former Northvale · LUN',{exact:true}).waitFor();
    assert.equal(await attribution.getByText('Created by',{exact:true}).isVisible(),false);
    assert.equal(await attribution.locator('time:visible').getAttribute('datetime'),'2026-12-03T10:00:00.000Z');
    assert.equal(await attribution.getByRole('heading',{name:'Plan organisers'}).isVisible(),true);
    const device=({428:'iphone',820:'ipad',1280:'desktop'})[width];
    if(device){
      await toggle.click();
      await toggle.click();
      await attribution.screenshot({path:captures+'/organisers-'+device+'-expanded.png'});
      await page.screenshot({path:captures+'/organisers-'+device+'-context.png'});
    }
    if(width===428)await checkOrganisersA11y(page,'.plan-organisers');
    const assign=attribution.getByRole('button',{name:/Assign primary organiser/});
    await assign.scrollIntoViewIfNeeded();
    await assign.evaluate(el=>el.focus({preventScroll:true}));
    const beforeScroll=await page.evaluate(()=>scrollY);
    await assign.press('Enter');
    const dialog=page.getByRole('dialog',{name:'Manage plan organisers'});
    await dialog.getByRole('searchbox',{name:'Search organisers'}).fill('Juniper');
    await dialog.getByText('Juniper',{exact:true}).waitFor();
    if(width===428){
      await dialog.screenshot({path:captures+'/organisers-iphone-manage.png'});
      await checkOrganisersA11y(page,'.plan-management-dialog');
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.ok(await assign.evaluate(el=>el===document.activeElement));
    assert.equal(await page.evaluate(()=>scrollY),beforeScroll);
    assert.equal(await teamsTab.getAttribute('aria-pressed'),'true');
    assert.equal(await teamDraft.inputValue(),'Unsaved team note');

    await attribution.getByText('Activity history',{exact:true}).click();
    await attribution.getByText('Not recorded',{exact:true}).waitFor();
    await attribution.getByText('No recorded activity yet.').waitFor();
    await attribution.getByText('Previous versions',{exact:true}).click();
    await attribution.getByText('No previous versions available.').waitFor();
    await attribution.getByText('Organiser identities are self-reported.',{exact:true}).click();
    await attribution.getByText(/shared leader access/).waitFor();

    await page.getByRole('combobox',{name:'Foundry registration alliance'}).selectOption('HOT');
    await page.getByRole('button',{name:'Legion 2',exact:true}).click();
    const created=page.getByRole('region',{name:'HOT · Legion 2 organisers'});
    await created.getByRole('button',{name:'Plan organisers'}).click();
    await created.getByText('Supporting organisers · Juniper, Ember',{exact:true}).waitFor();
    await created.getByText(names[0],{exact:true}).waitFor();
    assert.equal(await created.getByRole('region',{name:'Last edited by'}).getByText('Second organiser',{exact:true}).isVisible(),true);
    await created.getByText('Activity history',{exact:true}).click();
    await created.getByText('Plan founder',{exact:true}).waitFor();
    await created.getByText('Historic name · ARC',{exact:true}).waitFor();
    assert.equal(await created.locator('time[datetime="2026-12-02T08:00:00.000Z"]').isVisible(),true);
    await created.getByText('Previous versions',{exact:true}).click();
    await created.getByRole('button',{name:'Review version'}).click();
    assert.equal(await created.getByRole('button',{name:'Confirm restoration'}).isEnabled(),true);
    await created.getByRole('button',{name:'Cancel',exact:true}).click();
    if(width===820)await created.screenshot({path:captures+'/organisers-ipad-history.png'});
    if(width===1280){
      storage.offline=true;
      await page.evaluate(()=>window.dispatchEvent(new Event('online')));
      await created.getByText('Showing attribution from the last confirmed shared copy.').waitFor();
      await created.getByRole('button',{name:'Manage',exact:true}).click();
      await dialog.getByRole('searchbox',{name:'Search organisers'}).fill('Juniper');
      await dialog.getByRole('button',{name:'Make primary'}).click();
      await dialog.getByRole('button',{name:'Save organiser assignments'}).click();
      await created.getByText('Plan changes are waiting for shared confirmation.').waitFor();
      await created.getByRole('button',{name:'Plan organisers'}).waitFor();
      assert.equal(await created.getByText(names[0],{exact:true}).isVisible(),true);
      assert.equal(data.foundry.eventPlans[plannerKey('foundry','HOT',2)].attribution.primaryOrganiser.playerId,'1');
      await created.screenshot({path:captures+'/organisers-desktop-pending.png'});
      storage.offline=false;
    }
    await capture('organiser-attribution');
    await page.reload();
    await navigation.getByRole('button',{name:'Events'}).click();
    assert.equal(await section.getByLabel('Alliance',{exact:true}).inputValue(),'ARC');
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('PASS: Command Centre navigation, history, power coverage, report copying, profiles and filters at four widths');
}finally{await browser?.close();server?.kill();}
