import {formatPower} from '../power.js';
import {Id,slotStyle} from './parts.jsx';
export function Power({rows}){
 const max=Math.max(1,...rows.map(r=>r.power.total));
 const anyPartial=rows.some(r=>r.power.missing>0);
 return <section id="cmp-power" className="cmp-sec" aria-labelledby="cmp-power-h" tabIndex={-1}>
  <header><h2 id="cmp-power-h">City power</h2></header>
  {rows.map((r,i)=>{const p=r.power;return <div className="cmp-power" key={r.source.id}>
   <div className="top"><Id source={r.source} i={i}/><b className="num">{p.known?formatPower(p.total):'—'}{p.missing>0&&<small> recorded</small>}</b></div>
   <div className="cmp-track thin" role="img" aria-label={r.source.short+': '+(p.known?formatPower(p.total)+(p.missing>0?' recorded':''):'no power recorded')}><i className={'cmp-fill k'+(i%4)} style={{...slotStyle(i),width:(p.total/max*100)+'%'}}/></div>
   <small className="num">{p.known?formatPower(p.average)+' average':'No power recorded'} · {p.roster} players{p.missing>0&&<span className="cmp-flag"> · average over the {p.known} with power recorded; {p.missing} missing, so this is not the whole alliance</span>}</small>
  </div>;})}
  <small className="muted">Different roster sizes affect total power.{anyPartial?' Totals count recorded power only.':''}</small>
 </section>;
}
