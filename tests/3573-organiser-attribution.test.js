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
