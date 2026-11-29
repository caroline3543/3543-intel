import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveOrganiserIdentity} from './organiserIdentity.js';
const auth={getUser:async()=>({data:{user:{id:'u1',user_metadata:{role:'owner'}}}})};
const account={id:'u1',active:true,role:'organiser',permissions:['prompt.edit']};
test('trusted account overrides untrusted user metadata',async()=>{
 const identity=await resolveOrganiserIdentity({token:'test',auth,lookupAccount:async()=>account});
 assert.equal(identity.role,'organiser');
});
test('missing, revoked, mismatched accounts and invalid authentication fail closed',async()=>{
 for(const row of [null,{...account,active:false},{...account,id:'u2'}])assert.equal(await resolveOrganiserIdentity({token:'test',auth,lookupAccount:async()=>row}),null);
 assert.equal(await resolveOrganiserIdentity({token:'test',auth:{getUser:async()=>({error:true})},lookupAccount:async()=>account}),null);
});
