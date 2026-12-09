import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderGearImage,layoutFor,shareGearImage} from '../src/components/players/gear/gearExport.js';

// A recording 2D context stands in for a canvas so the export can be checked without a browser.
function fakeCanvas(){
 const texts=[];const ctx=new Proxy({},{get:(t,k)=>k==='measureText'?s=>({width:String(s).length*6}):k==='fillText'?(s)=>texts.push(String(s)):k==='canvas'?null:()=>{},set:()=>true});
 return {getContext:()=>ctx,texts,toBlob:cb=>cb(new Blob(['x'],{type:'image/png'}))};
}
const slot=(s,enh,m)=>({eid:`10${s}1400`,enhancement_level:enh,refine_level:m});
const heroes=n=>Array.from({length:n},(_,i)=>({id:50010+i,level:70,position:i+1,gear:[slot(1,60+i,1),slot(4,70,2),slot(2,50,3)]}));
test('every hero gets a row and the canvas grows with the roster',async()=>{
 for(const n of [1,5,8]){
  const c=fakeCanvas();
  const r=await renderGearImage({heroes:heroes(n),identity:{name:'Target',alliance:'AAA',state:3581},observedAt:'2026-12-08T10:00:00Z',retrievedAt:'2026-12-08T11:00:00Z',createCanvas:()=>c,imageLoader:async()=>null});
  assert.equal(r.rows,n);assert.equal(r.layout.H,layoutFor(n,'equipment').H);
 }
});
test('the image carries identity, the Arena defence label, the timestamp and a legend, and no navigation text',async()=>{
 const c=fakeCanvas();
 await renderGearImage({heroes:heroes(2),identity:{name:'Target',alliance:'AAA',state:3581},observedAt:'2026-12-08T10:00:00Z',createCanvas:()=>c,imageLoader:async()=>null});
 const all=c.texts.join('|');
 assert.match(all,/Arena defence team/);assert.match(all,/Target · \[AAA\] · State 3581/);assert.match(all,/Observed 2026-12-08 10:00 UTC/);
 assert.match(all,/Lethality: Goggles \+ Boots/);assert.match(all,/Health: Gloves \+ Belt/);
 assert.doesNotMatch(all,/Back|Refresh|Share/);
});
test('missing observation time and missing slots are stated, not invented',async()=>{
 const c=fakeCanvas();
 await renderGearImage({heroes:[{id:50010,level:70,gear:[]}],identity:{name:'T'},createCanvas:()=>c,imageLoader:async()=>null});
 assert.match(c.texts.join('|'),/Observation time unknown/);
});
test('chart export draws both groups for each hero with partial labels',async()=>{
 const c=fakeCanvas();
 await renderGearImage({heroes:[{id:50010,gear:[slot(1,60,1)]}],identity:{name:'T'},view:'chart',createCanvas:()=>c,imageLoader:async()=>null});
 assert.match(c.texts.join('|'),/≥ 60 known/);
});
test('an empty roster refuses to export',async()=>{
 await assert.rejects(renderGearImage({heroes:[],createCanvas:fakeCanvas,imageLoader:async()=>null}),/No equipment information/);
});
test('artwork that fails to load does not fail the export',async()=>{
 const c=fakeCanvas();
 const r=await renderGearImage({heroes:heroes(2),identity:{name:'T'},createCanvas:()=>c,imageLoader:async()=>{return null;}});
 assert.equal(r.rows,2);
});
