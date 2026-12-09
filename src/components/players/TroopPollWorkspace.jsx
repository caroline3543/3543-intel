import {memo, useCallback, useEffect, useMemo, useReducer, useRef, useState} from 'react';
import './troopPoll.css';
import {PlayerAvatar} from './PlayerAvatar.jsx';
import {PRIORITY_ALLIANCES} from '../../services/state3573Alliances.js';
import {
  POLL_TIERS, TROOP_TYPES, TROOP_TYPE_LABEL, allianceCounts, answerKey, answerLabel, answerStatus, buildDirectory, buildReview, changeId,
  confirmedChanges, emptyDraft, emptyHistory, expectedCount, hasAnswers, parseAnswerKey, pushHistory, recordedIds, redo, removeRespondent,
  resolveConflict, searchDirectory, setExpected, toggleRespondent, totals, undo,
} from '../../services/troopPoll.js';
import {clearTroopPollDraft, readTroopPollDraft, writeTroopPollDraft} from '../../services/troopPollDraft.js';

const TYPE_COLOR = {infantry: 'var(--tp-inf)', lancer: 'var(--tp-lan)', marksman: 'var(--tp-mar)'};
const PAGE_ROWS = 100;
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const tierText = tier => tier ?? 'Not recorded';

function reducer(state, action) {
  switch (action.type) {
    case 'edit': { // a change to the recorded respondents: undoable
      const draft = action.fn(state.draft);
      return draft === state.draft ? state : {draft, history: pushHistory(state.history, state.draft.answers)};
    }
    case 'meta': return {...state, draft: action.fn(state.draft)}; // navigation and expected counts: not part of undo
    case 'undo': { const step = undo(state.history, state.draft.answers); return step ? {draft: {...state.draft, answers: step.answers}, history: step.history} : state; }
    case 'redo': { const step = redo(state.history, state.draft.answers); return step ? {draft: {...state.draft, answers: step.answers}, history: step.history} : state; }
    case 'reset': return {draft: action.draft || emptyDraft(), history: emptyHistory()};
    default: return state;
  }
}

const Row = memo(function Row({entry, selected, via, conflict, onToggle}) {
  return <li>
    <button type="button" className="tp-person" aria-pressed={selected} onClick={() => onToggle(entry.id)} data-player-id={entry.id}>
      <span className="tp-avatar" aria-hidden="true"><PlayerAvatar player={entry.player} size={32}/></span>
      <span className="tp-person-text">
        {entry.name}
        <small>
          {entry.alliance || 'No alliance'}
          {entry.duplicate && <> · Duplicate name · ID {entry.player.fid || entry.id}</>}
          {via === 'previous' && <span className="tp-hint"> · Matched a previous name</span>}
          {conflict && <span className="tp-flag"> · Also recorded as {conflict}</span>}
        </small>
      </span>
      <span className="tp-mark" aria-hidden="true">{selected ? '● ✓' : '○'}</span>
      <span className="sr-only" style={{position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)'}}>{selected ? 'Recorded' : 'Not recorded'}</span>
    </button>
  </li>;
});

export function TroopPollWorkspace({players, onClose, onApply, onVerify, syncInfo = {}, storage}) {
  const restored = useRef(undefined);
  if (restored.current === undefined) restored.current = readTroopPollDraft(storage) || null;
  const [state, dispatch] = useReducer(reducer, null, () => ({draft: restored.current?.draft || emptyDraft(), history: emptyHistory()}));
  const {draft} = state;
  const [page, setPage] = useState('record');
  const [query, setQuery] = useState('');
  const [alliance, setAlliance] = useState('');
  const [hideRecorded, setHideRecorded] = useState(false);
  const [limit, setLimit] = useState(PAGE_ROWS);
  const [banner, setBanner] = useState(restored.current && hasAnswers(restored.current.draft) ? restored.current.savedAt || 'earlier' : null);
  const [draftFailed, setDraftFailed] = useState(false);
  const [approved, setApproved] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [result, setResult] = useState(null);
  const [syncState, setSyncState] = useState(null); // null | checking | synced | pending | unavailable
  const search = useRef(null);
  const filtersDefaultOpen = useRef(typeof window !== 'undefined' && window.matchMedia?.('(min-width:600px), (min-height:760px)').matches);

  const type = draft.type, tier = draft.tier, key = answerKey(type, tier);
  const directory = useMemo(() => buildDirectory(players), [players]);
  const counts = useMemo(() => allianceCounts(directory, PRIORITY_ALLIANCES), [directory]);
  const recorded = useMemo(() => new Set(recordedIds(draft, key)), [draft, key]);
  const conflictMap = useMemo(() => { // id -> other tiers already recorded for this troop type
    const map = new Map();
    for (const [k, a] of Object.entries(draft.answers)) {
      const parsed = parseAnswerKey(k);
      if (parsed.type !== type || parsed.tier === tier) continue;
      for (const id of a.ids) map.set(id, [...(map.get(id) || []), parsed.tier]);
    }
    return map;
  }, [draft.answers, type, tier]);
  const results = useMemo(() => searchDirectory(directory, query, {alliance, hidden: hideRecorded ? recorded : null}), [directory, query, alliance, hideRecorded, recorded]);
  const totalsNow = useMemo(() => totals(draft), [draft]);

  // Draft survives reloads, interruptions and sync outages: it is kept on this device only.
  useEffect(() => { setDraftFailed(!writeTroopPollDraft(draft, storage)); }, [draft, storage]);
  useEffect(() => setLimit(PAGE_ROWS), [query, alliance, hideRecorded, key]);

  const toggle = useCallback(id => {
    dispatch({type: 'edit', fn: d => toggleRespondent(d, key, id)});
    setQuery('');
    search.current?.focus(); // keep the keyboard open for the next respondent
  }, [key]);
  const setFocus = (nextType, nextTier) => { dispatch({type: 'meta', fn: d => ({...d, type: nextType, tier: nextTier})}); setQuery(''); };
  const expected = expectedCount(draft, key), count = recorded.size;
  const status = answerStatus(draft, key);
  const typeIndex = TROOP_TYPES.findIndex(([id]) => id === type);

  function onSearchKey(event) {
    if (event.key === 'Enter' && results.length === 1) { event.preventDefault(); toggle(results[0].entry.id); }
    if (event.key === 'Escape' && query) { event.preventDefault(); setQuery(''); }
  }

  const review = useMemo(() => page === 'record' ? null : buildReview(draft, players), [page, draft, players]);
  const confirmed = useMemo(() => review ? confirmedChanges(review, approved) : [], [review, approved]);
  const answersList = Object.entries(draft.answers).filter(([k, a]) => a.ids.length || a.expected !== null);

  async function save() {
    if (!review || saving || !confirmed.length || review.conflicts.length) return;
    setSaving(true); setSaveError('');
    let out;
    try { out = await onApply(confirmed); } catch { out = {error: 'We couldn’t save these changes on this device. Your poll draft is kept.'}; }
    setSaving(false);
    if (out?.error) { setSaveError(out.error); return; }
    const skipped = (out.stale?.length || 0) + (out.missing?.length || 0);
    setResult({applied: out.applied || [], stale: out.stale || [], missing: out.missing || [], players: new Set((out.applied || []).map(c => c.id)).size});
    if (!skipped && !review.conflicts.length) { clearTroopPollDraft(storage); }
    setPage('saved');
    if (out.applied?.length) verify(out.applied);
  }
  async function verify(applied) {
    setSyncState('checking');
    let outcome;
    try { outcome = await onVerify(applied); } catch { outcome = {error: true}; }
    setSyncState(outcome?.verified ? 'synced' : outcome?.unavailable ? 'unavailable' : 'pending');
  }
  function startAnother() {
    clearTroopPollDraft(storage);
    dispatch({type: 'reset'}); setResult(null); setSyncState(null); setApproved(new Set()); setBanner(null); setPage('record'); setQuery('');
  }
  function openAnswer(k) { const parsed = parseAnswerKey(k); setFocus(parsed.type, parsed.tier); setPage('record'); requestAnimationFrame(() => search.current?.focus()); }

  const shown = results.slice(0, limit);
  const progress = expected ? Math.min(100, Math.round(count / expected * 100)) : 0;
  const countState = expected === null ? 'recording' : count === expected ? 'matched' : count > expected ? 'over' : 'recording';
  const countNote = expected === null ? 'Recorded' : count === expected ? 'Count matches' : count > expected ? 'Check extra entries' : 'Still recording';
  const allianceLabel = alliance === '' ? 'All alliances' : alliance === '__other' ? 'Other alliances' : alliance;

  return <div className="troop-poll" data-page={page}>
    <div className="tp-top">
      <button type="button" className="tp-back" onClick={page === 'record' || page === 'saved' ? onClose : () => setPage('record')}>{page === 'review' ? '‹ Back' : '‹ Members'}</button>
    </div>
    <h2 className="tp-title">Update troop tiers</h2>
    <p>Record the players listed under each poll answer.</p>
    {draftFailed && <div className="tp-banner" data-tone="error" role="alert">Your draft could not be saved on this device. Keep this page open, or save your changes now.</div>}

    {page === 'record' && <>
      {banner && <div className="tp-banner" role="status">
        <span className="tp-grow">Restored your unfinished poll{banner !== 'earlier' ? ' from ' + new Date(banner).toLocaleString() : ''}. Nothing has been saved to players yet.</span>
        <button type="button" onClick={() => setBanner(null)}>Keep</button>
        <button type="button" onClick={startAnother}>Start over</button>
      </div>}
      <div className="tp-metrics">
        <div><strong>{totalsNow.players}</strong><small>Unique players recorded</small></div>
        <div><strong>{totalsNow.answers}</strong><small>Poll answers recorded</small></div>
      </div>
      <h3 className="tp-h">1. Choose the poll answer</h3>
      <div className="tp-types" role="group" aria-label="Troop type">
        {TROOP_TYPES.map(([id, label]) => <button key={id} type="button" aria-pressed={id === type} onClick={() => setFocus(id, tier)}>{label}</button>)}
      </div>
      <div className="tp-tier"><select aria-label="Troop tier" value={tier} onChange={e => setFocus(type, e.target.value)}>
        {POLL_TIERS.map(t => <option key={t} value={t}>{t}</option>)}
      </select></div>
      <section className="tp-now" aria-label="Current poll answer">
        <small>NOW RECORDING</small>
        <h3 style={{color: TYPE_COLOR[type]}} data-testid="current-answer">{tier} {TROOP_TYPE_LABEL[type]}</h3>
        <div className="tp-expected">
          <label htmlFor="tp-expected">Respondents in the poll (optional)</label>
          <input id="tp-expected" type="number" inputMode="numeric" min="0" max="1000" value={expected ?? ''} onChange={e => dispatch({type: 'meta', fn: d => setExpected(d, key, e.target.value)})}/>
        </div>
        <h3 className="tp-count" data-state={countState} role="status" data-testid="answer-count">{count}{expected !== null ? ' / ' + expected : ''} <small>{countNote}</small></h3>
        {expected ? <div className="tp-bar" aria-hidden="true"><span style={{width: progress + '%'}}/></div> : null}
      </section>

      <div className="tp-sticky">
        <div className="tp-sticky-head">
          <h3>2. Select respondents</h3>
          <button type="button" onClick={() => dispatch({type: 'undo'})} disabled={!state.history.past.length}>Undo</button>
          <button type="button" onClick={() => dispatch({type: 'redo'})} disabled={!state.history.future.length}>Redo</button>
        </div>
        <small>{tier} {TROOP_TYPE_LABEL[type]} · {count} recorded</small>
        <input ref={search} className="tp-search" id="tp-search" type="search" aria-label="Find player" placeholder="Search player name or ID" value={query}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck="false" enterKeyHint="done" inputMode="search"
          onChange={e => setQuery(e.target.value)} onKeyDown={onSearchKey}/>
        <details className="tp-filters" open={filtersDefaultOpen.current || undefined}>
          <summary>Filter: {allianceLabel}{hideRecorded ? ' · recorded hidden' : ''}</summary>
          <div className="tp-chips" role="group" aria-label="Filter by alliance">
            <button type="button" aria-pressed={alliance === ''} onClick={() => setAlliance('')}>All · {counts.all}</button>
            {counts.tags.map(([tag, n]) => <button key={tag} type="button" aria-pressed={alliance === tag} onClick={() => setAlliance(tag)}>{tag} · {n}</button>)}
            {counts.other > 0 && <button type="button" aria-pressed={alliance === '__other'} onClick={() => setAlliance('__other')}>Other · {counts.other}</button>}
          </div>
          <label className="tp-check"><input type="checkbox" checked={hideRecorded} onChange={e => setHideRecorded(e.target.checked)}/> Hide recorded respondents</label>
        </details>
      </div>
      <ul className="tp-list" aria-label="Players" data-testid="player-list">
        {shown.map(({entry, via}) => <Row key={entry.id} entry={entry} selected={recorded.has(entry.id)} via={via} conflict={conflictMap.get(entry.id)?.map(t => t + ' ' + TROOP_TYPE_LABEL[type]).join(', ')} onToggle={toggle}/>)}
      </ul>
      {!results.length && <p className="tp-empty">No matching players.</p>}
      {results.length > shown.length && <button type="button" className="tp-more" onClick={() => setLimit(n => n + PAGE_ROWS)}>Show {Math.min(PAGE_ROWS, results.length - shown.length)} more of {results.length - shown.length} remaining</button>}

      <h3 className="tp-h">Recorded answers</h3>
      <div className="tp-answers">
        {answersList.length ? answersList.map(([k, a]) => {
          const st = answerStatus(draft, k);
          return <button key={k} type="button" className="tp-answer" data-status={st} aria-current={k === key ? 'true' : undefined} onClick={() => openAnswer(k)}>
            <span className="tp-answer-name">{answerLabel(k)}</span>
            <span className="tp-answer-meta">{a.ids.length}{a.expected !== null ? ' / ' + a.expected : ''} · {st === 'matched' ? 'Count matched' : st === 'in-progress' ? 'In progress' : 'Not started'}</span>
          </button>;
        }) : <p>Your recorded poll answers will appear here.</p>}
      </div>
      <button type="button" className="tp-next" onClick={() => setFocus(TROOP_TYPES[(typeIndex + 1) % TROOP_TYPES.length][0], tier)}>Next troop type →</button>
      <div className="tp-bottom">
        <button type="button" className="tp-gold" disabled={!totalsNow.answers} onClick={() => { setApproved(new Set()); setSaveError(''); setPage('review'); }}>Review {plural(totalsNow.answers, 'troop update')} →</button>
      </div>
    </>}

    {page === 'review' && review && <ReviewPage review={review} confirmed={confirmed} approved={approved} setApproved={setApproved} dispatch={dispatch}
      openAnswer={openAnswer} onSave={save} saving={saving} saveError={saveError} syncInfo={syncInfo} onBack={() => setPage('record')} draft={draft}/>}

    {page === 'saved' && result && <section aria-label="Poll saved">
      <h3 className="tp-h tp-green tp-saved-mark">✓ Poll saved on this device</h3>
      <p>{plural(result.applied.length, 'troop field')} updated across {plural(result.players, 'player')}. Players who did not respond were not changed.</p>
      {result.applied.length > 0 && <p className="tp-sync" role="status" data-state={syncState || 'pending'} data-testid="sync-status">
        {syncState === 'checking' && 'Checking the shared workspace…'}
        {syncState === 'synced' && '✓ Synced: the shared workspace has confirmed these changes.'}
        {syncState === 'pending' && 'Not synced yet. Your changes are safe on this device and will sync when the connection returns.'}
        {syncState === 'unavailable' && 'Cross-device sync is unavailable. Your changes are saved on this device only.'}
        {!syncState && 'Waiting to sync.'}
      </p>}
      {(syncState === 'pending') && <button type="button" onClick={() => verify(result.applied)}>Check sync again</button>}
      {(result.stale.length > 0 || result.missing.length > 0) && <div className="tp-banner" data-tone="error" role="alert">
        <span className="tp-grow">{result.stale.length > 0 && plural(result.stale.length, 'entry', 'entries') + ' changed while you were reviewing and were not saved. '}{result.missing.length > 0 && plural(result.missing.length, 'player') + ' no longer exist in the roster. '}Review them again.</span>
        <button type="button" onClick={() => { setApproved(new Set()); setPage('review'); }}>Review again</button>
      </div>}
      <div className="tp-bottom">
        <button type="button" className="tp-gold" onClick={startAnother}>Start another poll</button>
        <button type="button" className="tp-secondary" onClick={onClose}>Back to Members</button>
      </div>
    </section>}
  </div>;
}

function ReviewPage({review, confirmed, approved, setApproved, dispatch, openAnswer, onSave, saving, saveError, syncInfo, onBack, draft}) {
  const downgrades = review.changes.filter(c => c.downgrade);
  const upgrades = review.changes.filter(c => !c.downgrade);
  const byAnswer = new Map();
  for (const c of upgrades) (byAnswer.get(c.key) || byAnswer.set(c.key, []).get(c.key)).push(c);
  const blocked = review.conflicts.length > 0;
  const cautions = review.changes.filter(c => c.duplicateName || c.inactive || c.unrecognisedFrom);
  return <section aria-label="Review poll results">
    <h3 className="tp-h">Review poll results</h3>
    <p data-testid="review-summary">{plural(review.players, 'player')} affected · {plural(review.changes.length, 'troop field')} to update{review.unchanged.length ? ' · ' + review.unchanged.length + ' already correct' : ''}</p>
    {blocked && <p className="tp-warning" role="alert">Resolve conflicting tiers before saving.</p>}

    {review.conflicts.length > 0 && <div className="tp-review-section" data-tone="conflict">
      <h3>Conflicting responses · {review.conflicts.length}</h3>
      {review.conflicts.map(c => <div className="tp-review-row" key={c.id + c.type} style={{flexWrap: 'wrap'}}>
        <div className="tp-review-text"><strong>{c.name}</strong> <span className="tp-muted">{c.alliance}</span>
          <small className="tp-warning">{TROOP_TYPE_LABEL[c.type]} recorded as {c.tiers.join(' and ')}. Currently {tierText(c.from)}.</small>
          <div className="tp-conflict-options">{c.tiers.map(t => <button key={t} type="button" onClick={() => dispatch({type: 'edit', fn: d => resolveConflict(d, c.id, c.type, t)})}>Keep {t}</button>)}</div>
        </div>
      </div>)}
    </div>}

    {review.missing.length > 0 && <div className="tp-review-section" data-tone="conflict">
      <h3>Not in the roster · {review.missing.length}</h3>
      <p>These respondents can no longer be matched to a player and will not be saved.</p>
      {review.missing.map(m => <div className="tp-review-row" key={m.key + m.id}>
        <div className="tp-review-text">Player {m.id}<small>{answerLabel(m.key)}</small></div>
        <button type="button" onClick={() => dispatch({type: 'edit', fn: d => removeRespondent(d, m.key, m.id)})}>Remove</button>
      </div>)}
    </div>}

    {downgrades.length > 0 && <div className="tp-review-section" data-tone="conflict">
      <h3>Potential downgrades · {downgrades.length}</h3>
      <p>These would lower a recorded tier. They are held back unless you approve them.</p>
      {downgrades.map(c => <div className="tp-review-row" key={changeId(c)}>
        <label className="tp-check tp-review-text">
          <input type="checkbox" checked={approved.has(changeId(c))} onChange={e => setApproved(prev => { const next = new Set(prev); if (e.target.checked) next.add(changeId(c)); else next.delete(changeId(c)); return next; })}/>
          <span>{c.name} <span className="tp-muted">{c.alliance}</span><small>{TROOP_TYPE_LABEL[c.type]}: {tierText(c.from)} <span className="tp-arrow">→</span> <span className="tp-to" data-down="true">{c.tier}</span> · Apply this lower tier</small></span>
        </label>
        <button type="button" onClick={() => dispatch({type: 'edit', fn: d => removeRespondent(d, c.key, c.id)})} aria-label={'Remove ' + c.name + ' from ' + answerLabel(c.key)}>Remove</button>
      </div>)}
    </div>}

    {review.mismatched.length > 0 && <div className="tp-review-section">
      <h3>Respondent counts differ · {review.mismatched.length}</h3>
      <p>A matching count helps check the entry, but it does not prove every respondent is correct.</p>
      {review.mismatched.map(m => <div className="tp-review-row" key={m.key}>
        <div className="tp-review-text">{answerLabel(m.key)}<small>{m.recorded} recorded · {m.expected} expected</small></div>
        <button type="button" onClick={() => openAnswer(m.key)}>Edit answer</button>
      </div>)}
    </div>}

    {cautions.length > 0 && <div className="tp-review-section">
      <h3>Check these players · {cautions.length}</h3>
      {cautions.map(c => <div className="tp-review-row" key={'c' + changeId(c)}><div className="tp-review-text">{c.name} <span className="tp-muted">{c.alliance} · ID {c.id}</span>
        <small>{[c.duplicateName && 'Shares a username with another player', c.inactive && 'No longer an active member', c.unrecognisedFrom && 'Previous tier “' + c.from + '” is not a standard tier'].filter(Boolean).join(' · ')}</small></div></div>)}
    </div>}

    <div className="tp-review-section">
      <h3>Updates · {upgrades.length}</h3>
      {[...byAnswer].map(([k, list]) => <details key={k} open={byAnswer.size === 1 || list.length <= 12}>
        <summary>{answerLabel(k)} · {list.length}</summary>
        {list.slice(0, 50).map(c => <div className="tp-review-row" key={changeId(c)}>
          <div className="tp-review-text">{c.name} <span className="tp-muted">{c.alliance}</span>
            <small>{tierText(c.from)} <span className="tp-arrow">→</span> <span className="tp-to">{c.tier}</span></small></div>
          <button type="button" aria-label={'Remove ' + c.name + ' from ' + answerLabel(k)} onClick={() => dispatch({type: 'edit', fn: d => removeRespondent(d, k, c.id)})}>Remove</button>
        </div>)}
        {list.length > 50 && <p className="tp-muted">…and {list.length - 50} more, all included.</p>}
        <button type="button" style={{margin: '6px 0'}} onClick={() => openAnswer(k)}>Edit answer</button>
      </details>)}
      {!upgrades.length && <p>No upgrades to save.</p>}
    </div>
    <p>Unrecorded troop types and players who did not respond remain unchanged. Not responding is not treated as a negative answer.</p>
    {syncInfo.conflicts > 0 && <p className="tp-warning" role="status">Shared workspace edits need review. Changes will be saved on this device and synced once that is resolved.</p>}
    {!syncInfo.joined && syncInfo.conflicts === 0 && <p role="status">Cross-device sync is unavailable. Changes will be saved on this device only.</p>}
    {saveError && <p className="tp-warning" role="alert">{saveError}</p>}
    <div className="tp-bottom">
      <button type="button" className="tp-gold" disabled={blocked || !confirmed.length || saving} onClick={onSave}>{saving ? 'Saving…' : 'Save ' + plural(confirmed.length, 'troop update')}</button>
      <button type="button" className="tp-secondary" onClick={onBack}>Continue recording</button>
    </div>
  </section>;
}
