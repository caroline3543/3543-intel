// Device-local Compare state: the current selection, recent comparisons and one-shot
// requests from other workspaces. Uses the same browser storage as the other workspaces;
// if storage is unavailable the page keeps working for this visit and says so.
import {parseSourceId,MAX_SOURCES} from './sources.js';
export const KEY='caroline3573_compare_v91';
export const RECENT_LIMIT=5;
export const INTENT_EVENT='caroline3573:compare-request';
const listeners=new Set();
const cleanIds=ids=>[...new Set((Array.isArray(ids)?ids:[]).filter(i=>typeof i==='string'&&parseSourceId(i)))].slice(0,MAX_SOURCES);
export function parseStored(text){
 try{const v=JSON.parse(text||'null');return {ids:cleanIds(v?.ids),recents:(Array.isArray(v?.recents)?v.recents:[]).map(cleanIds).filter(r=>r.length>=2).slice(0,RECENT_LIMIT)};}
 catch{return {ids:[],recents:[]};}
}
let state={ids:[],recents:[],persisted:true,loaded:false};
let intent=null;
function storage(){try{return typeof localStorage==='undefined'?null:localStorage;}catch{return null;}}
function load(){
 if(state.loaded)return;
 const s=storage();let persisted=!!s;let v={ids:[],recents:[]};
 try{v=parseStored(s?.getItem(KEY));}catch{persisted=false;}
 state={...v,persisted,loaded:true};
}
function emit(){for(const l of listeners)l();}
export const compareState={
 get(){load();return state;},
 subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
 // Applying a selection also records it as a recent comparison.
 apply(ids){
  load();const next=cleanIds(ids);
  const key=next.join('|');
  const recents=next.length>=2?[next,...state.recents.filter(r=>r.join('|')!==key)].slice(0,RECENT_LIMIT):state.recents;
  let persisted=state.persisted;
  try{const s=storage();if(!s)throw new Error('none');s.setItem(KEY,JSON.stringify({ids:next,recents}));persisted=true;}catch{persisted=false;}
  state={ids:next,recents,persisted,loaded:true};emit();
 },
 reset(){state={ids:[],recents:[],persisted:true,loaded:false};intent=null;emit();},
};
// Other workspaces call this. It never changes the current comparison by itself: Compare
// reads the request when it opens and pre-fills the chooser or applies it.
export function requestCompare(ids,{open=true}={}){
 intent={ids:cleanIds(ids),at:Date.now()};
 emit();
 if(open&&typeof window!=='undefined')window.dispatchEvent(new CustomEvent(INTENT_EVENT,{detail:{ids:intent.ids}}));
}
export function takeIntent(){const i=intent;intent=null;return i;}
export function hasIntent(){return !!intent;}
