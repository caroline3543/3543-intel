import assert from 'node:assert/strict';
import test from 'node:test';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';

test('workspace backoff suppresses automatic checks and preserves pending edits', async t => {
 const initial = {players:[], events:[], customRoles:[], settings:{stateId:'3573'}};
 const calls = [];
 let blocked = true;
 let saved;
 const client = createSharedWorkspace({
  initial,
  cache:{
   read:async () => ({local:initial,base:initial,joined:true,revision:5}),
   write:async value => { saved = value; }
  },
  request:async (method,input) => {
   calls.push({method,input});
   if(blocked)throw Object.assign(Error('Shared storage is restricted'),{retryAfterMs:300000, code:'storage_restricted'});
   if(method==='GET')return {unchanged:true,revision:5};
   return {data:input.data,revision:6};
  }
 });
 t.after(() => client.dispose());

 await client.initialize();
 await client.update(data => ({...data,settings:{...data.settings,localEdit:true}}));
 await client.sync({manual:false});
 await client.sync({manual:false});
 assert.equal(calls.length,1);
 assert.equal(saved.local.settings.localEdit,true);
 assert.equal(client.getState().revision,5);
 assert.equal(client.getState().issueKind,'storage');
 assert.match(client.getState().issue,/saving becomes available/);

 blocked = false;
 await client.sync();
 assert.deepEqual(calls.map(call => call.method),['GET','GET','POST']);
 assert.equal(client.getState().revision,6);
 assert.equal(saved.base.settings.localEdit,true);
 assert.equal(client.getState().issue,null);
});

test('remote deltas merge with local edits and retain the stored player history',async t=>{
 const history=[{observedAt:'2026-11-30T00:00:00Z',values:{name:'Older'}}];
 const initial={players:[{id:'a',notes:'',allianceTag:'ARC',observationHistory:history}],events:[],customRoles:[],settings:{stateId:'3573'}};
 let calls=[];
 const client=createSharedWorkspace({
  initial,
  cache:{read:async()=>({local:initial,base:initial,joined:true,revision:8}),write:async()=>{}},
  request:async(method,input)=>{
   calls.push({method,input});
   if(method==='POST')return {data:input.data,revision:10};
   if(calls.length===1)return {unchanged:true,revision:8};
   return {fromRevision:8,revision:9,deltas:[
    {workspace:{set:{},remove:[]},players:[{id:'a',set:{allianceTag:'HOT'},remove:[]}]}
   ]};
  }
 });
 t.after(()=>client.dispose());
 await client.initialize();
 await client.update(data=>({...data,players:[{...data.players[0],notes:'Preserve my edit'}]}));
 await client.sync();
 assert.deepEqual(calls.map(call=>call.method),['GET','GET','POST']);
 assert.deepEqual(client.getState().local.players[0],{id:'a',notes:'Preserve my edit',allianceTag:'HOT',observationHistory:history});
 assert.equal(client.getState().revision,10);
});

test('a missing delta range falls back to one full workspace read',async t=>{
 const initial={players:[],events:[],customRoles:[],settings:{stateId:'3573'}};
 let calls=[];
 const client=createSharedWorkspace({
  initial,
  cache:{read:async()=>({local:initial,base:initial,joined:true,revision:8}),write:async()=>{}},
  request:async(method,input)=>{
   calls.push({method,input});
   if(input)return {fromRevision:8,revision:10,deltas:[]};
   return {data:initial,revision:10};
  }
 });
 t.after(()=>client.dispose());
 await client.initialize();
 assert.deepEqual(calls,[{method:'GET',input:{revision:8}},{method:'GET',input:undefined}]);
 assert.equal(client.getState().revision,10);
});

test('a compact save acknowledgment keeps the submitted snapshot for merge verification',async t=>{
 const {workspaceRequest}=await import('../roster-site/src/sharedWorkspace.js');
 const initial={players:[],events:[],customRoles:[],settings:{stateId:'3573'}};
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(url,'/api/workspace?ack=1');
  assert.equal(JSON.parse(options.body).revision,8);
  return Response.json({revision:9,confirmed:true});
 });
 const result=await workspaceRequest('POST',{revision:8,data:initial});
 assert.deepEqual(result,{revision:9,confirmed:true,data:initial});
});
