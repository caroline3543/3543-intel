// Event troop power: formatting, team comparison, language summaries, save status and planning stage.
//
// Units. Foundry troop power is recorded in thousands and stored exactly as the organiser entered it, so 13,467 is
// stored as 13467 and shown as 13,467. It is never scaled and never abbreviated. Canyon Clash records the full power
// figure, so it keeps its existing millions and billions display (see formatPlannerPower). Missing power is
// "unrecorded", never zero. Every calculation below works on the exact stored integers.
import {formatPlannerPower} from './eventPlanner.js';
import {gameLanguageCode,gameLanguageName} from './gameLanguageService.js';

export const NOT_RECORDED='Not recorded';
const exact=new Intl.NumberFormat('en-NZ',{maximumFractionDigits:0});
const hasValue=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));

// Foundry: exact comma-separated value. Canyon Clash: the existing compact M/B display. Missing: `empty`.
export function formatTroopPower(value,kind='foundry',{empty=NOT_RECORDED}={}){
  if(!hasValue(value))return empty;
  const number=Number(value);
  return kind==='canyon'?formatPlannerPower(number,'canyon'):exact.format(number);
}
// A difference between two exact totals. Always the same unit as the totals, never abbreviated for Foundry.
export const formatPowerDifference=(value,kind='foundry')=>formatTroopPower(Math.abs(value),kind);

// Percentage difference: (strongest - weakest) / strongest, as a share of the strongest team's recorded power.
export function formatPercentage(fraction){
  if(fraction===null||!Number.isFinite(fraction))return null;
  const percent=fraction*100;
  if(percent===0)return '0%';
  if(percent<0.1)return '<0.1%';
  return (percent<10?percent.toFixed(1):Math.round(percent).toString())+'%';
}

// Rows for the balance overview. A team with players but no recorded power has power null (unrecorded, not zero).
// `totals` is {team:{count,power,missing}} from teamTotals.
export function compareTeams(defs,totals,targets=null){
  const rows=defs.map(def=>{
    const total=totals[def.id]||{count:0,power:0,missing:0};
    const recorded=total.count-total.missing;
    return {id:def.id,name:def.name,colour:def.colour,count:total.count,missing:total.missing,recorded,power:recorded>0?total.power:null};
  });
  const known=rows.filter(row=>row.power!==null);
  const max=known.length?Math.max(...known.map(row=>row.power)):0;
  const strongest=known.find(row=>row.power===max)??null;
  const min=known.length?Math.min(...known.map(row=>row.power)):0;
  const weakest=[...known].reverse().find(row=>row.power===min)??null;
  const sum=known.reduce((total,row)=>total+row.power,0);
  const comparable=known.length>=2;
  const difference=comparable?max-min:null;
  const fraction=comparable&&max>0?difference/max:null;
  const missing=rows.reduce((total,row)=>total+row.missing,0);
  let target=null;
  if(targets&&sum>0){
    const weights=rows.map(row=>Number(targets[row.id]??1));
    const weightSum=weights.reduce((a,b)=>a+b,0);
    if(weights.every(weight=>weight>0)&&new Set(weights).size>1){
      target=Object.fromEntries(rows.map((row,index)=>[row.id,{share:weights[index]/weightSum,actual:row.power===null?null:row.power/sum}]));
    }
  }
  return {rows,max,min,sum,strongest,weakest,comparable,difference,fraction,missing,target};
}

// --- languages -----------------------------------------------------------------------------------------------
// Compact language chips for a team. A player who speaks two languages counts once under each, so chip counts add up
// to more than the player count. The player count is reported separately and is never inflated.
export function languageChips(members){
  const counts=new Map();
  let unknown=0;
  for(const member of members){
    const codes=[...new Set((member.languages||[]).map(language=>gameLanguageCode(language)||String(language).trim()).filter(Boolean))];
    if(!codes.length){unknown++;continue}
    for(const code of codes)counts.set(code,(counts.get(code)||0)+1);
  }
  const chips=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([code,count])=>({
    code,label:code.toUpperCase(),count,name:gameLanguageName(code)||code}));
  if(unknown)chips.push({code:'unknown',label:'?',count:unknown,name:'Language not recorded'});
  return {chips,players:members.length,unknown};
}
export const languageText=({chips})=>chips.map(chip=>chip.label+' '+chip.count).join(' · ');
export const languageTitle=({chips,players})=>chips.map(chip=>chip.name+': '+chip.count+(chip.count===1?' player':' players')).join('\n')+
  (chips.length?'\n':'')+players+(players===1?' player':' players')+' in total';

// --- one save and sync status --------------------------------------------------------------------------------
// local:  'saving' | 'saved' | 'failed'   (the change reaching this device's storage)
// shared: 'synced' | 'syncing' | 'pending' | 'failed' | 'conflict' | undefined   (the shared workspace)
// Only a confirmed shared save reads "Synced". "Saved on this device" never claims other organisers have the change.
export function saveStatus({local='saved',shared}={}){
  if(local==='failed')return {key:'save-failed',label:'Couldn’t save',tone:'bad',detail:'Changes couldn’t be saved. Try again before leaving.',retry:false};
  if(local==='saving')return {key:'saving',label:'Saving…',tone:'busy'};
  if(shared==='conflict')return {key:'conflict',label:'Sync failed',tone:'warn',detail:'Another organiser updated this plan. Review the changes before continuing.',retry:false};
  if(shared==='failed')return {key:'sync-failed',label:'Sync failed',tone:'warn',detail:'Saved on this device. Other organisers haven’t received your changes.',retry:true};
  if(shared==='syncing')return {key:'syncing',label:'Syncing…',tone:'busy'};
  if(shared==='synced')return {key:'synced',label:'Synced',tone:'ok'};
  return {key:'saved',label:'Saved on this device',tone:'neutral'};
}

// --- planning stage ------------------------------------------------------------------------------------------
// One honest state for the next step. Order matters: the earliest unresolved step wins, so "Ready" is never shown
// while buildings or registration changes are still open.
export const STAGE_ACTIONS={
  create:'Create teams',
  apply:'Apply teams',
  changes:'Review changes',
  buildings:'Assign buildings',
  review:'Review plan',
  share:'Share plan',
};
export function planStage({hasTeams,previewReady=false,changes=0,foundry=true,unplacedBuildings=0,reviewed=false}){
  if(previewReady)return {key:'apply',label:STAGE_ACTIONS.apply,status:'Review the proposed teams'};
  if(!hasTeams)return {key:'create',label:STAGE_ACTIONS.create,status:'No teams yet'};
  if(changes>0)return {key:'changes',label:STAGE_ACTIONS.changes,status:changes+(changes===1?' team needs':' teams need')+' review'};
  if(foundry&&unplacedBuildings>0)return {key:'buildings',label:STAGE_ACTIONS.buildings,status:'Teams prepared'};
  if(!reviewed)return {key:'review',label:STAGE_ACTIONS.review,status:foundry?'Buildings assigned':'Teams prepared'};
  return {key:'share',label:STAGE_ACTIONS.share,status:'Plan reviewed'};
}
