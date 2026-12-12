import {useLocalScope} from '../localStateScope.js';
import { lazy, Suspense, useMemo } from 'react'
import { buildApplicantFile } from './liveApplicants.js'
import './guided/guided.css'

const GuidedApp = lazy(() => import('./guided/GuidedApp.jsx').then(m => ({ default: m.GuidedApp })))
const DRAFT_KEY = 'caroline3573:frostdragon:local-draft:v1'
const readDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY)); return d?.version === 1 && Array.isArray(d.candidates) ? d : null } catch { return null } }
const isoDay = ms => new Date(ms).toISOString().slice(0, 10)

// The Frostdragon Tyrant card opens the event overview directly. A plan saved in this browser is restored by the
// planner itself; otherwise a first plan is built from the registrations already saved in the Frostdragon draft
// (enriched from the roster). Nothing is invented: anything the roster does not hold shows as "not shared".
// If the draft holds no battle date, the overview opens with tomorrow's date marked "Not confirmed" so the organiser sets it.
export function LivePlanner({ onBack, players = [] }) {
  const localScope=useLocalScope();
  const file = useMemo(() => {
    const draft = localScope ? null : readDraft(), s = draft?.settings ?? {}
    const known = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s.start ?? '')
    const alliances = [...new Set([s.primary, ...(s.support ?? [])].filter(Boolean))]
    return buildApplicantFile({
      battle: known
        ? { date: s.start.slice(0, 10), start: s.start.slice(11, 16), end: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s.end ?? '') ? s.end.slice(11, 16) : '18:00' }
        : { date: isoDay(Date.now() + 86400000), start: '12:00', end: '18:00' },
      unconfirmed: !known,
      registrationDeadline: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s.dispatch ?? '') ? s.dispatch : '',
      alliances: localScope ? [...new Set(players.map(p=>p.allianceTag).filter(Boolean))] : alliances.length ? alliances : ['ARC', 'HOT', 'BAD'], candidates: draft?.candidates ?? [], players,
    })
  }, [players])
  return <Suspense fallback={<div className="f27"><p role="status">Opening Frostdragon Tyrant…</p></div>}>
    <GuidedApp dataset="live" storagePrefix={localScope} initialFile={file} onBack={onBack} backLabel="Events" allowDatasetSwitch={false}/>
  </Suspense>
}
