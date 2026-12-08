import { useEffect, useState } from 'react'
import { usePlan } from '../context.js'
import { GUIDES } from '../copy.js'
import { Page } from '../ui.jsx'
import { clock } from '../time.js'

const fmt = ms => `${new Date(ms).toISOString().slice(0, 10)} ${clock(ms)} UTC`
const local = ms => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms))

function Countdown({ ms }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const diff = ms - now
  if (diff <= 0) return <b>passed</b>
  const d = Math.floor(diff / 86400000), h = Math.floor(diff % 86400000 / 3600000), m = Math.floor(diff % 3600000 / 60000)
  return <b>{d}d {h}h {m}m</b>
}

export function Home() {
  const { plan, stages, derived, open, mode, analysis, resetDemo, dataset, datasetLabel, setDataset, allowDatasetSwitch, datasets } = usePlan()
  const e = plan.event
  const next = stages.next
  const unknownAvail = plan.players.filter(p => p.availability == null).length
  const deadlines = [['Sign-ups close', e.deadlines.signup], ['Transfers must be done', e.deadlines.dispatch], ['Battle starts', e.battle.start]]
  const upcoming = deadlines.find(([, ms]) => ms > Date.now()) ?? deadlines.at(-1)
  return <Page id="home" hideHow mode={mode} onOverview={() => {}} reading={false} onReading={() => {}} hideGuideButtons
    primary={<button type="button" className="f27-btn f27-primary" onClick={() => open(next.id)}>{next.status === 'todo' ? 'Start' : 'Continue'}: {next.name}</button>}>
    <section className="f27-card" aria-label="Event">
      <div className="f27-stats">
        <div><b>{plan.players.length}</b><small>Applicants</small></div>
        <div><b>{plan.selection.participants.length}<small>/{e.targetParticipants}</small></b><small>Participants</small></div>
        <div><b>{derived.leaderIds.size}<small>/{e.targetLeaders}</small></b><small>Leaders</small></div>
        <div><b>{e.alliances.length}</b><small>Alliances ({e.alliances.join(', ')})</small></div>
      </div>
      <p><small>Battle {fmt(e.battle.start)} – {clock(e.battle.end)} UTC · {local(e.battle.start)} your time</small></p>
      <p><small>{upcoming[0]}: {fmt(upcoming[1])} · in <Countdown ms={upcoming[1]}/> <span className="f27-muted">({local(upcoming[1])} your time)</span></small></p>
    </section>

    <section aria-label="Planning steps" className="f27-list">
      <h3>Your plan, in five steps</h3>
      {stages.rows.map(r => <button key={r.id} type="button" className={`f27-stage ${r.id === next.id ? 'is-next' : ''}`} data-status={r.status} onClick={() => open(r.id)}>
        <span className="f27-step-n" aria-hidden="true">{r.status === 'done' ? '✓' : r.number}</span>
        <span><b>{r.name}</b>{mode === 'guided' && <small>{GUIDES[r.id].purpose}</small>}
          {r.status === 'review' && <small className="f27-delta-down">Something upstream changed. Check this step again.</small>}</span>
        <span className="f27-pill" data-s={r.status}>{r.id === next.id && r.status !== 'done' ? 'Next' : r.status === 'done' ? 'Done' : r.status === 'review' ? 'Review' : r.status === 'progress' ? 'In progress' : 'To do'}</span>
      </button>)}
    </section>

    {analysis.summary.errors > 0 && <section className="f27-banner" role="alert"><span><b>{analysis.summary.errors} blocking {analysis.summary.errors === 1 ? 'error' : 'errors'}</b> need fixing before you can approve.</span><button type="button" className="f27-btn" onClick={() => open('readiness')}>See them</button></section>}

    <details className="f27-how" aria-label="More tools"><summary>More tools: applicant data, battle day, opponent intelligence</summary><section className="f27-grid" aria-label="Event tools" style={{ paddingBottom: 12 }}>
      <button type="button" className="f27-card" onClick={() => open('registration')} style={{ textAlign: 'left', border: 0, cursor: 'pointer' }}>
        <b>Applicant data</b><small>{plan.players.length} applicants{unknownAvail ? ` · ${unknownAvail} with unconfirmed times` : ''}. Review, add or correct before planning.</small></button>
      <button type="button" className="f27-card" onClick={() => open('battle')} style={{ textAlign: 'left', border: 0, cursor: 'pointer' }}>
        <b>Battle day</b><small>Upcoming handovers and attendance. {plan.approval ? 'Plan approved.' : 'Available once the plan is approved.'}</small></button>
      <button type="button" className="f27-card" onClick={() => open('intelligence')} style={{ textAlign: 'left', border: 0, cursor: 'pointer' }}>
        <b>Opponent intelligence</b><small>Compare your roster with opponent snapshots.</small></button>
    </section></details>

    <details className="f27-how"><summary>Event settings and demo data</summary>
      <div style={{ display: 'grid', gap: 10, padding: '0 0 14px' }}>
        <p><small>You are using the supplied fictional demo: {datasetLabel}. Nothing here touches production data. Your changes are saved in this browser only.</small></p>
        {allowDatasetSwitch && <label>Demo data<select value={dataset} onChange={ev => setDataset(ev.target.value)}>{datasets.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
        <button type="button" className="f27-btn f27-danger" onClick={resetDemo}>Start again from the supplied applicants</button>
      </div>
    </details>
  </Page>
}
