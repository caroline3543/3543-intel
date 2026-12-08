import { stageAvailable } from '../stages.js'
import { useEffect, useRef, useState } from 'react'
import { usePlan } from '../context.js'
import { GUIDES } from '../copy.js'
import { clock } from '../time.js'

const DAY = 86400000
const utcDate = (ms, opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(ms))
const longDate = ms => utcDate(ms, { day: 'numeric', month: 'long' })
const shortDate = ms => utcDate(ms, { day: 'numeric', month: 'short' })
const names = list => list.length <= 2 ? list.join(' & ') : `${list.slice(0, -1).join(', ')} & ${list.at(-1)}`
// UTC stays authoritative. Local time is only added when the organiser's clock differs, and is labelled.
const localTime = ms => {
  if (new Date(ms).getTimezoneOffset() === 0) return null
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date(ms))
}
const until = (ms, now) => {
  const diff = ms - now
  if (diff <= 0) return 'Passed'
  const d = Math.floor(diff / DAY), h = Math.floor(diff % DAY / 3600000), m = Math.floor(diff % 3600000 / 60000)
  if (d >= 2) return `${d} days`
  if (d === 1) return `1 day ${h}h`
  return h ? `${h}h ${m}m` : `${Math.max(m, 1)}m`
}
function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])
  return now
}

const I = {
  back: <path d="M15 5l-7 7 7 7"/>, more: <><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></>,
  chev: <path d="M9 5l7 7-7 7"/>, down: <path d="M5 9l7 7 7-7"/>, check: <path d="M5 12.5l4.5 4.5L19 7.5"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>, arrow: <path d="M5 12h14M13 6l6 6-6 6"/>,
  users: <><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5.5a3 3 0 010 5.7M18.5 14.8c1.6.7 2.5 2.2 2.5 4.2"/></>,
  eye: <><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>,
  swords: <><path d="M5 19L19 5M14 5h5v5M5 5l14 14M5 10V5h5"/></>,
}
export const Icon = ({ name, size = 20 }) => <svg className="f27-icon" width={size} height={size} viewBox="0 0 24 24" fill={name === 'more' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{I[name]}</svg>

function Dialog({ title, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const prev = document.activeElement
    ref.current?.focus()
    const key = ev => { if (ev.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); prev?.focus?.() }
  }, [onClose])
  return <div className="f27-scrim" onClick={ev => ev.target === ev.currentTarget && onClose()}>
    <section role="dialog" aria-modal="true" aria-label={title} className="f27-dialog" tabIndex={-1} ref={ref}>
      <header><h2>{title}</h2><button type="button" className="f27-btn f27-quiet" onClick={onClose}>Close</button></header>
      {children}
    </section>
  </div>
}

function Settings({ onClose }) {
  const { dataset, datasetLabel, setDataset, allowDatasetSwitch, datasets, resetDemo } = usePlan()
  const [confirm, setConfirm] = useState(false)
  return <Dialog title="Event settings" onClose={onClose}>
    <p className="f27-muted">You are using the supplied fictional demo: {datasetLabel}. Nothing here touches real player data. Changes are saved in this browser only.</p>
    {allowDatasetSwitch && <label>Demo data<select value={dataset} onChange={ev => setDataset(ev.target.value)}>{datasets.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
    {!confirm
      ? <button type="button" className="f27-btn f27-danger" onClick={() => setConfirm(true)}>Start again from the supplied applicants…</button>
      : <div className="f27-confirm" role="alert"><p>This clears your saved plan for this demo and cannot be undone. Real data is not affected.</p>
        <div className="f27-actions"><button type="button" className="f27-btn f27-danger" onClick={() => { resetDemo(); onClose() }}>Yes, start again</button><button type="button" className="f27-btn" onClick={() => setConfirm(false)}>Keep my plan</button></div></div>}
  </Dialog>
}

function WorkflowGuide({ onClose }) {
  const { stages } = usePlan()
  return <Dialog title="How planning works" onClose={onClose}>
    <p className="f27-muted">Five steps, in order. Each finishes when its real work is done, not when you tap Next. You can return to any step.</p>
    <ol className="f27-guide-list">{stages.rows.map(r => <li key={r.id}><b>{r.number}. {r.name}</b><span>{GUIDES[r.id].purpose} <span className="f27-muted">Done when: {GUIDES[r.id].finished.replace(/\.$/, '').replace(/^./, c => c.toLowerCase())}.</span></span></li>)}</ol>
  </Dialog>
}

export function HomeHeader({ onBack, backLabel }) {
  const { plan } = usePlan()
  const e = plan.event
  const [menu, setMenu] = useState(false)
  const [dialog, setDialog] = useState(null)
  const wrap = useRef(null)
  useEffect(() => {
    if (!menu) return
    const off = ev => { if (!wrap.current?.contains(ev.target)) setMenu(false) }
    const key = ev => { if (ev.key === 'Escape') setMenu(false) }
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', key) }
  }, [menu])
  return <header className="f27-hhead">
    <div className="f27-htop">
      {onBack ? <button type="button" className="f27-hback" onClick={onBack}><Icon name="back"/>{backLabel === 'Back' ? 'Events' : backLabel.replace(/^[←‹]\s*/, '')}</button> : <span/>}
      <div className="f27-menu" ref={wrap}>
        <button type="button" className="f27-icon-btn" aria-label="More options" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}><Icon name="more"/></button>
        {menu && <div role="menu" className="f27-menu-pop">
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setDialog('guide') }}>How planning works</button>
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setDialog('settings') }}>Event settings and demo data</button>
        </div>}
      </div>
    </div>
    <h1>Frostdragon Tyrant</h1>
    <p className="f27-hsub">{longDate(e.battle.start)} · {names(e.alliances)}<span className="f27-demo"> · Demo data</span></p>
    {dialog === 'settings' && <Settings onClose={() => setDialog(null)}/>}
    {dialog === 'guide' && <WorkflowGuide onClose={() => setDialog(null)}/>}
  </header>
}

// What the organiser should do now, in plain words, from real plan state.
function focusFor(row, plan, derived, analysis) {
  const sel = plan.selection
  const objectives = plan.objectives.length
  const led = plan.objectives.filter(o => plan.leaders[o.id]?.primary).length
  const teams = Object.keys(plan.teams)
  const unplaced = teams.filter(id => !plan.teams[id].alliance).length
  switch (row.id) {
    case 'strategy': return { heading: 'Define your battle strategy', body: 'Choose which objectives to attack and any support jobs the alliance needs.', cta: row.status === 'todo' ? 'Define strategy' : 'Continue strategy' }
    case 'selection':
      if (!sel.participants.length) return { heading: 'Choose your battle roster', body: `Review ${plan.players.length} applicants and select the players who will execute your strategy.`, cta: 'Review applicants' }
      if (!sel.approved) return { heading: 'Continue participant selection', body: `${sel.participants.length} shortlisted · ${sel.waitlist.length} waitlisted. Approve the roster when you are happy with it.`, cta: 'Continue selection' }
      return { heading: 'Confirm rally leaders', body: `${led} of ${objectives} objectives have a rally leader. Choose a leader for each one.`, cta: 'Confirm rally leaders' }
    case 'teams':
      if (!teams.length) return { heading: 'Build rally teams', body: 'Give each rally leader a team of joiners and replacements.', cta: 'Build teams' }
      if (derived.unallocated.length) return { heading: 'Build rally teams', body: `${derived.unallocated.length} selected players are not on a team yet.`, cta: 'Continue building teams' }
      return { heading: 'Place teams in alliances', body: `${unplaced} of ${teams.length} teams still need an alliance.`, cta: 'Place teams' }
    case 'readiness': return analysis.summary.errors
      ? { heading: 'Resolve readiness issues', body: `${analysis.summary.errors} blocking ${analysis.summary.errors === 1 ? 'issue needs' : 'issues need'} fixing before you can approve.`, cta: 'Resolve issues' }
      : { heading: 'Check battle readiness', body: `${analysis.summary.unresolved} ${analysis.summary.unresolved === 1 ? 'warning' : 'warnings'} left to review. Make sure the plan works throughout the battle.`, cta: 'Check readiness' }
    default: return plan.approval && plan.approval.editing !== true
      ? { heading: 'Share battle instructions', body: 'Your plan is approved. Send transfers, team instructions and the roster.', cta: 'Share instructions' }
      : { heading: 'Review and approve your plan', body: 'Check the summary, then approve it so instructions can be shared.', cta: 'Review and approve' }
  }
}

const Dot = ({ status }) => status === 'done'
  ? <span className="f27-dot is-done"><Icon name="check" size={16}/></span>
  : <span className={`f27-dot${status === 'review' ? ' is-review' : ''}`} aria-hidden="true"/>

export function Home() {
  const { plan, stages, derived, open, analysis } = usePlan()
  const now = useNow()
  const e = plan.event
  const rows = stages.rows
  const doneCount = rows.filter(r => r.status === 'done').length
  const current = rows.find(r => r.status !== 'done') ?? rows.at(-1)
  const focus = focusFor(current, plan, derived, analysis)
  const unknownAvail = plan.players.filter(p => p.availability == null).length
  const targetLeaders = plan.objectives.length
  const deadlines = [['Sign-ups close', e.deadlines.signup], ['Transfer deadline', e.deadlines.dispatch]]
  const upcoming = deadlines.find(([, ms]) => ms > now) ?? deadlines.at(-1)
  const lt = ms => localTime(ms)
  const blockedElsewhere = analysis.summary.errors > 0 && current.id !== 'readiness'
  return <div className="f27-page f27-home" data-page="home">
    <section className="f27-hstats" aria-label="Roster">
      <div><b>{plan.players.length}</b><span>Applicants</span></div>
      <div><b>{plan.selection.participants.length}</b><span>Selected</span></div>
      <div><b>{derived.leaderIds.size}{targetLeaders > 0 && <i>/{targetLeaders}</i>}</b><span>Leaders</span></div>
    </section>

    <section className="f27-htime" aria-label="Timing">
      <div className="f27-trow"><span className="f27-tlabel"><Icon name="clock"/>{upcoming[0]}</span><b className="f27-count">{until(upcoming[1], now)}</b></div>
      <p className="f27-tsub">{shortDate(upcoming[1])} · {clock(upcoming[1])} UTC{lt(upcoming[1]) && <span> · {lt(upcoming[1])} your time</span>}</p>
      <div className="f27-trow f27-trow2"><span className="f27-tlabel"><Icon name="swords"/>Battle</span><span className="f27-tval">{shortDate(e.battle.start)} · {clock(e.battle.start)}–{clock(e.battle.end)} UTC</span></div>
      {lt(e.battle.start) && <p className="f27-tsub">Starts {lt(e.battle.start)} your time</p>}
    </section>

    <section aria-label="Battle plan" className="f27-journey">
      <div className="f27-jhead"><h2>Battle plan</h2><span>{doneCount} of {rows.length} completed</span></div>
      <div className="f27-jbar" role="img" aria-label={`${doneCount} of ${rows.length} steps completed`}>
        {rows.map(r => <i key={r.id} data-s={r.id === current.id && r.status !== 'done' ? 'current' : r.status === 'done' ? 'done' : 'todo'}/>)}</div>
      <ol className="f27-jlist">
        {rows.map(r => r.id === current.id
          ? <li key={r.id} className="f27-jcurrent">
            <p className="f27-jkicker">{String(r.number).padStart(2, '0')} · {r.short}</p>
            <h3>{focus.heading}</h3>
            <p className="f27-jbody">{focus.body}</p>
            {r.status === 'review' && <p className="f27-jwarn">Something earlier changed, so this step needs another look.</p>}
            {blockedElsewhere && <p className="f27-jbody f27-jnote">{analysis.summary.errors} blocking {analysis.summary.errors === 1 ? 'issue' : 'issues'} to resolve before approval.</p>}
            <button type="button" className="f27-cta" onClick={() => open(r.id)}><span>{focus.cta}</span><Icon name="arrow"/></button>
          </li>
          : <li key={r.id}><button type="button" className="f27-jrow" data-status={r.status} onClick={() => open(r.id)}>
            <Dot status={r.status}/>
            <span className="f27-jname">{String(r.number).padStart(2, '0')} · {r.name}{r.status === 'review' && <small className="f27-jwarn">Needs another look</small>}</span>
            <Icon name="chev" size={18}/></button></li>)}
      </ol>
    </section>

    <details className="f27-tools">
      <summary><span>Planning tools</span><Icon name="down" size={18}/></summary>
      <div className="f27-tlist">
        <button type="button" onClick={() => open('registration')}><Icon name="users"/><span>Applicant directory<small>{plan.players.length} applicants{unknownAvail ? ` · ${unknownAvail} with unconfirmed times` : ''}</small></span><Icon name="chev" size={18}/></button>
        {stageAvailable('approval') && <><button type="button" onClick={() => open('intelligence')}><Icon name="eye"/><span>Opponent intelligence<small>Compare your roster with opponent snapshots</small></span><Icon name="chev" size={18}/></button>
        <button type="button" onClick={() => open('battle')}><Icon name="swords"/><span>Battle day<small>{plan.approval ? 'Handovers and attendance' : 'Available once the plan is approved'}</small></span><Icon name="chev" size={18}/></button></>}
      </div>
    </details>
  </div>
}
