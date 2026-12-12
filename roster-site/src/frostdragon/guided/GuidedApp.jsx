import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PlanContext } from './context.js'
import { applyToHistory, createHistory, createPlan, migratePlan, padAllianceOptions, redo, undo, reduce } from './plan.js'
import { parseApplicantFile } from './fixture.js'
import { scoreAll } from './scoring.js'
import { analyse } from './readiness.js'
import { computeStages, syncBaselines, STAGE_INFO, stageAvailable } from './stages.js'
import { StepperBar, Toast } from './ui.jsx'
import { Home, HomeHeader } from './screens/Home.jsx'
import { Registration } from './screens/Registration.jsx'
import { Selection } from './screens/Selection.jsx'
import { Strategy } from './screens/Strategy.jsx'
import { Teams } from './screens/Teams.jsx'
import { Readiness } from './screens/Readiness.jsx'
import { Approval } from './screens/Approval.jsx'
import { Battle } from './screens/Battle.jsx'
import { Intelligence } from './screens/Intelligence.jsx'
import './guided.css'
import './redesign.css'

const DATASETS = {
  'applicants-56': { label: '56 players', load: () => import('./fixtures/applicants-56.json') },
  'applicants-180': { label: '180 applicants', load: () => import('./fixtures/applicants-180.json') },
}

const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback } catch { return fallback } }

function freshPlan(file, key) {
  const parsed = parseApplicantFile(file)
  if (!parsed.ok) throw new Error(parsed.errors[0])
  return createPlan(parsed, key)
}

const STAGE_WORD = { selection: 'Registration', strategy: 'Strategy', teams: 'Teams and allocation', readiness: 'Readiness' }
// One thing to fix next, visible from every stage so nobody has to open Readiness to learn what is wrong.
function NextFix({ analysis, view, open }) {
  if (view === 'home' || view === 'readiness' || view === 'strategy') return null // strategy is the first step: "nothing planned yet" is what it is for
  const todo = analysis.exceptions.filter(x => !x.acknowledged && (x.severity === 'error' || x.severity === 'warning') && x.stage !== view)
  const first = todo.find(x => x.severity === 'error') ?? todo[0]
  if (!first) return null
  return <div className="f27-nextfix" role="status"><span><b>{todo.length} to fix.</b> Next: {first.title}</span>
    <button type="button" className="f27-btn f27-quiet" onClick={() => open(first.stage)}>Open {STAGE_WORD[first.stage] ?? first.stage}</button></div>
}

export function GuidedApp({ storagePrefix='', dataset: initialDataset = 'applicants-56', onBack, backLabel = 'Back', allowDatasetSwitch = true, initialFile }) {
  const KEY=storagePrefix+'frostdragon-v27';
  const [dataset, setDataset] = useState(initialDataset)
  const [history, setHistory] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [view, setView] = useState(() => read(`${KEY}:view`, 'home'))
  const [mode, setMode] = useState('guided')
  const [reading, setReading] = useState(false)
  const [intent, setIntent] = useState(null) // a one-time hint for the next screen, e.g. open its Add applicants panel
  const [toast, setToast] = useState(null)
  const [saveState, setSaveState] = useState('saved')
  const histRef = useRef(null)
  histRef.current = history

  // Load the chosen dataset, preferring this browser's saved draft. Drafts never leave the browser.
  useEffect(() => {
    let live = true
    setHistory(null)
    ;(async () => {
      try {
        const saved = read(`${KEY}:plan:${dataset}`, null)
        if (saved?.version === 1 && saved.datasetKey === dataset && Array.isArray(saved.players)) {
          // Non-destructive migration: keep the untouched legacy draft under a backup key before converting it.
          const legacy = saved.selection?.reserves || Object.values(saved.teams ?? {}).some(t => t.dedicated) || saved.shared
          let current = saved
          if (legacy) {
            try { localStorage.setItem(`${KEY}:plan:${dataset}:pre-v3`, JSON.stringify(saved)) } catch { /* backup is best effort */ }
            const m = migratePlan(saved)
            current = { ...m.plan, migrationNotes: m.notes }
          } else if (saved.event && !saved.event.allianceOptions) current = migratePlan(saved).plan
          if (current.event?.allianceOptions && current.event.allianceOptions.length < 5) current = { ...current, event: { ...current.event, allianceOptions: padAllianceOptions(current.event.allianceOptions) } }
          if (live) setHistory(createHistory(current)); return
        }
        const file = initialFile ?? (await DATASETS[dataset].load()).default
        if (live) setHistory(createHistory(freshPlan(file, dataset)))
      } catch (error) { if (live) setLoadError(error.message) }
    })()
    return () => { live = false }
  }, [dataset, initialFile])

  const plan = history?.present
  useEffect(() => { try { localStorage.setItem(`${KEY}:view`, JSON.stringify(view)) } catch { /* optional */ } }, [view])
  useEffect(() => { try { localStorage.setItem(`${KEY}:mode`, JSON.stringify(mode)) } catch { /* optional */ } }, [mode])
  useEffect(() => {
    if (!plan) return
    setSaveState('saving')
    const write = () => { try { localStorage.setItem(`${KEY}:plan:${dataset}`, JSON.stringify(plan)); setSaveState('saved') } catch { setSaveState('failed') } }
    const t = setTimeout(write, 400)
    // Never lose the last change when the page is closed, reloaded or backgrounded inside the debounce window.
    const flush = () => { clearTimeout(t); try { localStorage.setItem(`${KEY}:plan:${dataset}`, JSON.stringify(plan)) } catch { /* reported by the normal save */ } }
    const hide = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', hide)
    return () => { clearTimeout(t); window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', hide) }
  }, [plan, dataset])

  const analysis = useMemo(() => plan ? analyse(plan) : null, [plan])
  const scores = useMemo(() => plan ? scoreAll(plan.players, plan.event.battle, plan.weights, plan.healingTargets) : null, [plan?.players, plan?.event.battle, plan?.weights, plan?.healingTargets])
  const stages = useMemo(() => plan ? computeStages(plan, analysis) : null, [plan, analysis])

  // Record the moment a finished stage was last confirmed so later upstream edits can mark it for review (not an undo step).
  useEffect(() => {
    if (!plan || !stages) return
    const synced = syncBaselines(plan, stages.rows)
    if (synced !== plan) setHistory(h => ({ ...h, present: syncBaselines(h.present, computeStages(h.present).rows) }))
  }, [plan, stages])

  const say = useCallback((text, kind = 'ok', undoable = false) => setToast({ text, kind, undo: undoable, id: Date.now() }), [])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 7000 : 5000); return () => clearTimeout(t) }, [toast])
  useEffect(() => { setToast(null) }, [view]) // a message about a previous screen should not follow you to the next

  // Every change goes through here: invalid changes explain themselves and change nothing.
  const act = useCallback((type, ...args) => {
    try { const h = applyToHistory(histRef.current, { type, args }); histRef.current = h; setHistory(h); return true } catch (e) { say(e.message, 'error'); return false }
  }, [say])
  const actFn = useCallback((fn, message) => {
    try { const h = applyToHistory(histRef.current, { type: 'fn', args: [fn] }); histRef.current = h; setHistory(h); if (message) say(message, 'ok', true); return true } catch (e) { say(e.message, 'error'); return false }
  }, [say])

  const open = useCallback((id, hint = null) => { if (STAGE_INFO.some(s => s.id === id) && !stageAvailable(id)) return; setReading(false); setIntent(hint); setView(id); window.scrollTo(0, 0) }, [])
  const resetDemo = useCallback(async () => {
    try { localStorage.removeItem(`${KEY}:plan:${dataset}`) } catch { /* ignore */ }
    const file = initialFile ?? (await DATASETS[dataset].load()).default
    setHistory(createHistory(freshPlan(file, dataset))); say('Started again from the supplied applicants.'); setView('home')
  }, [dataset, initialFile, say])
  const replacePlan = useCallback(file => {
    try { setHistory(createHistory(freshPlan(file, dataset))); return true } catch (e) { say(e.message, 'error'); return false }
  }, [dataset, say])

  if (loadError) return <div className="f27"><p role="alert" className="f27-error">{loadError}</p></div>
  if (!plan) return <div className="f27"><p role="status">Opening Frostdragon Tyrant…</p></div>

  const ctx = { undo: () => setHistory(undo), redo: () => setHistory(redo), canUndo: history.past.length > 0, canRedo: history.future.length > 0, plan, history, act, actFn, say, analysis, scores, stages, derived: analysis.derived, mode, open, intent, view, reading, setReading, resetDemo, replacePlan, dataset, datasetLabel: DATASETS[dataset]?.label, saveState, reduce, setDataset, allowDatasetSwitch, datasets: Object.entries(DATASETS).map(([k, v]) => [k, v.label]) }
  const stage = stages.rows.find(r => r.id === view)
  const screens = { home: Home, strategy: Strategy, registration: Registration, selection: Selection, teams: Teams, readiness: Readiness, approval: Approval, battle: Battle, intelligence: Intelligence }
  const Screen = screens[view] ?? Home

  return <PlanContext.Provider value={ctx}>
    <div className="f27">
      <a className="f27-skip" href="#f27-content" onClick={ev => { ev.preventDefault(); document.getElementById('f27-content')?.focus() }}>Skip to the planning workspace</a>
      {view === 'home' ? <HomeHeader onBack={onBack} backLabel={backLabel}/> : <header className="f27-header">
        <h1 className="f27-sr">Frostdragon Tyrant</h1>
        {!stages.rows.some(r => r.id === view) && <StepperBar rows={stages.rows} current={view} onOpen={open}/>}
      </header>}
      <NextFix analysis={analysis} view={view} open={open}/>
      {/* The page shell already provides the single <main> landmark. */}
      <div id="f27-content" tabIndex={-1} aria-label="Planning workspace" role="region">
        <Screen stage={stage}/>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} onUndo={() => { setHistory(undo); setToast(null) }}/>
    </div>
  </PlanContext.Provider>
}
