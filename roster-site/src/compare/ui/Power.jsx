import {formatPower} from '../power.js';
import {Id,slotStyle,plural} from './parts.jsx';
export function Power({rows}){
 const max=Math.max(1,...rows.map(r=>r.power.total));
 const anyPartial=rows.some(r=>r.power.missing>0);
 return <section id="cmp-power" className="cmp-sec" aria-labelledby="cmp-power-h">
  <header><h2 id="cmp-power-h">City power</h2></header>
  <div className="cmp-powers">{rows.map((r,i)=>{const p=r.power;return <div className="cmp-result" key={r.source.id}>
   <div className="top"><Id source={r.source} i={i}/><span><b className="cmp-big num" style={{fontSize:23}}>{p.known?formatPower(p.total):'—'}</b>{' '}<small>{p.missing>0?'recorded total':'total'}</small></span></div>
   <div className="cmp-track" role="img" aria-label={r.source.short+': '+(p.known?formatPower(p.total):'no power recorded')}><i className={'cmp-fill k'+(i%4)} style={{...slotStyle(i),width:(p.total/max*100)+'%'}}/></div>
   <small className="num">{p.known?formatPower(p.average)+' average per player':'No power recorded'} · {plural(p.roster,'player')} in roster</small>
   {p.missing>0&&<small className="cmp-flag" style={{display:'block'}}>{p.known?'Average uses the '+p.known+' players with power recorded. ':''}{plural(p.missing,'player')} without power information, so this is not the whole alliance’s power.</small>}
  </div>;})}</div>
  <small className="muted">{anyPartial?'Totals count recorded power only. ':''}Different roster sizes affect total power; the average shows strength per player.</small>
 </section>;
}
