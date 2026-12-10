import {SHARED_KEYS, validateWorkspace} from '../shared/workspace.js';

const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const sections=SHARED_KEYS.filter(key=>key!=='players');
const invalid=()=>Error('Invalid workspace update.');

function patchObject(previous,patch,allowed){
 if(!plain(patch?.set)||!Array.isArray(patch?.remove)||
    ![...Object.keys(patch.set),...patch.remove].every(allowed))throw invalid();
 const result={...previous,...patch.set};
 for(const key of patch.remove)delete result[key];
 return result;
}

export function applyWorkspaceDeltas(base,revision,remote){
 const {fromRevision,revision:latest,deltas}=remote;
 if(!base||fromRevision!==revision||!Number.isSafeInteger(latest)||latest<=revision||
    !Array.isArray(deltas)||deltas.length!==latest-revision||deltas.length>64)throw invalid();
 let data=base;
 for(const delta of deltas){
  if(!Array.isArray(delta?.players))throw invalid();
  data=patchObject(data,delta.workspace,key=>sections.includes(key));
  const players=new Map(data.players.map(player=>[player.id,player]));
  const seen=new Set();
  for(const patch of delta.players){
   const id=patch?.id;
   if(typeof id!=='string'||!id||seen.has(id))throw invalid();
   seen.add(id);
   if(patch.deleted===true){
    if(!players.delete(id))throw invalid();
   }else{
    const player=patchObject(players.get(id),patch,key=>typeof key==='string'&&!['__proto__','prototype','constructor'].includes(key));
    if(player.id!==id)throw invalid();
    players.set(id,player);
   }
  }
  const order=delta.order??[...players.keys()];
  if(!Array.isArray(order)||order.length!==players.size||new Set(order).size!==players.size||
     !order.every(id=>players.has(id)))throw invalid();
  data.players=order.map(id=>players.get(id));
 }
 return validateWorkspace(data);
}
