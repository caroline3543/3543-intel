import {furnaceDistribution,BINS,LEVELS} from '../furnace.js';
import {Id,slotStyle,pctText} from './parts.jsx';

// Four even gridline steps, using a round step size just large enough for the tallest bar.
const nice=max=>{const steps=[1,2,5,10,20,25,50,100,200,250,500,1000];const step=steps.find(s=>s*4>=max)||Math.ceil(max/4);return step*4;};
export function Furnace({rows,uiState,setUi}){
 const {furnaceMode:mode,furnaceBin:sel}=uiState;
 const percent=mode==='percent';
 const dist=rows.map(r=>r.furnace);
 const maxCount=Math.max(1,...dist.flatMap(d=>d.bins.map(b=>b.count)));
 const top=percent?100:nice(maxCount);
 const ticks=[0,1,2,3,4].map(i=>top*i/4);
 const valueOf=b=>percent?b.pct??0:b.count;
 const unclassified=dist.map((d,i)=>({s:rows[i].source,unknown:d.unknown,above:d.unsupported.count})).filter(x=>x.unknown||x.above);
 return <section id="cmp-furnace" className="cmp-sec" aria-labelledby="cmp-furnace-h" tabIndex={-1}>
  <header><h2 id="cmp-furnace-h">Furnace distribution</h2>
   <div className="seg" role="group" aria-label="Show furnace chart as">
    <button type="button" aria-pressed={!percent} onClick={()=>setUi({furnaceMode:'players'})}>Players</button>
    <button type="button" aria-pressed={percent} aria-label="Percentage of roster" onClick={()=>setUi({furnaceMode:'percent'})}>%</button>
   </div></header>
  <div className="cmp-legend" aria-label="Key">{rows.map((r,i)=><span key={r.source.id}><Id source={r.source} i={i}/></span>)}</div>
  <div className="cmp-chart" role="group" aria-label={'Furnace distribution by level, '+(percent?'percentage of roster':'number of players')+'. Choose a group for exact numbers.'}>
   <div className="cmp-axis" aria-hidden="true">{ticks.map((t,i)=><i key={i} style={{bottom:(t/top*100)+'%'}}><span>{percent?Math.round(t)+'%':Math.round(t)}</span></i>)}</div>
   {BINS.map((label,bi)=><button type="button" key={label} className="cmp-col" aria-pressed={sel===bi} onClick={()=>setUi({furnaceBin:bi})}
    aria-label={label+': '+rows.map((r,i)=>(r.source.short)+' '+dist[i].bins[bi].count+' players, '+pctText(dist[i].bins[bi].pct)).join('; ')}>
    <span className="cmp-bars" aria-hidden="true">{dist.map((d,i)=>{const v=valueOf(d.bins[bi]);return <span key={i} className={'cmp-fill k'+(i%4)+(v===0?' zero':'')} style={{...slotStyle(i),height:Math.max(0,v/top*100)+'%'}}/>;})}</span>
    <span className="cmp-collabel">{label}</span>
    <span className="cmp-tip" aria-hidden="true"><b>{label}</b>{rows.map((r,i)=><span key={i} style={{display:'block'}}>{r.source.short}: {dist[i].bins[bi].count} · {pctText(dist[i].bins[bi].pct)}</span>)}</span>
   </button>)}
  </div>
  <div className="cmp-chips2" role="group" aria-label="Furnace group">{BINS.map((label,bi)=><button type="button" key={label} aria-pressed={sel===bi} onClick={()=>setUi({furnaceBin:bi})}>{label}</button>)}</div>
  <div className="cmp-sub" aria-live="polite">
   <h3>{BINS[sel]} · Roster distribution</h3>
   <div className="cmp-stats">{rows.map((r,i)=><div key={r.source.id}><Id source={r.source} i={i}/><div className="cmp-big">{dist[i].bins[sel].count}</div><small>{pctText(dist[i].bins[sel].pct)} of {dist[i].roster} players</small></div>)}</div>
  </div>
  {unclassified.length>0&&<p className="cmp-flag">{unclassified.map(x=>x.s.short+': '+[x.unknown?x.unknown+' unknown level':'',x.above?x.above+' above FC8':''].filter(Boolean).join(', ')).join(' · ')}. These players are not in any group above; percentages still use the whole roster.</p>}
  <details><summary>Furnace breakdown</summary>
   <div className="cmp-scroll"><table><caption>Players at each furnace level. Percentages use the whole roster.</caption>
    <thead><tr><th scope="col">Level</th>{rows.map((r,i)=><th scope="col" key={r.source.id}><Id source={r.source} i={i}/></th>)}</tr></thead>
    <tbody>{LEVELS.map(l=><tr key={l}><th scope="row" className="rowh">{l}</th>{dist.map((d,i)=><td key={i}>{d.levels[l]} <small>({pctText(d.roster?d.levels[l]/d.roster*100:null)})</small></td>)}</tr>)}
     <tr><th scope="row" className="rowh">Above FC8</th>{dist.map((d,i)=><td key={i}>{d.unsupported.count}</td>)}</tr>
     <tr><th scope="row" className="rowh">Unknown</th>{dist.map((d,i)=><td key={i}>{d.unknown}</td>)}</tr>
     <tr><th scope="row">Roster total</th>{dist.map((d,i)=><td key={i}><b>{d.roster}</b></td>)}</tr></tbody></table></div>
  </details>
 </section>;
}
export {furnaceDistribution};
