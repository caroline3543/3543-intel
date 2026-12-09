import test from 'node:test';
import assert from 'node:assert/strict';
import {readEventDraft,writeEventDraft,discardEventDraft,prepareDraftRecovery} from '../roster-site/src/temporaryEventDraft.js';
function storage(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
const scope={workspace:'3573',principal:'organiser-a'};
const draft={id:'draft-1',revision:12,base:{foundry:{}},plan:{foundry:{HOT:{}}}};
test('draft survives reopening and has no API observation expiry',()=>{
 const s=storage();assert.equal(writeEventDraft(s,scope,draft),true);
 assert.deepEqual(readEventDraft(s,scope),{status:'available',draft});
});
test('draft is isolated by workspace and principal',()=>{
 const s=storage();writeEventDraft(s,scope,draft);
 assert.equal(readEventDraft(s,{...scope,principal:'organiser-b'}).status,'empty');
 assert.equal(readEventDraft(s,{...scope,workspace:'3739'}).status,'empty');
 assert.equal(readEventDraft(s,{}).status,'unavailable');
});
test('storage failure is not reported as a successful save',()=>{
 const s=storage();s.setItem=()=>{throw Error('quota');};
 assert.equal(writeEventDraft(s,scope,draft),false);
 assert.equal(writeEventDraft(storage(),scope,{...draft,revision:-1}),false);
});
test('discard does not delete a newer draft',()=>{
 const s=storage();writeEventDraft(s,scope,draft);
 const newer={...draft,plan:{foundry:{ARC:{}}}};writeEventDraft(s,scope,newer);
 assert.equal(discardEventDraft(s,scope,draft),false);
 assert.deepEqual(readEventDraft(s,scope).draft,newer);
 assert.equal(discardEventDraft(s,scope,newer),true);
 assert.equal(readEventDraft(s,scope).status,'empty');
});

const shared={players:[{id:'p1',languages:['English']}],events:[],customRoles:[],settings:{stateId:'3573'},foundry:{eventPlans:{}}};
const recoveryDraft={id:'recover',revision:12,base:{foundry:{eventPlans:{}}},plan:{foundry:{eventPlans:{'foundry:HOT:1':{registrations:{p1:'combatant'}}}}}};
test('recovery preserves confirmed player fields and recognises already shared changes',()=>{
 const result=prepareDraftRecovery(recoveryDraft,shared,13);
 assert.equal(result.status,'ready');
 assert.deepEqual(result.data.players,shared.players);
 assert.equal(prepareDraftRecovery(recoveryDraft,result.data,14).status,'already-shared');
});
test('recovery rejects older revisions and unconfirmed players',()=>{
 assert.equal(prepareDraftRecovery(recoveryDraft,shared,11).status,'blocked');
 const missing={...shared,players:[]};
 assert.equal(prepareDraftRecovery(recoveryDraft,missing,13).status,'blocked');
});
test('recovery detects conflicting changes to the same event field',()=>{
 const key='foundry:HOT:1';
 const original={eventPlans:{[key]:{registrations:{p1:'combatant'}}}};
 const draft={...recoveryDraft,base:{foundry:original},plan:{foundry:{eventPlans:{[key]:{registrations:{p1:'substitute'}}}}}};
 const remote={...shared,foundry:{eventPlans:{[key]:{registrations:{p1:'not_participating'}}}}};
 assert.equal(prepareDraftRecovery(draft,remote,13).status,'conflict');
});

test('queued draft saves preserve successive edits and reject a stale competing tab',()=>{
 const s=storage();
 const second={...draft,plan:{foundry:{HOT:{a:1}}}};
 const third={...draft,plan:{foundry:{HOT:{a:1,b:2}}}};
 assert.equal(writeEventDraft(s,scope,draft,null),true);
 assert.equal(writeEventDraft(s,scope,second,draft),true);
 assert.equal(writeEventDraft(s,scope,third,second),true);
 assert.equal(writeEventDraft(s,scope,{...draft,id:'other-tab'},draft),false);
 assert.equal(discardEventDraft(s,scope,second),false);
 assert.deepEqual(readEventDraft(s,scope).draft,third);
});
test('new draft cannot overwrite an existing draft without reviewing it',()=>{
 const s=storage();
 assert.equal(writeEventDraft(s,scope,draft,null),true);
 assert.equal(writeEventDraft(s,scope,{...draft,id:'new'},null),false);
 assert.deepEqual(readEventDraft(s,scope).draft,draft);
});

import {recoverStoredEventDraft} from '../roster-site/src/temporaryEventDraft.js';
const locks={request:async(key,fn)=>fn()};
test('recovery keeps draft on conflict, failed confirmation or missing browser locks',async()=>{
 const s=storage();writeEventDraft(s,scope,draft);
 for(const status of ['conflict','unconfirmed','blocked','busy']){
  assert.equal((await recoverStoredEventDraft(s,scope,draft,locks,async()=>({status}))).status,status);
  assert.deepEqual(readEventDraft(s,scope).draft,draft);
 }
 assert.equal((await recoverStoredEventDraft(s,scope,draft,null,async()=>{throw Error('must not publish')})).status,'unsupported');
});
test('recovery refuses stale tab before publishing and clears only confirmed draft',async()=>{
 const s=storage(),newer={...draft,id:'newer'};writeEventDraft(s,scope,newer);
 assert.equal((await recoverStoredEventDraft(s,scope,draft,locks,async()=>{throw Error('must not publish')})).status,'local-conflict');
 assert.deepEqual(readEventDraft(s,scope).draft,newer);
 assert.equal((await recoverStoredEventDraft(s,scope,newer,locks,async()=>({status:'saved'}))).status,'saved');
 assert.equal(readEventDraft(s,scope).status,'empty');
});
