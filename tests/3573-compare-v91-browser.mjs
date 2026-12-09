// Browser acceptance for Compare V9.1. Needs the preview build served on BASE (default
// http://localhost:4173): BUILD_COMPARE_PREVIEW=1 vite build, then serve roster-site/dist.
// Playwright is resolved from NODE_PATH or node_modules. SHOTS=dir saves screenshots.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const BASE=process.env.BASE||'http://localhost:4173',URL=BASE+'/compare-preview.html',SHOTS=process.env.SHOTS||'';
const WIDTHS=(process.env.WIDTHS||'320,375,390,430,600,768,834,1024,1194,1280,1440').split(',').map(Number);
if(SHOTS)mkdirSync(SHOTS,{recursive:true});
let failures=0;
const check=(ok,msg)=>{if(!ok){failures++;console.error('FAIL',msg);}else console.log('ok  ',msg);};
const browser=await chromium.launch();

async function open(width,collapsed,height=900){
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
 await ctx.addInitScript(c=>{try{localStorage.setItem('caroline3573_preferences_v1',JSON.stringify({tutorialSeen:true,haptics:false}));localStorage.setItem('caroline3573_nav_collapsed',c?'1':'0');}catch{}},collapsed);
 const page=await ctx.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto(URL);await page.waitForSelector('nav[aria-label="Main navigation"]');
 await page.locator('nav[aria-label="Main navigation"] button[aria-label="Compare"]').click();
 await page.waitForSelector('.cmp');
 return {ctx,page,errors};
}
const choose=async(page,tags)=>{
 await page.getByRole('button',{name:/Choose alliances|Change alliances/}).first().click();
 for(const t of tags)await page.locator('dialog label.cmp-opt',{hasText:t}).first().click();
 await page.getByRole('button',{name:/^Compare \d/}).click();
 await page.waitForSelector('#cmp-furnace');
};
const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
const snap=async(page,name)=>{if(SHOTS)await page.screenshot({path:`${SHOTS}/${name}.png`,fullPage:true});};

// 1. Flows at a desktop width.
{
 const {ctx,page,errors}=await open(1280,false);
 check(await page.getByRole('button',{name:'Choose alliances'}).isVisible(),'empty state offers Choose alliances');
 check(await page.getByRole('button',{name:'States',exact:true}).isVisible(),'States mode is retained');
 await page.getByRole('button',{name:'Choose alliances'}).click();
 check(await page.getByText('Choose at least two alliances to compare.').isVisible(),'explains why two sources are required');
 check(await page.locator('dialog .gold').isDisabled(),'Compare disabled below two sources');
 await page.getByRole('button',{name:'Cancel'}).click();
 check(await page.getByRole('button',{name:'Choose alliances'}).isVisible(),'cancel leaves selection unchanged');
 await choose(page,['ARC','HOT']);
 check(await page.getByRole('button',{name:'Change alliances'}).isVisible(),'Change alliances visible once established');
 await snap(page,'full-1280');
 // cancel keeps the existing comparison
 await page.getByRole('button',{name:'Change alliances'}).click();
 await page.locator('dialog label.cmp-opt',{hasText:'HOT'}).click();
 await page.getByRole('button',{name:'Cancel'}).click();
 check(await page.locator('.cmp-chip').count()===2,'cancelling a draft does not modify the comparison');
 // Furnace
 const bins=await page.locator('.cmp-col .cmp-collabel').allInnerTexts();
 check(JSON.stringify(bins)===JSON.stringify(['Pre-FC','FC1–4','FC5','FC6','FC7','FC8']),'exactly six furnace categories');
 await page.locator('.cmp-col',{hasText:'FC8'}).click();
 check(await page.locator('.cmp-col[aria-pressed=true]').innerText().then(t=>t.includes('FC8')),'category selection highlights FC8');
 check(await page.getByRole('heading',{name:/FC8 · Roster distribution/}).isVisible(),'selected category shows quantities');
 await page.getByText('Furnace breakdown').click();
 check(await page.locator('table caption',{hasText:'furnace level'}).isVisible(),'furnace breakdown table opens');
 // Helios
 check(await page.locator('[data-testid=helios-totals] .cmp-big').count()===2,'permanent Helios totals for each alliance');
 const inclusive=await page.locator('[data-testid=helios-results] .cmp-big').first().innerText();
 await page.getByRole('button',{name:'Only selected types'}).click();
 const exact=await page.locator('[data-testid=helios-results] .cmp-big').first().innerText();
 check(Number(exact)<=Number(inclusive),'exact matching never exceeds inclusive ('+exact+' <= '+inclusive+')');
 await page.getByRole('button',{name:/Lancer/}).click();
 check(await page.getByRole('button',{name:'Only selected types'}).count()===0,'matching control hidden when all three types selected');
 for(const t of ['Infantry','Lancer','Marksman'])await page.getByRole('button',{name:new RegExp(t)}).first().click();
 check(await page.getByText('Select at least one troop type to see results.').isVisible(),'no selection shows an instruction, not zero');
 await page.getByRole('button',{name:'Number of types'}).click();
 check(await page.getByRole('button',{name:/Helios types/}).count()>=2,'number-of-types cards shown');
 await snap(page,'helios-count-1280');
 await page.getByRole('button',{name:'Troop types'}).click();
 // Labyrinth
 check(await page.locator('#cmp-lab tbody tr').count()===10,'Top 10 matrix has ten ranks');
 await page.getByRole('button',{name:'All ranked'}).click();
 check(await page.locator('#cmp-lab tbody tr').count()>10,'all-ranked view lists players');
 await page.getByRole('button',{name:'Chart'}).click();
 check(await page.locator('#cmp-lab svg[role=img]').isVisible(),'Labyrinth chart renders');
 await page.getByRole('button',{name:'Side by side'}).click();
 // Report
 await page.getByRole('button',{name:'Share report'}).click();
 const quick=await page.locator('#cmp-report-text').inputValue();
 check(/Confirmed Helios players/.test(quick)&&/FC7/.test(quick)&&!/Pre-FC:/.test(quick),'quick summary content');
 await page.getByRole('button',{name:'Full comparison'}).click();
 const full=await page.locator('#cmp-report-text').inputValue();
 check(/Pre-FC:/.test(full)&&/Percentages use the full roster/.test(full)&&/Source:/.test(full),'full comparison content');
 await page.locator('input[type=text]').first().fill('Leaders sync');
 check((await page.locator('#cmp-report-text').inputValue()).startsWith('**Leaders sync**'),'report title is editable');
 await page.context().grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{});
 await page.getByRole('button',{name:'Copy report'}).click();
 await page.getByText(/^Copied\.|Copying is blocked/).waitFor();
 check(true,'copy confirmation shown');
 const copied=await page.evaluate(()=>navigator.clipboard.readText()).catch(()=>null);
 if(copied!==null)check(copied===await page.locator('#cmp-report-text').inputValue(),'copied text equals the previewed report');
 await page.keyboard.press('Escape');
 // Persist across navigation
 await page.locator('nav[aria-label="Main navigation"] button[aria-label="Members"]').click();
 await page.locator('nav[aria-label="Main navigation"] button[aria-label="Compare"]').click();
 await page.waitForSelector('#cmp-furnace');
 check(await page.locator('.cmp-chip').count()===2,'comparison preserved after navigating away');
 // four sources via external lookup, max four
 await page.getByRole('button',{name:'Change alliances'}).click();
 await page.getByText('Find another alliance').click();
 await page.getByLabel('State number').fill('3581');await page.getByLabel(/Alliance tag/).fill('ZZZ');
 await page.getByRole('button',{name:'Look up'}).click();
 await page.getByText(/No alliance was found with that tag/).waitFor();
 check(await page.getByText(/No alliance was found with that tag/).isVisible(),'failed lookup explains itself in plain language');
 check(!(await page.locator('dialog').innerText()).includes('synthetic'),'raw service errors are not shown');
 for(const [s,t] of [['3581','ACE'],['3568','ICE'],['3581','KNG']]){
  await page.getByLabel('State number').fill(s);await page.getByLabel(/Alliance tag/).fill(t);
  await page.getByRole('button',{name:'Look up'}).click();await page.getByText('Found '+t+' in state '+s).waitFor();
 }
 check(await page.locator('dialog input[type=checkbox]:checked').count()===4,'looked-up alliances are added to the draft until four are chosen');
 check(await page.locator('dialog input[type=checkbox]:not(:checked)').first().isDisabled(),'a fifth source cannot be chosen');
 await page.getByRole('button',{name:'Compare 4'}).click();await page.waitForSelector('#cmp-furnace');
 check(await page.locator('.cmp-chip').count()===4,'four sources compared');
 check((await page.locator('.cmp-fresh summary').click(),await page.locator('.cmp-fresh div',{hasText:'Current alliance · looked up'}).count())===2,'looked-up sources labelled as current alliances');
 check(await page.getByText('No troop information recorded').count()>=2,'looked-up alliances show troop information as unknown, not zero');
 await snap(page,'four-1280');
 check(errors.length===0,'no console errors ('+errors.slice(0,2).join(' | ')+')');
 await ctx.close();
}
// 2. Members entry point passes sources through.
{
 const {ctx,page}=await open(1280,false);
 await page.locator('nav[aria-label="Main navigation"] button[aria-label="Members"]').click();
 await page.getByRole('button',{name:/Compare \d loaded alliances/}).click();
 await page.waitForSelector('#cmp-furnace');
 check(await page.locator('.cmp-chip').count()===2,'Members opens Compare with its alliances already chosen');
 await ctx.close();
}
// 3. Responsive sweep, both sidebar states.
for(const collapsed of [false,true])for(const w of WIDTHS){
 const {ctx,page,errors}=await open(w,collapsed,Math.max(700,Math.round(w*1.3)));
 await choose(page,['ARC','HOT']);
 const o=await overflow(page);
 check(o<=0,`${w}px sidebar ${collapsed?'collapsed':'expanded'}: no page-level horizontal overflow (${o})`);
 const small=await page.evaluate(()=>[...document.querySelectorAll('.cmp button, .cmp summary')].filter(b=>b.offsetParent&&b.getBoundingClientRect().height<43.5).map(b=>b.textContent.trim().slice(0,20)));
 check(small.length===0,`${w}px: controls are at least 44px tall ${small.slice(0,3)}`);
 const split=await page.evaluate(()=>{const g=document.querySelector('.cmp-hsplit');return getComputedStyle(g).gridTemplateColumns.split(' ').length;});
 const cw=await page.evaluate(()=>document.querySelector('.cmp').getBoundingClientRect().width);
 check((cw>=760)===(split===2),`${w}px (content ${Math.round(cw)}px): Helios controls ${split===2?'beside':'above'} results`);
 if(SHOTS&&[390,768,834,1024,1280].includes(w))await snap(page,`full-${w}-${collapsed?'collapsed':'expanded'}`);
 check(errors.length===0,`${w}px: no console errors`);
 await ctx.close();
}
await browser.close();
console.log(failures?failures+' check(s) failed':'all checks passed');
process.exit(failures?1:0);
