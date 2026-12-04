import test from 'node:test';
import assert from 'node:assert/strict';
import {recordPlanEdit,stampEventPlans} from '../roster-site/shared/organiserAttribution.js';
const a={name:'Alice',actor:'a'},b={name:'Bob',actor:'b'};
const workspace=plan=>({foundry:{eventPlans:{slot:plan}}});
test('historical plan retains unknown creator across edits',()=>{
 const first=recordPlanEdit(null,a,0,true);
 const second=recordPlanEdit(first,b,1000,true);
 assert.equal(second.createdBy,null);
 assert.equal(second.primaryOrganiser,null);
 assert.deepEqual(second.lastEditedBy,b);
});
test('new occurrence does not inherit previous organiser',()=>{
 const old=workspace({occurrenceId:'old',attribution:recordPlanEdit(null,a,0)});
 const next=workspace({occurrenceId:'new'});
 assert.deepEqual(stampEventPlans(old,next,b,1000).foundry.eventPlans.slot.attribution.createdBy,b);
});
test('unchanged plan ignores submitted attribution and field order',()=>{
 const attribution=recordPlanEdit(null,a,0);
 const old=workspace({occurrenceId:'one',teams:{a:'Blue',b:'Pink'},attribution});
 const next=workspace({teams:{b:'Pink',a:'Blue'},occurrenceId:'one',attribution:recordPlanEdit(null,b,1000)});
 assert.deepEqual(stampEventPlans(old,next,b,1000).foundry.eventPlans.slot.attribution,attribution);
});
test('changed plan preserves creator and records current editor',()=>{
 const old=workspace({occurrenceId:'one',teams:{},attribution:recordPlanEdit(null,a,0)});
 const next=workspace({occurrenceId:'one',teams:{p:'Blue'}});
 const result=stampEventPlans(old,next,b,1000).foundry.eventPlans.slot.attribution;
 assert.deepEqual(result.createdBy,a);
 assert.deepEqual(result.lastEditedBy,b);
});

test('organiser assignment preserves creator, deduplicates support and consumes request',()=>{
 const old={...workspace({occurrenceId:'one',attribution:recordPlanEdit(null,a,0)}),players:[{id:'p1',username:'One'},{id:'p2',username:'Two'}]};
 const next=workspace({occurrenceId:'one',organiserAssignment:{primaryPlayerId:'p1',supportingPlayerIds:['p1','p2','p2']}});
 const plan=stampEventPlans(old,next,b,1000).foundry.eventPlans.slot;
 assert.equal(plan.organiserAssignment,undefined);
 assert.deepEqual(plan.attribution.createdBy,a);
 assert.deepEqual(plan.attribution.lastEditedBy,b);
 assert.equal(plan.attribution.primaryOrganiser.playerId,'p1');
 assert.deepEqual(plan.attribution.supportingOrganisers.map(p=>p.playerId),['p2']);
});
test('organiser assignment rejects transferred and unknown profiles',()=>{
 const old={...workspace({occurrenceId:'one'}),players:[{id:'p1',membershipStatus:'transferred_out'}]};
 for(const id of ['p1','unknown'])assert.throws(()=>stampEventPlans(old,workspace({occurrenceId:'one',organiserAssignment:{primaryPlayerId:id,supportingPlayerIds:[]}}),b,1000));
});
test('TAL assignment preserves original creator',()=>{
 const old={players:[{id:'p1',username:'One'}],talPlan:{teams:[],attribution:recordPlanEdit(null,a,0)}};
 const next={talPlan:{teams:[],organiserAssignment:{primaryPlayerId:'p1',supportingPlayerIds:[]}}};
 const result=stampEventPlans(old,next,b,1000).talPlan;
 assert.deepEqual(result.attribution.createdBy,a);
 assert.equal(result.attribution.primaryOrganiser.playerId,'p1');
 assert.equal(result.organiserAssignment,undefined);
});

test('legacy sessions cannot forge or replace server-owned attribution in either planner',()=>{
 const trusted={...recordPlanEdit(null,a,0),activity:[{at:'original',editor:a,fields:['teams']}],versions:[]};
 const old={...workspace({occurrenceId:'one',teams:{},attribution:trusted}),talPlan:{teams:[],attribution:trusted}};
 const next=structuredClone(old);
 next.foundry.eventPlans.slot.teams.p='Blue';
 next.foundry.eventPlans.slot.attribution=recordPlanEdit(null,b,1000);
 next.talPlan.attribution=recordPlanEdit(null,b,1000);
 const saved=stampEventPlans(old,next,null,1000);
 assert.deepEqual(saved.foundry.eventPlans.slot.attribution,trusted);
 assert.deepEqual(saved.talPlan.attribution,trusted);
});
test('legacy session cannot submit organiser assignment or restoration requests',()=>{
 const old={...workspace({occurrenceId:'one',attribution:recordPlanEdit(null,a,0)}),players:[{id:'p1',username:'One'}]};
 for(const request of [{organiserAssignment:{primaryPlayerId:'p1',supportingPlayerIds:[]}},{restoreVersion:{index:0,at:'old'}}]){
  const next=workspace({occurrenceId:'one',...request});
  assert.throws(()=>stampEventPlans(old,next,null,1000));
 }
});
