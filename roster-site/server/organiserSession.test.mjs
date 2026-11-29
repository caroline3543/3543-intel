import test from 'node:test';
import assert from 'node:assert/strict';
import {issueOrganiserSession,verifyOrganiserSession} from './organiserSession.js';
const secret='test-only-secret-not-for-production-12345',now=1700000000000;
const account={id:'a1',active:true,role:'organiser',sessionVersion:1,permissions:['prompt.edit'],alliances:['HOT']};
test('valid identity and fresh permissions',async()=>{
 const token=issueOrganiserSession(account,secret,now);
 const result=await verifyOrganiserSession(token,secret,async()=>({...account,permissions:[]}),now);
 assert.equal(result.id,'a1');assert.deepEqual(result.permissions,[]);
});
test('revoked, removed, changed version and unavailable store fail closed',async()=>{
 const token=issueOrganiserSession(account,secret,now);
 for(const a of [null,{...account,active:false},{...account,sessionVersion:2},{...account,id:'other'}])assert.equal(await verifyOrganiserSession(token,secret,async()=>a,now),null);
 assert.equal(await verifyOrganiserSession(token,secret,async()=>{throw Error('offline')},now),null);
});
test('tampered, expired and wrong-secret tokens rejected',async()=>{
 const token=issueOrganiserSession(account,secret,now),lookup=async()=>account;
 assert.equal(await verifyOrganiserSession(token+'x',secret,lookup,now),null);
 assert.equal(await verifyOrganiserSession(token,secret,lookup,now+8*3600000),null);
 assert.equal(await verifyOrganiserSession(token,secret+'wrong',lookup,now),null);
 assert.throws(()=>issueOrganiserSession({...account,role:'leader'},secret,now));
});
