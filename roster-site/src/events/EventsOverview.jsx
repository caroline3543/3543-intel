import {EVENT_LIMITS,EVENT_NAMES} from '../../../src/services/eventPlanner.js';
import {allianceSummary} from '../../../src/services/eventOverview.js';
import {utcTime} from './eventPresentation.js';

function Chevron({down=false}) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={down ? 'm3 6 5 5 5-5' : 'm6 3 5 5-5 5'}/></svg>;
}
const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>;
const History = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2"/></svg>;

export const STATE_LABELS = {ready:'Ready', planning:'Planning', 'not-started':'Not started', completed:'Completed'};
const PHASE_LABELS = {'battle-completed':'Battle completed', 'attendance-pending':'Attendance pending', completed:'Completed'};
export const slotLabel = slot => slot.state === 'completed' ? PHASE_LABELS[slot.phase] : STATE_LABELS[slot.state];
const tone = slot => slot.state === 'completed' ? (slot.phase === 'attendance-pending' ? 'attention' : slot.phase === 'completed' ? 'ready' : 'neutral') : slot.state;

function detail(slot) {
  if (slot.state === 'not-started') return 'No planner started';
  const limit = EVENT_LIMITS[slot.kind];
  const teams = new Set(Object.values(slot.plan.teams || {})).size;
  const parts = [slot.counts.combatants + '/' + limit.join + ' combatants'];
  if (slot.counts.substitutes) parts.push(slot.counts.substitutes + ' subs');
  parts.push(teams ? teams + (teams === 1 ? ' team' : ' teams') : 'Teams pending');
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

export function EventKindCard({row, alliance, attentionOnly, expanded, onToggleAlliance, onOpen, onStartCycle, onPrevious, previousCount, onHistoricalTask}) {
  const {kind, current, byAlliance, summary, historicalTasks, attention} = row;
  const label = EVENT_NAMES[kind];
  const header = <header className="ev3-card-head">
    <span className="ev3-card-title"><h3>{label}</h3>
      <small>{alliance || 'All alliances'} · {current ? dateLabel(current) : 'No active event'}</small></span>
  </header>;

  if (attentionOnly) {
    if (!attention.length && !historicalTasks.length) return null;
    return <article className="ev3-card" aria-label={label + ' needs attention'}>
      {header}
      <div className="ev3-rows">{attention.map(slot => <LegionRow key={slot.alliance + slot.legion} slot={slot} showAlliance={!alliance} onOpen={onOpen}/>)}</div>
      <HistoricalTasks tasks={historicalTasks} onOpen={onHistoricalTask}/>
    </article>;
  }

  const tags = [...byAlliance.keys()];
  const legionsFor = tag => (byAlliance.get(tag) || []).filter(slot => current?.slots.includes(slot) || slot.state === 'not-started');
  return <article className="ev3-card" aria-label={label}>
    {header}
    {current ? <>
      <Counts summary={summary}/>
      {alliance
        ? <div className="ev3-rows">{(byAlliance.get(alliance) || []).map(slot => <LegionRow key={slot.legion} slot={slot} onOpen={onOpen}/>)}</div>
        : <div className="ev3-groups">{tags.map(tag => {
            const slots = byAlliance.get(tag) || [];
            const summaryRow = allianceSummary(slots);
            const open = Boolean(expanded[kind + ':' + tag]);
            return <div className="ev3-group" key={tag}>
              <button type="button" className="ev3-group-head" aria-expanded={open} onClick={() => onToggleAlliance(kind + ':' + tag)}>
                <strong>{tag}</strong><Dots slots={slots}/><small>{summaryRow.label}</small><Chevron down={open}/>
              </button>
              {open && <div className="ev3-rows">{slots.map(slot => <LegionRow key={slot.legion} slot={slot} onOpen={onOpen}/>)}</div>}
            </div>;
          })}</div>}
    </> : <div className="ev3-between">
      <p><strong>No active event</strong></p>
      <p>Ready for your next battle.</p>
    </div>}
    <button type="button" className="ev3-start" data-prominent={current ? undefined : 'true'} onClick={() => onStartCycle(kind)}><Plus/><span>Start next event cycle</span></button>
    <HistoricalTasks tasks={historicalTasks} onOpen={onHistoricalTask}/>
    <button type="button" className="ev3-previous" onClick={() => onPrevious(kind)}><History/><span>Previous events</span>
      {previousCount > 0 && <small>{previousCount}</small>}<Chevron/></button>
  </article>;
}

function HistoricalTasks({tasks, onOpen}) {
  if (!tasks.length) return null;
  return <section className="ev3-history" aria-label="Unfinished attendance from previous events">
    <h4>Previous event · attendance still open</h4>
    {tasks.map(task => <button key={task.occurrenceId} type="button" className="ev3-legion" data-state="attention" onClick={() => onOpen(task)}>
      <span className="ev3-legion-main"><strong>{task.alliance} · Legion {task.legion}</strong>
        <small>{EVENT_NAMES[task.kind]} · {dateLabel({date:task.cycleDate})}</small><small className="ev3-issue">{task.issues[0].label}</small></span>
      <span className="ev3-chip" data-state="attention">Historical</span><span className="ev3-chevron"><Chevron/></span>
    </button>)}
  </section>;
}
