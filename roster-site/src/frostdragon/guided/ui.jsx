import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePlan } from './context.js'
import { GUIDES, GLOSSARY, guideText, fullGuideText } from './copy.js'
import { clockRange, mergeWindows, battleSlots, availabilityAt } from './time.js'

export function useWide(query = '(min-width: 900px)') {
  const get = () => typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : true
  const [wide, setWide] = useState(get)
  useEffect(() => { const m = window.matchMedia(query); const f = () => setWide(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [query])
  return wide
}

export const money = n => n == null ? 'Not shared' : n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B` : n >= 1e6 ? `${Math.round(n / 1e6)}M` : n.toLocaleString('en-US')
export const fixed1 = n => (Math.round(n * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

const hoursLabel = ms => { const h = Math.round(ms / 1800000) / 2; return `${Number.isInteger(h) ? h : h.toFixed(1)} h` }
export function availabilityText(player, battle) {
  const w = mergeWindows(player.availability, battle)
  const total = hoursLabel(battle.end - battle.start)
  if (w == null) return { text: 'Not confirmed', kind: 'unknown', hours: null, total }
  if (!w.length) return { text: `0 h of ${total}`, kind: 'none', hours: 0, total }
  const ms = w.reduce((s, x) => s + (x.end - x.start), 0)
  if (w.length === 1 && w[0].start <= battle.start && w[0].end >= battle.end) return { text: `Full battle · ${total}`, kind: 'full', hours: ms / 3600000, total }
  return { text: `${hoursLabel(ms)} of ${total}`, windows: w.map(clockRange).join(', ') + ' UTC', kind: 'partial', hours: ms / 3600000, total }
}

export function toCardPlayer(p) {
  return { id: p.id, fid: p.id, username: p.username, furnaceLevel: p.furnaceLevel, allianceTag: p.homeAlliance || undefined,
    troops: p.troops, roles: p.potentialLeader ? ['Rally Lead'] : [] }
}

export function Chip({ kind = 'plain', children, title }) {
  return <span className={`f27-chip f27-chip-${kind}`} title={title}>{children}</span>
}

export function NorahChip({ value }) {
  return value === true ? <Chip kind="ok" title="Norah first skill is level 5">✓ Norah L5</Chip>
    : value === false ? <Chip title="Not Norah level 5">✗ No Norah L5</Chip>
      : <Chip kind="warn" title="Not told yet. Unknown is not a no.">? Norah unknown</Chip>
}

// Compact roster row (about 66px): name, one status line and the key metric. Everything else is one tap away.
// Built here so the shared production PlayerCard stays untouched.
export function PlayerRow({ player, battle, selected, onToggle, rowProps, score, lead, locked, onLock, children, badge, tuck }) {
  const av = availabilityText(player, battle)
  const [open, setOpen] = useState(false)
  const role = player.potentialLeader ? 'Rally leader' : null
  const status = [player.homeAlliance && `[${player.homeAlliance}]`, player.furnaceLevel && `FC${String(player.furnaceLevel).replace(/^FC/, '')}`, role, av.text].filter(Boolean).join(' · ')
  return <div className={`f27-row f27-crow${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}`} {...rowProps} data-player={player.id}>
    <article>
      <div className="f27-crow-top">
        <button type="button" className="f27-crow-main" aria-pressed={selected} onClick={onToggle}>
          <span className="f27-avatar" aria-hidden="true">{(player.username || '?')[0].toUpperCase()}</span>
          <span className="f27-crow-name"><b>{player.username}{locked ? ' 🔒' : ''}</b><small>{status}</small></span>
          <span className="f27-ttp"><b>{player.tierScore == null ? '—' : fixed1(player.tierScore)}</b><small>Tier Troop Power</small></span>
        </button>
        <button type="button" className="f27-crow-more" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} details for ${player.username}`} onClick={() => setOpen(v => !v)}>{open ? '⌃' : '⌄'}</button>
      </div>
      {open && <div className="f27-crow-detail">
        <div className="f27-card-line">
          {player.labRank != null && <Chip title={`Lab score ${player.labScore ?? 'unknown'}`}>Lab #{player.labRank}</Chip>}
          <NorahChip value={player.norahL5}/>
          <Chip kind={av.kind === 'full' ? 'ok' : av.kind === 'partial' ? 'info' : 'warn'}>{av.text}</Chip>
          {badge}{lead}
          {onLock && <button type="button" className="f27-lock" aria-pressed={locked} aria-label={`${locked ? 'Unlock' : 'Lock'} ${player.username}`} onClick={onLock}>{locked ? '🔒 Locked' : 'Lock'}</button>}
        </div>
        <p className="f27-muted f27-gloss">Tier Troop Power rates the quality of the best troop tiers, not how many troops they have. Norah L5 is a skill some rallies need.</p>
        <dl className="f27-kv">
          <dt>Troops</dt><dd>INF {player.troops?.infantry ?? '—'} · LAN {player.troops?.lancer ?? '—'} · MM {player.troops?.marksman ?? '—'}</dd>
          <dt>City Power</dt><dd>{player.cityPower == null ? 'Not shared' : player.cityPower.toLocaleString('en-US')}</dd>
          <dt>Suitability</dt><dd>{score ? `${fixed1(score.score)} · ${Math.round(score.coverage * 100)}% of the weighting has evidence${score.comparable ? '' : ' · not fully comparable'}` : '—'}</dd>
          <dt>Meat · Wood</dt><dd>{money(player.meat)} · {money(player.wood)}</dd>
          <dt>Voice</dt><dd>{player.voice == null ? 'Not told' : player.voice ? 'Yes' : 'No'}</dd>
          <dt>Languages</dt><dd>{player.languages.join(', ') || 'Not told'}</dd>
          <dt>Exact windows</dt><dd>{player.availability == null ? 'Not confirmed' : player.availability.length ? player.availability.map(clockRange).join(', ') + ' UTC' : 'None'}</dd>
          <dt>Game ID</dt><dd>{player.id}</dd>
        </dl>
        {tuck && children && <div className="f27-crow-actions">{children}</div>}
      </div>}
      {!tuck && children && <div className="f27-crow-actions">{children}</div>}
    </article>
  </div>
}

// Drag, tap and keyboard share one selection. Dragging a selected player drags the whole selection.
// Drag is pointer-based (mouse/pen) so the WHOLE row can be grabbed, including the big Members-card
// button, which native HTML5 drag cannot start from. Touch uses tap-select + destination, and every
// row also has a "Move to" select, so no action depends on dragging.
const NO_DRAG = 'summary,select,input,textarea,a,.f27-lock,[data-nodrag]'
export function useMover(onMove) {
  const [selected, setSelected] = useState([])
  const [over, setOver] = useState(null)
  const zones = useRef({})
  const latest = useRef({})
  latest.current = { onMove, selected }
  const toggle = useCallback(id => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]), [])
  const clear = useCallback(() => setSelected([]), [])

  const drag = useRef(null)
  useEffect(() => {
    let ghost = null
    const zoneAt = (x, y) => document.elementsFromPoint(x, y).find(el => el.dataset?.drop)?.dataset.drop ?? null
    const finish = () => {
      ghost?.remove(); ghost = null
      document.body.classList.remove('f27-dragging')
      drag.current = null
      setOver(null)
    }
    const move = e => {
      const d = drag.current
      if (!d) return
      if (!d.active) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return
        d.active = true
        d.ids = latest.current.selected.includes(d.id) ? latest.current.selected : [d.id]
        ghost = document.createElement('div')
        ghost.className = 'f27-ghost'
        ghost.textContent = d.ids.length > 1 ? `${d.ids.length} players` : (document.querySelector(`[data-player="${d.id}"] strong, [data-player="${d.id}"] span`)?.textContent ?? 'Move')
        document.body.append(ghost)
        document.body.classList.add('f27-dragging')
      }
      ghost.style.left = `${e.clientX + 12}px`; ghost.style.top = `${e.clientY + 12}px`
      setOver(zoneAt(e.clientX, e.clientY))
      if (e.clientY < 70) window.scrollBy(0, -14)
      else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 14)
    }
    const up = e => {
      const d = drag.current
      if (!d) return
      // A short jump that ends in a different zone is still a drop (e.g. the page scrolled under the pointer).
      const key = zoneAt(e.clientX, e.clientY)
      if (d.active || (key != null && key !== d.zone && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 0)) {
        if (!d.ids || !d.active) d.ids = latest.current.selected.includes(d.id) ? latest.current.selected : [d.id]
        const dest = key != null ? zones.current[key] : undefined
        // The pointer-up would otherwise "click" the card underneath and toggle its selection.
        const stop = ev => { ev.stopPropagation(); ev.preventDefault() }
        window.addEventListener('click', stop, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0)
        finish()
        if (dest !== undefined && latest.current.onMove(d.ids, dest)) setSelected(s => s.filter(id => !d.ids.includes(id)))
      } else finish()
    }
    const key = e => { if (e.key === 'Escape' && drag.current?.active) finish() }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('keydown', key)
    return () => { finish(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', finish); window.removeEventListener('keydown', key) }
  }, [])

  const rowProps = id => ({
    onPointerDown: e => {
      if (e.pointerType === 'touch' || e.button !== 0 || e.target.closest?.(NO_DRAG)) return
      drag.current = { id, x: e.clientX, y: e.clientY, active: false, ids: [id], zone: document.elementsFromPoint(e.clientX, e.clientY).find(el => el.dataset?.drop)?.dataset.drop ?? null }
    },
  })
  const zoneProps = (key, destination) => { zones.current[key] = destination; return { 'data-drop': key } }
  const moveSelected = destination => { if (selected.length && onMove(selected, destination)) setSelected([]) }
  const moveOne = (id, destination) => { if (onMove([id], destination)) setSelected(s => s.filter(x => x !== id)) }
  return { selected, toggle, clear, rowProps, zoneProps, over, moveSelected, moveOne, setSelected }
}

export function DropZone({ id, props, over, title, count, children, empty, className = '', actions }) {
  return <section className={`f27-zone ${over === id ? 'is-over' : ''} ${className}`} {...props} aria-label={title}>
    <header><h3>{title}{count != null && <span className="f27-count"> {count}</span>}</h3>{actions}</header>
    {children}
    {(!children || (Array.isArray(children) && !children.length)) && empty && <p className="f27-empty">{empty}</p>}
  </section>
}

// Phone and iPad path: pick a destination from a large list instead of dragging.
export function DestinationSheet({ title, destinations, onPick, onClose, returnTo }) {
  const [q, setQ] = useState('')
  const box = useRef(null)
  // A modal dialog: Tab stays inside, the page behind is inert, Escape closes, and focus goes back where it was.
  useEffect(() => {
    const previous = returnTo?.current ?? document.activeElement
    const root = document.getElementById('root')
    if (root) root.inert = true
    const keys = e => {
      if (e.key === 'Escape') return onClose()
      if (e.key !== 'Tab' || !box.current) return
      const items = [...box.current.querySelectorAll('button:not([disabled]),input,select,a[href]')]
      if (!items.length) return
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('keydown', keys)
      if (root) root.inert = false
      const target = document.contains(previous) && previous !== document.body ? previous : document.getElementById('f27-content')
      target?.focus?.()
    }
  }, [onClose])
  const shown = destinations.filter(d => !q || `${d.group} ${d.label}`.toLowerCase().includes(q.toLowerCase()))
  const groups = [...new Set(shown.map(d => d.group))]
  return createPortal(<div className="f27 f27-sheet-backdrop" onClick={onClose}>
    <div className="f27-sheet" ref={box} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
      <div className="f27-sheet-head"><h3>{title}</h3><button type="button" className="f27-btn" onClick={onClose} autoFocus>Close</button></div>
      {destinations.length > 8 && <input type="search" className="f27-sheet-search" placeholder="Find a team or objective…" aria-label="Find a destination" value={q} onChange={e => setQ(e.target.value)}/>}
      {groups.map(g => <section key={g}><h4>{g}</h4>
        {shown.filter(d => d.group === g).map((d, i) => <button key={i} type="button" className="f27-sheet-item" disabled={d.disabled} onClick={() => onPick(d.dest)}><b>{d.label}</b>{d.hint && <small>{d.hint}</small>}</button>)}</section>)}
      {!groups.length && <p className="f27-empty">Nothing matches “{q}”.</p>}
    </div>
  </div>, document.body)
}

export function SelectionTray({ selected, names, onClear, children, destinations, onPick, moveTitle = 'Move to…' }) {
  const [sheet, setSheet] = useState(false)
  const opener = useRef(null)
  if (!selected.length) return null
  return <div className="f27-tray" role="region" aria-label="Selected players">
    <div><b>{selected.length} selected</b><small>{names.slice(0, 3).join(', ')}{names.length > 3 ? ` +${names.length - 3}` : ''}</small></div>
    <div className="f27-tray-actions">
      {destinations && <button type="button" className="f27-btn f27-primary" onClick={() => { opener.current = document.activeElement; setSheet(true) }}>{moveTitle}</button>}
      {children}<button type="button" className="f27-btn" onClick={onClear}>Clear</button></div>
    {sheet && <DestinationSheet title={`Move ${selected.length === 1 ? names[0] : `${selected.length} players`} to…`} destinations={destinations} returnTo={opener} onClose={() => setSheet(false)} onPick={d => { setSheet(false); onPick(d) }}/>}
  </div>
}

export function Bar({ label, value, max, text, kind = 'ok', sub }) {
  const width = max > 0 ? Math.max(0, Math.min(100, 100 * value / max)) : 0
  return <div className="f27-bar" role="img" aria-label={`${label}: ${text ?? value}${sub ? `, ${sub}` : ''}`}>
    <span className="f27-bar-label">{label}</span>
    <span className="f27-bar-track"><span className={`f27-bar-fill f27-fill-${kind}`} style={{ width: `${width}%` }}/></span>
    <span className="f27-bar-value">{text ?? value}</span>
  </div>
}

export function Meter({ label, value, target, unit = '' }) {
  const kind = value >= target ? 'ok' : value >= target * 0.7 ? 'warn' : 'bad'
  return <Bar label={label} value={value} max={Math.max(target, value)} text={value > target ? `${value}${unit} (target ${target})` : `${value} of ${target}${unit}`} kind={kind}/>
}

function UndoRedo() {
  const ctx = usePlan()
  if (!ctx?.undo) return null
  return <span className="f27-undo" role="group" aria-label="Edit history">
    <button type="button" className="f27-icon-btn" disabled={!ctx.canUndo} onClick={ctx.undo} aria-label="Undo last change">↶</button>
    <button type="button" className="f27-icon-btn" disabled={!ctx.canRedo} onClick={ctx.redo} aria-label="Redo">↷</button></span>
}

export function Page({ id, hideHow, stage, stageNumber, onOverview, reading, onReading, mode, onMode, primary, secondary, status, children, criteria, hideGuideButtons, primaryBelow, hideUndo }) {
  const g = GUIDES[id]
  const ctx = usePlan()
  const scroll = useRef(0)
  useEffect(() => { window.scrollTo(0, reading ? 0 : scroll.current) }, [reading])
  const toggleReading = () => { if (!reading) scroll.current = window.scrollY; onReading(!reading) }
  // Teach on the first visit to a page; afterwards the guide stays one tap away (and in 'Read page guide').
  const [firstVisit] = useState(() => { try { const k = `frostdragon-v27:seen:${id}`; const seen = localStorage.getItem(k); localStorage.setItem(k, '1'); return !seen } catch { return true } })
  const [copied, setCopied] = useState('')
  const copy = async (text, key) => { try { await navigator.clipboard.writeText(text); setCopied(key) } catch { setCopied('failed') } setTimeout(() => setCopied(''), 1800) }
  return <div className="f27-page" data-page={id}>
    {id !== 'home' && <nav className="f27-nav" aria-label="Page">
      <button type="button" className="f27-btn f27-quiet f27-back" onClick={onOverview}><span aria-hidden="true">‹</span> Battle plan<span className="f27-sr"> (overview)</span></button>
      {!hideUndo && <UndoRedo/>}
      {!hideGuideButtons && <button type="button" className="f27-btn f27-quiet f27-link f27-help" aria-pressed={reading} onClick={toggleReading}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8M12 16.6v.1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg> <span>{reading ? 'Return to workspace' : 'Help'}</span><span className="f27-sr"> — how this works</span></button>}
    </nav>}
    {stageNumber != null && ctx?.stages && <StepperBar rows={ctx.stages.rows} current={ctx.view} onOpen={ctx.open}/>}
    {id === 'home' && <p className="f27-eyebrow">Overview</p>}
    {stageNumber != null && <p className="f27-eyebrow">Step {String(stageNumber).padStart(2, '0')} / 05{status ? ` · ${status}` : ''}</p>}
    <h2 className="f27-title">{g.title}</h2>
    {mode === 'guided' && <p className="f27-purpose">{g.purpose}</p>}
    {stageNumber != null && <hr className="f27-rule"/>}
    {reading
      ? <article className="f27-reading" aria-label="Page guide">
        <h3>What should I do?</h3>
        <ol>{g.steps.map(s => <li key={s}>{s}</li>)}</ol>
        <h3>What do the words mean?</h3>
        <dl>{g.defs.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
        <h3>When am I finished?</h3><p>{g.finished}</p>
        <h3>What comes next?</h3><p>{g.next}</p>
        <div className="f27-actions">
          <button type="button" className="f27-btn" onClick={() => copy(guideText(id), 'page')}>{copied === 'page' ? 'Copied' : 'Copy page guide'}</button>
          <button type="button" className="f27-btn" onClick={() => copy(fullGuideText(), 'all')}>{copied === 'all' ? 'Copied' : 'Copy complete guide'}</button>
          <button type="button" className="f27-btn f27-primary" onClick={toggleReading}>Return to workspace</button>
        </div>
        {copied === 'failed' && <p role="alert" className="f27-error">Copying is blocked in this browser. Select the text and copy it.</p>}
        <details><summary>Glossary</summary><dl>{GLOSSARY.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></details>
      </article> : null}
    {/* The workspace stays mounted while reading so scroll, filters, selection and edits survive. */}
    <div hidden={reading}>
      {!primaryBelow && (primary || secondary) && <div className="f27-actions f27-primary-row">{primary}{secondary}</div>}
      {criteria && <details className="f27-criteria"><summary>Finished when: {g.finished}</summary>
        <ul>{criteria.map(c => <li key={c.text} data-met={c.met}><span aria-hidden="true">{c.met ? '✓' : '○'}</span> {c.text}<span className="f27-sr"> {c.met ? 'done' : 'not yet'}</span></li>)}</ul></details>}
      {children}
      {primaryBelow && (primary || secondary) && <div className="f27-actions f27-primary-row f27-bottom-cta">{primary}{secondary}</div>}
    </div>
  </div>
}

export function Toast({ toast, onUndo, onClose }) {
  if (!toast) return null
  return <div className={`f27-toast f27-toast-${toast.kind ?? 'ok'}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
    <span>{toast.text}</span>
    {toast.undo && <button type="button" className="f27-btn" onClick={onUndo}>Undo</button>}
    <button type="button" className="f27-btn f27-quiet" aria-label="Dismiss" onClick={onClose}>✕</button>
  </div>
}

export function StepperBar({ rows, current, onOpen }) {
  const ref = useRef(null)
  useEffect(() => { ref.current?.querySelector('[aria-current=step]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }) }, [current])
  return <ol className="f27-stepper" aria-label="Planning steps" ref={ref}>
    {rows.map(r => <li key={r.id}><button type="button" aria-label={`${r.number}. ${r.short}${r.status === 'done' ? ', done' : r.status === 'review' ? ', needs review' : ''}`} aria-current={current === r.id ? 'step' : undefined} data-status={r.status} onClick={() => onOpen(r.id)}>
      <span className="f27-step-n" aria-hidden="true">{r.status === 'done' ? '✓' : r.number}</span><span className="f27-step-t">{r.short}</span>
      <span className="f27-sr"> {r.status === 'done' ? 'done' : r.status === 'review' ? 'needs review' : ''}</span></button></li>)}
  </ol>
}

export function SlotStrip({ plan, windows, label }) {
  const slots = battleSlots(plan.event.battle)
  return <div className="f27-strip" role="img" aria-label={label}>
    {slots.map(s => { const a = availabilityAt(windows, s); return <span key={s.start} className={`f27-cell f27-cell-${a}`} title={`${clockRange(s)} UTC ${a}`}/> })}
  </div>
}

// Five equal segments, one per planning stage. The same component is used on the overview and on every stage page.
// done = completed, current = the stage to work on now, todo = upcoming, locked = not available in this build.
export function ProgressSegments({ rows, info, label = 'Battle preparation progress' }) {
  const done = rows.filter(r => r.status === 'done').length
  const currentId = (rows.find(r => r.status !== 'done') ?? rows.at(-1)).id
  const state = i => { const r = rows.find(x => x.id === i.id); return !r ? 'locked' : r.status === 'done' ? 'done' : r.id === currentId ? 'current' : 'todo' }
  return <div className="f27-seg5" role="img" aria-label={`${label}: ${done} of ${info.length} stages completed`}>
    {info.map(i => <i key={i.id} data-s={state(i)}/>)}</div>
}
