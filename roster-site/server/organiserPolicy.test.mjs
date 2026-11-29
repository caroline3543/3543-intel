import test from 'node:test';
import assert from 'node:assert/strict';
import {can,PERMISSIONS} from './organiserPolicy.js';
const organiser={id:'o1',active:true,role:'organiser',permissions:['players.view','foundry.manage'],alliances:['HOT']};
test('deny missing, inactive and legacy identities',()=>{
 for(const a of [null,{...organiser,active:false},{...organiser,role:'leader'},{...organiser,id:''}]) assert.equal(can(a,'players.view'),false);
});
test('owner has known permissions only',()=>{
 const owner={id:'owner',active:true,role:'owner'};
 for(const p of PERMISSIONS) assert.equal(can(owner,p),true);
 assert.equal(can(owner,'unknown'),false);
});
test('organiser permissions and alliance scope',()=>{
 assert.equal(can(organiser,'foundry.manage','HOT'),true);
 assert.equal(can(organiser,'foundry.manage','ARC'),false);
 assert.equal(can(organiser,'prompt.edit'),false);
 assert.equal(can({...organiser,permissions:['organisers.manage']},'organisers.manage'),false);
});
test('viewer cannot mutate even with malformed grants',()=>{
 const viewer={...organiser,role:'viewer',permissions:PERMISSIONS};
 assert.equal(can(viewer,'players.view','HOT'),true);
 assert.equal(can(viewer,'foundry.manage','HOT'),false);
});
