import {DEFAULT_TEAM_COLOURS, teamDefs} from '../../../src/services/teamPlanning.js';
import {absenceReport, netShare} from './absenceReport.js';
import {useLocalScope} from '../localStateScope.js';
import {useMemo, useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {AttendanceIcon} from '../../../src/components/players/AttendanceIcon.jsx';
import {attendancePercent, combatantAttendance, substituteParticipated} from '../../../src/services/attendanceHistory.js';
import {EVENT_NAMES, attendanceLabel} from '../../../src/services/eventPlanner.js';
import {groupLeadershipEvents, leadershipPower, leadershipTeams, leadershipWatchlist} from '../../../src/services/eventLeadership.js';
import {eventTitle, legionTitle, percent, utcTime, playerName as name} from './eventPresentation.js';
import {ShareReport} from './ShareReport.jsx';
const powerFormat = new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:2});
const powerText = value => value == null ? 'Unavailable' : powerFormat.format(value);
const powerTotal = value => value.known === value.total ? powerText(value.value) :
  value.known ? powerText(value.value)+' · partial' : 'Unavailable';
const coverage = value => value.known || !value.total ? powerText(value.value) + ' · ' + value.known + '/' + value.total + ' readings' :
  'Unavailable · 0/' + value.total + ' readings';
const rateText = m => percent(m.rate) + ' · ' + m.attended + '/' + m.sample;
const statusText = status => attendanceLabel(status);
const dateOnly = stamp => new Date(stamp).toISOString().slice(0,10);

function Metrics({entries}) {
  return <dl className="command-metrics">{entries.map(([label,value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
  )}</dl>;
}

function Identity({row, description, onProfile}) {
  const identity = <><PlayerAvatar player={row.player} size={36}/><span><strong>{name(row)}</strong><small>{description}</small></span></>;
  return row.player ? <button className="command-identity" type="button" onClick={() => onProfile(row.player.id)}>{identity}</button> :
    <div className="command-identity">{identity}</div>;
}

const reportDate = new Intl.DateTimeFormat('en-NZ',{day:'numeric',month:'short',timeZone:'UTC'});

function ReportValues({entries}) {
  return <dl className="report-values">{entries.map(([label,value],index) =>
    <div key={typeof label === 'string' ? label : index}><dt>{label}</dt><dd>{value}</dd></div>
  )}</dl>;
}

function ReportPlayers({players,reliability,onProfile,absent=false}) {
  if (!players.length) return <p className="command-muted">None recorded.</p>;
  return <ul className="report-players">{players.map(row => {
    const stats = reliability.get(row.id);
    const reading = row.power === null ? 'Power unavailable' : powerText(row.power);
    const description = reading + (stats?.sample ? ' · Reliability '+stats.attended+'/'+stats.sample : ' · Reliability unavailable');
    const identity = <><PlayerAvatar player={row.player} size={34}/><span><strong>{name(row)}</strong><small>{description}</small></span>
      {absent && <AttendanceIcon status="no-show" size={16}/>}</>;
    return <li key={row.id}>{row.player
      ? <button className="report-player" type="button" onClick={() => onProfile(row.player.id)}>{identity}</button>
      : <div className="report-player">{identity}</div>}</li>;
  })}</ul>;
}

// Marks the power figure as tappable: it swaps between power lost and power retained.
const SwapIcon = () => <svg className="report-swap" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>;

// One team's attendance: rate bar in the team colour; teams with absences open to show the power they lost and who was missing.
function TeamAttendance({team, kind, colour}) {
  const m = team.metrics, colourOf = colour || DEFAULT_TEAM_COLOURS[team.id] || 'var(--command-muted)';
  const share = team.power.total > 0 && team.power.known === team.power.total && team.registered.known === team.registered.total && team.registered.value > 0
    ? Math.round(100*team.power.value/team.registered.value) : null;
  const status = m.noShows ? <span className="team-att-status" data-tone="absence">{m.noShows} absent</span>
    : m.pending ? <span className="team-att-status">{m.pending} not recorded</span>
    : <span className="team-att-status" data-tone="good">Full attendance</span>;
  const chevron = <svg className="team-att-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>;
  // The summary holds the name, rate, bar and attendance line, so they stay visible when a team is collapsed.
  return <details className="team-att" open={m.noShows > 0}>
    <summary className="team-att-summary">
      <span className="team-att-head">
        <span className="team-att-name"><i style={{background:colourOf}} aria-hidden="true"/>{team.name}</span>
        <strong className="team-att-rate" data-tone={m.rate == null ? undefined : m.rate >= 90 ? 'good' : 'caution'}>{percent(m.rate)}</strong>{chevron}
      </span>
      <span className="team-att-bar" role="img" aria-label={m.attended+' of '+m.sample+' attended'}>
        <span style={{width:(m.sample ? 100*m.attended/m.sample : 0)+'%', background:colourOf}}/></span>
      <span className="team-att-line"><span>{m.attended} of {m.sample} attended</span>{status}</span>
    </summary>
    {m.noShows > 0 && <div className="team-att-stats">
      <div><p>Absent troop power</p><strong>{team.power.known ? powerText(team.power.value) : 'Unknown'}</strong></div>
      <div><p>Team power lost</p><strong data-tone={share ? 'absence' : undefined}>{percent(share)}</strong></div>
    </div>}
    {[['Absent', team.absent, 'absence'], ['Excused', team.excused, 'info']].filter(([, rows]) => rows.length).map(([label, rows, tone]) =>
      <div className="team-att-list" key={label}><p data-tone={tone}>{label}</p>
        {rows.map(row => <div key={row.id}><span>{name(row)}</span><span>{row.power == null ? '—' : powerText(row.power)}</span></div>)}</div>)}
    {!m.noShows && !m.excused && <p className="team-att-none">{m.pending ? m.pending+' not recorded yet.' : 'Everyone on this team attended.'}</p>}
  </details>;
}

function EventReport({event, reliability, onProfile, onPlanner, onClose, previousView}) {
  const {metrics:m,rows,plan} = event;
  const power = leadershipPower(event);
  const [showRetained,setShowRetained] = useState(false);
  const share = netShare(power);
  const teams = leadershipTeams(event);
  const combatants = rows.filter(row => row.record.role === 'join');
  const substitutes = rows.filter(row => row.record.role === 'sub');
  const absent = combatants.filter(row => row.status === 'no-show');
  const excused = combatants.filter(row => row.status === 'excused');
  const participating = substitutes.filter(row => substituteParticipated(row.record));
  const unused = substitutes.filter(row => row.status === 'not-called').length;
  const exceptions = substitutes.length-unused-m.participated;
  const lists = [
    ['Attended combatants',combatants.filter(row => row.status === 'attended')],['Excused combatants',excused],
    ['Substitutes who participated',participating],
    ...(m.pending ? [['Combatants not recorded',combatants.filter(row => !row.status)]] : []),
  ];
  const names = rows => rows.map(name).join(', ') || 'None recorded';
  const heading = eventTitle(event) + ' · ' + utcTime(event.start);
  const absentText = absent.map(row => name(row) + ' (' + powerText(row.power) + ')').join(', ') || 'None recorded';
  const text = [heading, 'Combatant attendance: ' + rateText(m), 'Absent: ' + absentText,
    'Excused: ' + names(excused), 'Participating substitutes: ' + names(participating),
    'Registered power missed through no-shows: ' + coverage(power.noShows),
    'Net registered power: ' + powerText(power.net),
    'Repeat combatant no-shows in recorded history: ' + names(absent.filter(row => reliability.get(row.id)?.noShows >= 2))].join('\n');
  const completion = !plan || m.completion == null ? 'Completion unavailable' :
    m.completion === 100 ? 'Attendance complete' : 'Attendance not fully recorded';
  const signedPower = power.net == null ? '—' : power.net === 0 ? '0' :
    (power.net < 0 ? '−' : '+')+powerText(Math.abs(power.net));
  const stamp = new Date(event.start);
  return <article className="command-section command-report" aria-label="Event attendance report">
    <header className="report-identity">
      <button type="button" className="report-back" aria-label={'Back to '+previousView.toLowerCase()} onClick={onClose}>‹ {previousView}</button>
      <h3>{EVENT_NAMES[event.kind]}</h3>
      <div><strong>{legionTitle(event)}</strong><time dateTime={stamp.toISOString()}>
        {reportDate.format(stamp)} · {stamp.toISOString().slice(11,16)} UTC
      </time></div>
    </header>
    <section className="command-card report-card" aria-label="Combatant attendance">
      <div className="report-attendance-hero">
        <div><strong className="report-rate" data-tone={m.rate == null ? undefined : m.rate >= 90 ? 'good' : 'caution'}>{percent(m.rate)}</strong>
          <p>Combatant attendance</p></div>
        <div className="report-ring" data-empty={!m.sample} style={{'--attendance-fill':(m.sample ? m.attended/m.sample*100 : 0)+'%'}}
          role="img" aria-label={m.attended+' of '+m.sample+' eligible combatants attended'}><span>{m.attended}/{m.sample}</span></div>
      </div>
      <dl className="report-tally">{[['Attended',m.attended,'good'],['No-shows',m.noShows,'absence'],['Excused',m.excused,'info']].map(([label,value,tone]) =>
        <div key={label}><dt>{label}</dt><dd data-tone={tone}>{value}</dd></div>
      )}</dl>
      <ReportValues entries={[[ 'Substitutes participated',plan ? m.participated+'/'+substitutes.length : m.participated+' recorded'],
        [<span key="completion" className="report-completion" data-tone={m.completion===100 ? 'good' : undefined}>
          {m.completion===100 && <AttendanceIcon status="attended" size={14}/>} {completion}</span>,
        plan ? m.resolved+'/'+m.registered+' recorded' : 'Roster unavailable'] ]}/>
    </section>
    <details className="command-card report-card report-absences" open>
      <summary><strong><AttendanceIcon status="no-show" size={17}/> Absent combatants <span>{absent.length}</span></strong></summary>
      <div className="report-absence-body">
        <ReportPlayers players={absent} reliability={reliability} onProfile={onProfile} absent/>
        <ShareReport variant="outline" label="Copy absence report" text={absenceReport(event)}/>
      </div>
    </details>
    <section className="command-card report-card report-power" aria-label="Troop power impact">
      <h4><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M13 2 3 14h8l-1 8 11-13h-9z"/></svg>Troop power impact</h4>
      <div className="report-power-hero">
        <div><strong data-tone={power.net < 0 ? 'absence' : power.net > 0 ? 'good' : undefined}>{signedPower}</strong>
          <p>{power.net == null ? 'Power change unavailable' : power.net === 0 ? 'Net power change' : power.net < 0 ? 'Power lost' : 'Power gained'}</p></div>
        {/* Power lost by default; tapping the figure swaps it to power retained and back. */}
        <button type="button" className="report-power-toggle" aria-pressed={showRetained} onClick={() => setShowRetained(v => !v)}
          aria-label={showRetained ? 'Power retained '+percent(power.retained)+'. Show power lost' : (power.net > 0 ? 'Power gained ' : 'Power lost ')+percent(share)+'. Show power retained'}>
          {showRetained
            ? <><strong data-tone={power.retained == null ? undefined : 'good'}>{percent(power.retained)}</strong><p>Power retained <SwapIcon/></p></>
            : <><strong data-tone={share == null || share === 0 ? undefined : power.net < 0 ? 'absence' : 'good'}>{percent(share)}</strong><p>{power.net > 0 ? 'Power gained' : 'Power lost'} <SwapIcon/></p></>}
        </button>
      </div>
      <div className="report-power-bar" data-empty={power.retained == null} style={{'--power-fill':Math.min(100,power.retained ?? 0)+'%'}}
        role="img" aria-label={power.retained == null ? 'Power retention unavailable' : power.retained+'% power retained'}/>
      <ReportValues entries={[
        ['Registered power',powerTotal(power.registered)],
        ['Available power',powerTotal(power.available)],
      ]}/>
      <details className="report-breakdown">
        <summary>View breakdown</summary>
        <p className="command-muted">{EVENT_NAMES[event.kind]} registration estimates. Coverage shows how many players have power recorded for this battle.</p>
        <ReportValues entries={[
          ['Registered combatant power',coverage(power.registered)],['Attended combatant power',coverage(power.attended)],
          ['No-show combatant power',coverage(power.noShows)],['Excused combatant power',coverage(power.excused)],
          ['Participating substitute power',coverage(power.substitutes)],['Available registered power',coverage(power.available)],
        ]}/>
      </details>
    </section>
    <div className="command-card report-card report-records" aria-label="Additional attendance records">
      {lists.map(([label,players]) => <details key={label}>
        <summary>{label}<span>{players.length}</span></summary>
        <ReportPlayers players={players} reliability={reliability} onProfile={onProfile}/>
        {label === 'Participating substitutes' && <><ReportValues entries={[
          ['Registered combatants',plan ? m.registered : 'Unavailable'],
          ['Registered substitutes',plan ? substitutes.length : 'Unavailable'],
          ['Unused substitutes',plan ? unused : 'Unavailable'],
          ['Substitute utilisation',plan ? percent(attendancePercent(m.participated,substitutes.length)) : 'Unavailable'],
          ...(exceptions>0 ? [['Other substitute outcomes',exceptions]] : []),
        ]}/>
        {!plan && <p className="command-muted">Registration totals aren’t available for this battle.</p>}</>}
      </details>)}
      <details>
        <summary className="report-teams-summary">Team attendance{teams.length > 0 && <span>{teams.length} {teams.length === 1 ? 'team' : 'teams'}</span>}</summary>
        {teams.length ? <><p className="command-muted">Teams with the most absences first</p>
          {teams.map(team => <TeamAttendance key={team.id} team={team} kind={event.kind} colour={teamDefs(event.plan || {}).find(def => def.id === team.id)?.colour}/>)}</> :
          <p className="command-muted">Teams weren’t kept for this battle.</p>}
      </details>
    </div>
    <div className="report-actions">
      <ShareReport variant="outline" label="Copy leadership report" text={text}/>
      {event.current && <button className="events-secondary" type="button" onClick={() => onPlanner(event.kind,{
        alliance:event.alliance,legion:event.legion,view:'attendance'
      })}>Open attendance</button>}
    </div>
  </article>;
}

const sortOptions = [
  ['rate','Lowest attendance rate'],['noShows','Most no-shows'],['streak','Consecutive no-shows'],
  ['recent','Most recent absence'],['sample','Most recorded obligations'],
];

function Watchlist({events, now, onProfile, onSelect}) {
  const [window,setWindow] = useState('8');
  const [sort,setSort] = useState('rate');
  const localScope=useLocalScope();
  const [threshold,setThreshold] = useState(() => Number(localStorage.getItem(localScope+'caroline3573-repeat-no-show')) || 2);
  const [alerts,setAlerts] = useState(false);
  const [limit,setLimit] = useState(20);
  const rows = useMemo(() => leadershipWatchlist(events,window,now).filter(row =>
    row.metrics.sample || row.metrics.excused || row.metrics.participated),[events,window,now]);
  const score = row => {
    if (sort === 'rate') return row.metrics.rate == null ? -Infinity : -row.metrics.rate;
    if (sort === 'recent') return row.noShow?.event.start ?? 0;
    if (sort === 'streak') return row.streak;
    return row.metrics[sort];
  };
  const visible = [...rows].filter(row => !alerts || row.metrics.noShows >= threshold)
    .sort((a,b) => score(b) - score(a) || b.metrics.sample - a.metrics.sample || name(a).localeCompare(name(b)));
  return <section className="command-section">
    <h3>Player reliability watchlist</h3>
    <div className="command-filters">
      <label>History<select aria-label="History" value={window} onChange={e=>{setWindow(e.target.value);setLimit(20);}}>
        <option value="4">Last four eligible events</option><option value="8">Last eight eligible events</option>
        <option value="30">Last 30 days</option><option value="all">All time</option>
      </select></label>
      <label>Sort<select aria-label="Sort" value={sort} onChange={e=>{setSort(e.target.value);setLimit(20);}}>
        {sortOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Repeat no-show threshold<select aria-label="Repeat no-show threshold" value={threshold} onChange={e=>{
        setThreshold(Number(e.target.value)); localStorage.setItem(localScope+'caroline3573-repeat-no-show',e.target.value);
      }}>{Array.from({length:7},(_,i)=>i+2).map(n=><option key={n}>{n}</option>)}</select></label>
      <label className="command-check"><input type="checkbox" checked={alerts} onChange={e=>{setAlerts(e.target.checked);setLimit(20);}}/> Show repeat alerts only</label>
    </div>
    {visible.length ? <div className="command-card">{visible.slice(0,limit).map(row => <div key={row.id} className="command-watch-row">
      <Identity row={row} onProfile={onProfile} description={(row.player?.allianceTag || 'No current alliance') +
        ' · ' + rateText(row.metrics) + (row.metrics.sample < 5 ? ' · Limited history' : '')}/>
      <div className="command-watch-details">
        <small>{row.metrics.sample} resolved obligations · {row.metrics.attended} attended · {row.metrics.noShows} no-shows · {row.metrics.excused} excused · {row.streak} consecutive no-shows · {row.metrics.participated} substitute appearances</small>
        <small>Latest combatant result: {row.latest ? statusText(row.latest.status)+' · '+dateOnly(row.latest.event.start) : 'Unavailable'} · Latest absence: {row.noShow ? dateOnly(row.noShow.event.start) : 'None recorded'}</small>
        {row.metrics.noShows >= threshold && <strong className="command-danger">Repeat no-show alert</strong>}
        <div className="command-timeline" aria-label={'Recent attendance for '+name(row)}>{row.history.slice(0,8).reverse().map(item =>
          <button type="button" key={item.event.key} className="command-occurrence" data-status={item.status}
            aria-label={eventTitle(item.event)+', '+utcTime(item.event.start)+', '+statusText(item.status)+(item.record.role==='sub'?', substitute':'')}
            onClick={()=>onSelect(item.event.key)}><AttendanceIcon status={item.status}/></button>
        )}</div>
        <details className="command-detail"><summary>Attendance records</summary>
          {row.history.map(item => <button key={item.event.key} className="command-history-link" type="button" onClick={()=>onSelect(item.event.key)}>
            {utcTime(item.event.start)} · {eventTitle(item.event)} · {statusText(item.status)}{item.record.role==='sub'?' (substitute)':''}
          </button>)}</details>
      </div>
    </div>)}</div> : <p className="command-empty">No matching player attendance records.</p>}
    {visible.length>limit && <button type="button" className="command-button" onClick={()=>setLimit(limit+20)}>Show more players</button>}
  </section>;
}

const groupOptions = {
  alliance:event=>event.alliance, legion:event=>event.alliance+' · Legion '+event.legion,
  event:event=>EVENT_NAMES[event.kind], time:event=>new Date(event.start).toISOString().slice(11,16)+' UTC',
  week:event=> {
    const date=new Date(event.start);
    date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
    return 'Week of '+dateOnly(+date);
  },
};

function Comparisons({events,onSelect}) {
  const [group,setGroup] = useState('alliance');
  const groups = useMemo(()=>groupLeadershipEvents(events,groupOptions[group]),[events,group]);
  return <section className="command-section"><h3>Comparisons and trends</h3>
    <label className="command-select">Group by<select aria-label="Group by" value={group} onChange={e=>setGroup(e.target.value)}>
      {Object.entries({alliance:'Alliance',legion:'Legion',event:'Event type',time:'Scheduled UTC start time',week:'Week'}).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></label>
    {!groups.length && <p className="command-empty">No event history matches these filters.</p>}
    {groups.map(({label,metrics:m,records,completed,registeredSubstitutes}) => {
      const participationPower = Object.keys(EVENT_NAMES).flatMap(kind=>{
        const rows=records.filter(event=>event.kind===kind).flatMap(event=>event.rows.filter(row=>substituteParticipated(row.record)));
        if (!rows.length) return [];
        const known=rows.filter(row=>row.power!==null);
        const total=known.reduce((sum,row)=>sum+row.power,0);
        return [EVENT_NAMES[kind]+': '+coverage({value:total,known:known.length,total:rows.length})];
      });
      return <details className="command-card command-detail command-comparison" key={label}>
        <summary><strong>{label}</strong><span>{rateText(m)}</span></summary>
        {m.rate !== null && <progress aria-label={label+' combatant attendance'} value={m.attended} max={m.sample}/>}
        <div className="command-detail-body">
          <Metrics entries={[
            ['No-show rate',percent(attendancePercent(m.noShows,m.sample))+' · '+m.noShows+'/'+m.sample],
            ['Excused',m.excused],['Completed events',completed+'/'+records.length],
            ['Substitute appearances',m.participated],['Registered substitutes',registeredSubstitutes ?? 'Unavailable'],
            ['Substitute utilisation',percent(attendancePercent(m.participated,registeredSubstitutes))],
          ]}/>
          <div className="command-trend-bars">
            {m.sample > 0 && <label>No-shows<progress className="command-bar-absence" value={m.noShows} max={m.sample}/></label>}
            {registeredSubstitutes > 0 && <label>Substitute utilisation<progress className="command-bar-substitute" value={m.participated} max={registeredSubstitutes}/></label>}
          </div>
          {m.sample < 5 && <p className="command-muted">Limited attendance history.</p>}
          {!!participationPower.length && <p className="command-muted">Participating substitute power · {participationPower.join(' · ')}</p>}
          {records.map(event => <button type="button" className="command-history-link" key={event.key} onClick={()=>onSelect(event.key)}>
            {eventTitle(event)} · {utcTime(event.start)} · {rateText(event.metrics)}
          </button>)}
        </div>
      </details>;
    })}
  </section>;
}

export default function LeadershipReports({events,now,selected,onSelect,onProfile,onPlanner,returnLabel}) {
  const [view,setView] = useState('Archive');
  const [kind,setKind] = useState('');
  const [legion,setLegion] = useState('');
  const [period,setPeriod] = useState('');
  const [date,setDate] = useState('');
  const [limit,setLimit] = useState(20);
  const historical = useMemo(()=>events.filter(event=>event.start<=now),[events,now]);
  const filtered = useMemo(()=>historical.filter(event=>
    (!kind || event.kind===kind) && (!legion || String(event.legion)===legion) &&
    (!period || event.start>=now-Number(period)*86400000) && (view !== 'Archive' || !date || dateOnly(event.start)===date)),[historical,kind,legion,period,now,view,date]);
  const event = historical.find(item => item.key === selected);
  const reliability = useMemo(()=>{
    if (!event) return new Map();
    const ids = new Set(event.rows.map(row=>row.id));
    const records = new Map();
    for(const entry of historical) for(const row of entry.rows) if(ids.has(row.id)){
      if(!records.has(row.id))records.set(row.id,[]);
      records.get(row.id).push(row.record);
    }
    return new Map([...records].map(([id,rows])=>[id,combatantAttendance(rows)]));
  },[historical,event]);
  if (event) return <EventReport key={event.key} event={event} reliability={reliability} onProfile={onProfile}
    onPlanner={onPlanner} onClose={()=>onSelect(null)} previousView={returnLabel || view}/>;
  return <div className="command-section">
    <nav className="command-segments" aria-label="Report views">{['Archive','Watchlist','Comparisons'].map(tab=>
      <button type="button" key={tab} aria-pressed={view===tab} onClick={()=>setView(tab)}>{tab}</button>)}</nav>
    <div className="command-filters">
      <label>Event type<select aria-label="Event type" value={kind} onChange={e=>{setKind(e.target.value);setLimit(20);}}>
        <option value="">All event types</option>{Object.entries(EVENT_NAMES).map(([id,label])=><option value={id} key={id}>{label}</option>)}
      </select></label>
      <label>Legion<select aria-label="Legion" value={legion} onChange={e=>{setLegion(e.target.value);setLimit(20);}}>
        <option value="">All legions</option><option value="1">Legion 1</option><option value="2">Legion 2</option>
      </select></label>
      {view !== 'Watchlist' && <label>Period<select aria-label="Period" value={period} onChange={e=>{setPeriod(e.target.value);setLimit(20);}}>
        <option value="">All time</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
      </select></label>}
      {view === 'Archive' && <label>Event date (UTC)<input type="date" value={date} onChange={e=>{setDate(e.target.value);setLimit(20);}}/></label>}
    </div>
    {view==='Watchlist' && <Watchlist events={historical.filter(event=>(!kind||event.kind===kind)&&(!legion||String(event.legion)===legion))}
      now={now} onProfile={onProfile} onSelect={onSelect}/>}
    {view==='Comparisons' && <Comparisons events={filtered} onSelect={onSelect}/>}
    {view==='Archive' && <section className="command-section"><h3>Event archive</h3>
      {filtered.length ? <div className="command-card">{filtered.slice(0,limit).map(event=><button key={event.key} type="button"
        className="command-archive-row" onClick={()=>onSelect(event.key)}>
        <span><strong>{eventTitle(event)}</strong><small>{utcTime(event.start)}</small></span>
        <span><strong>{rateText(event.metrics)}</strong><small>{event.plan&&event.metrics.completion===100?'Complete':event.plan?'Partial':'Roster unavailable'}</small></span>
      </button>)}</div> : <p className="command-empty">No past battles match these filters.</p>}
      {filtered.length>limit && <button type="button" className="command-button" onClick={()=>setLimit(limit+20)}>Show older events</button>}
    </section>}
  </div>;
}
