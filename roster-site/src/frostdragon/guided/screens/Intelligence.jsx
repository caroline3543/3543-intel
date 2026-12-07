import { useMemo, useRef, useState } from 'react'
import { usePlan } from '../context.js'
import { Bar, Chip, Page } from '../ui.jsx'

const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const top = (scores, n) => [...scores].sort((a, b) => b - a).slice(0, n)
const sum = a => a.reduce((x, y) => x + y, 0)

export function parseSnapshot(input) {
  if (!input || typeof input.state !== 'string' && typeof input.state !== 'number') throw new Error('The snapshot needs a state.')
  if (typeof input.capturedAt !== 'string' || !Number.isFinite(Date.parse(input.capturedAt)) || Date.parse(input.capturedAt) > Date.now() + 60000) throw new Error('The snapshot needs a real capture time that is not in the future.')
  if (!Array.isArray(input.members) || input.members.length > 5000) throw new Error('The snapshot needs a list of members (at most 5,000).')
  const seen = new Set()
  const members = input.members.map((m, i) => {
    const id = String(m?.id ?? '')
    if (!/^[1-9][0-9]{3,14}$/.test(id) || seen.has(id)) throw new Error(`Member ${i + 1} needs a unique game ID.`)
    seen.add(id)
    return { id, name: String(m.name ?? '').slice(0, 64), alliance: String(m.alliance ?? '').slice(0, 8), labScore: Number.isSafeInteger(m.labScore) ? m.labScore : null, labRank: Number.isSafeInteger(m.labRank) ? m.labRank : null }
  })
  return { id: `${input.state}@${Date.parse(input.capturedAt)}`, state: String(input.state), capturedAt: new Date(input.capturedAt).toISOString(), source: String(input.source ?? 'imported').slice(0, 80), members }
}

// Synthetic only, and labelled as such everywhere it appears.
export function syntheticOpponent(state, strength, seedBase) {
  let seed = seedBase
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
  const members = Array.from({ length: 150 }, (_, i) => ({ id: String(60000000 + seedBase * 1000 + i), name: `Opponent ${state}-${i + 1}`, alliance: ['AAA', 'BBB', 'CCC'][i % 3],
    labScore: i % 29 === 0 ? null : Math.round(strength * (1 - i / 220) * (0.85 + rnd() * 0.3)), labRank: null }))
  return { state: String(state), capturedAt: new Date(Date.now() - 3600e3).toISOString(), source: 'synthetic sample', members }
}

export function Intelligence() {
  const { plan, act, say, mode, open, reading, setReading, derived } = usePlan()
  const [active, setActive] = useState(null)
  const fileRef = useRef(null)
  const snaps = plan.intel?.snapshots ?? []
  const own = useMemo(() => plan.selection.participants.map(id => derived.byId.get(id)?.labScore).filter(v => v != null), [plan.selection.participants, derived])
  const chosen = snaps.find(s => s.id === active) ?? snaps[0]
  const add = raw => { try { const s = parseSnapshot(raw); if (snaps.some(x => x.id === s.id)) throw new Error('That snapshot is already saved.'); if (act('addSnapshot', s)) { setActive(s.id); say('Snapshot saved. Saved snapshots cannot be edited.') } } catch (e) { say(e.message, 'error') } }
  const Row = ({ n, label }) => {
    const mine = top(own, n); const theirs = chosen ? top(chosen.members.map(m => m.labScore).filter(v => v != null), n) : []
    const a = sum(mine), b = sum(theirs); const max = Math.max(a, b, 1)
    return <div className="f27-list"><b>{label}</b>
      <Bar label="Your plan" value={a} max={max} text={a.toLocaleString('en-US')} kind="blue" sub={`${mine.length} players`}/>
      <Bar label={`State ${chosen.state}`} value={b} max={max} text={b.toLocaleString('en-US')} kind="pink" sub={`${theirs.length} players`}/></div>
  }
  return <Page id="intelligence" mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading}
    primary={<button type="button" className="f27-btn f27-primary" onClick={() => fileRef.current?.click()}>Import an opponent snapshot</button>}
    secondary={<><button type="button" className="f27-btn" onClick={() => add(syntheticOpponent(3601, 2100, 7))}>Add synthetic sample (state 3601)</button><button type="button" className="f27-btn" onClick={() => add(syntheticOpponent(3644, 1850, 11))}>Add synthetic sample (state 3644)</button></>}>
    <input ref={fileRef} type="file" accept=".json,application/json" hidden aria-label="Choose an opponent snapshot" onChange={async ev => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; try { add(JSON.parse(await f.text())) } catch { say('That file is not valid JSON.', 'error') } }}/>
    <p><small>Automatic cut-off snapshots need the shared service, which this isolated preview does not have. Import a snapshot yourself; it is stored with its real capture time and cannot be edited afterwards. Membership is not the same as troops sent.</small></p>
    {!snaps.length ? <p className="f27-empty">No snapshots yet. Add a synthetic sample to see how the comparison works.</p> : <>
      <div className="f27-seg" role="group" aria-label="Snapshot">{snaps.map(s => <button key={s.id} type="button" aria-pressed={chosen.id === s.id} onClick={() => setActive(s.id)}>State {s.state}</button>)}</div>
      <section className="f27-card"><h3>State {chosen.state} · {chosen.members.length} members</h3>
        <p><small>Captured {chosen.capturedAt.replace('T', ' ').slice(0, 16)} UTC · source: {chosen.source}{chosen.source === 'synthetic sample' ? ' · FICTIONAL DATA' : ''}</small></p>
        <p className="f27-delta-down">Ranks are relative to each state, so this compares Lab scores, not ranks.</p>
        {chosen.members.some(m => m.labScore == null) && <p><Chip kind="warn">{chosen.members.filter(m => m.labScore == null).length} members have no Lab score and are left out, not counted as zero.</Chip></p>}
        <p><small>Median Lab score: yours {Math.round(median(own) ?? 0).toLocaleString('en-US')} · theirs {Math.round(median(chosen.members.map(m => m.labScore).filter(v => v != null)) ?? 0).toLocaleString('en-US')}</small></p>
        {[10, 25, 50, 100].map(n => <Row key={n} n={n} label={`Top ${n} combined Lab score`}/>)}
        <button type="button" className="f27-btn f27-danger" style={{ width: 'fit-content' }} onClick={() => act('removeSnapshot', chosen.id)}>Remove this snapshot</button>
      </section></>}
  </Page>
}
