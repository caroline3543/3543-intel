import {useId,useState} from 'react';
import {EVENT_LIMITS,EVENT_NAMES} from '../../../src/services/eventPlanner.js';
import {allianceSummary} from '../../../src/services/eventOverview.js';
import {utcTime} from './eventPresentation.js';
import {BetaBadge} from '../components/BetaBadge.jsx';

function Chevron({down=false}) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={down ? 'm3 6 5 5 5-5' : 'm6 3 5 5-5 5'}/></svg>;
}
const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>;
const History = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2"/></svg>;

const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);
const ICON_PATHS = {
  canyon:'m3 20 6-15 4 7 4-5 5 13H3Z',
  foundry:'M3 21V11l6-4v5l6-4v5l6-4v12H3Zm4-4h2m3 0h2m3 0h2M4 9V3h3v4',
};
const KindIcon = ({kind}) => <span className="events-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ICON_PATHS[kind]}/></svg></span>;
const ClipboardCheck = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2m1 11 2 2 4-4"/></svg>;

export const STATE_LABELS = {ready:'Ready', planning:'Planning', 'not-started':'Not started', completed:'Completed'};
const PHASE_LABELS = {'battle-completed':'Battle completed', 'attendance-pending':'Attendance to complete', completed:'Completed'};
export const slotLabel = slot => slot.state === 'completed' ? PHASE_LABELS[slot.phase] : STATE_LABELS[slot.state];
const tone = slot => slot.state === 'completed' ? (slot.phase === 'attendance-pending' ? 'attention' : slot.phase === 'completed' ? 'ready' : 'neutral') : slot.state;

function detail(slot) {
  if (slot.state === 'not-started') return 'Not set up';
  const limit = EVENT_LIMITS[slot.kind];
  const teams = new Set(Object.values(slot.plan.teams || {})).size;
  const parts = [slot.counts.combatants + '/' + limit.join + ' combatants'];
  if (slot.counts.substitutes) parts.push(slot.counts.substitutes + ' substitutes');
  parts.push(teams ? teams + (teams === 1 ? ' team' : ' teams') : 'No teams yet');
  return parts.join(' · ');
}

// A legion row: its own readiness, the facts that matter and the first thing that needs doing.
export function LegionRow({slot, showAlliance = false, onOpen}) {
  const first = slot.issues[0];
  return <button type="button" className="ev3-legion" data-state={tone(slot)} onClick={() => onOpen(slot, first?.view)}>
    <span className="ev3-legion-main">
      <strong>{showAlliance ? slot.alliance + ' · ' : ''}Legion {slot.legion}</strong>
      <small>{detail(slot)}{Number.isFinite(slot.start) ? ' · ' + new Date(slot.start).toISOString().slice(11,16) + ' UTC' : ''}</small>
      {first && <small className="ev3-issue">{first.label}{slot.issues.length > 1 ? ' · +' + (slot.issues.length - 1) + ' more' : ''}</small>}
    </span>
    <span className="ev3-chip" data-state={tone(slot)}>{slotLabel(slot)}</span>
    <span className="ev3-chevron"><Chevron/></span>
  </button>;
}

function Dots({slots}) {
  return <span className="ev3-dots" aria-hidden="true">{slots.map(slot => <i key={slot.legion} data-state={tone(slot)}/>)}</span>;
}

function Counts({summary}) {
  return <div className="ev3-counts" role="group" aria-label="Readiness">
    <div data-state="ready"><b>{summary.ready}</b><small>Ready</small></div>
    <div data-state="planning"><b>{summary.planning}</b><small>Planning</small></div>
    <div data-state="not-started"><b>{summary.notStarted}</b><small>Not started</small></div>
  </div>;
}

const dateLabel = cycle => cycle?.date ? new Date(cycle.date + 'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}) : 'Unscheduled';

export function EventKindCard({row, alliance, attentionOnly, expanded, now = Date.now(), onToggleAlliance, onOpen, onStartCycle, onPrevious, previousCount, onHistoricalTask}) {
  const {kind, current, byAlliance, summary, historicalTasks, attention} = row;
  const label = EVENT_NAMES[kind];
  // The heading and the selector already say which event and alliance this is, so an idle card says one thing.
  const header = <header className="ev3-card-head">
    <KindIcon kind={kind}/>
    <span className="ev3-card-title"><h3>{label}<BetaBadge kind={kind}/></h3>
      <small>{current && row.participants?.length ? dateLabel(current) : 'No upcoming battle'}</small></span>
  </header>;

  if (attentionOnly) {
    if (!attention.length && !historicalTasks.length) return null;
    return <article className="ev3-card" aria-label={label + ' needs attention'}>
      {header}
      <div className="ev3-rows">{attention.map(slot => <LegionRow key={slot.alliance + slot.legion} slot={slot} showAlliance={!alliance} onOpen={onOpen}/>)}</div>
      <AttendanceSummary tasks={historicalTasks} now={now} onOpen={onHistoricalTask}/>
    </article>;
  }

  const tags = [...byAlliance.keys()];
  const legionsFor = tag => (byAlliance.get(tag) || []).filter(slot => current?.slots.includes(slot) || slot.state === 'not-started');
  return <article className="ev3-card" aria-label={label}>
    {header}
    {current && tags.length ? <>
      <Counts summary={summary}/>
      {alliance
        ? <div className="ev3-rows">{(byAlliance.get(alliance) || []).map(slot => <LegionRow key={slot.legion} slot={slot} onOpen={onOpen}/>)}</div>
        : <div className="ev3-groups">{tags.map(tag => {
            const slots = byAlliance.get(tag) || [];
            const summaryRow = allianceSummary(slots);
            const open = Boolean(expanded[kind + ':' + tag]);
            return <div className="ev3-group" key={tag}>
              <button type="button" className="ev3-group-head" aria-expanded={open} onClick={() => onToggleAlliance(kind + ':' + tag)}>
                <strong>{tag}</strong><Dots slots={slots}/><small>{summaryRow.label}</small><Chevron down/>
              </button>
              {open && <div className="ev3-rows">{slots.map(slot => <LegionRow key={slot.legion} slot={slot} onOpen={onOpen}/>)}</div>}
            </div>;
          })}</div>}
    </> : <div className="ev3-empty"><strong>No battle plans yet</strong><p>Start planning for your alliance.</p></div>}
    <button type="button" className="ev3-start" data-prominent={current ? undefined : 'true'} onClick={() => onStartCycle(kind)}><Plus/><span>Plan battle</span></button>
    <AttendanceSummary tasks={historicalTasks} now={now} onOpen={onHistoricalTask}/>
    <button type="button" className="ev3-previous" onClick={() => onPrevious(kind)}><History/><span>Event history</span>
      {previousCount > 0 && <small>{previousCount}</small>}<Chevron/></button>
  </article>;
}

const shortDate = ms => new Date(ms).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});

// One compact, collapsed line per event kind. Expanding lists only the planners still inside their own
// 168 h follow-up window; the headline never claims a shared deadline when the deadlines differ.
function AttendanceSummary({tasks, now, onOpen}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  if (!tasks.length) return null;
  return <section className="ev3-outstanding" aria-label="Attendance to complete">
    <button type="button" className="ev3-outstanding-head" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(value => !value)}>
      <ClipboardCheck/>
      <span className="ev3-outstanding-text"><strong>Attendance to complete</strong>
        <small>{plural(tasks.length, 'legion')} · {plural(tasks.reduce((sum, task) => sum + task.pending, 0), 'player')}</small></span>
      <Chevron down/>
    </button>
    <div id={panel} className="ev3-rows" hidden={!open}>{tasks.map(task => <button key={task.occurrenceId + task.legion} type="button" className="ev3-legion" onClick={() => onOpen(task)}>
      <span className="ev3-legion-main"><strong>{task.alliance} · Legion {task.legion}</strong>
        <small>{shortDate(task.start)} · {task.pending} not recorded · clears {shortDate(task.clearsAt)}</small></span>
      <span className="ev3-chevron"><Chevron/></span>
    </button>)}</div>
  </section>;
}
