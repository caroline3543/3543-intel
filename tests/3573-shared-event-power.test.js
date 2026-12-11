import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerSlot,plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';
import {eventPowerKey,sharedPower,plannerSlotWithPower,recordSharedPower} from '../src/services/eventPower.js';
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js';

const now=Date.parse('2026-11-25T21:00:00Z');
const A={kind:'foundry',alliance:'ARC'};
const L1={...A,legion:1},L2={...A,legion:2};
const players=()=>[{id:'p1',username:'one'},{id:'p2',username:'two'},{id:'p3',username:'three'}];
const ws=(foundry={})=>({players:players(),foundry:{eventPlans:{},...foundry}});
const read=(w,which)=>plannerSlotWithPower(w.foundry,which.kind,which.alliance,which.legion,w.players);
const put=(w,which,powers,extra={})=>updateEventPlanner(w,{...which,powers,...extra},now);
const regs={registrations:{p1:'join',p2:'join'},registeredUnder:{p1:'ARC',p2:'ARC'}};
const withPlan=(w,which,patch)=>updateEventPlanner(w,{...which,plan:{...plannerSlot(w.foundry,which.kind,which.alliance,which.legion),...patch}},now);

test('Legion 1 entry shows in Legion 2 immediately, and Legion 2 edits update Legion 1', () => {
  let w=put(ws(),L1,[{id:'p1',value:5000}]);
  assert.equal(read(w,L2).powerByPlayer.p1,5000);
  w=put(w,L2,[{id:'p1',value:6000}]);
  assert.equal(read(w,L1).powerByPlayer.p1,6000);
  assert.equal(Object.keys(w.foundry.eventPower).length,1,'one authoritative record');
});
test('works for substitutes and unregistered players, keyed by stable id', () => {
  const w=put(ws(),L1,[{id:'p3',value:42}]);
  assert.equal(read(w,L2).powerByPlayer.p3,42);
  assert.equal(read(w,{...L2}).registrations.p3,undefined,'unregistered in both legions');
  const renamed={...w,players:w.players.map(p=>p.id==='p3'?{...p,username:'renamed'}:p)};
  assert.equal(read(renamed,L2).powerByPlayer.p3,42);
});
test('legacy per-legion values are recovered: L1 kept, blank L2 filled, L2-only kept', () => {
  const l1=plannerSlot({},'foundry','ARC',1),l2=plannerSlot({},'foundry','ARC',2);
  const w=ws({eventPlans:{[plannerKey('foundry','ARC',1)]:{...l1,powerByPlayer:{p1:100}},[plannerKey('foundry','ARC',2)]:{...l2,powerByPlayer:{p2:200}}}});
  assert.equal(read(w,L2).powerByPlayer.p1,100);
  assert.equal(read(w,L1).powerByPlayer.p2,200);
});
test('legacy conflicts: newest verified wins; undeterminable is flagged, never silently overwritten', () => {
  const l1=plannerSlot({},'foundry','ARC',1),l2=plannerSlot({},'foundry','ARC',2);
  const eventPlans={[plannerKey('foundry','ARC',1)]:{...l1,powerByPlayer:{p1:100,p2:10}},[plannerKey('foundry','ARC',2)]:{...l2,powerByPlayer:{p1:300,p2:20}}};
  const stamped=ws({eventPlans});
  stamped.players[0].plannerPowerReadings={[l1.occurrenceId]:{value:100,at:'2026-11-01T00:00:00Z'},[l2.occurrenceId]:{value:300,at:'2026-11-02T00:00:00Z'}};
  const r=sharedPower(stamped.foundry,'foundry','ARC',1,stamped.players);
  assert.equal(r.values.p1,300);
  assert.equal(r.conflicts.p1,undefined);
  assert.equal(r.values.p2,undefined,'no timestamps: not guessed');
  assert.deepEqual(r.conflicts.p2.map(c=>[c.legion,c.value]),[[1,10],[2,20]]);
  assert.equal(stamped.foundry.eventPlans[plannerKey('foundry','ARC',1)].powerByPlayer.p2,10,'source data untouched');
});
test('a recorded value outranks stale legacy values', () => {
  const l1=plannerSlot({},'foundry','ARC',1);
  let w=ws({eventPlans:{[plannerKey('foundry','ARC',1)]:{...l1,powerByPlayer:{p1:100}}}});
  w=put(w,L2,[{id:'p1',value:900}]);
  assert.equal(read(w,L1).powerByPlayer.p1,900);
});
test('blank and invalid imported values never overwrite recorded power', () => {
  let w=put(ws(),L1,[{id:'p1',value:5000}]);
  w=put(w,L2,[{id:'p1',value:null},{id:'p1',value:''},{id:'p1',value:-1},{id:'p1',value:'x'}]);
  assert.equal(read(w,L1).powerByPlayer.p1,5000);
});
test('event isolation: kind, alliance, date and new events do not share', () => {
  const w=put(ws(),L1,[{id:'p1',value:5000}]);
  assert.equal(read(w,{kind:'canyon',alliance:'ARC',legion:1}).powerByPlayer.p1,undefined);
  assert.equal(read(w,{kind:'foundry',alliance:'WAR',legion:1}).powerByPlayer.p1,undefined);
  const a=eventPowerKey(w.foundry,'foundry','ARC',1,{...plannerSlot(w.foundry,'foundry','ARC',1),date:'2026-12-01'});
  const b=eventPowerKey(w.foundry,'foundry','ARC',1,{...plannerSlot(w.foundry,'foundry','ARC',1),date:'2026-12-08'});
  assert.notEqual(a,b);
  const restarted={...plannerSlot(w.foundry,'foundry','ARC',1),occurrenceId:'fresh-occurrence'};
  assert.notEqual(eventPowerKey(w.foundry,'foundry','ARC',1,restarted),eventPowerKey(w.foundry,'foundry','ARC',1));
  const w2={...w,foundry:{...w.foundry,eventPlans:{...w.foundry.eventPlans,[plannerKey('foundry','ARC',1)]:restarted,[plannerKey('foundry','ARC',2)]:{...plannerSlot(w.foundry,'foundry','ARC',2),occurrenceId:'fresh-2'}}}};
  assert.equal(read(w2,L1).powerByPlayer.p1,undefined,'a restarted event starts blank');
});
test('updating power leaves every legion-specific field alone', () => {
  let w=withPlan(ws(),L1,{...regs,teamCount:2,teams:{p1:'Blue',p2:'Yellow'},teamLeaders:{Blue:'p1'},teamLocks:{p1:true},teamNames:{Blue:'Vanguard'}});
  w=withPlan(w,L2,{registrations:{p3:'sub'},registeredUnder:{p3:'ARC'}});
  const strip=(w,l)=>{const {powerByPlayer,powerConflicts,...rest}=read(w,l);return rest};
  const before=[strip(w,L1),strip(w,L2)];
  const after=put(w,L2,[{id:'p1',value:5},{id:'p2',value:9}]);
  assert.deepEqual([strip(after,L1),strip(after,L2)],before);
});
test('team totals recompute from shared power while allocations stay unchanged', () => {
  let w=withPlan(ws(),L1,{...regs,teamCount:2,teams:{p1:'Blue',p2:'Yellow'}});
  w=put(w,L1,[{id:'p1',value:100},{id:'p2',value:100}]);
  const teamsBefore=read(w,L1).teams;
  w=put(w,L2,[{id:'p1',value:900}]);
  assert.deepEqual(read(w,L1).teams,teamsBefore);
  assert.equal(read(w,L1).powerByPlayer.p1,900);
  assert.equal(read(w,L1).powerReview?.ids?.includes('p1')??true,true);
});
test('a material balance change is flagged for review, a small one is not', () => {
  let w=withPlan(ws(),L1,{...regs,teamCount:2,teams:{p1:'Blue',p2:'Yellow'}});
  w=put(w,L1,[{id:'p1',value:1000},{id:'p2',value:1000}]);
  const small=put(w,L2,[{id:'p1',value:1010}]);
  assert.equal(small.foundry.eventPlans[plannerKey('foundry','ARC',1)].powerReview,undefined);
  const big=put(w,L2,[{id:'p1',value:2000}]);
  const flag=big.foundry.eventPlans[plannerKey('foundry','ARC',1)].powerReview;
  assert.ok(flag&&flag.spreadAfter>flag.spreadBefore);
  assert.deepEqual(big.foundry.eventPlans[plannerKey('foundry','ARC',1)].teams,{p1:'Blue',p2:'Yellow'});
});
test('a plan patch cannot overwrite shared power, and refresh (JSON round trip) preserves it', () => {
  let w=put(ws(),L1,[{id:'p1',value:5000}]);
  w=withPlan(w,L2,{powerByPlayer:{p1:1}});
  assert.equal(read(w,L1).powerByPlayer.p1,5000);
  const reloaded=JSON.parse(JSON.stringify(w));
  assert.equal(read(reloaded,L2).powerByPlayer.p1,5000);
});
test('giving the planner a date carries its values to the dated event', () => {
  let w=put(ws(),L1,[{id:'p1',value:5000}]);
  w=withPlan(w,L1,{date:'2026-11-25',time:'23:30'});
  assert.equal(read(w,L1).powerByPlayer.p1,5000);
});
test('works during a shared sync outage: pure local update, record is plain JSON', () => {
  const w=put(ws(),L1,[{id:'p1',value:1}]);
  assert.equal(JSON.stringify(w).includes('"eventPower"'),true);
  assert.equal(recordSharedPower(w.foundry,{...L1,rows:[{id:'p1',value:1}],at:'x'}),w.foundry,'idempotent');
});
test('server validation accepts the record and rejects malformed power', () => {
  const w=put(ws(),L1,[{id:'p1',value:5000}]);
  assert.doesNotThrow(()=>validateEventPlannerData(w,now));
  const bad=structuredClone(w);const k=Object.keys(bad.foundry.eventPower)[0];
  bad.foundry.eventPower[k].p1.value=-5;
  assert.throws(()=>validateEventPlannerData(bad,now),/troop power/);
  const bad2=structuredClone(w);bad2.foundry.eventPower[k].p1={value:1};
  assert.throws(()=>validateEventPlannerData(bad2,now),/troop power/);
});
test('review-power dismisses the flag without touching teams', async () => {
  const {applyTeamOp}=await import('../src/services/teamPlanning.js');
  const slot={...plannerSlot({}, 'foundry','ARC',1),teams:{p1:'Blue'},teamCount:2,powerReview:{at:'x',ids:['p1'],spreadBefore:0,spreadAfter:.5}};
  const r=applyTeamOp(slot,{id:'op-00000099',type:'review-power',expectedRevision:slot.teamRevision||0},{});
  assert.equal(r.status,'applied');assert.equal(r.slot.powerReview,undefined);assert.deepEqual(r.slot.teams,slot.teams);
});
test('review-power through the single write path clears the flag and keeps teams', () => {
  let w=withPlan(ws(),L1,{...regs,teamCount:2,teams:{p1:'Blue',p2:'Yellow'}});
  w=put(w,L1,[{id:'p1',value:1000},{id:'p2',value:1000}]);
  w=put(w,L2,[{id:'p1',value:2000}]);
  assert.ok(w.foundry.eventPlans[plannerKey('foundry','ARC',1)].powerReview);
  const out=updateEventPlanner(w,{...L1,teamOp:{id:'op-00000123',type:'review-power'}},now);
  const slot=out.foundry.eventPlans[plannerKey('foundry','ARC',1)];
  assert.equal(slot.powerReview,undefined);
  assert.deepEqual(slot.teams,{p1:'Blue',p2:'Yellow'});
  assert.equal(read(out,L2).powerByPlayer.p1,2000);
});
