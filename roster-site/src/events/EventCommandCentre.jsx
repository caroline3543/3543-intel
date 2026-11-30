import {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import {EVENT_NAMES} from '../../../src/services/eventPlanner.js';
import {eventLeadershipState, indexLeadershipEvents} from '../../../src/services/eventLeadership.js';
import './eventCommandCentre.css';

const LeadershipReports = lazy(() => import('./LeadershipReports.jsx'));
const priority = ['ARC','HOT','RKG','WAR','LUN'];
const filterKey = 'caroline3573-events-alliance';
export const percent = value => value == null ? '—' : value + '%';
const localTime = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
export const utcTime = value => Number.isFinite(value) ? new Date(value).toISOString().slice(0,16).replace('T',' · ') + ' UTC' : 'Schedule unavailable';
export const eventTitle = event => EVENT_NAMES[event.kind] + ' · ' + event.alliance + ' · Legion ' + event.legion;
const countLabel = (number, singular, plural = singular + 's') => number + ' ' + (number === 1 ? singular : plural);
const countdown = (start, now) => {
  const minutes = Math.max(1, Math.ceil((start - now) / 60000));
  const hours = Math.floor(minutes / 60);
  return hours >= 24 ? 'In ' + Math.floor(hours / 24) + 'd ' + hours % 24 + 'h' :
    hours ? 'In ' + hours + 'h ' + minutes % 60 + 'm' : 'In ' + minutes + 'm';
};

function EventSummary({event, now, onPlanner, onReport, calendar = false}) {
  const state = eventLeadershipState(event, now);
  const {metrics} = event;
  const title = eventTitle(event);
  const open = view => onPlanner(event.kind,{alliance:event.alliance,legion:event.legion,view});
  return <details className="command-event">
    <summary>
      <span className="command-event-name"><strong>{title}</strong><small>{utcTime(event.start)}</small>{calendar && state.scheduled && <small>{localTime.format(event.start)} local</small>}</span>
      <span className={state.completion === 100 && state.opened ? 'command-success' : state.needsAttention ? 'command-gold' : 'command-muted'}>
        {state.opened ? state.tasks.at(-1).value : state.ended ? 'Attendance opens soon' :
          state.scheduled ? countdown(event.start, now) : 'Schedule needed'}
      </span>
      {state.opened && <small className="command-event-stats">{percent(metrics.rate)} combatant attendance · {countLabel(metrics.noShows,'no-show')} · {countLabel(metrics.participated,'substitute')} participated</small>}
    </summary>
    <div className="command-event-body">
      {state.scheduled && !calendar && <p className="command-muted">{localTime.format(event.start)} local</p>}
      {event.current && <ul className="command-tasks">
        {state.tasks.map(task => <li key={task.title}><div><strong>{task.title}</strong><small>{task.value}{task.optional ? ' · Optional' : ''}</small></div>
          {task.outstanding && task.view !== 'attendance' && <button type="button" className="command-button" onClick={() => open(task.view)}>Open {task.title.toLowerCase()}</button>}</li>)}
      </ul>}
      <div className="command-actions">
        {event.current && <button type="button" className="command-button" onClick={() => open(state.opened ? 'attendance' : 'players')}>{state.opened ? 'Open attendance' : 'Open planner'}</button>}
        {state.opened && <button type="button" className="command-button" onClick={() => onReport(event.key)}>View attendance report</button>}
        {calendar && state.ended && !state.opened && <small>Attendance opens {utcTime(event.start + 3600000)}</small>}
      </div>
    </div>
  </details>;
}

function EventSection({title, rows, empty, ...props}) {
  return <section className="command-section">
    <h3>{title}</h3>
    {rows.length ? <div className="command-card">{rows.map(event => <EventSummary key={event.key} event={event} {...props}/>)}</div> :
      <p className="command-empty">{empty}</p>}
  </section>;
}

export function EventCommandCentre({workspace, eventCards, onPlanner, onProfile}) {
  const [view, setView] = useState('Overview');
  const [alliance, setAlliance] = useState(() => localStorage.getItem(filterKey) || '');
  const [selected, setSelected] = useState(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const events = useMemo(() => indexLeadershipEvents(workspace),[workspace]);
  const alliances = [...priority, ...new Set([...events.map(event => event.alliance),alliance]
    .filter(tag => tag && !priority.includes(tag)).sort())];
  const filtered = useMemo(() => events.filter(event => !alliance || event.alliance === alliance),[events,alliance]);
  const current = filtered.filter(event => event.current);
  const upcoming = current.filter(event => event.start > now).sort((a,b) => a.start - b.start);
  const attention = current.filter(event => eventLeadershipState(event, now).needsAttention);
  const completed = filtered.filter(event => event.start <= now && event.metrics.completion === 100 && event.plan);
  const selectReport = key => {setSelected(key); setView('Reports');};
  const summaryProps = {now, onPlanner, onReport:selectReport};

  return <section className="command-centre" aria-label="Events">
    <header className="command-heading"><h2>Event Command Centre</h2>
      <label>Alliance<select aria-label="Alliance" value={alliance} onChange={event => {
        setAlliance(event.target.value); localStorage.setItem(filterKey,event.target.value); setSelected(null);
      }}><option value="">All alliances</option>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select></label>
    </header>
    <nav className="command-segments" aria-label="Events views">{['Overview','Calendar','Reports'].map(tab =>
      <button key={tab} type="button" aria-pressed={view === tab} onClick={() => setView(tab)}>{tab}</button>
    )}</nav>
    {view === 'Overview' && <div className="command-grid">
      <EventSection title="Needs attention" rows={attention} empty="No outstanding schedule, registration or attendance tasks." {...summaryProps}/>
      <EventSection title="Upcoming events" rows={upcoming} empty="No upcoming events have been scheduled." {...summaryProps}/>
      <section className="command-section"><h3>Event planners</h3><div className="command-card">
        {eventCards.map(({id,label,description,available,icon}) => <button key={id} type="button" className="command-planner" disabled={!available}
          onClick={() => onPlanner(id,alliance && EVENT_NAMES[id] ? {alliance,legion:1,view:'players'} : null)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg>
          <span><strong>{label}</strong><small>{description}</small></span><span aria-hidden="true">{available ? '›' : 'Locked'}</span>
        </button>)}
      </div></section>
      <EventSection title="Recently completed" rows={completed.slice(0,6)} empty="No completed event attendance yet." {...summaryProps}/>
    </div>}
    {view === 'Calendar' && <div className="command-grid">
      <EventSection title="Upcoming schedule" rows={upcoming} empty="No scheduled upcoming events." calendar {...summaryProps}/>
      <EventSection title="Past events and attendance" rows={filtered.filter(event => event.start <= now).slice(0,12)} empty="No past scheduled events." calendar {...summaryProps}/>
    </div>}
    {view === 'Reports' && <Suspense fallback={<p role="status">Opening reports…</p>}><LeadershipReports
      events={filtered} now={now} selected={selected} onSelect={setSelected} onProfile={onProfile} onPlanner={onPlanner}/></Suspense>}
  </section>;
}
