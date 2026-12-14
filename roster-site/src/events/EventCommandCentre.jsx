import {saved} from './history.js';
import {PastAttendance} from './PastAttendance.jsx';
import {useLocalScope} from '../localStateScope.js';
import {startEventAction} from '../../../src/services/eventLifecycle.js'
import {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {EVENT_NAMES, attendanceLabel, attendanceOpen, plannerAlliances} from '../../../src/services/eventPlanner.js';
import {activeLeadershipEvents, eventLeadershipState, groupLeadershipEvents, indexLeadershipEvents, leadershipWatchlist} from '../../../src/services/eventLeadership.js';
import {eventTitle, legionTitle, noShowLabel, percent, playerName, utcTime} from './eventPresentation.js';
import {StartCycleSheet} from './StartCycleSheet.jsx';
import {AllianceSelector} from './AllianceSelector.jsx';
import {EventKindCard} from './EventsOverview.jsx';
import {YetToAttendCard} from './YetToAttendCard.jsx';
import {yetToAttend} from './yetToAttend.js';
import {eventsOverview,overviewAlliances} from '../../../src/services/eventOverview.js';
import {isPreviousEvent,nextVisibilityChange} from '../../../src/services/eventVisibility.js';
import {trustedNow} from '../serverClock.js';
import {DEVICE_SCOPE,readEventContext,readEventPrefs,resolveAlliance,saveEventContext,saveEventPrefs,shouldShowAllianceHint} from '../../../src/services/eventPreferences.js';
import './eventCommandCentre.css';
import './eventsWorkspace.css';

const Frostdragon = lazy(() => import('../frostdragon/Frostdragon.jsx').then(module => ({default:module.Frostdragon})));
const LivePlanner = lazy(() => import('../frostdragon/LivePlanner.jsx').then(module => ({default:module.LivePlanner})));
const LeadershipReports = lazy(() => import('./LeadershipReports.jsx'));
const monthFormat = new Intl.DateTimeFormat('en-NZ',{month:'short',timeZone:'UTC'});
const localTime = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
const plannerTarget = (event,view) => ({alliance:event.alliance,legion:event.legion,view});

function Lock() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 6 0v2m-3 3v1"/>
  </svg>;
}
function Chevron({down=false}) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={down ? 'm3 6 5 5 5-5' : 'm6 3 5 5-5 5'}/>
  </svg>;
}

function PreviousEvents({card,events,now,onBack,onReport}) {
  const rows = events.filter(event => event.kind === card.id && isPreviousEvent(event,now));
  return <section className="events-stack" aria-label={card.label+' event history'}>
    <button type="button" className="events-secondary" onClick={onBack}>‹ Back to Events</button>
    <h3>{card.label} · Event history</h3>
    {rows.length ? <div className="command-card events-previous-list">{rows.map(event => <button key={event.key} type="button" className="events-legion-row" onClick={() => onReport(event.key)}>
      <span><strong>{legionTitle(event)}</strong><small>{utcTime(event.start)} · <span className={event.metrics.noShows ? 'command-danger' : undefined}>{noShowLabel(event.metrics.noShows)}</span></small></span>
      <strong className="events-rate" data-tone={event.metrics.rate == null ? undefined : event.metrics.rate >= 90 ? 'good' : 'caution'}>{percent(event.metrics.rate)}</strong>
      <span className="events-chevron"><Chevron/></span>
    </button>)}</div> : <p className="command-empty">No past battles yet.</p>}
  </section>;
}


const dayLabel = ms => new Date(ms).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});

// Calendar: this alliance's planners plus state-wide events, grouped by day. A planner appears once, under
// its own alliance and legion, and state-wide battles are listed once however many alliances are in view.
function Calendar({events,onPlanner,onFrostdragon,onCastle,hasCastle}) {
  const days = new Map();
  for (const event of events) {
    const key = new Date(event.start).toISOString().slice(0,10);
    if (!days.has(key)) days.set(key,[]);
    days.get(key).push(event);
  }
  const months = new Map();
  for (const [key,rows] of days) { const month = key.slice(0,7); if (!months.has(month)) months.set(month,[]); months.get(month).push(...rows.sort((x,y) => x.start-y.start || x.alliance.localeCompare(y.alliance) || x.legion-y.legion)); }
  const chevron = <svg className="cal-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>;
  return <section className="events-schedule cal-list" aria-label="Calendar">
    {months.size === 0 && <p className="command-empty">No upcoming battles.</p>}
    {[...months].map(([month,rows]) => <div className="cal-month" key={month}>
      <h2>{new Date(month + '-01T00:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}</h2>
      {rows.map(event => {
        const stamp = new Date(event.start);
        return <button type="button" className="cal-row" key={event.key} onClick={() => onPlanner(event.kind,{...plannerTarget(event,'players'),occurrenceId:event.occurrenceId})}>
          <span className="cal-info"><strong>{stamp.getUTCDate()} {monthFormat.format(stamp).toUpperCase()} · {EVENT_NAMES[event.kind]} · {event.alliance}</strong>
            <small>Legion {event.legion} · <time dateTime={stamp.toISOString()} title={localTime.format(stamp) + ' local'}>{stamp.toISOString().slice(11,16)} UTC</time></small></span>{chevron}
        </button>;
      })}
    </div>)}
    <StateWide {...{onFrostdragon,onCastle,hasCastle}}/>
  </section>;
}

// State-wide planners have no fixed schedule; they sit under the calendar on every view.
function StateWide({onFrostdragon,onCastle,hasCastle}) {
  const chevron = <svg className="cal-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>;
  return <div className="cal-month"><h2>State-wide</h2>
    <button type="button" className="cal-row" onClick={onFrostdragon}><span className="cal-info"><strong>Frostdragon Tyrant</strong><small>All alliances · battle planner</small></span>{chevron}</button>
    {hasCastle && <button type="button" className="cal-row" onClick={onCastle}><span className="cal-info"><strong>Castle Battle</strong><small>All alliances · joiner finder</small></span>{chevron}</button>}
  </div>;
}

function Reliability({events,players=[],alliance,alliances,now,onProfile,onReport,onAnalytics}) {
  const historical = events.filter(event => Number.isFinite(event.start) && event.start <= now);
  const totals = new Map(groupLeadershipEvents(historical,event => event.alliance).map(group => [group.label,group.metrics]));
  const localScope=useLocalScope();
  const threshold = Number(localStorage.getItem(localScope+'caroline3573-repeat-no-show')) || 2;
  const watch = leadershipWatchlist(historical,'all',now);
  const yet = yetToAttend(players, watch, alliance ? [alliance] : alliances);
  const repeat = watch
    .filter(row => row.metrics.noShows >= threshold)
    .sort((a,b) => b.metrics.noShows-a.metrics.noShows || a.metrics.rate-b.metrics.rate || playerName(a).localeCompare(playerName(b)));
  return <div className="events-stack">
    <section className="events-reliability command-card events-alliance-panel">
      <header><h3>Alliance attendance</h3><button type="button" className="events-analytics" aria-label="Attendance history"
        onClick={onAnalytics}>···</button></header>
      <div>
        {(alliance ? [alliance] : alliances).map(tag => {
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
        {repeat.length ? repeat.map(row => <details className="command-card events-repeat" key={row.id}>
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
    <YetToAttendCard rows={yet} scope={alliance || alliances.join(', ')} onProfile={onProfile}/>
  </div>;
}


const browserStorage = () => { try { return window.localStorage; } catch { return null; } };
const sessionStore = () => { try { return window.sessionStorage; } catch { return null; } };

export function EventCommandCentre({workspace, historyTarget, onPastSave, pastActor, players = workspace.players || [], eventCards, onPlanner, onProfile, onLifecycle, syncPending = false, prefsScope = null, storage = browserStorage(), session = sessionStore()}) {
  const scope = prefsScope || DEVICE_SCOPE;
  const [frostdragon,setFrostdragon] = useState(false);
  const [fdPlanner,setFdPlanner] = useState(false);
  const [prefs,setPrefs] = useState(() => readEventPrefs(storage,scope));
  const [context,setContext] = useState(() => readEventContext(session,scope));
  const {attention,expanded} = context;
  const [pickKind,pick]=useState(null)
  function register(kind,tag){
    if(!tag&&!available.length&&workspace.localState){document.getElementById('event-alliance')?.focus();return}
    if(!tag){pick(kind);return}
    pick(null)
    const slots=[1,2].map(legion=>startEventAction(workspace.foundry||{},{kind,alliance:tag,legion}).lifecycle)
    onLifecycle({kind,alliance:tag,legion:1,lifecycle:{type:'register',slots}})
    onPlanner(kind,{alliance:tag,legion:1,view:'players'})
  }
  const [starting,setStarting] = useState(null);
  const [addPick,setAddPick] = useState(false);
  const [previousKind,setPreviousKind] = useState(historyTarget?.historyKind||null);
  const view=previousKind?'Events':context.view;
  const [historySlot,setHistorySlot]=useState(historyTarget?.historyKind?historyTarget:null);
  function changeHistory(kind){
    setHistorySlot(null);
    setPreviousKind(kind);
    window.scrollTo(0,0);
  }
  const [archiveError,setArchiveError] = useState('');
  const [details,setDetails] = useState(null);
  const [selected,setSelected] = useState(null);
  const [now,setNow] = useState(trustedNow);
  // The organiser identity can arrive after first paint; read that organiser's own preferences when it does.
  useEffect(() => { setPrefs(readEventPrefs(storage,scope)); setContext(readEventContext(session,scope)); },[scope,storage,session]);
  // Dashboard visibility is derived from the clock, so re-evaluate whenever the app could have been away
  // (open, foreground, back online) and at the exact moment the next planner crosses a deadline.
  useEffect(() => {
    const refresh = () => setNow(trustedNow());
    const visible = () => { if (document.visibilityState !== 'hidden') refresh(); };
    const timer = setInterval(refresh,30000);
    document.addEventListener('visibilitychange',visible);
    window.addEventListener('focus',refresh);
    window.addEventListener('online',refresh);
    window.addEventListener('pageshow',refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange',visible); window.removeEventListener('focus',refresh); window.removeEventListener('online',refresh); window.removeEventListener('pageshow',refresh); };
  },[]);
  const updateContext = patch => setContext(previous => { const next = {...previous,...patch}; saveEventContext(session,scope,next); return next; });
  const available = useMemo(() => overviewAlliances(workspace),[workspace]);
  const resolved = useMemo(() => resolveAlliance(prefs.alliance,available),[prefs.alliance,available]);
  const alliance = historySlot?.alliance || resolved.alliance;
  const showHint = shouldShowAllianceHint({...prefs,alliance});
  const choose = tag => {
    // Only this organiser's remembered scope changes; planners opened from here never touch it.
    setPrefs(saveEventPrefs(storage,scope,{alliance:tag,hintDismissed:true}).prefs);
    changeHistory(previousKind);
    closeDetails();
  };
  const dismissHint = () => setPrefs(saveEventPrefs(storage,scope,{hintDismissed:true}).prefs);
  const events = useMemo(() => indexLeadershipEvents(workspace,now),[workspace,now]);
  const overview = useMemo(() => eventsOverview(workspace,{alliance,now}),[workspace,alliance,now]);
  const nextChange = useMemo(() => nextVisibilityChange(overview.flatMap(row => [...row.historicalTasks,...row.slots.map(slot => slot.followUp).filter(Boolean)]),now),[overview,now]);
  useEffect(() => {
    if (nextChange === null) return undefined;
    const timer = setTimeout(() => setNow(trustedNow()),Math.min(Math.max(nextChange - trustedNow() + 50,50),2 ** 31 - 1));
    return () => clearTimeout(timer);
  },[nextChange]);
  const filtered = events.filter(event => !alliance || event.alliance === alliance);
  const upcoming = filtered.filter(event => event.current && event.start > now).sort((a,b) => a.start-b.start);
  const closeDetails = () => {setDetails(null);setSelected(null);};
  const showReport = key => {setSelected(key);setDetails('event');window.scrollTo(0,0);};
  const cardFor = id => eventCards.find(card => card.id === id);
  const openSlot = (kind,slot,view) => onPlanner(kind,{alliance:slot.alliance,legion:slot.legion,view:view || 'players',occurrenceId:slot.occurrenceId});
  const openHistorical = task => {
    const match = events.find(event => event.occurrenceId === task.occurrenceId && event.alliance === task.alliance && event.legion === task.legion && event.kind === task.kind);
    if (match) showReport(match.key); else onPlanner(task.kind,{alliance:task.alliance,legion:task.legion,view:'attendance',occurrenceId:task.occurrenceId});
  };
  const legionsInView = alliance ? [1,2].filter(legion => overview.some(row => row.slots.some(slot => slot.alliance === alliance && slot.legion === legion && slot.state !== 'not-started'))) : [1,2];
  const anyAttention = overview.some(row => row.attention.length || row.historicalTasks.length);

  if (fdPlanner) return <Suspense fallback={<p role="status">Loading…</p>}>
    <LivePlanner players={players} onBack={() => setFdPlanner(false)}/>
  </Suspense>;

  if (frostdragon) return <Suspense fallback={<p role="status">Loading…</p>}>
    <Frostdragon players={players} onBack={() => setFrostdragon(false)}/>
  </Suspense>;

  return <section className="command-centre" aria-label="Events">
    {!selected && !(previousKind && onPastSave) && <><header className="command-heading"><h2>Events</h2></header>
    <AllianceSelector alliances={available} value={alliance} onChange={choose} legions={legionsInView.length ? legionsInView : [1,2]}
      hint={showHint} onDismissHint={dismissHint} notice={resolved.notice}/>
    <nav className="command-segments" aria-label="Events views">{['Events','Calendar','Reliability'].map(tab =>
      <button key={tab} type="button" aria-pressed={view === tab} onClick={() => {updateContext({view:tab});changeHistory(null);closeDetails();}}>{tab}</button>
    )}</nav></>}
    {syncPending && !selected && <p className="events-sync" role="status">Saved on this device</p>}
    {archiveError && !selected && <p className="events-sync" role="alert">{archiveError}</p>}
    {pickKind&&<dialog className="rel-dialog" aria-label="Choose alliance" ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={()=>pick(null)}><h3>Choose alliance</h3>{available.map(tag=><button key={tag} onClick={()=>register(pickKind,tag)}>{tag}</button>)}<button onClick={()=>pick(null)}>Cancel</button></dialog>}
    {addPick&&<dialog className="rel-dialog" aria-label="Add event" ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={()=>setAddPick(false)}><h3>Add event</h3>
      {Object.keys(EVENT_NAMES).map(kind=><button key={kind} onClick={()=>{setAddPick(false);setStarting(kind);}}>{EVENT_NAMES[kind]}</button>)}
      <button onClick={()=>setAddPick(false)}>Cancel</button></dialog>}
    {starting && <StartCycleSheet kind={starting} storage={workspace.foundry || {}} players={workspace.players || players}
      alliances={available} alliance={alliance || undefined}
      onStart={onLifecycle} onOpen={(tag,legion) => onPlanner(starting,{alliance:tag,legion,view:'players'})} onClose={() => setStarting(null)}/>}
    {details ? <Suspense fallback={<p role="status">Loading…</p>}>
      {details !== 'event' && !selected && <button type="button" className="events-secondary" onClick={closeDetails}>‹ Back to {view}</button>}
      <LeadershipReports events={filtered} now={now} selected={selected}
        onSelect={key => {
          if (details === 'event' && !key) closeDetails();
          else setSelected(key);
          if (key) window.scrollTo(0,0);
        }}
        onProfile={onProfile} onPlanner={onPlanner} returnLabel={details === 'event' ? view : undefined}/>
    </Suspense> : <>
      {view === 'Events' && !(previousKind && onPastSave) && <div className="events-stack">
        {previousKind ? <PreviousEvents card={cardFor(previousKind)} events={filtered} now={now}
          onBack={() => setPreviousKind(null)} onReport={showReport}/> : <>
          <div className="ev3-toolbar"><h3>{attention ? 'Needs attention' : 'Event planners'}</h3>
            <button type="button" className="ev3-filter" aria-pressed={attention} onClick={() => updateContext({attention:!attention})}>
              {attention ? 'Needs attention' : 'All planners'} <Chevron down/></button></div>
          {attention && !anyAttention && <p className="ev3-quiet" role="status">Nothing needs attention{alliance ? ' for ' + alliance : ''}.</p>}
          {!attention && <article className="command-card events-card" aria-label="Frostdragon Tyrant">
            <div className="events-card-heading events-playable">
              <button type="button" className="events-planner-link" onClick={() => setFdPlanner(true)}>
                <span className="events-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v20M4.2 7l15.6 10M4.2 17 19.8 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5"/></svg></span>
                <span className="events-card-title"><strong>Frostdragon Tyrant <span className="events-beta">Beta</span></strong><small>State-wide battle planner</small></span>
              </button>
              <Chevron/>
            </div>
            {onPastSave&&<button className="ev3-previous" onClick={()=>changeHistory('frostdragon')}><span>Event history</span><Chevron/></button>}
          </article>}
          <div className="ev3-cards">{overview.map(row => <EventKindCard key={row.kind} row={row} alliance={alliance} attentionOnly={attention} now={now}
            expanded={expanded} onToggleAlliance={key => updateContext({expanded:{...expanded,[key]:!expanded[key]}})}
            onOpen={(slot,view) => openSlot(row.kind,slot,view)} onStartCycle={kind=>register(kind,alliance||(available.length===1?available[0]:null))} onPrevious={changeHistory}
            previousCount={filtered.filter(event => event.kind === row.kind && isPreviousEvent(event,now)).length + saved(workspace).filter(e=>e.kind===row.kind&&(!alliance||alliance===e.alliance)).length}
            onHistoricalTask={openHistorical}/>)}</div>
          {!attention && eventCards.filter(card => !EVENT_NAMES[card.id]).map(({available,...card}) => <article key={card.id} className="command-card events-card" aria-label={card.label}>
            <div className="events-card-heading events-playable">
              <button type="button" className="events-planner-link" disabled={!available} onClick={() => onPlanner(card.id,null)}>
                <span className="events-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={card.icon}/></svg></span>
                <span className="events-card-title"><strong>{card.label}</strong><small>{card.id === 'castle' ? 'State-wide battle planner' : 'Coming soon'}</small></span>
              </button>
              {card.id === 'castle' ? <Chevron/> : <Lock/>}
            </div>
            {onPastSave&&['castle','tal'].includes(card.id)&&<button className="ev3-previous" onClick={()=>changeHistory(card.id)}><span>Event history</span><Chevron/></button>}
          </article>)}
        </>}
      </div>}
      {onPastSave && <PastAttendance back={()=>{
        if(historySlot?.alliance && available.includes(historySlot.alliance))choose(historySlot.alliance);
        updateContext({view:'Events'});changeHistory(null);
      }} historyLegion={historySlot?.legion} key={scope+':'+previousKind} {...{workspace,events,now,alliance,scope,view,available,previousKind}} actor={pastActor||'Organiser'} onSave={onPastSave} viewPlan={showReport}
        openPlanner={onPlanner} onAddEvent={() => setAddPick(true)} calendarExtras={<StateWide onFrostdragon={() => setFdPlanner(true)} hasCastle={Boolean(cardFor('castle'))} onCastle={() => onPlanner('castle',null)}/>}/>}
      {view === 'Calendar' && !onPastSave && <Calendar events={upcoming} onPlanner={onPlanner} onFrostdragon={() => setFdPlanner(true)} hasCastle={Boolean(cardFor('castle'))} onCastle={() => onPlanner('castle',null)}/>}
      {view === 'Reliability' && <><h3>Planner reports · Foundry and Canyon Clash</h3><Reliability events={filtered} players={players} alliance={alliance} alliances={available} now={now}
        onProfile={onProfile} onReport={showReport} onAnalytics={() => setDetails('analytics')}/></>}
    </>}
  </section>;
}
