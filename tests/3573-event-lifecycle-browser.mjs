// Browser acceptance run for the event lifecycle. Serves a BUILD_EVENT_LIFECYCLE_PREVIEW=1 build (synthetic data)
// and drives it at phone width.
//   cd roster-site && BUILD_EVENT_LIFECYCLE_PREVIEW=1 ../node_modules/.bin/vite build --outDir dist-lifecycle
//   node tests/3573-event-lifecycle-browser.mjs roster-site/dist-lifecycle [screenshot-directory]
import assert from 'node:assert/strict';
import {createReadStream,existsSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname,join,resolve} from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const dist = resolve(process.argv[2] || 'roster-site/dist-lifecycle');
const shots = process.argv[3] ? resolve(process.argv[3]) : null;
if (shots) mkdirSync(shots,{recursive:true});
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
const server = createServer((request,response) => {
  const path = new URL(request.url,'http://x').pathname;
  const file = join(dist,path === '/' ? 'event-lifecycle-preview.html' : path);
  if (!file.startsWith(dist) || !existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200,{'content-type':types[extname(file)] || 'application/octet-stream'});
  createReadStream(file).pipe(response);
}).listen(0);
await new Promise(done => server.once('listening',done));
const origin = 'http://127.0.0.1:' + server.address().port + '/event-lifecycle-preview.html';

const browser = await chromium.launch();
const context = await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots ? 2 : 1});
const page = await context.newPage();
const errors = [];
page.on('pageerror',error => errors.push(error.message));
page.on('console',message => { if (message.type() === 'error') errors.push(message.text()); });
page.on('dialog',dialog => dialog.accept());
const checks = [];
const check = (name,fn) => async () => { await fn(); checks.push(name); console.log('ok - ' + name); };
const shot = async name => { if (shots) await page.screenshot({path:join(shots,name + '.png')}); };
const card = label => page.locator('article[aria-label="' + label + '"]');
const text = locator => locator.innerText();
const events = () => page.getByRole('button',{name:'Events',exact:true}).first();
const tab = name => page.getByRole('navigation',{name:'Events views'}).getByRole('button',{name,exact:true});
const backToEvents = async () => { await page.getByRole('button',{name:'‹ Back to Events'}).click(); await card('Foundry').waitFor(); };
const openMenu = async () => { await page.getByRole('button',{name:'Planner options'}).click(); };
const allianceRate = async () => { await tab('Reliability').click(); const row = await text(page.locator('.events-alliance-row').first()); await tab('Events').click(); return row.replace(/\s+/g,' ').trim(); };
const openLab = async () => { const lab = page.locator('details.lifecycle-lab'); if (!(await lab.getAttribute('open') !== null)) await lab.locator('summary').click(); };
const pickLegion = async n => page.getByRole('button',{name:'Legion ' + n,exact:true}).click();

await page.goto(origin + '?fresh=1');
await card('Foundry').waitFor();

await check('events tab leads with active events and no results or percentages',async () => {
  const foundry = await text(card('Foundry'));
  assert.match(foundry,/ARC · Legion 1/);
  assert.match(foundry,/Completed/);
  assert.match(foundry,/ARC · Legion 2/);
  assert.match(foundry,/Ready/);
  assert.doesNotMatch(foundry,/%|no-show/i,'history is not shown on the Events tab');
  const canyon = await text(card('Canyon Clash'));
  assert.match(canyon,/No active event/);
  assert.match(canyon,/Ready for your next battle\./);
  await card('Canyon Clash').getByRole('button',{name:'Start new event'}).waitFor();
  await card('Canyon Clash').getByRole('button',{name:/Previous events/}).waitFor();
  await shot('events-with-active-and-empty');
})();

const reliabilityBefore = await allianceRate();
assert.match(reliabilityBefore,/ARC.*\d+%/,'reliability has a percentage before any reset');

await check('resetting a played event keeps its history and reliability, and removes its outstanding tasks',async () => {
  await card('Foundry').getByRole('button',{name:/ARC · Legion 1/}).click();
  await openMenu();
  await page.getByRole('button',{name:'Reset current planner'}).click();
  await page.getByRole('group',{name:'Reset planner confirmation'}).getByRole('combobox').selectOption('1');
  await page.getByRole('button',{name:'Confirm reset'}).click();
  await backToEvents();
  const foundry = await text(card('Foundry'));
  assert.doesNotMatch(foundry,/ARC · Legion 1/,'the reset legion is no longer an active event');
  assert.match(foundry,/ARC · Legion 2/);
  assert.doesNotMatch(foundry,/outstanding/i);
  assert.equal(await allianceRate(),reliabilityBefore,'reliability is unchanged by a reset');
  await card('Foundry').getByRole('button',{name:/Previous events/}).click();
  assert.match(await text(page.locator('section[aria-label="Foundry previous events"]')),/ARC · Legion 1/);
  await shot('previous-events');
  await page.getByRole('button',{name:'‹ Back to Events'}).click();
})();

await check('resetting an unplayed event discards it: no ghost in the calendar, history or reliability',async () => {
  await tab('Calendar').click();
  assert.match(await text(page.locator('.events-schedule')),/Foundry/);
  await tab('Events').click();
  await card('Foundry').getByRole('button',{name:/ARC · Legion 2/}).click();
  await pickLegion(2);
  await openMenu();
  await page.getByRole('button',{name:'Reset current planner'}).click();
  await page.getByRole('group',{name:'Reset planner confirmation'}).getByRole('combobox').selectOption('2');
  await page.getByRole('button',{name:'Confirm reset'}).click();
  await backToEvents();
  const foundry = await text(card('Foundry'));
  assert.match(foundry,/No active event/);
  assert.match(foundry,/Ready for your next battle\./);
  await tab('Calendar').click();
  assert.match(await text(page.locator('.command-centre')),/No upcoming events scheduled/);
  assert.equal(await allianceRate(),reliabilityBefore);
  await shot('no-active-event');
})();

await check('start new event opens a clean independent draft that survives a reload',async () => {
  await card('Foundry').getByRole('button',{name:'Start new event'}).click();
  const sheet = page.getByRole('dialog',{name:'Start new Foundry event'});
  await sheet.getByRole('button',{name:'Legion 1'}).click();
  await shot('start-sheet');
  await sheet.getByRole('button',{name:'Start event'}).click();
  await page.getByRole('heading',{name:'Foundry'}).first().waitFor();
  await backToEvents();
  const foundry = await text(card('Foundry'));
  assert.match(foundry,/ARC · Legion 1/);
  assert.match(foundry,/Draft/);
  assert.match(foundry,/No start time yet/);
  assert.doesNotMatch(foundry,/%|no-show/i,'the new event inherits no attendance');
  await page.reload();
  await card('Foundry').waitFor();
  const reloaded = await text(card('Foundry'));
  assert.match(reloaded,/ARC · Legion 1/);
  assert.match(reloaded,/Draft/);
  assert.doesNotMatch(reloaded,/Legion 2/,'the reset legion does not come back after a reload');
  assert.equal(await allianceRate(),reliabilityBefore);
})();

await check('starting again on a clean draft opens it instead of creating a second instance',async () => {
  await card('Foundry').getByRole('button',{name:'Start new event'}).click();
  const sheet = page.getByRole('dialog',{name:'Start new Foundry event'});
  await sheet.getByRole('button',{name:'Legion 1'}).click();
  assert.match(await text(sheet),/clean draft already exists/);
  await sheet.getByRole('button',{name:'Open draft'}).click();
  await page.getByRole('heading',{name:'Foundry'}).first().waitFor();
  await backToEvents();
})();

await check('duplicating a previous event copies planning choices, never attendance or completion',async () => {
  await card('Foundry').getByRole('button',{name:/ARC · Legion 1/}).click();
  await openMenu();
  await page.getByRole('button',{name:'Duplicate previous event'}).click();
  const sheet = page.getByRole('dialog',{name:'Start new Foundry event'});
  assert.match(await text(sheet),/never copied/);
  await shot('duplicate-sheet');
  await sheet.getByLabel('Legion time').uncheck();
  await sheet.getByRole('button',{name:'Duplicate and start'}).click();
  await page.getByRole('heading',{name:'Foundry'}).first().waitFor();
  await backToEvents();
  const foundry = await text(card('Foundry'));
  assert.match(foundry,/ARC · Legion 1/);
  assert.match(foundry,/Planning/);
  assert.doesNotMatch(foundry,/%|no-show|pending/i);
  await shot('after-duplicate');
})();

await check('cross-device: a stale snapshot edit cannot resurrect a reset event',async () => {
  await page.goto(origin + '?fresh=1');
  await card('Foundry').waitFor();
  await openLab();
  await page.getByRole('button',{name:'1 · Take stale device snapshot'}).click();
  await card('Foundry').getByRole('button',{name:/ARC · Legion 2/}).click();
  await pickLegion(2);
  await openMenu();
  await page.getByRole('button',{name:'Reset current planner'}).click();
  await page.getByRole('group',{name:'Reset planner confirmation'}).getByRole('combobox').selectOption('2');
  await page.getByRole('button',{name:'Confirm reset'}).click();
  await backToEvents();
  assert.match(await text(card('Foundry')),/No active event|ARC · Legion 1/);
  await openLab();
  await page.getByRole('button',{name:'2 · Sync stale device edit'}).click();
  await page.getByRole('button',{name:'3 · Restore older copy'}).click();
  assert.match(await text(page.getByRole('status').last()),/0 conflicts/);
  const foundry = await text(card('Foundry'));
  assert.doesNotMatch(foundry,/ARC · Legion 2/,'neither the stale edit nor the older copy revives the reset legion');
})();

await check('the page raised no console or runtime errors',async () => { assert.deepEqual(errors,[]); })();
await browser.close();
server.close();
console.log(checks.length + ' browser checks passed');
