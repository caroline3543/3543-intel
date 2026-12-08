import { useMemo, useRef, useState } from 'react'
import { usePlan } from '../context.js'
import { Chip, DropZone, Page, PlayerRow, SelectionTray, useMover, useWide, fixed1 } from '../ui.jsx'
import { Alliances } from './Alliances.jsx'
import { suggestTeams, applyTeamSuggestion } from '../suggest.js'

const TEAM_CLASS = i => `f27-team-${i % 4}`

export function Teams({ stage }) {
  const { plan, act, actFn, say, derived, analysis, scores, mode, open, reading, setReading } = usePlan()
  const wide = useWide()
  const [view, setView] = useState('teams')
  const [collapsed, setCollapsed] = useState({})
  const [attention, setAttention] = useState(false)
  const [dedicated, setDedicated] = useState(1)
  const refs = useRef({})
  const e = plan.event
  const byId = derived.byId
  const leaders = Object.keys(plan.teams).sort((a, b) => byId.get(a).username.localeCompare(byId.get(b).username))
  const mover = useMover((ids, dest) => {
    if (dest.kind === 'pool') return act('unallocate', ids)
    if (dest.kind === 'shared') return act('moveToShared', { ids, alliance: dest.alliance })
    return act('moveToTeam', { ids, leaderId: dest.leaderId, role: dest.role })
  })
  const needs = new Set(analysis.exceptions.filter(x => !x.acknowledged && x.leaderId).map(x => x.leaderId))
  for (const x of analysis.exceptions) if (!x.acknowledged && x.key.startsWith('short-team:')) needs.add(x.key.split(':')[1])
  const shown = attention ? leaders.filter(id => needs.has(id)) : leaders
  const unplacedReserves = derived.unusedReserves.map(id => byId.get(id))
  const [showPool, setShowPool] = useState(false)
  const unallocated = derived.unallocated.map(id => byId.get(id))
  const sharedBy = alliance => Object.entries(plan.shared).filter(([, a]) => a === alliance).map(([id]) => byId.get(id))
  const destinations = useMemo(() => [
    { value: 'pool', label: 'Unallocated' },
    ...leaders.flatMap(id => [{ value: `j:${id}`, label: `${byId.get(id).username} · joiner` }, { value: `d:${id}`, label: `${byId.get(id).username} · replacement` }]),
    ...[...e.alliances, ''].map(a => ({ value: `s:${a}`, label: `Shared pool · ${a || 'alliance later'}` })),
  ], [leaders, e.alliances])
  const sheetDestinations = useMemo(() => [
    ...leaders.flatMap(id => { const tm = plan.teams[id]; const n = byId.get(id).username; return [
      { group: `${n}'s team${tm.alliance ? ` · ${tm.alliance}` : ''}`, label: 'Regular joiners', hint: `${tm.joiners.length} now`, dest: { leaderId: id, role: 'joiner' } },
      { group: `${n}'s team${tm.alliance ? ` · ${tm.alliance}` : ''}`, label: 'Dedicated replacements', hint: `${tm.dedicated.length} now · move with the team`, dest: { leaderId: id, role: 'dedicated' } }] }),
    ...[...e.alliances, ''].map(a => ({ group: 'Shared support (stays in its alliance)', label: a || 'Alliance not set yet', dest: { kind: 'shared', alliance: a || null } })),
    { group: 'Not placed', label: 'Unallocated pool', dest: { kind: 'pool' } },
  ], [leaders, e.alliances, plan.teams, byId])
  const route = (id, value) => {
    const [k, rest] = value === 'pool' ? ['pool', ''] : [value[0], value.slice(2)]
    mover.setSelected(s => s.filter(x => x !== id))
    if (k === 'pool') return act('unallocate', [id])
    if (k === 's') return act('moveToShared', { ids: [id], alliance: rest || null })
    return act('moveToTeam', { ids: [id], leaderId: rest, role: k === 'd' ? 'dedicated' : 'joiner' })
  }
  const card = (p, current) => <PlayerRow key={p.id} player={p} battle={e.battle} score={scores.get(p.id)} selected={mover.selected.includes(p.id)} onToggle={() => mover.toggle(p.id)} rowProps={mover.rowProps(p.id)}
    locked={plan.locks.players.includes(p.id)} onLock={() => act('setLock', 'players', p.id, !plan.locks.players.includes(p.id))}>
    <label>Move to<select value="" aria-label={`Move ${p.username} to`} onChange={ev => ev.target.value && route(p.id, ev.target.value)}><option value="">Choose…</option>{destinations.filter(d => d.value !== current).map(d => <option key={d.value} value={d.value}>{d.label}</option>)}</select></label>
  </PlayerRow>

  const suggest = () => {
    const s = suggestTeams(plan, { dedicatedPerTeam: dedicated })
    if (s.notes.length) return say(s.notes[0], 'error')
    actFn(p => applyTeamSuggestion(p, s), 'Teams suggested. Locked players stayed where they were.')
  }
  const unplacedTeams = leaders.filter(id => !plan.teams[id].alliance)
  const teamsDone = stage.criteria.slice(0, 2).every(c => c.met)
  const primary = !leaders.length
    ? <button type="button" className="f27-btn f27-primary" onClick={() => open('selection')}>Choose rally leaders first →</button>
    : !teamsDone
      ? <button type="button" className="f27-btn f27-primary" onClick={suggest}>Suggest teams</button>
      : unplacedTeams.length
        ? <button type="button" className="f27-btn f27-primary" onClick={() => setView('alliances')}>Place {unplacedTeams.length} {unplacedTeams.length === 1 ? 'team' : 'teams'} in alliances →</button>
        : <button type="button" className="f27-btn f27-primary" onClick={() => open('readiness')}>Next: Check readiness →</button>
  const secondary = leaders.length && teamsDone ? <button type="button" className="f27-btn" onClick={suggest}>Suggest teams again</button> : null

  const total = derived.unallocated.length
  return <Page id="teams" stageNumber={3} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={primary} secondary={secondary} criteria={stage.criteria}>
    <div className="f27-seg" role="group" aria-label="Teams and allocation view">
      <button type="button" aria-pressed={view === 'teams'} onClick={() => setView('teams')}>Teams</button>
      <button type="button" aria-pressed={view === 'alliances'} onClick={() => setView('alliances')}>Alliances {unplacedTeams.length > 0 ? `· ${unplacedTeams.length} to place` : ''}</button>
    </div>
    {view === 'alliances' && <Alliances stage={stage} embedded/>}
    <div hidden={view !== 'teams'}>
    <div className="f27-filters">
      <label>Jump to team<select value="" aria-label="Jump to team" onChange={ev => { const el = refs.current[ev.target.value]; if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.focus?.() } }}><option value="">Choose a team…</option>{leaders.map(id => <option key={id} value={id}>{byId.get(id).username}</option>)}</select></label>
      <label className="f27-check"><input type="checkbox" checked={attention} onChange={ev => setAttention(ev.target.checked)}/>Needs attention ({needs.size})</label>
      <label>Replacements per team<select value={dedicated} onChange={ev => setDedicated(Number(ev.target.value))}>{[0, 1, 2, 3].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <button type="button" className="f27-btn" onClick={() => setCollapsed(Object.fromEntries(leaders.map(id => [id, true])))}>Collapse all</button>
      <button type="button" className="f27-btn" onClick={() => setCollapsed({})}>Expand all</button>
    </div>
    <p role="status"><b>{plan.selection.participants.length - total - 0}</b> of {plan.selection.participants.length} selected players are on a team or in a pool{total ? ` · ${total} still to place` : ''}.</p>

    <div className="f27-three">
      <div className="f27-list" style={{ alignContent: 'start' }}>
        <DropZone id="pool" over={mover.over} props={mover.zoneProps('pool', { kind: 'pool' })} title="Unallocated" count={unallocated.length} empty="Everyone selected is on a team.">
          {unallocated.length ? <div className="f27-list">{(showPool ? unallocated : unallocated.slice(0, 12)).map(p => card(p, 'pool'))}
            {unallocated.length > 12 && <button type="button" className="f27-btn f27-quiet" onClick={() => setShowPool(v => !v)}>{showPool ? 'Show fewer' : `Show ${unallocated.length - 12} more`}</button>}</div> : null}</DropZone>
        {unplacedReserves.length > 0 && <DropZone id="reserves" over={mover.over} props={mover.zoneProps('reserves', { kind: 'pool' })} title="Reserves not yet used" count={unplacedReserves.length}>
          <div className="f27-list">{unplacedReserves.map(p => card(p, 'pool'))}</div></DropZone>}
        {[...e.alliances, ''].map(a => <DropZone key={a || 'later'} id={`shared:${a}`} over={mover.over} props={mover.zoneProps(`shared:${a}`, { kind: 'shared', alliance: a || null })} title={`Shared support · ${a || 'alliance not set'}`} count={sharedBy(a || null).length} empty={a ? 'Stays in this alliance when teams move.' : null}>
          {sharedBy(a || null).length ? <div className="f27-list">{sharedBy(a || null).map(p => card(p, `s:${a}`))}</div> : null}</DropZone>)}
      </div>

      <div className="f27-list">
        {shown.map((leaderId, i) => {
          const stat = derived.teamStats[leaderId]
          const t = plan.teams[leaderId]
          const leader = byId.get(leaderId)
          const objectives = plan.objectives.filter(o => { const l = plan.leaders[o.id]; return l && (l.primary === leaderId || l.handovers.some(h => h.leaderId === leaderId) || l.flexible.includes(leaderId)) }).map(o => o.name)
          const closed = collapsed[leaderId] ?? (!wide && shown.length > 6 && i >= 3)
          return <section key={leaderId} ref={el => { refs.current[leaderId] = el }} tabIndex={-1} className={`f27-card f27-team ${TEAM_CLASS(leaders.indexOf(leaderId))}`} aria-label={`${leader.username}'s team`}>
            <header className="f27-actions" style={{ justifyContent: 'space-between' }}>
              <div><h3>{leader.username}'s team {needs.has(leaderId) && <Chip kind="warn">Needs attention</Chip>}</h3><small>{objectives.join(', ')}</small>
                <label className="f27-assign">Fights in<select value={t.alliance ?? ''} aria-label={`Alliance for ${leader.username}'s team`} onChange={ev => ev.target.value && act('setTeamAlliance', leaderId, ev.target.value)}>
                  {!t.alliance && <option value="">Choose an alliance…</option>}{e.alliances.map(a => <option key={a} value={a}>{a}</option>)}</select></label></div>
              <button type="button" className="f27-btn" aria-expanded={!closed} onClick={() => setCollapsed(c => ({ ...c, [leaderId]: !c[leaderId] }))}>{closed ? 'Show team' : 'Collapse'}</button>
            </header>
            <div className="f27-card-line" aria-label="Team totals">
              <span className="f27-ttp"><b>{fixed1(stat.tier.total)}</b><small>Team Tier Troop Power{stat.tier.unknown ? ` · ${stat.tier.unknown} unscored` : ''}</small></span>
              <Chip>{stat.regularCount + 1} regular</Chip><Chip>{stat.dedicatedCount} dedicated</Chip>
              <Chip kind={stat.norah >= e.norahPerRally ? 'ok' : 'warn'}>{stat.norah} Norah L5</Chip>
              <Chip title="Players with Helios troops">Helios INF {stat.helios.INF} · LAN {stat.helios.LAN} · MM {stat.helios.MM}</Chip>
              <Chip title="Broad development proxy; unique members only">City {(stat.cityPower / 1e9).toFixed(1)}B</Chip>
            </div>
            {!closed && <>
              <PlayerRow player={leader} battle={e.battle} score={scores.get(leaderId)} selected={false} onToggle={() => {}} badge={<Chip kind="info">Leader</Chip>}/>
              <DropZone id={`${leaderId}:joiner`} over={mover.over} props={mover.zoneProps(`${leaderId}:joiner`, { leaderId, role: 'joiner' })} title="Regular joiners" count={t.joiners.length} empty="Drop players here, or select them and use the bar below."
                actions={mover.selected.length > 0 && <button type="button" className="f27-btn" onClick={() => mover.moveSelected({ leaderId, role: 'joiner' })}>Move selected here</button>}>
                {t.joiners.length ? <div className="f27-list">{t.joiners.map(id => card(byId.get(id), `j:${leaderId}`))}</div> : null}</DropZone>
              <DropZone id={`${leaderId}:dedicated`} over={mover.over} props={mover.zoneProps(`${leaderId}:dedicated`, { leaderId, role: 'dedicated' })} title="Dedicated replacements" count={t.dedicated.length} empty="Reserved for this team. They move with it."
                actions={mover.selected.length > 0 && <button type="button" className="f27-btn" onClick={() => mover.moveSelected({ leaderId, role: 'dedicated' })}>Move selected as replacement</button>}>
                {t.dedicated.length ? <div className="f27-list">{t.dedicated.map(id => card(byId.get(id), `d:${leaderId}`))}</div> : null}</DropZone>
            </>}
          </section>
        })}
        {!shown.length && <p className="f27-empty">{attention ? 'No team needs attention.' : 'No teams yet. Choose rally leaders on the Registration step.'}</p>}
      </div>
    </div>
    </div>
    <SelectionTray selected={mover.selected} names={mover.selected.map(id => byId.get(id)?.username)} onClear={mover.clear}
      destinations={sheetDestinations.map(d => d.dest.role === 'joiner' && mover.selected.some(id => plan.selection.reserves.includes(id)) ? { ...d, disabled: true, hint: 'Reserves can only be replacements, not regular joiners' } : d)} onPick={d => mover.moveSelected(d)} moveTitle="Move to a team…">
      <button type="button" className="f27-btn" onClick={() => mover.moveSelected({ kind: 'pool' })}>Unallocate</button>
    </SelectionTray>
  </Page>
}
