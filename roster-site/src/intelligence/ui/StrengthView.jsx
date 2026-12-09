import {exactNumber,signed} from '../core.js';
import {Notice} from './parts.jsx';

const pctText=m=>m.matched===0?'No comparable players':m.percent==null?(m.zeroBaseline?'No percentage (baseline was zero)':'—'):(m.percent>0?'+':m.percent<0?'−':'')+Math.abs(m.percent).toFixed(1)+'%';
function Coverage({m}){
 const bits=[m.matched+' of '+m.cohort+' players matched'];
 if(m.missingBase)bits.push(m.missingBase+' had no score at capture');
 if(m.missingLatest)bits.push(m.missingLatest+' not observed since');
 if(m.olderThanBaseline)bits.push(m.olderThanBaseline+' latest older than capture');
 if(m.stale)bits.push(m.stale+' stale (over 6h old)');
 return <small className="muted" style={{display:'block'}}>{bits.join(' · ')}</small>;
}
function Pair({m,title}){
 const max=Math.max(m.baseline,m.latest,1);
 return <section className="section" aria-label={title}>
  <h3>{title}</h3>
  {m.matched===0?<p className="muted">No comparable players yet. {m.missingBase?'Capture had no values for this measure.':'Refresh to retrieve newer observations.'}</p>:<>
   <p className="muted">At capture · {exactNumber(m.baseline)}</p><div className="intel-bar"><i style={{width:m.baseline/max*100+'%'}}/></div>
   <p className={m.delta<0?'warn':'green'}>Latest · {exactNumber(m.latest)} <small>({signed(m.delta)} · {pctText(m)})</small></p><div className="intel-bar good"><i style={{width:m.latest/max*100+'%'}}/></div>
   <small className="muted">{m.upgraded} improved · {m.declined} declined · {m.unchanged} unchanged</small></>}
  <Coverage m={m}/>
 </section>;
}
function List({title,rows,sign}){
 if(!rows?.length)return null;
 return <div><small className="muted">{title}</small>{rows.map(r=><div className="intel-kv" key={r.fid}><span className="intel-name">{r.name}</span><span className={sign>0?'green':'warn'}>{signed(r.delta)}</span></div>)}</div>;
}
export function StrengthView({st,combined}){
 const lab=st.metrics.lab,pw=st.metrics.power,tp=st.metrics.troopPower;
 return <div>
  <h2>Strength progression</h2>
  <small className="muted">Matched players only: each player is compared with their own captured values, using comparable observations. Unknown values are excluded, never counted as zero.</small>
  <Pair m={lab} title="Combined Labyrinth score"/>
  {[10,30].map(n=>{const t=lab.top[n];return t&&<div className="intel-kv" key={n} style={{marginTop:8}}><span>Top {n} at capture{t.complete?'':' ('+t.matched+'/'+Math.min(n,t.available)+' comparable)'}</span><span>{t.matched?exactNumber(t.baseline)+' → '+exactNumber(t.latest):'Not comparable'}{t.matched>0&&<small className="muted"> · {t.percent==null?signed(t.delta):(t.percent>0?'+':'')+t.percent.toFixed(1)+'%'}</small>}</span></div>;})}
  <Pair m={pw} title="Combined city power"/>
  <Pair m={tp} title="Available troop power"/>
  {tp.matched===0&&tp.missingBase===tp.cohort&&<small className="muted">Troop power is only known for players on the state’s published troop-power ranking.</small>}
  <section className="section"><h3>Furnace progression</h3>
   <p>{st.furnace.upgraded} upgraded{st.furnace.downgraded?' · '+st.furnace.downgraded+' lower':''} <small className="muted">of {st.furnace.matched} matched</small></p>
   <small className="muted">{st.furnace.missing} players without a furnace level at capture or latest.</small>
   <List title="Largest furnace gains" rows={st.furnace.largest.map(r=>({fid:r.fid,name:r.name+' ('+r.from+' → '+r.to+')',delta:r.steps}))} sign={1}/></section>
  <section className="section"><h3>Known troop tiers</h3>
   <p>{st.tiers.knownAtCapture} of {st.tiers.cohort} players had tiers recorded at capture.</p>
   {st.tiers.changed.length>0?st.tiers.changed.map(c=><div key={c.fid} className="intel-kv"><span className="intel-name">{c.name}</span><span>{c.diffs.map(d=>d.troop+' '+d.from+' → '+d.to).join(', ')}</span></div>):<small className="muted">No recorded tier changes. Tiers come from manual entry only.</small>}</section>
  <section className="section"><h3>Largest individual changes</h3><div className="stack">
   <List title="Labyrinth improvements" rows={st.improvements.lab} sign={1}/><List title="Labyrinth declines" rows={st.declines.lab} sign={-1}/>
   <List title="City power improvements" rows={st.improvements.power} sign={1}/><List title="City power declines" rows={st.declines.power} sign={-1}/>
   {!st.improvements.lab.length&&!st.declines.lab.length&&!st.improvements.power.length&&!st.declines.power.length&&<small className="muted">No comparable changes yet.</small>}</div></section>
  {combined&&<Notice>Combined roster: each player counts once, compared with their earliest capture.</Notice>}
 </div>;
}
