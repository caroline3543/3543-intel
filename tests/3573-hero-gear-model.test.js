import {test} from 'node:test';
import assert from 'node:assert/strict';
import {heroRows,heroRow,groupTotal,scaleFor,totalLabel,slotText,readView,writeView,SLOTS,GROUPS} from '../src/components/players/gear/gearModel.js';

const g=(slot,enh,ref,extra={})=>({slot,troop_label:'Lancer',enhancement_level:enh,refine_level:ref,...extra});
const full={id:50012,level:80,position:1,exclusive_gear:{name:'W',level:6},gear:[g('Goggles',80,5),g('Boots',70,4),g('Gloves',60,3),g('Belt',50,2)]};

test('slots map to the approved terminology and attribute groups',()=>{
 assert.deepEqual(SLOTS.map(s=>[s.key,s.group]),[['goggles','lethality'],['boots','lethality'],['gloves','health'],['belt','health']]);
 const r=heroRow(full);
 assert.equal(groupTotal(r,'lethality','enhancement').total,150);
 assert.equal(groupTotal(r,'health','enhancement').total,110);
 assert.equal(groupTotal(r,'lethality','mastery').total,9);
 assert.equal(groupTotal(r,'health','mastery').total,5);
});
test('equipment ids map to the same slots as the labels',()=>{
 const byId=heroRow({id:50012,gear:[{eid:'1011201',enhancement_level:10},{eid:'1021201',enhancement_level:20},{eid:'1031201',enhancement_level:30},{eid:'1041201',enhancement_level:40}]});
 assert.deepEqual(['goggles','gloves','belt','boots'].map(k=>byId.slots[k]?.enhancement),[10,20,30,40]);
});
test('confirmed zero is a value; missing is not zero',()=>{
 const r=heroRow({id:50012,gear:[g('Goggles',0,0),g('Boots',null,null)]});
 const z=groupTotal(r,'lethality','enhancement');
 assert.equal(z.total,0);assert.equal(z.status,'partial');assert.equal(z.parts[0].status,'value');assert.equal(z.parts[1].status,'missing-value');
 assert.equal(totalLabel(z),'≥ 0 known');
 assert.equal(slotText(r.slots.gloves,'mastery'),'No slot reported');
 assert.equal(slotText(r.slots.boots,'enhancement'),'Not reported');
});
test('partial and unknown totals are labelled, never shown as confirmed',()=>{
 const none=groupTotal(heroRow({id:50012,gear:[]}),'health','mastery');
 assert.equal(none.status,'unknown');assert.equal(none.total,null);assert.equal(totalLabel(none),'Unknown');
 const part=groupTotal(heroRow({id:50012,gear:[g('Gloves',55,null)]}),'health','enhancement');
 assert.equal(part.status,'partial');assert.equal(totalLabel(part),'≥ 55 known');
 const mastery=groupTotal(heroRow({id:50012,gear:[g('Gloves',55,null),g('Belt',40,7)]}),'health','mastery');
 assert.equal(mastery.status,'partial');assert.equal(mastery.total,7);
});
test('red equipment keeps the existing enhancement normalisation and the raw value',()=>{
 const r=heroRow({id:50012,gear:[g('Goggles',105,20)]});
 assert.equal(r.slots.goggles.red,true);assert.equal(r.slots.goggles.enhancement,5);assert.equal(r.slots.goggles.enhancementRaw,105);assert.equal(r.slots.goggles.quality,'Red');
});
test('quality comes from the report, never from artwork; unknown stays unknown',()=>{
 const r=heroRow({id:50012,gear:[g('Goggles',10,1,{quality_label:'Epic'}),g('Boots',10,1)]});
 assert.equal(r.slots.goggles.quality,'Epic');
 assert.equal(r.slots.boots.quality,null);
});
test('the scale fits every hero and never clips values above any sample range',()=>{
 const rows=heroRows([full,{id:50004,gear:[g('Goggles',95,90),g('Boots',90,80)]},{id:50005,gear:[]}]);
 const s=scaleFor(rows,'enhancement');
 assert.equal(s.dataMax,185);assert.ok(s.max>=185);assert.equal(s.ticks.at(-1),s.max);
 assert.ok(scaleFor(rows,'mastery').max>=170);
 const big=heroRows([{id:50004,gear:[g('Goggles',95,400),g('Boots',90,380)]}]);
 assert.ok(scaleFor(big,'mastery').max>=780,'mastery above any prototype value fits');
 assert.equal(scaleFor([],'enhancement').max>0,true);
});
test('five heroes, fewer heroes and no heroes all produce rows',()=>{
 assert.equal(heroRows(Array.from({length:5},(_,i)=>({id:50000+i,position:i+1,gear:[]}))).length,5);
 assert.equal(heroRows([full]).length,1);
 assert.deepEqual(heroRows(null),[]);
});
test('widget presence and level distinguish missing from zero',()=>{
 assert.equal(heroRow({id:50012,gear:[]}).widget.present,false);
 const w=heroRow({id:50012,exclusive_gear:{name:'X',level:0},gear:[]}).widget;
 assert.equal(w.present,true);assert.equal(w.level,0);
 assert.equal(heroRow({id:50012,exclusive_gear:{name:'X'},gear:[]}).widget.level,null);
});
test('view preference defaults to equipment and persists',()=>{
 const mem=()=>{const m={};return {getItem:k=>m[k]??null,setItem:(k,v)=>{m[k]=v;}};};
 const s=mem();assert.equal(readView(s),'equipment');writeView('chart',s);assert.equal(readView(s),'chart');writeView('equipment',s);assert.equal(readView(s),'equipment');
 assert.equal(readView({getItem(){throw new Error('x');}}),'equipment');
});
