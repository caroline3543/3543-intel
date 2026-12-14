import {castleMark,castleMember,castleNorah,castleReadiness,castleTroops} from './castleJoiners.js';
import { allianceIdentityFields } from './allianceRankService.js';
import { playerSearchFields } from './playerNames.js';
import { normalizeName } from '../utils/normalize.js';
import { gameLanguageName } from './gameLanguageService.js';
export const EMPTY_FILTERS = { alliance:'', role:'', tier:'', infantry:'', lancer:'', marksman:'', hero:'', verified:false, language:'', review:false, norah:false, heliosAny:false, castleJoiners:false, castleAvailability:'' };
export const TIER_FILTERS = [
  ['helios-infantry','Helios infantry'], ['helios-lancer','Helios lancer'], ['helios-marksman','Helios marksman'],
  ['full-fc5','Full FC5'], ['full-fc6','Full FC6'], ['full-fc7','Full FC7'], ['full-fc8','Full FC8'],
];
export const TROOP_TYPE_FILTERS = [['T9','T9 or higher'],['T10','T10 or higher'],['T11','T11 or higher'],['FC5','FC5 or higher'],['FC6','FC6 or higher'],['FC7','FC7 or higher'],['FC8','FC8 or higher'],['Helios','Helios only']];
function troopRank(value){
 const v=String(value||'').toUpperCase();
 if(!v)return -1;
 if(v.includes('HELIOS'))return 29;
 const fc=v.match(/FC\s*([0-9]+)/);if(fc)return 20+Number(fc[1]);
 const t=v.match(/T\s*([0-9]+)/);if(t)return Number(t[1]);
 return -1;
}
function matchesTroopThreshold(value,required){
 if(!required)return true;
 if(required==='Helios')return String(value||'').toLowerCase().includes('helios');
 return troopRank(value)>=troopRank(required);
}
export function troopGaps(player) {
  return ['infantry','lancer','marksman'].filter(key => !player.troops?.[key]);
}
export function matchesRosterFilters(player, search, filters, castleRecords={}) {
  if((filters.heliosAny||filters.castleJoiners)&&!castleTroops(player).some(Boolean))return false;
  if(filters.castleJoiners&&(!castleMember(player)||player.blacklisted||player.roles?.includes('Rally Lead')))return false;
  if(filters.norah&&!castleNorah(player))return false;
  if(filters.castleAvailability&&castleReadiness(castleMark(castleRecords,player.id)).status!==filters.castleAvailability)return false;
  const query=normalizeName(search);
  if (query && !playerSearchFields(player).some(value => normalizeName(String(value??'')).includes(query))) return false;
  if (filters.alliance==='__no_alliance' ? Boolean(String(player.allianceTag||'').trim()) : filters.alliance && player.allianceTag!==filters.alliance) return false;
  const leader=player.roles?.includes('Rally Lead');
  if (filters.role==='joiner' ? leader || player.blacklisted : filters.role && !player.roles?.includes(filters.role)) return false;
  if (filters.language && gameLanguageName(player.gameLanguage)!==filters.language) return false;
  if (filters.hero && !(player.joinerHeroes||[]).some(hero=>hero.hero===filters.hero && hero.skillLevel>=5 && (!filters.verified || hero.verified === true))) return false;
  if (['infantry','lancer','marksman'].some(type=>!matchesTroopThreshold(player.troops?.[type],filters[type]))) return false;
  if (filters.review && !troopGaps(player).length && player.allianceTag && player.fid) return false;
  if (filters.tier?.startsWith('helios-') && !player.troops?.[filters.tier.slice(7)]?.startsWith('Helios')) return false;
  if (filters.tier==='full-fc5' && !['infantry','lancer','marksman'].every(key=>player.troops?.[key]==='FC5')) return false;
  const fullTier=filters.tier?.match(/^full-fc([678])$/)?.[1];
  if(fullTier && !['infantry','lancer','marksman'].every(key=>[`FC${fullTier}`,`Helios FC${fullTier}`].includes(player.troops?.[key])))return false;
  return true;
}
export function rosterFilterCount(filters) {
  return Object.entries(filters).filter(([key,value])=>Boolean(value) && (key!=='verified' || Boolean(filters.hero))).length;
}
export function latestRosterFetch(players) {
  const dates=players.map(p=>p.providerStats?.retrievedAt).filter(value=>Number.isFinite(Date.parse(value)));
  return dates.sort((a,b)=>Date.parse(b)-Date.parse(a))[0] || null;
}

export function membershipTimestamp(value) {
  const text = String(value ?? '');
  if (/^\d{10}(\.\d+)?$/.test(text)) return Number(text) * 1000;
  if (/^\d{13}(\.\d+)?$/.test(text)) return Number(text);
  return Date.parse(text);
}

export function verifiedMembershipTime(player, now = Date.now()) {
  const at = membershipTimestamp(player?.membershipLastSuccessfulAt);
  return Number.isFinite(at) && at <= now ? new Date(at).toISOString() : null;
}

export function membershipExceptions(players) {
  const counts = new Map();
  for (const player of players) {
    const fid = String(player.fid ?? '').trim();
    if (validPlayerFid(fid)) counts.set(fid, (counts.get(fid) ?? 0) + 1);
  }
  return new Map(players.flatMap(player => {
    if (player.membershipStatus === 'transferred_out') return [];
    const fid = String(player.fid ?? '').trim();
    const reason = !validPlayerFid(fid) ? 'Add a valid player ID' :
      counts.get(fid) > 1 ? 'Resolve duplicate player ID' :
      player.membershipStatus === 'transfer_review' ? 'Flagged by an organiser' : null;
    return reason ? [[player.id, reason]] : [];
  }));
}

/** Stale player API data is a review signal, never proof of transfer. */
export const MEMBERSHIP_STALE_AFTER_MS = 72 * 60 * 60 * 1000;

/**
 * A stale provider observation is not evidence of an alliance transfer.
 * Review acknowledgements and manual alliance edits never make old data fresh.
 * Missing timestamps are classified separately as unknown, but need review.
 */
export function membershipFreshness(player, now=Date.now()) {
  if (!player || player.membershipStatus === 'transferred_out') return 'excluded';
  const observedAt = Date.parse(player.membershipLastSuccessfulAt || player.membershipObservedAt || player.providerStats?.capturedAt || '');
  if (!Number.isFinite(observedAt) || observedAt > now) return 'unknown';
  return now - observedAt > MEMBERSHIP_STALE_AFTER_MS ? 'stale' : 'fresh';
}

export function suspectedTransferOut(player, now=Date.now()) {
  return ['stale', 'unknown'].includes(membershipFreshness(player, now));
}

/** Validate the immutable Whiteout player FID before an individual location lookup. */
export function validPlayerFid(value){return /^[1-9]\d{3,14}$/.test(String(value??'').trim());}

/** Archived players stay in the workspace but never enter current-state allocations. */
export function eligibleFor3573Allocation(player){return player?.membershipStatus!=='transferred_out';}

/** Archive an externally confirmed state transfer without erasing profile data. */
export function archiveStateTransfer(player,location,confirmedAt=new Date().toISOString()){
  if(!player||location?.status!=='verified'||!/^\d+$/.test(String(location.state))||String(location.state)==='3573')throw Error('A verified external state is required.');
  return {...player,membershipStatus:'transferred_out',lastKnownAlliance:player.allianceTag||player.lastKnownAlliance||'',transferDestinationState:String(location.state),transferDestinationAlliance:location.tag||'',membershipCheckedAt:location.at,transferredOutAt:confirmedAt,membershipReviewedAt:confirmedAt};
}

/** Reactivate an existing profile by immutable ID, retaining history and event records. */
export function restoreStateTransfer(player,location,confirmedAt=new Date().toISOString()){
  if(!player||location?.status!=='verified'||String(location.state)!=='3573')throw Error('A verified return to state 3573 is required.');
  const tag=String(location.tag||'').trim();
  const old=String(player.allianceTag||'').trim();
  const movement=old!==tag?{from:old,to:tag,at:location.at}:null;
  return {...player,membershipStatus:'active',allianceTag:tag,...allianceIdentityFields(player,tag,location.rank,location.allianceName),lastKnownAlliance:old||player.lastKnownAlliance||'',membershipCheckedAt:location.at,membershipReviewedAt:confirmedAt,transferDestinationState:null,transferDestinationAlliance:null,allianceHistory:movement?[...(player.allianceHistory||[]),movement].slice(-20):player.allianceHistory};
}

/** Manual classification only: preserve the prior main alliance and its movement history. */
export function moveReviewedPlayerToNoAlliance(player, reviewedAt=new Date().toISOString()) {
  if (!player || player.membershipStatus==='transferred_out') throw Error('Cannot reclassify an archived transfer.');
  const previous=String(player.allianceTag||'').trim();
  return {...player,allianceTag:'',...allianceIdentityFields(player,''),lastKnownAlliance:previous||player.lastKnownAlliance||'',membershipStatus:'active',membershipReviewedAt:reviewedAt,manualMembershipAt:reviewedAt,allianceHistory:previous?[...(player.allianceHistory||[]),{from:previous,to:'',at:reviewedAt,source:'manual-review'}].slice(-20):player.allianceHistory};
}

/** Manual alliance classification never updates provider observation freshness. */
export function reassignReviewedPlayer(player, destination, reviewedAt=new Date().toISOString()) {
  if (!player || player.membershipStatus === 'transferred_out') throw Error('Cannot reassign an archived transfer.');
  const to=String(destination ?? '').trim();
  if (to && !/^[A-Za-z0-9]{2,12}$/.test(to)) throw Error('Invalid alliance tag.');
  const from=String(player.allianceTag||'').trim();
  if (from===to) return {...player,membershipReviewedAt:reviewedAt,manualMembershipAt:reviewedAt};
  return {...player,allianceTag:to,...allianceIdentityFields(player,to),lastKnownAlliance:from||player.lastKnownAlliance||'',membershipStatus:'active',membershipReviewedAt:reviewedAt,manualMembershipAt:reviewedAt,allianceHistory:[...(player.allianceHistory||[]),{from,to,at:reviewedAt,source:'manual-review'}].slice(-20)};
}

/** Persist a verified in-state lookup even when the alliance has not changed. */
export function applyVerifiedMembership(player, location) {
  if (!player || location?.status!=='verified' || String(location.state)!=='3573' || !Number.isFinite(Date.parse(location.at))) throw Error('Fresh verified state 3573 membership is required.');
  const observed=Date.parse(location.at);
  const previous=Date.parse(player.membershipObservedAt||'');
  const manual=Date.parse(player.manualMembershipAt||'');
  if ((Number.isFinite(previous) && observed < previous) || (Number.isFinite(manual) && observed <= manual)) throw Error('Membership observation predates a newer observation or manual reassignment.');
  const next=restoreStateTransfer(player,location);
  return {...next,membershipObservedAt:location.at,membershipLastSuccessfulAt:location.at,membershipCheckedAt:location.at};
}

export function membershipReviewReasons(players,now=Date.now()){
  const reasons=membershipExceptions(players);
  for(const player of players){
    if(!eligibleFor3573Allocation(player)||reasons.has(player.id))continue;
    const verified=verifiedMembershipTime(player,now);
    if(player.membershipStatus==='not_in_roster'||player.leftPrimaryAt&&(!verified||membershipTimestamp(player.leftPrimaryAt)>Date.parse(verified))){
      reasons.set(player.id,'Missing from the last roster');
    }else if(!verified||player.membershipStatus==='unverified'){
      reasons.set(player.id,'Location unverified');
    }else if(now-Date.parse(verified)>MEMBERSHIP_STALE_AFTER_MS){
      reasons.set(player.id,'Location check overdue');
    }
  }
  return reasons;
}

// Run against the latest workspace, including edits made while the lookup was in flight.
export function record3573Location(players,id,location,now=Date.now()){
  const matches=players.filter(p=>String(p.fid??'').trim()===location.fid);
  const player=matches[0], time=Date.parse(location.at);
  if(!validPlayerFid(location.fid)||matches.length!==1||player.id!==id)
    throw Error('Check the player ID before updating this location.');
  if(location.status!=='verified'||location.fresh!==true||!Number.isFinite(time)||time>now||now-time>3600000||
     !/^[1-9]\d{0,4}$/.test(location.state)||typeof location.tag!=='string')
    throw Error('Check the player’s location again.');
  const previous=Math.max(...[player.membershipLastSuccessfulAt,player.membershipObservedAt,player.manualMembershipAt,player.membershipCheckedAt]
    .map(membershipTimestamp).filter(Number.isFinite));
  if(time<=previous)throw Error('No newer location available. Try again later.');
  const next=location.state==='3573'?{...applyVerifiedMembership(player,location),leftPrimaryAt:null}:
    {...archiveStateTransfer(player,location,new Date(now).toISOString()),membershipObservedAt:location.at,
      membershipLastSuccessfulAt:location.at,...(player.membershipStatus==='transferred_out'?
        {lastKnownAlliance:player.lastKnownAlliance||player.allianceTag,transferredOutAt:player.transferredOutAt}: {})};
  return players.map(p=>p===player?next:p);
}
