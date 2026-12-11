import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { readScreenshotSession, writeScreenshotSession } from './screenshotSession.js';
import { buildExtractionPrompt, defaultExtractionInstructions, rosterPasteHeader } from './parseRosterPaste.js';
import { ScreenshotReview } from './ScreenshotReview.jsx';
import { ImportPrepare } from './ImportPrepare.jsx';
import { analyseRosterImport } from './rosterImportAnalysis.js';
import { EVENT_LIMITS } from '../../../src/services/eventPlanner.js';
import { newOperationId } from '../../../src/services/importOperations.js';
import { ImportSaveStatus } from '../importSave/ImportSaveStatus.jsx';
import './rosterScreenshot.css';
import './importerV34.css';

const noImportState = Object.freeze({});

function restorePaste(session, kind, alliance) {
  if (!session?.paste?.rows?.length || session.pasteGroups?.length) return session;
  const { rows, legion } = session.paste;
  const rawRows = rows.map(row => [
    row.name, row.power, row.legion ?? legion,
    row.registration === 'unknown' ? '' : row.registration,
    row.fid,
  ].join('\t'));
  return {
    ...session,
    pasteText: session.pasteText ?? [rosterPasteHeader + '\tPlayer ID', ...rawRows].join('\n'),
    pasteGroups: [{ legion, rows, context: { kind, alliance, legion, expectedOccurrenceId: session.occurrenceIds?.[legion] } }],
    pasteDrafts: session.pasteDrafts ?? session.drafts,
  };
}

export function RosterScreenshotImport({ kind, title, alliance, activeLegion, storage, players, preferredIds, occurrenceIds, onSave, saver, onRememberOcrAlias, children, onContinueTeams, extractionInstructions, onSaveExtractionInstructions, actionMode }) {
  const sessionKey = kind + ':' + alliance;
  const [session, setSession] = useState(null);
  const latest = useRef(null);
  const eventIds = useRef(occurrenceIds);
  eventIds.current = occurrenceIds;
  const [loading, setLoading] = useState(true);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [review, setReview] = useState(null);
  const [editorOpen, setEditorOpen] = useState(null);
  const [instructionsOpen, setInstructionsOpen] = useState(null);
  const [draftStatus, setDraftStatus] = useState(null);
  const [focusRowId, setFocusRowId] = useState(null);
  const pasted = useRef(false);
  const [promptDraft, setPromptDraft] = useState(null);
  const [promptSaving, setPromptSaving] = useState(false);
  const prompt = buildExtractionPrompt(extractionInstructions);
  async function savePrompt(value) {
    setPromptSaving(true);
    try {
      const result = await onSaveExtractionInstructions(value);
      if (!result || result.error) throw Error(result?.error || 'Couldn’t save the instructions.');
      setPromptDraft(null);
      setPasteStatus('Instructions saved on this device · Sharing changes…');
    } catch (error) { setPasteStatus(error.message || 'Couldn’t save the instructions.'); }
    finally { setPromptSaving(false); }
  }
  const [pasteStatus, setPasteStatus] = useState('');
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [powerOnly,setPowerOnly]=useState(false);
  const workspaceRef = useRef(null);
  const launchRef = useRef(null);
  const mounted = useRef(false);
  const writes = useRef(Promise.resolve());
  const saving = useRef(false);
  const [checkingPending, setCheckingPending] = useState(false);
  const [pendingStatus, setPendingStatus] = useState('');
  const [pendingOutcome, setPendingOutcome] = useState(null);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    readScreenshotSession(sessionKey).then(value => {
      if (!active) return;
      latest.current = restorePaste(value, kind, alliance) ?? null;
      setSession(latest.current);
      if (latest.current?.pasteText?.trim()) setDraftStatus({ state: 'restored', message: 'Restored your unfinished list from this device.' });
    }).catch(() => {
      if (!active) return;
      setRecoveryFailed(true);
      setRecoveryError('Couldn’t open saved imports. Reload the page before importing.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [sessionKey, kind, alliance]);

  useEffect(() => {
    if (!workspaceOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    workspaceRef.current?.focus();
    const trap = event => {
      if (event.key !== 'Tab') return;
      const controls = [...(workspaceRef.current?.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled):not([hidden]),textarea:not(:disabled),summary,[tabindex="0"]') ?? [])].filter(node => node.getClientRects().length);
      if (!controls.length) { event.preventDefault(); return; }
      const first = controls[0];
      const last = controls.at(-1);
      if (!workspaceRef.current.contains(document.activeElement) || document.activeElement === workspaceRef.current || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('keydown', trap);
      document.body.style.overflow = previous;
      launchRef.current?.focus();
    };
  }, [workspaceOpen]);

  function checkpoint(next) {
    latest.current = next;
    if (mounted.current) setSession(next);
    writes.current = writes.current.catch(() => {}).then(() => writeScreenshotSession(sessionKey, next));
    // Local draft saving is separate from sharing with the workspace, which only happens at the final import.
    writes.current.then(() => {
      if (mounted.current) { setRecoveryError(''); setDraftStatus({ state: 'saved', message: 'Draft saved on this device.' }); }
    }, () => {
      if (mounted.current) {
        setRecoveryError('Couldn’t save your draft on this device. Keep this page open and try again. Nothing has been shared.');
        setDraftStatus({ state: 'failed', message: 'Draft not saved on this device.' });
      }
    });
    return writes.current;
  }

  // Leaving an unverified import behind needs the organiser's say-so: it may already be saved.
  async function returnToReview() {
    const pending = latest.current?.pendingImport;
    if (saving.current || !pending) return;
    if (pendingOutcome?.state === 'uncertain' && !window.confirm('The import may already have been saved. Review the roster before importing again. Your list is kept.')) return;
    const previous = latest.current;
    saving.current = true;
    setCheckingPending(true);
    try {
      await checkpoint({ ...previous, pendingImport: null });
      setPendingOutcome(null);
      setPendingStatus('');
    } catch {
      latest.current = previous;
      if (mounted.current) setSession(previous);
      setPendingStatus('Couldn’t update the import record.');
    } finally {
      saving.current = false;
      setCheckingPending(false);
    }
  }

  // Reconciles an import the organiser left unfinished: reads the device copy and the shared copy and reports what is true.
  async function reconcilePending(operation = 'verify') {
    const pending = latest.current?.pendingImport;
    if (!pending || saving.current) return;
    setCheckingPending(true);
    try {
      setPendingOutcome(await saveOperation(pending, operation));
    } finally {
      setCheckingPending(false);
    }
  }

  // One save operation. The draft and the operation id are recorded on this device before anything is applied, and the
  // record is only cleared once the data is safely on the device (or the import was refused and nothing changed).
  async function saveOperation(action, options = 'save') {
    // The review passes {operation}; reconcilePending passes the bare name.
    const operation = typeof options === 'string' ? options : options?.operation || 'save';
    if (!saver) return { state: 'local-failed', reason: 'invalid', operationId: action.operationId };
    if (powerOnly && action.roleChanges?.length) return { state: 'local-failed', reason: 'power-only', operationId: action.operationId };
    const previous = latest.current;
    const pending = previous?.pendingImport;
    if (saving.current) return { state: 'uncertain', reason: 'busy', operationId: action.operationId };
    if (operation === 'save') {
      if (pending && pending.operationId !== action.operationId) {
        // A different import is awaiting verification: settle that one first.
        const earlier = await saver.verify(pending);
        if (!['fully-saved', 'saved-pending', 'sync-failed', 'conflict'].includes(earlier.state) && !(earlier.state === 'local-failed' && earlier.notSaved)) return { ...earlier, previous: true };
        await checkpoint({ ...latest.current, pendingImport: null });
      }
      if (action.expectedOccurrenceId !== eventIds.current[action.legion]) return { state: 'local-failed', reason: 'event-changed', stale: true, operationId: action.operationId };
    }
    let target = operation === 'save' ? action : (pending ?? action);
    if (!target.operationId) {
      // An import recorded before operations had identifiers: give it one now and keep it.
      const wasPending = target === pending;
      target = { ...target, operationId: newOperationId() };
      if (wasPending) { try { await checkpoint({ ...latest.current, pendingImport: target }); } catch { /* verified by values instead */ } }
    }
    const ids = [...new Set([...target.powers, ...(target.roleChanges ?? [])].map(row => row.id))];
    const savedField = 'pastedSavedIds';
    if (operation === 'save' && ids.some(id => previous?.[savedField]?.includes(id)) && !pending) return { state: 'local-failed', reason: 'roster-changed', stale: true, operationId: target.operationId };

    saving.current = true;
    try {
      if (operation === 'save' && !(pending && pending.operationId === target.operationId)) {
        try {
          await checkpoint({ ...previous, pendingImport: target, pendingImportMethod: 'paste' });
        } catch {
          latest.current = previous;
          if (mounted.current) setSession(previous);
          return { state: 'local-failed', reason: 'draft', operationId: target.operationId };
        }
      }
      const outcome = await saver[operation === 'save' ? 'save' : operation](target);
      const onDevice = ['fully-saved', 'saved-pending', 'sync-failed', 'conflict'].includes(outcome.state);
      if (onDevice || outcome.stale || outcome.reason === 'invalid') {
        const next = { ...latest.current, pendingImport: null };
        if (onDevice) next[savedField] = [...new Set([...(next[savedField] ?? []), ...ids])];
        try { await checkpoint(next); } catch { /* the data is saved; only the draft bookkeeping failed */ }
      }
      return outcome;
    } finally {
      saving.current = false;
    }
  }

  const paste = session?.pasteText ?? '';
  const groups = session?.pasteGroups ?? [];
  const stale = groups.some(group => group.context?.expectedOccurrenceId !== occurrenceIds[group.legion]);
  const draft = review && session?.pasteDrafts?.[review.legion];
  const importState = session?.importState ?? noImportState;
  const limits = EVENT_LIMITS[kind];
  const analysis = useMemo(() => analyseRosterImport(paste, activeLegion, importState, { limits }), [paste, activeLegion, importState, limits]);
  const hasList = Boolean(paste.trim()) && (analysis.summary.recognised > 0 || analysis.exceptions.length > 0);

  // Any change to the list or to a decision invalidates matching work built from the old list.
  function resetMatching(patch) {
    checkpoint({ ...latest.current, ...patch, paste: null, pasteGroups: null, pasteDrafts: {}, pastedSavedIds: [] });
    setPasteStatus('');
  }
  function changeImport(patch) { resetMatching({ importState: { ...(latest.current?.importState ?? {}), ...patch } }); }
  const without = (map, key) => { const { [key]: _gone, ...rest } = map ?? {}; return rest; };

  function onText(value, meta = {}) {
    // The clipboard event arrives before the input change. Remember it so a paste, however it
    // reaches us (long-press Paste on a phone, keyboard shortcut, button), collapses the editor.
    if (value === null) { pasted.current = true; return; }
    const viaPaste = pasted.current || /^insertFromPaste/.test(meta.inputType ?? '');
    pasted.current = false;
    resetMatching({ pasteText: value, ...(value.trim() ? {} : { importState: {} }) });
    // Typing keeps the editor open; only a paste (the normal path) collapses it to the summary.
    if (!viaPaste) setEditorOpen(true);
    if (viaPaste) {
      const next = analyseRosterImport(value, activeLegion, latest.current?.importState, { limits });
      if (next.summary.recognised > 0 || next.exceptions.length > 0) setEditorOpen(false);
    }
  }
  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) { setPasteStatus('The clipboard is empty.'); return; }
      pasted.current = true;
      onText(text);
    } catch { setPasteStatus('Couldn’t read the clipboard. Press and hold in the box, then choose Paste.'); }
  }

  const handlers = {
    onDecide: (id, decision) => changeImport({ decisions: { ...importState.decisions, [id]: decision } }),
    onEdit: changes => changeImport({ edits: { ...importState.edits, ...Object.fromEntries(changes.map(c => [c.rowId, { raw: c.raw, fields: c.fields }])) } }),
    onExclude: list => changeImport({ excluded: { ...importState.excluded, ...Object.fromEntries(list.map(item => [item.rowId, item.raw])) } }),
    onAcknowledge: (rowId, raw) => changeImport({ acknowledged: { ...importState.acknowledged, [rowId]: raw } }),
    onUndo: exception => exception.kind === 'unnamed'
      ? changeImport({ acknowledged: without(importState.acknowledged, exception.rowId) })
      : changeImport({ decisions: without(importState.decisions, exception.id) }),
    onMatch: rowId => startMatching(analyseRosterImport(paste, activeLegion, { ...importState, acknowledged: { ...importState.acknowledged, [rowId]: analysis.forward.find(r => r.rowId === rowId)?.raw } }, { limits }), rowId),
  };

  // Valid entries move on to matching. Held entries stay on the list, identified, until resolved.
  function startMatching(source = analysis, focus = null) {
    if (!source.forward.length) { setPasteStatus('Nothing to match yet. Resolve an entry above or edit the list.'); return; }
    const byLegion = [activeLegion, activeLegion === 1 ? 2 : 1].map(legion => ({
      legion,
      rows: source.forward.filter(row => row.legion === legion),
      context: { kind, alliance, legion, expectedOccurrenceId: eventIds.current[legion] },
    })).filter(group => group.rows.length);
    setFocusRowId(focus);
    const keep = source === analysis ? {} : { importState: { ...importState, acknowledged: { ...importState.acknowledged, [focus]: source.forward.find(r => r.rowId === focus)?.raw } } };
    checkpoint({ ...latest.current, ...keep, paste: null, pasteGroups: byLegion, pasteDrafts: {}, pastedSavedIds: [] });
    if (byLegion.length === 1) setReview(byLegion[0]);
    else if (focus) setReview(byLegion.find(group => group.rows.some(row => row.rowId === focus)) ?? byLegion[0]);
  }

  function closeWorkspace() {
    setReview(null);
    setWorkspaceOpen(false);
  }

  return <section className="screenshot-import" aria-label="Import players" style={actionMode==='' ? {display:'none'} : undefined}>
    {(actionMode===undefined||actionMode==='add')&&<button ref={launchRef} type="button" className="screenshot-primary" onClick={() => {setPowerOnly(false);setWorkspaceOpen(true)}}>Import registration list</button>}
    {(actionMode===undefined||actionMode==='power')&&<button type="button" onClick={()=>{setPowerOnly(true);setWorkspaceOpen(true)}}>Import troop power</button>}
    {workspaceOpen && createPortal(<section ref={workspaceRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Import players" className="stage9-import-workspace">
      <header className="stage9-import-header"><div><small>{title} · {alliance} · Legion {review?.legion ?? activeLegion}</small><h2>{powerOnly?'Import troop power':'Import players'}</h2></div><button type="button" disabled={checkingPending} onClick={closeWorkspace}>Close</button></header>
      <div className="stage9-import-content">
        {loading && <p role="status">Loading saved imports…</p>}
        {session?.pendingImport && !review ? <div className="stage9-summary">
          <h3 className="stage9-page-title">Checking your last import</h3>
          <p>{title} · {alliance} · Legion {session.pendingImport.legion}</p>
          <ImportSaveStatus outcome={pendingOutcome} busy={checkingPending} onAction={action => action === 'back' ? returnToReview() : reconcilePending(action === 'tryAgain' ? 'save' : action === 'retrySync' ? 'retrySync' : 'verify')}/>
          {!pendingOutcome && !checkingPending && <div className="stage9-action-footer"><button type="button" className="screenshot-primary" onClick={() => reconcilePending('verify')}>Verify save</button><button type="button" onClick={returnToReview}>Back to review</button></div>}
          {pendingStatus && <p role="status">{pendingStatus}</p>}
        </div> : !review && <>
          <ImportPrepare analysis={analysis} defaultLegion={activeLegion} text={paste} onText={onText} powerOnly={powerOnly}
            editorOpen={editorOpen ?? false} onToggleEditor={() => setEditorOpen(open => !(open ?? false))}
            disabled={loading || recoveryFailed || saving.current} stale={stale} handlers={handlers}
            onClipboard={navigator.clipboard?.readText ? pasteFromClipboard : undefined}
            status={pasteStatus} draftStatus={draftStatus} resume={!stale ? groups : []} onResume={setReview}
            onContinue={() => startMatching()}
            instructions={<details className="ri-disclosure" open={instructionsOpen ?? !hasList}>
              <summary onClick={event => { event.preventDefault(); setInstructionsOpen(!(instructionsOpen ?? !hasList)); }}>Screenshot import instructions</summary>
              {!powerOnly && <div className="ri-instructions">
                <p>ChatGPT can turn registration screenshots into a player list. Add your screenshots there with these instructions, then paste the result here.</p>
                <div className="ri-actions">
                  <button type="button" onClick={async () => {
                    try { await navigator.clipboard.writeText(prompt); setPasteStatus('Instructions copied'); }
                    catch { setPasteStatus('Couldn’t copy. Select the instructions below and copy them by hand.'); }
                  }}>Copy instructions</button>
                  <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" className="screenshot-link">Open ChatGPT</a>
                </div>
              </div>}
              <p className="ri-instructions">One player per line: username, troop power, legion and registration, separated by tabs. Empty fields are fine. Lines without a legion go to Legion {activeLegion}.</p>
              <label>Instructions for ChatGPT<textarea readOnly rows={6} value={prompt}/></label>
              {onSaveExtractionInstructions && (promptDraft === null ? <button type="button" onClick={() => setPromptDraft(extractionInstructions || defaultExtractionInstructions)}>Edit instructions</button> : <div><label>Custom instructions<textarea rows={10} maxLength={12000} value={promptDraft} onChange={e => setPromptDraft(e.target.value)}/></label><p>The table header and output format can’t be changed.</p><button type="button" disabled={promptSaving || !promptDraft.trim()} onClick={() => savePrompt(promptDraft.trim())}>Save instructions</button><button type="button" disabled={promptSaving} onClick={() => setPromptDraft(null)}>Cancel</button><button type="button" disabled={promptSaving} onClick={() => savePrompt(null)}>Reset to default</button></div>)}
            </details>} />
        </>}
        {recoveryError && <p role="alert">{recoveryError}</p>}
        {review && <ScreenshotReview key={String(powerOnly)+':'+review.legion} powerOnly={powerOnly} {...review} sources={[]} counts={[]} players={players} preferredIds={preferredIds} storage={storage} onSave={saveOperation} onRememberOcrAlias={onRememberOcrAlias}
          initialMode={draft?.mode ?? (review.rows.some(row => row.power !== null) ? review.rows.some(row => row.registration !== 'unknown') ? 'both' : 'powers' : 'roles')}
          initialEdits={draft?.edits}
          onDraftChange={next => {
            if (!latest.current || JSON.stringify(latest.current.pasteDrafts?.[review.legion]) === JSON.stringify(next)) return;
            checkpoint({ ...latest.current, pasteDrafts: { ...latest.current.pasteDrafts, [review.legion]: next } });
          }}
          onContinueTeams={review.legion === activeLegion && onContinueTeams ? () => { closeWorkspace(); onContinueTeams(); } : undefined}
          heldCount={analysis.summary.held} onBackToList={() => setReview(null)} initialOpenId={focusRowId}
          onClose={() => setReview(null)}/>}
        {!session?.pendingImport && pendingStatus && !review && <p role="status">{pendingStatus}</p>}
      </div>
    </section>, document.body)}
    {children}
  </section>;
}
