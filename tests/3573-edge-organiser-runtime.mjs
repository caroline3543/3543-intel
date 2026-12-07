import assert from 'node:assert/strict';
import {useWorkspaceDatabase,workspaceDatabase} from './fixtures/3573-edge-organiser-database.js';

if(Deno.args.includes('--postgres')){
 const {postgresDatabase}=await import('./fixtures/3573-edge-organiser-postgres.js');
 useWorkspaceDatabase(postgresDatabase);
}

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
 await workspaceDatabase.seed({settings:{stateId:'3573'},players:[{id:'p1',username:'Fixture leader',allianceTag:'HOT'}],events:[],customRoles:[],
  foundry:{eventPlans:{[slot]:{occurrenceId:slot,teamCount:4,registrations:{p1:'join'},registeredUnder:{},teams:{p1:'Blue'},assignments:{}}}}},10);
 const save=async(data,{actor='Fixture A',revision,action='commit-organiser',token=fixtureToken}={})=>handle(new Request('https://workspace.fixture/',{
  method:'POST',headers:{'x-caroline-site-key':token},body:JSON.stringify({action,actor,organiserIdentity:{organiser:actor},
   workspaceId:'3573-leaders',role:'leader',revision:revision??(await workspaceDatabase.read()).revision,data})}));
 const selected=(await workspaceDatabase.read()).data;
 selected.foundry.eventPlans[slot].organiserAssignment={primaryPlayerId:'p1',supportingPlayerIds:[]};
 assert.equal((await save(selected,{token:''})).status,401);
 assert.equal((await workspaceDatabase.read()).revision,10);
 assert.equal((await save(selected)).status,200);
 assert.equal((await workspaceDatabase.read()).data.foundry.eventPlans[slot].attribution.primaryOrganiser.playerId,'p1');
 assert.equal((await workspaceDatabase.read()).data.foundry.eventPlans[slot].organiserAssignment,undefined);

 const other=(await workspaceDatabase.read()).data;
 other.foundry.eventPlans[slot].teams.p1='Pink';
 assert.equal((await save(other,{actor:'Fixture B',action:'commit'})).status,200);
 const reviewed=(await workspaceDatabase.read()).data;
 const plan=reviewed.foundry.eventPlans[slot];
 plan.restoreVersion={index:0,at:plan.attribution.versions[0].at,reviewedAt:plan.attribution.lastEditedAt};
 assert.equal((await save(reviewed,{revision:11})).status,409);
 assert.equal((await workspaceDatabase.read()).data.foundry.eventPlans[slot].teams.p1,'Pink');
 assert.equal((await save(reviewed)).status,200);
 assert.equal((await workspaceDatabase.read()).revision,13);
 assert.equal((await workspaceDatabase.read()).data.foundry.eventPlans[slot].teams.p1,'Blue');
 assert.equal((await workspaceDatabase.read()).data.foundry.eventPlans[slot].restoreVersion,undefined);
 if(workspaceDatabase.historySince)assert.deepEqual(await workspaceDatabase.historySince(9),[10,11,12]);
 Deno.env.delete('CAROLINE3573_SITE_KEY_HASH');
});
