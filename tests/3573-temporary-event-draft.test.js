import test from 'node:test';
import assert from 'node:assert/strict';
import {readEventDraft,writeEventDraft,discardEventDraft} from '../roster-site/src/temporaryEventDraft.js';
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
