import {useState} from 'react';
import {attendanceHistory, attendanceStatus, attendanceSummary} from '../../services/attendanceHistory.js';
import {EVENT_NAMES} from '../../services/eventPlanner.js';
import {AttendanceIcon} from './AttendanceIcon.jsx';
import './ProfileEventReliability.css';

const labels = {attended: 'Attended', 'no-show': 'No-show', excused: 'Excused', 'not-called': 'Not called up', '': 'Pending'};
const statuses = ['attended', 'no-show', 'excused', 'not-called', ''];
const utc = start => new Date(start).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const percent = rate => rate === null ? '–' : rate + '%';
const pageSize = 8;

function Timeline({kind, history, selected, onSelect}) {
  const [page, setPage] = useState(0);
  const pageIndex = Math.min(page, Math.max(0, Math.ceil(history.length / pageSize) - 1));
  const end = history.length - pageIndex * pageSize;
  const start = Math.max(0, end - pageSize);
  return <div className="reliability-timeline" onKeyDown={event => {
    if (event.key === 'Escape' && selected?.record.kind === kind) {
      event.preventDefault();
      onSelect(null);
    }
  }}>
    <strong>{EVENT_NAMES[kind]}</strong>
    {history.length ? <>
      <div className="reliability-occurrences" aria-label={EVENT_NAMES[kind] + ' timeline'}>
        {history.slice(start, end).map(item => {
          const status = attendanceStatus(item.record);
          return <button key={item.id} type="button" data-attendance={status} aria-expanded={selected?.id === item.id}
            aria-label={EVENT_NAMES[kind] + ', ' + utc(item.start) + ', ' + labels[status]}
            onClick={() => onSelect(selected?.id === item.id ? null : item)}>
            <AttendanceIcon status={status}/>
          </button>;
        })}
      </div>
      {selected?.record.kind === kind && <div className="reliability-occurrence-info" role="region"
        aria-label="Attendance occurrence">
        <div><strong>{EVENT_NAMES[kind]}</strong><time dateTime={selected.record.startAt}>{utc(selected.start)}</time></div>
        <dl>
          <div><dt>Alliance</dt><dd>{selected.record.alliance || 'Not recorded'}</dd></div>
          <div><dt>Legion</dt><dd>{selected.record.legion ?? 'Not recorded'}</dd></div>
          <div><dt>Registration</dt><dd>{selected.record.role === 'sub' ? 'Substitute' : 'Combatant'}</dd></div>
          <div><dt>Result</dt><dd>{labels[attendanceStatus(selected.record)]}</dd></div>
        </dl>
      </div>}
      {history.length > pageSize && <div className="reliability-pagination">
        {end < history.length && <button type="button" onClick={() => {onSelect(null); setPage(pageIndex - 1);}}>Newer</button>}
        {start > 0 && <button type="button" onClick={() => {onSelect(null); setPage(pageIndex + 1);}}>Older</button>}
      </div>}
    </> : <span className="reliability-muted">No recorded occurrences</span>}
  </div>;
}

export function ProfileEventReliability({records}) {
  const [selectedId, setSelectedId] = useState(null);
  const history = attendanceHistory(records).filter(item => item.start <= Date.now());
  const summary = attendanceSummary(history);
  const {overall} = summary;
  const selected = history.find(item => item.id === selectedId);
  return <details className="soft-profile-card event-reliability">
    <summary>Event reliability</summary>
    <div className="reliability-overview">
      <div className="reliability-ring" aria-label={overall.rate === null ? 'Overall reliability unavailable' : 'Overall reliability ' + percent(overall.rate)}>
        <svg viewBox="0 0 76 76" aria-hidden="true">
          <circle cx="38" cy="38" r="32"/>
          {overall.rate !== null && <circle cx="38" cy="38" r="32" pathLength="100" strokeDasharray={overall.rate + ' 100'} transform="rotate(-90 38 38)"/>}
        </svg>
        <strong>{percent(overall.rate)}</strong>
      </div>
      <div><strong>{overall.attended} of {overall.sample} attended</strong>
        <div className="reliability-muted">{overall.sample ? overall.sample + ' eligible resolved ' + (overall.sample === 1 ? 'event' : 'events') : 'No eligible resolved events'}</div>
        {overall.sample > 0 && overall.sample < 5 && <div className="reliability-limited">Limited attendance history</div>}
      </div>
    </div>
    <div className="reliability-tiles">
      {statuses.slice(0, 3).map((status, index) => <div key={status} data-attendance={status}>
        <AttendanceIcon status={status}/><strong>{[overall.attended, overall.noShows, overall.excused][index]}</strong>
        <span>{labels[status]}</span>
      </div>)}
    </div>
    {Object.entries(EVENT_NAMES).map(([kind, name]) => {
      const {attended, sample, rate} = summary[kind];
      return <div className="reliability-event" key={kind}>
        <AttendanceIcon status={kind}/>
        <div><strong>{name}</strong><div className="reliability-muted">{sample ? attended + ' of ' + sample + ' attended' : 'No eligible resolved events'}</div>
          <div className="reliability-track" role={rate === null ? undefined : 'progressbar'}
            aria-hidden={rate === null || undefined} aria-label={rate === null ? undefined : name + ' reliability'}
            aria-valuemin={rate === null ? undefined : 0} aria-valuemax={rate === null ? undefined : 100}
            aria-valuenow={rate ?? undefined}>
            {rate !== null && <span className="reliability-fill" style={{width: rate + '%'}}/>}
          </div>
        </div>
        <strong>{percent(rate)}</strong>
      </div>;
    })}
    {overall.participated > 0 && <p className="reliability-muted">Substitute appearances · {overall.participated}</p>}
    <details className="reliability-history">
      <summary>Attendance history</summary>
      {Object.keys(EVENT_NAMES).map(kind => <Timeline key={kind} kind={kind}
        history={history.filter(({record}) => record.kind === kind)} selected={selected}
        onSelect={item => setSelectedId(item?.id ?? null)}/>)}
      {history.length > 0 && <div className="reliability-legend" aria-label="Attendance legend">
        {statuses.map(status => <span key={status} data-attendance={status}><AttendanceIcon status={status} size={14}/>{labels[status]}</span>)}
      </div>}
    </details>
  </details>;
}
