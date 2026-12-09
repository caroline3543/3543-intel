import {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {AttendanceIcon} from '../../../src/components/players/AttendanceIcon.jsx';
import {EVENT_NAMES, attendanceLabel} from '../../../src/services/eventPlanner.js';
import {eventLeadershipState, groupLeadershipEvents, indexLeadershipEvents, leadershipWatchlist} from '../../../src/services/eventLeadership.js';
import {eventTitle, legionTitle, noShowLabel, percent, playerName, utcTime} from './eventPresentation.js';
import {ShareReport} from './ShareReport.jsx';
import './eventCommandCentre.css';

const Frostdragon = lazy(() => import('../frostdragon/Frostdragon.jsx').then(module => ({default:module.Frostdragon})));
const LivePlanner = lazy(() => import('../frostdragon/LivePlanner.jsx').then(module => ({default:module.LivePlanner})));
const LeadershipReports = lazy(() => import('./LeadershipReports.jsx'));
const priority = ['ARC','HOT','RKG','WAR','LUN'];
const filterKey = 'caroline3573-events-alliance';
const monthFormat = new Intl.DateTimeFormat('en-NZ',{month:'short',timeZone:'UTC'});
const localTime = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
const plannerTarget = (event,view) => ({alliance:event.alliance,legion:event.legion,view});

function Chevron({down=false}) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={down ? 'm3 6 5 5 5-5' : 'm6 3 5 5-5 5'}/>
  </svg>;
}

function Lock() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 6 0v2m-3 3v1"/>
  </svg>;
}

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
    <div className="command-actions events-inline-actions">
      <ShareReport variant="outline" text={summary} label="Copy summary"/>
      <button type="button" className="events-secondary" onClick={() => onReport(event.key)}>Event details</button>
      {event.current && <button type="button" className="events-secondary" onClick={() => onPlanner(event.kind,plannerTarget(event,'attendance'))}>Open attendance</button>}
    </div>
  </div>;
}

function PlannerCard({card,events,alliance,now,expanded,onExpand,collapsed,onCollapse,onPlanner,onProfile,onReport}) {
  const {id,label,available,icon,description} = card;
  const hasPlanner = Boolean(EVENT_NAMES[id]);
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
    <div className={'events-card-heading'+(hasPlanner ? ' events-playable' : '')}>
      <button type="button" className="events-planner-link" disabled={!available}
        onClick={() => onPlanner(id,alliance && (hasPlanner || id==='castle') ? {alliance,legion:1,view:'players'} : null)}>
        <span className="events-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg></span>
        <span className="events-card-title"><strong>{label}</strong>{!hasPlanner && <small>{id==='castle'?description:'Coming soon'}</small>}</span>
      </button>
      {hasPlanner ? <button type="button" className="events-card-toggle" aria-label={(collapsed ? 'Expand ' : 'Collapse ')+label+' attendance'}
        aria-expanded={!collapsed} onClick={onCollapse}><Chevron down={!collapsed}/></button> : id==='castle' ? <Chevron/> : <Lock/>}
    </div>
    {attention.length > 0 && <details className="events-task-list">
      <summary>{attention.length} outstanding {attention.length === 1 ? 'task' : 'tasks'}</summary>
      {attention.map(({event,task}) => <button key={event.key+task.title} type="button" className="events-secondary"
        onClick={() => onPlanner(id,plannerTarget(event,task.view))}>{legionTitle(event)} · {task.value}</button>)}
    </details>}
    {!collapsed && recent.length > 0 && <div className="events-results">{recent.map(event => {
      const open = expanded === event.key;
      return <div className="events-legion" key={event.key}>
        <button className="events-legion-row" type="button" aria-expanded={open}
          onClick={() => onExpand(open ? null : event.key)}>
          <span><strong>{legionTitle(event)}</strong><small className={event.metrics.noShows ? 'command-danger' : undefined}>{noShowLabel(event.metrics.noShows)}</small></span>
          <strong className="events-rate" data-tone={event.metrics.rate == null ? undefined : event.metrics.rate >= 90 ? 'good' : 'caution'}>{percent(event.metrics.rate)}</strong><span className="events-chevron"><Chevron down={open}/></span>
        </button>
        {open && <InlineAttendance event={event} onProfile={onProfile} onPlanner={onPlanner} onReport={onReport}/>}
      </div>;
    })}</div>}
  </article>;
}

function Schedule({events,onPlanner}) {
  if (!events.length) return <p className="command-empty">No upcoming events scheduled.</p>;
  return <section className="events-schedule" aria-label="Upcoming events">
    <h3>Upcoming events</h3>
    {events.map(event => {
      const stamp = new Date(event.start);
      return <button type="button" className="command-card events-calendar-row" key={event.key} onClick={() => onPlanner(event.kind,plannerTarget(event,'players'))}>
        <span className="events-date"><strong>{stamp.getUTCDate()}</strong><small>{monthFormat.format(stamp)}</small></span>
        <span className="events-calendar-info"><strong>{EVENT_NAMES[event.kind]}</strong><small>{legionTitle(event)} · <time dateTime={stamp.toISOString()} title={localTime.format(stamp)}>{stamp.toISOString().slice(11,16)} UTC</time></small></span>
      </button>;
    })}
  </section>;
}

function Reliability({events,alliance,now,onProfile,onReport,onAnalytics}) {
  const historical = events.filter(event => Number.isFinite(event.start) && event.start <= now);
  const totals = new Map(groupLeadershipEvents(historical,event => event.alliance).map(group => [group.label,group.metrics]));
  const threshold = Number(localStorage.getItem('caroline3573-repeat-no-show')) || 2;
  const players = leadershipWatchlist(historical,'all',now)
    .filter(row => row.metrics.noShows >= threshold)
    .sort((a,b) => b.metrics.noShows-a.metrics.noShows || a.metrics.rate-b.metrics.rate || playerName(a).localeCompare(playerName(b)));
  return <div className="events-stack">
    <section className="events-reliability command-card events-alliance-panel">
      <header><h3>Alliance attendance</h3><button type="button" className="events-analytics" aria-label="Attendance history & trends"
        onClick={onAnalytics}>···</button></header>
      <div>
        {(alliance ? [alliance] : priority).map(tag => {
          const metrics = totals.get(tag);
          return <div className="events-alliance-row" key={tag}>
            <strong>{tag}</strong>
            {metrics?.sample ? <progress aria-label={tag+' combatant attendance'} value={metrics.attended} max={metrics.sample}/> : <span className="events-empty-bar" aria-hidden="true"/>}
            <strong className="events-rate">{metrics?.sample ? percent(metrics.rate) : <span aria-label="Unavailable" title="Unavailable">—</span>}</strong>
          </div>;
        })}
      </div>
    </section>
    <section className="events-reliability">
      <h3>Repeat no-shows</h3>
      <div className="events-repeat-list">
        {players.length ? players.map(row => <details className="command-card events-repeat" key={row.id}>
          <summary>
            <PlayerAvatar player={row.player} size={39}/>
            <span><strong>{playerName(row)}</strong><small>{row.player?.allianceTag || '—'} · {noShowLabel(row.metrics.noShows)} in {row.metrics.sample} {row.metrics.sample === 1 ? 'event' : 'events'}</small></span>
            <strong className="events-rate" data-tone="absence">{percent(row.metrics.rate)}</strong>
          </summary>
          <div className="events-inline">
            {row.player && <button className="events-secondary" type="button" onClick={() => onProfile(row.player.id)}>Open profile</button>}
            {row.history.map(item => <button key={item.event.key} type="button" className="events-history-row" onClick={() => onReport(item.event.key)}>
              <span>{eventTitle(item.event)}<small>{utcTime(item.event.start)}</small></span><small>{attendanceLabel(item.status)}</small>
            </button>)}
          </div>
        </details>) : <p className="command-empty">No repeat no-shows recorded.</p>}
      </div>
    </section>
  </div>;
}

export function EventCommandCentre({workspace, players = workspace.players || [], eventCards, onPlanner, onProfile}) {
  const [frostdragon,setFrostdragon] = useState(false);
  const [fdPlanner,setFdPlanner] = useState(false);
  const [view,setView] = useState('Events');
  const [alliance,setAlliance] = useState(() => localStorage.getItem(filterKey) || '');
  const [expanded,setExpanded] = useState(null);
  const [collapsed,setCollapsed] = useState({});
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
  const showReport = key => {setSelected(key);setDetails('event');window.scrollTo(0,0);};

  if (fdPlanner) return <Suspense fallback={<p role="status">Opening the Frostdragon planner…</p>}>
    <LivePlanner players={players} onBack={() => setFdPlanner(false)}/>
  </Suspense>;

  if (frostdragon) return <Suspense fallback={<p role="status">Opening Frostdragon Tyrant…</p>}>
    <Frostdragon players={players} onBack={() => setFrostdragon(false)}/>
  </Suspense>;

  return <section className="command-centre" aria-label="Events">
    {!selected && <><header className="command-heading">
      <h2>Events</h2>
      <div className="events-filter"><select aria-label="Alliance" value={alliance} onChange={event => {
        setAlliance(event.target.value);
        localStorage.setItem(filterKey,event.target.value);
        setExpanded(null);
        closeDetails();
      }}><option value="">All alliances</option>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select><span><Chevron down/></span></div>
    </header>
    <nav className="command-segments" aria-label="Events views">{['Events','Calendar','Reliability'].map(tab =>
      <button key={tab} type="button" aria-pressed={view === tab} onClick={() => {setView(tab);closeDetails();}}>{tab}</button>
    )}</nav></>}
    {details ? <Suspense fallback={<p role="status">Opening details…</p>}>
      {details !== 'event' && !selected && <button type="button" className="events-secondary" onClick={closeDetails}>‹ Back to {view}</button>}
      <LeadershipReports events={filtered} now={now} selected={selected}
        onSelect={key => {
          if (details === 'event' && !key) closeDetails();
          else setSelected(key);
          if (key) window.scrollTo(0,0);
        }}
        onProfile={onProfile} onPlanner={onPlanner} returnLabel={details === 'event' ? view : undefined}/>
    </Suspense> : <>
      {view === 'Events' && <div className="events-stack">
        <article className="command-card events-card" aria-label="Frostdragon Tyrant">
          <div className="events-card-heading events-playable">
            <button type="button" className="events-planner-link" onClick={() => setFdPlanner(true)}>
              <span className="events-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v20M4.2 7l15.6 10M4.2 17 19.8 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5"/></svg></span>
              <span className="events-card-title"><strong>Frostdragon Tyrant <span className="events-beta">Beta</span></strong><small>Battle planner</small></span>
            </button>
            <Chevron/>
          </div>
        </article>
        {eventCards.map(card => <PlannerCard key={card.id} card={card} events={filtered} alliance={alliance}
          now={now} expanded={expanded} onExpand={setExpanded} collapsed={Boolean(collapsed[card.id])}
          onCollapse={() => {
            setCollapsed(previous => ({...previous,[card.id]:!previous[card.id]}));
            if (filtered.some(event => event.kind === card.id && event.key === expanded)) setExpanded(null);
          }} onPlanner={onPlanner} onProfile={onProfile} onReport={showReport}/>)}
      </div>}
      {view === 'Calendar' && <Schedule events={upcoming} onPlanner={onPlanner}/>}
      {view === 'Reliability' && <Reliability events={filtered} alliance={alliance} now={now}
        onProfile={onProfile} onReport={showReport} onAnalytics={() => setDetails('analytics')}/>}
    </>}
  </section>;
}
