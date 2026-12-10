import { stageAvailable, STAGE_INFO, STAGE_LIMIT } from '../stages.js'
import { ProgressSegments } from '../ui.jsx'
import { validateBattleDetails, toFormValues, hoursText } from '../battleDetails.js'
import { useEffect, useRef, useState } from 'react'
import { usePlan } from '../context.js'
import { GUIDES } from '../copy.js'
import { clock } from '../time.js'

const utcDate = (ms, opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(ms))
const longDate = ms => utcDate(ms, { day: 'numeric', month: 'long' })
const shortDate = ms => utcDate(ms, { day: 'numeric', month: 'short' })
const names = list => list.length <= 2 ? list.join(' & ') : `${list.slice(0, -1).join(', ')} & ${list.at(-1)}`
const I = {
  back: <path d="M15 5l-7 7 7 7"/>, more: <><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></>,
  chev: <path d="M9 5l7 7-7 7"/>, down: <path d="M5 9l7 7 7-7"/>, check: <path d="M5 12.5l4.5 4.5L19 7.5"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>, arrow: <path d="M5 12h14M13 6l6 6-6 6"/>,
  users: <><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5.5a3 3 0 010 5.7M18.5 14.8c1.6.7 2.5 2.2 2.5 4.2"/></>,
  eye: <><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/></>,
  cal: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></>,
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
  const live = dataset === 'live'
  const [confirm, setConfirm] = useState(false)
  return <Dialog title="Event settings" onClose={onClose}>
    <p className="f27-muted">{live ? 'Your plan is saved in this browser only. Nothing is sent to a server.' : `You are using the supplied fictional demo: ${datasetLabel}. Nothing here touches real player data. Changes are saved in this browser only.`}</p>
    {allowDatasetSwitch && <label>Demo data<select value={dataset} onChange={ev => setDataset(ev.target.value)}>{datasets.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
    {!confirm
      ? <button type="button" className="f27-btn f27-danger" onClick={() => setConfirm(true)}>{live ? 'Start again from the saved registrations…' : 'Start again from the supplied applicants…'}</button>
      : <div className="f27-confirm" role="alert"><p>{live ? 'This clears your saved plan, including shortlists and leaders, and rebuilds it from the saved registrations. It cannot be undone.' : 'This clears your saved plan for this demo and cannot be undone. Real data is not affected.'}</p>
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
  const { plan, stages, dataset } = usePlan()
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
  const done = stages.rows.filter(r => r.status === 'done').length
  return <header className="f27-hhead">
    <div className="f27-htop">
      {onBack ? <button type="button" className="f27-hback" onClick={onBack}><Icon name="back"/>{backLabel === 'Back' ? 'Events' : backLabel.replace(/^[←‹]\s*/, '')}</button> : <span/>}
      <div className="f27-menu" ref={wrap}>
        <button type="button" className="f27-icon-btn" aria-label="More options" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}><Icon name="more"/></button>
        {menu && <div role="menu" className="f27-menu-pop">
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setDialog('guide') }}>How planning works</button>
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setDialog('settings') }}>{dataset === 'live' ? 'Plan settings' : 'Event settings and demo data'}</button>
        </div>}
      </div>
    </div>
    <h1>Frostdragon Tyrant{STAGE_LIMIT < STAGE_INFO.length && <span className="f27-beta">Beta</span>}</h1>
    {dataset !== 'live' && <p className="f27-hsub"><span className="f27-demo">Demo data</span> · {longDate(e.battle.start)} · {names(e.alliances)}</p>}
    <div className="f27-prog" aria-label="Battle preparation progress"><span>Battle preparation</span><span>{done} of {STAGE_INFO.length} completed</span></div>
    <ProgressSegments rows={stages.rows} info={STAGE_INFO}/>
    {dialog === 'settings' && <Settings onClose={() => setDialog(null)}/>}
    {dialog === 'guide' && <WorkflowGuide onClose={() => setDialog(null)}/>}
  </header>
}

// Approved one-line descriptions for the overview rows (the longer purposes stay in the guide and the stage pages).
const OVERVIEW_COPY = { selection: 'Review applicants and select rally leaders', teams: 'Build your battle teams', readiness: 'Review coverage and resolve gaps', approval: 'Finalise your preparations' }

const longDay = ms => utcDate(ms, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

// Battle date, UTC times and registration deadline. Read-only by default; Edit opens the form in place.
function BattleDetails() {
  const { plan, act, say } = usePlan()
  const e = plan.event
  const deadline = e.registrationDeadline ?? null
  const [editing, setEditing] = useState(false)
  const [f, setF] = useState(() => toFormValues(e))
  const [shown, setShown] = useState(false) // errors appear after the first attempt to save
  const check = validateBattleDetails(f)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const begin = () => { setF(toFormValues(e)); setShown(false); setEditing(true) }
  const save = ev => {
    ev.preventDefault()
    if (!check.ok) { setShown(true); return }
    if (act('setBattleDetails', f)) { say('Battle details saved.'); setEditing(false) }
  }
  const overnight = e.battle.end - e.battle.start > 0 && new Date(e.battle.end).getUTCDate() !== new Date(e.battle.start).getUTCDate()
  const err = k => shown && check.errors[k]
  const field = (k, label, props) => <label className="f27-bfield">{label}
    <input {...props} value={f[k]} onChange={ev => set(k, ev.target.value)} aria-invalid={Boolean(err(k))} aria-describedby={err(k) ? `bd-${k}` : undefined}/>
    {err(k) && <small id={`bd-${k}`} role="alert" className="f27-error">{check.errors[k]}</small>}</label>
  const preview = check.ok ? `${longDay(check.value.battle.start)} · ${hoursText(check.value.battle.end - check.value.battle.start)} · ends ${check.value.overnight ? 'the next day' : 'the same day'}` : null
  return <section className="f27-bcard" aria-label="Battle details">
    <div className="f27-bhead"><h2>Battle details</h2>{!editing && <button type="button" className="f27-bedit" onClick={begin}>Edit</button>}</div>
    {!editing ? <>
      {e.battleUnconfirmed
        // An unconfirmed date is never shown as event information: the stored placeholder stays out of sight until Edit saves a real one.
        ? <div className="f27-bwhen"><Icon name="cal" size={22}/><div><b>Date not confirmed</b><span>Battle time and registration deadline not set.</span></div></div>
        : <>
          <div className="f27-bwhen"><Icon name="cal" size={22}/><div>
            <b>{longDate(e.battle.start)}</b>
            <span>{clock(e.battle.start)}–{clock(e.battle.end)} UTC{overnight ? ' (+1 day)' : ''}</span>
          </div></div>
          <div className="f27-bdl"><span><Icon name="clock"/>Registration deadline</span><b data-unset={deadline ? undefined : 'true'}>{deadline ? `${shortDate(deadline)} · ${clock(deadline)} UTC` : 'Not set'}</b></div></>}
    </> : <form className="f27-bform" onSubmit={save} noValidate>
      {field('date', 'Battle date', { type: 'date', required: true })}
      <div className="f27-bpair">
        {field('start', 'Starts (UTC)', { type: 'text', inputMode: 'numeric', placeholder: '12:00', autoComplete: 'off', maxLength: 5 })}
        {field('end', 'Ends (UTC)', { type: 'text', inputMode: 'numeric', placeholder: '18:00', autoComplete: 'off', maxLength: 5 })}
      </div>
      <fieldset className="f27-bfs"><legend>Registration deadline (optional)</legend>
        <div className="f27-bpair">
          {field('deadlineDate', 'Date', { type: 'date' })}
          {field('deadlineTime', 'Time (UTC)', { type: 'text', inputMode: 'numeric', placeholder: '20:00', autoComplete: 'off', maxLength: 5 })}
        </div>
        {(f.deadlineDate || f.deadlineTime) && <button type="button" className="f27-bclear" onClick={() => setF(x => ({ ...x, deadlineDate: '', deadlineTime: '' }))}>Clear the deadline</button>}
      </fieldset>
      <p className="f27-bnote" aria-live="polite">{preview ?? 'All times are UTC, on a 24-hour clock. An end time before the start means the battle ends the next day.'}</p>
      <div className="f27-bactions"><button type="submit" className="f27-bsave">Save details</button><button type="button" className="f27-bcancel" onClick={() => setEditing(false)}>Cancel</button></div>
    </form>}
  </section>
}

// What the organiser should do now, in plain words, from real plan state.
function focusFor(row, plan, derived, analysis) {
  const sel = plan.selection
  const objectives = plan.objectives.length
  const led = plan.objectives.filter(o => plan.leaders[o.id]?.primary).length
  const teams = Object.keys(plan.teams)
  const unplaced = teams.filter(id => !plan.teams[id].alliance).length
  switch (row.id) {
    case 'strategy': return { heading: 'Define battle strategy', body: 'Choose what your alliances will fight for.', cta: row.status === 'todo' ? 'Define strategy' : 'Continue strategy' }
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

export function Home() {
  const { plan, stages, derived, open, analysis } = usePlan()
  const rows = stages.rows
  const current = rows.find(r => r.status !== 'done') ?? rows.at(-1)
  const focus = focusFor(current, plan, derived, analysis)
  const unknownAvail = plan.players.filter(p => p.availability == null).length
  const targetLeaders = plan.objectives.length
  const blockedElsewhere = analysis.summary.errors > 0 && current.id !== 'readiness'
  const pad = n => String(n).padStart(2, '0')
  const jrow = r => <button type="button" className="f27-jrow" data-status={r.status} onClick={() => open(r.id)}>
    <span className="f27-jnum" aria-hidden="true">{r.status === 'done' ? <Icon name="check" size={16}/> : pad(r.number)}</span>
    <span className="f27-jname"><b>{r.name}</b>{r.status === 'review' ? <small className="f27-jwarn">Needs another look</small> : <small>{OVERVIEW_COPY[r.id] ?? r.purpose}</small>}</span>
    <Icon name="chev" size={18}/></button>
  const ordered = STAGE_INFO.map(info => rows.find(r => r.id === info.id) ?? { ...info, locked: true })
  return <div className="f27-page f27-home" data-page="home">
    <BattleDetails/>
    <section className="f27-hstats" aria-label="Roster">
      <div><b>{plan.players.length}</b><span>Applicants</span></div>
      <div><b>{plan.selection.participants.length}</b><span>Shortlisted</span></div>
      <div><b>{derived.leaderIds.size}{targetLeaders > 0 && <i>/{targetLeaders}</i>}</b><span>Rally leaders</span></div>
    </section>

    <section aria-label="Battle plan" className="f27-journey">
      <h2 className="f27-jlabel">Your battle plan</h2>
      <ol className="f27-jlist">
        {ordered.map(r => r.locked
          ? <li key={r.id}><button type="button" className="f27-jrow f27-jlocked" aria-disabled="true" aria-label={`${r.name}, coming soon. ${r.purpose}`}>
            <span className="f27-jnum" aria-hidden="true">{pad(r.number)}</span>
            <span className="f27-jname"><b>{r.name}</b><small>{OVERVIEW_COPY[r.id] ?? r.purpose}</small></span><Icon name="lock" size={16}/></button></li>
          : r.id === current.id
            ? <li key={r.id} className="f27-jcurrent">
              <p className="f27-jkicker">{pad(r.number)} / {pad(STAGE_INFO.length)} · Next step</p>
              <h3>{focus.heading}</h3>
              <p className="f27-jbody">{focus.body}</p>
              {r.status === 'review' && <p className="f27-jwarn">Something earlier changed, so this step needs another look.</p>}
              {blockedElsewhere && stageAvailable('readiness') && <p className="f27-jbody f27-jnote">{analysis.summary.errors} blocking {analysis.summary.errors === 1 ? 'issue' : 'issues'} to resolve before approval.</p>}
              <button type="button" className="f27-cta" onClick={() => open(r.id)}><span>{focus.cta}</span><Icon name="arrow"/></button>
            </li>
            : <li key={r.id}>{jrow(r)}</li>)}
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
