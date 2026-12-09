import {isoOrNull,fid as validFid} from './core.js';
import {blankPlayer} from './observations.js';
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
export function setTroopTiers(store,fid,tiers,now){
 return edit(store,fid,(p,at)=>{
  const troops={updatedAt:at};
  for(const k of TROOP_KEYS){const v=String(tiers?.[k]??'').trim();if(v)troops[k]=v.slice(0,20);}
  return {...p,manual:{...p.manual,troops,troopsAt:at}};
 },now);
}
export const setNote=(store,fid,text,now)=>edit(store,fid,(p,at)=>({...p,manual:{...p.manual,note:String(text||'').slice(0,500),noteAt:at}}),now);
