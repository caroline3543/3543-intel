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
   if(blocked)throw Object.assign(Error('Shared storage is restricted'),{retryAfterMs:300000});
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
 assert.match(client.getState().issue,/restricted/);

 blocked = false;
 await client.sync();
 assert.deepEqual(calls.map(call => call.method),['GET','GET','POST']);
 assert.equal(client.getState().revision,6);
 assert.equal(saved.base.settings.localEdit,true);
 assert.equal(client.getState().issue,null);
});
