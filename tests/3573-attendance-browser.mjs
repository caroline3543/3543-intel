import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {applyAttendanceOperation} from '../src/services/eventAttendance.js';
import {plannerSlot,plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';

const origin=process.env.EVENT_PREVIEW_ORIGIN||'http://127.0.0.1:4193';
const server=process.env.EVENT_PREVIEW_ORIGIN?null:spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4193','--strictPort'],{stdio:'inherit'});
const captures=process.env.ATTENDANCE_CAPTURES||'attendance-captures';
const names=['Northvale','Juniper','Sółace 燈','Ember','Lumen','Cypress','Wren'];
const roles=['join','join','join','join','sub','sub','sub'];
const players=names.map((username,index)=>({id:'p'+index,username,allianceTag:'ARC',avatarUrl:index===0?'https://attendance-fixture.invalid/northvale.png':undefined}));
let fixture={players};
for(const kind of ['foundry','canyon']){
 const plan={...plannerSlot(null,kind,'ARC',1),date:'2026-11-20',time:'01:00',registrations:Object.fromEntries(players.map((p,i)=>[p.id,roles[i]])),registeredUnder:Object.fromEntries(players.map(p=>[p.id,'ARC']))};
 fixture=updateEventPlanner(fixture,{kind,alliance:'ARC',legion:1,plan},Date.parse('2026-11-19T01:00:00Z'));
}
const legacyFixture=structuredClone(fixture);
for (const kind of ['foundry','canyon']) {
  Object.assign(legacyFixture.players[6].plannerAttendance[plannerKey(kind,'ARC',1)],{calledUp:true,result:null});
}
let browser;
try{
 for(let i=0;i<45;i++){
   try{if((await fetch(origin+'/event-preview.html')).ok)break;}catch{}
   await new Promise(resolve=>setTimeout(resolve,250));
 }
 await mkdir(captures,{recursive:true});
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
 for(const width of [320,390,428,820,1180,1280]){
  for(const kind of ['foundry','canyon']){
   const page=await browser.newPage({viewport:{width,height:950},timezoneId:'Pacific/Auckland'});
   await page.route('https://attendance-fixture.invalid/northvale.png',route=>route.fulfill({
     contentType:'image/svg+xml',
     body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#487b9d"/><circle cx="20" cy="15" r="8" fill="#d8edf8"/><circle cx="20" cy="42" r="16" fill="#d8edf8"/></svg>'
   }));
   page.setDefaultTimeout(12000);
   const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.clock.install({time:new Date('2026-11-20T01:59:50Z')});
   await page.clock.pauseAt(new Date('2026-11-20T01:59:59Z'));
   await page.goto(origin+'/event-preview.html');
   await page.evaluate(data=>sessionStorage.setItem('3573-event-preview-fixture-v1',JSON.stringify(data)),legacyFixture);
   await page.reload();
   if(kind==='canyon')await page.getByRole('button',{name:'Canyon Clash',exact:true}).click();
   const tab=page.getByRole('button',{name:'Attendance',exact:true});
   await tab.click();
   const region=page.getByRole('region',{name:'Record attendance'});
   const capture=async state=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),kind+' overflow at '+width+' '+state);
    await page.screenshot({path:captures+'/'+kind+'-'+width+'-'+state+'.png'});
   };
   await region.getByText('Attendance is locked').waitFor();
   await region.getByText('2026-11-20 02:00 UTC').waitFor();
   assert.equal(await region.getByRole('searchbox').count(),0);
   await capture('locked');
   await page.clock.runFor(2000);
   await region.getByRole('button',{name:'Mark remaining 4 combatants as attended'}).waitFor();
   const avatar=region.getByRole('button',{name:'Open profile for Northvale'}).locator('img');
   await avatar.scrollIntoViewIfNeeded();
   await avatar.evaluate(img=>img.decode());
   const footer=region.locator('.attendance-footer');
   assert.ok((await footer.boundingBox()).y+(await footer.boundingBox()).height<=950-62);
   await capture('pending');
   for(const name of ['Northvale','Juniper']){
    await region.getByRole('button',{name:'Mark no show for '+name}).click();
    await region.locator('.attendance-row[data-status="no-show"]').getByText(name).waitFor();
   }
   await capture('no-shows');
   await region.getByRole('button',{name:'Attendance actions for Ember'}).click();
   await region.getByRole('button',{name:'Mark excused',exact:true}).click();
   await region.locator('.attendance-row[data-status="excused"]').getByText('Ember').waitFor();
   await capture('excused');
   const sub=region.getByRole('region',{name:'Substitutes'});
   await sub.locator('.attendance-row[data-status="not-called"]').getByText('Wren').waitFor();
   await sub.getByRole('button',{name:'Mark Lumen as participated'}).click();
   await sub.locator('.attendance-row[data-status="attended"]').getByText('Lumen').waitFor();
   await region.getByText('Not called up: 2 substitutes excluded from attendance.').waitFor();
   assert.deepEqual(await region.getByRole('progressbar').evaluate(bar=>[bar.value,bar.max]),[3,4]);
   await capture('participated');
   const bulk=region.getByRole('button',{name:'Mark remaining 1 combatants as attended'});
   await region.getByRole('searchbox').fill('Northvale');
   await region.getByLabel('Attendance filters').getByRole('button',{name:'No show',exact:true}).click();
   await bulk.click();
   const dialog=page.getByRole('dialog',{name:'Confirm attendance'});
   await dialog.getByText(/including players hidden by search or filters/).waitFor();
   await capture('confirmation');
   await dialog.getByRole('button',{name:'Cancel'}).click();
   await bulk.click();
   await dialog.getByRole('button',{name:'Confirm',exact:true}).click();
   const complete=region.locator('.attendance-complete');
   await complete.getByText('Attendance complete').waitFor();
   assert.equal(await region.getByText(/Resolve .* called-up/).count(),0);
   assert.equal(await region.getByText('Called up · Pending',{exact:true}).count(),0);
   await region.getByRole('status').filter({hasText:'Saving to shared workspace'}).waitFor({state:'hidden'});
   await region.getByRole('searchbox').clear();
   await region.getByRole('button',{name:'All',exact:true}).click();
   const retained=await page.evaluate(kind=>JSON.parse(sessionStorage.getItem('3573-event-preview-fixture-v1')).players[6].plannerAttendance[JSON.stringify([kind,'ARC',1])],kind);
   assert.equal(retained.calledUp,true);
   assert.equal(retained.result,null);
   await sub.getByRole('button',{name:'Attendance actions for Wren'}).click();
   await sub.getByRole('button',{name:'Mark not called up'}).click();
   await complete.getByText('Attendance complete').waitFor();
   assert.equal(await region.getByRole('button',{name:/Mark remaining/}).count(),0);
   await sub.getByRole('button',{name:'Attendance actions for Lumen'}).click();
   await sub.getByRole('button',{name:'Mark not called up'}).click();
   await page.getByRole('dialog',{name:'Mark as not called up?'}).getByRole('button',{name:'Confirm',exact:true}).click();
   await sub.locator('.attendance-row[data-status="not-called"]').getByText('Lumen').waitFor();
   await complete.getByText('Attendance complete').waitFor();
   await sub.getByRole('button',{name:'Mark Lumen as participated'}).click();
   await sub.locator('.attendance-row[data-status="attended"]').getByText('Lumen').waitFor();
   await region.getByRole('status').filter({hasText:'Saving to shared workspace'}).waitFor({state:'hidden'});
   await capture('complete');
   await region.getByRole('button',{name:'Open profile for Northvale'}).click();
   await page.getByText('Event reliability',{exact:true}).click();
   const reliability=page.locator('.event-reliability');
   await reliability.getByText('0 of 1 attended',{exact:true}).first().waitFor();
   await reliability.getByText('Limited attendance history').waitFor();
   await capture('reliability');
   await reliability.getByText('Attendance history',{exact:true}).click();
   const occurrence=reliability.getByRole('button',{name:new RegExp((kind==='foundry'?'Foundry':'Canyon Clash')+', .*No-show')});
   const size=await occurrence.boundingBox();
   assert.ok(size.width>=44&&size.height>=44);
   await occurrence.click();
   const detail=reliability.getByRole('region',{name:'Attendance occurrence'});
   for(const text of ['2026-11-20 01:00 UTC','ARC','Combatant','No-show'])await detail.getByText(text,{exact:true}).waitFor();
   await capture('reliability-history');
   await page.reload();
   if(kind==='canyon')await page.getByRole('button',{name:'Canyon Clash',exact:true}).click();
   await tab.click();
   await region.getByText('Attendance complete',{exact:true}).waitFor();
   const savedSnapshot=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('3573-event-preview-fixture-v1')));
   const savedId=plannerKey(kind,'ARC',1);
   assert.equal(savedSnapshot.players[4].plannerAttendance[savedId].result,'attended');
   assert.equal(savedSnapshot.players[5].plannerAttendance[savedId].result,undefined);
   assert.deepEqual(await region.getByRole('progressbar').evaluate(bar=>[bar.value,bar.max]),[4,4]);
   await region.getByRole('button',{name:'Undo',exact:true}).click();
   await bulk.waitFor();
   await region.getByRole('status').filter({hasText:'1 restored to pending.'}).waitFor();
   const snapshot=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('3573-event-preview-fixture-v1')));
   assert.equal(snapshot.players[4].plannerAttendance[savedId].result,'attended');
   assert.equal(snapshot.players[0].plannerAttendance[plannerKey(kind,'ARC',1)].result,'no-show');
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }
 let shared={...fixture,settings:{stateId:'3573'},events:[],customRoles:[]};
 let revision=1;
 let fail=true;
 let finishNoShow;
 const heldNoShow=new Promise(resolve=>{finishNoShow=resolve;});
 let holdFirstNoShow=true;
 let failNextIndividual=false;
 const contexts=[];
 const pages=[];
 for(const actor of ['organiser-a','organiser-b']){
   const context=await browser.newContext({viewport:{width:390,height:844}});
   contexts.push(context);
   const page=await context.newPage();
   pages.push(page);
   await page.route('**/api/**',async route=>{
     const request=route.request();
     const url=new URL(request.url());
     if(url.pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
     if(url.pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
     if(url.pathname==='/api/workspace'){
       if(request.method()==='GET')return route.fulfill({json:{data:shared,revision,updatedAt:new Date().toISOString()}});
       const command=request.postDataJSON()?.attendance;
       if(command){
         if(fail){fail=false;return route.fulfill({status:409,json:{error:'Save could not be verified. Retry.'}});}
         if(command.type==='individual'&&holdFirstNoShow){
           holdFirstNoShow=false;
           await heldNoShow;
         }
         if(command.type==='individual'&&failNextIndividual){
           failNextIndividual=false;
           return route.fulfill({status:409,json:{error:'Could not save this mark.'}});
         }
         const result=applyAttendanceOperation(shared,command,actor);
         shared=result.workspace;
         revision++;
         return route.fulfill({json:{changed:result.changed,revision}});
       }
     }
     return route.fulfill({status:503,json:{error:'Synthetic workspace'}});
   });
   await page.goto(origin);
   const tour=page.getByRole('dialog',{name:/Load your alliances/i});
   await page.getByRole('navigation',{name:'Main navigation'}).waitFor();
   if(await tour.isVisible())await tour.getByRole('button',{name:'Skip'}).click();
   await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Events'}).click();
   await page.getByRole('article',{name:'Canyon Clash',exact:true}).getByText('1 outstanding task').waitFor();
 }
 const [editor,viewer]=pages;
 const eventCard=page=>page.getByRole('article',{name:'Canyon Clash',exact:true});
 await eventCard(editor).getByText('1 outstanding task').click();
 await eventCard(editor).getByRole('button',{name:'ARC · Legion 1 · 4 combatants pending'}).click();
 const attendance=editor.getByRole('region',{name:'Record attendance'});
 await attendance.getByRole('button',{name:'Mark remaining 4 combatants as attended'}).click();
 await editor.getByRole('dialog',{name:'Confirm attendance'}).getByRole('button',{name:'Confirm',exact:true}).click();
 await attendance.getByRole('alert').getByText('Attendance could not be confirmed. Tap Retry to check the same save.',{exact:false}).waitFor();
 assert.equal(await attendance.getByText('Attendance complete',{exact:true}).count(),0);
 await attendance.getByRole('button',{name:'Retry',exact:true}).click();
 await attendance.getByText('Attendance complete',{exact:true}).waitFor();
 // The viewer's dashboard drops the outstanding task and shows the event as completed (results live in history and Reliability).
 await eventCard(viewer).getByText('1 outstanding task').waitFor({state:'detached'});
 await eventCard(viewer).getByRole('button',{name:/ARC · Legion 1.*Completed/}).waitFor();
 for(const width of [320,390,428,820,1180,1280]){
   await viewer.setViewportSize({width,height:844});
   await viewer.screenshot({path:captures+'/events-'+width+'-attendance.png'});
 }
 await eventCard(viewer).getByRole('button',{name:/ARC · Legion 1.*Completed/}).click();
 const northvale=viewer.locator('.attendance-row[data-status="no-show"]').filter({hasText:'Northvale'});
 await viewer.getByRole('button',{name:'Mark no show for Northvale'}).click();
 await northvale.getByText(/No show · Saving/).waitFor();
 assert.equal(shared.players[0].plannerAttendance[plannerKey('canyon','ARC',1)].result,'attended');
 await viewer.getByRole('button',{name:'Mark no show for Juniper'}).click();
 await viewer.locator('.attendance-row[data-status="no-show"]').filter({hasText:'Juniper'}).getByText(/No show · Saving/).waitFor();
 await viewer.getByRole('button',{name:'Attendance actions for Northvale'}).click();
 await viewer.getByRole('button',{name:'Mark excused',exact:true}).click();
 await viewer.locator('.attendance-row[data-status="excused"]').filter({hasText:'Northvale'}).getByText(/Excused · Saving/).waitFor();
 assert.equal(shared.players[0].plannerAttendance[plannerKey('canyon','ARC',1)].result,'attended');
 finishNoShow();
 await viewer.getByRole('status').filter({hasText:'Saving to shared workspace'}).waitFor({state:'hidden'});
 await editor.getByRole('region',{name:'Record attendance'}).getByRole('button',{name:'Undo',exact:true}).click();
 await attendance.getByRole('button',{name:'Mark remaining 2 combatants as attended'}).waitFor();
 await attendance.getByRole('status').filter({hasText:'2 restored to pending.'}).waitFor();
 assert.equal(shared.players[0].plannerAttendance[plannerKey('canyon','ARC',1)].result,'excused');
 assert.equal(shared.players[1].plannerAttendance[plannerKey('canyon','ARC',1)].result,'no-show');
 failNextIndividual=true;
 await attendance.getByRole('button',{name:'Mark no show for Ember'}).click();
 const error=attendance.getByRole('alert').filter({hasText:'Ember · Attendance could not be confirmed. Tap Retry to check the same save.'});
 await error.waitFor();
 await attendance.locator('.attendance-row[data-status=""]').getByText('Ember').waitFor();
 assert.equal(await attendance.getByRole('button',{name:'Mark remaining 2 combatants as attended'}).isDisabled(),true);
 await error.getByRole('button',{name:'Retry'}).click();
 await attendance.locator('.attendance-row[data-status="no-show"]').getByText('Ember').waitFor();
 await attendance.getByRole('status').filter({hasText:'Saving to shared workspace'}).waitFor({state:'hidden'});
 assert.equal(shared.players.find(player=>player.username==='Ember').plannerAttendance[plannerKey('canyon','ARC',1)].result,'no-show');
 for(const context of contexts)await context.close();
 console.log('PASS: Foundry and Canyon attendance browser interactions at six viewport widths');
}finally{await browser?.close();server?.kill();}
