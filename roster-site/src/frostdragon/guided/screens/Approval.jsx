import { useState } from 'react'
import { usePlan } from '../context.js'
import { Chip, Page, fixed1 } from '../ui.jsx'
import { DEFAULT_TEMPLATES, allocationTable, approvalBlockers, approvePlan, approvedPlan, changesFromApproved, startDraftRepair, dragoniteMessage, strategySummary, teamMessage, transferGroups, transferMessage } from '../approval.js'
import { clock } from '../time.js'

const when = ms => `${new Date(ms).toISOString().slice(0, 10)} ${clock(ms)} UTC`

function useCopy() {
  const [copied, setCopied] = useState('')
  return [copied, async (text, key) => { try { await navigator.clipboard.writeText(text); setCopied(key) } catch { setCopied('failed') } setTimeout(() => setCopied(''), 2000) }]
}

function Templates({ plan, act }) {
  const t = { ...DEFAULT_TEMPLATES, ...(plan.templates ?? {}) }
  const [draft, setDraft] = useState(t)
  return <details className="f27-how"><summary>Edit the message wording</summary>
    <div className="f27-list" style={{ paddingBottom: 14 }}>
      <p><small>Words in {'{braces}'} are filled in from the approved plan: {'{names} {from} {to} {deadline} {date} {start} {leader} {objectives} {joiners} {replacements} {alliance}'}.</small></p>
      {Object.entries(draft).map(([k, v]) => <label key={k}>{k === 'transfer' ? 'Players who must move' : k === 'stay' ? 'Players who stay' : 'Team instruction'}<textarea value={v} onChange={ev => setDraft(d => ({ ...d, [k]: ev.target.value }))}/></label>)}
      <div className="f27-actions"><button type="button" className="f27-btn" onClick={() => act('setTemplates', draft)}>Save wording</button><button type="button" className="f27-btn f27-quiet" onClick={() => { setDraft({ ...DEFAULT_TEMPLATES }); act('setTemplates', DEFAULT_TEMPLATES) }}>Use the standard wording</button></div>
    </div></details>
}

function Transfers({ plan, act }) {
  const [copied, copy] = useCopy()
  const groups = transferGroups(plan)
  const templates = { ...DEFAULT_TEMPLATES, ...(plan.templates ?? {}) }
  const moves = groups.filter(g => !g.stay)
  const status = id => plan.transfers?.[id] ?? { membership: 'unknown', dispatch: 'not-sent' }
  const stale = id => { const s = status(id); return s.membership === 'verified' && s.membershipAt && Date.now() - s.membershipAt > 6 * 3600e3 }
  return <section className="f27-list" aria-label="Transfers">
    <p><small>Movements are generated from the approved plan only. “In the alliance now” and “troops sent” are separate facts: one never implies the other.</small></p>
    <div className="f27-actions"><button type="button" className="f27-btn" onClick={() => copy(moves.map(g => transferMessage(plan, g, templates)).join('\n\n'), 'all')}>{copied === 'all' ? 'Copied' : `Copy all ${moves.length} move messages`}</button></div>
    {copied === 'failed' && <p role="alert" className="f27-error">Copying is blocked in this browser.</p>}
    {groups.map(g => <article key={g.key} className="f27-card">
      <div className="f27-actions" style={{ justifyContent: 'space-between' }}><h3>{g.stay ? `Staying in ${g.to}` : `${g.from} → ${g.to}`} <span className="f27-count">{g.players.length}</span></h3>
        <button type="button" className="f27-btn" onClick={() => copy(transferMessage(plan, g, templates), g.key)}>{copied === g.key ? 'Copied' : 'Copy message'}</button></div>
      <p className="f27-muted" style={{ whiteSpace: 'pre-wrap' }}>{transferMessage(plan, g, templates).replace(/Hello .*?\./, m => m.length > 90 ? 'Hello ' + g.players.length + ' players.' : m)}</p>
      <details className="f27-more"><summary>Show names (private to leaders)</summary>
        <div className="f27-scroll"><table className="f27-table"><thead><tr><th>Player</th><th>In {g.to} now?</th><th>Troops sent?</th></tr></thead><tbody>
          {g.players.map(r => { const s = status(r.id); return <tr key={r.id}><td>{r.name}</td>
            <td><select aria-label={`Membership for ${r.name}`} value={s.membership} onChange={ev => act('setTransferStatus', r.id, { membership: ev.target.value })}>
              <option value="unknown">Not checked</option><option value="verified">Verified in {g.to}</option><option value="mismatch">In another alliance</option></select>
              {stale(r.id) && <Chip kind="warn">Check again: old</Chip>}</td>
            <td><select aria-label={`Dispatch for ${r.name}`} value={s.dispatch} onChange={ev => act('setTransferStatus', r.id, { dispatch: ev.target.value })}><option value="not-sent">Not sent</option><option value="sent">Sent (self-reported)</option><option value="verified">Verified sent</option></select></td></tr> })}
        </tbody></table></div></details>
    </article>)}
    <Summary groups={groups} plan={plan}/>
  </section>
}

function Summary({ groups, plan }) {
  const rows = groups.flatMap(g => g.players.map(p => ({ ...p, stay: g.stay })))
  const s = id => plan.transfers?.[id] ?? { membership: 'unknown', dispatch: 'not-sent' }
  const n = f => rows.filter(f).length
  return <p role="status"><b>{n(r => s(r.id).membership === 'verified')}</b> of {rows.length} verified in their alliance · <b>{n(r => s(r.id).membership === 'mismatch')}</b> in another alliance · <b>{n(r => s(r.id).membership === 'unknown')}</b> not checked · <b>{n(r => s(r.id).dispatch !== 'not-sent')}</b> troops reported sent</p>
}

function Instructions({ plan }) {
  const [copied, copy] = useCopy()
  const source = approvedPlan(plan)
  const templates = { ...DEFAULT_TEMPLATES, ...(plan.templates ?? {}) }
  const leaders = Object.keys(source.teams)
  const all = leaders.map(id => teamMessage(plan, id, templates)).join('\n\n')
  return <section className="f27-list" aria-label="Team instructions">
    <div className="f27-actions"><button type="button" className="f27-btn" onClick={() => copy(all, 'all')}>{copied === 'all' ? 'Copied' : 'Copy all team instructions'}</button></div>
    {dragoniteMessage(plan, templates) && <article className="f27-card"><p style={{ whiteSpace: 'pre-wrap' }}>{dragoniteMessage(plan, templates)}</p>
      <div><button type="button" className="f27-btn" onClick={() => copy(dragoniteMessage(plan, templates), 'dragonite')}>{copied === 'dragonite' ? 'Copied' : 'Copy Dragonite instructions'}</button></div></article>}
    {leaders.map(id => <article key={id} className="f27-card"><p style={{ whiteSpace: 'pre-wrap' }}>{teamMessage(plan, id, templates)}</p>
      <div><button type="button" className="f27-btn" onClick={() => copy(teamMessage(plan, id, templates), id)}>{copied === id ? 'Copied' : 'Copy'}</button></div></article>)}
  </section>
}

export function Approval({ stage }) {
  const { plan, analysis, act, actFn, say, mode, open, reading, setReading, derived } = usePlan()
  const [tab, setTab] = useState('transfers')
  const { blockers } = approvalBlockers(plan)
  const approved = plan.approval && plan.approval.editing !== true
  const draft = plan.approval?.editing === true
  const changes = draft ? changesFromApproved(plan) : []
  const approve = () => actFn(p => approvePlan(p, 'Organiser'), draft ? 'Re-approved as a new version.' : 'Battle plan approved. Share the instructions below.')
  const primary = approved
    ? <button type="button" className="f27-btn f27-primary" onClick={() => open('battle')}>Next: Battle day →</button>
    : <button type="button" className="f27-btn f27-primary" onClick={approve} disabled={blockers.length > 0} aria-describedby="why-blocked">{draft ? 'Re-approve changed plan' : 'Approve battle plan'}</button>
  const secondary = approved ? <button type="button" className="f27-btn" onClick={() => actFn(p => startDraftRepair(p), 'Draft repair started. The approved plan stays exactly as it is.')}>Start a draft repair</button> : null
  return <Page id="approval" stageNumber={6} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={primary} secondary={secondary} criteria={stage.criteria}>
    {!approved && <section className="f27-card" aria-label="Before you approve">
      <h3>{blockers.length ? 'Before you can approve' : 'Ready to approve'}</h3>
      <p id="why-blocked">{blockers.length ? '' : 'Approving freezes a copy. Later changes happen in a draft and need approval again.'}</p>
      {blockers.map(b => <p key={b} className="f27-delta-down">⚠ {b}</p>)}
      {blockers.length > 0 && <div className="f27-actions"><button type="button" className="f27-btn" onClick={() => open('readiness')}>Open readiness</button></div>}
      {analysis.exceptions.filter(x => x.acknowledged).length > 0 && <details className="f27-more"><summary>{analysis.summary.acknowledged} accepted warnings</summary><ul style={{ paddingLeft: 18 }}>{analysis.exceptions.filter(x => x.acknowledged).map(x => <li key={x.key}>{x.title} <small>— {x.acknowledged.actor}: “{x.acknowledged.reason}”</small></li>)}</ul></details>}
    </section>}
    {draft && <section className="f27-banner" role="status"><span><b>Draft repair.</b> Approved version {plan.approval.version} is unchanged and is still what players were told. {changes.length ? `${changes.length} changes so far.` : 'No changes yet.'}</span></section>}
    {draft && changes.length > 0 && <section className="f27-card" aria-label="Changes from the approved plan"><h3>Exact changes from the approved plan</h3><ul style={{ paddingLeft: 18 }}>{changes.map(c => <li key={c.id}><b>{c.name}</b>: {c.was} → {c.now}</li>)}</ul></section>}
    {approved && <section className="f27-card"><p><b>Approved</b> version {plan.approval.version} by {plan.approval.by} on {when(plan.approval.at)}. This copy cannot change.</p></section>}
    {approved && <>
      <div className="f27-seg" role="group" aria-label="Share"><button type="button" aria-pressed={tab === 'transfers'} onClick={() => setTab('transfers')}>Transfers</button><button type="button" aria-pressed={tab === 'teams'} onClick={() => setTab('teams')}>Team instructions</button><button type="button" aria-pressed={tab === 'roster'} onClick={() => setTab('roster')}>Roster</button></div>
      <Templates plan={plan} act={act}/>
      {tab === 'transfers' && <Transfers plan={plan} act={act}/>}
      {tab === 'teams' && <Instructions plan={plan}/>}
      {tab === 'roster' && <div className="f27-scroll"><table className="f27-table"><thead><tr><th>Player</th><th>Role</th><th>Alliance</th><th>Home</th></tr></thead><tbody>{allocationTable(plan).map(r => <tr key={r.id}><td>{r.name}</td><td>{r.role}</td><td>{r.alliance}</td><td>{r.home || '—'}</td></tr>)}</tbody></table></div>}
    </>}
    <section className="f27-card" aria-label="Strategy summary"><h3>Strategy summary</h3>
      <ul style={{ paddingLeft: 18 }}>{strategySummary(plan).lines.map(l => <li key={l}>{l}</li>)}</ul>
      {strategySummary(plan).buffLine && <small className="f27-muted">{strategySummary(plan).buffLine}</small>}</section>
    <details className="f27-how"><summary>Change history ({plan.audit.length})</summary>
      <ol reversed style={{ paddingLeft: 22, paddingBottom: 12, display: 'grid', gap: 4 }}>{[...plan.audit].reverse().slice(0, 40).map(a => <li key={a.revision}>{a.note}</li>)}</ol></details>
    {!approved && <section className="f27-card"><h3>The plan at a glance</h3>
      {plan.event.alliances.map(a => { const s = derived.allianceStats[a]; return <p key={a}><b>{a}</b> · {s.count}/{s.capacity} players · Tier Troop Power {fixed1(s.tier.total)} · {s.norah} Norah L5</p> })}
      {plan.objectives.map(o => <p key={o.id}><b>{o.name}</b>: {plan.leaders[o.id]?.primary ? derived.byId.get(plan.leaders[o.id].primary).username : <span className="f27-delta-down">no leader</span>}{plan.leaders[o.id]?.handovers.length ? ` · ${plan.leaders[o.id].handovers.length} replacement(s)` : ''}</p>)}</section>}
  </Page>
}
