import {useEffect,useId,useRef,useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {BetaBadge} from '../components/BetaBadge.jsx';
import './plannerContext.css';

const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
const Dots = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>;
const Chevron = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>;

// Compact presence: who is assigned to this planner (initials / avatars) and how many organisers are
// genuinely connected right now. Assigned and connected are different things, so connected organisers get a
// mint dot and the count only ever describes live connections. With live presence unreachable it says so.
export function PresenceRow({assigned = [], players = [], active = [], live = 'live', manageLabel = 'Organisers', open, onToggle, panelId}) {
  const activeNames = new Set(active.map(person => person.name));
  const shown = assigned.slice(0, 4);
  const count = active.length;
  const lead = assigned[0]?.name || assigned[0]?.username;
  const text = [assigned.length ? lead + (assigned.length > 1 ? ' +' + (assigned.length - 1) : '') : 'No organiser',
    live === 'unavailable' ? '' : count > 0 ? count + ' online' : ''].filter(Boolean).join(' · ');
  return <div className="pc-presence">
    <span className="pc-avatars" aria-label={assigned.length ? 'Assigned organisers: ' + assigned.map(person => person.name).join(', ') : 'No organisers assigned'}>
      {shown.length ? shown.map(person => {
        const player = players.find(row => row.id === person.playerId);
        return <span className="pc-avatar" key={person.name + (person.playerId || '')} data-active={activeNames.has(person.name) || undefined} title={person.name}>
          {player ? <PlayerAvatar player={player} size={28}/> : initials(person.name)}</span>;
      }) : <span className="pc-avatar pc-avatar-empty" aria-hidden="true">–</span>}
      {assigned.length > shown.length && <span className="pc-avatar pc-more">+{assigned.length - shown.length}</span>}
    </span>
    <span className="pc-presence-text" data-live={live} title={live === 'unavailable' ? 'Online status unavailable' : undefined}>{text}</span>
    <button type="button" className="pc-link" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>{manageLabel}</button>
  </div>;
}

function Menu({items, onClose}) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector('button:not(:disabled)')?.focus();
    const close = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [onClose]);
  return <div className="pc-menu" role="menu" ref={ref}>
    {items.map(item => <button key={item.id} type="button" role="menuitem" className="pc-menu-item" data-danger={item.danger || undefined} disabled={item.disabled}
      onClick={() => { onClose(); item.onSelect(); }}>
      <span>{item.label}</span>{item.note && <small>{item.note}</small>}
    </button>)}
  </div>;
}

// Compact event header: name, battle time, preparation status, sync status, event management, then the selectors.
export function PlannerContextBar({title, kind, cycles, cycleValue, onCycle, alliances, alliance, onAlliance, legion, onLegion,
  presence, views, view, onView, menu, status, battle, sync, historical = false, compact = false}) {
  const id = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  return <div className="pc-bar">
    <div className="pc-title">
      <div className="pc-heading"><h1>{title}<BetaBadge kind={kind}/></h1>
        {!compact && (battle || status) && <p className="pc-meta" data-pc-meta>{[battle, status].filter(Boolean).join(' · ')}</p>}</div>
      <div className="pc-title-actions">
        {sync}
        <div className="pc-menu-wrap">
          <button type="button" className="pc-icon-button" aria-label="Event options" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}><Dots/></button>
          {menuOpen && <Menu items={menu} onClose={() => setMenuOpen(false)}/>}
        </div>
      </div>
    </div>
    {compact ? <details className="pc-scope"><summary><span>{[battle, alliance, 'Legion ' + legion].filter(Boolean).join(' · ')}</span><Chevron/></summary><div className="pc-scope-body">
    <div className="pc-where">
      <div className="pc-select pc-cycle"><select id={id + '-cycle'} aria-label="Battle" value={cycleValue || ''} onChange={event => onCycle(event.target.value)}>
        {cycles.length === 0 && <option value="">No battles yet</option>}
        {cycles.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
      </select><Chevron/></div>
      <div className="pc-select pc-alliance"><select aria-label="Alliance" value={alliance} onChange={event => onAlliance(event.target.value)}>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select><Chevron/></div>
      <div className="pc-segment pc-legion" role="group" aria-label="Legion"><span className="pc-legion-label" aria-hidden="true">Legion</span>{[1, 2].map(number => <button key={number} type="button" aria-pressed={legion === number} aria-label={'Legion ' + number} onClick={() => onLegion(number)}>{number}</button>)}</div>
    </div>
    {presence}
    </div></details> : <>
    <div className="pc-where">
      <div className="pc-select pc-cycle"><select id={id + '-cycle'} aria-label="Battle" value={cycleValue || ''} onChange={event => onCycle(event.target.value)}>
        {cycles.length === 0 && <option value="">No battles yet</option>}
        {cycles.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
      </select><Chevron/></div>
      <div className="pc-select pc-alliance"><select aria-label="Alliance" value={alliance} onChange={event => onAlliance(event.target.value)}>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select><Chevron/></div>
      <div className="pc-segment pc-legion" role="group" aria-label="Legion"><span className="pc-legion-label" aria-hidden="true">Legion</span>{[1, 2].map(number => <button key={number} type="button" aria-pressed={legion === number} aria-label={'Legion ' + number} onClick={() => onLegion(number)}>{number}</button>)}</div>
    </div>
    {presence}
    </>}
    {historical && <p className="pc-historical" role="note">Past battle · Read only</p>}
    {views.length > 1 && <div className="pc-segment pc-views" role="group" aria-label="Planner views">{views.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => onView(key)}>{label}</button>)}</div>}
  </div>;
}

// Start over: names exactly what will be cleared before anything happens.
export function ResetDraftDialog({event, alliance, legion, cycle, started, onCancel, onConfirm}) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className="pc-dialog" aria-labelledby="pc-reset-title" onCancel={onCancel}>
    <h2 id="pc-reset-title">Start over?</h2>
    <dl>
      <div><dt>Event</dt><dd>{event} · {cycle}</dd></div>
      <div><dt>Alliance</dt><dd>{alliance}</dd></div>
      <div><dt>Legion</dt><dd>Legion {legion}</dd></div>
    </dl>
    <p>This clears this planner’s players, teams, battle time and settings. {started
      ? 'The battle moves to event history with its attendance.'
      : 'It hasn’t started, so nothing is kept.'} Other planners and past attendance are kept.</p>
    <div className="pc-dialog-actions"><button type="button" onClick={onCancel}>Keep planner</button><button type="button" className="pc-danger" onClick={onConfirm}>Start over</button></div>
  </dialog>;
}
