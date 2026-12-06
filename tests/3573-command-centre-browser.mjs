import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {applyAttendanceOperation} from '../src/services/eventAttendance.js';
import {plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';

const origin=process.env.EVENT_PREVIEW_ORIGIN||'http://127.0.0.1:4197';
const server=process.env.EVENT_PREVIEW_ORIGIN?null:spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4197','--strictPort'],{stdio:'inherit'});
const captures=process.env.COMMAND_CAPTURES||'command-centre-captures';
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
const attach=async page=>{
  await page.route('https://command-fixture.invalid/avatar.svg',route=>route.fulfill({contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#39536b"/><circle cx="20" cy="15" r="7" fill="#9ce0c3"/><path d="M8 35a12 12 0 0 1 24 0" fill="#9ce0c3"/></svg>'}));
  await page.route('**/api/**',async route=>{
    const request=route.request(), path=new URL(request.url()).pathname;
    if(path==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
    if(path==='/api/transfers')return route.fulfill({json:{events:[]}});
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
    await attach(page);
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
    await foundry.getByRole('button',{name:'Foundry',exact:true}).click();
    await page.getByRole('heading',{name:'Foundry',exact:true}).waitFor();
    await page.getByText('Event organisers',{exact:true}).click();
    const attribution=page.getByRole('region',{name:'ARC · Legion 1 organisers'});
    await attribution.getByText('Organiser names are self-reported through shared leader access.').waitFor();
    await attribution.getByText('Fixture organiser',{exact:true}).waitFor();
    await attribution.getByText('Former Northvale · LUN',{exact:true}).waitFor();
    assert.equal(await attribution.getByText('Not recorded',{exact:true}).count(),2);
    assert.equal(await attribution.locator('time').getAttribute('datetime'),'2026-12-03T10:00:00.000Z');
    const created=page.getByRole('region',{name:'HOT · Legion 2 organisers'});
    await created.getByText('Plan founder',{exact:true}).waitFor();
    await created.getByText('Historic name · ARC',{exact:true}).waitFor();
    assert.equal(await created.locator('time').getAttribute('datetime'),'2026-12-02T08:00:00.000Z');
    await capture('organiser-attribution');
    if(width===428)await attribution.screenshot({path:captures+'/mobile-plan-attribution.png'});
    await page.reload();
    await navigation.getByRole('button',{name:'Events'}).click();
    assert.equal(await section.getByLabel('Alliance',{exact:true}).inputValue(),'ARC');
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('PASS: Command Centre navigation, history, power coverage, report copying, profiles and filters at four widths');
}finally{await browser?.close();server?.kill();}
