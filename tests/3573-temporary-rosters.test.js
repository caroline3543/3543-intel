import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTemporaryRosters,saveTemporaryRosters} from '../roster-site/src/temporaryRosters.js';
function storage(){const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
test('temporary observations survive reload, expire and can be cleared',()=>{
 const s=storage(),snapshots=new Map([['HOT',{data:{members:[]}}]]);
 assert.equal(saveTemporaryRosters(s,snapshots,1000),true);
 assert.deepEqual(loadTemporaryRosters(s,2000),snapshots);
 assert.equal(loadTemporaryRosters(s,3601000),null);
 saveTemporaryRosters(s,snapshots,5000);
 assert.equal(loadTemporaryRosters(s,4000),null);
 saveTemporaryRosters(s,snapshots,5000);
 assert.equal(saveTemporaryRosters(s,null),true);
 assert.equal(loadTemporaryRosters(s,6000),null);
});
test('unavailable browser storage does not crash retrieval',()=>{
 const s={getItem(){throw Error('blocked')},setItem(){throw Error('full')}};
 assert.equal(loadTemporaryRosters(s),null);
 assert.equal(saveTemporaryRosters(s,new Map()),false);
});
