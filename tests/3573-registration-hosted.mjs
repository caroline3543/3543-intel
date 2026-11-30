import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const {ATTENDANCE_QA_ORIGIN:origin,ATTENDANCE_QA_PASSWORD:password,ATTENDANCE_QA_SHARE:share,
  ATTENDANCE_QA_PROXY_SPKI:proxyFingerprint}=process.env;
assert.match(origin??'',/^https:\/\/3573-caroline-[a-z0-9-]+\.vercel\.app$/);
assert.ok(password,'A QA-only password is required.');
const proxy=proxyFingerprint&&process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined;
const browser=await chromium.launch({proxy,args:proxy?['--ignore-certificate-errors-spki-list='+proxyFingerprint]:[]});

async function session() {
  const context=await browser.newContext({viewport:{width:430,height:880}});
  if(share){
    const link=await context.request.get(origin+'/?_vercel_share='+encodeURIComponent(share));
    assert.equal(link.status(),200);
  }
  assert.equal((await context.request.get(origin+'/api/workspace')).status(),401);
  const login=await context.request.post(origin+'/api/session',{headers:{Origin:origin},data:{password}});
  assert.equal(login.status(),200);
  const workspace=await context.request.get(origin+'/api/workspace');
  assert.equal(workspace.status(),200);
  const snapshot=await workspace.json();
  assert.deepEqual(snapshot.data.players.map(p=>p.username),['QA Northvale','QA Juniper','QA Ember','QA Amber','QA Lumen']);
  return {context,snapshot};
}
async function planner(context,title) {
  const page=await context.newPage();
  await page.goto(origin);
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await nav.waitFor();
  const skip=page.getByRole('button',{name:'Skip',exact:true});
  if(await skip.isVisible())await skip.click();
  await nav.getByRole('button',{name:'Events',exact:true}).click();
  await page.getByRole('button',{name:new RegExp('^'+title)}).click();
  await page.getByRole('heading',{name:title,exact:true}).waitFor();
  return page;
}
try {
  const writer=await session();
  const scenarios=[['foundry','Foundry',7731,8891],['canyon','Canyon Clash',1234567891,987654321]];
  for(const [kind,title,combatant,substitute] of scenarios){
    const slot=JSON.stringify([kind,'ARC',1]);
    assert.match(writer.snapshot.data.foundry.eventPlans[slot].occurrenceId,/:registration-qa$/);
    const page=await planner(writer.context,title);
    await page.getByRole('button',{name:'Edit participants',exact:true}).click();
    const workspace=page.getByRole('dialog',{name:'Registration',exact:true});
    assert.equal(await workspace.getByRole('button',{name:/QA Northvale/}).getAttribute('aria-pressed'),'true');
    await workspace.getByRole('button',{name:/QA Ember/}).click();
    await workspace.getByRole('button',{name:'Next: Substitutes',exact:true}).click();
    await workspace.getByRole('button',{name:/QA Amber/}).click();
    await workspace.getByRole('button',{name:'Next: Troop power',exact:true}).click();
    await workspace.getByRole('textbox',{name:'Draft troop power for QA Ember'}).fill(String(combatant));
    await workspace.getByRole('button',{name:'Paste troop power',exact:true}).click();
    await workspace.getByRole('textbox',{name:'Username and event troop power'}).fill('QA Amber\t'+substitute);
    await workspace.getByRole('button',{name:'Apply to draft',exact:true}).click();
    await workspace.getByRole('button',{name:'Review registration',exact:true}).click();
    await workspace.getByRole('button',{name:'Save registration',exact:true}).click();
    await workspace.waitFor({state:'hidden',timeout:45000});
    await page.getByText('Registration saved.',{exact:true}).waitFor();
    await page.close();
  }
  const reader=await session();
  assert.ok(reader.snapshot.revision>=writer.snapshot.revision+2);
  const oldAttendance=writer.snapshot.data.players.map(p=>p.plannerAttendance);
  assert.deepEqual(reader.snapshot.data.players.map(p=>p.plannerAttendance),oldAttendance);
  assert.deepEqual(reader.snapshot.data.foundry.eventArchives,writer.snapshot.data.foundry.eventArchives);
  for(const [kind,title,combatant,substitute] of scenarios){
    const slot=reader.snapshot.data.foundry.eventPlans[JSON.stringify([kind,'ARC',1])];
    const id=name=>reader.snapshot.data.players.find(player=>player.username==='QA '+name).id;
    assert.equal(slot.registrations[id('Northvale')],'join');
    assert.equal(slot.registrations[id('Ember')],'join');
    assert.equal(slot.registrations[id('Amber')],'sub');
    assert.equal(slot.powerByPlayer[id('Ember')],combatant);
    assert.equal(slot.powerByPlayer[id('Amber')],substitute);
    const page=await planner(reader.context,title);
    await page.getByRole('button',{name:'QA Ember · Legion 1 Combatant',exact:true}).waitFor();
    await page.getByRole('button',{name:'QA Amber · Legion 1 Substitute',exact:true}).waitFor();
    await page.close();
  }
  console.log(JSON.stringify({startRevision:writer.snapshot.revision,endRevision:reader.snapshot.revision,
    eventTypes:['foundry','canyon'],independentBrowserContexts:2,historicalAttendancePreserved:true}));
}finally{await browser.close();}
