import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const {ATTENDANCE_QA_ORIGIN: origin, ATTENDANCE_QA_CAPTURES: captures='attendance-hosted-captures'} = process.env;
const password = process.env.ATTENDANCE_QA_PASSWORD;
assert.ok(origin && password, 'Set the isolated attendance preview origin and QA password.');
assert.match(origin, /^https:\/\/3573-caroline-[a-z0-9-]+\.vercel\.app$/);
const headers = {Origin: origin};
const proxy = process.env.ATTENDANCE_QA_USE_PROXY && process.env.HTTPS_PROXY ? {server:process.env.HTTPS_PROXY} : undefined;
const browser = await chromium.launch({proxy});
async function signIn() {
  const context = await browser.newContext({viewport:{width:428,height:926}});
  if (process.env.ATTENDANCE_QA_SHARE) {
    const access = await context.request.get(origin + '/?_vercel_share=' + encodeURIComponent(process.env.ATTENDANCE_QA_SHARE));
    assert.equal(access.status(), 200, 'Open the protected preview with the deployment-scoped share');
  }
  const denied = await context.request.get(origin + '/api/workspace');
  assert.equal(denied.status(), 401);
  const login = await context.request.post(origin + '/api/session', {headers, data:{password}});
  assert.equal(login.status(), 200, 'Sign in to the dedicated preview');
  assert.ok((await login.json()).authenticated);
  const initial = await context.request.get(origin + '/api/workspace');
  assert.equal(initial.status(), 200);
  const workspace = await initial.json();
  assert.deepEqual(workspace.data.players.map(player => player.username),
    ['QA Northvale','QA Juniper','QA Ember','QA Amber','QA Lumen']);
  return {context, workspace};
}

async function openPlanner(context, kind) {
  const page = await context.newPage();
  await page.goto(origin);
  const navigation = page.getByRole('navigation',{name:'Main navigation'});
  await navigation.waitFor();
  const skip = page.getByRole('button',{name:'Skip',exact:true});
  if (await skip.isVisible()) await skip.click();
  await navigation.getByRole('button',{name:'Events'}).click();
  const label=kind==='foundry'?'Foundry':'Canyon Clash';
  const card=page.getByRole('article',{name:label,exact:true});
  await card.getByRole('button',{name:label,exact:true}).click();
  await page.getByRole('button',{name:'Attendance',exact:true}).click();
  await page.getByRole('region',{name:'Record attendance'}).waitFor();
  return page;
}

const expected = {'QA Northvale':'no-show', 'QA Juniper':'excused', 'QA Ember':'attended', 'QA Amber':'attended', 'QA Lumen':'not-called'};
const saved = region => region.getByRole('status').filter({hasText:'Saving to shared workspace'}).waitFor({state:'hidden'});
const status = (region, name, result) => region.locator('.attendance-row[data-status="'+result+'"]').getByText(name,{exact:true}).waitFor();

try {
  await mkdir(captures,{recursive:true});
  const {context: editor, workspace: initial} = await signIn();
  for (const kind of ['foundry','canyon']) {
    const page = await openPlanner(editor,kind);
    const region = page.getByRole('region',{name:'Record attendance'});
    await region.getByRole('button',{name:'Mark no show for QA Northvale'}).click();
    await status(region,'QA Northvale','no-show');
    await region.getByRole('button',{name:'Attendance actions for QA Juniper'}).click();
    await region.getByRole('button',{name:'Mark excused',exact:true}).click();
    await status(region,'QA Juniper','excused');
    await region.getByRole('button',{name:'Mark QA Amber as participated'}).click();
    await status(region,'QA Amber','attended');
    await saved(region);
    await region.getByRole('button',{name:'Mark remaining 1 combatants as attended'}).click();
    await page.getByRole('dialog',{name:'Confirm attendance'}).getByRole('button',{name:'Confirm',exact:true}).click();
    await region.getByText('Attendance complete',{exact:true}).waitFor();
    await status(region,'QA Lumen','not-called');
    assert.equal(await region.getByText(/Resolve .* called-up/).count(),0);
    await saved(region);
    await region.getByRole('button',{name:'Attendance actions for QA Lumen'}).click();
    await region.getByRole('button',{name:'Mark not called up'}).click();
    await region.getByText('Attendance complete',{exact:true}).waitFor();
    await saved(region);
    assert.equal(await region.getByRole('alert').count(),0);
    for (const [name,result] of Object.entries(expected)) await status(region,name,result);
    await page.screenshot({path:captures+'/'+kind+'-saved-428.png'});
    await page.close();
  }

  const {context: reader, workspace: retrieved} = await signIn();
  assert.ok(retrieved.revision > initial.revision);
  for (const kind of ['foundry','canyon']) {
    const key = retrieved.data.foundry.eventPlans[JSON.stringify([kind,'ARC',1])].occurrenceId;
    for (const player of retrieved.data.players) {
      const record = player.plannerAttendance[key];
      const effective = record.role==='sub'&&!record.calledUp ? 'not-called' : record.result;
      assert.equal(effective,expected[player.username]);
    }
    const page = await openPlanner(reader,kind);
    const region = page.getByRole('region',{name:'Record attendance'});
    for (const [name,result] of Object.entries(expected)) await status(region,name,result);
    await page.screenshot({path:captures+'/'+kind+'-independent-428.png'});
    await page.close();
  }
  const latest = await reader.request.get(origin+'/api/workspace?revision='+retrieved.revision);
  assert.equal((await latest.json()).unchanged,true);
  console.log(JSON.stringify({origin, initialRevision:initial.revision, retrievedRevision:retrieved.revision,
    eventTypes:['foundry','canyon'], distinctBrowserContexts:2, matchedPlayers:retrieved.data.players.length, productionWrites:0}));
} finally {
  await browser.close();
}
