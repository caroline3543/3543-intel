import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {indexLeadershipEvents} from '../src/services/eventLeadership.js';

const {ATTENDANCE_QA_ORIGIN:origin,ATTENDANCE_QA_PASSWORD:password,ATTENDANCE_QA_SHARE:share,
  ATTENDANCE_QA_PROXY_SPKI:proxyFingerprint,COMMAND_CAPTURES:captures='command-centre-hosted-captures'}=process.env;
assert.match(origin??'',/^https:\/\/3573-caroline-[a-z0-9-]+\.vercel\.app$/);
assert.ok(password,'A QA-only password is required.');
const proxy=proxyFingerprint&&process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined;
const browser=await chromium.launch({proxy,args:proxy?['--ignore-certificate-errors-spki-list='+proxyFingerprint]:[]});
const getWorkspace=async context=>{
  const response=await context.request.get(origin+'/api/workspace');
  assert.equal(response.status(),200);
  const workspace=await response.json();
  assert.deepEqual(workspace.data.players.map(p=>p.username),['QA Northvale','QA Juniper','QA Ember','QA Amber','QA Lumen']);
  return workspace;
};

async function session() {
  const context=await browser.newContext({viewport:{width:428,height:926},timezoneId:'Pacific/Auckland'});
  if(share){
    const link=await context.request.get(origin+'/?_vercel_share='+encodeURIComponent(share));
    assert.equal(link.status(),200);
  }
  assert.equal((await context.request.get(origin+'/api/workspace')).status(),401);
  const signIn=await context.request.post(origin+'/api/session',{headers:{Origin:origin},data:{password}});
  assert.equal(signIn.status(),200);
  assert.equal((await signIn.json()).authenticated,true);
  return context;
}

async function openEvents(context) {
  const page=await context.newPage();
  await page.goto(origin);
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await nav.waitFor();
  const skip=page.getByRole('button',{name:'Skip',exact:true});
  if(await skip.isVisible())await skip.click();
  await nav.getByRole('button',{name:'Events',exact:true}).click();
  return page;
}

const matches=(page,title)=>page.getByRole('article',{name:title,exact:true});
const reportFor=page=>page.getByRole('article',{name:'Event attendance report'});
const rate=(attended,sample)=>Math.round(100*attended/sample)+'% · '+attended+'/'+sample;

try {
  await mkdir(captures,{recursive:true});
  const writer=await session();
  const reader=await session();
  const before=await getWorkspace(writer);
  for(const [kind,title] of [['foundry','Foundry'],['canyon','Canyon Clash']]){
    const event=indexLeadershipEvents(before.data).find(item=>item.current&&item.kind===kind&&item.alliance==='ARC'&&item.legion===1);
    assert.match(event.occurrenceId,/:sub-completion-qa$/);
    const qa=event.rows.find(row=>row.player?.username==='QA Northvale');
    assert.equal(qa.status,'no-show');
    const legion={name:/ARC · Legion 1/};
    const writePage=await openEvents(writer);
    const readPage=await openEvents(reader);
    await matches(readPage,title).getByRole('button',legion).click();
    await matches(readPage,title).getByRole('button',{name:'Event details'}).click();
    const report=reportFor(readPage);
    await report.getByRole('heading',{name:title+' · ARC · Legion 1'}).waitFor();
    await report.getByText(new Date(event.start).toISOString().slice(0,16).replace('T',' · ')+' UTC',{exact:true}).waitFor();
    await report.getByText(rate(event.metrics.attended,event.metrics.sample),{exact:true}).waitFor();
    await matches(writePage,title).getByRole('button',legion).click();
    await matches(writePage,title).getByRole('button',{name:'Open attendance',exact:true}).click();
    const planner=writePage.getByRole('region',{name:'Record attendance'});
    const waitForSave=()=>planner.getByText(/Saving to shared workspace/).waitFor({state:'hidden'});
    try {
      await planner.getByRole('button',{name:'Attendance actions for QA Northvale'}).click();
      await planner.getByRole('button',{name:'Mark attended',exact:true}).click();
      await waitForSave();
      await report.getByText(rate(event.metrics.attended+1,event.metrics.sample),{exact:true}).waitFor({timeout:45000});
      const retrieved=await getWorkspace(reader);
      assert.equal(retrieved.data.players.find(p=>p.id===qa.id).plannerAttendance[event.occurrenceId].result,'attended');
      await readPage.screenshot({path:captures+'/'+kind+'-corrected-428.png'});
    } finally {
      const latest=await getWorkspace(writer);
      if(latest.data.players.find(p=>p.id===qa.id).plannerAttendance[event.occurrenceId].result==='attended'){
        await planner.getByRole('button',{name:'Mark no show for QA Northvale'}).click();
        await waitForSave();
        await report.getByText(rate(event.metrics.attended,event.metrics.sample),{exact:true}).waitFor({timeout:45000});
      }
    }
    await writePage.close();
    await readPage.close();
  }
  const after=await getWorkspace(reader);
  assert.equal(after.revision,before.revision+4);
  assert.deepEqual(after.data.foundry.eventArchives,before.data.foundry.eventArchives);
  console.log(JSON.stringify({origin,initialRevision:before.revision,finalRevision:after.revision,
    independentBrowserContexts:2,unauthenticatedWorkspace:401,reportsRefreshed:['Foundry','Canyon Clash'],productionWrites:0}));
} finally {
  await browser.close();
}
