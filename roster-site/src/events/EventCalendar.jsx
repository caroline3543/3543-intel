import {useState} from 'react';
import {kinds} from './history.js';
import {KIND_ICON_PATHS} from './eventPresentation.js';
import {allianceColour, isoDay, monthGrid, weekOf, shiftMonth, inZone, DAY} from './calendarModel.js';
import './eventCalendar.css';

const monthName = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-NZ', {month: 'long', year: 'numeric', timeZone: 'UTC'});
const longDay = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-NZ', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'});
const shortDay = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-NZ', {day: '2-digit', month: 'short', timeZone: 'UTC'});
const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>;
const Chevron = ({left = false}) => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={left ? 'm10 3-5 5 5 5' : 'm6 3 5 5-5 5'}/></svg>;
const KindIcon = ({kind}) => KIND_ICON_PATHS[kind] ? <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={KIND_ICON_PATHS[kind]}/></svg> : <span className="ecal-icon-gap"/>;

// One calendar entry. Tapping the row opens the event; the gold action opens attendance recording.
function Row({item, showDate, zone, open, act}) {
  const {status} = item;
  const meta = [item.alliance || 'State-wide', item.legion && 'Legion ' + item.legion].filter(Boolean).join(' · ');
  return <div className="ecal-row" style={{'--ecal-accent': allianceColour(item.alliance)}}>
    <button type="button" className="ecal-open" onClick={() => open(item)}
      aria-label={[kinds[item.kind], meta, longDay(item.date), item.time && item.time + ' ' + zone, status.note, status.action].filter(Boolean).join(', ')}>
      <span className="ecal-when">{showDate && <small>{shortDay(item.date)}</small>}<strong>{item.time || '—'}</strong><small>{zone}</small></span>
      <span className="ecal-kind"><KindIcon kind={item.kind}/></span>
      <span className="ecal-what"><strong>{kinds[item.kind]}</strong><small>{meta}</small></span>
      <Chevron/>
    </button>
    {(status.note || status.action) && <div className="ecal-status">
      {status.note && <span data-tone={status.tone}>{status.note}</span>}
      {status.action && <button type="button" className="ecal-action" onClick={() => act(item)}>{status.action}</button>}
    </div>}
  </div>;
}

function Day({iso, today, selected, inMonth, items, pick}) {
  return <button type="button" className="ecal-day" aria-pressed={selected} data-today={today || undefined} data-out={!inMonth || undefined}
    aria-label={longDay(iso) + (items.length ? ', ' + items.length + (items.length === 1 ? ' event' : ' events') : '')} onClick={() => pick(iso)}>
    <span>{Number(iso.slice(8))}</span>
    <span className="ecal-dots" aria-hidden="true">{items.slice(0, 3).map((i) =>
      <i key={i.id} data-open={i.status.outstanding || undefined} style={{'--ecal-dot': allianceColour(i.alliance)}}/>)}</span>
  </button>;
}

export function EventCalendar({items: source, date, setDate, now, open, act, onRecordPast, onAddEvent, stateWide}) {
  const [view, setView] = useState('Month');
  const [showPast, setShowPast] = useState(true);
  // UTC by default (project rule); Local shows the same events on this device's clock.
  const [local, setLocal] = useState(false);
  const {items, today, zone} = inZone(source, now, local);
  const shown = items.filter((i) => showPast || i.date >= today);
  const byDay = new Map();
  for (const i of shown) { if (!byDay.has(i.date)) byDay.set(i.date, []); byDay.get(i.date).push(i); }
  const hiddenOutstanding = showPast ? 0 : items.filter((i) => i.status.outstanding && !shown.includes(i)).length;
  const move = (delta) => setDate(view === 'Week' ? isoDay(Date.parse(date + 'T00:00:00Z') + delta * 7 * DAY) : shiftMonth(date, delta));
  const week = weekOf(date);
  const list = view === 'Month' ? byDay.get(date) || []
    : view === 'Week' ? shown.filter((i) => i.date >= week[0] && i.date <= week[6])
    : shown;
  const title = view === 'Month' ? longDay(date) : view === 'Week' ? (week.includes(today) ? 'This week' : 'Week of ' + shortDay(week[0])) : 'Agenda';
  const grid = view === 'Month' ? monthGrid(date) : view === 'Week' ? week : [];
  return <section className="ecal" aria-label="Calendar">
    <header className="ecal-head">
      <h2>{monthName(date)}</h2>
      <div className="ecal-nav">
        <button type="button" onClick={() => setDate(today)}>Today</button>
        {view !== 'Agenda' && <>
          <button type="button" aria-label={view === 'Week' ? 'Previous week' : 'Previous month'} onClick={() => move(-1)}><Chevron left/></button>
          <button type="button" aria-label={view === 'Week' ? 'Next week' : 'Next month'} onClick={() => move(1)}><Chevron/></button>
        </>}
        {onAddEvent && <button type="button" className="ecal-plus" aria-label="Add event" onClick={onAddEvent}><Plus/></button>}
      </div>
    </header>
    <div className="ecal-views" role="group" aria-label="Calendar view">
      {['Month', 'Week', 'Agenda'].map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
    </div>
    <div className="ecal-options">
      <div className="ecal-zone" role="group" aria-label="Time zone">
        <button type="button" aria-pressed={!local} onClick={() => setLocal(false)}>UTC</button>
        <button type="button" aria-pressed={local} onClick={() => setLocal(true)}>Local</button>
      </div>
      <button type="button" className="ecal-past" aria-pressed={showPast} onClick={() => setShowPast(!showPast)}>
        <span className="ecal-check" aria-hidden="true">{showPast && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>}</span>
        Show past events</button>
    </div>
    {hiddenOutstanding > 0 && <p className="ecal-hint" role="status">Past battles are hidden. {hiddenOutstanding === 1 ? '1 battle still needs' : hiddenOutstanding + ' battles still need'} attendance.</p>}
    {grid.length > 0 && <>
      <div className="ecal-weekdays" aria-hidden="true">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="ecal-grid">{grid.map((iso) => <Day key={iso} iso={iso} today={iso === today} selected={iso === date}
        inMonth={view === 'Week' || iso.slice(0, 7) === date.slice(0, 7)} items={byDay.get(iso) || []} pick={setDate}/>)}</div>
      <p className="ecal-legend"><span><i/>Attendance to record</span></p>
    </>}
    <div className="ecal-list-head"><h3>{title}</h3>
      {onRecordPast && <button type="button" className="ecal-add" onClick={onRecordPast}>Record a past event</button>}</div>
    {list.length ? list.map((i) => <Row key={i.id} item={i} showDate={view !== 'Month'} zone={zone} open={open} act={act}/>)
      : <p className="ecal-empty">{view === 'Month' ? 'No events on this day.' : showPast ? 'No events.' : 'Nothing upcoming. Past events are hidden.'}</p>}
    {stateWide}
  </section>;
}
