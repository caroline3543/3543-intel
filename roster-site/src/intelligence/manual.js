import {isoOrNull,fid as validFid} from './core.js';
import {blankPlayer} from './observations.js';
import {TIER_OPTIONS} from '../../../src/utils/constants.js';
// Manual intelligence: troop tiers, watchlist and notes. Stored beside, never inside, API
// observations, so a refresh can never overwrite what a person entered and vice versa.
const TROOP_KEYS=['infantry','lancer','marksman'];
function edit(store,fid,fn,now){
 const id=validFid(fid);if(!id)throw new Error('Invalid player ID.');
 const p=store.players[id]||blankPlayer(id);
 const at=isoOrNull(now)||new Date().toISOString();
 return {...store,players:{...store.players,[id]:{...fn(p,at),updatedAt:at}}};
}
export const setWatch=(store,fid,value,now)=>edit(store,fid,(p,at)=>({...p,watch:Boolean(value),watchAt:at}),now);
const HISTORY_LIMIT=60;
const tiersOf=t=>({infantry:t?.infantry||null,lancer:t?.lancer||null,marksman:t?.marksman||null});
// Every change appends to troopHistory (append-only, capped) so earlier observations stay visible.
function withTroops(p,at,troops){
 const before=p.manual?.troops;
 const entry={at,...tiersOf(troops)};
 const history=[...(p.manual?.troopHistory||[]),entry].slice(-HISTORY_LIMIT);
 return {...p,manual:{...p.manual,troops:{...troops,updatedAt:at},troopsAt:at,troopHistory:history,troopsBefore:before?tiersOf(before):null}};
}
export function setTroopTiers(store,fid,tiers,now){
 return edit(store,fid,(p,at)=>{
  const troops={};
  for(const k of TROOP_KEYS){const v=String(tiers?.[k]??'').trim();if(v)troops[k]=v.slice(0,20);}
  return withTroops(p,at,troops);
 },now);
}
// One troop type at a time, as the Members selector does. `value` null clears it (Unknown).
// Only the supported tier definitions are accepted, plus a value already stored for that player.
export function setTroopTier(store,fid,type,value,now){
 if(!TROOP_KEYS.includes(type))throw new Error('Unknown troop type.');
 const v=value==null||value===''?null:String(value).trim();
 return edit(store,fid,(p,at)=>{
  const current=p.manual?.troops||{};
  if(v!==null&&!TIER_OPTIONS.includes(v)&&current[type]!==v)throw new Error('That tier is not supported.');
  const troops={};
  for(const k of TROOP_KEYS){const x=k===type?v:current[k];if(x)troops[k]=x;}
  return withTroops(p,at,troops);
 },now);
}
export const setNote=(store,fid,text,now)=>edit(store,fid,(p,at)=>({...p,manual:{...p.manual,note:String(text||'').slice(0,500),noteAt:at}}),now);
