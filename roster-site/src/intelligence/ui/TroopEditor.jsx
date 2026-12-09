import {createContext,useContext} from 'react';
import {useIntel} from './ctx.js';
import {ProfileTroops} from '../../../../src/components/players/ProfileTroops.jsx';
import {setTroopTier} from '../manual.js';
const TYPES=['infantry','lancer','marksman'];
// True while rendered inside a player card that already shows the editor on its face.
export const CardTroopsContext=createContext(false);
export const useCardTroops=()=>useContext(CardTroopsContext);
// The Members tier selector bound to the Intelligence store. Each changed type is saved through
// updateConfirmed, so a failed save leaves the previously confirmed tier on screen.
export function TroopEditor({fid,compact=false}){
 const {store,api}=useIntel();
 const troops=store.players[fid]?.manual?.troops||null;
 const adapter={troops:{...(troops||{})},troopTiersChangedAt:troops?.updatedAt||null};
 const onSave=async next=>{
  for(const t of TYPES){
   const value=next.troops?.[t]||null;
   if((troops?.[t]||null)!==value)await api.updateConfirmed(s=>setTroopTier(s,fid,t,value));
  }
 };
 return <ProfileTroops bare compact={compact} player={adapter} onSave={onSave}/>;
}
