import {furnaceRank} from '../intelligence/core.js';
// Furnace distribution. Six display categories; individual levels are kept in the data.
// FC1–FC4 are aggregated for presentation only. Unknown and unsupported labels are counted
// separately and are never placed in Pre-FC.
export const BINS=Object.freeze(['Pre-FC','FC1–4','FC5','FC6','FC7','FC8']);
export const LEVELS=Object.freeze(['Pre-FC','FC1','FC2','FC3','FC4','FC5','FC6','FC7','FC8']);

// → {kind:'bin',bin:0..5,level} | {kind:'unsupported',level} | {kind:'unknown'}
export function classifyFurnace(label){
 const r=furnaceRank(label);
 if(r==null)return {kind:'unknown'};
 if(r<100)return {kind:'bin',bin:0,level:'Pre-FC'};
 const fc=r-100;
 if(fc<=0)return {kind:'unsupported',level:String(label).trim().toUpperCase()};
 if(fc<=4)return {kind:'bin',bin:1,level:'FC'+fc};
 if(fc<=8)return {kind:'bin',bin:fc-3,level:'FC'+fc};
 return {kind:'unsupported',level:'FC'+fc};
}
export function furnaceDistribution(members){
 const roster=members.length;
 const bins=BINS.map(label=>({label,count:0,pct:null}));
 const levels=Object.fromEntries(LEVELS.map(l=>[l,0]));
 const unsupported={count:0,levels:{}};
 let unknown=0;
 for(const m of members){
  const c=classifyFurnace(m.furnace);
  if(c.kind==='bin'){bins[c.bin].count++;levels[c.level]++;}
  else if(c.kind==='unsupported'){unsupported.count++;unsupported.levels[c.level]=(unsupported.levels[c.level]||0)+1;}
  else unknown++;
 }
 for(const b of bins)b.pct=roster?b.count/roster*100:null;
 const classified=bins.reduce((n,b)=>n+b.count,0);
 return {roster,bins,levels,unsupported,unknown,
  unknownPct:roster?unknown/roster*100:null,unsupportedPct:roster?unsupported.count/roster*100:null,
  reconciles:classified+unsupported.count+unknown===roster};
}
