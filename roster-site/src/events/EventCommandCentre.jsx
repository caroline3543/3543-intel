import {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {AttendanceIcon} from '../../../src/components/players/AttendanceIcon.jsx';
import {EVENT_NAMES, attendanceLabel} from '../../../src/services/eventPlanner.js';
import {eventLeadershipState, groupLeadershipEvents, indexLeadershipEvents, leadershipWatchlist} from '../../../src/services/eventLeadership.js';
import {eventTitle, legionTitle, noShowLabel, percent, playerName, utcTime} from './eventPresentation.js';
import {ShareReport} from './ShareReport.jsx';
import './eventCommandCentre.css';

const LeadershipReports = lazy(() => import('./LeadershipReports.jsx'));
const priority = ['ARC','HOT','RKG','WAR','LUN'];
const filterKey = 'caroline3573-events-alliance';
const monthFormat = new Intl.DateTimeFormat('en-NZ',{month:'short',timeZone:'UTC'});
const localTime = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
const plannerTarget = (event,view) => ({alliance:event.alliance,legion:event.legion,view});

function InlineAttendance({event,onProfile,onPlanner,onReport}) {
  const {metrics,rows} = event;
  const absences = rows.filter(({record,status}) => record.role === 'join' && status === 'no-show');
  const names = absences.map(playerName);
  const summary = [
    eventTitle(event), utcTime(event.start),
    metrics.attended + '/' + metrics.sample + ' eligible combatants attended',
    absences.length ? noShowLabel(absences.length) + ': ' + names.join(', ') : 'No no-shows recorded',
  ].join('\n');

  return <div className="events-inline">
    <p><strong>{metrics.attended} of {metrics.sample}</strong> eligible combatants attended</p>
    {absences.length ? <ul aria-label="Absent players">{absences.map(row => {
      const identity = <><PlayerAvatar player={row.player} size={28}/><span>{playerName(row)}</span><AttendanceIcon status="no-show" size={15}/></>;
      return <li key={row.id}>{row.player
        ? <button type="button" className="events-absence" onClick={() => onProfile(row.player.id)}>{identity}</button>
        : <div className="events-absence">{identity}</div>}</li>;
    })}</ul> : <small>No no-shows recorded.</small>}
    <div className="command-actions">
      <ShareReport text={summary} label="Copy summary"/>
      <button type="button" className="events-secondary" onClick={() => onReport(event.key)}>Event details</button>
      {event.current && <button type="button" className="events-secondary" onClick={() => onPlanner(event.kind,plannerTarget(event,'attendance'))}>Open attendance</button>}
    </div>
  </div>;
}

function PlannerCard({card,events,alliance,now,expanded,onExpand,onPlanner,onProfile,onReport}) {
  const {id,label,description,available,icon} = card;
  const scoped = events.filter(event => event.kind === id);
  const recentByLegion = new Map();
  for (const event of scoped) {
    const key = legionTitle(event);
    if (event.start <= now && event.metrics.resolved > 0 && !recentByLegion.has(key)) recentByLegion.set(key,event);
  }
  const recent = [...recentByLegion.values()].sort((a,b) => a.alliance.localeCompare(b.alliance) || a.legion-b.legion);
  const attention = scoped.filter(event => event.current)
    .flatMap(event => eventLeadershipState(event,now).tasks.filter(task => task.outstanding && !task.optional).map(task => ({event,task})));
  return <article className="command-card events-card" aria-label={label}>
    <button type="button" className="command-planner events-card-heading" disabled={!available}
      onClick={() => onPlanner(id,alliance && EVENT_NAMES[id] ? {alliance,legion:1,view:'players'} : null)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg>
      <strong>{label}</strong>
      {EVENT_NAMES[id] ? <span aria-hidden="true">›</span> : <small>{description}</small>}
    </button>
    {attention.length > 0 && <details className="events-task-list">
      <summary>{attention.length} outstanding {attention.length === 1 ? 'task' : 'tasks'}</summary>
      {attention.map(({event,task}) => <button key={event.key+task.title} type="button" className="events-secondary"
        onClick={() => onPlanner(id,plannerTarget(event,task.view))}>{legionTitle(event)} · {task.value}</button>)}
    </details>}
    {recent.map(event => {
      const open = expanded === event.key;
      return <div className="events-legion" key={event.key}>
        <button className="events-legion-row" type="button" aria-expanded={open}
          onClick={() => onExpand(open ? null : event.key)}>
          <span><strong>{legionTitle(event)}</strong><small className={event.metrics.noShows ? 'command-danger' : undefined}>{noShowLabel(event.metrics.noShows)}</small></span>
          <strong className="events-rate">{percent(event.metrics.rate)}</strong><span className="events-chevron" aria-hidden="true">{open ? '⌄' : '›'}</span>
        </button>
        {open && <InlineAttendance event={event} onProfile={onProfile} onPlanner={onPlanner} onReport={onReport}/>}
      </div>;
    })}
  </article>;
}

function Schedule({events,onPlanner}) {
  if (!events.length) return <p className="command-empty">No upcoming events scheduled.</p>;
  return <div className="command-card events-schedule" aria-label="Upcoming events">
    {events.map(event => {
      const stamp = new Date(event.start);
      return <button type="button" className="events-calendar-row" key={event.key} onClick={() => onPlanner(event.kind,plannerTarget(event,'players'))}>
        <span className="events-date"><strong>{stamp.getUTCDate()}</strong><small>{monthFormat.format(stamp)}</small></span>
        <span><strong>{EVENT_NAMES[event.kind]}</strong><small>{legionTitle(event)}</small></span>
        <time dateTime={stamp.toISOString()} title={localTime.format(stamp)}>{stamp.toISOString().slice(11,16)} UTC</time>
      </button>;
    })}
  </div>;
}

function Reliability({events,alliance,now,onProfile,onReport,onAnalytics}) {
  const historical = events.filter(event => Number.isFinite(event.start) && event.start <= now);
  const totals = new Map(groupLeadershipEvents(historical,event => event.alliance).map(group => [group.label,group.metrics]));
  const threshold = Number(localStorage.getItem('caroline3573-repeat-no-show')) || 2;
  const players = leadershipWatchlist(historical,'all',now)
    .filter(row => row.metrics.noShows >= threshold)
    .sort((a,b) => b.metrics.noShows-a.metrics.noShows || a.metrics.rate-b.metrics.rate || playerName(a).localeCompare(playerName(b)));
  return <div className="events-stack">
    <section className="events-reliability">
      <h3>Alliance attendance</h3>
      <div className="command-card">
        {(alliance ? [alliance] : priority).map(tag => {
          const metrics = totals.get(tag);
          return <div className="events-alliance-row" key={tag}>
            <strong>{tag}</strong>
            {metrics?.sample ? <progress aria-label={tag+' combatant attendance'} value={metrics.attended} max={metrics.sample}/> : <span className="events-empty-bar" aria-hidden="true"/>}
            <strong className="events-rate">{metrics?.sample ? percent(metrics.rate) : <small>Unavailable</small>}</strong>
          </div>;
        })}
      </div>
    </section>
    <section className="events-reliability">
      <h3>Repeat no-shows</h3>
      <div className="command-card">
        {players.length ? players.map(row => <details className="events-repeat" key={row.id}>
          <summary>
            <PlayerAvatar player={row.player} size={32}/>
            <span><strong>{playerName(row)}</strong><small>{row.player?.allianceTag || '—'} · <span className="command-danger">{noShowLabel(row.metrics.noShows)}</span></small></span>
            <strong className="events-rate">{percent(row.metrics.rate)}</strong>
          </summary>
          <div className="events-inline">
            {row.player && <button className="events-secondary" type="button" onClick={() => onProfile(row.player.id)}>Open profile</button>}
            {row.history.map(item => <button key={item.event.key} type="button" className="events-history-row" onClick={() => onReport(item.event.key)}>
              <span>{eventTitle(item.event)}<small>{utcTime(item.event.start)}</small></span><small>{attendanceLabel(item.status)}</small>
            </button>)}
          </div>
        </details>) : <p className="command-empty">No repeat no-shows recorded.</p>}
      </div>
      <button type="button" className="events-secondary" onClick={onAnalytics}>Attendance history &amp; trends</button>
    </section>
  </div>;
}

export function EventCommandCentre({workspace, eventCards, onPlanner, onProfile}) {
  const [view,setView] = useState('Events');
  const [alliance,setAlliance] = useState(() => localStorage.getItem(filterKey) || '');
  const [expanded,setExpanded] = useState(null);
  const [details,setDetails] = useState(null);
  const [selected,setSelected] = useState(null);
  const [now,setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()),30000);
    return () => clearInterval(timer);
  },[]);
  const events = useMemo(() => indexLeadershipEvents(workspace),[workspace]);
  const alliances = [...priority,...new Set([...events.map(event => event.alliance),alliance]
    .filter(tag => tag && !priority.includes(tag)).sort())];
  const filtered = events.filter(event => !alliance || event.alliance === alliance);
  const upcoming = filtered.filter(event => event.current && event.start > now).sort((a,b) => a.start-b.start);
  const closeDetails = () => {setDetails(null);setSelected(null);};
  const showReport = key => {setSelected(key);setDetails('event');};

  return <section className="command-centre" aria-label="Events">
    <header className="command-heading">
      <h2>Events</h2>
      <select aria-label="Alliance" value={alliance} onChange={event => {
        setAlliance(event.target.value);
        localStorage.setItem(filterKey,event.target.value);
        setExpanded(null);
        closeDetails();
      }}><option value="">All alliances</option>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select>
    </header>
    <nav className="command-segments" aria-label="Events views">{['Events','Calendar','Reliability'].map(tab =>
      <button key={tab} type="button" aria-pressed={view === tab} onClick={() => {setView(tab);closeDetails();}}>{tab}</button>
    )}</nav>
    {details ? <Suspense fallback={<p role="status">Opening details…</p>}>
      {details !== 'event' && <button type="button" className="events-secondary" onClick={closeDetails}>‹ Back to {view}</button>}
      <LeadershipReports events={filtered} now={now} selected={selected}
        onSelect={key => details === 'event' && !key ? closeDetails() : setSelected(key)}
        onProfile={onProfile} onPlanner={onPlanner} returnLabel={details === 'event' ? view : undefined}/>
    </Suspense> : <>
      {view === 'Events' && <div className="events-stack">
        {eventCards.map(card => <PlannerCard key={card.id} card={card} events={filtered} alliance={alliance}
          now={now} expanded={expanded} onExpand={setExpanded} onPlanner={onPlanner} onProfile={onProfile} onReport={showReport}/>)}
      </div>}
      {view === 'Calendar' && <Schedule events={upcoming} onPlanner={onPlanner}/>}
      {view === 'Reliability' && <Reliability events={filtered} alliance={alliance} now={now}
        onProfile={onProfile} onReport={showReport} onAnalytics={() => setDetails('analytics')}/>}
    </>}
  </section>;
}
