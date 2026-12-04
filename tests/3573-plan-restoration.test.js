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

import {stampEventPlans} from '../roster-site/shared/organiserAttribution.js';
import {sameSavedContent} from '../roster-site/src/sharedWorkspace.js';
test('server restoration consumes request and confirms saved content',()=>{
 const key=JSON.stringify(['foundry','HOT',1]);
 const current=plan();current.attribution.lastEditedAt='2026-12-01T00:00:00Z';current.attribution.versions[0].at='2026-11-30T00:00:00Z';
 const previous={players:[{id:'a'},{id:'b'}],foundry:{eventPlans:{[key]:current}}};
 const submitted=structuredClone(previous);
 submitted.foundry.eventPlans[key].restoreVersion={index:0,at:current.attribution.versions[0].at,reviewedAt:current.attribution.lastEditedAt};
 const saved=stampEventPlans(previous,submitted,{name:'Editor',actor:'editor'},Date.parse('2026-12-02'));
 assert.equal(saved.foundry.eventPlans[key].restoreVersion,undefined);
 assert.deepEqual(saved.foundry.eventPlans[key].registrations,{b:'substitute'});
 assert.equal(sameSavedContent(saved,submitted),true);
 assert.equal(saved.foundry.eventPlans[key].attribution.versions.length,2);
 assert.ok(saved.foundry.eventPlans[key].attribution.activity.at(-1).fields.includes('restoration'));
 assert.deepEqual(saved.foundry.eventPlans[key].attendance,current.attendance);
 previous.players[1].membershipStatus='transferred_out';
 assert.throws(()=>stampEventPlans(previous,submitted,{name:'Editor',actor:'editor'}),/no longer available/);
});

test('equivalent reordered fields do not cause a false restoration conflict',()=>{
 const current=plan();
 const reviewed=Object.fromEntries(Object.entries(structuredClone(current)).reverse());
 assert.deepEqual(preparePlanRestoration(current,reviewed,0).registrations,{b:'substitute'});
});
test('server rejects restoration after another organiser saves a newer revision',()=>{
 const key=JSON.stringify(['foundry','HOT',1]);
 const current=plan();
 current.attribution.lastEditedAt='2026-12-01T00:00:00Z';
 current.attribution.versions[0].at='2026-11-30T00:00:00Z';
 const previous={players:[{id:'a'},{id:'b'}],foundry:{eventPlans:{[key]:current}}};
 const submitted=structuredClone(previous);
 submitted.foundry.eventPlans[key].restoreVersion={index:0,at:current.attribution.versions[0].at,reviewedAt:current.attribution.lastEditedAt};
 const edited=structuredClone(previous);
 edited.foundry.eventPlans[key].registrations.b='combatant';
 const latest=stampEventPlans(previous,edited,{name:'Other organiser',actor:'other'},Date.parse('2026-12-02'));
 assert.throws(()=>stampEventPlans(latest,submitted,{name:'Editor',actor:'editor'},Date.parse('2026-12-03')));
 assert.equal(latest.foundry.eventPlans[key].registrations.b,'combatant');
});
