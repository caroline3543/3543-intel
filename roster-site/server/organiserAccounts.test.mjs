import test from 'node:test';
import assert from 'node:assert/strict';
import {validateOrganiserGrant} from './organiserAccounts.js';
const owner={id:'owner',active:true,role:'owner'};
const grant={id:'other',role:'organiser',active:true,permissions:['prompt.edit'],alliances:['HOT']};
test('owner can validate limited grants',()=>assert.deepEqual(validateOrganiserGrant(owner,grant),grant));
test('no self modification or privilege escalation',()=>{
 for(const g of [{...grant,id:'owner'},{...grant,role:'owner'},{...grant,permissions:['organisers.manage']},{...grant,role:'viewer'}])assert.throws(()=>validateOrganiserGrant(owner,g));
 assert.throws(()=>validateOrganiserGrant({...owner,role:'organiser'},grant));
});
