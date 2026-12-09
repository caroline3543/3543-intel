import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyStore} from '../roster-site/src/intelligence/model.js';
import {allianceKey,furnaceRank,hash,known,exactNumber} from '../roster-site/src/intelligence/core.js';
import {makeObservation,appendObservations,deriveLatest} from '../roster-site/src/intelligence/observations.js';
import {trackAlliance,ingestRoster,ingestBoard,ingestPlayerLookup} from '../roster-site/src/intelligence/ingest.js';
import {T,member,rosterResponse,boardResponse,playerResponse,playerFid} from './helpers/intelligenceFixture.js';

test('alliance identity is scoped to state: same tag in two states is two alliances',()=>{
 assert.equal(allianceKey(3581,'ace'),'3581:ACE');
 assert.notEqual(allianceKey(3581,'ACE'),allianceKey(3568,'ACE'));
 assert.equal(allianceKey(0,'ACE'),null);assert.equal(allianceKey(3581,' '),null);
});
test('unknown is never zero; zero is a verified value',()=>{
 for(const v of [null,undefined,'','abc',-1])assert.equal(known(v),false);
 assert.equal(known(0),true);
 assert.equal(exactNumber(null),'Unknown');assert.equal(exactNumber(0),'0');assert.equal(exactNumber(10428476),'10,428,476');
 const o=makeObservation({fid:'800001001',kind:'roster',observedAt:T(1),power:0,labScore:null});
 assert.equal(o.power,0);assert.equal('labScore' in o,false);
});
test('exact Labyrinth scores must be whole numbers',()=>{
 assert.equal(makeObservation({fid:'800001001',kind:'lab',observedAt:T(1),labScore:10428476.5}).labScore,undefined);
 assert.equal(makeObservation({fid:'800001001',kind:'lab',observedAt:T(1),labScore:10428476}).labScore,10428476);
});
test('furnace ordering handles F levels and FC tiers',()=>{
 assert.ok(furnaceRank('FC8')>furnaceRank('FC1'));assert.ok(furnaceRank('FC1')>furnaceRank('F30'));assert.equal(furnaceRank('x'),null);
});
test('hash is deterministic regardless of key order',()=>{assert.equal(hash({a:1,b:[2,{c:3}]}),hash({b:[2,{c:3}],a:1}));assert.notEqual(hash({a:1}),hash({a:2}));});
test('duplicate imports of the same provider capture are idempotent',()=>{
 let s=trackAlliance(emptyStore(),{state:3581,tag:'ACE'},T(9));
 const r=rosterResponse(3581,'ACE',[member(3581,1,{cachedAt:T(8)}),member(3581,2,{cachedAt:T(8)})]);
 s=ingestRoster(s,{response:r,state:3581,tag:'ACE',now:T(10)}).store;
 const once=Object.values(s.observations).flat().length;
 s=ingestRoster(s,{response:r,state:3581,tag:'ACE',now:T(10)}).store;
 assert.equal(Object.values(s.observations).flat().length,once,'re-importing the same response adds nothing');
 // A later retrieval of the SAME provider cache (same observed time, same values) is also a no-op.
 s=ingestRoster(s,{response:{...r,retrieved_at:T(12)},state:3581,tag:'ACE',now:T(12)}).store;
 assert.equal(Object.values(s.observations).flat().length,once);
 assert.equal(s.observations[playerFid(3581,1)][0].retrievedAt,T(10),'first retrieval time kept');
});
test('an older cache arriving later never replaces a newer observation',()=>{
 let s=emptyStore();
 s=appendObservations(s,[{fid:'800001001',kind:'roster',observedAt:T(12),name:'New',power:900,state:'3581',allianceKey:'3581:ACE'}]).store;
 s=appendObservations(s,[{fid:'800001001',kind:'roster',observedAt:T(6),name:'Old',power:100,state:'3581',allianceKey:'3581:ACE'}]).store;
 const l=s.players['800001001'].latest;
 assert.equal(l.name.value,'New');assert.equal(l.power.value,900);
 assert.equal(s.observations['800001001'].length,2,'history keeps both');
});
test('a roster from another state is rejected whole and changes nothing',()=>{
 const s=trackAlliance(emptyStore(),{state:3581,tag:'ACE'},T(9));
 const bad=rosterResponse(3581,'ACE',[member(3581,1),member(3568,2)]);
 assert.throws(()=>ingestRoster(s,{response:bad,state:3581,tag:'ACE'}),/another state|different state/i);
 assert.deepEqual(Object.keys(s.observations),[]);
});
test('Labyrinth board: exact score, state-scoped rank, unknown for players outside top 100',()=>{
 let s=trackAlliance(emptyStore(),{state:3581,tag:'ACE'},T(9));
 s=ingestRoster(s,{response:rosterResponse(3581,'ACE',[member(3581,1),member(3581,2)]),state:3581,tag:'ACE',now:T(10)}).store;
 s=ingestBoard(s,{response:boardResponse(3581,[{fid:playerFid(3581,1),tag:'ACE',score:10428476,rank:7}]),state:3581,board:'labyrinth',now:T(10)}).store;
 const a=s.players[playerFid(3581,1)].latest.lab.value,b=s.players[playerFid(3581,2)].latest.lab;
 assert.equal(a.score,10428476);assert.equal(a.rank,7);assert.match(a.scope,/^state:3581:top/);
 assert.equal(b,null,'not in the board: unknown, NOT zero');
});
test('a board row with a non-integer score is skipped and counted, not zeroed',()=>{
 let s=emptyStore();
 const r=ingestBoard(s,{response:boardResponse(3581,[{fid:playerFid(3581,1),score:'12.5'},{fid:playerFid(3581,2),score:500}]),state:3581,board:'labyrinth'});
 assert.equal(r.invalid,1);assert.equal(r.store.players[playerFid(3581,1)],undefined);
});
test('player lookup: explicit no-alliance vs missing alliance field vs located',()=>{
 let s=emptyStore();const f=playerFid(3568,5);
 let r=ingestPlayerLookup(s,{response:playerResponse(f,3568,null),fid:f});
 assert.equal(r.location.status,'none');
 r=ingestPlayerLookup(s,{response:playerResponse(f,3568,undefined),fid:f});
 assert.equal(r.location,null,'missing field is not evidence of "no alliance"');
 r=ingestPlayerLookup(s,{response:playerResponse(f,3568,'KNG'),fid:f});
 assert.equal(r.location.allianceKey,'3568:KNG');
});
test('a lookup that answers for a different player is rejected',()=>{
 const f=playerFid(3568,5);
 assert.throws(()=>ingestPlayerLookup(emptyStore(),{response:playerResponse(playerFid(3568,6),3568,'KNG'),fid:f}),/different player/);
});
test('derived latest keeps per-field observation times',()=>{
 const l=deriveLatest([makeObservation({fid:'800001001',kind:'roster',observedAt:T(5),power:10,name:'A'}),makeObservation({fid:'800001001',kind:'lab',observedAt:T(2),labScore:77,labRank:3})]);
 assert.equal(l.power.at,T(5));assert.equal(l.lab.at,T(2));
});
