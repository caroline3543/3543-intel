import {useMemo, useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {AttendanceIcon} from '../../../src/components/players/AttendanceIcon.jsx';
import {attendancePercent, combatantAttendance, substituteParticipated} from '../../../src/services/attendanceHistory.js';
import {EVENT_NAMES, attendanceLabel} from '../../../src/services/eventPlanner.js';
import {groupLeadershipEvents, leadershipPower, leadershipTeams, leadershipWatchlist} from '../../../src/services/eventLeadership.js';
import {eventTitle, percent, utcTime} from './EventCommandCentre.jsx';

const name = row => row.player?.username || row.player?.alias || 'Player ' + row.id;
const powerFormat = new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:2});
const powerText = value => value == null ? 'Unavailable' : powerFormat.format(value);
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

function ShareReport({text,label}) {
  const [message,setMessage] = useState('');
  const [showText,setShowText] = useState(false);
  return <div>
    <button className="command-button" type="button" onClick={async () => {
      try {await navigator.clipboard.writeText(text); setMessage('Copied');}
      catch {setShowText(true); setMessage('Select the report text to copy');}
    }}>{label}</button>
    {message && <span className="command-copy-status" role="status">{message}</span>}
    {showText && <textarea className="command-copy-text" aria-label={label + ' text'} readOnly value={text} onFocus={e => e.target.select()}/>}
  </div>;
}

function EventReport({event, reliability, onProfile, onPlanner, onClose, previousView}) {
  const {metrics:m,rows,plan} = event;
  const power = leadershipPower(event);
  const teams = leadershipTeams(event);
  const combatants = rows.filter(row => row.record.role === 'join');
  const substitutes = rows.filter(row => row.record.role === 'sub');
  const absent = combatants.filter(row => row.status === 'no-show');
  const excused = combatants.filter(row => row.status === 'excused');
  const participating = substitutes.filter(row => substituteParticipated(row.record));
  const unused = substitutes.filter(row => row.status === 'not-called').length;
  const lists = [
    ['Absent combatants',absent],['Excused combatants',excused],['Attended combatants',combatants.filter(row => row.status === 'attended')],
    ['Participating substitutes',participating],['Pending combatants',combatants.filter(row => !row.status)],
  ];
  const names = rows => rows.map(name).join(', ') || 'None recorded';
  const heading = eventTitle(event) + ' · ' + utcTime(event.start);
  const absentText = absent.map(row => name(row) + ' (' + powerText(row.power) + ')').join(', ') || 'None recorded';
  const text = [heading, 'Combatant attendance: ' + rateText(m), 'Absent: ' + absentText,
    'Excused: ' + names(excused), 'Participating substitutes: ' + names(participating),
    'Registered power missed through no-shows: ' + coverage(power.noShows),
    'Net registered power: ' + powerText(power.net),
    'Repeat combatant no-shows in recorded history: ' + names(absent.filter(row => reliability.get(row.id)?.noShows >= 2))].join('\n');
  return <article className="command-section command-report" aria-label="Event attendance report">
    <button type="button" className="command-button" onClick={onClose}>‹ Back to {previousView.toLowerCase()}</button>
    <h3>{eventTitle(event)}</h3><p className="command-muted">{utcTime(event.start)}</p>
    <Metrics entries={[
      ['Combatant attendance',rateText(m)],['Attendance completion',plan ? percent(m.completion)+' · '+m.resolved+'/'+m.registered : 'Unavailable'],
      ['Registered combatants',plan ? m.registered : 'Unavailable'],['Attended combatants',m.attended],
      ['Combatant no-shows',m.noShows],['Excused combatants',m.excused],['Pending combatants',m.pending],
      ['Registered substitutes',plan ? substitutes.length : 'Unavailable'],['Participating substitutes',m.participated],
      ['Unused substitutes',plan ? unused : 'Unavailable'],
      ...(substitutes.length-unused-m.participated>0 ?
        [['Historical substitute exceptions',substitutes.length-unused-m.participated]] : []),
      ['Substitute utilisation',plan ? percent(attendancePercent(m.participated,substitutes.length)) : 'Unavailable'],
    ]}/>
    {!plan && <p className="command-muted">The saved player records are available. Registration totals and completion require the historical roster.</p>}
    <div className="command-card">{lists.map(([label,players],index) =>
      <details className="command-detail" key={label} open={index === 0 ? true : undefined}>
        <summary>{label} <span>{players.length}</span></summary>
        {players.length ? players.map(row => {
          const stats = reliability.get(row.id);
          return <Identity key={row.id} row={row} onProfile={onProfile}
            description={statusText(row.status) + ' · ' + (row.power === null ? 'Power unavailable' : powerText(row.power) + ' troop power') +
              (stats?.sample ? ' · Reliability ' + rateText(stats) : ' · Limited reliability history')}/>;
        }) : <p className="command-empty">None recorded.</p>}
      </details>
    )}</div>
    <details className="command-card command-detail">
      <summary>Registered troop power impact</summary>
      <div className="command-detail-body">
        <p className="command-muted">{EVENT_NAMES[event.kind]} registration estimates. Coverage shows which players have a reading saved by event start.</p>
        <Metrics entries={[
          ['Registered combatant power',coverage(power.registered)],['Attended combatant power',coverage(power.attended)],
          ['No-show combatant power',coverage(power.noShows)],['Excused combatant power',coverage(power.excused)],
          ['Participating substitute power',coverage(power.substitutes)],['Available registered power',coverage(power.available)],
          ['Net shortfall or surplus',powerText(power.net)],['Registered combatant power retained',percent(power.retained)],
        ]}/>
      </div>
    </details>
    <details className="command-card command-detail">
      <summary>Team attendance</summary>
      <div className="command-detail-body">
        {teams.length ? <><p className="command-muted">Team assignments from the archived roster. Ranked by no-shows.</p>
          {teams.map(team => <div className="command-team" key={team.id}><strong>{team.name} · {rateText(team.metrics)}</strong>
            <small>{team.metrics.registered} assigned · {team.metrics.attended} attended · {team.metrics.noShows} no-shows · {team.metrics.excused} excused · {team.metrics.pending} pending</small>
            <small>No-show power · {coverage(team.power)}</small></div>)}</> :
          <p className="command-muted">A historical team assignment snapshot is unavailable.</p>}
      </div>
    </details>
    <div className="command-actions">
      <ShareReport label="Copy leadership report" text={text}/>
      <ShareReport label="Copy absence report" text={heading+'\nAbsent: '+absentText+'\nExcused: '+names(excused)}/>
      {event.current && <button className="command-button" type="button" onClick={() => onPlanner(event.kind,{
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
  const [threshold,setThreshold] = useState(() => Number(localStorage.getItem('caroline3573-repeat-no-show')) || 2);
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
        setThreshold(Number(e.target.value)); localStorage.setItem('caroline3573-repeat-no-show',e.target.value);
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

export default function LeadershipReports({events,now,selected,onSelect,onProfile,onPlanner}) {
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
    onPlanner={onPlanner} onClose={()=>onSelect(null)} previousView={view}/>;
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
      </button>)}</div> : <p className="command-empty">No historical events match these filters.</p>}
      {filtered.length>limit && <button type="button" className="command-button" onClick={()=>setLimit(limit+20)}>Show older events</button>}
    </section>}
  </div>;
}
