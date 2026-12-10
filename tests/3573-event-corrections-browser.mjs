// Browser acceptance for the event planner corrections (synthetic preview build only).
//   cd roster-site && BUILD_EVENT_LIFECYCLE_PREVIEW=1 ../node_modules/.bin/vite build --outDir dist-lifecycle
//   node tests/3573-event-corrections-browser.mjs roster-site/dist-lifecycle [screenshot-directory]
import assert from 'node:assert/strict';
import {createReadStream,existsSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname,join,resolve} from 'node:path';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const dist = resolve(process.argv[2] || 'roster-site/dist-lifecycle');
const shots = process.argv[3] ? resolve(process.argv[3]) : null;
if (shots) mkdirSync(shots,{recursive:true});
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server = createServer((request,response) => {
  const path = new URL(request.url,'http://x').pathname;
  const file = join(dist,path === '/' ? 'event-lifecycle-preview.html' : path);
  if (!file.startsWith(dist) || !existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200,{'content-type':types[extname(file)] || 'application/octet-stream'});
  createReadStream(file).pipe(response);
}).listen(0);
await new Promise(done => server.once('listening',done));
const origin = 'http://127.0.0.1:' + server.address().port + '/event-lifecycle-preview.html?fresh=1';
const browser = await chromium.launch();
const errors = [];
for (const [width,height,scheme] of [[390,844,'dark'],[390,844,'light'],[1280,900,'light'],[1280,900,'dark']]) {
  const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:2,colorScheme:scheme});
  const page = await context.newPage();
  page.on('pageerror',error => errors.push(error.message));
  const tag = width + '-' + scheme;
  await page.goto(origin);
  const card = label => page.locator('article[aria-label="' + label + '"]');
  await card('Foundry').waitFor();
  const foundry = await card('Foundry').innerText();
  assert.match(foundry,/Beta/i,tag + ': Foundry card carries the Beta badge');
  assert.doesNotMatch(await card('Canyon Clash').innerText(),/Beta/i,tag + ': no Beta on other planners');
  assert.match(foundry,/ARC/);
  assert.doesNotMatch(foundry,/\bHOT\b|\bBAD\b/,tag + ': only participating alliances are listed');
  const canyon = await card('Canyon Clash').innerText();
  assert.match(canyon,/No battle plans yet/);
  assert.match(canyon,/Start planning for your alliance\./);
  assert.match(canyon,/Plan battle/);
  const badge = card('Foundry').locator('.beta-badge');
  const box = await badge.boundingBox();
  assert.ok(box && box.height < 24 && box.width < 60,tag + ': badge is small');
  const color = await badge.evaluate(el => getComputedStyle(el).color);
  console.log('ok', tag, 'badge colour', color);
  if (shots) await page.screenshot({path:join(shots,'overview-' + tag + '.png'),fullPage:true});
  await context.close();
}
await browser.close(); server.close();
assert.deepEqual(errors,[]);
console.log('all browser checks passed');
