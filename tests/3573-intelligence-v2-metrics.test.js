import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyStore} from '../roster-site/src/intelligence/model.js';
import {trackAlliance,ingestRoster,ingestBoard} from '../roster-site/src/intelligence/ingest.js';
import {setTroopTier,setTroopTiers} from '../roster-site/src/intelligence/manual.js';
import {allianceStats,allianceDirectory,metricFids,playerDirectory,tierInfo,ALLIANCE_SORT_LABELS} from '../roster-site/src/intelligence/directory.js';
import {T,member,rosterResponse,boardResponse,playerFid} from './helpers/intelligenceFixture.js';

const base=()=>{
 let s=trackAlliance(emptyStore(),{state:3581,tag:'ACE'},T(9));
 s=ingestRoster(s,{response:rosterResponse(3581,'ACE',Array.from({length:6},(_,i)=>member(3581,i,{furnace:i<4?'FC8':'FC5'})),{at:T(10)}),state:3581,tag:'ACE',now:T(10)}).store;
 return s;
};
const rec=s=>s.alliances['3581:ACE'];

test('Known Helios counts unique members, not troop types; unknown tier is not non-Helios',()=>{
 assert.deepEqual(tierInfo(null),{known:false,helios:false});
 assert.deepEqual(tierInfo({infantry:'Helios FC8',lancer:'Helios FC8',marksman:'Helios FC7'}),{known:true,helios:true});
 let s=base();
 assert.equal(allianceStats(s,rec(s)).helios,null,'no tiers recorded at all is Unknown, not 0');
 s=setTroopTiers(s,playerFid(3581,0),{infantry:'Helios FC8',lancer:'Helios FC8',marksman:'Helios FC8'},T(11));
 s=setTroopTier(s,playerFid(3581,1),'infantry','Helios FC5',T(11));
 s=setTroopTier(s,playerFid(3581,2),'infantry','FC8',T(11));
 const stats=allianceStats(s,rec(s));
 assert.equal(stats.helios,2,'two members, six Helios troop types');
 assert.equal(stats.tiersKnown,3);assert.equal(stats.heliosLowerBound,true);
});
test('a confirmed zero is zero only when tiers are known',()=>{
 let s=setTroopTier(base(),playerFid(3581,2),'infantry','FC8',T(11));
 assert.equal(allianceStats(s,rec(s)).helios,0);
});
test('FC8 members and Top 100 Lab keep their verified definitions; Top 30 is retained',()=>{
 let s=base();
 assert.equal(allianceStats(s,rec(s)).fc8,4);
 assert.equal(allianceStats(s,rec(s)).top100,null,'no ranking retrieved is Unknown');
 const rows=Array.from({length:3},(_,i)=>({fid:playerFid(3581,i),name:'P'+i,tag:'ACE',score:9_000_000-i}));
 s=ingestBoard(s,{response:boardResponse(3581,rows,{at:T(10),cachedAt:T(10)}),state:3581,board:'labyrinth',now:T(10)}).store;
 const stats=allianceStats(s,rec(s));
 assert.equal(stats.top100,3);assert.equal(stats.top30.count,3);assert.equal(stats.top30.complete,false);
});
test('metric players are exactly the members behind each number',()=>{
 let s=setTroopTier(base(),playerFid(3581,1),'lancer','Helios FC6',T(11));
 assert.equal(metricFids(s,rec(s),'fc8').size,allianceStats(s,rec(s)).fc8);
 assert.deepEqual([...metricFids(s,rec(s),'helios')],[playerFid(3581,1)]);
 const rows=playerDirectory(s,{fids:metricFids(s,rec(s),'helios')});
 assert.deepEqual(rows.map(r=>r.fid),[playerFid(3581,1)]);
});
test('sorting puts unknown last in either direction; sort options use the approved labels',()=>{
 let s=base();
 s=trackAlliance(s,{state:3581,tag:'ZED'},T(9));
 s=setTroopTier(s,playerFid(3581,0),'infantry','Helios FC8',T(11));
 for(const dir of ['asc','desc']){
  const order=allianceDirectory(s,{sort:'helios',dir}).map(r=>r.rec.tag);
  assert.equal(order.at(-1),'ZED',dir+': alliance with no roster/tiers last');
 }
 const labels=Object.fromEntries(ALLIANCE_SORT_LABELS);
 assert.equal(labels.fc8,'FC8 members');assert.equal(labels.helios,'Known Helios');assert.equal(labels.top100,'Top 100 Lab');
});
