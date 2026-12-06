import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {sessionToken} from '../roster-site/server/access.js';
import handler from '../roster-site/api/workspace.js';
import {attributionIdentity,stampEventPlans} from '../roster-site/shared/organiserAttribution.js';

test('organiser actions fail closed on an older bridge and are revision checked on the new bridge',async t=>{
 const settings={SESSION_SECRET:'fixture-signing-material'.repeat(2),ACCESS_PASSWORD_HASH:'salt:fixture',VERCEL_ENV:'production',
  GAME_API_URL:'https://workspace-fixture.supabase.co',GAME_API_PUBLIC_KEY:'fixture',GAME_SITE_TOKEN:'fixture'};
 const previous=Object.fromEntries(Object.keys(settings).map(key=>[key,process.env[key]]));
 Object.assign(process.env,settings);
 t.after(()=>{for(const [key,value] of Object.entries(previous)){
  if(value===undefined)delete process.env[key];else process.env[key]=value;
 }});
 const slot='["foundry","HOT",1]';
 let data={settings:{stateId:'3573'},players:[{id:'p1',username:'Fixture player',allianceTag:'HOT'}],events:[],customRoles:[],
  foundry:{eventPlans:{[slot]:{occurrenceId:slot,teamCount:4,registrations:{p1:'join'},registeredUnder:{},teams:{p1:'Blue'},assignments:{}}}}};
 let revision=7,oldBridge=true,writes=0;
 const actions=[];
 t.mock.method(globalThis,'fetch',async(url,request)=>{
  assert.equal(url,'https://workspace-fixture.supabase.co/functions/v1/caroline3573-workspace');
  const body=JSON.parse(request.body);
  actions.push(body.action);
  if(oldBridge&&body.action!=='commit')return Response.json({error:'Invalid save request'},{status:400});
  if(body.revision!==revision)return Response.json({conflict:true,revision,data},{status:409});
  if(oldBridge)data=body.data;
  else data=stampEventPlans(data,body.data,attributionIdentity({...body.organiserIdentity,actor:body.actor},data.players),
   Date.UTC(2026,11,6,0,0,writes));
  writes++;
  return Response.json({revision:++revision,data});
 });

 async function commit(cookie,snapshot,expected=revision){
  let status,payload;
  await handler({method:'POST',headers:{host:'example.test',origin:'https://example.test',cookie},
   body:{data:snapshot,revision:expected}},{setHeader(){},status(n){status=n;return this;},
   json(v){payload=v;return this;},send(v){payload=JSON.parse(gunzipSync(v));return this;}});
  return {status,payload};
 }
 const leaderA='__Host-caroline_access='+sessionToken(process.env,Date.now(),false,'Fixture A');
 const leaderB='__Host-caroline_access='+sessionToken(process.env,Date.now(),false,'Fixture B');
 const assignment=structuredClone(data);
 assignment.foundry.eventPlans[slot].organiserAssignment={primaryPlayerId:'p1',supportingPlayerIds:[]};
 assert.equal((await commit('',assignment)).status,401);
 assert.deepEqual(actions,[]);
 assert.equal((await commit(leaderA,assignment)).status,503);
 assert.deepEqual(actions,['commit-organiser']);
 assert.equal(writes,0);
 assert.equal(data.foundry.eventPlans[slot].organiserAssignment,undefined);

 const ordinary=structuredClone(data);
 ordinary.settings.testPreference=true;
 assert.equal((await commit(leaderA,ordinary)).status,200);
 assert.equal(actions.at(-1),'commit');

 oldBridge=false;
 assert.equal((await commit(leaderA,assignment,8)).status,200);
 assert.equal(data.foundry.eventPlans[slot].attribution.primaryOrganiser.playerId,'p1');
 assert.equal(data.foundry.eventPlans[slot].organiserAssignment,undefined);
 const reviewRevision=revision;
 const reviewed=structuredClone(data);
 const other=structuredClone(data);
 other.foundry.eventPlans[slot].teams.p1='Pink';
 assert.equal((await commit(leaderB,other)).status,200);
 const newer=structuredClone(data);
 const current=newer.foundry.eventPlans[slot];
 const restore={index:0,at:current.attribution.versions[0].at,reviewedAt:current.attribution.lastEditedAt};
 reviewed.foundry.eventPlans[slot].restoreVersion=restore;
 assert.equal((await commit(leaderA,reviewed,reviewRevision)).status,409);
 assert.equal(data.foundry.eventPlans[slot].teams.p1,'Pink');
 newer.foundry.eventPlans[slot].restoreVersion=restore;
 assert.equal((await commit(leaderA,newer)).status,200);
 assert.equal(actions.at(-1),'commit-organiser');
 assert.equal(data.foundry.eventPlans[slot].teams.p1,'Blue');
 assert.equal(data.foundry.eventPlans[slot].restoreVersion,undefined);
});
