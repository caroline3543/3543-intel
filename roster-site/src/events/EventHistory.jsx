import {useEffect, useRef} from 'react';
import {kinds, legionKind, stateWide, ledgerAttendance} from './history.js';
import {battleSummary} from './battleInfo.js';
import {KIND_ICON_PATHS} from './eventPresentation.js';
import './eventHistory.css';

const month = new Intl.DateTimeFormat('en-NZ',{month:'long',year:'numeric',timeZone:'UTC'});
const weekday = new Intl.DateTimeFormat('en-NZ',{weekday:'short',timeZone:'UTC'});
const longDay = {weekday:'long',day:'numeric',month:'long',timeZone:'UTC'};

const Chevron = () => <svg className="eh-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>;
const KindIcon = ({kind}) => KIND_ICON_PATHS[kind] ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={KIND_ICON_PATHS[kind]}/></svg> : null;

// One legion or session: event details | battle result | attendance.
function LedgerRow({event, open}) {
  const a = ledgerAttendance(event), b = battleSummary(event);
  const legion = event.legion ? 'Legion '+event.legion : '';
  const when = event.time ? event.time+' UTC' : 'Time not recorded';
  const value = a.rate != null ? a.rate+'%' : a.status;
  return <button type="button" className="eh-row" onClick={() => open(event)}
    aria-label={[kinds[event.kind], legion, when, b.result, b.opponent && 'versus '+b.opponent, a.rate != null ? a.rate+'% attendance' : a.status].filter(Boolean).join(', ')}>
    <span className="eh-what">{legion && <strong>{legion}</strong>}<span>{when}</span></span>
    <span className="eh-battle">{b.result && <strong data-tone={b.tone}>{b.result}</strong>}{b.opponent && <span>{b.opponent}</span>}</span>
    <span className="eh-value" data-tone={a.tone}>{value}</span>
    <Chevron/>
  </button>;
}

// Same date, same event and same alliance: one date, one heading and one accent line; each legion is a row.
function Group({group, showAlliance, open}) {
  const d = new Date(group.date+'T00:00:00Z');
  return <div className="eh-group" role="group" aria-label={[kinds[group.kind], showAlliance && group.alliance, d.toLocaleDateString('en-NZ',longDay)].filter(Boolean).join(', ')}>
    <span className="eh-day" aria-hidden="true"><span>{weekday.format(d)}</span><strong>{d.getUTCDate()}</strong></span>
    <div className="eh-events">
      <div className="eh-kind"><KindIcon kind={group.kind}/><strong>{kinds[group.kind]}</strong>{showAlliance && group.alliance && <span>{group.alliance}</span>}</div>
      {group.rows.map(e => <LedgerRow key={e.id} event={e} open={open}/>)}
    </div>
  </div>;
}

// Groups one month's events (already newest first) by date, event and alliance.
function groupsOf(rows) {
  const out = [], byKey = new Map();
  for (const e of rows) {
    const key = [e.date, e.kind, e.alliance || ''].join('|');
    if (!byKey.has(key)) { const g = {key, date: e.date, kind: e.kind, alliance: e.alliance || '', rows: []}; byKey.set(key, g); out.push(g); }
    byKey.get(key).rows.push(e);
  }
  for (const g of out) g.rows.sort((a, b) => (a.legion || 0) - (b.legion || 0) || (b.time || '').localeCompare(a.time || ''));
  return out;
}

export function EventHistory({kind,kindOptions=[],setKind,alliance,legion,setLegion,events,open,back,record,children}) {
  const heading=useRef(null);
  useEffect(()=>{heading.current.focus({preventScroll:true})},[]);
  // Newest first; events on the same day keep their latest time first.
  const sorted=[...events].sort((a,b)=>b.date.localeCompare(a.date)||(b.time||'').localeCompare(a.time||''));
  const months = new Map();
  for(const e of sorted){
    const key=e.date.slice(0,7);
    if(!months.has(key))months.set(key,[]);
    months.get(key).push(e);
  }
  const scope = kind && stateWide(kind) ? 'State-wide' : alliance || 'All alliances';
  return <section className="eh-page" aria-label="Event history">
    <button className="eh-back" onClick={back}><span aria-hidden="true">‹</span> Events</button>
    <header>
      <div><h2 ref={heading} tabIndex={-1}>Event history</h2>
      <p>{[kind ? kinds[kind] : 'All events', scope, legionKind(kind) && legion ? 'Legion '+legion : ''].filter(Boolean).join(' · ')}</p></div>
      <button className="eh-add" onClick={record}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Record event</button>
    </header>
    {setKind && kindOptions.length > 1 && <div className="eh-pills" role="group" aria-label="Event type">
      {[['', 'All events'], ...kindOptions.map(k => [k, kinds[k]])].map(([k, label]) =>
        <button key={k || 'all'} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>)}
    </div>}
    {legionKind(kind)&&<div className="eh-segments" role="group" aria-label="Legion">
      {[0,1,2].map(n=><button key={n} aria-pressed={legion===n} onClick={()=>setLegion(n)}>{n?'Legion '+n:'All legions'}</button>)}
    </div>}
    {children}
    {!events.length&&<p className="eh-empty">No events recorded{legion&&legionKind(kind)?' for Legion '+legion:''}.</p>}
    {[...months].map(([key,rows])=>
      <section className="eh-month" key={key} aria-label={month.format(new Date(key+'-01T00:00:00Z'))}>
        <h3><span>{month.format(new Date(key+'-01T00:00:00Z'))}</span></h3>
        <div className="eh-surface">{groupsOf(rows).map(g=><Group key={g.key} group={g} showAlliance={!alliance&&!stateWide(g.kind)} open={open}/>)}</div>
      </section>)}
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
