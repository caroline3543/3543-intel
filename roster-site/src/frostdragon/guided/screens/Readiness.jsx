import { useState } from 'react'
import { usePlan } from '../context.js'
import { Bar, Chip, Page } from '../ui.jsx'
import { norahRepairs } from '../readiness.js'
import { applyAllianceSuggestion, suggestAlliances } from '../alliances.js'
import { clock, clockRange } from '../time.js'
import { fixed1 } from '../ui.jsx'

function Repairs({ exception, plan, act, actFn, say, reduce, onDone }) {
  const [list] = useState(() => norahRepairs(plan, exception, (p, id, leaderId) => reduce(p, { type: 'moveToTeam', args: [{ ids: [id], leaderId, role: 'dedicated' }] })))
  if (!list.length) return <p className="f27-muted" role="status">No eligible player can fix this without creating a blocking problem. Add a reserve with Norah L5 who is free then, or accept the risk.</p>
  return <div className="f27-list" role="list" aria-label="Replacement candidates">
    {list.map(r => <div key={r.player.id} className="f27-impact" role="listitem">
      <div className="f27-card-line"><b>{r.player.username}</b><span className="f27-ttp"><b>{r.player.tierScore == null ? '—' : fixed1(r.player.tierScore)}</b><small>Tier Troop Power</small></span>
        <Chip>INF {r.player.troops.infantry} · LAN {r.player.troops.lancer} · MM {r.player.troops.marksman}</Chip></div>
      <small>Now: {r.source}. Fixes the shortage ({exception.shortage} → {r.shortageAfter}).{r.needsTransfer ? ` Home alliance ${r.player.homeAlliance}: needs a transfer.` : ' Already in the right alliance.'}</small>
      {r.donorImpact.length ? <small className="f27-delta-down">Takes cover from elsewhere: {r.donorImpact.join('; ')}</small> : <small className="f27-delta-up">No new problems appear.</small>}
      <div><button type="button" className="f27-btn" onClick={() => { if (act('moveToTeam', { ids: [r.player.id], leaderId: exception.leaderId, role: 'dedicated' })) { say(`${r.player.username} added as a dedicated replacement.`, 'ok', true); onDone() } }}>Add as dedicated replacement</button></div>
    </div>)}
  </div>
}

const STAGE_WORD = { objectives: 'leadership', alliances: 'allocation', selection: 'participants', strategy: 'strategy' }

// Identical blocking errors (for example nine unplaced teams) collapse into one card with the full list one tap away.
function GroupCard({ items, ctx }) {
  const x = items[0]
  return <article className="f27-exception" data-sev={x.severity}>
    <span className="f27-sev">Blocking error · {items.length} issues</span>
    <h4>{items.length} {x.key.startsWith('unplaced:') ? 'teams are not in an alliance' : 'similar problems'}</h4>
    <p><b>Why it matters:</b> {x.why}</p>
    <p><b>What to do:</b> {x.action}</p>
    <details className="f27-disc"><summary>Show all {items.length}</summary><ul>{items.map(i => <li key={i.key}>{i.title}</li>)}</ul></details>
    <div className="f27-actions">{x.key.startsWith('unplaced:') && <button type="button" className="f27-btn f27-primary" onClick={() => ctx.actFn(p => applyAllianceSuggestion(p, suggestAlliances(p, p.strategy)), 'Teams placed automatically. Undo restores the previous arrangement.')}>Place all {items.length} automatically</button>}
      <button type="button" className="f27-btn" onClick={() => ctx.open(x.stage)}>Open {STAGE_WORD[x.stage] ?? x.stage}</button></div>
  </article>
}
function groupErrors(list) {
  const by = new Map()
  for (const x of list) if (x.severity === 'error' && !x.ackable && !x.acknowledged) { const k = `${x.stage}|${x.why}`; by.set(k, [...(by.get(k) ?? []), x]) }
  const grouped = new Set(); const out = []
  for (const x of list) {
    const k = `${x.stage}|${x.why}`; const g = by.get(k)
    if (g && g.length >= 3 && g.includes(x)) { if (!grouped.has(k)) { grouped.add(k); out.push({ group: g }) } } else out.push({ one: x })
  }
  return out
}

function ExceptionCard({ x, ctx }) {
  const { plan, act, say, open } = ctx
  const [mode, setMode] = useState(null)
  const [reason, setReason] = useState('')
  const label = { error: 'Blocking error', warning: 'Warning', verify: 'Needs checking', info: 'For information' }[x.severity]
  return <article className="f27-exception" data-sev={x.severity} data-ack={Boolean(x.acknowledged)}>
    <span className="f27-sev">{x.acknowledged ? 'Accepted' : label}{x.alliance ? ` · ${x.alliance}` : ''}</span>
    <h4>{x.title}</h4>
    <p><b>Why it matters:</b> {x.why}</p>
    <p><b>What to do:</b> {x.action}</p>
    {x.unconfirmed?.length > 0 && <p><small>Could help if confirmed: {x.unconfirmed.join(', ')} (Norah not confirmed).</small></p>}
    {x.acknowledged && <p><small>Accepted by {x.acknowledged.actor}: “{x.acknowledged.reason}”</small></p>}
    <div className="f27-actions">
      {x.key.startsWith('norah:') && !x.acknowledged && <button type="button" className="f27-btn f27-primary" onClick={() => setMode(mode === 'repair' ? null : 'repair')} aria-expanded={mode === 'repair'}>Find missing joiners</button>}
      {x.stage !== 'readiness' && <button type="button" className="f27-btn" onClick={() => open(x.stage)}>Open {STAGE_WORD[x.stage] ?? x.stage}</button>}
      {x.ackable && !x.acknowledged && <button type="button" className="f27-btn" onClick={() => setMode(mode === 'ack' ? null : 'ack')} aria-expanded={mode === 'ack'}>Accept with a reason</button>}
      {x.acknowledged && <button type="button" className="f27-btn f27-quiet" onClick={() => ctx.act('withdrawAcknowledgement', x.key)}>Withdraw</button>}
    </div>
    {mode === 'repair' && <Repairs exception={x} plan={plan} act={act} actFn={ctx.actFn} say={say} reduce={ctx.reduce} onDone={() => setMode(null)}/>}
    {mode === 'ack' && <form className="f27-actions" onSubmit={ev => { ev.preventDefault(); if (act('acknowledge', { key: x.key, reason })) setMode(null) }}>
      <label style={{ flex: '1 1 240px' }}>Why is this acceptable?<input type="text" value={reason} onChange={ev => setReason(ev.target.value)} placeholder="e.g. Reserve will cover on the day" autoFocus/></label>
      <button type="submit" className="f27-btn" style={{ alignSelf: 'end' }} disabled={!reason.trim()}>Save reason</button></form>}
  </article>
}

export function Readiness({ stage }) {
  const ctx = usePlan()
  const { plan, analysis, mode, open, reading, setReading, derived } = ctx
  const [openAlliance, setOpenAlliance] = useState(null)
  const [metric, setMetric] = useState('headcount')
  const { exceptions, summary, coverage, timeline } = analysis
  const shown = exceptions.filter(x => x.severity !== 'info')
  const info = exceptions.filter(x => x.severity === 'info')
  const kinds = ['blue', 'pink', 'green', 'yellow']
  const clear = summary.errors === 0 && summary.unresolved === 0 && Object.keys(plan.teams).length > 0
  const first = shown.find(x => !x.acknowledged)
  const primary = !Object.keys(plan.teams).length
    ? <button type="button" className="f27-btn f27-primary" onClick={() => open('teams')}>Build teams first →</button>
    : clear
      ? <button type="button" className="f27-btn f27-primary" onClick={() => open('approval')}>Next: Approve and share →</button>
      : <button type="button" className="f27-btn f27-primary" onClick={() => document.querySelector('.f27-exception:not([data-ack=true]) button')?.focus()}>Fix the first problem ({summary.errors + summary.unresolved} to go)</button>
  const maxOf = a => Math.max(1, ...coverage[a].bars.map(b => metric === 'headcount' ? b.headcount : metric === 'tier' ? b.tier : b.norah))
  return <Page id="readiness" stageNumber={5} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={primary} criteria={stage.criteria}>
    <section aria-label="Problems" className="f27-list">
      <h3>{shown.length ? `${summary.errors} blocking · ${summary.unresolved} to review · ${summary.acknowledged} accepted` : 'No problems found'}</h3>
      {!shown.length && Object.keys(plan.teams).length > 0 && <p className="f27-delta-up">✓ The plan works for the whole battle on the evidence you have.</p>}
      {groupErrors(shown).map(g => g.group ? <GroupCard key={g.group[0].key} items={g.group} ctx={ctx}/> : <ExceptionCard key={g.one.key} x={g.one} ctx={ctx}/>)}
      {info.length > 0 && <details className="f27-how"><summary>{info.length} for information</summary><div className="f27-list" style={{ paddingBottom: 12 }}>{info.map(x => <ExceptionCard key={x.key} x={x} ctx={ctx}/>)}</div></details>}
    </section>

    <section aria-label="Cover through the battle" className="f27-list">
      <h3>Cover through the battle</h3>
      <p><small>Each bar is the number of people <b>scheduled</b> to be available for the whole half hour. It is not attendance.</small></p>
      <div className="f27-seg" role="group" aria-label="Measure">{[['headcount', 'Players'], ['tier', 'Tier Troop Power'], ['norah', 'Norah L5']].map(([k, l]) => <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)}>{l}</button>)}</div>
      {plan.event.alliances.map((a, i) => <details key={a} className="f27-how" open={openAlliance === a || (openAlliance === null && !clear && i === 0)} onToggle={ev => ev.target.open ? setOpenAlliance(a) : null}>
        <summary>{a} · lowest {metric === 'tier' ? fixed1(coverage[a].minTier) : coverage[a].minHeadcount} {metric === 'tier' ? 'Tier Troop Power' : 'players'} · {coverage[a].members} assigned</summary>
        <div className="f27-list" style={{ paddingBottom: 14 }}>
          {coverage[a].bars.map(b => <Bar key={b.slot.start} label={`${clock(b.slot.start)}–${clock(b.slot.end)}`} value={metric === 'headcount' ? b.headcount : metric === 'tier' ? b.tier : b.norah} max={maxOf(a)} kind={kinds[i % 4] ?? 'blue'}
            text={metric === 'tier' ? fixed1(b.tier) : String(metric === 'headcount' ? b.headcount : b.norah)} sub={b.unknown ? `${b.unknown} unconfirmed not counted` : undefined}/>)}
          <h4>Exact changes</h4>
          {coverage[a].handovers.length ? <ul className="f27-list" style={{ paddingLeft: 0, listStyle: 'none' }}>{coverage[a].handovers.map(h => <li key={h.time}><b>{clock(h.time)} UTC</b>
            {h.leaving.length > 0 && <div><span className="f27-delta-down">Leaving ({h.leaving.length}):</span> {h.leaving.map(p => `${p.name}${p.leader ? ' (leader)' : ''}${p.norah ? ' (Norah)' : ''}`).join(', ')}</div>}
            {h.arriving.length > 0 && <div><span className="f27-delta-up">Arriving ({h.arriving.length}):</span> {h.arriving.map(p => `${p.name}${p.leader ? ' (leader)' : ''}${p.norah ? ' (Norah)' : ''}`).join(', ')}</div>}</li>)}</ul> : <p className="f27-muted">Everyone assigned here is available the whole time.</p>}
        </div>
      </details>)}
    </section>

    <details className="f27-how"><summary>Norah matrix: matched joiners per rally</summary>
      <div className="f27-scroll" style={{ paddingBottom: 12 }}><table className="f27-table" aria-label="Norah joiners matched per rally and half hour"><thead><tr><th>Rally</th>{timeline.map(t => <th key={t.slot.start}>{clock(t.slot.start)}</th>)}</tr></thead><tbody>
        {plan.objectives.map(o => <tr key={o.id}><th scope="row">{o.name}</th>{timeline.map(t => { const r = t.norah.find(n => n.objectiveId === o.id); const gap = t.gaps.find(g => g.objectiveId === o.id)
          return <td key={t.slot.start}>{r ? <span className={r.shortage ? 'f27-delta-down' : 'f27-delta-up'}>{plan.event.norahPerRally - r.shortage}/{plan.event.norahPerRally}</span> : <span className="f27-muted">{gap ? 'no leader' : '—'}</span>}</td> })}</tr>)}
      </tbody></table></div>
      <small>Each number is unique Norah L5 joiners matched to that rally, from its own team, its dedicated replacements, then shared support in the same alliance. No player is used twice in one half hour.</small></details>
  </Page>
}
