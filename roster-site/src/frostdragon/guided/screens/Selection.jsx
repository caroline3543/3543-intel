import { useMemo, useState } from 'react'
import { usePlan } from '../context.js'
import { Page, PlayerRow, Meter, SelectionTray, useMover, Chip, fixed1 } from '../ui.jsx'
import { Objectives } from './Objectives.jsx'
import { recommendShortlist, selectionSummary } from '../shortlist.js'
import { METRICS, DEFAULT_WEIGHTS, normaliseWeights, rankByScore } from '../scoring.js'

function basisOf(plan) {
  const e = plan.event
  return JSON.stringify({ w: plan.weights, h: plan.healingTargets, t: [e.targetParticipants, e.targetLeaders, e.minNorah, e.reservesTarget, e.capacity, e.alliances.length] })
}

function Priorities({ plan, act, say }) {
  const [draft, setDraft] = useState({ weights: { ...plan.weights }, targets: { ...plan.healingTargets } })
  let preview = null, problem = ''
  try { preview = normaliseWeights(draft.weights) } catch (e) { problem = e.message }
  const dirty = JSON.stringify(draft.weights) !== JSON.stringify(plan.weights) || JSON.stringify(draft.targets) !== JSON.stringify(plan.healingTargets)
  return <details className="f27-how"><summary>Choose what matters most (advanced)</summary>
    <div style={{ display: 'grid', gap: 12, paddingBottom: 14 }}>
      <p><small>Give each priority a weight. Only the proportions matter. Lab score and Lab rank are never both counted.</small></p>
      <div className="f27-weights">
        {METRICS.map(m => <label key={m.key}>{m.label}{preview && <b style={{ color: 'var(--gold)' }}> {Math.round(preview[m.key] * 100)}%</b>}
          <input type="number" min="0" step="1" inputMode="numeric" value={draft.weights[m.key]} aria-describedby={`w-${m.key}`}
            onChange={e => setDraft(d => ({ ...d, weights: { ...d.weights, [m.key]: e.target.value === '' ? '' : Number(e.target.value) } }))}/>
          <small id={`w-${m.key}`}>{m.help}</small></label>)}
      </div>
      <div className="f27-weights">
        {['meat', 'wood'].map(k => <label key={k}>Healing target: {k}<input type="number" min="1" inputMode="numeric" value={draft.targets[k]}
          onChange={e => setDraft(d => ({ ...d, targets: { ...d.targets, [k]: Number(e.target.value) } }))}/><small>Healing score = the lower of meat and wood against these targets. Extra gives no bonus.</small></label>)}
      </div>
      {problem && <p role="alert" className="f27-error">{problem}</p>}
      <div className="f27-actions">
        <button type="button" className="f27-btn" disabled={!dirty || !!problem} onClick={() => { if (act('setWeights', draft.weights, draft.targets)) say('Priorities saved. Recommend the shortlist again to use them.') }}>Save priorities</button>
        <button type="button" className="f27-btn f27-quiet" onClick={() => setDraft({ weights: { ...DEFAULT_WEIGHTS }, targets: { ...plan.healingTargets } })}>Use the defaults</button>
      </div>
    </div></details>
}

function Targets({ plan, act }) {
  const e = plan.event
  const field = (key, label, hint) => <label>{label}<input type="number" min="0" inputMode="numeric" value={e[key]} onChange={ev => ev.target.value !== '' && act('setEvent', { [key]: Number(ev.target.value) })}/><small>{hint}</small></label>
  return <details className="f27-how"><summary>Targets</summary>
    <div className="f27-weights" style={{ paddingBottom: 14 }}>
      {field('targetParticipants', 'Participants', 'How many should fight.')}
      {field('targetLeaders', 'Rally leaders', 'Potential leaders to include.')}
      {field('minNorah', 'Norah L5 joiners', 'At least this many.')}
      {field('reservesTarget', 'Reserves', 'Back-ups to hold.')}
      {field('capacity', 'Capacity per alliance', 'Provisional until verified.')}
    </div></details>
}

export function Selection({ stage }) {
  const { plan, act, actFn, say, scores, derived, mode, open, reading, setReading, stages, reduce } = usePlan()
  const [view, setView] = useState('joiners')
  const [tab, setTab] = useState(plan.selection.participants.length ? 'participants' : 'applied')
  const [limit, setLimit] = useState(30)
  const [query, setQuery] = useState('')
  const [only, setOnly] = useState({ leaders: false, norah: false, gaps: false })
  const [sort, setSort] = useState('suitability')
  const e = plan.event
  const sel = plan.selection
  const mover = useMover((ids, dest) => { let ok = true; for (const id of ids) ok = act('setParticipantState', id, dest) && ok; return ok })
  const objectiveOf = id => plan.objectives.find(o => plan.leaders[o.id]?.primary === id || plan.leaders[o.id]?.handovers.some(h => h.leaderId === id) || plan.leaders[o.id]?.flexible.includes(id))
  // Choosing a job makes the player a rally leader candidate first when they are not already one, then gives them the objective.
  const makeLeader = (id, objectiveId) => {
    if (objectiveId === '') return act('unassignLeader', id)
    return actFn(p => { let cur = p; if (!derived.byId.get(id)?.potentialLeader && !p.extraLeaders.includes(id)) cur = reduce(cur, { type: 'promoteLeader', args: [id] }); return reduce(cur, { type: 'assignLeader', args: [{ objectiveId, leaderId: id, role: 'primary' }] }) })
  }
  const hasList = sel.participants.length > 0
  const stale = hasList && sel.basis && JSON.stringify(sel.basis) !== basisOf(plan)

  const summary = useMemo(() => selectionSummary(plan.players, sel.participants, e.battle), [plan.players, sel.participants, e.battle])
  const lists = useMemo(() => {
    const inP = new Set(sel.participants), inR = new Set(sel.reserves)
    const inX = new Set(sel.excluded)
    const groups = { applied: [], participants: [], reserves: [], rejected: [] }
    for (const p of plan.players) (inP.has(p.id) ? groups.participants : inR.has(p.id) ? groups.reserves : inX.has(p.id) ? groups.rejected : groups.applied).push(p)
    const sorters = {
      suitability: list => rankByScore(list, scores),
      tier: list => [...list].sort((a, b) => (b.tierScore ?? -1) - (a.tierScore ?? -1) || a.id.localeCompare(b.id)),
      lab: list => [...list].sort((a, b) => (a.labRank ?? 1e9) - (b.labRank ?? 1e9) || a.id.localeCompare(b.id)),
      name: list => [...list].sort((a, b) => a.username.localeCompare(b.username)),
    }
    return Object.fromEntries(Object.entries(groups).map(([k, list]) => [k, sorters[sort](list)]))
  }, [plan.players, sel.participants, sel.reserves, sel.excluded, scores, sort])

  const visible = lists[tab].filter(p => (!query || (p.username + ' ' + p.id).toLowerCase().includes(query.toLowerCase()))
    && (!only.leaders || p.potentialLeader) && (!only.norah || p.norahL5 === true)
    && (!only.gaps || p.availability == null || p.norahL5 == null || p.meat == null || p.tierScore == null))

  const recommend = () => {
    const short = recommendShortlist(plan.players, scores, { battle: e.battle, targetParticipants: e.targetParticipants, targetLeaders: e.targetLeaders,
      minNorah: e.minNorah, capacityTotal: e.capacity * e.alliances.length, reservesTarget: e.reservesTarget, keep: sel.kept, exclude: sel.excluded })
    if (act('applyShortlist', { ...short, basis: JSON.parse(basisOf(plan)) })) {
      setTab('participants'); say(`Recommended ${short.participants.length} participants and ${short.reserves.length} reserves.${short.shortfalls.length ? ' Some targets could not be met.' : ''}`)
    }
  }
  const leadersMet = stage.criteria.filter(c => /rally leader|leader coverage/.test(c.text)).every(c => c.met)
  const primary = !hasList
    ? <button type="button" className="f27-btn f27-primary" onClick={recommend}>Recommend shortlist</button>
    : !sel.approved
      ? <button type="button" className="f27-btn f27-primary" onClick={() => act('approveSelection') && say('Joiners and reserves approved.')}>Approve joiners and reserves</button>
      : !leadersMet
        ? <button type="button" className="f27-btn f27-primary" onClick={() => setView('leaders')}>Choose rally leaders →</button>
        : <button type="button" className="f27-btn f27-primary" onClick={() => open('teams')}>Next: Teams and allocation →</button>
  const secondary = hasList ? <button type="button" className="f27-btn" onClick={recommend}>{stale ? 'Recommend again with new priorities' : 'Recommend again'}</button> : null

  const swaps = plan.selection.reasons ? Object.entries(sel.reasons).filter(([, r]) => r.some(x => x.startsWith('Chosen over'))) : []
  const reasonRows = id => sel.reasons[id] ?? []
  const destination = { applied: 'applied', participants: 'participant', reserves: 'reserve', rejected: 'out' }

  return <Page id="selection" stageNumber={2} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={primary} secondary={secondary} criteria={stage.criteria}>
    {stale && <div className="f27-banner" role="status"><span><b>Your priorities or targets changed.</b> The shortlist below was made with the old ones and has not changed.</span><button type="button" className="f27-btn" onClick={recommend}>Recommend again</button></div>}
    <section className="f27-hstats f27-sstats" aria-label="Shortlist summary">
      {[['Shortlisted', summary.count, e.targetParticipants], ['Rally leaders', summary.leaders, e.targetLeaders], ['Norah L5', summary.norah, e.minNorah]].map(([label, v, t]) =>
        <div key={label}><b className={v >= t ? 'is-met' : ''}>{v}<i>/{t}</i></b><span>{label}</span></div>)}
      <p className="f27-sline"><small>Helios troops: INF {summary.helios.INF} · LAN {summary.helios.LAN} · MM {summary.helios.MM} · {summary.fullBattle} free for the whole battle{summary.unknownAvailability ? ` · ${summary.unknownAvailability} have not confirmed times` : ''}{summary.norahUnknown ? ` · ${summary.norahUnknown} have not said about Norah` : ''}{hasList && sel.reserves.length > 0 ? ` · ${sel.reserves.length} held in reserve` : ''}</small></p>
    </section>
    {hasList && (() => { const s = recommendShortlistNotes(sel, plan); return s.length ? <details className="f27-how" aria-label="What to know"><summary>Things to know ({s.length})</summary><div style={{ paddingBottom: 12, display: 'grid', gap: 6 }}>{s.map(t => <p key={t} className="f27-muted">{t}</p>)}</div></details> : null })()}
    <Targets plan={plan} act={act}/>
    <Priorities key={JSON.stringify(plan.weights) + JSON.stringify(plan.healingTargets)} plan={plan} act={act} say={say}/>

    <div className="f27-seg" role="group" aria-label="Registration view">
      <button type="button" aria-pressed={view === 'joiners'} onClick={() => setView('joiners')}>Applicants and joiners</button>
      <button type="button" aria-pressed={view === 'leaders'} onClick={() => setView('leaders')}>Rally leaders {derived.leaderIds.size}</button>
    </div>
    {view === 'leaders' && <Objectives stage={stage} embedded/>}
    <section aria-label="Applicants" className="f27-list" hidden={view !== 'joiners'}>
      <div className="f27-seg" role="group" aria-label="Show">
        {[['applied', 'Applied'], ['participants', 'Shortlisted'], ['reserves', 'Reserves'], ['rejected', 'Rejected']].map(([k, label]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{label} {lists[k].length}</button>)}
      </div>
      <div className="f27-filters">
        <label>Search<input type="search" value={query} placeholder="Name or game ID" onChange={e => setQuery(e.target.value)}/></label>
        <label>Sort by<select value={sort} onChange={e => setSort(e.target.value)}><option value="suitability">Suitability</option><option value="tier">Tier Troop Power</option><option value="lab">Lab rank</option><option value="name">Name</option></select></label>
        <label className="f27-check"><input type="checkbox" checked={only.leaders} onChange={ev => setOnly(o => ({ ...o, leaders: ev.target.checked }))}/>Potential leaders</label>
        <label className="f27-check"><input type="checkbox" checked={only.norah} onChange={ev => setOnly(o => ({ ...o, norah: ev.target.checked }))}/>Norah L5</label>
        <label className="f27-check"><input type="checkbox" checked={only.gaps} onChange={ev => setOnly(o => ({ ...o, gaps: ev.target.checked }))}/>Missing details</label>
      </div>
      <p role="status" className="f27-muted">{visible.length} shown</p>
      {visible.slice(0, limit).map(p => {
        const score = scores.get(p.id)
        const reasons = reasonRows(p.id)
        return <PlayerRow tuck key={p.id} player={p} battle={e.battle} score={score} selected={mover.selected.includes(p.id)} onToggle={() => mover.toggle(p.id)}
          locked={plan.locks.players.includes(p.id)} onLock={() => act('setLock', 'players', p.id, !plan.locks.players.includes(p.id))}
          lead={<>{objectiveOf(p.id) && <Chip kind="ok">Rally leader · {objectiveOf(p.id).name}</Chip>}<Chip kind="info" title="Individual weighted score. Not collective value.">Suitability {fixed1(score.score)}{!score.comparable ? ' · limited data' : ''}</Chip></>}>
          <details className="f27-more"><summary>Why{reasons.length ? `: ${reasons[0]}` : ''}</summary>
            <ul style={{ paddingLeft: 18 }}>{reasons.map(r => <li key={r}>{r}</li>)}</ul>
            <div style={{ display: 'grid', gap: 4, paddingBottom: 8 }}>{score.contributions.filter(c => c.weight > 0).map(c =>
              <div key={c.key} className="f27-bar" style={{ gridTemplateColumns: '120px 1fr auto' }}><span>{c.label}</span>
                <span className="f27-bar-track"><span className="f27-bar-fill f27-fill-blue" style={{ width: `${c.value ?? 0}%`, opacity: c.missing ? 0.25 : 1 }}/></span>
                <span className="f27-bar-value">{c.missing ? 'unknown' : `+${fixed1(c.points)}`}</span></div>)}
              <small>Unknown details add nothing and are not treated as zero. Evidence covers {Math.round(score.coverage * 100)}% of the weighting; best case {fixed1(score.ceiling)}.</small></div>
          </details>
          <label>Status<select value={destination[tab]} onChange={ev => act('setParticipantState', p.id, ev.target.value)} aria-label={`Status for ${p.username}`}>
            <option value="applied">Applied</option><option value="participant">Shortlisted</option><option value="reserve">Reserve</option><option value="out">Rejected</option></select></label>
          {tab === 'participants' && <label className="f27-assign">Rally leader
            <select value={objectiveOf(p.id)?.id ?? ''} onChange={ev => makeLeader(p.id, ev.target.value)} aria-label={`Rally leader job for ${p.username}`}>
              <option value="">Not a rally leader</option>{plan.objectives.map(o => <option key={o.id} value={o.id}>Leads {o.name}</option>)}</select></label>}
        </PlayerRow>
      })}
      {visible.length > limit && <button type="button" className="f27-btn" onClick={() => setLimit(l => l + 30)}>Show 30 more ({visible.length - limit} left)</button>}
    </section>
    <SelectionTray selected={mover.selected} names={mover.selected.map(id => derived.byId.get(id)?.username)} onClear={mover.clear}>
      <button type="button" className="f27-btn" onClick={() => mover.moveSelected('participant')}>Shortlist</button>
      <button type="button" className="f27-btn" onClick={() => mover.moveSelected('reserve')}>Make reserves</button>
      <button type="button" className="f27-btn" onClick={() => mover.moveSelected('out')}>Reject</button>
      <button type="button" className="f27-btn" onClick={() => mover.moveSelected('applied')}>Back to applied</button>
    </SelectionTray>
  </Page>
}

function recommendShortlistNotes(sel, plan) {
  const notes = (sel.shortfalls ?? []).map(s => s.text)
  const swaps = Object.values(sel.reasons).flat().filter(r => r.startsWith('Chosen over'))
  notes.push(...swaps)
  if (sel.participants.length < plan.event.targetParticipants) notes.push(`Only ${sel.participants.length} of the ${plan.event.targetParticipants} places are filled.`)
  return notes
}
