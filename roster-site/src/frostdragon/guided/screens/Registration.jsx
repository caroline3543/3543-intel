import { useMemo, useRef, useState } from 'react'
import { usePlan } from '../context.js'
import { Chip, Page, PlayerRow } from '../ui.jsx'
import { exportApplicants, missingDetails, normalisePlayer, parseApplicantFile, previewImport } from '../fixture.js'
import { TIER_OPTIONS } from '../../../../../src/utils/constants.js'
import { clock } from '../time.js'

const tri = v => v === true ? 'yes' : v === false ? 'no' : 'unknown'
const fromTri = v => v === 'yes' ? true : v === 'no' ? false : null
const num = v => v === '' || v == null ? null : Number(v)
const hhmm = ms => clock(ms)
const heliosId = tier => { const m = String(tier ?? '').match(/^Helios FC(\d+)$/); return m ? `H${m[1]}` : tier }

function blank(plan) { return { id: '', username: '', homeAlliance: plan.event.alliances[0], inf: '', lan: '', mm: '', labScore: '', labRank: '', cityPower: '', norah: 'unknown', voice: 'unknown',
  meat: '', wood: '', timesKnown: false, windows: [{ from: '12:00', to: '18:00' }], languages: 'English', preferred: '', leader: false } }
function fromPlayer(p) { return { id: p.id, username: p.username, homeAlliance: p.homeAlliance, inf: p.troops.infantry, lan: p.troops.lancer, mm: p.troops.marksman,
  labScore: p.labScore ?? '', labRank: p.labRank ?? '', cityPower: p.cityPower ?? '', norah: tri(p.norahL5), voice: tri(p.voice), meat: p.meat ?? '', wood: p.wood ?? '',
  timesKnown: p.availability != null, windows: p.availability?.length ? p.availability.map(w => ({ from: hhmm(w.start), to: hhmm(w.end) })) : [{ from: '12:00', to: '18:00' }],
  languages: p.languages.join(', '), preferred: p.preferredTeammateId ?? '', leader: p.potentialLeader } }

function Form({ plan, initial, editing, onSave, onCancel }) {
  const [f, setF] = useState(initial)
  const [error, setError] = useState('')
  const set = (k, v) => setF(s => ({ ...s, [k]: v }))
  const submit = ev => {
    ev.preventDefault()
    const row = { id: f.id.trim(), username: f.username, potentialLeader: f.leader, homeAlliance: f.homeAlliance, furnace: null,
      tiers: { INF: heliosId(f.inf), LAN: heliosId(f.lan), MM: heliosId(f.mm) }, labScore: num(f.labScore), labRank: num(f.labRank), cityPower: num(f.cityPower),
      norahL5: fromTri(f.norah), voice: fromTri(f.voice), meat: num(f.meat), wood: num(f.wood),
      availabilityUTC: f.timesKnown ? f.windows.map(w => [w.from, w.to]) : null, languages: f.languages.split(',').map(s => s.trim()).filter(Boolean),
      preferredTeammateId: f.preferred.trim() || null, attendancePercent: editing ? plan.players.find(p => p.id === f.id)?.attendancePercent ?? null : null }
    const result = normalisePlayer(row, plan.event.date, undefined, plan.event.battle)
    if (result.error) return setError(result.error.replace('This applicant: ', ''))
    if (editing) result.player.furnaceLevel = plan.players.find(p => p.id === f.id)?.furnaceLevel
    if (onSave(result.player)) setError('')
  }
  const tierSelect = (key, label) => <label>{label} troops<select value={f[key]} onChange={ev => set(key, ev.target.value)}><option value="">Not told</option>{TIER_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
  return <form className="f27-card" onSubmit={submit} aria-label={editing ? 'Correct registration' : 'Add registration'}>
    <h3>{editing ? `Correct ${f.username}` : 'Add an applicant'}</h3>
    <div className="f27-weights">
      <label>Game ID<input type="text" inputMode="numeric" value={f.id} disabled={editing} onChange={ev => set('id', ev.target.value)} required/></label>
      <label>Name<input type="text" value={f.username} onChange={ev => set('username', ev.target.value)} required/></label>
      <label>Home alliance<select value={f.homeAlliance} onChange={ev => set('homeAlliance', ev.target.value)}>{[...new Set([...plan.event.alliances, 'WAR', 'LUN', ''])].map(a => <option key={a} value={a}>{a || 'Other'}</option>)}</select></label>
      {tierSelect('inf', 'Infantry')}{tierSelect('lan', 'Lancer')}{tierSelect('mm', 'Marksman')}
      <label>Lab score<input type="number" min="0" inputMode="numeric" value={f.labScore} onChange={ev => set('labScore', ev.target.value)}/></label>
      <label>Lab rank<input type="number" min="1" inputMode="numeric" value={f.labRank} onChange={ev => set('labRank', ev.target.value)}/></label>
      <label>City Power<input type="number" min="0" inputMode="numeric" value={f.cityPower} onChange={ev => set('cityPower', ev.target.value)}/></label>
      <label>Norah first skill is level 5<select value={f.norah} onChange={ev => set('norah', ev.target.value)}><option value="yes">Yes</option><option value="no">No</option><option value="unknown">Not told</option></select></label>
      <label>Voice chat<select value={f.voice} onChange={ev => set('voice', ev.target.value)}><option value="yes">Yes</option><option value="no">No</option><option value="unknown">Not told</option></select></label>
      <label>Meat in backpack<input type="number" min="0" inputMode="numeric" value={f.meat} placeholder="Blank = not told, 0 = none" onChange={ev => set('meat', ev.target.value)}/></label>
      <label>Wood in backpack<input type="number" min="0" inputMode="numeric" value={f.wood} placeholder="Blank = not told, 0 = none" onChange={ev => set('wood', ev.target.value)}/></label>
      <label>Languages<input type="text" value={f.languages} onChange={ev => set('languages', ev.target.value)}/></label>
      <label>Preferred teammate (game ID)<input type="text" inputMode="numeric" value={f.preferred} onChange={ev => set('preferred', ev.target.value)}/></label>
    </div>
    <label className="f27-check"><input type="checkbox" checked={f.leader} onChange={ev => set('leader', ev.target.checked)}/>Can lead rallies</label>
    <fieldset style={{ border: 0, padding: 0, display: 'grid', gap: 8 }}><legend>Available times (UTC)</legend>
      <label className="f27-check"><input type="checkbox" checked={f.timesKnown} onChange={ev => set('timesKnown', ev.target.checked)}/>Times are confirmed</label>
      {f.timesKnown && f.windows.map((w, i) => <div key={i} className="f27-actions">
        <label>From<input type="time" step="900" value={w.from} onChange={ev => set('windows', f.windows.map((x, j) => j === i ? { ...x, from: ev.target.value } : x))}/></label>
        <label>To<input type="time" step="900" value={w.to} onChange={ev => set('windows', f.windows.map((x, j) => j === i ? { ...x, to: ev.target.value } : x))}/></label>
        <button type="button" className="f27-btn f27-quiet" style={{ alignSelf: 'end' }} onClick={() => set('windows', f.windows.filter((_, j) => j !== i))}>Remove window</button></div>)}
      {f.timesKnown && <button type="button" className="f27-btn" style={{ width: 'fit-content' }} onClick={() => set('windows', [...f.windows, { from: '12:00', to: '18:00' }])}>Add another window</button>}
      {!f.timesKnown && <small>Not confirmed counts as unknown, not as unavailable.</small>}
    </fieldset>
    {error && <p role="alert" className="f27-error">{error}</p>}
    <div className="f27-actions"><button type="submit" className="f27-btn f27-primary">{editing ? 'Save correction' : 'Add applicant'}</button><button type="button" className="f27-btn" onClick={onCancel}>Cancel</button></div>
  </form>
}

export function Registration() {
  const { plan, act, say, scores, mode, open, reading, setReading, derived, intent } = usePlan()
  const [form, setForm] = useState(null)
  const [query, setQuery] = useState('')
  const [onlyGaps, setOnlyGaps] = useState(false)
  const [importPreview, setImportPreview] = useState(null)
  const [adding, setAdding] = useState(intent === 'add')
  const file = useRef(null)
  const e = plan.event
  const visible = useMemo(() => plan.players.filter(p => (!query || (p.username + ' ' + p.id).toLowerCase().includes(query.toLowerCase())) && (!onlyGaps || missingDetails(p).length)), [plan.players, query, onlyGaps])
  const gaps = plan.players.filter(p => missingDetails(p).length).length
  const download = () => {
    const blob = new Blob([JSON.stringify(exportApplicants(plan), null, 2)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `frostdragon-applicants-${e.date}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const onFile = async ev => {
    const f = ev.target.files?.[0]; ev.target.value = ''
    if (!f) return
    setAdding(false)
    try {
      if (f.size > 2 * 1024 * 1024) throw new Error('Choose a file under 2 MB.')
      const parsed = parseApplicantFile(JSON.parse(await f.text()))
      if (!parsed.ok) return setImportPreview({ errors: parsed.errors })
      const pv = previewImport(plan.players, parsed.players)
      const changedIds = new Set(pv.changed.map(c => c.id))
      setImportPreview({ ...pv, warnings: parsed.warnings, name: f.name, changedPlayers: parsed.players.filter(x => changedIds.has(x.id)) })
    } catch (error) { setImportPreview({ errors: [error instanceof SyntaxError ? 'That file is not valid JSON.' : error.message] }) }
  }
  return <Page id="registration" mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading}
    primary={<button type="button" className="f27-btn f27-primary" aria-expanded={adding} onClick={() => setAdding(a => !a)}>Add applicants</button>}
    secondary={<><button type="button" className="f27-btn" onClick={download}>Export applicants (JSON)</button><input ref={file} type="file" accept=".json,application/json" hidden onChange={onFile} aria-label="Choose an applicants file"/></>}>
    {adding && <section className="f27-card f27-addpanel" aria-label="Add applicants"><h3>Add applicants</h3>
      <div className="f27-addopts">
        <button type="button" className="f27-addopt" onClick={() => { setAdding(false); setImportPreview(null); setForm({ editing: false, initial: blank(plan) }) }}><b>Enter an applicant</b><span>Add one person by hand.</span></button>
        <button type="button" className="f27-addopt" onClick={() => file.current?.click()}><b>Import file</b><span>Choose an applicant file (.json). You see a preview before anything changes.</span></button>
      </div></section>}
    <section className="f27-card"><div className="f27-stats"><div><b>{plan.players.length}</b><small>Applicants</small></div><div><b>{gaps}</b><small>With missing details</small></div><div><b>{plan.players.filter(p => p.availability == null).length}</b><small>Times not confirmed</small></div></div>
      <p><small>Public sign-up links need the shared service, which this isolated preview does not have. Use Add applicants to enter someone or import a file. Nothing leaves your browser.</small></p></section>
    {importPreview && <section className="f27-card" role="region" aria-label="Import preview">
      {importPreview.errors ? <><h3>This file cannot be imported</h3><ul style={{ paddingLeft: 18 }}>{importPreview.errors.slice(0, 6).map(m => <li key={m} className="f27-error">{m}</li>)}</ul><p><small>Nothing was changed.</small></p></>
        : <><h3>Import {importPreview.name}</h3><p>{importPreview.added.length} new · {importPreview.changed.length} changed · {importPreview.conflicts.length} blocked by locks</p>
          {importPreview.conflicts.length > 0 && <p className="f27-delta-down">Locked applicants will not change: {importPreview.conflicts.map(c => c.name).join(', ')}. Unlock them first.</p>}
          {importPreview.changed.slice(0, 8).map(c => <p key={c.id}><small>{c.name}: {c.fields.join(', ')}</small></p>)}
          <div className="f27-actions"><button type="button" className="f27-btn f27-primary" onClick={() => {
            act('importApplicants', { added: importPreview.added, changed: importPreview.changedPlayers ?? [] }) && say(`Imported ${importPreview.added.length} applicants.`, 'ok', true); setImportPreview(null) }}>Apply import</button>
            <button type="button" className="f27-btn" onClick={() => setImportPreview(null)}>Cancel</button></div></>}
    </section>}
    {form && <Form plan={plan} initial={form.initial} editing={form.editing} onCancel={() => setForm(null)} onSave={p => { if (act('upsertPlayer', p, { editing: form.editing })) { say(form.editing ? 'Correction saved. Their place in the plan is unchanged.' : 'Applicant added.'); setForm(null); return true } return false }}/>}
    <div className="f27-filters"><label>Search<input type="search" value={query} placeholder="Name or game ID" onChange={ev => setQuery(ev.target.value)}/></label>
      <label className="f27-check"><input type="checkbox" checked={onlyGaps} onChange={ev => setOnlyGaps(ev.target.checked)}/>Missing details only</label></div>
    <p role="status" className="f27-muted">{visible.length} shown</p>
    <div className="f27-list">{visible.map(p => <PlayerRow key={p.id} player={p} battle={e.battle} score={scores.get(p.id)} selected={false} onToggle={() => setForm({ editing: true, initial: fromPlayer(p) })}
      badge={missingDetails(p).length ? <Chip kind="warn">Missing: {missingDetails(p).join(', ')}</Chip> : null}/>)}</div>
  </Page>
}
