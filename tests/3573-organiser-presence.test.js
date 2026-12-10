import test from 'node:test';
import assert from 'node:assert/strict';
import {presenceRecord,visiblePresence,PRESENCE_TTL_SECONDS} from '../roster-site/server/organiserPresence.js';
const access={role:'leader',workspaceId:'3573-leaders',organiser:'Alice',actor:'a',playerId:'p1'};
test('presence identity comes from signed access, not request',()=>{
 const record=presenceRecord(access,{kind:'foundry',mode:'editing',section:'teams',name:'Fake',actor:'fake'},0);
 assert.equal(record.name,'Alice');assert.equal(record.actor,'a');assert.equal(record.expiresAt,PRESENCE_TTL_SECONDS*1000);
});
test('presence rejects invalid workspace, mode and section',()=>{
 for(const a of [null,{...access,workspaceId:'other'},{...access,organiser:null}])assert.throws(()=>presenceRecord(a,{kind:'tal',mode:'viewing'},0));
 assert.throws(()=>presenceRecord(access,{kind:'tal',mode:'editing',section:'invalid'},0));
});
test('presence hides self, expired records and unrelated planners',()=>{
 const record=presenceRecord(access,{kind:'foundry',mode:'editing',section:'teams'},0);
 const other={...record,actor:'b'};
 assert.deepEqual(visiblePresence([record,other,{...other,kind:'tal'},{...other,expiresAt:1}],'a','foundry',2),[{actor:'b',name:'Alice',playerId:'p1',section:'teams',mode:'editing'}]);
});
