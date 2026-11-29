import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {plannerSlot,plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';

const origin=process.env.EVENT_PREVIEW_ORIGIN||'http://127.0.0.1:4193';
const server=process.env.EVENT_PREVIEW_ORIGIN?null:spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4193','--strictPort'],{stdio:'inherit'});
const captures=process.env.ATTENDANCE_CAPTURES||'attendance-captures';
const names=['Northvale','Juniper','Sółace 燈','Ember','Lumen'];
const roles=['join','join','join','join','sub'];
const players=names.map((username,index)=>({id:'p'+index,username,allianceTag:'ARC',avatarUrl:index===0?'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCI+PHJlY3Qgd2lkdGg9IjQwIiBoZWlnaHQ9IjQwIiBmaWxsPSIjNzNhMWI5Ii8+PC9zdmc+':undefined}));
let fixture={players};
for(const kind of ['foundry','canyon']){
 const plan={...plannerSlot(null,kind,'ARC',1),date:'2026-11-20',time:'01:00',registrations:Object.fromEntries(players.map((p,i)=>[p.id,roles[i]])),registeredUnder:Object.fromEntries(players.map(p=>[p.id,'ARC']))};
 fixture=updateEventPlanner(fixture,{kind,alliance:'ARC',legion:1,plan},Date.parse('2026-11-19T01:00:00Z'));
}
let browser;
try{
 for(let i=0;i<45;i++){
   try{if((await fetch(origin+'/event-preview.html')).ok)break;}catch{}
   await new Promise(resolve=>setTimeout(resolve,250));
 }
 await mkdir(captures,{recursive:true});
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
 for(const width of [320,390,430,820,1180,1280]){
  for(const kind of ['foundry','canyon']){
   const page=await browser.newPage({viewport:{width,height:950},timezoneId:'Pacific/Auckland'});
   page.setDefaultTimeout(12000);
   const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.clock.install({time:new Date('2026-11-20T01:59:50Z')});
   await page.clock.pauseAt(new Date('2026-11-20T01:59:59Z'));
   await page.goto(origin+'/event-preview.html');
   await page.evaluate(data=>sessionStorage.setItem('3573-event-preview-fixture-v1',JSON.stringify(data)),fixture);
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
   await region.getByRole('button',{name:'Mark remaining 4 as attended'}).waitFor();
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
   assert.equal(await sub.getByRole('button',{name:'Mark no show for Lumen'}).isDisabled(),true);
   await sub.getByRole('checkbox',{name:'Called up'}).check();
   await region.getByRole('button',{name:'Mark remaining 2 as attended'}).waitFor();
   await capture('called-up');
   const bulk=region.getByRole('button',{name:'Mark remaining 2 as attended'});
   await region.getByRole('searchbox').fill('Northvale');
   await region.getByLabel('Attendance filters').getByRole('button',{name:'No show',exact:true}).click();
   await bulk.click();
   const dialog=page.getByRole('dialog',{name:'Confirm attendance'});
   await dialog.getByText(/including players hidden by search or filters/).waitFor();
   await capture('confirmation');
   await dialog.getByRole('button',{name:'Cancel'}).click();
   await bulk.click();
   await dialog.getByRole('button',{name:'Confirm',exact:true}).click();
   await region.getByRole('button',{name:'Attendance complete'}).waitFor();
   await region.getByRole('searchbox').clear();
   await region.getByRole('button',{name:'All',exact:true}).click();
   await capture('complete');
   await region.getByRole('button',{name:'Open profile for Northvale'}).click();
   await page.getByText('Event reliability',{exact:true}).click();
   await page.getByText('0% · 1 eligible · 0 attended · 1 no-shows',{exact:true}).first().waitFor();
   await capture('reliability');
   await page.reload();
   if(kind==='canyon')await page.getByRole('button',{name:'Canyon Clash',exact:true}).click();
   await tab.click();
   await region.getByRole('button',{name:'Attendance complete'}).waitFor();
   await region.getByRole('button',{name:'Undo',exact:true}).click();
   await bulk.waitFor();
   assert.equal(await region.getByRole('status').filter({hasText:'2 restored to pending.'}).count(),1);
   const snapshot=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('3573-event-preview-fixture-v1')));
   assert.equal(snapshot.players[0].plannerAttendance[plannerKey(kind,'ARC',1)].result,'no-show');
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }
 console.log('PASS: Foundry and Canyon attendance browser interactions at six viewport widths');
}finally{await browser?.close();server?.kill();}
