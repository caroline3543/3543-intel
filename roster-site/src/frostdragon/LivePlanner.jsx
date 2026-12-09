import { lazy, Suspense, useMemo, useState } from 'react'
import { parseApplicantFile } from './guided/fixture.js'
import { buildApplicantFile } from './liveApplicants.js'
import './guided/guided.css'

const GuidedApp = lazy(() => import('./guided/GuidedApp.jsx').then(m => ({ default: m.GuidedApp })))
const DRAFT_KEY = 'caroline3573:frostdragon:local-draft:v1'
const SAVED_KEY = 'frostdragon-v27:plan:live'
const hasSaved = () => { try { return Boolean(localStorage.getItem(SAVED_KEY)) } catch { return false } }
const readDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY)); return d?.version === 1 && Array.isArray(d.candidates) ? d : null } catch { return null } }

// Entry for the live site. It never loads demo players. Applicants come from the registrations already saved in the
// Frostdragon draft (enriched from the roster), or from an applicant file you choose. Drafts stay in this browser.
export function LivePlanner({ onBack, players = [] }) {
  const draft = useMemo(readDraft, [])
  const s = draft?.settings ?? {}
  const [date, setDate] = useState(s.start ? s.start.slice(0, 10) : '')
  const [start, setStart] = useState(s.start ? s.start.slice(11, 16) : '12:00')
  const [end, setEnd] = useState(s.end ? s.end.slice(11, 16) : '18:00')
  const [deadline, setDeadline] = useState(s.dispatch || '')
  const [error, setError] = useState('')
  const [file, setFile] = useState(null)
  const [resume, setResume] = useState(false)
  const [saved, setSaved] = useState(hasSaved)
  const registered = draft?.candidates ?? []
  const alliances = [...new Set([s.primary, ...(s.support ?? [])].filter(Boolean))]

  const confirmReplace = () => !hasSaved() || window.confirm('A saved Frostdragon plan exists in this browser. Starting again replaces it. Continue?')
  const open = json => {
    const parsed = parseApplicantFile(json)
    if (!parsed.ok) { setError(parsed.errors[0]); return }
    if (!confirmReplace()) return
    try { localStorage.removeItem(SAVED_KEY) } catch { /* nothing to remove */ }
    setError(''); setFile(json)
  }
  const fromRegistrations = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !start || !end || end <= start) { setError('Enter the battle date and a UTC start and end time, with the end after the start.'); return }
    open(buildApplicantFile({ battle: { date, start, end }, registrationDeadline: deadline, alliances: alliances.length ? alliances : ['ARC', 'HOT', 'RKG'], candidates: registered, players }))
  }
  const fromFile = async ev => {
    const chosen = ev.target.files?.[0]; if (!chosen) return
    try { open(JSON.parse(await chosen.text())) } catch { setError('That file is not valid JSON. Export the applicants again and retry.') }
    ev.target.value = ''
  }
  const discard = () => {
    if (!window.confirm('Discard the saved Frostdragon plan in this browser? This cannot be undone.')) return
    try { localStorage.removeItem(SAVED_KEY) } catch { /* nothing to remove */ }
    setSaved(false)
  }

  if (file || resume) return <Suspense fallback={<div className="f27"><p role="status">Opening the Frostdragon planner…</p></div>}>
    <GuidedApp dataset="live" initialFile={file ?? undefined} onBack={onBack} backLabel="Events" allowDatasetSwitch={false}/>
  </Suspense>

  return <div className="f27"><div className="f27-page" data-page="live-start">
    <nav className="f27-nav"><button type="button" className="f27-back" onClick={onBack}>‹ Events</button></nav>
    <h2 className="f27-title">Frostdragon planner</h2>
    <p className="f27-purpose">Choose the objectives, then review applicants and build the roster. Beta: Teams, Readiness and Approval are not part of this release.</p>
    <hr className="f27-rule"/>
    {saved && <section className="f27-sec" aria-label="Saved plan"><h3>Saved plan</h3>
      <p className="f27-muted">There is a plan saved in this browser.</p>
      <button type="button" className="f27-cta2 f27-primary" onClick={() => setResume(true)}><span>Continue the saved plan</span><span aria-hidden="true">→</span></button>
      <button type="button" className="f27-btn f27-quiet" onClick={discard}>Discard saved plan</button></section>}
    <section className="f27-sec" aria-label="Battle details"><h3>{saved ? 'Or start again' : 'Battle details'}</h3>
      <label className="f27-field f27-pillfield">Battle date (UTC)<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label>
      <div className="f27-two">
        <label className="f27-field f27-pillfield">Battle starts (UTC)<input type="time" value={start} onChange={e => setStart(e.target.value)}/></label>
        <label className="f27-field f27-pillfield">Battle ends (UTC)<input type="time" value={end} onChange={e => setEnd(e.target.value)}/></label>
      </div>
      <label className="f27-field f27-pillfield">Registration deadline (UTC, optional)<input type="datetime-local" value={deadline} onChange={e => setDeadline(e.target.value)}/></label>
      <p className="f27-muted">{registered.length
        ? `${registered.length} ${registered.length === 1 ? 'registration' : 'registrations'} from the Frostdragon draft will be used. Roster details are added where the roster has them; anything else shows as not shared.`
        : 'No registrations are saved in the Frostdragon draft yet. You can open the planner empty and add applicants there, or import a file below.'}</p>
      {error && <p role="alert" className="f27-error">{error}</p>}
      <button type="button" className="f27-cta2 f27-primary" onClick={fromRegistrations}><span>Open planner</span><span aria-hidden="true">→</span></button>
    </section>
    <section className="f27-sec" aria-label="Import applicants"><h3>Import an applicant file</h3>
      <p className="f27-muted">Optional. Use this if you already have an applicant export (.json).</p>
      <label className="f27-btn" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>Choose file<input type="file" accept=".json,application/json" onChange={fromFile} style={{ display: 'none' }}/></label>
    </section>
    <p className="f27-muted"><small>Plans are saved in this browser only. Nothing is sent to a server.</small></p>
  </div></div>
}
