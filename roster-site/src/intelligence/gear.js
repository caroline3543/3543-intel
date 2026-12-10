import {normalizePlayerDetails} from '../../../src/services/playerDetailsService.js';
import {hash,isoOrNull,ms,fid as validFid} from './core.js';
import {blankPlayer} from './observations.js';
// Hero gear observed for enemy players. It reuses the existing player_details response and its
// identity/state verification (normalizePlayerDetails); nothing here talks to a new endpoint.
// Stored beside, never inside, roster observations and never in the shared own-state workspace.
const HISTORY_LIMIT=10;

export function ingestPlayerGear(store,{response,state,fid,now=new Date().toISOString()}){
 const id=validFid(fid);if(!id)throw new Error('Invalid player ID.');
 const {details}=normalizePlayerDetails(response,{fid:id},state);
 const prior=store.players[id]?.gear||null,prev=prior?.current||null;
 const reported=details.heroes!=null;
 const heroes=reported?details.heroes.items:(prev?.heroes||[]);
 const cachedAt=isoOrNull(details.cachedAt);
 const contentHash=hash(heroes);
 let outcome,observedAt;
 const prevObs=prev?.observedAt?ms(prev.observedAt):null;
 if(!reported&&!prev)outcome='empty';
 else if(!heroes.length)outcome='empty';
 else if(prev&&cachedAt&&prevObs!=null&&ms(cachedAt)<=prevObs)outcome='cached';   // not newer: do not advance
 else if(prev&&!cachedAt&&prev.hash===contentHash)outcome='cached';                  // nothing new is verifiable
 else outcome='updated';
 // An older or identical cache never replaces what we hold and never moves the observation time.
 const keepPrev=prev&&outcome==='cached';
 observedAt=keepPrev?prev.observedAt:cachedAt;
 const record={state:String(state),retrievedAt:details.retrievedAt,observedAt:observedAt||null,hash:keepPrev?prev.hash:contentHash,
  heroes:keepPrev?prev.heroes:heroes,heroesReported:keepPrev?prev.heroesReported:reported,outcome};
 let history=prior?.history||[];
 if(prev&&!keepPrev&&prev.hash!==record.hash)history=[...history,prev].slice(-HISTORY_LIMIT);
 const player=store.players[id]||blankPlayer(id);
 const next={...store,players:{...store.players,[id]:{...player,gear:{current:record,history},updatedAt:isoOrNull(now)||player.updatedAt}}};
 return {store:next,outcome,record};
}
export const gearOf=(store,fid)=>store.players[fid]?.gear?.current||null;
