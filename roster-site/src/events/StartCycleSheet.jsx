import {useEffect,useMemo,useRef,useState} from 'react';
import {EVENT_NAMES,plannerSlot} from '../../../src/services/eventPlanner.js';
import {BetaBadge} from '../components/BetaBadge.jsx';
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
  const [include,setInclude] = useState({roster:kind!=='foundry',roles:kind!=='foundry',teams:kind!=='foundry',teamNames:true,time:true,settings:true});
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
  const missing = chosen.filter(row => !row.inCycle);
  const title = existing ? 'Set up ' + alliance : 'Plan next ' + EVENT_NAMES[kind];
  const action = !existing ? 'Create ' + alliance + ' planners' : !missing.length ? 'Open existing planner' : missing.length < chosen.length ? 'Add ' + missing.map(row => 'Legion ' + row.legion).join(' and ') : 'Set up ' + alliance;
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
      if (result?.error || result?.changed === false) { setError('Legion ' + row.legion + ' was changed by another organiser. Review it and try again.'); setBusy(false); return; }
      opened ??= row.legion;
    }
    setBusy(false);
    onOpen?.(alliance,opened ?? chosen[0].legion);
    onClose();
  }
  return <div className="start-sheet-backdrop" onMouseDown={event => {if (event.target === event.currentTarget) onClose();}}>
    <form ref={dialog} className="start-sheet" role="dialog" aria-modal="true" aria-label={title} onSubmit={submit}
      onKeyDown={event => {if (event.key === 'Escape') onClose();}}>
      <header><h2>{title}<BetaBadge kind={kind}/></h2>
        <button type="button" className="start-sheet-close" aria-label="Close" onClick={onClose}>×</button></header>
      <p className="start-sheet-note">Previous battle plans and attendance are kept.</p>
      <div className="start-sheet-where">
        <label>Battle date (UTC)<input type="date" value={date} onChange={event => setDate(event.target.value)} required/></label>
        <label>Alliance<select value={alliance} onChange={event => setAlliance(event.target.value)}>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select></label>
      </div>
      {existing && <p className="start-sheet-note" role="status">This battle already exists. Only your alliance’s planners are added to it.</p>}
      <fieldset className="start-sheet-mode"><legend>Legions</legend>
        {rows.map(row => <label key={row.legion}><input type="checkbox" checked={legions.includes(row.legion)} onChange={() => setLegions(previous => previous.includes(row.legion) ? previous.filter(value => value !== row.legion) : [...previous,row.legion].sort())}/>
          {' '}Legion {row.legion}{row.inCycle ? <small> · Already planned</small> : row.blocker ? <small> · {row.blocker.state === 'completed' ? 'Attendance not open yet' : 'Already ' + row.blocker.state}</small> : eventLifecycle(plannerSlot(storage,kind,alliance,row.legion),{now}) === 'draft' ? <small> · Empty planner will be reused</small> : null}</label>)}
      </fieldset>
      <fieldset className="start-sheet-mode"><legend>Starting point</legend>
        <label><input type="radio" name="cycle-mode" checked={mode === 'fresh'} onChange={() => setMode('fresh')}/> Start fresh</label>
        <label><input type="radio" name="cycle-mode" checked={mode === 'reuse'} disabled={!rows.some(row => row.sources.length)} onChange={() => setMode('reuse')}/> Reuse a battle plan{!rows.some(row => row.sources.length) && <small> · No earlier plan for {alliance}</small>}</label>
      </fieldset>
      {mode === 'reuse' && <fieldset className="start-sheet-copy"><legend>Reuse from your latest battle plan</legend>
        <div className="start-sheet-options">{DUPLICATE_OPTIONS.filter(([id])=>kind!=='foundry'||!['roster','roles','teams'].includes(id)).map(([id,label]) =>
          <label key={id}><input type="checkbox" checked={Boolean(include[id])} disabled={requires[id] && !include[requires[id]]} onChange={() => toggle(id)}/> {label}</label>)}</div>
        {(include.roles || include.teams) && <small>{include.teams ? 'Teams need the roster and roles, so those stay on.' : 'Roles need the roster, so it stays on.'}</small>}
        <small>{kind==='foundry'?'Registrations, troop power and attendance stay with the previous battle.':'Attendance and completion status aren’t copied.'}</small>
        {reviewTotal > 0 && <small role="status">{reviewTotal} {reviewTotal === 1 ? 'registration needs' : 'registrations need'} review. Copied players aren’t confirmed yet.</small>}
        {skipped > 0 && <small role="status">{skipped} {skipped === 1 ? 'player isn’t' : 'players aren’t'} carried over (left the state or in another legion).</small>}
        {chosen.some(row => Object.values(row.preview?.plan.review || {}).some(reasons => reasons.length > 1)) && <small>Review reasons: {[...new Set(chosen.flatMap(row => Object.values(row.preview?.plan.review || {}).flat()))].filter(reason => reason !== 'unconfirmed').map(reason => reasonText[reason]).join(', ')}.</small>}
      </fieldset>}
      {error && <p className="start-sheet-error" role="alert">{error}</p>}
      <footer>
        <button type="button" className="start-sheet-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="start-sheet-primary" disabled={busy || !validCycleDate(date) || !chosen.length}>{busy ? 'Working…' : action}</button>
      </footer>
    </form>
  </div>;
}
