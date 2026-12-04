import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePlanRestoration} from '../roster-site/shared/planRestoration.js';
const plan=()=>({occurrenceId:'event-1',registrations:{a:'combatant'},teams:[{id:'new'}],attendance:{a:'attended'},attribution:{activity:[{at:'today'}],versions:[{plan:{registrations:{b:'substitute'},teams:[{id:'old'}]}}]}});
test('restores planning fields without changing attendance, occurrence or attribution',()=>{
 const current=plan(),next=preparePlanRestoration(current,structuredClone(current),0);
 assert.deepEqual(next.registrations,{b:'substitute'});
 assert.deepEqual(next.teams,[{id:'old'}]);
 assert.deepEqual(next.attendance,current.attendance);
 assert.deepEqual(next.attribution,current.attribution);
 assert.equal(next.occurrenceId,current.occurrenceId);
 assert.deepEqual(current.registrations,{a:'combatant'});
});
test('rejects a stale review and missing versions',()=>{
 const current=plan(),reviewed=structuredClone(current);reviewed.teams=[];
 assert.throws(()=>preparePlanRestoration(current,reviewed,0),/changed/);
 assert.throws(()=>preparePlanRestoration(current,current,1),/no longer available/);
});
test('rejects unsupported snapshot fields',()=>{
 const current=plan();current.attribution.versions[0].plan.attendance={};
 assert.throws(()=>preparePlanRestoration(current,current,0),/unsupported/);
});
