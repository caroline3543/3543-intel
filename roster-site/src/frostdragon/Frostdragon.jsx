import { useEffect, useMemo, useState } from 'react'
import { PlayerCard } from '../../../src/components/players/PlayerCard.jsx'
import { matchConcurrentNorahRallies } from './norahCoverage.js'
import { normalizeAvailability, battleHandovers } from './availability.js'
import { ALLIANCES, battleWindow, coverageRecommendations, deriveCoverage, emptyDraft, loadAllocationScenario, moveCandidate, saveRegistration, utcInput } from './draft.js'
import './frostdragon.css'

const STORAGE_KEY = 'caroline3573:frostdragon:local-draft:v1'
const workspaces = ['Registration', 'Allocation', 'Transfers', 'Intelligence', 'Battle']
const utcTime = value => new Date(value).toISOString().slice(11, 16) + ' UTC'
const displayName = player => player.username || player.alias || player.fid

function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (draft?.version === 1 && Array.isArray(draft.candidates)) return draft
  } catch {
    // Storage can be unavailable in restricted browser sessions.
  }
  return emptyDraft()
}

function Settings({ settings, onSave }) {
  const [form, setForm] = useState(settings)
  const edit = (field, value) => setForm(previous => ({ ...previous, [field]: value }))
  return <form className="command-card frost-panel" onSubmit={event => { event.preventDefault(); onSave(form) }}>
    <h3>Event settings</h3>
    <label>Primary alliance<select value={form.primary} onChange={event => setForm({
      ...form, primary: event.target.value, support: form.support.filter(tag => tag !== event.target.value),
    })}>{ALLIANCES.map(tag => <option key={tag}>{tag}</option>)}</select></label>
    <fieldset><legend>Supporting alliances</legend>{ALLIANCES.filter(tag => tag !== form.primary).map(tag =>
      <label className="frost-check" key={tag}><input type="checkbox" checked={form.support.includes(tag)}
        onChange={event => edit('support', event.target.checked ? [...form.support, tag] : form.support.filter(value => value !== tag))}/>{tag}</label>)}</fieldset>
    {[['signup', 'Sign-up deadline'], ['dispatch', 'Dispatch deadline'], ['start', 'Battle start'], ['end', 'Battle end']].map(([key, label]) =>
      <label key={key}>{label} · UTC<input type="datetime-local" value={form[key]} onChange={event => edit(key, event.target.value)}/></label>)}
    <label>Roster capacity per alliance<input type="number" min="1" step="1" value={form.capacity} onChange={event => edit('capacity', event.target.value)}/></label>
    <label>Minimum confirmed players per alliance<input type="number" min="0" step="1" value={form.minimum} onChange={event => edit('minimum', event.target.value)}/></label>
    <button className="command-button">Save settings</button>
  </form>
}

function Registration({ players, candidates, onSubmit }) {
  const [editing, setEditing] = useState(false)
  const [fid, setFid] = useState('')
  const [username, setUsername] = useState('')
  const [windows, setWindows] = useState([])
  const [norah, setNorah] = useState('unknown')
  function reset() {
    setEditing(false); setFid(''); setUsername(''); setWindows([]); setNorah('unknown')
  }
  function edit(candidate) {
    const inputTime = time => new Date(time).toISOString().slice(0, 16)
    setEditing(true)
    setFid(candidate.id)
    setUsername(candidate.username)
    setNorah(candidate.norahL5 == null ? 'unknown' : candidate.norahL5 ? 'yes' : 'no')
    setWindows((candidate.availability ?? []).map(({ start, end }) => ({
      start: inputTime(start), end: inputTime(end),
    })))
  }
  const match = !editing && players.find(player => String(player.fid) === fid.trim())
  return <form className="command-card frost-panel" onSubmit={event => {
    event.preventDefault()
    const availability = windows.length ? windows.map(window => ({
      start: utcInput(window.start), end: utcInput(window.end),
    })) : null
    if (onSubmit({ id: fid.trim(), username: match ? displayName(match) : username.trim(),
      availability, norahL5: norah === 'unknown' ? null : norah === 'yes' }, editing)) reset()
  }}>
    <h3>{editing ? 'Edit registration' : 'Registration responses'}</h3>
    <p>{candidates.length} candidates · {candidates.filter(candidate => candidate.availability === null).length} unconfirmed</p>
    <label>In-game player ID<input required inputMode="numeric" pattern="[1-9][0-9]{3,14}" readOnly={editing} value={fid} onChange={event => setFid(event.target.value)}/></label>
    {match ? <p>Found {displayName(match)} · {match.allianceTag || 'Alliance unknown'}</p> :
      <label>In-game username<input required maxLength="64" value={username} onChange={event => setUsername(event.target.value)}/></label>}
    <label>Norah first expedition skill Level 5<select value={norah} onChange={event => setNorah(event.target.value)}>
      <option value="unknown">Unknown</option><option value="yes">Yes</option><option value="no">No</option>
    </select></label>
    {windows.map((window, index) => <fieldset key={index}><legend>Availability window {index + 1} · UTC</legend>
      {['start', 'end'].map(field => <label key={field}>{field === 'start' ? 'From' : 'Until'}<input required type="datetime-local"
        value={window[field]} onChange={event => setWindows(windows.map((row, position) => position === index ? { ...row, [field]: event.target.value } : row))}/></label>)}
      <button className="command-button" type="button" onClick={() => setWindows(windows.filter((_, position) => position !== index))}>Remove window</button>
    </fieldset>)}
    <div className="command-actions"><button className="command-button" type="button" onClick={() => setWindows([...windows, { start: '', end: '' }])}>Add availability window</button>
      <button className="command-button">{editing ? 'Save registration' : 'Add candidate'}</button>
      {editing && <button className="command-button" type="button" onClick={reset}>Cancel edit</button>}</div>
    {!editing && candidates.length > 0 && <details><summary>Manage registrations</summary>
      {candidates.map(candidate => <div className="frost-option" key={candidate.id}>
        <strong>{candidate.username}</strong>
        <small>{candidate.alliance || 'Unallocated'} · {candidate.availability?.length || 'No'} confirmed windows</small>
        <button className="command-button" type="button" onClick={() => edit(candidate)}>Edit {candidate.username}</button>
      </div>)}
    </details>}
  </form>
}

function CoverageCurve({ coverage }) {
  const max = Math.max(1, ...coverage.flatMap(row => row.intervals.map(slot => slot.confirmed)))
  const slotCount = coverage[0].intervals.length
  const x = index => 32 + index * 440 / slotCount
  const y = count => 118 - count * 94 / max
  return <figure className="frost-curve">
    <figcaption>Confirmed players by battle interval · UTC</figcaption>
    <svg viewBox="0 0 500 145" role="img" aria-label="Step chart of confirmed player counts. Exact values are listed below.">
      <path d="M32 24V118H472" fill="none" stroke="currentColor" opacity=".4"/>
      <text x="8" y="30">{max}</text><text x="8" y="122">0</text>
      {coverage.map((row, index) => {
        const path = row.intervals.map((slot, position) =>
          (position === 0 ? 'M' + x(position) + ' ' : 'V') + y(slot.confirmed) + 'H' + x(position + 1)).join('')
        return <path key={row.alliance} d={path} fill="none" stroke={index === 0 ? 'var(--command-gold)' : 'var(--command-muted)'}
          strokeDasharray={index ? (index * 3) + ' ' + (index * 2) : undefined} strokeWidth="3"/>
      })}
      <text x="32" y="139">{utcTime(coverage[0].intervals[0].start)}</text>
      <text x="472" y="139" textAnchor="end">{utcTime(coverage[0].intervals.at(-1).end)}</text>
    </svg>
    <small>{coverage.map((row, index) => row.alliance + (index ? ' (dashed)' : ' (solid)')).join(' · ')}</small>
  </figure>
}

function Scenarios({ draft, onSave, onLoad }) {
  const [name, setName] = useState('')
  const scenarios = draft.scenarios ?? []
  return <section className="command-card frost-panel">
    <h3>Allocation scenarios</h3>
    <form className="command-actions" onSubmit={event => {
      event.preventDefault()
      if (!name.trim() || scenarios.some(item => item.name.toLowerCase() === name.trim().toLowerCase())) return
      const { settings, candidates } = draft
      onSave({ ...draft, scenarios: [...scenarios, { name: name.trim(), settings, candidates }] })
      setName('')
    }}>
      <label>Scenario name<input value={name} maxLength="60" required onChange={event => setName(event.target.value)}/></label>
      <button className="command-button">Save scenario</button>
    </form>
    {scenarios.map(scenario => <div key={scenario.name} className="frost-option">
      <strong>{scenario.name}</strong>
      <small>At save time · {deriveCoverage(scenario).map(row => row.alliance + ' · ' + row.minimum + ' minimum confirmed').join(' | ') || 'No battle window configured'}</small>
      <button className="command-button" onClick={() => onLoad(scenario)}>Apply draft assignments</button>
    </div>)}
  </section>
}

function BattleReadiness({ draft, onSave }) {
  const battle = battleWindow(draft.settings)
  const groups = draft.rallies ?? []
  const [time, setTime] = useState('')
  const start = utcInput(time)
  const interval = battle && start >= battle.start && start + 1800000 <= battle.end ? { start, end: start + 1800000 } : null
  const assigned = draft.candidates.filter(candidate => candidate.alliance)
  const players = battle ? assigned.map(candidate => ({ ...candidate, battleAlliance: candidate.alliance,
    availability: normalizeAvailability(candidate.availability, battle) })) : []
  const active = interval ? groups.filter(group => assigned.some(candidate => candidate.id === group.leaderId && candidate.alliance === group.battleAlliance) && utcInput(group.start) <= interval.start
    && utcInput(group.end) >= interval.end) : []
  const ready = interval ? matchConcurrentNorahRallies(active, players, interval) : null
  const saveGroups = rallies => onSave({ ...draft, rallies })
  return <section className="command-card frost-panel">
    <h3>Rally readiness</h3>
    <label>Evaluate 30 minutes from · UTC<input type="datetime-local" value={time} onChange={event => setTime(event.target.value)}/></label>
    {ready && <p>{active.length} concurrent rallies · {ready.shortage} confirmed joiners short · {ready.uncertainties.length} unconfirmed pairings</p>}
    {groups.map((group, index) => {
      const alliancePlayers = assigned.filter(candidate => candidate.alliance === group.battleAlliance)
      const match = ready?.rallies.find(row => row.rallyId === group.id)
      const edit = patch => saveGroups(groups.map(row => row === group ? { ...row, ...patch } : row))
      return <fieldset className="frost-panel" key={group.id}>
        <legend>Rally group {index + 1}</legend>
        <label>Alliance<select value={group.battleAlliance} onChange={event => edit({ battleAlliance: event.target.value, pool: [], leaderId: '' })}>
          {[draft.settings.primary, ...draft.settings.support].map(tag => <option key={tag}>{tag}</option>)}
        </select></label>
        <label>Rally leader<select value={group.leaderId} onChange={event => edit({ leaderId: event.target.value })}>
          <option value="">Choose an assigned player</option>{alliancePlayers.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.username}</option>)}
        </select></label>
        {['start', 'end'].map(field => <label key={field}>{field === 'start' ? 'Rally start' : 'Rally end'} · UTC
          <input type="datetime-local" value={group[field]} onChange={event => edit({ [field]: event.target.value })}/></label>)}
        <details><summary>Joiner pool and compatibility</summary>
          {alliancePlayers.filter(candidate => candidate.id !== group.leaderId).map(candidate => <label key={candidate.id}>{candidate.username}
            <select value={group.pool.find(entry => entry.playerId === candidate.id)?.compatibility || ''} onChange={event => {
              const pool = group.pool.filter(entry => entry.playerId !== candidate.id)
              if (event.target.value) pool.push({ playerId: candidate.id, compatibility: event.target.value })
              edit({ pool })
            }}><option value="">Outside this pool</option><option value="unknown">Proximity and timing unconfirmed</option>
              <option value="confirmed">Proximity and timing confirmed</option></select></label>)}
        </details>
        {match && <p>{match.shortage} short · {match.joinerIds.map(id => assigned.find(candidate => candidate.id === id)?.username).join(', ') || 'No confirmed joiners'}</p>}
        <button className="command-button" type="button" onClick={() => saveGroups(groups.filter(row => row !== group))}>Remove rally group</button>
      </fieldset>
    })}
    <button className="command-button" type="button" onClick={() => saveGroups([...groups, {
      id: crypto.randomUUID(), battleAlliance: draft.settings.primary, leaderId: '', start: '', end: '', pool: [],
    }])}>Add rally group</button>
  </section>
}

export function Frostdragon({ players, onBack, backLabel = 'Events' }) {
  const [draft, setDraft] = useState(readDraft)
  const [tab, setTab] = useState('Home')
  const [team, setTeam] = useState(null)
  const [selected, setSelected] = useState(null)
  const [previous, setPrevious] = useState(null)
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [review, setReview] = useState(null)
  const [detailed, setDetailed] = useState(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const coverage = useMemo(() => deriveCoverage(draft), [draft])
  const playerIndex = useMemo(() => new Map(players.filter(player => player.fid).map(player => [String(player.fid), player])), [players])
  const { settings, candidates } = draft
  const alliances = [settings.primary, ...settings.support]
  const activeTeam = team ?? settings.primary
  const battle = battleWindow(settings)
  const pendingDeadline = [['Sign-up', settings.signup], ['Dispatch', settings.dispatch], ['Battle', settings.start]]
    .map(([label, value]) => ({ label, time: utcInput(value) })).filter(deadline => deadline.time > now)
    .sort((a, b) => a.time - b.time)[0]
  const shortages = settings.minimum === '' ? [] : coverage.flatMap(row => {
    const weakest = row.intervals.find(slot => slot.confirmed === row.minimum)
    return row.minimum < Number(settings.minimum) ? [{ ...weakest, alliance: row.alliance }] : []
  })
  function save(next) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      setNotice('Could not save the draft on this device. Changes are available for this session.')
      setDraft(next)
      return
    }
    setDraft(next)
    setNotice('Draft saved on this device.')
  }
  function move(destination, partnerId) {
    try {
      const next = moveCandidate(draft, selected, destination, partnerId)
      setPrevious(draft)
      save(next)
      setSelected(null)
    } catch (error) {
      setNotice(error.message)
    }
  }
  function submitRegistration(candidate, editing) {
    try {
      const next = saveRegistration(draft, candidate, editing)
      setPrevious(null)
      save(next)
      return true
    } catch (error) {
      setNotice(error.message)
      return false
    }
  }
  function loadScenario(scenario) {
    try {
      const next = loadAllocationScenario(draft, scenario)
      setPrevious(draft)
      setSelected(null)
      setTeam(null)
      setReview(null)
      save(next)
    } catch (error) {
      setNotice(error.message)
    }
  }
  const activePlayer = candidates.find(candidate => candidate.id === selected)
  const options = useMemo(() => review ? coverageRecommendations(draft, review, review.alliance) : [], [draft, review])

  return <section className="command-centre frostdragon" aria-label="Frostdragon Tyrant">
    <div className="command-heading"><button className="events-secondary" onClick={onBack}>‹ {backLabel}</button>
      <button className="events-secondary" onClick={() => setTab('Settings')}>Settings</button></div>
    <header><h2>Frostdragon Tyrant</h2><small>State 3573 · Draft planning</small></header>
    <nav className="command-actions frost-tabs" aria-label="Frostdragon workspaces">
      {['Home', ...workspaces].map(view => <button className="command-button" key={view} aria-pressed={tab === view} onClick={() => setTab(view)}>{view}</button>)}
    </nav>
    {notice && <p role="status">{notice}</p>}
    {tab === 'Settings' && <Settings settings={settings} onSave={next => {
      if ((next.start || next.end) && !battleWindow(next)) return setNotice('Enter a valid battle start and end within 24 hours.')
      if (candidates.some(candidate => candidate.alliance && ![next.primary, ...next.support].includes(candidate.alliance))) return setNotice('Move allocated candidates before removing their alliance.')
      if (next.capacity && alliances.some(tag => candidates.filter(candidate => candidate.alliance === tag).length > Number(next.capacity))) return setNotice('Capacity is below an existing roster size.')
      setPrevious(null); save({ ...draft, settings: next }); setTab('Home')
    }}/>}
    {tab === 'Home' && <>
      <section className="command-card frost-panel"><h3>Next deadline</h3>
        {pendingDeadline ? <><strong>{pendingDeadline.label} · {new Date(pendingDeadline.time).toISOString().slice(0, 10)} {utcTime(pendingDeadline.time)}</strong>
          <small>{new Date(pendingDeadline.time).toLocaleString()} local · {Math.ceil((pendingDeadline.time - now) / 60000)} minutes remaining</small></> :
          <p>No upcoming deadline configured.</p>}</section>
      <section className="command-card frost-panel"><h3>Alliance readiness</h3>
        <p>{candidates.length} registered · {candidates.filter(row => row.alliance).length} allocated</p>
        {alliances.map(tag => <button className="command-button" key={tag} onClick={() => { setTeam(tag); setTab('Allocation') }}>
          {tag} · {tag === settings.primary ? 'Primary' : 'Support'} · {candidates.filter(candidate => candidate.alliance === tag).length}{settings.capacity ? '/' + settings.capacity : ''}</button>)}</section>
    </>}
    {tab === 'Registration' && <Registration players={players} candidates={candidates} onSubmit={submitRegistration}/>}
    {(tab === 'Home' || tab === 'Allocation') && shortages.length > 0 && <section className="command-card frost-panel"><h3>Needs attention</h3>
      {shortages.map(slot => <button className="command-button" key={slot.alliance} onClick={() => { setTeam(slot.alliance); setReview(slot); setTab('Allocation') }}>
        {slot.alliance} · {Number(settings.minimum) - slot.confirmed} short at {utcTime(slot.start)}</button>)}</section>}
    {tab === 'Allocation' && <>
      {review && <section className="command-card frost-panel">
        <div className="command-heading"><h3>{review.alliance} coverage at {utcTime(review.start)}</h3>
          <button className="command-button" onClick={() => setReview(null)}>Close</button></div>
        <small>Draft options based on availability, roster capacity and locks.</small>
        {options.map(option => <div key={option.candidate.id + ':' + (option.exchange?.id || '')} className="frost-option">
          <strong>{option.candidate.username}{option.exchange ? ' ⇄ ' + option.exchange.username : ' → ' + review.alliance}</strong>
          <p>Confirmed at {utcTime(review.start)} · {option.before} → {option.after}</p>
          <small>{option.impacts.map(impact => impact.alliance + ' minimum ' + impact.before + ' → ' + impact.after).join(' · ')}</small>
          <button className="command-button" onClick={() => {
            setPrevious(draft); save(option.plan); setReview(null); setSelected(null)
          }}>Apply to draft</button>
        </div>)}
        {!options.length && <p>No feasible move or swap found for this interval.</p>}
      </section>}
      {coverage.length > 0 && <section className="command-card frost-panel"><details><summary>Battle coverage</summary><CoverageCurve coverage={coverage}/>
        {coverage.map(row => <section key={row.alliance} className="frost-panel"><h3>{row.alliance} · {row.minimum} minimum confirmed</h3>
          <table><thead><tr><th scope="col">Interval start</th><th scope="col">Confirmed</th><th scope="col">Unknown</th></tr></thead><tbody>
            {row.intervals.map(slot => <tr key={slot.start}><td>{utcTime(slot.start)}</td><td>{slot.confirmed}</td><td>{slot.unknown}</td></tr>)}</tbody></table>
          <h3>Battle handovers</h3>
          {battleHandovers(row.roster.map(candidate => ({ ...candidate, name: candidate.username })), battle).map(handover =>
            <p key={handover.time}>{utcTime(handover.time)} · {handover.arriving.length} arriving · {handover.leaving.length} leaving<br/>
              {[...handover.arriving.map(player => '+' + player.name), ...handover.leaving.map(player => '−' + player.name)].join(', ')}</p>)}
        </section>)}</details></section>}
      <nav className="command-actions frost-tabs" aria-label="Roster">{[...alliances, ''].map(tag =>
        <button key={tag} className="command-button" aria-pressed={activeTeam === tag} onClick={() => setTeam(tag)}>{tag || 'Unallocated'}</button>)}</nav>
      <div className="command-heading"><h3>{activeTeam ? activeTeam + ' roster' : 'Unallocated'}</h3>
        <button className="command-button" onClick={() => setDetailed(!detailed)}>{detailed ? 'Compact' : 'Detailed'}</button></div>
      <label>Search candidates<input type="search" value={search} onChange={event => setSearch(event.target.value)}/></label>
      {previous && !activePlayer && <button className="command-button" onClick={() => { save(previous); setPrevious(null) }}>Undo</button>}
      {activePlayer && <section className="command-card frost-panel frost-selection"><strong>{activePlayer.username} selected</strong>
        <small>Choose a destination or select a candidate to swap.</small>
        <div className="command-actions">{[...alliances, ''].filter(tag => tag !== activePlayer.alliance).map(tag =>
          <button className="command-button" key={tag} onClick={() => move(tag)}>{tag || 'Move to pool'}</button>)}
          <button className="command-button" onClick={() => setSelected(null)}>Cancel</button></div></section>}
      {candidates.filter(candidate => candidate.alliance === activeTeam && candidate.username.toLowerCase().includes(search.toLowerCase())).map(candidate => {
        const player = playerIndex.get(candidate.id) ?? candidate
        const lab = player.providerRankings?.labyrinth
        return <PlayerCard key={candidate.id} player={player} allocationMode isSelected={selected === candidate.id}
          sortDetail={{ label: 'Lab', value: lab?.rank ? '#' + lab.rank : 'rank unknown' }}
          onClick={() => selected && selected !== candidate.id ? move(undefined, candidate.id) : setSelected(selected ? null : candidate.id)}
          detail={<div className="frost-player-detail"><small>{candidate.availability === null ? 'Availability not confirmed' :
            candidate.availability.map(window => utcTime(window.start) + '–' + utcTime(window.end)).join(', ')}</small>
            {detailed && lab?.score != null && <small>Lab score {Number(lab.score).toLocaleString()}</small>}
            <button className="command-button" aria-pressed={candidate.locked} onClick={() => {
              setPrevious(null)
              save({ ...draft, candidates: candidates.map(row => row === candidate ? { ...row, locked: !row.locked } : row) })
            }}>{candidate.locked ? 'Unlock assignment' : 'Lock assignment'}</button></div>}/>
      })}
    </>}
    {tab === 'Allocation' && <Scenarios draft={draft} onSave={next => { setPrevious(null); save(next) }} onLoad={loadScenario}/> }
    {tab === 'Battle' && <BattleReadiness draft={draft} onSave={next => { setPrevious(null); save(next) }}/> }
    {['Transfers', 'Intelligence'].includes(tab) && <p className="command-empty">This workspace is unavailable in the current draft build.</p>}
  </section>
}
