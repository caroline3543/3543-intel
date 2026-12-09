import {furnaceDistribution} from './furnace.js';
import {heliosTotals,matchHelios} from './troops.js';
import {powerSummary} from './power.js';
import {topLabyrinth,labWarnings} from './labyrinth.js';
import {utc,ageLabel} from '../intelligence/core.js';

// The single comparison engine: every source type goes through here, and the on-screen
// sections and the copied report both read its output, so they cannot disagree.
export const DEFAULT_HELIOS={mode:'types',types:['infantry','marksman'],exact:false,count:2};
export const heliosSelection=h=>h.mode==='count'?{mode:'count',count:h.count}:{mode:'types',types:h.types,exact:!!h.exact};

export function analyse(sources,helios=DEFAULT_HELIOS){
 const sel=heliosSelection(helios);
 const rows=sources.map(source=>({source,
  furnace:furnaceDistribution(source.members),
  helios:{totals:heliosTotals(source.members),match:matchHelios(source.members,sel)},
  power:powerSummary(source.members),
  lab:topLabyrinth(source.members)}));
 return {rows,selection:sel,labWarnings:labWarnings(rows.map(r=>r.lab)),
  sizeNote:new Set(sources.map(s=>s.rosterSize)).size>1?'Roster sizes differ: '+sources.map(s=>(s.short||s.label)+' '+s.rosterSize).join(', ')+'.':null,
  typeNote:sources.some(s=>s.current)&&sources.some(s=>!s.current)?'This comparison mixes current alliances with saved teams.':null};
}
// Freshness line for a source, in plain language.
export function freshnessText(s,now=Date.now()){
 const bits=[];
 if(s.capturedAt)bits.push('Saved '+utc(s.capturedAt));
 if(s.observedTo)bits.push('Data observed '+(s.observedFrom&&s.observedFrom!==s.observedTo?utc(s.observedFrom)+' to '+utc(s.observedTo):utc(s.observedTo))+' ('+ageLabel(s.observedTo,now)+')');
 else bits.push('Observation time unknown');
 if(s.refreshedAt)bits.push('Last refreshed '+utc(s.refreshedAt));
 return bits.join(' · ');
}
