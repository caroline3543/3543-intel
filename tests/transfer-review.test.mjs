import test from 'node:test';
import assert from 'node:assert/strict';
import {record3573Location,membershipReviewReasons,eligibleFor3573Allocation} from '../src/services/rosterViewService.js';
import {verifiedPlayerLocation} from '../src/services/verifiedPlayerLocation.js';

const now=Date.parse('2026-12-14T07:00:00Z');
const player={id:1,fid:'12345',membershipStatus:'active',allianceTag:'HOT',notes:'Keep'};
const lookup=(kid=3739,extra={})=>verifiedPlayerLocation({fresh:true,player:{
  chief_id:player.fid,kid,alliance:{abbr:'ABC'},cached_at:new Date(now).toISOString(),...extra
}},player.fid,now);
const record=(p,location)=>record3573Location([p],1,location,now)[0];

test('a verified foreign state archives the same identity and preserves history',()=>{
  for(const allianceTag of ['ARC','HOT','BAD','WAR','LUN','']){
    const moved=record({...player,allianceTag},lookup());
    assert.equal(moved.transferDestinationState,'3739');
    assert.equal(moved.lastKnownAlliance,allianceTag);
    assert.equal(moved.notes,'Keep');
    assert.equal(moved.id,1);
    assert.equal(eligibleFor3573Allocation(moved),false);
    assert.equal(membershipReviewReasons([moved],now).size,0);
    assert.throws(()=>record(moved,lookup()));
    const returned=record3573Location([moved],1,{...lookup(3573),at:new Date(now+1000).toISOString()},now+1000)[0];
    assert.equal(returned.transferDestinationState,null);
    assert.ok(eligibleFor3573Allocation(returned));
  }
});
test('a change within 3573 or no alliance keeps the player active',()=>{
  for(const alliance of [null,{abbr:'ARC'}]){
    const next=record(player,lookup(3573,{alliance}));
    assert.ok(eligibleFor3573Allocation(next));
    assert.equal(membershipReviewReasons([next],now).size,0);
  }
});
test('unknown, missing and overdue locations stay reviewable',()=>{
  const rows=Array.from({length:45},(_,i)=>({...player,id:i,fid:String(10000+i),
    membershipLastSuccessfulAt:i%2?new Date(now-73*3600000).toISOString():null}));
  assert.equal(membershipReviewReasons(rows,now).size,45);
  assert.equal(membershipReviewReasons([{...player,membershipStatus:'not_in_roster',membershipLastSuccessfulAt:new Date(now).toISOString()}],now).size,1);
});
test('reject ambiguous, stale, duplicate and superseded evidence',()=>{
  for(const extra of [{fid:'67890'},{alliance:{kid:3573,abbr:'ARC'}},{cached_at:new Date(now-3700000).toISOString()}])
    assert.throws(()=>lookup(3739,extra));
  assert.throws(()=>record3573Location([player,{...player,id:2}],1,lookup(),now));
  assert.throws(()=>record({...player,manualMembershipAt:new Date(now).toISOString()},lookup()));
  assert.throws(()=>record(player,{...lookup(),fresh:false}));
  assert.throws(()=>record({...player,fid:'67890'},lookup()));
});
