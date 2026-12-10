// Helios troop status and matching.
//
// Every troop type is tracked independently as 'yes' (confirmed Helios), 'no' (confirmed
// NOT Helios) or 'unknown'. Nothing is inferred from furnace level, power or another troop
// type, and unknown is never read as "no".
//
// Matching uses three-valued logic over the unknown types: a player CONFIRMED matches when
// the rule holds for every way the unknown types could turn out; POSSIBLE when it holds for
// some of them but not all. Only confirmed players are counted in results; possible players
// are reported separately as "could change this result".
export const TYPES=Object.freeze(['infantry','lancer','marksman']);
export const TYPE_LABELS=Object.freeze({infantry:'Infantry',lancer:'Lancer',marksman:'Marksman'});

const HELIOS=/^(?:t11\s*\/\s*)?helios\b/i;
const PLAIN_TIER=/^(?:fc\s*\d{1,2}|f\s*\d{1,2}|t\s*\d{1,2}|pre-?fc)$/i;
export function troopStatus(tier){
 const v=String(tier??'').trim();
 if(!v)return 'unknown';
 if(HELIOS.test(v))return 'yes';
 if(PLAIN_TIER.test(v))return 'no';
 return 'unknown';
}
// raw: {infantry,lancer,marksman} tier strings (or already-normalised statuses).
export function troopProfile(raw){
 const out={};
 for(const k of TYPES){
  const v=raw?.[k];
  out[k]=v==='yes'||v==='no'||v==='unknown'?v:troopStatus(v);
 }
 return out;
}
const profile=m=>m?.troops?troopProfile(m.troops):{infantry:'unknown',lancer:'unknown',marksman:'unknown'};

// All yes/no completions of a profile's unknown types.
function completions(p){
 let out=[{}];
 for(const k of TYPES){
  const options=p[k]==='unknown'?['yes','no']:[p[k]];
  out=out.flatMap(o=>options.map(v=>({...o,[k]:v})));
 }
 return out;
}
const yesCount=c=>TYPES.filter(k=>c[k]==='yes').length;
// 'yes' = true in every completion, 'maybe' = true in some, 'no' = true in none.
function evaluate(p,rule){
 const r=completions(p).map(rule);
 return r.every(Boolean)?'yes':r.some(Boolean)?'maybe':'no';
}
export const isIncomplete=m=>TYPES.some(k=>profile(m)[k]==='unknown');
export const hasNoInformation=m=>TYPES.every(k=>profile(m)[k]==='unknown');

export function ruleFor(sel){
 if(sel?.mode==='count'){
  const n=Number(sel.count);
  return c=>yesCount(c)===n;
 }
 const types=sel?.types||[];
 if(sel?.exact&&types.length<3)return c=>TYPES.every(k=>(c[k]==='yes')===types.includes(k));
 return c=>types.every(k=>c[k]==='yes');
}
export function selectionValid(sel){
 if(sel?.mode==='count')return [1,2,3].includes(Number(sel.count));
 return Array.isArray(sel?.types)&&sel.types.length>0&&sel.types.every(t=>TYPES.includes(t));
}
const pct=(n,total)=>total>0?n/total*100:null;

// Permanent totals: players with at least one confirmed Helios type (each player counted once).
export function heliosTotals(members){
 const roster=members.length;
 const confirmed=members.filter(m=>evaluate(profile(m),c=>yesCount(c)>=1)==='yes').length;
 const incomplete=members.filter(isIncomplete).length;
 const noInformation=members.filter(hasNoInformation).length;
 return {roster,confirmed,pct:pct(confirmed,roster),incomplete,noInformation,
  // players whose unknown types could still make them a Helios player
  couldBeHelios:members.filter(m=>evaluate(profile(m),c=>yesCount(c)>=1)==='maybe').length};
}
// Matching quantity for one roster. `matching` counts confirmed players only.
export function matchHelios(members,sel){
 const roster=members.length;
 if(!selectionValid(sel))return {valid:false,roster,matching:0,possible:0,pct:null,incomplete:members.filter(isIncomplete).length,state:'no-selection'};
 const rule=ruleFor(sel);
 let matching=0,possible=0;
 for(const m of members){
  const v=evaluate(profile(m),rule);
  if(v==='yes')matching++;else if(v==='maybe')possible++;
 }
 const incomplete=members.filter(isIncomplete).length;
 const state=matching>0?'matches':possible>0?'zero-unconfirmed':'confirmed-zero';
 return {valid:true,roster,matching,possible,pct:pct(matching,roster),incomplete,noInformation:members.filter(hasNoInformation).length,state};
}
// Both matching rules give the same confirmed result when all three types are selected.
export const matchingRuleApplies=sel=>sel?.mode==='types'&&sel.types.length>0&&sel.types.length<3;
export function selectionLabel(sel){
 if(sel?.mode==='count')return 'Exactly '+sel.count+' Helios '+(Number(sel.count)===1?'type':'types');
 return (sel?.types||[]).map(k=>TYPE_LABELS[k]).join(' + ');
}
export function ruleLabel(sel){
 if(sel?.mode==='count')return 'Any combination';
 if(!matchingRuleApplies(sel))return 'All three types';
 return sel.exact?'Only selected types':'Including other types';
}
