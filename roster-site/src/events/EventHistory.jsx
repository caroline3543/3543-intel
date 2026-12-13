import {useEffect, useRef} from 'react';
import {kinds, legionKind, stateWide} from './history.js';
import {legionTitle, noShowLabel, percent, utcTime} from './eventPresentation.js';
import './eventHistory.css';

const month = new Intl.DateTimeFormat('en-NZ',{month:'long',year:'numeric',timeZone:'UTC'});
const weekday = new Intl.DateTimeFormat('en-NZ',{weekday:'short',timeZone:'UTC'});

function HistoryCard({event, showAlliance, open}) {
  const {rows, date, time, legion, alliance, method} = event;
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
      {method==='full'&&!pending&&attended+missed>0&&<span className="eh-bar" aria-hidden="true"><span style={{width:100*attended/(attended+missed)+'%'}}/></span>}
    </span>
    <span className="eh-arrow" aria-hidden="true">›</span>
  </button>;
}

// A planner battle keeps the original previous-battles row: legion, time and no-shows, with the attendance rate.
function PlannerRow({event, open}) {
  return <button type="button" className="events-legion-row" onClick={()=>open(event)}>
    <span><strong>{legionTitle(event)}</strong><small>{utcTime(event.start)} · <span className={event.noShows ? 'command-danger' : undefined}>{noShowLabel(event.noShows)}</span></small></span>
    <strong className="events-rate" data-tone={event.rate == null ? undefined : event.rate >= 90 ? 'good' : 'caution'}>{percent(event.rate)}</strong>
    <span className="events-chevron"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></span>
  </button>;
}
// Consecutive planner battles share one list card, as before; recorded events keep their own cards.
function MonthRows({rows, showAlliance, open}) {
  const out = [];
  for (const e of rows) {
    const last = out[out.length-1];
    if (e.planner) { if (Array.isArray(last)) last.push(e); else out.push([e]); }
    else out.push(e);
  }
  return out.map(item => Array.isArray(item)
    ? <div key={item[0].id} className="command-card events-previous-list">{item.map(e=><PlannerRow key={e.id} event={e} open={open}/>)}</div>
    : <HistoryCard key={item.id} event={item} showAlliance={showAlliance} open={open}/>);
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
      <MonthRows rows={rows} showAlliance={!alliance} open={open}/>
    </section>)}
  </section>;
}
