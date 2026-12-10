import {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {EVENT_NAMES, attendanceLabel, attendanceOpen, plannerAlliances} from '../../../src/services/eventPlanner.js';
import {LIFECYCLE_LABELS, archiveEventAction} from '../../../src/services/eventLifecycle.js';
import {activeLeadershipEvents, eventLeadershipState, groupLeadershipEvents, indexLeadershipEvents, leadershipWatchlist} from '../../../src/services/eventLeadership.js';
import {eventTitle, legionTitle, noShowLabel, percent, playerName, utcTime} from './eventPresentation.js';
import {StartEventSheet} from './StartEventSheet.jsx';
import './eventCommandCentre.css';

const Frostdragon = lazy(() => import('../frostdragon/Frostdragon.jsx').then(module => ({default:module.Frostdragon})));
const LivePlanner = lazy(() => import('../frostdragon/LivePlanner.jsx').then(module => ({default:module.LivePlanner})));
const LeadershipReports = lazy(() => import('./LeadershipReports.jsx'));
const priority = ['ARC','HOT','BAD','WAR','LUN'];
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

const byStart = (a,b) => (Number.isFinite(a.start) ? a.start : Infinity) - (Number.isFinite(b.start) ? b.start : Infinity) || a.alliance.localeCompare(b.alliance) || a.legion-b.legion;
const when = event => Number.isFinite(event.start) ? utcTime(event.start) : 'No start time yet';
const History = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2"/></svg>;
const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>;

// The card leads with what a leader can act on: active and upcoming events. Results of finished events live
// under Previous events and Reliability, so a reset or archived event never lingers here.
function PlannerCard({card,events,alliance,now,collapsed,onCollapse,onPlanner,onStart,onPrevious,onArchive,onReport}) {
  const {id,label,available,icon,description} = card;
  const hasPlanner = Boolean(EVENT_NAMES[id]);
  const scoped = events.filter(event => event.kind === id);
  const active = activeLeadershipEvents(scoped,now).sort(byStart);
  const previous = scoped.filter(event => !active.includes(event) && Number.isFinite(event.start) && event.start <= now).length;
  return <article className="command-card events-card" aria-label={label}>
    <div className={'events-card-heading'+(hasPlanner ? ' events-playable' : '')}>
      <button type="button" className="events-planner-link" disabled={!available}
        onClick={() => onPlanner(id,alliance && (hasPlanner || id==='castle') ? {alliance,legion:1,view:'players'} : null)}>
        <span className="events-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg></span>
        <span className="events-card-title"><strong>{label}</strong>{!hasPlanner && <small>{id==='castle'?description:'Coming soon'}</small>}</span>
      </button>
      {hasPlanner ? <button type="button" className="events-card-toggle" aria-label={(collapsed ? 'Expand ' : 'Collapse ')+label+' events'}
        aria-expanded={!collapsed} onClick={onCollapse}><Chevron down={!collapsed}/></button> : id==='castle' ? <Chevron/> : <Lock/>}
    </div>
    {hasPlanner && !collapsed && <div className="events-active">
      {active.length === 0 ? <div className="events-none">
        <p><strong>No active event</strong></p>
        <p>Ready for your next battle.</p>
      </div> : <ul className="events-active-list" aria-label={'Active '+label+' events'}>{active.map(event => {
        const state = eventLeadershipState(event,now);
        const tasks = state.tasks.filter(task => task.outstanding && !task.optional);
        const archivable = event.lifecycle === 'completed' && attendanceOpen(new Date(event.start).toISOString(),now);
        const first = tasks[0];
        return <li key={event.key} className="events-active-item">
          <button type="button" className="events-active-row" onClick={() => onPlanner(id,plannerTarget(event,event.lifecycle === 'completed' ? 'attendance' : first?.view || 'players'))}>
            <span><strong>{legionTitle(event)}</strong><small>{when(event)}</small></span>
            <span className="events-stage" data-stage={event.lifecycle}>{LIFECYCLE_LABELS[event.lifecycle]}</span>
            <span className="events-chevron"><Chevron/></span>
          </button>
          {tasks.length > 0 && <details className="events-task-list">
            <summary>{tasks.length} outstanding {tasks.length === 1 ? 'task' : 'tasks'}</summary>
            {tasks.map(task => <button key={task.title} type="button" className="events-secondary"
              onClick={() => onPlanner(id,plannerTarget(event,task.view))}>{legionTitle(event)} · {task.value}</button>)}
          </details>}
          {event.lifecycle === 'completed' && <div className="events-active-actions">
            <button type="button" className="events-secondary" onClick={() => onReport(event.key)}>Event details</button>
            {archivable && <button type="button" className="events-secondary events-archive" onClick={() => onArchive(event)}>Archive event</button>}
          </div>}
        </li>;
      })}</ul>}
      <button type="button" className="events-start" data-prominent={active.length === 0 ? 'true' : undefined} onClick={() => onStart(id)}><Plus/><span>Start new event</span></button>
      <button type="button" className="events-previous" onClick={() => onPrevious(id)}>
        <History/><span>Previous events</span>{previous > 0 && <small>{previous}</small>}<Chevron/>
      </button>
    </div>}
  </article>;
}

function PreviousEvents({card,events,now,onBack,onReport}) {
  const rows = events.filter(event => event.kind === card.id && event.lifecycle === 'archived' && Number.isFinite(event.start) && event.start <= now);
  return <section className="events-stack" aria-label={card.label+' previous events'}>
    <button type="button" className="events-secondary" onClick={onBack}>‹ Back to Events</button>
    <h3>{card.label} · Previous events</h3>
    {rows.length ? <div className="command-card events-previous-list">{rows.map(event => <button key={event.key} type="button" className="events-legion-row" onClick={() => onReport(event.key)}>
      <span><strong>{legionTitle(event)}</strong><small>{utcTime(event.start)} · <span className={event.metrics.noShows ? 'command-danger' : undefined}>{noShowLabel(event.metrics.noShows)}</span></small></span>
      <strong className="events-rate" data-tone={event.metrics.rate == null ? undefined : event.metrics.rate >= 90 ? 'good' : 'caution'}>{percent(event.metrics.rate)}</strong>
      <span className="events-chevron"><Chevron/></span>
    </button>)}</div> : <p className="command-empty">No previous events yet.</p>}
  </section>;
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

export function EventCommandCentre({workspace, players = workspace.players || [], eventCards, onPlanner, onProfile, onLifecycle, syncPending = false}) {
  const [frostdragon,setFrostdragon] = useState(false);
  const [fdPlanner,setFdPlanner] = useState(false);
  const [view,setView] = useState('Events');
  const [alliance,setAlliance] = useState(() => localStorage.getItem(filterKey) || '');
  const [starting,setStarting] = useState(null);
  const [previousKind,setPreviousKind] = useState(null);
  const [archiveError,setArchiveError] = useState('');
  const [collapsed,setCollapsed] = useState({});
  const [details,setDetails] = useState(null);
  const [selected,setSelected] = useState(null);
  const [now,setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()),30000);
    return () => clearInterval(timer);
  },[]);
  const events = useMemo(() => indexLeadershipEvents(workspace,now),[workspace,now]);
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
        closeDetails();
      }}><option value="">All alliances</option>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select><span><Chevron down/></span></div>
    </header>
    <nav className="command-segments" aria-label="Events views">{['Events','Calendar','Reliability'].map(tab =>
      <button key={tab} type="button" aria-pressed={view === tab} onClick={() => {setView(tab);setPreviousKind(null);closeDetails();}}>{tab}</button>
    )}</nav></>}
    {syncPending && !selected && <p className="events-sync" role="status">Saved on this device · waiting to sync</p>}
    {archiveError && !selected && <p className="events-sync" role="alert">{archiveError}</p>}
    {starting && <StartEventSheet kind={starting} storage={workspace.foundry || {}} players={workspace.players || players}
      alliances={plannerAlliances((workspace.players || players).map(player => player.allianceTag))} alliance={alliance || undefined}
      onStart={onLifecycle} onOpen={(tag,legion) => onPlanner(starting,{alliance:tag,legion,view:'players'})} onClose={() => setStarting(null)}/>}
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
        {previousKind ? <PreviousEvents card={eventCards.find(card => card.id === previousKind)} events={filtered} now={now}
          onBack={() => setPreviousKind(null)} onReport={showReport}/> : eventCards.map(card => <PlannerCard key={card.id} card={card} events={filtered} alliance={alliance}
          now={now} collapsed={Boolean(collapsed[card.id])}
          onCollapse={() => setCollapsed(previous => ({...previous,[card.id]:!previous[card.id]}))}
          onPlanner={onPlanner} onStart={setStarting} onPrevious={setPreviousKind} onReport={showReport}
          onArchive={async event => {
            const {pending} = event.metrics;
            if (!window.confirm('Archive '+eventTitle(event)+'?'+(pending ? ' '+pending+' combatants still have pending attendance; they stay pending in the history.' : ' Its attendance and reliability history is kept.'))) return;
            setArchiveError('');
            const result = await onLifecycle(archiveEventAction(workspace.foundry || {},event));
            if (result?.error || result?.changed === false) setArchiveError('The event changed on another device. Review it and try again.');
          }}/>)}
      </div>}
      {view === 'Calendar' && <Schedule events={upcoming} onPlanner={onPlanner}/>}
      {view === 'Reliability' && <Reliability events={filtered} alliance={alliance} now={now}
        onProfile={onProfile} onReport={showReport} onAnalytics={() => setDetails('analytics')}/>}
    </>}
  </section>;
}
