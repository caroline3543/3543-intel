// Visual regression for Members player cards.
//   node tests/3573-members-card-fidelity.mjs capture <dir>      writes one PNG per card at fixed widths
//   node tests/3573-members-card-fidelity.mjs compare <a> <b>    fails if any card differs by a single pixel
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,readdir,readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const [mode,a,b]=process.argv.slice(2);
const timestamp='2026-12-06T00:00:00.000Z';
const tags=['ARC','HOT','BAD','WAR','LUN'];
const troops=[{infantry:'Helios',lancer:'Helios',marksman:'Helios'},{infantry:'T10',lancer:'T10',marksman:'T9'},{infantry:'Helios',lancer:'T10',marksman:'T10'},{infantry:'',lancer:'',marksman:''}];
const players=Array.from({length:12},(_,index)=>({
  id:String(index+1),fid:String(820000001+index),username:['Lady Hazmat','Wizard','Tina','Saqib911','Jiang','Nata','BeeBoo','VanJo','KING','mini Kurtis','Fixture 11','Fixture 12'][index],
  allianceTag:tags[index%tags.length],allianceRank:['R3','R2','R1'][index%3],furnaceLevel:['FC8','FC7','FC5','FC29'][index%4],power:1100000000-index*93000000,
  troops:troops[index%4],membershipLastSuccessfulAt:timestamp
}));
const fixture={players,settings:{stateId:'3573'},events:[],customRoles:[]};

if(mode==='compare'){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
  const page=await browser.newPage();
  const files=(await readdir(a)).filter(f=>f.endsWith('.png')).sort();
  assert.ok(files.length>=12,'baseline has cards');
  let bad=[];
  for(const file of files){
    const [x,y]=await Promise.all([readFile(a+'/'+file),readFile(b+'/'+file)]).then(r=>r.map(buf=>'data:image/png;base64,'+buf.toString('base64')));
    const diff=await page.evaluate(async([x,y])=>{
      const load=src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src;});
      const [p,q]=await Promise.all([load(x),load(y)]);
      if(p.width!==q.width||p.height!==q.height)return 'size '+p.width+'x'+p.height+' vs '+q.width+'x'+q.height;
      const data=i=>{const c=document.createElement('canvas');c.width=p.width;c.height=p.height;const g=c.getContext('2d');g.drawImage(i,0,0);return g.getImageData(0,0,p.width,p.height).data;};
      const u=data(p),v=data(q);let n=0;for(let k=0;k<u.length;k+=4)if(u[k]!==v[k]||u[k+1]!==v[k+1]||u[k+2]!==v[k+2])n++;
      return n?n+' pixels differ':'';
    },[x,y]);
    if(diff)bad.push(file+': '+diff);
  }
  await browser.close();
  if(bad.length){console.error('CARD CHANGED\n'+bad.join('\n'));process.exit(1);}
  console.log('PASS '+files.length+' card screenshots are pixel-identical');
  process.exit(0);
}

assert.equal(mode,'capture');
await mkdir(a,{recursive:true});
const origin='http://127.0.0.1:4263';
const server=spawn('./node_modules/.bin/vite',['preview','roster-site','--host','127.0.0.1','--port','4263','--strictPort'],{stdio:'ignore'});
let browser;
try{
  for(let attempt=0;;attempt++){try{if((await fetch(origin)).ok)break;}catch{}if(attempt===79)throw Error('server');await new Promise(r=>setTimeout(r,250));}
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
  for(const width of [340,480]){
    const page=await browser.newPage({viewport:{width:1200,height:1400},deviceScaleFactor:1});
    await page.route('**/api/**',route=>{
      const {pathname}=new URL(route.request().url());
      if(pathname==='/api/session')return route.fulfill({json:{authenticated:true,role:'leader'}});
      if(pathname==='/api/workspace')return route.fulfill({json:{data:fixture,revision:1,updatedAt:timestamp}});
      if(pathname==='/api/transfers')return route.fulfill({json:{events:[]}});
      if(pathname==='/api/membership-refresh')return route.fulfill({json:{refresh:null}});
      return route.fulfill({status:503,json:{}});
    });
    await page.goto(origin);
    await page.getByText('12 active players',{exact:true}).waitFor();
    const tour=page.getByRole('dialog',{name:/Load your alliances/i});
    if(await tour.isVisible())await tour.getByRole('button',{name:'Skip'}).click();
    const cards=page.locator('.caroline-roster-cards > article');
    await cards.nth(11).waitFor().catch(()=>{});
    // Pin each card to an exact width so the comparison does not depend on the page layout.
    await page.addStyleTag({content:`.caroline-roster-cards{display:block !important}.caroline-roster-cards > article{width:${width}px !important;margin:0 0 8px !important}`});
    const count=Math.min(await cards.count(),12);
    assert.ok(count>=10,'cards rendered: '+count);
    // A flat backdrop keeps the page behind the rounded corners identical between builds.
    await page.evaluate(()=>{const d=document.createElement('div');d.id='fidelity-backdrop';d.style.cssText='position:fixed;inset:0;z-index:99998;background:#0a1628';document.body.append(d);});
    for(let i=0;i<count;i++){
      // Lift the card to an integer position so sub-pixel page layout cannot affect the pixels.
      const card=cards.nth(i);
      await card.evaluate(el=>{el.dataset.prev=el.getAttribute('style')||'';el.style.cssText+=';position:fixed !important;left:0 !important;top:0 !important;z-index:99999 !important;background:#0c1929';});
      await card.screenshot({path:`${a}/w${width}-card${String(i).padStart(2,'0')}.png`,animations:'disabled'});
      await card.evaluate(el=>{el.setAttribute('style',el.dataset.prev);});
    }
    await page.close();
  }
  console.log('captured to '+a);
}finally{await browser?.close();server.kill();}
