import {useEffect,useMemo,useRef,useState} from 'react';
import {EVENT_NAMES,eventStart,plannerSlot} from '../../../src/services/eventPlanner.js';
import {BetaBadge} from '../components/BetaBadge.jsx';
import {DUPLICATE_OPTIONS,duplicateSources,duplicatedPlan,eventLifecycle,startBlocker,startEventAction} from '../../../src/services/eventLifecycle.js';
import './startEventSheet.css';

const when = plan => {
  const start = eventStart(plan.date,plan.time);
  return start ? new Date(start).toISOString().slice(0,16).replace('T',' · ')+' UTC' : 'No start time';
};
// Roles, then teams, depend on the roster: switching a dependency off switches the dependants off.
const requires = {roles:'roster',teams:'roles'};

// Starts a clean event for one planner slot, optionally copying planning choices from a previous event.
// `fixed` pins the alliance and legion (planner menu); otherwise the leader chooses them (dashboard).
export function StartEventSheet({kind,storage,players=[],alliances,alliance:initialAlliance,legion:initialLegion=1,fixed=false,startWithCopy=false,onStart,onOpen,onClose}) {
  const [alliance,setAlliance] = useState(initialAlliance || alliances[0]);
  const [legion,setLegion] = useState(initialLegion);
  const [mode,setMode] = useState(startWithCopy ? 'copy' : 'blank');
  const [include,setInclude] = useState({roster:kind!=='foundry',roles:kind!=='foundry',teams:kind!=='foundry',teamNames:true,time:true,settings:true});
  const [sourceId,setSourceId] = useState('');
  const [now] = useState(Date.now);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const dialog = useRef(null);
  const slot = {kind,alliance,legion};
  const plan = plannerSlot(storage,kind,alliance,legion);
  const state = eventLifecycle(plan,{now});
  const blocker = startBlocker(storage,slot,now);
  const sources = useMemo(() => duplicateSources(storage,slot,now),[storage,kind,alliance,legion,now]);
  const source = sources.find(item => item.occurrenceId === sourceId) || sources[0];
  const draftOnly = state === 'draft' && mode === 'blank';
  const preview = mode === 'copy' && source
    ? duplicatedPlan({players,foundry:storage},{kind,alliance,legion,occurrenceId:'preview',sourceOccurrenceId:source.occurrenceId,include}) : null;
  useEffect(() => {
    dialog.current?.querySelector('select,button')?.focus();
  },[]);
  const toggle = id => setInclude(previous => {
    const next = {...previous,[id]:!previous[id]};
    // Teams need role selections, and roles need the roster.
    if (next.teams && !next.roles) next.roles = true;
    if (next.roles && !next.roster) next.roster = true;
    if (!next.roster) next.roles = false;
    if (!next.roles) next.teams = false;
    return next;
  });
  async function submit(event) {
    event.preventDefault();
    if (busy || blocker) return;
    if (draftOnly) { onOpen?.(alliance,legion); onClose(); return; }
    setBusy(true);
    setError('');
    const duplicate = mode === 'copy' && source ? {sourceOccurrenceId:source.occurrenceId,include} : undefined;
    const result = await onStart(startEventAction(storage,{kind,alliance,legion,duplicate}));
    setBusy(false);
    if (result?.error || result?.changed === false) { setError(result?.error || 'Another organiser changed this legion. Review it and try again.'); return; }
    onOpen?.(alliance,legion);
    onClose();
  }
  return <div className="start-sheet-backdrop" onMouseDown={event => {if (event.target === event.currentTarget) onClose();}}>
    <form ref={dialog} className="start-sheet" role="dialog" aria-modal="true" aria-label={'Plan next ' + EVENT_NAMES[kind]} onSubmit={submit}
      onKeyDown={event => {if (event.key === 'Escape') onClose();}}>
      <header><h2>Plan next {EVENT_NAMES[kind]}<BetaBadge kind={kind}/></h2>
        <button type="button" className="start-sheet-close" aria-label="Close" onClick={onClose}>×</button></header>
      {!fixed && <div className="start-sheet-where">
        <label>Alliance<select aria-label="Alliance" value={alliance} onChange={event => {setAlliance(event.target.value);setSourceId('');}}>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select></label>
        <fieldset><legend>Legion</legend><div>{[1,2].map(number => <button key={number} type="button" aria-pressed={legion === number} onClick={() => {setLegion(number);setSourceId('');}}>Legion {number}</button>)}</div></fieldset>
      </div>}
      {fixed && <p className="start-sheet-slot">{alliance} · Legion {legion}</p>}
      <fieldset className="start-sheet-mode">
        <legend>Starting point</legend>
        <label><input type="radio" name="start-mode" checked={mode === 'blank'} onChange={() => setMode('blank')}/> Start fresh</label>
        <label><input type="radio" name="start-mode" checked={mode === 'copy'} disabled={!sources.length} onChange={() => setMode('copy')}/> Reuse a battle plan{!sources.length && <small> · No earlier plan for this legion</small>}</label>
      </fieldset>
      {mode === 'copy' && source && <fieldset className="start-sheet-copy">
        <legend>Reuse from</legend>
        <select aria-label="Battle plan to reuse" value={source.occurrenceId} onChange={event => setSourceId(event.target.value)}>
          {sources.map(item => <option key={item.occurrenceId} value={item.occurrenceId}>{when(item)}</option>)}
        </select>
        <div className="start-sheet-options">{DUPLICATE_OPTIONS.filter(([id])=>kind!=='foundry'||!['roster','roles','teams'].includes(id)).map(([id,label]) =>
          <label key={id}><input type="checkbox" checked={Boolean(include[id])} disabled={requires[id] && !include[requires[id]]} onChange={() => toggle(id)}/> {label}</label>)}
        </div>
        <small>{kind==='foundry'?'Registrations, troop power and attendance stay with the previous battle.':'Attendance and completion status aren’t copied.'}</small>
        {preview?.skipped.length > 0 && <small role="status">{preview.skipped.length} {preview.skipped.length === 1 ? 'player isn’t' : 'players aren’t'} carried over (left the state or in another legion).</small>}
      </fieldset>}
      {blocker && <p className="start-sheet-note" role="status">{blocker.message}</p>}
      {state === 'draft' && mode === 'blank' && !blocker && <p className="start-sheet-note" role="status">An empty planner already exists for this legion. It will be opened.</p>}
      {error && <p className="start-sheet-error" role="alert">{error}</p>}
      <footer>
        <button type="button" className="start-sheet-secondary" onClick={onClose}>Cancel</button>
        {blocker?.state === 'planning' || blocker?.state === 'ready'
          ? <button type="button" className="start-sheet-primary" onClick={() => {onOpen?.(alliance,legion);onClose();}}>Open planner</button>
          : <button type="submit" className="start-sheet-primary" disabled={busy || Boolean(blocker)}>{draftOnly ? 'Open planner' : 'Create planner'}</button>}
      </footer>
    </form>
  </div>;
}
