import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {runScenario,key,fidIn} from './helpers/intelligenceScenario.js';
import {T,member,rosterResponse} from './helpers/intelligenceFixture.js';
import {createIntelligenceStore,memoryAdapter} from '../roster-site/src/intelligence/store.js';
import {mergeStores} from '../roster-site/src/intelligence/merge.js';
import {updateMeta,verifySnapshots,archiveCollection,captureCheckpoint} from '../roster-site/src/intelligence/snapshots.js';
import {trackAlliance,ingestRoster} from '../roster-site/src/intelligence/ingest.js';
import {exportJson,validateImport,importJson,snapshotCsv,snapshotText,csvCell,playerCsv,EXPORT_SCHEMA} from '../roster-site/src/intelligence/portable.js';
import {playerDirectory} from '../roster-site/src/intelligence/directory.js';
import {sourceMembers,summarize} from '../roster-site/src/intelligence/compare.js';
import {emptyStore,STORE_KEY} from '../roster-site/src/intelligence/model.js';
import {hash} from '../roster-site/src/intelligence/core.js';

let sc,S,ACEK=key('3581','ACE');
before(async()=>{sc=await runScenario();S=sc.api.get();});

test('state survives reload: persisted, merged, snapshots still frozen and verified',async()=>{
 await sc.api.flush();
 const again=createIntelligenceStore({adapter:sc.adapter});await again.load();
 const R=again.get();
 assert.equal(Object.keys(R.snapshots).length,Object.keys(S.snapshots).length);
 assert.deepEqual(verifySnapshots(R),[]);
 assert.ok(Object.isFrozen(Object.values(R.snapshots)[0].content));
 assert.equal(Object.values(R.observations).flat().length,Object.values(S.observations).flat().length);
});
test('two tabs editing concurrently never overwrite each other',async()=>{
 const adapter=memoryAdapter(JSON.stringify(S));
 const a=createIntelligenceStore({adapter,now:()=>T(20)}),b=createIntelligenceStore({adapter,now:()=>T(20,1)});
 await a.load();await b.load();
 const id=sc.snaps[ACEK],other=sc.snaps[key('3601','NVA')];
 await a.update(s=>updateMeta(s,id,{name:'Tab A name'},T(20)));
 await b.update(s=>updateMeta(s,other,{name:'Tab B name'},T(20,1)));
 await b.update(s=>ingestRoster(s,{response:rosterResponse(3601,'NVA',[member(3601,1,{cachedAt:T(19)})],{at:T(20)}),state:3601,tag:'NVA',now:T(20,2)}).store);
 await a.update(s=>archiveCollection(s,Object.values(s.collections)[0].id,T(20,3)));
 const fresh=createIntelligenceStore({adapter});await fresh.load();const f=fresh.get();
 assert.equal(f.snapshotMeta[id].name,'Tab A name');assert.equal(f.snapshotMeta[other].name,'Tab B name');
 assert.ok(Object.values(f.collections).some(c=>c.archivedAt),'tab A archive kept');
 assert.ok(f.observations[fidIn('3601','NVA',1)].some(o=>o.observedAt===T(19)),'tab B observation kept');
});
test('concurrent edits of the SAME record resolve last-writer-wins deterministically',()=>{
 const id=sc.snaps[ACEK];
 const a=updateMeta(S,id,{name:'Older'},T(20)),b=updateMeta(S,id,{name:'Newer'},T(21));
 assert.equal(mergeStores(a,b).store.snapshotMeta[id].name,'Newer');
 assert.equal(mergeStores(b,a).store.snapshotMeta[id].name,'Newer','merge order does not matter');
});
test('offline: a failed save keeps data in memory, reports the failure, and recovers on reconnect',async()=>{
 const adapter=memoryAdapter();const api=createIntelligenceStore({adapter,now:()=>T(10)});await api.load();
 await api.update(s=>trackAlliance(s,{state:3581,tag:'ACE'},T(10)));
 adapter.hooks.failNext=true;
 await assert.rejects(api.update(s=>trackAlliance(s,{state:3568,tag:'ICE'},T(10))),/Storage unavailable/);
 assert.equal(api.status().error,'Storage unavailable');assert.equal(api.status().saved,false);
 assert.ok(api.get().alliances['3568:ICE'],'still usable locally while storage is down');
 await api.update(s=>trackAlliance(s,{state:3601,tag:'NVA'},T(11)));
 assert.equal(api.status().error,null);
 const fresh=createIntelligenceStore({adapter});await fresh.load();
 assert.deepEqual(Object.keys(fresh.get().alliances).sort(),['3568:ICE','3581:ACE','3601:NVA'],'the offline edit was persisted after reconnect');
});
test('a snapshot with tampered content is rejected on merge and import',()=>{
 const id=sc.snaps[ACEK];const bad=structuredClone(S);bad.snapshots[id].content.members[0].name='Forged';
 const {store,report}=mergeStores(emptyStore(),bad);
 assert.equal(store.snapshots[id],undefined);assert.ok(report.rejected.some(r=>r.id===id&&r.reason==='integrity'));
});
test('a different but self-consistent snapshot with the same ID is a conflict; local copy is kept',()=>{
 const id=sc.snaps[ACEK];const forged=structuredClone(S);
 const c={...forged.snapshots[id].content,defaultName:'Other'};forged.snapshots[id]={content:c,integrity:hash(c)};
 const {store,report}=mergeStores(S,forged);
 assert.equal(store.snapshots[id].content.defaultName,S.snapshots[id].content.defaultName);
 assert.equal(report.conflicts.length,1);assert.equal(store.conflicts.length,1);
});
test('merge never deletes: observations, snapshots and collections are only added',()=>{
 const {store}=mergeStores(S,emptyStore());
 assert.equal(Object.keys(store.snapshots).length,Object.keys(S.snapshots).length);
 assert.equal(Object.values(store.observations).flat().length,Object.values(S.observations).flat().length);
 assert.equal(Object.keys(store.collections).length,Object.keys(S.collections).length);
});
test('portable JSON: versioned, validated, round-trips, no credentials',()=>{
 const file=exportJson(S,{now:T(22)});
 assert.equal(file.schema,EXPORT_SCHEMA);assert.equal(file.version,1);
 const text=JSON.stringify(file);
 assert.doesNotMatch(text,/wos_[\x21-\x7E]{8,}/);assert.doesNotMatch(text,/"(api_?key|token|secret|password|authorization|cookie)"/i);
 assert.equal(validateImport(JSON.parse(text)).ok,true);
 const r=importJson(emptyStore(),JSON.parse(text),{now:T(23)});
 assert.equal(r.ok,true);assert.equal(Object.keys(r.store.snapshots).length,Object.keys(S.snapshots).length);
 assert.deepEqual(verifySnapshots(r.store),[]);
 assert.equal(Object.values(r.store.observations).flat().length,Object.values(S.observations).flat().length);
 // importing the same file twice adds nothing
 const again=importJson(r.store,JSON.parse(text),{now:T(24)});assert.equal(again.report.observationsAdded,0);assert.equal(again.report.snapshotsAdded,0);
});
test('portable JSON refuses newer versions, edits, wrong files and smuggled credentials',()=>{
 const file=JSON.parse(JSON.stringify(exportJson(S)));
 assert.equal(validateImport({...file,version:99}).ok,false);
 assert.equal(validateImport({...file,schema:'other'}).ok,false);
 assert.equal(validateImport(null).ok,false);
 const edited=structuredClone(file);edited.data.revision=123;assert.match(validateImport(edited).errors.join(),/modified/);
 const withKey=structuredClone(file);withKey.data.api_key='x';delete withKey.checksum;assert.match(validateImport(withKey).errors.join(),/refused/);
 const withWos=structuredClone(file);withWos.data.note='wos_abcdefghijklmnop';delete withWos.checksum;assert.match(validateImport(withWos).errors.join(),/provider key/);
 const bad=structuredClone(file);bad.data.snapshots[Object.keys(bad.data.snapshots)[0]].content.tag='X';delete bad.checksum;assert.match(validateImport(bad).errors.join(),/integrity/);
 assert.equal(importJson(S,{...file,version:99}).store,S,'rejected import leaves the store untouched');
});
test('partial export contains only the chosen snapshot cohort',()=>{
 const id=sc.snaps[key('3568','ICE')];
 const file=exportJson(S,{snapshotIds:[id]});
 assert.equal(Object.keys(file.data.snapshots).length,1);assert.equal(Object.keys(file.data.players).length,20);
 assert.equal(validateImport(JSON.parse(JSON.stringify(file))).ok,true);
});
test('CSV keeps exact integers, one row per member, and neutralises spreadsheet formulas',()=>{
 const id=sc.snaps[ACEK];const csv=snapshotCsv(S,id);
 const lines=csv.trim().split('\r\n');assert.equal(lines.length,41);
 assert.match(lines[0],/Labyrinth score,Labyrinth rank,Labyrinth scope/);
 const m=S.snapshots[id].content.members.find(x=>x.lab);assert.ok(lines.some(l=>l.includes(','+m.lab.score+',')),'exact integer, no separators or abbreviation');
 assert.equal(csvCell('=HYPERLINK("x")'),'"\'=HYPERLINK(""x"")"');assert.equal(csvCell('+1 attack'),"'+1 attack");assert.equal(csvCell('-5'),'-5');assert.equal(csvCell('a,b'),'"a,b"');
 assert.match(snapshotText(S,id),/Labyrinth /);
 assert.match(playerCsv(playerDirectory(S,{states:['3581']}).slice(0,3)),/Player ID,Username/);
});
test('Compare sources: live, at-capture, latest, combined (deduplicated), checkpoint, own team',()=>{
 const live=sourceMembers(S,{type:'alliance',key:ACEK});assert.equal(live.members.length,S.rosters[ACEK].fids.length);
 const cap=sourceMembers(S,{type:'snapshot',id:sc.snaps[ACEK],mode:'capture'});const lat=sourceMembers(S,{type:'snapshot',id:sc.snaps[ACEK],mode:'latest'});
 assert.equal(cap.members.length,40);assert.equal(lat.members.length,40);
 assert.ok(cap.observedAt===T(10));assert.match(cap.label,/at capture/);
 const coll=Object.values(S.collections).find(c=>c.name==='December Frostdragon Tyrant');
 const comb=sourceMembers(S,{type:'collection',id:coll.id,mode:'capture'});assert.equal(comb.snapshots,4);assert.ok(comb.duplicates>=10);
 assert.equal(new Set(comb.members.map(m=>m.fid)).size,comb.members.length);
 const chk=sourceMembers(S,{type:'snapshot',id:sc.preBattle});assert.equal(chk.members.length,40);
 const a=summarize(cap),b=summarize(lat);
 assert.equal(a.players,40);assert.ok(a.lab.known<40,'coverage shown, unknown excluded');assert.equal(a.lab.top8.count,8);assert.ok(a.lab.top8Share>0&&a.lab.top8Share<=1);
 assert.notEqual(a.lab.total,b.lab.total,'historical vs current differ');
 const players=[{id:'a',fid:'111111',username:'Own1',power:5,furnaceLevel:'FC5',providerRankings:{labyrinth:{stateId:'3573',rank:2,score:100,retrievedAt:T(5)}}},{id:'b',fid:'111112',username:'Own2'}];
 const plan={teams:[{id:'t1',host:'HOT',number:1,members:[{id:'a'},{id:'b'}]}]};
 players.forEach(p=>Object.freeze(p));Object.freeze(plan.teams[0].members);
 const own=sourceMembers(S,{type:'team',id:'t1'},{players,plan});
 assert.equal(own.members.length,2);assert.equal(summarize(own).lab.known,1);assert.equal(own.kind,'own-team');
});
test('own-state isolation: intelligence code never touches workspace storage or operational modules',()=>{
 const dir='roster-site/src/intelligence/';
 const bad=/(sharedWorkspace|useSharedWorkspace|stateWorkspaceService|rosterStorageService|appStorage|talRosterService\.js'.*plannedMemberIds[\s\S]*set|saveToStorage|localStorage\.setItem|eventAttendance|troopPoll|talPlanner)/;
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.js'))){
  const text=readFileSync(dir+f,'utf8');
  for(const m of text.matchAll(/from '([^']+)'/g))assert.doesNotMatch(m[1],/(sharedWorkspace|stateWorkspaceService|rosterStorageService|eventAttendance|troopPoll|talPlanner)/,f+' imports '+m[1]);
  assert.doesNotMatch(text,/localStorage\.setItem|appStorage|saveToStorage/,f);
 }
 assert.equal(/^svs_rally_data/.test(STORE_KEY),false,'intelligence key is outside the roster workspace key space');
 // Enemy players never appear in own-state player lists: the store has no `players` array shared with the workspace.
 assert.equal(Array.isArray(S.players),false);
});
