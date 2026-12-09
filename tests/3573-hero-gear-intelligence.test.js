import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyStore} from '../roster-site/src/intelligence/model.js';
import {ingestPlayerGear,gearOf} from '../roster-site/src/intelligence/gear.js';
import {mergeStores} from '../roster-site/src/intelligence/merge.js';
import {exportJson} from '../roster-site/src/intelligence/portable.js';
import {setTroopTier} from '../roster-site/src/intelligence/manual.js';
import {T,playerFid} from './helpers/intelligenceFixture.js';

const F=playerFid(3581,3);
const hero=(id,enh=80)=>({id,level:80,position:1,gear:[{slot:'Goggles',troop_label:'Infantry',enhancement_level:enh,refine_level:5}]});
const resp=({fid=F,kid=3581,heroes=[hero(50012)],at=T(10),cached,omit=false}={})=>({retrieved_at:at,data:{ok:true,chief_id:fid,...(cached?{cached_at:cached}:{}),player:{chief_id:fid,fid,kid,nick_name:'Target'},...(omit?{}:{heroes})}});

test('gear is stored with its retrieval and observation times',()=>{
 const r=ingestPlayerGear(emptyStore(),{response:resp({cached:T(9)}),state:3581,fid:F,now:T(10)});
 assert.equal(r.outcome,'updated');
 const g=gearOf(r.store,F);
 assert.equal(g.heroes.length,1);assert.equal(g.retrievedAt,T(10));assert.equal(g.observedAt,T(9));
});
test('a cached response that is not newer does not advance the observation time',()=>{
 let r=ingestPlayerGear(emptyStore(),{response:resp({cached:T(9),at:T(10)}),state:3581,fid:F});
 r=ingestPlayerGear(r.store,{response:resp({cached:T(9),at:T(12)}),state:3581,fid:F});
 assert.equal(r.outcome,'cached');
 assert.equal(gearOf(r.store,F).observedAt,T(9));
});
test('an older cache never replaces a newer observation',()=>{
 let r=ingestPlayerGear(emptyStore(),{response:resp({cached:T(9),heroes:[hero(50012,90)]}),state:3581,fid:F});
 r=ingestPlayerGear(r.store,{response:resp({cached:T(8),at:T(11),heroes:[hero(50012,10)]}),state:3581,fid:F});
 assert.equal(r.outcome,'cached');
 assert.equal(gearOf(r.store,F).heroes[0].gear[0].enhancement_level,90);
});
test('a newer observation replaces current gear and keeps the earlier one in history',()=>{
 let r=ingestPlayerGear(emptyStore(),{response:resp({cached:T(8),heroes:[hero(50012,70)]}),state:3581,fid:F});
 r=ingestPlayerGear(r.store,{response:resp({cached:T(9),at:T(11),heroes:[hero(50012,95)]}),state:3581,fid:F});
 assert.equal(r.outcome,'updated');
 assert.equal(gearOf(r.store,F).observedAt,T(9));
 assert.equal(r.store.players[F].gear.history.length,1);
 assert.equal(r.store.players[F].gear.history[0].heroes[0].gear[0].enhancement_level,70);
});
test('without a source observation time, unchanged content is reported as cached, changed as updated',()=>{
 let r=ingestPlayerGear(emptyStore(),{response:resp({}),state:3581,fid:F});
 assert.equal(gearOf(r.store,F).observedAt,null,'observation time is not invented');
 r=ingestPlayerGear(r.store,{response:resp({at:T(11)}),state:3581,fid:F});assert.equal(r.outcome,'cached');
 r=ingestPlayerGear(r.store,{response:resp({at:T(12),heroes:[hero(50012,99)]}),state:3581,fid:F});assert.equal(r.outcome,'updated');
});
test('a response without hero information keeps the previous gear and says so',()=>{
 let r=ingestPlayerGear(emptyStore(),{response:resp({cached:T(9)}),state:3581,fid:F});
 const kept=ingestPlayerGear(r.store,{response:resp({omit:true,at:T(12)}),state:3581,fid:F});
 assert.equal(gearOf(kept.store,F).heroes.length,1);
 const none=ingestPlayerGear(emptyStore(),{response:resp({heroes:[]}),state:3581,fid:F});
 assert.equal(none.outcome,'empty');
});
test('a different player or state is rejected and nothing changes',()=>{
 assert.throws(()=>ingestPlayerGear(emptyStore(),{response:resp({fid:playerFid(3581,4)}),state:3581,fid:F}),/different or missing chief ID/);
 assert.throws(()=>ingestPlayerGear(emptyStore(),{response:resp({kid:3568}),state:3581,fid:F}),/different state/);
 assert.throws(()=>ingestPlayerGear(emptyStore(),{response:resp(),state:3581,fid:'abc'}),/Invalid player ID/);
});
test('gear from two devices merges to the newer observation and keeps both in history',()=>{
 const a=ingestPlayerGear(emptyStore(),{response:resp({cached:T(8),heroes:[hero(50012,70)]}),state:3581,fid:F}).store;
 const b=ingestPlayerGear(emptyStore(),{response:resp({cached:T(9),at:T(11),heroes:[hero(50012,95)]}),state:3581,fid:F}).store;
 const m=mergeStores(a,b);const merged=m.store||m;
 assert.equal(gearOf(merged,F).observedAt,T(9));
 assert.equal(merged.players[F].gear.history.length,1);
});
test('gear is exported with the player and coexists with manual troop tiers',()=>{
 let s=ingestPlayerGear(emptyStore(),{response:resp({cached:T(9)}),state:3581,fid:F}).store;
 s=setTroopTier(s,F,'infantry','FC6',T(10));
 assert.equal(gearOf(s,F).heroes.length,1);assert.equal(s.players[F].manual.troops.infantry,'FC6');
 const out=exportJson(s,{now:T(11)});
 assert.equal(JSON.stringify(out).includes('"gear"'),true,'gear travels with the player in the versioned export');
});
