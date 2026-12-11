import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {plannerKey,plannerSlot} from '/home/user/3543-intel/src/services/eventPlanner.js';
const {chromium}=createRequire('/home/user/3543-intel/package.json')('playwright');
const origin='http://127.0.0.1:4210',ref='file:///tmp/claude-0/s/250649885169/scratchpad/v33/v33/reference.html';
const langs=['en','en','ko','en','pl'];
const players=Array.from({length:30},(_,i)=>({id:'sample-'+i,username:'Player'+i,fid:String(357301200+i),allianceTag:'ARC',allianceRank:'R3',gameLanguage:langs[i%5],languages:[{en:'English',ko:'Korean',pl:'Polish'}[langs[i%5]]]}));
const slot=plannerSlot(null,'foundry','ARC',1);slot.registrations=Object.fromEntries(players.map(p=>[p.id,'join']));slot.registeredUnder=Object.fromEntries(players.map(p=>[p.id,'ARC']));slot.powerByPlayer=Object.fromEntries(players.map((p,i)=>[p.id,(40-i)*1e6]));slot.date='2099-01-01';slot.time='12:00';slot.teamCount=4;
const ws={players,foundry:{eventPlans:{[plannerKey('foundry','ARC',1)]:slot}}};
const props=['fontSize','fontWeight','color','backgroundColor','borderTopLeftRadius','paddingTop','paddingLeft','minHeight','height','width','borderTopWidth','borderTopColor','lineHeight','fontFamily'];
const pairs=[
 ['section heading','.section h2','[data-teams-workspace] .tw-section .tw-h2'],
 ['team panel','.panel','.tw-panel'],
 ['team title','.teamtitle','.tw-teamtitle'],
 ['team meta','.teamhead small','.tw-teambtn .tw-sub'],
 ['player row','.player','.tw-player'],
 ['row button','.player button','.tw-actions .tw-btn'],
 ['primary button','button.primary','.tw-btn.tw-primary'],
 ['balance bar','.bar','.tw-bar'],
 ['colour dot','.dot','.tw-dot'],
];
const b=await chromium.launch();const out=[];let mism=0,total=0;
for(const width of [390,430,768,1280]){
  const rp=await (await b.newContext({viewport:{width,height:900}})).newPage();await rp.goto(ref);
  await rp.locator('.teamhead').first().click().catch(()=>{});
  const mc=await b.newContext({viewport:{width,height:900}});await mc.addInitScript(v=>sessionStorage.setItem('3573-event-preview-fixture-v1',v),JSON.stringify(ws));
  const mp=await mc.newPage();await mp.goto(origin+'/event-preview.html');
  await mp.getByRole('navigation',{name:'Choose event planner'}).getByRole('button',{name:'Foundry',exact:true}).click();
  await mp.getByRole('button',{name:'Teams',exact:true}).first().click();
  await mp.getByRole('button',{name:'Preview teams'}).click();await mp.getByRole('button',{name:'Apply teams'}).click();
  await mp.locator('[data-team="Blue"] .tw-teambtn').click();
  const read=(page,sel)=>page.evaluate(([sel,props])=>{const e=document.querySelector(sel);if(!e)return null;const c=getComputedStyle(e),r=e.getBoundingClientRect();const o={};for(const p of props)o[p]=c[p];o.rectW=Math.round(r.width);o.rectH=Math.round(r.height);return o},[sel,props]);
  for(const [label,rs,ms] of pairs){
    const [a,m]=[await read(rp,rs),await read(mp,ms)];
    if(!a||!m){out.push({width,label,missing:!a?'reference':'mine'});continue}
    for(const p of props){total++;const same=a[p]===m[p]||(['minHeight','height','width','lineHeight'].includes(p)&&(a[p]==='auto'||m[p]==='auto'||a[p]==='normal'||m[p]==='normal'));if(!same){mism++;out.push({width,label,prop:p,reference:a[p],mine:m[p]})}}
  }
  // layout: two columns at >=768 (balance column vs teams column width ratio)
  const lay=await mp.evaluate(()=>{const l=document.querySelector('[aria-label="Balance settings"]').getBoundingClientRect(),r=document.querySelector('[aria-label="Teams"]').getBoundingClientRect();return {leftW:Math.round(l.width),rightW:Math.round(r.width),sideBySide:Math.abs(l.top-r.top)<80&&l.right<=r.left+1}});
  const rlay=await rp.evaluate(()=>{const s=[...document.querySelectorAll('.layout > section')].map(e=>e.getBoundingClientRect());return {leftW:Math.round(s[0].width),rightW:Math.round(s[1].width),sideBySide:Math.abs(s[0].top-s[1].top)<80&&s[0].right<=s[1].left+1}});
  out.push({width,layout:{reference:rlay,mine:lay}});
  await rp.screenshot({path:`/tmp/claude-0/s/250649885169/scratchpad/v33w/ref-${width}.png`,fullPage:true});
  await mp.screenshot({path:`/tmp/claude-0/s/250649885169/scratchpad/v33w/mine-${width}.png`,fullPage:true});
}
await b.close();
writeFileSync('/tmp/claude-0/s/250649885169/scratchpad/v33w/fidelity.json',JSON.stringify({total,mismatches:mism,detail:out},null,1));
console.log(total,mism);console.log(JSON.stringify(out.filter(o=>o.layout||o.missing||(o.width===390)),null,0).slice(0,3500));
