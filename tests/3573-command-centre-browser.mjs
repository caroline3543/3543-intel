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
for(const [kind,alliance,legion,stamp] of [['foundry','ARC',1,before],['canyon','HOT',2,after]]){
  const occurrenceId=plannerKey(kind,alliance,legion);
  const [date,time]=start(stamp).split('T');
  data=updateEventPlanner(data,{kind,alliance,legion,plan:{occurrenceId,date,time,registrations:roles,registeredUnder:{},
    teams:{'1':'Blue','2':'Blue','3':'Pink'},assignments:{'1':'Boiler'}},
    powers:[{id:'1',value:200000000},{id:'2',value:150000000},{id:'4',value:90000000}]},now-10*86400000);
}
const occurrenceId=plannerKey('foundry','ARC',1);
for(const [index,result] of ['no-show','attended','excused','attended'].entries()){
  Object.assign(data.players[index].plannerAttendance[occurrenceId],{result,calledUp:index===3});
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
    const context=await browser.newContext({viewport:{width,height:960},timezoneId:'Pacific/Auckland',permissions:['clipboard-read','clipboard-write']});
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
    await section.getByRole('heading',{name:'Event Command Centre'}).waitFor();
    assert.ok(await section.getByRole('button',{name:/^Castle Battle/}).isDisabled());
    await capture('overview');
    await section.getByRole('button',{name:'Calendar',exact:true}).click();
    await section.locator('summary').filter({hasText:'Canyon Clash · HOT · Legion 2'}).click();
    await section.locator('.command-event[open]').getByText(/local$/).waitFor();
    await section.locator('.command-event[open]').getByText('Schedule',{exact:true}).waitFor();
    await capture('calendar');
    await section.getByLabel('Alliance',{exact:true}).selectOption('ARC');
    assert.equal(await section.locator('summary').filter({hasText:'Canyon Clash · HOT'}).count(),0);
    await section.getByRole('button',{name:'Reports',exact:true}).click();
    await section.getByRole('heading',{name:'Event archive'}).waitFor();
    await section.getByLabel('Legion',{exact:true}).selectOption('2');
    await section.getByText('No historical events match these filters.').waitFor();
    await section.getByLabel('Legion',{exact:true}).selectOption('');
    await section.getByRole('button',{name:/Foundry · ARC · Legion 1/}).click();
    const report=section.getByRole('article',{name:'Event attendance report'});
    await report.getByText('50% · 1/2',{exact:true}).waitFor();
    const profile=report.getByRole('button',{name:new RegExp(names[0])});
    await profile.locator('img').evaluate(img=>img.decode());
    await report.getByText('Registered troop power impact',{exact:true}).click();
    await report.getByText('350M · 2/3 readings',{exact:true}).waitFor();
    await report.getByRole('button',{name:'Copy leadership report'}).click();
    assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/Absent: Northvale/);
    await capture('report');
    await profile.click();
    await page.getByRole('dialog',{name:/Player profile: Northvale/}).getByRole('button',{name:'Close profile'}).click();
    await page.getByRole('button',{name:'← Back to Events'}).click();
    await report.getByRole('heading',{name:'Foundry · ARC · Legion 1'}).waitFor();
    await report.getByRole('button',{name:'‹ Back to archive'}).click();
    await section.getByRole('button',{name:'Watchlist',exact:true}).click();
    await section.getByRole('heading',{name:'Player reliability watchlist'}).waitFor();
    await section.getByLabel('Show repeat alerts only').check();
    await section.getByText('No matching player attendance records.').waitFor();
    await section.getByLabel('Show repeat alerts only').uncheck();
    await capture('watchlist');
    await section.getByRole('button',{name:'Comparisons',exact:true}).click();
    await section.getByLabel('Group by').selectOption('legion');
    await section.locator('summary').filter({hasText:'ARC · Legion 1'}).click();
    await section.getByRole('progressbar',{name:'ARC · Legion 1 combatant attendance'}).waitFor();
    await capture('comparisons');
    await page.reload();
    await navigation.getByRole('button',{name:'Events'}).click();
    assert.equal(await section.getByLabel('Alliance',{exact:true}).inputValue(),'ARC');
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('PASS: Command Centre navigation, history, power coverage, report copying, profiles and filters at four widths');
}finally{await browser?.close();server?.kill();}
