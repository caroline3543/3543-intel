import {sameWorkspaceValue} from '../shared/workspace.js';
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// Keep previous object identities wherever content is unchanged, so a remote update re-renders only
// what changed and cannot reset component state tied to unchanged records.
export function shareStructure(previous,next){
 if(previous===next||next===undefined)return next;
 if(Array.isArray(previous)&&Array.isArray(next)){
  const items=next.map((value,index)=>shareStructure(previous[index],value));
  return items.length===previous.length&&items.every((value,index)=>value===previous[index])?previous:items;
 }
 if(plain(previous)&&plain(next)){
  const keys=Object.keys(next),out={};
  let same=keys.length===Object.keys(previous).length;
  for(const key of keys){out[key]=shareStructure(previous[key],next[key]);if(out[key]!==previous[key])same=false;}
  return same?previous:out;
 }
 return sameWorkspaceValue(previous,next)?previous:next;
}
