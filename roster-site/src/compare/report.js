import {analyse,freshnessText} from './engine.js';
import {formatPower} from './power.js';
import {selectionLabel,ruleLabel,TYPE_LABELS,TYPES} from './troops.js';
import {exactNumber,utc} from '../intelligence/core.js';

// Plain-text report for leadership chat and Discord. Built from the same analysis the
// page shows. Only the CURRENT Helios selection is reported, never every combination.
export const DEFAULT_METRICS=Object.freeze({furnace:true,helios:true,power:true,lab:true});
const pct=v=>v==null?'—':v.toFixed(1)+'%';
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
export function defaultTitle(sources){return 'Alliance comparison · '+sources.map(s=>s.short||s.label).join(' vs ');}

function heliosLines(r,sel,full){
 const t=r.helios.totals,m=r.helios.match;
 const out=['Confirmed Helios players: '+t.confirmed+' of '+t.roster+' ('+pct(t.pct)+')'];
 out.push(selectionLabel(sel)+' · '+ruleLabel(sel)+': '+(m.valid?m.matching+' of '+m.roster+' ('+pct(m.pct)+')':'no troop type selected'));
 if(m.valid&&m.possible>0)out.push('  '+plural(m.possible,'more player')+' could match but troop information is incomplete');
 if(m.valid&&m.state==='confirmed-zero')out.push('  Confirmed zero matches');
 if(full||t.incomplete)out.push('Incomplete troop information: '+t.incomplete+' of '+t.roster+' players'+(t.noInformation?' ('+t.noInformation+' with none recorded)':''));
 return out;
}
function furnaceLines(r,full){
 const f=r.furnace,b=f.bins;
 const line=x=>x.label+': '+x.count+' ('+pct(x.pct)+')';
 const out=[full?b.map(line).join(' · '):[b[4],b[5]].map(line).join(' · ')];
 if(full||f.unknown||f.unsupported.count){
  const extra=[];
  if(f.unknown)extra.push(f.unknown+' unknown');
  if(f.unsupported.count)extra.push(f.unsupported.count+' above FC8');
  if(extra.length)out.push('Not in the categories above: '+extra.join(', '));
 }
 return out;
}
function powerLines(r){
 const p=r.power,partial=p.missing>0;
 const out=[(partial?'Recorded city power: ':'City power: ')+formatPower(p.total)+' · average '+formatPower(p.average)+' per player'+(partial?' (over '+p.known+' of '+p.roster+' players with power)':'')];
 if(partial)out.push('  '+plural(p.missing,'player')+' without power information. The total is not the whole alliance.');
 return out;
}
function labLines(r,full){
 const l=r.lab,limit=full?10:3;
 if(!l.available)return ['Labyrinth: no verified individual scores available'];
 const out=l.top.slice(0,limit).map((e,i)=>(i+1)+'. '+e.name+' — '+exactNumber(e.score));
 out.unshift('Labyrinth top '+(full?10:3)+(full&&l.status!=='verified'?' ('+l.available+' of 10 available)':''));
 if(full&&l.status!=='verified')out.push('Positions '+(l.available+1)+'–10: not available');
 if(!full&&l.available<3)out.push('Only '+l.available+' of 3 scores available');
 return out;
}
export function buildReport({sources,helios,detail='quick',title,metrics=DEFAULT_METRICS,now=Date.now()}){
 const a=analyse(sources,helios),full=detail==='full';
 const lines=['**'+(title?.trim()||defaultTitle(sources))+'**',full?'Full comparison':'Quick summary',''];
 for(const r of a.rows){
  const s=r.source;
  lines.push('**'+(s.short||s.label)+'** · State '+(s.state||'?')+' · '+s.kindLabel+' · '+plural(s.rosterSize,'player'));
  if(metrics.furnace)lines.push(...furnaceLines(r,full).map(x=>'• '+x));
  if(metrics.helios)lines.push(...heliosLines(r,a.selection,full).map(x=>'• '+x));
  if(metrics.power)lines.push(...powerLines(r).map(x=>'• '+x));
  if(metrics.lab)lines.push(...labLines(r,full).map(x=>'• '+x));
  if(full)lines.push('• Source: '+freshnessText(s,now));
  if(s.association&&full)lines.push('• Saved roster membership is unchanged; '+s.association.elsewhere+' of '+s.rosterSize+' players are now in other alliances.');
  lines.push('');
 }
 const notes=[];
 if(a.sizeNote)notes.push(a.sizeNote);
 if(a.typeNote)notes.push(a.typeNote);
 if(metrics.lab)notes.push(...a.labWarnings);
 if(metrics.helios&&a.rows.some(r=>r.helios.totals.incomplete))notes.push('Helios counts are confirmed players only. Players with unknown troop types are not counted as matches, so real figures may be higher.');
 if(metrics.power&&a.rows.some(r=>r.power.missing))notes.push('City power totals cover recorded players only.');
 if(metrics.furnace&&a.rows.some(r=>r.furnace.unknown))notes.push('Players with unknown furnace level are not counted in any category.');
 if(notes.length){lines.push('**Notes**',...notes.map(n=>'• '+n),'');}
 lines.push('Percentages use the full roster. Based on available data; not a battle outcome prediction. Report created '+utc(new Date(now).toISOString())+'.');
 return lines.join('\n');
}
export {TYPE_LABELS,TYPES};
