import {useEffect, useRef} from 'react';
import {kinds, legionKind, stateWide, ledgerAttendance} from './history.js';
import './eventHistory.css';

const month = new Intl.DateTimeFormat('en-NZ',{month:'long',year:'numeric',timeZone:'UTC'});
const weekday = new Intl.DateTimeFormat('en-NZ',{weekday:'short',timeZone:'UTC'});

function LedgerRow({event, showAlliance, open}) {
  const {time, legion, alliance, kind} = event;
  const a = ledgerAttendance(event);
  const name = [showAlliance && alliance, legion ? 'Legion '+legion : !legionKind(kind) && kinds[kind]].filter(Boolean).join(' · ') || kinds[kind];
  const when = time ? time+' UTC' : 'Time not recorded';
  return <button type="button" className="eh-row" onClick={() => open(event)}
    aria-label={[name, when, a.rate != null ? a.rate+'% attendance' : a.status].join(', ')}>
    <span className="eh-what"><strong>{name}</strong><span>{when}</span></span>
    <span className="eh-value" data-tone={a.tone}>{a.rate != null ? a.rate+'%' : a.status}</span>
    <svg className="eh-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>
  </button>;
}

// One date marker for all events on that day.
function DateGroup({date, events, showAlliance, open}) {
  const d = new Date(date+'T00:00:00Z');
  return <div className="eh-date" data-date={date} role="group" aria-label={d.toLocaleDateString('en-NZ',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})}>
    <span className="eh-day" aria-hidden="true"><span>{weekday.format(d)}</span><strong>{d.getUTCDate()}</strong></span>
    <div className="eh-events">{events.map(e => <LedgerRow key={e.id} event={e} showAlliance={showAlliance(e)} open={open}/>)}</div>
  </div>;
}

export function EventHistory({kind,alliance,legion,setLegion,events,open,back,record,children}) {
  const heading=useRef(null);
  useEffect(()=>{heading.current.focus({preventScroll:true})},[]);
  // Newest first; events on the same day keep their latest time first.
  const sorted=[...events].sort((a,b)=>b.date.localeCompare(a.date)||(b.time||'').localeCompare(a.time||''));
  const groups = new Map();
  for(const e of sorted){
    const key=e.date.slice(0,7);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(e);
  }
  return <section className="eh-page" aria-label="Event history">
    <button className="eh-back" onClick={back}><span aria-hidden="true">‹</span> Events</button>
    <header>
      <div><h2 ref={heading} tabIndex={-1}>Event history</h2>
      <p>{kinds[kind]} · {stateWide(kind)?'State-wide':alliance||'All alliances'}</p></div>
      <button className="eh-add" onClick={record}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Record event</button>
    </header>
    {legionKind(kind)&&<div className="eh-segments" role="group" aria-label="Legion">
      {[0,1,2].map(n=><button key={n} aria-pressed={legion===n} onClick={()=>setLegion(n)}>{n?'Legion '+n:'All legions'}</button>)}
    </div>}
    {children}
    {!events.length&&<p className="eh-empty">No events recorded{legion?' for Legion '+legion:''}.</p>}
    {[...groups].map(([key,rows],m)=>{
      const days=[];for(const e of rows){const last=days[days.length-1];if(last&&last.date===e.date)last.events.push(e);else days.push({date:e.date,events:[e]});}
      return <section className="eh-month" key={key} aria-label={month.format(new Date(key+'-01T00:00:00Z'))}>
        <h3><span>{month.format(new Date(key+'-01T00:00:00Z'))}</span>{m===0&&<span className="eh-col">Attendance</span>}</h3>
        <div className="eh-surface">{days.map(d=><DateGroup key={d.date} date={d.date} events={d.events} showAlliance={e=>!alliance&&!stateWide(e.kind)} open={open}/>)}</div>
      </section>;})}
  </section>;
}

// Compact row for an unfinished recording, shown above the ledger.
export function UnfinishedRecord({draft, onResume}) {
  const d = draft.date ? new Date(draft.date+'T00:00:00Z').toLocaleDateString('en-NZ',{day:'numeric',month:'short',timeZone:'UTC'}) : 'Date not set';
  const detail = [d, draft.legion && 'Legion '+draft.legion, draft.time ? draft.time+' UTC' : 'Time not recorded'].filter(Boolean).join(' · ');
  return <div className="eh-draft">
    <svg className="eh-draft-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.6a2.1 2.1 0 1 1 3 3L12 15l-4 1 1-4Z"/></svg>
    <span className="eh-draft-text"><strong>Unfinished record <span className="eh-badge">Draft</span></strong><span>{detail}</span></span>
    <button type="button" className="eh-resume" onClick={onResume} aria-label={'Resume unfinished record, '+detail}>Resume
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></button>
  </div>;
}
