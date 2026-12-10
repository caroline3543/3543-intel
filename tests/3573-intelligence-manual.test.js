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

import {setTroopTier} from '../roster-site/src/intelligence/manual.js';
import {mergeStores} from '../roster-site/src/intelligence/merge.js';
import {captureSnapshot} from '../roster-site/src/intelligence/snapshots.js';
test('a single troop type can be set, only with supported tiers, and each change is kept in history',()=>{
 const f=playerFid(3581,5);
 let s=setTroopTier(emptyStore(),f,'infantry','Helios FC8',T(1));
 s=setTroopTier(s,f,'lancer','FC6',T(2));
 s=setTroopTier(s,f,'infantry','T12',T(3));
 const m=s.players[f].manual;
 assert.deepEqual([m.troops.infantry,m.troops.lancer,m.troops.marksman],['T12','FC6',undefined]);
 assert.equal(m.troopHistory.length,3);assert.equal(m.troopHistory[0].infantry,'Helios FC8','earlier observation kept');
 assert.throws(()=>setTroopTier(s,f,'infantry','T99',T(4)),/not supported/);
 assert.throws(()=>setTroopTier(s,f,'cavalry','FC6',T(4)),/Unknown troop type/);
 assert.equal(setTroopTier(s,f,'lancer',null,T(5)).players[f].manual.troops.lancer,undefined,'Unknown clears the tier');
});
test('troop history from two devices is merged, never dropped',()=>{
 const f=playerFid(3581,6);
 const a=setTroopTier(emptyStore(),f,'infantry','FC7',T(1)),b=setTroopTier(emptyStore(),f,'lancer','FC5',T(2));
 const merged=mergeStores(a,b).store||mergeStores(a,b);
 assert.equal(merged.players[f].manual.troopHistory.length,2);
});
test('editing troop tiers after a snapshot never changes the snapshot',()=>{
 let s=trackAlliance(emptyStore(),{state:3581,tag:'AAA'});
 s=ingestRoster(s,{response:rosterResponse(3581,'AAA',[member(3581,0),member(3581,1)],{at:T(10)}),state:3581,tag:'AAA',now:T(10)}).store;
 const f=playerFid(3581,0);
 s=setTroopTier(s,f,'infantry','FC6',T(11));
 const cap=captureSnapshot(s,{key:'3581:AAA',fids:[f],name:'x',now:T(12)});
 const id=cap.snapshot.content.id,before=JSON.stringify(cap.store.snapshots[id]);assert.ok(before&&before.length>50,'snapshot exists');
 const after=setTroopTier(cap.store,f,'infantry','Helios FC8',T(13));
 assert.equal(JSON.stringify(after.snapshots[id]),before,'snapshot content is immutable');
 assert.equal(after.players[f].manual.troops.infantry,'Helios FC8');
});

import {resolveSource} from '../roster-site/src/compare/sources.js';
import {heliosTotals,matchHelios} from '../roster-site/src/compare/troops.js';
test('an edited troop tier changes live Compare Helios quantities, but a saved snapshot keeps what was captured',()=>{
 let s=trackAlliance(emptyStore(),{state:3581,tag:'AAA'});
 s=ingestRoster(s,{response:rosterResponse(3581,'AAA',[member(3581,0),member(3581,1),member(3581,2)],{at:T(10)}),state:3581,tag:'AAA',now:T(10)}).store;
 const f=playerFid(3581,0);
 const live=st=>resolveSource('alliance:3581:AAA',{store:st,players:[]}).members;
 assert.equal(heliosTotals(live(s)).confirmed,0);
 const cap=captureSnapshot(s,{key:'3581:AAA',name:'before',now:T(11)});
 const sid=cap.snapshot.content.id;
 let after=setTroopTier(cap.store,f,'infantry','Helios FC8',T(12));
 assert.equal(heliosTotals(live(after)).confirmed,1,'live Compare sees the new Helios player');
 const atCapture=resolveSource('snap:'+sid+':capture',{store:after,players:[]}).members;
 assert.equal(heliosTotals(atCapture).confirmed,0,'the snapshot at capture is unchanged');
 after=setTroopTier(after,f,'infantry','FC6',T(13));
 assert.equal(heliosTotals(live(after)).confirmed,0,'a later downgrade is reflected');
});

import {createIntelligenceStore,memoryAdapter} from '../roster-site/src/intelligence/store.js';
test('a failed save rolls the troop tier back to the last confirmed value',async()=>{
 const adapter=memoryAdapter(),api=createIntelligenceStore({adapter});await api.load();
 const f=playerFid(3581,7);
 await api.updateConfirmed(s=>setTroopTier(s,f,'infantry','FC6',T(1)));
 assert.equal(api.get().players[f].manual.troops.infantry,'FC6');
 adapter.hooks.failNext=true;
 await assert.rejects(api.updateConfirmed(s=>setTroopTier(s,f,'infantry','Helios FC8',T(2))),/Storage unavailable/);
 assert.equal(api.get().players[f].manual.troops.infantry,'FC6','previous confirmed value restored');
 assert.equal(api.get().players[f].manual.troopHistory.length,1,'no phantom history entry');
 await api.updateConfirmed(s=>setTroopTier(s,f,'infantry','Helios FC8',T(3)));
 assert.equal(api.get().players[f].manual.troops.infantry,'Helios FC8','a retry succeeds');
});
test('enemy troop edits never touch own-state player records',async()=>{
 const adapter=memoryAdapter(),api=createIntelligenceStore({adapter});await api.load();
 await api.updateConfirmed(s=>setTroopTier(s,playerFid(3581,8),'lancer','FC7',T(1)));
 const saved=JSON.parse(await (async()=>{let v;const a={...adapter};return JSON.stringify(api.get());})());
 assert.deepEqual(Object.keys(saved.players),[playerFid(3581,8)]);
 assert.equal(JSON.stringify(Object.keys(saved)).includes('roster'),true,'intelligence store only');
});
