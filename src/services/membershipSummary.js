import {nextRefreshAt} from './automaticMembershipPolicy.js';
import {MEMBERSHIP_STALE_AFTER_MS,validPlayerFid,verifiedMembershipTime} from './rosterViewService.js';

export function membershipScheduleSummary(players,now=Date.now()){
  const active=players.filter(player=>player.membershipStatus!=='transferred_out');
  const tags=[...new Set(active.map(player=>player.allianceTag).filter(tag=>/^[A-Za-z0-9_]{1,16}$/.test(tag??'')))];
  const ids=new Map();
  for(const player of active){
    const fid=String(player.fid??'').trim();
    if(validPlayerFid(fid))ids.set(fid,(ids.get(fid)??0)+1);
  }
  const summary={stale:0,overdue:0,withinSchedule:0,needsReview:0};
  for(const player of active){
    const verified=verifiedMembershipTime(player,now);
    if(verified!==null&&Date.parse(verified)>=now-MEMBERSHIP_STALE_AFTER_MS)continue;
    summary.stale++;
    const due=nextRefreshAt(verified===null?{...player,membershipLastSuccessfulAt:null}:player,now,tags);
    const fid=String(player.fid??'').trim();
    if(ids.get(fid)!==1 || due===null)summary.needsReview++;
    else if(due>now)summary.withinSchedule++;
    else summary.overdue++;
  }
  return summary;
}

/** API-backed membership summary. Never label historical rows as current. */
export function membershipSummary(players, tag) {
  const relevant=players.filter(p=>String(p.allianceTag||'').toUpperCase()===String(tag||'').toUpperCase());
  const confirmed=relevant.filter(p=>p.membershipStatus==='confirmed');
  const unverified=relevant.filter(p=>p.membershipStatus!=='confirmed' && p.membershipStatus!=='not_in_roster');
  const absent=relevant.filter(p=>p.membershipStatus==='not_in_roster');
  const dates=confirmed.map(p=>Date.parse(p.membershipCheckedAt)).filter(Number.isFinite);
  return {
    confirmed:confirmed.length,
    unverified:unverified.length,
    absent:absent.length,
    snapshotTotal:relevant.length,
    verifiedAt:dates.length?new Date(Math.min(...dates)).toISOString():null,
    isComplete:unverified.length===0 && confirmed.length+absent.length===relevant.length && relevant.length>0,
  };
}
