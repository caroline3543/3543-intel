import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { registrationCountReview, combineScreenshotRows } from './rosterScreenshotModel.js';
import { readScreenshotSession, writeScreenshotSession } from './screenshotSession.js';
import { createScreenshotMatcher } from './screenshotImportPlan.js';
import { parseRosterPaste, buildExtractionPrompt, defaultExtractionInstructions, rosterPasteHeader } from './parseRosterPaste.js';
import { ScreenshotReview } from './ScreenshotReview.jsx';
import './rosterScreenshot.css';

const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const maxFiles = 25;
const sameEvent = (first, second) => !!first && !!second && first[1] === second[1] && first[2] === second[2];

async function screenshotId(file) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

const EvidenceCache = createContext(null);
function warmEvidence(cache, file) {
  const entry = cache?.get(file);
  if (!entry || entry.image) return;
  const image = new Image();
  entry.image = image;
  image.src = entry.url;
  image.decode().then(() => { if (image.naturalHeight) entry.ratio = image.naturalWidth / image.naturalHeight; }).catch(() => {});
}
function ReviewEvidence({ files }) {
  const cache = useContext(EvidenceCache);
  useEffect(() => {
    if (!cache) return;
    const keep = new Set(files);
    for (const [file, entry] of cache) if (!keep.has(file) && entry.image) { entry.image.src = ''; entry.image = null; }
    for (const file of keep) warmEvidence(cache, file);
  }, [cache, files]);
  return null;
}
function ScreenshotImage({ file, bounds }) {
  const cache = useContext(EvidenceCache);
  const cached = cache?.get(file);
  const [expanded, setExpanded] = useState(false);
  const crop = bounds && Number.isFinite(bounds.top) && Number.isFinite(bounds.bottom) && bounds.top >= 0 && bounds.bottom <= 1 && bounds.bottom > bounds.top;
  const [ratio, setRatio] = useState(cached?.ratio ?? null);
  const [url, setUrl] = useState(cached?.url ?? '');
  useEffect(() => {
    if (cached) { setUrl(cached.url); setRatio(cached.ratio ?? null); return; }
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file, cached]);
  return url && <figure className="screenshot-evidence">
    <div style={crop && !expanded && ratio ? { position: 'relative', overflow: 'hidden', aspectRatio: ratio / (bounds.bottom - bounds.top), width: '100%' } : undefined}><img src={url} onLoad={e => { const img = e.currentTarget; if (img.naturalHeight) setRatio(img.naturalWidth / img.naturalHeight); }} style={crop && !expanded && ratio ? { position: 'absolute', width: '100%', maxWidth: 'none', top: -(bounds.top / (bounds.bottom - bounds.top)) * 100 + '%', left: 0 } : undefined} alt={'Roster screenshot ' + file.name}/></div>
    {crop && expanded && <span aria-hidden="true" style={{ top: bounds.top * 100 + '%', height: (bounds.bottom - bounds.top) * 100 + '%' }}/>}
    {crop && <button type="button" onClick={() => setExpanded(v => !v)}>{expanded ? 'Show player row' : 'Show full screenshot'}</button>}
  </figure>;
}

function ScreenshotResult({ item, locked, onLegion }) {
  const [open, setOpen] = useState(false);
  const reading = item.reading;
  return <li>
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{item.file.name} {reading && '· ' + reading.rows.length + ' player rows'}
        {(reading?.partial ?? item.partial)?.length > 0 && ' · ' + (reading?.partial ?? item.partial).length + ' incomplete'}
        {reading?.legion && ' · Legion ' + reading.legion}</summary>
      {open && <ScreenshotImage file={item.file}/>}
    </details>
    {item.error && <p className="screenshot-error">{item.error}</p>}
    {!reading?.legion && reading?.rows.length > 0 && <label>
      Legion for {item.file.name}
      <select value={item.destination ?? ''} disabled={locked} onChange={event => onLegion(Number(event.target.value))}>
        <option value="">Choose a legion</option><option value="1">Legion 1</option><option value="2">Legion 2</option>
      </select>
    </label>}
  </li>;
}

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

export function RosterScreenshotImport({ kind, title, alliance, activeLegion, storage, players, preferredIds, occurrenceIds, onSave, onRememberOcrAlias, children, onContinueTeams, extractionInstructions, onSaveExtractionInstructions, actionMode }) {
  const sessionKey = kind + ':' + alliance;
  const [session, setSession] = useState(null);
  const latest = useRef(null);
  const eventIds = useRef(occurrenceIds);
  eventIds.current = occurrenceIds;
  const [loading, setLoading] = useState(true);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [review, setReview] = useState(null);
  const [pasteErrors, setPasteErrors] = useState([]);
  const [promptDraft, setPromptDraft] = useState(null);
  const [promptSaving, setPromptSaving] = useState(false);
  const prompt = buildExtractionPrompt(extractionInstructions);
  async function savePrompt(value) {
    setPromptSaving(true);
    try {
      const result = await onSaveExtractionInstructions(value);
      if (!result || result.error) throw Error(result?.error || 'Could not save instructions.');
      setPromptDraft(null);
      setPasteStatus('Instructions saved on this device. Shared workspace sync will update other devices.');
    } catch (error) { setPasteStatus(error.message || 'Could not save instructions.'); }
    finally { setPromptSaving(false); }
  }
  const [pasteStatus, setPasteStatus] = useState('');
  const [method, setMethod] = useState('paste');
  const [job, setJob] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState(() => {
    try { const value = localStorage.getItem('3573-ocr-import-mode'); return ['powers', 'roles', 'both'].includes(value) ? value : 'powers'; }
    catch { return 'powers'; }
  });
  const [evidenceCache, setEvidenceCache] = useState(null);
  useEffect(() => {
    if (!review) { setEvidenceCache(null); return; }
    const cache = new Map();
    for (const source of review.sources ?? []) {
      if (!source.file || cache.has(source.file)) continue;
      const url = URL.createObjectURL(source.file);
      cache.set(source.file, { url, ratio: null, image: null });
    }
    setEvidenceCache(cache);
    return () => { for (const entry of cache.values()) { if (entry.image) entry.image.src = ''; URL.revokeObjectURL(entry.url); } };
  }, [review]);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [powerOnly, setPowerOnly] = useState(false);
  const workspaceRef = useRef(null);
  const launchRef = useRef(null);
  const picker = useRef(null);
  const mounted = useRef(false);
  const writes = useRef(Promise.resolve());
  const saving = useRef(false);
  const [checkingPending, setCheckingPending] = useState(false);
  const [pendingStatus, setPendingStatus] = useState('');
  const run = useRef(null);
  const warmReader = useRef(null);
  const retryBusy = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    readScreenshotSession(sessionKey).then(value => {
      if (!active) return;
      latest.current = restorePaste(value, kind, alliance) ?? null;
      setSession(latest.current);
      if (['powers', 'roles', 'both'].includes(value?.mode)) setMode(value.mode);
      if (value?.items?.length) setMethod('screenshots');
    }).catch(() => {
      if (!active) return;
      setRecoveryFailed(true);
      setRecoveryError('Could not read saved imports on this device. Reload before importing.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      mounted.current = false;
      if (run.current) run.current.stopped = true;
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

  useEffect(() => {
    if (!workspaceOpen) return;
    return () => {
      const pending = warmReader.current;
      warmReader.current = null;
      if (pending) void pending.then(worker => worker?.terminate()).catch(() => {});
    };
  }, [workspaceOpen, sessionKey]);

  function checkpoint(next) {
    latest.current = next;
    if (mounted.current) setSession(next);
    writes.current = writes.current.catch(() => {}).then(() => writeScreenshotSession(sessionKey, next));
    writes.current.catch(() => {
      if (mounted.current) setRecoveryError('Could not store this import on this device. Keep this tab open to continue.');
    });
    return writes.current;
  }

  function chooseMode(value) {
    setMode(value);
    try { localStorage.setItem('3573-ocr-import-mode', value); } catch {}
    if (latest.current) checkpoint({ ...latest.current, mode: value });
  }

  function prewarmReader() {
    if (warmReader.current || run.current) return;
    warmReader.current = import('./readRosterScreenshot.js').then(m => m.createRosterReader()).catch(() => null);
  }

  async function chooseFiles(event) {
    const incoming = [...event.target.files];
    event.target.value = '';
    if (!incoming.length || run.current) return;
    prewarmReader();
    const files = latest.current?.items ?? [];
    const valid = incoming.filter(file => allowedTypes.has(file.type) && file.size <= 15 * 1024 * 1024);
    const warnings = [];
    if (valid.length !== incoming.length) warnings.push('Choose PNG, JPEG or WebP screenshots up to 15 MB each.');
    const byId = new Map(files.map(item => [item.id, item]));
    setJob('Checking screenshots…');
    try {
      for (const file of valid) {
        const id = await screenshotId(file);
        if (byId.has(id)) continue;
        if (byId.size >= maxFiles) { warnings.push('A batch can contain up to 25 screenshots.'); break; }
        byId.set(id, { id, file });
      }
      if (byId.size < files.length + valid.length && byId.size < maxFiles) warnings.push('Duplicate screenshots were skipped.');
      if (mounted.current && byId.size) {
        checkpoint({ ...latest.current, items: [...byId.values()], mode, hasNewScreenshots: byId.size > files.length, occurrenceIds: latest.current?.occurrenceIds ?? eventIds.current });
      }
    } catch {
      warnings.push('Could not read the selected files.');
    } finally {
      if (mounted.current) {
        setError(warnings.join(' '));
        setJob('');
      }
    }
  }

  async function rereadUsername(file, bounds) {
    if (retryBusy.current || run.current) throw new Error('Reader busy');
    retryBusy.current = true;
    const pending = warmReader.current;
    warmReader.current = null;
    let worker, healthy = false;
    try {
      const { createRosterReader, retryRosterUsername } = await import('./readRosterScreenshot.js');
      worker = (pending ? await pending : null) || await createRosterReader();
      const name = await retryRosterUsername(file, bounds, worker);
      healthy = true;
      return name;
    } finally {
      retryBusy.current = false;
      if (worker && healthy && mounted.current && !warmReader.current && !run.current) warmReader.current = Promise.resolve(worker);
      else if (worker) await worker.terminate();
    }
  }

  async function scan(restart = false) {
    if (run.current || retryBusy.current || !latest.current) return;
    const task = { stopped: false };
    run.current = task;
    let batch = latest.current;
    if (restart) {
      batch = { mode, items: batch.items.map(({ id, file }) => ({ id, file })), occurrenceIds: eventIds.current };
      checkpoint(batch);
    }
    batch = { ...batch, scanStarted: true, hasNewScreenshots: false };
    checkpoint(batch);
    const todo = batch.items.filter(item => !item.reading);
    const workers = [];
    setError('');
    setJob('Loading multilingual screenshot reader…');
    try {
      const { createRosterReader, readRosterScreenshot } = await import('./readRosterScreenshot.js');
      if (task.stopped) return;
      const cores = navigator.hardwareConcurrency || 2;
      const mobile = matchMedia('(pointer: coarse)').matches;
      const count = Math.min(todo.length, cores <= 2 ? 1 : mobile ? 2 : 3);
      const warm = count ? warmReader.current : null;
      if (warm) warmReader.current = null;
      const initialised = await Promise.allSettled(Array.from({ length: count }, (_, i) => i === 0 && warm ? warm.then(worker => worker || createRosterReader()) : createRosterReader()));
      for (const result of initialised) if (result.status === 'fulfilled') workers.push(result.value);
      if (todo.length && !workers.length) throw new Error('No reader available');
      let next = 0;
      await Promise.all(workers.map(async worker => {
        while (next < todo.length) {
          if (task.stopped || !mounted.current || !sameEvent(batch.occurrenceIds, eventIds.current)) break;
          const item = todo[next++];
          const complete = batch.items.filter(candidate => candidate.reading).length;
          setJob('Scanning screenshots · ' + complete + ' of ' + batch.items.length + ' read');
          let outcome;
          try {
            const reading = await readRosterScreenshot(worker, item.file, kind);
            outcome = reading.rows.length ? { reading, error: '' } : { reading: null, partial: reading.partial, error: 'No complete player rows found.' };
          } catch (failure) {
            outcome = { error: failure.message?.startsWith('Use ') ? failure.message : 'Could not read this screenshot.' };
          }
          if (!mounted.current || !sameEvent(batch.occurrenceIds, eventIds.current)) break;
          batch = { ...batch, items: batch.items.map(candidate => candidate.id === item.id ? { ...item, ...outcome } : candidate) };
          checkpoint(batch);
          await writes.current.catch(() => {});
        }
      }));
    } catch {
      if (mounted.current && !task.stopped) setError('Could not load the screenshot reader. Try scanning again.');
    } finally {
      if (workers.length && !task.stopped && mounted.current && sameEvent(batch.occurrenceIds, eventIds.current) && !warmReader.current) {
        warmReader.current = Promise.resolve(workers.shift());
      }
      await Promise.allSettled(workers.map(worker => worker.terminate()));
      run.current = null;
      if (mounted.current) setJob('');
    }
  }

  async function returnToReview() {
    if (saving.current || !latest.current?.pendingImport) return;
    if (!window.confirm('Stop checking this save? It may already have been applied. Review the current roster before importing again. Your draft will be retained.')) return;
    const previous = latest.current;
    saving.current = true;
    setCheckingPending(true);
    try {
      await checkpoint({ ...previous, pendingImport: null });
      setPendingStatus('Previous save status is unknown. Check current roster values before importing again.');
    } catch {
      latest.current = previous;
      if (mounted.current) setSession(previous);
      setPendingStatus('Could not update the saved import receipt.');
    } finally {
      saving.current = false;
      setCheckingPending(false);
    }
  }

  async function checkPending() {
    const pending = latest.current?.pendingImport;
    if (saving.current || !pending) return;
    setCheckingPending(true);
    try {
      const result = await saveOnce(pending);
      setPendingStatus(result?.error || result?.message || 'Shared confirmation unavailable.');
    } catch {
      setPendingStatus('Could not verify the shared save. Check again later.');
    } finally {
      setCheckingPending(false);
    }
  }

  async function saveOnce(action, importMethod = method) {
    if (powerOnly && action.roleChanges?.length) return { error: 'Power-only imports cannot change registration.' };
    const previous = latest.current;
    const pending = previous?.pendingImport;
    if (pending && JSON.stringify(pending) !== JSON.stringify(action)) return { error: 'A previous import is awaiting verification. Check its save status first.', pending: true };
    if (saving.current) return { error: 'An import is already being saved.' };
    if (!pending && action.expectedOccurrenceId !== eventIds.current[action.legion]) return { error: 'The event changed. Match the list for the current event before importing.' };
    const ids = [...new Set([...action.powers, ...(action.roleChanges ?? [])].map(row => row.id))];
    const effectiveMethod = pending ? previous.pendingImportMethod : importMethod;
    const savedField = effectiveMethod === 'paste' ? 'pastedSavedIds' : 'savedIds';
    if (!pending && ids.some(id => previous?.[savedField]?.includes(id))) return { error: 'A selected player was already imported from this batch. Skip the duplicate reading.' };

    saving.current = true;
    try {
      if (!pending) {
        try {
          await checkpoint({ ...previous, pendingImport: action, pendingImportMethod: importMethod });
        } catch {
          latest.current = previous;
          if (mounted.current) setSession(previous);
          return { error: 'Could not store the import receipt. The save was not submitted.' };
        }
      }

      let result;
      try {
        result = await onSave(action, { verifyOnly: !!pending });
      } catch {
        return { error: 'Shared confirmation is pending. Check save status before importing again.', pending: true };
      }
      if (result?.error && (pending || result.pending)) return { ...result, pending: true };
      if (result?.error || result?.message) {
        const next = { ...latest.current, pendingImport: null };
        if (!result.error) next[savedField] = [...new Set([...(next[savedField] ?? []), ...ids])];
        const receipt = latest.current;
        try {
          await checkpoint(next);
        } catch {
          latest.current = receipt;
          if (mounted.current) setSession(receipt);
          return { error: 'Could not update the saved import receipt. Check save status before importing again.', pending: true };
        }
        return result;
      }
      return { error: 'Shared confirmation is pending. Check save status before importing again.', pending: true };
    } finally {
      saving.current = false;
    }
  }

  const paste = session?.pasteText ?? '';
  const pasteGroups = session?.pasteGroups ?? [];
  const pasteStale = pasteGroups.some(group => group.context?.expectedOccurrenceId !== occurrenceIds[group.legion]);
  const draft = review && session?.pasteDrafts?.[review.legion];

  const items = session?.items ?? [];
  const screenshotStale = !!session && !sameEvent(session.occurrenceIds, occurrenceIds);
  const matcher = useMemo(() => createScreenshotMatcher(players, alliance, preferredIds), [players, alliance, preferredIds]);
  const screenshotGroups = useMemo(() => [activeLegion, activeLegion === 1 ? 2 : 1].map(legion => {
    const sources = items.filter(item => (item.reading?.legion ?? item.destination) === legion && item.reading);
    const readings = sources.map(item => item.reading);
    const rows = combineScreenshotRows(readings, name => matcher(name).player?.id);
    return { legion, sources, rows, counts: registrationCountReview(readings, rows) };
  }).filter(group => group.rows.length), [activeLegion, items, matcher]);
  const read = items.filter(item => item.reading).length;

  function reviewPaste() {
    const { rows, errors } = parseRosterPaste(paste, activeLegion);
    setPasteErrors(errors);
    setPasteStatus(!rows.length && !errors.length ? 'Paste at least one player row.' : '');
    if (errors.length || !rows.length) return;
    const byLegion = [activeLegion, activeLegion === 1 ? 2 : 1].map(legion => ({
      legion,
      rows: rows.filter(row => row.legion === legion),
      context: { kind, alliance, legion, expectedOccurrenceId: eventIds.current[legion] },
    })).filter(group => group.rows.length);
    checkpoint({ ...latest.current, paste: null, pasteGroups: byLegion, pasteDrafts: {}, pastedSavedIds: [] });
    if (byLegion.length === 1) setReview(byLegion[0]);
  }

  function closeWorkspace() {
    setReview(null);
    setWorkspaceOpen(false);
  }

  return <section className="screenshot-import" aria-label="Roster import" style={actionMode==='' ? {display:'none'} : undefined}>
    {(actionMode===undefined||actionMode==='add')&&<button ref={launchRef} type="button" className="screenshot-primary" onClick={() => {setPowerOnly(false);setWorkspaceOpen(true)}}>Import roster</button>}
    {(actionMode===undefined||actionMode==='power')&&<button type="button" onClick={()=>{setPowerOnly(true);setWorkspaceOpen(true)}}>Paste troop power only</button>}
    {workspaceOpen && createPortal(<section ref={workspaceRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Roster import workspace" className="stage9-import-workspace">
      <header className="stage9-import-header"><div><small>{title} · {alliance} · Legion {review?.legion ?? activeLegion}</small><h2>{powerOnly?'Import troop power':'Import roster'}</h2></div><button type="button" disabled={checkingPending || !!job} onClick={closeWorkspace}>Close</button></header>
      <div className="stage9-import-content">
        {loading && <p role="status">Restoring saved imports…</p>}
        {session?.pendingImport && !review ? <div className="stage9-summary">
          <h3 className="stage9-page-title">Awaiting confirmation</h3>
          <p>Check the shared save before submitting another import.</p>
          <p>{title} · {alliance} · Legion {session.pendingImport.legion}</p>
          <p role="status">{pendingStatus}</p>
          <div className="stage9-action-footer">
            <button type="button" className="screenshot-primary" disabled={checkingPending || saving.current} onClick={checkPending}>{checkingPending ? 'Checking shared save…' : 'Check save status'}</button>
            <button type="button" disabled={checkingPending || saving.current} onClick={returnToReview}>Return to review</button>
          </div>
        </div> : <>
        {!review && !job && <div className="compact-methods" role="group" aria-label="Import method">
          <button type="button" aria-pressed={method === 'paste'} onClick={() => setMethod('paste')}>Paste player list</button>
          <button type="button" aria-pressed={method === 'screenshots'} onClick={() => setMethod('screenshots')}>Upload screenshots</button>
        </div>}
        <input ref={picker} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" aria-label="Troop power screenshots"
          disabled={loading || recoveryFailed || !!job || !!review} onChange={chooseFiles}/>
        {!review && method === 'paste' && <section className="compact-paste">
          <label>Player list<textarea rows={6} value={paste} placeholder={rosterPasteHeader} disabled={loading || recoveryFailed || saving.current} onChange={event => {
            checkpoint({ ...latest.current, paste: null, pasteText: event.target.value, pasteGroups: null, pasteDrafts: {}, pastedSavedIds: [] });
            setPasteErrors([]);
            setPasteStatus('');
          }}/></label>
          <p>Use tabs, commas, pipes, or one username and troop power per line. Rows without a legion use Legion {activeLegion}.</p>
          <details><summary>Extract a list with AI</summary>
            <textarea readOnly rows={6} aria-label="AI extraction prompt" value={prompt}/>
            <button type="button" onClick={async () => {
              try { await navigator.clipboard.writeText(prompt); setPasteStatus('Extraction prompt copied.'); }
              catch { setPasteStatus('Select the extraction prompt and copy it manually.'); }
            }}>Copy extraction prompt</button>
            {onSaveExtractionInstructions && (promptDraft === null ? <button type="button" onClick={() => setPromptDraft(extractionInstructions || defaultExtractionInstructions)}>Edit instructions</button> : <div><label>Custom extraction instructions<textarea rows={10} maxLength={12000} value={promptDraft} onChange={e => setPromptDraft(e.target.value)}/></label><p>The TSV header and output requirements are protected.</p><button type="button" disabled={promptSaving || !promptDraft.trim()} onClick={() => savePrompt(promptDraft.trim())}>Save prompt</button><button type="button" disabled={promptSaving} onClick={() => setPromptDraft(null)}>Cancel</button><button type="button" disabled={promptSaving} onClick={() => savePrompt(null)}>Reset to default</button></div>)}
          </details>
          {pasteStale && <p role="alert">This draft is from a different event. Match the list again to review it for the current event.</p>}
          {pasteErrors.length > 0 && <ul role="alert">{pasteErrors.map(({ line, message }) => <li key={line}>Line {line}: {message}</li>)}</ul>}
          {pasteStatus && <p role="status">{pasteStatus}</p>}
          {!pasteStale && pasteGroups.length > 0 ? pasteGroups.map(group => <button key={group.legion} type="button" className="screenshot-primary" onClick={() => setReview(group)}>
            Review Legion {group.legion} · {group.rows.length} readings
          </button>) : <button type="button" className="screenshot-primary" disabled={loading || recoveryFailed || saving.current || !paste.trim()} onClick={reviewPaste}>{pasteStale ? 'Match list for current event' : 'Match players'}</button>}
        </section>}
        {method === 'screenshots' && <>
          {!review && <h3 className="stage9-page-title">{job ? 'Reading screenshots' : 'Import roster'}</h3>}
          {!loading && !review && !run.current && !powerOnly && <fieldset className="stage9-mode-options" disabled={!!job}><legend>What would you like to import?</legend>{[['powers','Troop powers only','Update troop powers without changing registrations.'],['roles','Registrations only','Review combatant and substitute assignments.'],['both','Troop powers and registrations','Review both types of changes together.']].map(([value,label,description])=><label key={value} className={mode===value?'selected':''}><input type="radio" name="screenshot-import-mode" value={value} checked={mode===value} onChange={()=>chooseMode(value)}/><span><strong>{label}</strong><small>{description}</small></span></label>)}</fieldset>}
          {!loading && !review && !run.current && <p className="stage9-protection">Your roster will not change until you review and confirm the import.</p>}
          {loading && <p role="status">Checking for a previous batch…</p>}
          {!loading && !items.length && <p>Select up to 25 screenshots. Include the legion heading. For rosters with a Legion Commander panel, use Paste player list.</p>}
          {!!items.length && !review && <>
            <div className="stage9-progress-panel"><h3>{job ? 'Processing screenshots' : read === items.length ? 'Screenshots ready' : 'Ready to scan'}</h3><p role="status">{read} of {items.length} screenshots read</p><progress aria-label="Screenshot processing progress" value={read} max={items.length}/>{job&&<p role="status">{job.startsWith("Scanning ")?"Reading player information…":job}</p>}</div>
            <div className="screenshot-secondary">
              <button type="button" disabled={!!job || !!review || recoveryFailed || screenshotStale || items.length >= maxFiles} onClick={() => picker.current?.click()}>Add screenshots</button>
              <button type="button" disabled={!!job || !!review} onClick={() => { checkpoint(null); setError(''); }}>Clear screenshots</button>
              {screenshotStale && <button type="button" disabled={!!job || !!review} onClick={() => scan(true)}>Scan for current event</button>}
            </div>
            {screenshotStale && <p role="alert">An event changed. Scan this batch again before importing.</p>}
            <details className="stage9-source-list"><summary>Screenshot details · {items.length} files</summary><ul className="screenshot-results">{items.map(item => <ScreenshotResult key={item.id} item={item} locked={!!review || !!job || screenshotStale}
              onLegion={destination => checkpoint({ ...session, items: items.map(candidate => candidate.id === item.id ? { ...candidate, destination } : candidate) })}/>)}</ul></details>
            {screenshotGroups.map(group => <button key={group.legion} type="button" className="screenshot-primary" disabled={!!job || !!review || screenshotStale}
              onClick={() => {setReview({ ...group, context: { kind, alliance, legion: group.legion, expectedOccurrenceId: session.occurrenceIds[group.legion] } });}}>
              Review Legion {group.legion} · {group.rows.length} readings
            </button>)}
          </>}
          {job && !review && !items.length && <p role="status">{job}</p>}
          {!loading && !review && (!items.length || run.current || read < items.length && !screenshotStale) && <div className="stage9-action-footer">
            {run.current ? <button type="button" className="screenshot-primary" disabled={run.current.stopped} onClick={() => { run.current.stopped = true; setJob('Stopping after current screenshot…'); }}>Stop scan</button> : !items.length ? <button type="button" className="screenshot-primary" disabled={!!job || recoveryFailed} onClick={() => picker.current?.click()}>Upload troop power</button> : <button type="button" className="screenshot-primary" disabled={!!job} onClick={() => scan()}>{items.some(item=>!item.reading&&item.error) ? 'Retry unread screenshots' : !session?.scanStarted ? 'Scan screenshots' : session?.hasNewScreenshots ? 'Scan new screenshots' : 'Resume scan'}</button>}
          </div>}
        </>}
        {error && <p role="alert" className="screenshot-error">{error}</p>}
        {recoveryError && <p role="alert">{recoveryError}</p>}
        {review && <EvidenceCache.Provider value={evidenceCache}><ScreenshotReview key={String(powerOnly)+':'+method+':'+review.legion} powerOnly={powerOnly} sources={[]} counts={[]} {...review} players={players} preferredIds={preferredIds} storage={storage} onSave={saveOnce} onRememberOcrAlias={onRememberOcrAlias}
          Evidence={method==='screenshots'?ScreenshotImage:undefined} PreloadEvidence={method==='screenshots'?ReviewEvidence:undefined} onRetryUsername={method==='screenshots'?rereadUsername:undefined}
          initialMode={method==='paste' ? (draft?.mode ?? (review.rows.some(row => row.power !== null) ? review.rows.some(row => row.registration !== 'unknown') ? 'both' : 'powers' : 'roles')) : (latest.current?.drafts?.[review.legion]?.mode ?? mode)}
          initialEdits={method==='paste' ? draft?.edits : latest.current?.drafts?.[review.legion]?.edits}
          onDraftChange={next => {
            if (method === 'paste') {
              if (!latest.current || JSON.stringify(latest.current.pasteDrafts?.[review.legion]) === JSON.stringify(next)) return;
              checkpoint({ ...latest.current, pasteDrafts: { ...latest.current.pasteDrafts, [review.legion]: next } });
              return;
            }
            if (!latest.current) return;
            const previous = latest.current.drafts?.[review.legion];
            if (JSON.stringify(previous) === JSON.stringify(next)) return;
            checkpoint({ ...latest.current, mode: next.mode, drafts: { ...latest.current.drafts, [review.legion]: next } });
            setMode(next.mode);
            try { localStorage.setItem('3573-ocr-import-mode', next.mode); } catch {}
          }}
          onContinueTeams={review.legion === activeLegion && onContinueTeams ? () => { closeWorkspace(); onContinueTeams(); } : undefined}
          onClose={() => setReview(null)}/></EvidenceCache.Provider>}
        {!session?.pendingImport && pendingStatus && !review && <p role="status">{pendingStatus}</p>}
        </>}
      </div>
    </section>, document.body)}
    {children}
  </section>;
}
