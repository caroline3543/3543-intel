import { lazy, Suspense, useState } from 'react'
import { parseApplicantFile } from './guided/fixture.js'

const GuidedApp = lazy(() => import('./guided/GuidedApp.jsx').then(m => ({ default: m.GuidedApp })))
const SAVED_KEY = 'frostdragon-v27:plan:uploaded'
const hasSaved = () => { try { return Boolean(localStorage.getItem(SAVED_KEY)) } catch { return false } }

// Entry for the live site. It never loads demo players: the plan starts from an applicant file you supply,
// or from the draft already saved in this browser. Drafts stay in this browser.
export function LivePlanner({ onBack }) {
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [resume, setResume] = useState(false)
  const [saved, setSaved] = useState(hasSaved)

  const load = async ev => {
    const chosen = ev.target.files?.[0]
    if (!chosen) return
    setError('')
    let json
    try { json = JSON.parse(await chosen.text()) } catch { setError('That file is not valid JSON. Export the applicants again and retry.'); return }
    const parsed = parseApplicantFile(json)
    if (!parsed.ok) { setError(parsed.errors[0]); return }
    if (hasSaved() && !window.confirm('A saved plan exists in this browser. Starting from this file replaces it. Continue?')) { ev.target.value = ''; return }
    try { localStorage.removeItem(SAVED_KEY) } catch { /* nothing to remove */ }
    setFile(json)
  }
  const discard = () => {
    if (!window.confirm('Discard the saved Frostdragon plan in this browser? This cannot be undone.')) return
    try { localStorage.removeItem(SAVED_KEY) } catch { /* nothing to remove */ }
    setSaved(false)
  }

  if (file || resume) return <Suspense fallback={<p role="status">Opening the Frostdragon planner…</p>}>
    <GuidedApp dataset="uploaded" initialFile={file ?? undefined} onBack={onBack} backLabel="Events" allowDatasetSwitch={false}/>
  </Suspense>

  return <section className="command-centre" aria-label="Frostdragon planner">
    <button type="button" className="events-secondary" onClick={onBack}>‹ Back to Events</button>
    <h2>Frostdragon planner <small>Beta</small></h2>
    <p>Plan the Frostdragon Tyrant battle: choose objectives, then review applicants and build the roster. Teams, readiness and approval are not part of this release yet.</p>
    <p>Start from an applicant file. Each applicant needs a game ID and a name; availability windows (UTC), meat, wood, Lab rank or score, troop tiers, city power and Norah L5 are used when you provide them. Anything missing is shown as not shared and is never treated as zero.</p>
    <label className="command-button" style={{ display: 'inline-block', cursor: 'pointer' }}>Choose applicant file (.json)
      <input type="file" accept=".json,application/json" onChange={load} style={{ display: 'none' }}/></label>
    {error && <p role="alert" style={{ color: '#f0a090' }}>{error}</p>}
    {saved && <p><button type="button" className="command-button" onClick={() => setResume(true)}>Continue the saved plan</button>{' '}
      <button type="button" className="events-secondary" onClick={discard}>Discard saved plan</button></p>}
    <p><small>Plans are saved in this browser only. Nothing is sent to a server.</small></p>
  </section>
}
