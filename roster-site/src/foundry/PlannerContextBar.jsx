import {useEffect,useId,useRef,useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import './plannerContext.css';

const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
const Dots = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>;
const Chevron = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>;

// Compact presence: who is assigned to this planner (initials / avatars) and how many organisers are
// genuinely connected right now. Assigned and connected are different things, so connected organisers get a
// mint dot and the count only ever describes live connections. With live presence unreachable it says so.
export function PresenceRow({assigned = [], players = [], active = [], live = 'live', manageLabel = 'Manage', open, onToggle, panelId}) {
  const activeNames = new Set(active.map(person => person.name));
  const shown = assigned.slice(0, 4);
  const count = active.length;
  const text = live === 'unavailable' ? 'Live presence unavailable'
    : count === 0 ? 'No organisers connected' : count + (count === 1 ? ' organiser' : ' organisers') + ' active';
  return <div className="pc-presence">
    <span className="pc-avatars" aria-label={assigned.length ? 'Assigned organisers: ' + assigned.map(person => person.name).join(', ') : 'No organisers assigned'}>
      {shown.length ? shown.map(person => {
        const player = players.find(row => row.id === person.playerId);
        return <span className="pc-avatar" key={person.name + (person.playerId || '')} data-active={activeNames.has(person.name) || undefined} title={person.name}>
          {player ? <PlayerAvatar player={player} size={28}/> : initials(person.name)}</span>;
      }) : <span className="pc-avatar pc-avatar-empty" aria-hidden="true">–</span>}
      {assigned.length > shown.length && <span className="pc-avatar pc-more">+{assigned.length - shown.length}</span>}
    </span>
    <span className="pc-presence-text" data-live={live}>{text}</span>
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

// Event cycle, alliance, legion, presence, view switch and the contextual overflow menu of a planner.
export function PlannerContextBar({title, cycles, cycleValue, onCycle, onNewEvent, alliances, alliance, onAlliance, legion, onLegion,
  presence, views, view, onView, menu, status, historical = false}) {
  const id = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  return <div className="pc-bar">
    <div className="pc-title">
      <div><h1>{title}</h1>{status && <small>{status}</small>}</div>
      <div className="pc-menu-wrap">
        <button type="button" className="pc-icon-button" aria-label="Planner options" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}><Dots/></button>
        {menuOpen && <Menu items={menu} onClose={() => setMenuOpen(false)}/>}
      </div>
    </div>
    <div className="pc-cycle">
      <div className="pc-cycle-head"><label htmlFor={id + '-cycle'}>Event cycle</label><button type="button" className="pc-link" onClick={onNewEvent}>+ New event</button></div>
      <div className="pc-select"><select id={id + '-cycle'} value={cycleValue || ''} onChange={event => onCycle(event.target.value)}>
        {cycles.length === 0 && <option value="">No event cycles yet</option>}
        {cycles.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
      </select><Chevron/></div>
    </div>
    <div className="pc-where">
      <div className="pc-select pc-alliance"><select aria-label="Alliance" value={alliance} onChange={event => onAlliance(event.target.value)}>{alliances.map(tag => <option key={tag}>{tag}</option>)}</select><Chevron/></div>
      <div className="pc-segment" role="group" aria-label="Legion">{[1, 2].map(number => <button key={number} type="button" aria-pressed={legion === number} onClick={() => onLegion(number)}>Legion {number}</button>)}</div>
    </div>
    {presence}
    {historical && <p className="pc-historical" role="note">🔒 Historical event · Read-only</p>}
    <div className="pc-segment pc-views" role="group" aria-label="Planner views">{views.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => onView(key)}>{label}</button>)}</div>
  </div>;
}

// Reset current draft: names exactly what will be cleared before anything happens.
export function ResetDraftDialog({event, alliance, legion, cycle, started, onCancel, onConfirm}) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className="pc-dialog" aria-labelledby="pc-reset-title" onCancel={onCancel}>
    <h2 id="pc-reset-title">Reset current draft?</h2>
    <dl>
      <div><dt>Event</dt><dd>{event} · {cycle}</dd></div>
      <div><dt>Alliance</dt><dd>{alliance}</dd></div>
      <div><dt>Legion</dt><dd>Legion {legion}</dd></div>
    </dl>
    <p>Clears this planner's registrations, teams, schedule and settings. {started
      ? 'This event has started, so it moves to previous events with its attendance.'
      : 'This event has not started, so the draft is discarded.'} Attendance history and every other alliance and legion planner are not affected.</p>
    <div className="pc-dialog-actions"><button type="button" onClick={onCancel}>Cancel</button><button type="button" className="pc-danger" onClick={onConfirm}>Reset draft</button></div>
  </dialog>;
}
