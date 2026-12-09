import {known,ms} from '../intelligence/core.js';
// Top 10 Labyrinth. Only verified individual scores are used; missing positions stay empty.
// Never substitutes zero or an estimate for a score that is not available.
export const TOP=10;
export const SPREAD_WARN_MS=7*24*3600*1000;

const byScore=(a,b)=>b.score-a.score||String(a.name).localeCompare(String(b.name))||String(a.fid).localeCompare(String(b.fid));
// One entry per player per source (the same player in one roster is never counted twice).
export function labEntries(members){
 const best=new Map();
 for(const m of members){
  if(!known(m.lab))continue;
  const e={fid:String(m.fid),name:m.name||'Unknown',score:Number(m.lab),at:m.labAt||null,scope:m.labScope||null};
  const prev=best.get(e.fid);
  if(!prev||e.score>prev.score||(e.score===prev.score&&(ms(e.at)??0)>(ms(prev.at)??0)))best.set(e.fid,e);
 }
 return [...best.values()].sort(byScore);
}
// status: 'verified' = ten scores · 'partial' = 1–9 scores · 'unavailable' = none.
export function topLabyrinth(members,limit=TOP){
 const all=labEntries(members);
 const top=all.slice(0,limit);
 const positions=Array.from({length:limit},(_,i)=>top[i]||null);
 const status=top.length>=limit?'verified':top.length>0?'partial':'unavailable';
 return {roster:members.length,known:all.length,missing:members.length-all.length,top,positions,available:top.length,unavailable:limit-top.length,status,all};
}
const normalScope=s=>s?String(s).replace(/^state:\d+:/,'').replace(/^state:\d+$/,'state'):null;
// Comparisons that may not be meaningful: mixed scoring scopes or observation periods far apart.
export function labWarnings(summaries){
 const out=[];
 const scopes=new Set(),times=[];
 let withScope=0,withoutScope=0;
 for(const s of summaries)for(const e of s.top){
  if(e.scope){scopes.add(normalScope(e.scope));withScope++;}else withoutScope++;
  const t=ms(e.at);if(t!=null)times.push(t);
 }
 if(scopes.size>1)out.push('These scores come from different kinds of leaderboard, so they may not be directly comparable.');
 else if(withScope&&withoutScope)out.push('Some scores have no recorded leaderboard source, so they may not be directly comparable.');
 if(times.length>1&&Math.max(...times)-Math.min(...times)>SPREAD_WARN_MS)out.push('Scores were observed more than a week apart. Compare with care.');
 const states=new Set(summaries.flatMap(s=>s.top.map(e=>(e.scope||'').match(/^state:(\d+)/)?.[1]).filter(Boolean)));
 if(states.size>1)out.push('Scores come from different states\' leaderboards.');
 return out;
}
// Combined ranking: one row per player. When the same player appears in several selected
// sources the highest observation is ranked and the others are listed with source and date.
export function combinedRanking(entriesBySource){
 const byFid=new Map();
 for(const {source,entries} of entriesBySource)for(const e of entries){
  const obs={source,score:e.score,at:e.at,name:e.name};
  const row=byFid.get(e.fid)||{fid:e.fid,name:e.name,observations:[]};
  row.observations.push(obs);byFid.set(e.fid,row);
 }
 return [...byFid.values()].map(r=>{
  const obs=[...r.observations].sort((a,b)=>b.score-a.score||(ms(b.at)??0)-(ms(a.at)??0));
  return {fid:r.fid,name:obs[0].name,score:obs[0].score,source:obs[0].source,at:obs[0].at,others:obs.slice(1)};
 }).sort((a,b)=>b.score-a.score||String(a.name).localeCompare(String(b.name))).map((r,i)=>({...r,rank:i+1}));
}
