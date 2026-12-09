import {useMemo} from 'react';
import {combinedRanking,TOP} from '../labyrinth.js';
import {exactNumber,utc} from '../../intelligence/core.js';
import {Id,slotStyle,SLOT_COLOURS} from './parts.jsx';

const dateOnly=iso=>iso?utc(iso).slice(0,10):'date unknown';
function LabChart({rows}){
 const W=660,H=240,L=64,R=14,T=14,B=34;
 const all=rows.flatMap(r=>r.lab.top.map(e=>e.score));
 if(!all.length)return null;
 const hi=Math.max(...all),lo=Math.min(...all);
 const span=Math.max(1,hi-lo);const yMin=Math.max(0,lo-span*.15),yMax=hi+span*.1;
 const x=i=>L+(W-L-R)*(i/(TOP-1)),y=v=>T+(H-T-B)*(1-(v-yMin)/(yMax-yMin));
 const summary=rows.map(r=>r.source.short+': '+(r.lab.available?'best '+exactNumber(r.lab.top[0].score)+', '+r.lab.available+' of '+TOP+' scores':'no scores')).join('. ');
 return <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={'Labyrinth score by rank. '+summary+'. The table view lists every value.'} style={{width:'100%',height:'auto',marginTop:8}}>
  {[0,1,2,3].map(i=>{const v=yMin+(yMax-yMin)*i/3;return <g key={i}><line x1={L} x2={W-R} y1={y(v)} y2={y(v)} stroke="var(--line)"/><text x={L-6} y={y(v)+4} fill="var(--muted)" fontSize="11" textAnchor="end">{exactNumber(Math.round(v))}</text></g>;})}
  {Array.from({length:TOP},(_,i)=><text key={i} x={x(i)} y={H-12} fill="var(--muted)" fontSize="12" textAnchor="middle">{i+1}</text>)}
  <text x={(L+W-R)/2} y={H-1} fill="var(--muted)" fontSize="11" textAnchor="middle">Rank within roster</text>
  {rows.map((r,si)=>{const pts=r.lab.top.map((e,i)=>[x(i),y(e.score)]);
   return <g key={r.source.id} style={{color:SLOT_COLOURS[si%4]}}><polyline fill="none" stroke={SLOT_COLOURS[si%4]} strokeWidth="2.5" points={pts.map(p=>p.join(',')).join(' ')}/>
    {pts.map((p,i)=>si%4===0?<circle key={i} cx={p[0]} cy={p[1]} r="4" fill={SLOT_COLOURS[si%4]}/>:si%4===1?<rect key={i} x={p[0]-4} y={p[1]-4} width="8" height="8" fill={SLOT_COLOURS[si%4]}/>:si%4===2?<polygon key={i} points={`${p[0]},${p[1]-5} ${p[0]+5},${p[1]+4} ${p[0]-5},${p[1]+4}`} fill={SLOT_COLOURS[si%4]}/>:<polygon key={i} points={`${p[0]},${p[1]-5} ${p[0]+5},${p[1]} ${p[0]},${p[1]+5} ${p[0]-5},${p[1]}`} fill={SLOT_COLOURS[si%4]}/>)}</g>;})}
 </svg>;
}
export function Labyrinth({rows,labWarnings,uiState,setUi}){
 const view=uiState.labView;
 const ranking=useMemo(()=>combinedRanking(rows.map(r=>({source:r.source.short,entries:r.lab.all}))),[rows]);
 const statusText=r=>r.lab.status==='verified'?'Verified top 10':r.lab.status==='partial'?r.lab.available+' of '+TOP+' scores available · positions '+(r.lab.available+1)+'–'+TOP+' unavailable':'No individual scores available';
 return <section id="cmp-lab" className="cmp-sec" aria-labelledby="cmp-lab-h" tabIndex={-1}>
  <header><h2 id="cmp-lab-h">Top 10 Labyrinth</h2>
   <div className="seg" role="group" aria-label="Labyrinth view">{[['side','Side by side'],['all','All ranked'],['chart','Chart']].map(([id,t])=><button type="button" key={id} aria-pressed={view===id} onClick={()=>setUi({labView:id})}>{t}</button>)}</div></header>
  {labWarnings.map((w,i)=><div className="cmp-notice" key={i} role="note">{w}</div>)}
  {view==='side'&&<div className="cmp-scroll cmp-sticky cmp-lab" tabIndex={0} role="region" aria-label="Top 10 Labyrinth scores, scrollable"><table>
   <caption>Highest verified individual scores in each selected roster. Scores are exact.</caption>
   <thead><tr><th scope="col"><span aria-hidden="true">#</span><span className="sr">Rank</span></th>{rows.map((r,i)=><th scope="col" key={r.source.id}><Id source={r.source} i={i}/></th>)}</tr></thead>
   <tbody>{Array.from({length:TOP},(_,p)=><tr key={p}><th scope="row" style={{fontWeight:500,color:'var(--text)'}}>{p+1}</th>{rows.map(r=>{const e=r.lab.positions[p];
    return e?<td key={r.source.id}><span className="who" title={e.name}>{e.name}</span><b>{exactNumber(e.score)}</b></td>:<td key={r.source.id} className="na"><span className="who">Unavailable</span>—</td>;})}</tr>)}</tbody></table></div>}
  {view==='all'&&<div className="cmp-scroll cmp-sticky cmp-lab long" tabIndex={0} role="region" aria-label="All ranked Labyrinth scores, scrollable"><table>
   <caption>Every available individual score, once per player. If a player is in more than one selected roster, the highest score is ranked and the others are listed with their source and date.</caption>
   <thead><tr><th scope="col">Rank</th><th scope="col" style={{textAlign:'left'}}>Player</th><th scope="col">Score</th></tr></thead>
   <tbody>{ranking.length?ranking.map(r=><tr key={r.fid}><th scope="row" style={{fontWeight:500,color:'var(--text)'}}>{r.rank}</th>
    <td style={{textAlign:'left'}}><b>{r.name}</b><small style={{display:'block'}}>{r.source} · {dateOnly(r.at)}</small>{r.others.map((o,i)=><small key={i} style={{display:'block',color:'var(--warn)'}}>Also in {o.source}: {exactNumber(o.score)} · {dateOnly(o.at)}</small>)}</td>
    <td><b>{exactNumber(r.score)}</b></td></tr>):<tr><td colSpan={3} className="na">No individual scores available.</td></tr>}</tbody></table></div>}
  {view==='chart'&&<LabChart rows={rows}/>}
  <p className="muted" style={{marginTop:8,fontSize:12.5}}>{rows.map(r=>r.source.short+': '+statusText(r)).join(' · ')}</p>
  <details><summary>About these scores</summary><p className="muted">Individual scores come from published state rankings, so a player outside the published list has no score here. Missing scores are never shown as zero.</p></details>
 </section>;
}
