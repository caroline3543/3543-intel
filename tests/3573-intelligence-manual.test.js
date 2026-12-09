import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyStore} from '../roster-site/src/intelligence/model.js';
import {setWatch,setTroopTiers,setNote} from '../roster-site/src/intelligence/manual.js';
import {trackAlliance,ingestRoster} from '../roster-site/src/intelligence/ingest.js';
import {T,member,rosterResponse,playerFid} from './helpers/intelligenceFixture.js';

test('manual edits reject invalid player IDs and never touch the input store',()=>{
 const s=emptyStore();
 assert.throws(()=>setWatch(s,'not-an-id',true),/Invalid player ID/);
 const n=setWatch(s,playerFid(3581,1),true,T(1));
 assert.deepEqual(s.players,{});
 assert.equal(n.players[playerFid(3581,1)].watch,true);
});
test('troop tiers are trimmed, capped, and only recorded when entered',()=>{
 const f=playerFid(3581,2);
 const n=setTroopTiers(emptyStore(),f,{infantry:'  Helios  ',lancer:'',marksman:'x'.repeat(40)},T(2));
 const t=n.players[f].manual.troops;
 assert.equal(t.infantry,'Helios');assert.equal('lancer' in t,false);assert.equal(t.marksman.length,20);
});
test('notes are capped at 500 characters',()=>{
 const f=playerFid(3581,3);
 assert.equal(setNote(emptyStore(),f,'a'.repeat(900),T(1)).players[f].manual.note.length,500);
});
test('a roster refresh never overwrites manual troops, notes or watch state',()=>{
 const f=playerFid(3581,0);
 let s=trackAlliance(emptyStore(),{state:3581,tag:'AAA'});
 s=setTroopTiers(s,f,{infantry:'Helios'},T(1));s=setNote(s,f,'scout me',T(1));s=setWatch(s,f,true,T(1));
 s=ingestRoster(s,{response:rosterResponse(3581,'AAA',[member(3581,0)],{at:T(10)}),state:3581,tag:'AAA',now:T(10)}).store;
 const p=s.players[f];
 assert.equal(p.manual.troops.infantry,'Helios');assert.equal(p.manual.note,'scout me');assert.equal(p.watch,true);
});
test('unwatching records the change and keeps other manual data',()=>{
 const f=playerFid(3581,4);
 let s=setNote(emptyStore(),f,'keep',T(1));s=setWatch(s,f,true,T(2));s=setWatch(s,f,false,T(3));
 assert.equal(s.players[f].watch,false);assert.equal(s.players[f].manual.note,'keep');
});
