import {useEffect,useMemo,useRef,useState} from 'react';
import {EVENT_NAMES,plannerSlot} from '../../../src/services/eventPlanner.js';
import {DUPLICATE_OPTIONS,duplicateSources,duplicatedPlan,eventLifecycle,startBlocker,startEventAction} from '../../../src/services/eventLifecycle.js';
import {findCycleByKey,newCycleId,validCycleDate} from '../../../src/services/eventCycles.js';
import {nextEventDate} from '../../../src/services/eventOverview.js';
import './startEventSheet.css';

const requires = {roles:'roster',teams:'roles'};
const reasonText = {unconfirmed:'copied, not confirmed',  'alliance-changed':'alliance changed', 'no-troop-info':'no troop information'};

// Start new event cycle: create or open the shared cycle for a date, then initialise this alliance's
// independent planner for each chosen legion, either fresh or from a previous planner.
export function StartCycleSheet({kind,storage,players=[],alliances,alliance:initialAlliance,startWithCopy=false,onStart,onOpen,onClose}) {
  const [now] = useState(Date.now);
  const [alliance,setAlliance] = useState(initialAlliance || alliances[0]);
  const [date,setDate] = useState(() => nextEventDate(now,storage,kind) || '');
  const [legions,setLegions] = useState([1,2]);
  const [mode,setMode] = useState(() => startWithCopy && duplicateSources(storage,{kind,alliance:initialAlliance || alliances[0],legion:1},Date.now()).length + duplicateSources(storage,{kind,alliance:initialAlliance || alliances[0],legion:2},Date.now()).length > 0 ? 'reuse' : 'fresh');
  const [include,setInclude] = useState({roster:true,roles:true,teams:true,teamNames:true,time:true,settings:true});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const dialog = useRef(null);
  useEffect(() => { dialog.current?.querySelector('input,select,button')?.focus(); },[]);
  const existing = validCycleDate(date) ? findCycleByKey(storage,kind,date) : null;
  const rows = useMemo(() => [1,2].map(legion => {
    const slot = {kind,alliance,legion};
    const sources = duplicateSources(storage,slot,now);
    const preview = mode === 'reuse' && sources[0] ? duplicatedPlan({players,foundry:storage},{...slot,occurrenceId:'preview',sourceOccurrenceId:sources[0].occurrenceId,include}) : null;
    const plan = plannerSlot(storage,kind,alliance,legion);
    return {legion,sources,preview,blocker:startBlocker(storage,slot,now),inCycle:Boolean(existing && plan.cycleId === existing.id)};
  }),[storage,kind,alliance,mode,include,players,now,existing]);
  const toggle = id => setInclude(previous => {
    const next = {...previous,[id]:!previous[id]};
    if (next.teams && !next.roles) next.roles = true;
    if (next.roles && !next.roster) next.roster = true;
    if (!next.roster) next.roles = false;
    if (!next.roles) next.teams = false;
    return next;
  });
  const chosen = rows.filter(row => legions.includes(row.legion));
  const reviewTotal = chosen.reduce((total,row) => total + Object.keys(row.preview?.plan.review || {}).length,0);
  const skipped = chosen.reduce((total,row) => total + (row.preview?.skipped.length || 0),0);
  async function submit(event) {
    event.preventDefault();
    if (busy || !validCycleDate(date) || !chosen.length) return;
    setBusy(true);
    setError('');
    // One cycle id for the whole submit; the cycle's natural key makes a repeat or a race harmless.
    const cycle = {date,id:existing?.id || newCycleId(kind)};
    let opened = null;
    for (const row of chosen) {
      if (row.inCycle) { opened ??= row.legion; continue; }
      if (row.blocker) { setError(alliance + ' Legion ' + row.legion + ': ' + row.blocker.message); setBusy(false); return; }
      const duplicate = mode === 'reuse' && row.sources[0] ? {sourceOccurrenceId:row.sources[0].occurrenceId,include} : undefined;
      const result = await onStart(startEventAction(storage,{kind,alliance,legion:row.legion,cycle,duplicate}));
      if (result?.error || result?.changed === false) { setError('Legion ' + row.legion + ' changed on another device. Review it and try again.'); setBusy(false); return; }
      opened ??= row.legion;
    }
    setBusy(false);
    onOpen?.(alliance,opened ?? chosen[0].legion);
    onClose();
  }
  return <div className="start-sheet-backdrop" onMouseDown={event => {if (event.target === event.currentTarget) onClose();}}>
    <form ref={dialog} className="start-sheet" role="dialog" aria-modal="true" aria-label={'Start new ' + EVENT_NAMES[kind] + ' event cycle'} onSubmit={submit}
      onKeyDown={event => {if (event.key === 'Escape') onClose();}}>
      <header><h2>Start new {EVENT_NAMES[kind]} cycle</h2>
        <button type="button" className="start-sheet-close" aria-label="Close" onClick={onClose}>×</button></header>
      <p className="start-sheet-note">One shared battle. Each alliance and legion keeps its own roster and attendance; previous attendance is unchanged.</p>
      <div className="start-sheet-where">
        <label>Battle date (UTC)<input type="date" value={date} onChange={event => setDate(event.target.value)} required/></label>
        <label>Alliance<select value={alliance} onChange={event => setAlliance(event.target.value)}>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select></label>
      </div>
      {existing && <p className="start-sheet-note" role="status">This cycle already exists. It will be opened, and only your planners are added to it.</p>}
      <fieldset className="start-sheet-mode"><legend>Planners to set up for {alliance}</legend>
        {rows.map(row => <label key={row.legion}><input type="checkbox" checked={legions.includes(row.legion)} onChange={() => setLegions(previous => previous.includes(row.legion) ? previous.filter(value => value !== row.legion) : [...previous,row.legion].sort())}/>
          {' '}Legion {row.legion}{row.inCycle ? <small> · already in this cycle</small> : row.blocker ? <small> · {row.blocker.state === 'completed' ? 'attendance not open yet' : 'has an event in ' + row.blocker.state}</small> : eventLifecycle(plannerSlot(storage,kind,alliance,row.legion),{now}) === 'draft' ? <small> · clean draft will be reused</small> : null}</label>)}
      </fieldset>
      <fieldset className="start-sheet-mode"><legend>Starting point</legend>
        <label><input type="radio" name="cycle-mode" checked={mode === 'fresh'} onChange={() => setMode('fresh')}/> Start fresh</label>
        <label><input type="radio" name="cycle-mode" checked={mode === 'reuse'} disabled={!rows.some(row => row.sources.length)} onChange={() => setMode('reuse')}/> Reuse previous planner{!rows.some(row => row.sources.length) && <small> · none for {alliance} yet</small>}</label>
      </fieldset>
      {mode === 'reuse' && <fieldset className="start-sheet-copy"><legend>Reuse from the latest previous planner</legend>
        <div className="start-sheet-options">{DUPLICATE_OPTIONS.map(([id,label]) =>
          <label key={id}><input type="checkbox" checked={Boolean(include[id])} disabled={requires[id] && !include[requires[id]]} onChange={() => toggle(id)}/> {label}</label>)}</div>
        {(include.roles || include.teams) && <small>{include.teams ? 'Team assignments need the roster and the combatant and substitute selections, so those stay on.' : 'Combatant and substitute selections need the roster, so it stays on.'}</small>}
        <small>Attendance, no-shows, availability confirmations, outstanding tasks, completion status and the previous event identity are never copied.</small>
        {reviewTotal > 0 && <small role="status">{reviewTotal} copied {reviewTotal === 1 ? 'registration is' : 'registrations are'} flagged for review. Copied players are not confirmed for this event.</small>}
        {skipped > 0 && <small role="status">{skipped} {skipped === 1 ? 'player is' : 'players are'} not carried over (left the state or assigned to another legion).</small>}
        {chosen.some(row => Object.values(row.preview?.plan.review || {}).some(reasons => reasons.length > 1)) && <small>Review reasons: {[...new Set(chosen.flatMap(row => Object.values(row.preview?.plan.review || {}).flat()))].filter(reason => reason !== 'unconfirmed').map(reason => reasonText[reason]).join(', ')}.</small>}
      </fieldset>}
      {error && <p className="start-sheet-error" role="alert">{error}</p>}
      <footer>
        <button type="button" className="start-sheet-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="start-sheet-primary" disabled={busy || !validCycleDate(date) || !chosen.length}>{busy ? 'Starting…' : existing ? 'Open cycle' : 'Start event cycle'}</button>
      </footer>
    </form>
  </div>;
}
