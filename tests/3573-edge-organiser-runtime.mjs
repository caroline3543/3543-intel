import assert from 'node:assert/strict';
import {workspaceFixture} from './fixtures/3573-edge-organiser-database.js';

Deno.test('Edge command checks access, consumes commands, and preserves newer revisions',async()=>{
 const fixtureToken='isolated-test-only-organiser-site-token';
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(fixtureToken));
 Deno.env.set('CAROLINE3573_SITE_KEY_HASH',Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''));
 const serve=Deno.serve;
 let handle;
 Deno.serve=handler=>{handle=handler;};
 try{await import('../supabase/functions/caroline3573-workspace/index.ts');}
 finally{Deno.serve=serve;}

 const slot='["foundry","HOT",1]';
 workspaceFixture.revision=10;
 workspaceFixture.data={settings:{stateId:'3573'},players:[{id:'p1',username:'Fixture leader',allianceTag:'HOT'}],events:[],customRoles:[],
  foundry:{eventPlans:{[slot]:{occurrenceId:slot,teamCount:4,registrations:{p1:'join'},registeredUnder:{},teams:{p1:'Blue'},assignments:{}}}}};
 const save=(data,{actor='Fixture A',revision=workspaceFixture.revision,action='commit-organiser',token=fixtureToken}={})=>handle(new Request('https://workspace.fixture/',{
  method:'POST',headers:{'x-caroline-site-key':token},body:JSON.stringify({action,actor,organiserIdentity:{organiser:actor},
   workspaceId:'3573-leaders',role:'leader',revision,data})}));
 const selected=structuredClone(workspaceFixture.data);
 selected.foundry.eventPlans[slot].organiserAssignment={primaryPlayerId:'p1',supportingPlayerIds:[]};
 assert.equal((await save(selected,{token:''})).status,401);
 assert.equal(workspaceFixture.revision,10);
 assert.equal((await save(selected)).status,200);
 assert.equal(workspaceFixture.data.foundry.eventPlans[slot].attribution.primaryOrganiser.playerId,'p1');
 assert.equal(workspaceFixture.data.foundry.eventPlans[slot].organiserAssignment,undefined);

 const other=structuredClone(workspaceFixture.data);
 other.foundry.eventPlans[slot].teams.p1='Pink';
 assert.equal((await save(other,{actor:'Fixture B',action:'commit'})).status,200);
 const reviewed=structuredClone(workspaceFixture.data);
 const plan=reviewed.foundry.eventPlans[slot];
 plan.restoreVersion={index:0,at:plan.attribution.versions[0].at,reviewedAt:plan.attribution.lastEditedAt};
 assert.equal((await save(reviewed,{revision:11})).status,409);
 assert.equal(workspaceFixture.data.foundry.eventPlans[slot].teams.p1,'Pink');
 assert.equal((await save(reviewed)).status,200);
 assert.equal(workspaceFixture.revision,13);
 assert.equal(workspaceFixture.data.foundry.eventPlans[slot].teams.p1,'Blue');
 assert.equal(workspaceFixture.data.foundry.eventPlans[slot].restoreVersion,undefined);
 Deno.env.delete('CAROLINE3573_SITE_KEY_HASH');
});
