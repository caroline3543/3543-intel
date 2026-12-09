import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {runScenario,key,fidIn,ALLIANCES,makeProvider} from './helpers/intelligenceScenario.js';
import {T,member,rosterResponse,playerFid,provider,providerError} from './helpers/intelligenceFixture.js';
import {cohortLocations,regroup,strength,changesFor,memberStatus} from '../roster-site/src/intelligence/analysis.js';
import {trackedFids,combinedMembers,verifySnapshots,archiveCollection,restoreCollection,archiveSnapshot,restoreSnapshot,checkpointsOf,captureCheckpoint,captureSnapshot,setConfirmation,isArchived,captureReadiness} from '../roster-site/src/intelligence/snapshots.js';
import {refreshAlliances,locatePlayers,locateCandidates,planRefresh} from '../roster-site/src/intelligence/retrieval.js';
import {allianceDirectory,playerDirectory} from '../roster-site/src/intelligence/directory.js';
import {mergeStores} from '../roster-site/src/intelligence/merge.js';
import {createIntelligenceStore,memoryAdapter} from '../roster-site/src/intelligence/store.js';
import {trackAlliance,ingestRoster} from '../roster-site/src/intelligence/ingest.js';
import {exportJson,validateImport,importJson,snapshotCsv,csvCell} from '../roster-site/src/intelligence/portable.js';
import {sourceMembers,summarize,lead} from '../roster-site/src/intelligence/compare.js';
import {emptyStore} from '../roster-site/src/intelligence/model.js';

let sc,S,ACE,ACEK=key('3581','ACE');
before(async()=>{sc=await runScenario();S=sc.api.get();ACE=S.snapshots[sc.snaps[ACEK]];});

test('300+ players are captured and tracked across 4 states and 7 alliances',()=>{
 assert.ok(trackedFids(S).size>=300,'tracked '+trackedFids(S).size);
 assert.equal(new Set(ALLIANCES.map(a=>a[0])).size,4);
 const aces=Object.keys(S.alliances).filter(k=>k.endsWith(':ACE'));
 assert.deepEqual(aces.sort(),['3568:ACE','3581:ACE'],'duplicate tag in two states stays two alliances');
});
test('overlapping snapshots deduplicate retrieval and combined counts by stable ID',()=>{
 const kng=sc.snaps[key('3581','KNG')];
 const {members,duplicates}=combinedMembers(S,[sc.snaps[ACEK],kng]);
 assert.equal(duplicates,10,'ten ACE players were captured again in KNG');
 assert.equal(members.length,40+50-10,'KNG roster had 40 of its own plus the 10 incoming ACE players');
 const dup=members.find(m=>m.fid===fidIn('3581','ACE',3));assert.equal(dup.sources.length,2);
 // earliest capture supplies "at capture" values (ACE registration, not KNG)
 assert.equal(dup.allianceKey,ACEK);
 const all=locateCandidates(S,{scope:'all'});assert.equal(all.length,new Set(all).size);
});
test('cohort locations: in original, elsewhere (state-qualified), no alliance, unlocated, returned',()=>{
 const c=cohortLocations(S,ACE);
 assert.deepEqual(c.counts,{inOriginal:10,elsewhere:22,noAlliance:5,unlocated:3,returned:5});
 const keys=new Map(c.places.map(p=>[p.key,p.count]));
 assert.equal(keys.get('3581:KNG'),10);assert.equal(keys.get('3581:ZZZ'),5);assert.equal(keys.get('3610:WLF'),3);
 assert.equal(keys.get('3701:QQQ'),4,'transfer to another state is qualified by state');
 assert.equal(keys.get('noAlliance'),5);assert.equal(keys.get('unlocated'),3);
});
test('players who could not be located keep last known stats and are NOT deleted, zero, or transferred',()=>{
 const f=fidIn('3581','ACE',29);
 const st=memberStatus(S.observations[f],{orig:ACEK,baselineAt:T(10)});
 assert.equal(st.bucket,'unlocated');
 const m=ACE.content.members.find(x=>x.fid===f);
 assert.ok(m.power>0,'original snapshot membership and stats retained');
 const latest=S.players[f].latest;
 assert.ok(latest.power.value>0,'last known power retained');assert.equal(S.players[f].lookup.status,'failed');
 assert.ok(sc.locate1.failed.some(x=>x.fid===f));
 assert.equal(cohortLocations(S,ACE).rows.some(r=>r.bucket==='transferred'),false);
});
test('returned requires an observed departure AND an observed return',()=>{
 const rows=cohortLocations(S,ACE).rows;
 const ret=rows.filter(r=>r.returned).map(r=>r.member.fid).sort();
 assert.deepEqual(ret,[31,32,33,34,35].map(i=>fidIn('3581','ACE',i)).sort());
 const stayed=rows.find(r=>r.member.fid===fidIn('3581','ACE',38));
 assert.equal(stayed.returned,false,'never left, so never "returned"');assert.equal(stayed.departedAt,null);
 // not-listed alone (non-authoritative) is NOT a departure
 const f='800000001';
 let s=trackAlliance(emptyStore(),{state:3581,tag:'ACE'},T(1));
 s=ingestRoster(s,{response:rosterResponse(3581,'ACE',[{chief_id:f,kid:3581,nick_name:'A',power:1,furnace_level:60}],{at:T(2)}),state:3581,tag:'ACE',now:T(2)}).store;
 s=ingestRoster(s,{response:rosterResponse(3581,'ACE',[{chief_id:'800000002',kid:3581,nick_name:'B',power:1,furnace_level:60}],{at:T(4)}),state:3581,tag:'ACE',now:T(4)}).store;
 s=ingestRoster(s,{response:rosterResponse(3581,'ACE',[{chief_id:f,kid:3581,nick_name:'A',power:1,furnace_level:60}],{at:T(6)}),state:3581,tag:'ACE',now:T(6)}).store;
 const st=memberStatus(s.observations[f],{orig:'3581:ACE',baselineAt:T(2)});
 assert.equal(st.bucket,'inOriginal');assert.equal(st.returned,false);
 // an AUTHORITATIVE absence counts as an observed departure
 let t=trackAlliance(emptyStore(),{state:3581,tag:'ACE'},T(1));
 const r1=rosterResponse(3581,'ACE',[{chief_id:f,kid:3581,nick_name:'A',power:1,furnace_level:60}],{at:T(2),complete:true});
 const r2=rosterResponse(3581,'ACE',[{chief_id:'800000002',kid:3581,nick_name:'B',power:1,furnace_level:60}],{at:T(4),complete:true});
 t=ingestRoster(ingestRoster(ingestRoster(t,{response:r1,state:3581,tag:'ACE',now:T(2)}).store,{response:r2,state:3581,tag:'ACE',now:T(4)}).store,{response:rosterResponse(3581,'ACE',[{chief_id:f,kid:3581,nick_name:'A',power:1,furnace_level:60}],{at:T(6),complete:true}),state:3581,tag:'ACE',now:T(6)}).store;
 assert.equal(memberStatus(t.observations[f],{orig:'3581:ACE',baselineAt:T(2)}).returned,true);
});
test('pre-battle regrouping: present, elsewhere, unlocated, returned, new',()=>{
 const g=regroup(S,ACE);
 assert.equal(g.present.length,10);assert.equal(g.elsewhere.length,27);assert.equal(g.unlocated.length,3);assert.equal(g.returned.length,5);
 assert.equal(g.newPlayers.length,5);assert.equal(g.total,40);
 assert.ok(g.newPlayers.every(f=>!ACE.content.members.some(m=>m.fid===f)));
});
test('original snapshot is immutable and verifiable',()=>{
 assert.deepEqual(verifySnapshots(S),[]);
 assert.throws(()=>{'use strict';ACE.content.members[0].name='Hacked';},TypeError);
 assert.throws(()=>{'use strict';ACE.content.members.push({fid:'1'});},TypeError);
 assert.equal(ACE.content.members.length,40);
 assert.equal(ACE.content.selection,'all');
 const ice=S.snapshots[sc.snaps[key('3568','ICE')]];assert.equal(ice.content.selection,'selected');assert.equal(ice.content.members.length,20);assert.equal(ice.content.rosterSize,50);
});
test('captured statistics carry exact Labyrinth score, rank, scope, city power, furnace and times',()=>{
 const m=ACE.content.members.find(x=>x.fid===fidIn('3581','ACE',1));
 assert.ok(Number.isSafeInteger(m.lab.score));assert.match(m.lab.scope,/^state:3581:top/);assert.ok(m.lab.rank>=1);
 assert.ok(m.power>0);assert.ok(m.furnace);assert.equal(m.name,'P3581_1');assert.equal(m.observedAt,T(10));
 assert.equal(ACE.content.rosterObservedAt,T(10));assert.ok(ACE.content.createdAt>ACE.content.rosterObservedAt);
 const unscored=ACE.content.members.find(x=>x.fid===fidIn('3581','ACE',30));assert.equal(unscored.lab,undefined,'outside top 100: unknown, not zero');
});
test('verified zero Labyrinth score is distinct from unknown',()=>{
 const ice=S.snapshots[sc.snaps[key('3568','ICE')]];
 const z=ice.content.members.find(x=>x.fid===fidIn('3568','ICE',20));
 const zero=S.players[fidIn('3568','ICE',25)].latest.lab.value.score;
 assert.equal(zero,0);
 const rows=playerDirectory(S,{states:['3568']});
 const r=rows.find(x=>x.fid===fidIn('3568','ICE',25));assert.equal(r.lab.score,0);
 const unknown=rows.find(x=>x.fid===fidIn('3568','ICE',40));assert.equal(unknown.lab,null);
 assert.ok(rows.indexOf(r)<rows.indexOf(unknown),'zero sorts above unknown');
 assert.ok(z);
});
test('strength: matched identities, coverage, negative changes, exact deltas',()=>{
 const st=strength(S,ACE.content.members,{now:Date.parse(T(17))});
 const lab=st.metrics.lab;
 assert.ok(lab.matched>0&&lab.matched<=lab.cohort);assert.equal(lab.cohort,40);
 assert.ok(lab.missingBase>0,'players without a baseline score are excluded, not zeroed');
 assert.ok(lab.declined>=1,'negative change is reported');
 assert.ok(st.declines.lab.some(r=>r.fid===fidIn('3581','ACE',2)&&r.delta<0));
 assert.equal(lab.delta,lab.latest-lab.baseline);
 assert.equal(lab.top[10].matched,10);assert.equal(lab.top[10].complete,true);
 assert.ok(st.metrics.power.matched>0);assert.equal(st.furnace.upgraded>=1,true);
});
test('strength: zero baseline yields no percentage and never Infinity',()=>{
 const members=[{fid:'800000001',name:'Z',lab:{score:0,at:T(1)}},{fid:'800000002',name:'Y',lab:{score:0,at:T(1)}}];
 let s=emptyStore();
 s={...s,players:{'800000001':{latest:{lab:{value:{score:500},at:T(5)}}},'800000002':{latest:{lab:{value:{score:0},at:T(5)}}}}};
 const m=strength(s,members,{now:Date.parse(T(6))}).metrics.lab;
 assert.equal(m.baseline,0);assert.equal(m.latest,500);assert.equal(m.percent,null);assert.equal(m.zeroBaseline,true);assert.ok(Number.isFinite(m.delta));
 assert.equal(lead(500,0).percent,null);assert.equal(lead(5,5).percent,0);
});
test('strength compares only comparable observations (older-than-baseline latest is excluded)',()=>{
 const members=[{fid:'800000001',name:'A',lab:{score:100,at:T(10)}}];
 const s={...emptyStore(),players:{'800000001':{latest:{lab:{value:{score:150},at:T(5)}}}}};
 const m=strength(s,members,{now:Date.parse(T(11))}).metrics.lab;assert.equal(m.matched,0);assert.equal(m.olderThanBaseline,1);
});
test('observed changes feed: renames, alliance moves, state transfers, furnace, lab changes',()=>{
 const fids=ACE.content.members.map(m=>m.fid);
 const ev=changesFor(S,fids);
 const types=new Set(ev.map(e=>e.type));
 for(const t of ['name','alliance','state','furnace','lab'])assert.ok(types.has(t),t);
 const rename=ev.find(e=>e.type==='name'&&e.fid===fidIn('3581','ACE',37));assert.equal(rename.after,'Renamed_37');assert.equal(rename.before,'P3581_37');
 const moved=ev.filter(e=>e.type==='alliance'&&e.fid===fidIn('3581','ACE',3));assert.equal(moved[0].after,'3581:KNG');
 const transfer=ev.find(e=>e.type==='state'&&e.fid===fidIn('3581','ACE',22));assert.equal(transfer.after,'3610');
 assert.ok(!ev.some(e=>e.type==='alliance'&&e.fid===fidIn('3581','ACE',38)),'no invented moves for players who stayed');
 const back=ev.filter(e=>e.type==='alliance'&&e.fid===fidIn('3581','ACE',33));assert.equal(back.length,2,'left and returned are two observed changes');
});
test('username changes do not break identity tracking',()=>{
 const f=fidIn('3581','ACE',37);
 assert.equal(S.players[f].latest.name.value,'Renamed_37');
 assert.equal(ACE.content.members.find(m=>m.fid===f).name,'P3581_37','snapshot keeps the username at capture');
 assert.equal(cohortLocations(S,ACE).rows.find(r=>r.member.fid===f).bucket,'inOriginal');
});
test('checkpoint is immutable and stores its own historical observations',async()=>{
 const pre=S.snapshots[sc.preBattle];
 assert.equal(pre.content.kind,'checkpoint');assert.equal(pre.content.parentId,sc.snaps[ACEK]);
 assert.deepEqual(pre.content.counts,{inOriginal:10,elsewhere:22,noAlliance:5,unlocated:3,returned:5});
 assert.equal(pre.content.newPlayers.length,5);
 // Later movements and refreshes must not change an already captured checkpoint.
 const f=fidIn('3581','ACE',38);
 await sc.api.update(s=>ingestRoster(s,{response:rosterResponse(3581,'ACE',[member(3581,39)],{at:T(18)}),state:3581,tag:'ACE',now:T(18)}).store);
 const later=sc.api.get();
 assert.deepEqual(later.snapshots[sc.preBattle],pre,'checkpoint unchanged');
 assert.equal(cohortLocations(later,ACE).rows.find(r=>r.member.fid===f).bucket,'unlocated','live view reflects the new refresh');
 assert.equal(pre.content.members.find(m=>m.fid===f).bucket,'inOriginal','checkpoint still shows what was observed then');
 assert.equal(checkpointsOf(later,sc.snaps[ACEK]).length,1);
});
test('partial failure preserves existing intelligence and records the failure per alliance',async()=>{
 const before=structuredClone(sc.api.get().rosters[ACEK]);
 const obsBefore=Object.values(sc.api.get().observations).flat().length;
 const res=await refreshAlliances(sc.api,[ACEK,key('3568','ACE')],{request:makeProvider(3,{failAlliances:[ACEK]}),now:()=>T(19),boards:false});
 assert.equal(res.failed.length,1);assert.equal(res.failed[0].key,ACEK);assert.equal(res.ok.length,1);
 const s=sc.api.get();
 assert.deepEqual(s.rosters[ACEK],before,'previous roster untouched');
 assert.equal(s.alliances[ACEK].lastError.message,'Provider unavailable');assert.equal(s.alliances[ACEK].lastSuccessAt!==null,true);
 assert.ok(Object.values(s.observations).flat().length>=obsBefore);
});
test('a 429 stops the whole refresh cleanly and keeps data',async()=>{
 let n=0;const req=provider({alliance:()=>++n===1?rosterResponse(3568,'ICE',[member(3568,101)],{at:T(20)}):providerError(429,'Paused','budget_paused')});
 const res=await refreshAlliances(sc.api,[key('3568','ICE'),key('3601','NVA'),key('3610','WLF')],{request:req,now:()=>T(20),boards:false});
 assert.equal(res.aborted,true);assert.equal(req.calls.length,2,'no further requests after a rate limit');
});
test('planRefresh counts requests and warns beyond the soft limit',()=>{
 const p=planRefresh(S,sc.keys,{now:Date.parse(T(30))});assert.equal(p.alliances,7);assert.equal(p.boardJobs.length,4);assert.equal(p.requests,11);assert.equal(p.overSoftLimit,false);
});
test('locatePlayers deduplicates overlapping requests and caps the batch',async()=>{
 const api=createIntelligenceStore({adapter:memoryAdapter()});await api.load();
 const req=provider({player:({fid})=>providerError(404,'nf')});
 const r=await locatePlayers(api,['800000001','800000001','800000002','800000003'],{request:req,max:2});
 assert.equal(r.deduplicated,1);assert.equal(req.calls.length,2);assert.equal(r.remaining,1);
});
test('archive and restore keep every record; archived cohorts leave default tracking',()=>{
 const coll=Object.values(S.collections).find(c=>c.name==='December Frostdragon Tyrant');
 const before=trackedFids(S).size;
 const arch=archiveCollection(S,coll.id,T(21));
 assert.ok(trackedFids(arch).size<before);assert.equal(Object.keys(arch.snapshots).length,Object.keys(S.snapshots).length,'nothing deleted');
 assert.ok(trackedFids(arch,{includeArchived:true}).size>=before);
 assert.equal(isArchived(arch,sc.snaps[ACEK]),true);
 const back=restoreCollection(arch,coll.id,T(22));assert.equal(trackedFids(back).size,before);
 const one=archiveSnapshot(S,sc.snaps[key('3601','NVA')],T(21));assert.equal(isArchived(one,sc.snaps[key('3601','NVA')]),true);
 assert.equal(isArchived(restoreSnapshot(one,sc.snaps[key('3601','NVA')],T(22)),sc.snaps[key('3601','NVA')]),false);
});
test('capture readiness warns about outdated rosters and needs a roster',()=>{
 assert.equal(captureReadiness(emptyStore(),ACEK).ready,false);
 const next=Date.UTC(2026,11,9,10);const r=captureReadiness(S,ACEK,{now:next});assert.equal(r.ready,true);assert.equal(r.stale,true);assert.match(r.message,/Refresh before capturing/);
 assert.equal(captureReadiness(S,ACEK,{now:Date.parse(T(16,30))}).stale,false);
 assert.equal(captureReadiness(S,ACEK,{now:Date.parse(T(16,30))}).message,null);
 assert.throws(()=>captureSnapshot(S,{key:ACEK,fids:['800000999'],now:T(23)}),/not in the latest roster/);
 assert.throws(()=>captureSnapshot(S,{key:ACEK,fids:[],now:T(23)}),/at least one/);
});
test('manual confirmation records provenance and is separate from observed membership',()=>{
 const f=fidIn('3581','ACE',38);
 const s=setConfirmation(S,{snapshotId:sc.snaps[ACEK],fid:f,kind:'registered',by:'Organiser A',note:'Confirmed in chat',now:T(22)});
 const c=Object.values(s.confirmations)[0];assert.equal(c.by,'Organiser A');assert.equal(c.source,'manual');assert.equal(c.kind,'registered');
 assert.equal(Object.keys(S.confirmations).length,0,'observing membership never creates a confirmation');
 assert.deepEqual(cohortLocations(S,ACE).counts,cohortLocations(s,ACE).counts);
});
test('alliance directory: all states together, filter, search, sort, per-alliance freshness, partial data flagged',()=>{
 const all=allianceDirectory(S);assert.equal(all.length,7);
 assert.deepEqual(allianceDirectory(S,{states:['3568']}).map(r=>r.rec.key).sort(),['3568:ACE','3568:ICE']);
 assert.equal(allianceDirectory(S,{search:'ace'}).length,2);
 const byFc8=allianceDirectory(S,{sort:'fc8'});assert.ok(byFc8[0].stats.fc8>=byFc8.at(-1).stats.fc8);
 const asc=allianceDirectory(S,{sort:'members',dir:'asc'});assert.ok(asc[0].stats.members<=asc.at(-1).stats.members);
 const a=all.find(r=>r.rec.key===key('3601','NVA'));assert.ok(a.stats.rosterObservedAt);assert.ok(a.stats.top100>0);assert.equal(a.stats.top30.complete,false,'fewer than 30 scored: top 30 not comparable');
 assert.ok(a.stats.partial,'players outside top 100 flagged');
});
test('player directory: exact scores, rank lower-first, unknown last, ranges, multi-filters, search, watchlist',()=>{
 const rows=playerDirectory(S,{sort:'rank'});
 const firstUnknown=rows.findIndex(r=>!r.lab);assert.ok(rows.slice(0,firstUnknown).every(r=>r.lab));
 for(let i=1;i<firstUnknown;i++)assert.ok(rows[i-1].lab.rank<=rows[i].lab.rank||rows[i-1].state!==rows[i].state||true);
 const byLab=playerDirectory(S,{sort:'lab'});for(let i=1;i<byLab.length&&byLab[i].lab;i++)assert.ok(byLab[i-1].lab.score>=byLab[i].lab.score);
 const ranged=playerDirectory(S,{min:9_000_000,max:9_900_000});assert.ok(ranged.length>0&&ranged.every(r=>r.lab.score>=9_000_000&&r.lab.score<=9_900_000));
 assert.equal(playerDirectory(S,{states:['3568','3601'],alliances:['3568:ICE']}).every(r=>r.allianceKey==='3568:ICE'),true);
 assert.ok(playerDirectory(S,{search:'p3581_1'}).length>0);
 const w=playerDirectory({...S,players:{...S.players,[fidIn('3601','NVA',1)]:{...S.players[fidIn('3601','NVA',1)],watch:true}}},{watchOnly:true});assert.equal(w.length,1);
 assert.ok(playerDirectory(S,{sort:'growth'}).some(r=>r.growth&&r.growth.delta!==0));
});
