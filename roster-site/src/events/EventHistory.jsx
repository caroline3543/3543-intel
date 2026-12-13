import {useEffect, useRef} from 'react';
import {kinds, legionKind, stateWide} from './history.js';
import './eventHistory.css';

const month = new Intl.DateTimeFormat('en-NZ',{month:'long',year:'numeric',timeZone:'UTC'});
const weekday = new Intl.DateTimeFormat('en-NZ',{weekday:'short',timeZone:'UTC'});
const compact = new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1});
const known = v => v && v.total > 0 && v.known === v.total;
// Power lost to no-shows and regained by participating substitutes (only when every reading is known).
function powerLine(power) {
  if (!power) return null;
  const parts = [];
  if (known(power.noShows)) parts.push(['eh-miss', '−'+compact.format(power.noShows.value)+' lost to absences']);
  if (known(power.substitutes)) parts.push(['eh-good', '+'+compact.format(power.substitutes.value)+' regained by substitutes']);
  if (power.retained != null) parts.push(['', power.retained+'% power retained']);
  return parts.length ? parts : null;
}

function HistoryCard({event, showAlliance, open}) {
  const {rows, date, time, legion, alliance, method, rate, power} = event;
  const impact = powerLine(power);
  const counts = new Map();
  for (const row of rows) counts.set(row.status, (counts.get(row.status)||0)+1);
  const attended = (counts.get('attended')||0)+(counts.get('participated')||0);
  const missed = counts.get('no-show')||0;
  const pending = counts.get('pending')||0;
  const outcomes = [
    [attended,'attended'], [missed, missed===1?'no-show':'no-shows'],
    [counts.get('excused'),'excused'], [counts.get('not-called'),'not called up'],
    [counts.get('unknown'),'unknown']
  ].filter(([n])=>n);
  const roster = method==='full'?'Full roster':method==='absent'?'Absences only':'Partial roster';
  const label = [showAlliance&&alliance,legion&&'Legion '+legion,time&&time+' UTC'].filter(Boolean).join(' · ');
  return <button type="button" className="eh-card" data-date={date} onClick={()=>open(event)}>
    <time dateTime={date}><span>{weekday.format(new Date(date))}</span>{Number(date.slice(-2))}</time>
    <span className="eh-body">
      <strong>{label||'Time unknown'}</strong>
      <span className="eh-meta">{roster} · <span className={pending?'eh-wait':''}>{!rows.length?'No records':pending?pending+' to review':'Reviewed'}</span></span>
      {!!outcomes.length&&<span className="eh-counts">{outcomes.map(([n,label],i)=>
        <span key={label}>{i>0?'· ':''}<span className={label==='attended'?'eh-good':label.startsWith('no-show')?'eh-miss':''}>{n} {label}</span></span>)}</span>}
      {impact&&<span className="eh-counts eh-power">{impact.map(([tone,text],i)=><span key={text}>{i>0?'· ':''}<span className={tone}>{text}</span></span>)}</span>}
      {method==='full'&&!pending&&attended+missed>0&&<span className="eh-bar" aria-hidden="true"><span style={{width:100*attended/(attended+missed)+'%'}}/></span>}
    </span>
    {rate != null && <strong className="eh-rate" data-tone={rate >= 90 ? 'good' : 'caution'} aria-label={rate+'% attendance'}>{rate}%</strong>}
    <span className="eh-arrow" aria-hidden="true">›</span>
  </button>;
}

export function EventHistory({kind,alliance,legion,setLegion,events,open,back,record,children}) {
  const heading=useRef(null);
  useEffect(()=>{heading.current.focus({preventScroll:true})},[]);
  const groups = new Map();
  for(const e of events){
    const key=e.date.slice(0,7);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(e);
  }
  return <section className="eh-page" aria-label="Event history">
    <button className="eh-back" onClick={back}><span aria-hidden="true">‹</span> Events</button>
    <header>
      <div><h2 ref={heading} tabIndex={-1}>Event history</h2>
      <p>{kinds[kind]} · {stateWide(kind)?'State-wide':alliance||'All alliances'}</p></div>
      <button className="eh-add" onClick={record}><span aria-hidden="true">+</span> Record event</button>
    </header>
    {legionKind(kind)&&<div className="eh-filters" role="group" aria-label="Legion">
      {[0,1,2].map(n=><button key={n} aria-pressed={legion===n} onClick={()=>setLegion(n)}>{n?'Legion '+n:'All legions'}</button>)}
    </div>}
    {children}
    {!events.length&&<p className="eh-empty">No events recorded{legion?' for Legion '+legion:''}.</p>}
    {[...groups].map(([key,rows])=><section className="eh-month" key={key}>
      <h3>{month.format(new Date(key+'-01'))}</h3>
      {rows.map(e=><HistoryCard key={e.id} event={e} showAlliance={!alliance} open={open}/>)}
    </section>)}
  </section>;
}
