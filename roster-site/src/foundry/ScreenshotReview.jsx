import { useEffect, useMemo, useRef, useState } from 'react';
import { normaliseBulkName } from '../components/bulkImportModel.js';
import { eventAssignments, plannerSlot, EVENT_LIMITS } from '../../../src/services/eventPlanner.js';
import { plannerSlotWithPower } from '../../../src/services/eventPower.js';
import { readScreenshotPower } from './rosterScreenshotModel.js';
import { assignmentLabel, proposeScreenshotRegistration, prepareScreenshotImport, roleName, createScreenshotMatcher, suspiciousPowerChange } from './screenshotImportPlan.js';

import {createCurrentAvatarEvidence} from './currentAvatarEvidence.js';
import {screenshotAvatarEvidence} from './screenshotAvatarEvidence.js';
import {reviewAvatarSuggestions} from './reviewAvatarSuggestions.js';
import { ImportSteps } from './ImportPrepare.jsx';
import { ImportChangeReview } from './ImportChangeReview.jsx';
import { ImportSaveStatus } from '../importSave/ImportSaveStatus.jsx';
import { summariseImport } from '../importSave/reviewSummary.js';
import { newOperationId } from '../../../src/services/importOperations.js';

const roles = { combatant: 'Combatant', substitute: 'Substitute', unassigned: 'Unassigned', 'other-legion': 'Other legion', unknown: 'Not stated' };
const modeLabels = { powers: 'troop powers', roles: 'registrations', both: 'troop powers and registrations' };

export function ScreenshotReview({ context, rows, sources, players, preferredIds, storage, counts, onClose, onSave, Evidence, PreloadEvidence, initialMode = 'powers', powerOnly = false, initialEdits = {}, onDraftChange, onContinueTeams, avatarAssist = false, onRetryUsername, onRememberOcrAlias, heldCount = 0, onBackToList, initialOpenId = null }) {
  const [mode, setMode] = useState(powerOnly ? 'powers' : initialMode);
  const [edits, setEdits] = useState(initialEdits);
  const [filter, setFilter] = useState('all');
  const [preview, setPreview] = useState(null);
  const [working, setWorking] = useState(false);
  const [outcome,setOutcome]=useState(null);
  const operationId=useRef(null);
  const [status, setStatus] = useState('');
  const [done, setDone] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [openId, setOpenId] = useState(initialOpenId);
  const [editing, setEditing] = useState(false);
  const [editMatched,setEditMatched] = useState(false);
  const [aliasError,setAliasError]=useState(null);
  const [retrying,setRetrying]=useState(null);
  async function retryUsername(row){
    if(retrying)return;
    const evidence=row.evidence?.[0];if(!evidence)return;
    setRetrying(row.rowId);
    try{
      const name=await onRetryUsername(sources[evidence.sourceIndex]?.file,evidence.bounds);
      update(row.rowId,{retryNote:name?{name}:{message:'No additional username found.'}});
    }catch{update(row.rowId,{retryNote:{message:'Could not reread username. Search the roster manually.'}});}
    finally{setRetrying(null);}
  }
  const { alliance, legion, kind } = context;
  const target = plannerSlotWithPower(storage, kind, alliance, legion);
  const projected = { ...target.registrations };
  for (const change of preview?.action.roleChanges ?? []) projected[change.id] = change.role;
  const capacity = EVENT_LIMITS[kind];
  const assignments = useMemo(() => eventAssignments(storage, kind), [storage, kind]);
  const registeredIds=useMemo(()=>Object.keys(target.registrations).filter(id=>['join','sub'].includes(target.registrations[id])),[target.registrations]);
  const matcher=useMemo(()=>createScreenshotMatcher(players,alliance,preferredIds,registeredIds),[players,alliance,preferredIds,registeredIds]);
  const matches=useMemo(()=>rows.map(row=>{
    const original=matcher(row.name,{fid:row.fid,source:row.source});
    const names=[...new Set([...(row.nameAlternatives??[]),edits[row.rowId]?.retryNote?.name].filter(Boolean))];
    if(original.player || !names.length) return original;
    const alternatives=names.map(name=>matcher(name));
    const exactAlternatives=alternatives.flatMap(match=>match.player?[match.player]:[]);
    const candidates=[...new Map([...exactAlternatives,...original.candidates,...alternatives.flatMap(match=>match.candidates)].map(p=>[p.id,p])).values()].slice(0,8);
    return {...original,candidates,suggested:null};
  }),[rows,matcher,edits]);
  const playerById = useMemo(() => new Map(players.map(player => [player.id, player])), [players]);
  const evaluated = useMemo(()=>rows.map((row, index) => {
    const edit = edits[row.rowId] ?? {};
    const match = matches[index];
    const player = edit.playerId === undefined ? match.player : playerById.get(edit.playerId);
    const powerConflict = row.powerConflict?.length > 1;
    const powerText = edit.keepPower ? '' : edit.power ?? (powerConflict ? '' : String(row.power ?? ''));
    const power = powerText.trim() ? readScreenshotPower(powerText) : null;
    const conflict = row.conflict || mode !== 'roles' && powerConflict;
    const previousPower = target.powerByPlayer?.[player?.id] ?? (player?.hasPower ? player.power : null);
    const unusualPower = mode !== 'roles' && suspiciousPowerChange(previousPower,power);
    const powerPending = mode !== 'roles' && !edit.keepPower && (edit.power !== undefined && !edit.powerConfirmed || unusualPower && (edit.powerApproval?.previous !== previousPower || edit.powerApproval?.next !== power));
    const here=target.registrations[player?.id];
    const elsewhere=(assignments.get(player?.id)??[]).some(a=>a.alliance!==alliance||a.legion!==legion);
    const {proposedRole,registrationPending}=proposeScreenshotRegistration({row,player,here,elsewhere,alliance,edit,mode});
    const needsReview = powerPending || !player || conflict && !edit.checked || mode !== 'roles' && power === null && !edit.keepPower || registrationPending;
    return { row, edit, match, player, powerText, power, conflict, needsReview, powerPending, previousPower, unusualPower, registrationPending, proposedRole };
  }),[rows,edits,matches,playerById,target.powerByPlayer,target.registrations,mode,assignments,alliance,legion]);
  useEffect(() => { onDraftChange?.({ mode, edits }); }, [mode, edits]);
  const active = evaluated.filter(item => !item.edit.skip);
  const confirmed = active.filter(item => item.player);
  const destinations = new Map();
  const fidCounts = new Map();
  for (const {player,row} of active) {
    if (player) destinations.set(player.id, (destinations.get(player.id) ?? 0) + 1);
    if (row.fid) fidCounts.set(row.fid, (fidCounts.get(row.fid) ?? 0) + 1);
  }
  const duplicate = ({player,row}) => destinations.get(player?.id) > 1 || fidCounts.get(row.fid) > 1;
  const exceptions = active.filter(item => item.needsReview || duplicate(item));
  const visible = filter === 'all' ? evaluated : exceptions;
  const upcomingFiles = [...new Set(exceptions.slice(0,3).flatMap(item => item.row.evidence.slice(0,1).map(e => sources[e.sourceIndex]?.file)).filter(Boolean))];
  const avatarCache = useMemo(()=>createCurrentAvatarEvidence(),[]);
  const [avatarSuggestion,setAvatarSuggestion]=useState(null);
  useEffect(()=>()=>avatarCache.clear(),[avatarCache]);
  const avatarItem = evaluated.find(item => item.row.rowId === openId) ?? exceptions[0];
  const avatarRow=avatarItem?.row;
  const avatarCandidates=avatarItem?.match.candidates;
  const avatarSearch=avatarItem?.edit.search;
  useEffect(()=>{
    setAvatarSuggestion(null);
    if(!avatarAssist||preview||done||avatarItem?.player||avatarSearch||!avatarRow||!avatarCandidates?.length)return;
    const controller=new AbortController();
    const evidence=avatarRow.evidence?.[0];
    if(!evidence)return;
    (async()=>{
      const fingerprint=await screenshotAvatarEvidence(sources[evidence.sourceIndex]?.file,evidence.bounds);
      const result=await reviewAvatarSuggestions({fingerprint,candidates:avatarCandidates,referenceCache:avatarCache,signal:controller.signal});
      if(!controller.signal.aborted&&result)setAvatarSuggestion({rowId:avatarRow.rowId,...result});
    })().catch(()=>{});
    return ()=>controller.abort();
  },[avatarAssist,preview,done,avatarItem?.player,avatarRow,avatarCandidates,avatarSearch,sources,avatarCache]);
  const update = (id, patch) => {
    setEdits(previous => ({ ...previous, [id]: { ...previous[id], ...patch } }));
    operationId.current = null;
    setPreview(null);
  };
  useEffect(() => { if(!working&&!outcome&&!done)setPreview(null); }, [storage]);

  function prepare() {
    if (exceptions.length || active.some(item => !item.player || item.conflict && !item.edit.checked ||
      mode !== 'roles' && (item.powerText.trim() ? item.power === null : !item.edit.keepPower && (mode === 'powers' || item.row.powerConflict?.length > 1)))) {
      setStatus('Check each match and troop power, or skip players you don’t want to import.');
      return;
    }
    const result = prepareScreenshotImport(storage, context, confirmed.map(({ player, power, edit, proposedRole }) => ({
      id: player.id, name: player.name, alliance: player.alliance, power,
      previousPower: player.hasPower ? player.power : null, powerApproval: edit.powerApproval,
      role: proposedRole,
    })), mode);
    setStatus(result.error ?? '');
    // One stable id per prepared import: retrying the same review can never apply it twice.
    operationId.current ??= newOperationId();
    setPreview(result.error ? null : { ...result, action: { ...result.action, operationId: operationId.current } });
  }
  const SETTLE_LIMIT_MS = 70000;
  function finish(result) {
    setReceipt({ powers: preview.action.powers.length, roles: preview.action.roleChanges?.length ?? 0, excluded: evaluated.length-active.length, shared: result.state === 'fully-saved' });
    setStatus(result.state === 'fully-saved' ? 'Saved on this device · Synced with organisers' : 'Saved on this device. Other organisers can’t see these changes yet.');
    setDone(true);
  }
  // Every save runs through the saver, which bounds it. The watchdog only guards against the host never answering.
  async function runSave(operation = 'save') {
    if (working) return;
    setWorking(true);
    setStatus('');
    const action = preview.action;
    let timer;
    const watchdog = new Promise(resolve => { timer = setTimeout(() => resolve({ state: 'uncertain', reason: 'watchdog', operationId: action.operationId }), SETTLE_LIMIT_MS); });
    let result;
    try {
      result = await Promise.race([onSave(action, { operation }), watchdog]);
    } catch (error) {
      console.error('Import save host failed:', error?.stack || error);
      result = { state: 'uncertain', reason: 'unexpected', operationId: action.operationId };
    } finally {
      clearTimeout(timer);
      setWorking(false);
    }
    setOutcome(result);
    if (result.state === 'fully-saved') finish(result);
  }
  function backToReview() { setOutcome(null); setPreview(null); operationId.current = null; setStatus(''); }
  function onSaveAction(action) {
    if (action === 'retrySync') runSave('retrySync');
    else if (action === 'verify') runSave('verify');
    else if (action === 'tryAgain') runSave('save');
    else if (action === 'continueOffline') finish(outcome);
    else if (action === 'back') backToReview();
  }

  async function confirmIdentity(row, edit, id) {
    if (edit.remember && onRememberOcrAlias) {
      setWorking(true);
      setAliasError(null);
      try {
        const result=await onRememberOcrAlias(id,row.name);
        if(!result?.verified) throw Error(result?.error || 'Couldn’t confirm the spelling was saved.');
      } catch(error) {
        setAliasError({id:row.rowId,message:error.message});
        return;
      } finally { setWorking(false); }
    }
    update(row.rowId,{playerId:id,choice:null,search:'',remember:false,role:null,registrationReviewed:false,checked:false,powerApproval:null,powerConfirmed:false,keepPower:false});
    setEditing(false);
  }

  const stageHeading=done?'Roster updated':preview?'Review changes':'Review imported players';
  return <section className="ocr-review" aria-label="Review imported players">
    {PreloadEvidence && !done && !preview && <PreloadEvidence files={upcomingFiles}/>}
    <ImportSteps current={done || preview ? 3 : 2} />
    {!done && <h3 className="stage9-page-title">{stageHeading}</h3>}
    { done ? <div className="stage9-completion"><div className="stage9-completion-mark" aria-hidden="true">✓</div><h4>{receipt?.shared===false?'Saved on this device':'Import saved'}</h4><p role="status">{status}</p><div className="stage9-summary-grid"><div><strong>{receipt?.powers ?? 0}</strong><span>Troop power updates</span></div><div><strong>{receipt?.roles ?? 0}</strong><span>Registration updates</span></div></div><p>{receipt?.excluded ?? 0} players skipped. Registrations outside the submitted changes were not included in this import.</p><div className="stage9-action-footer">{onContinueTeams && <button type="button" className="screenshot-primary" onClick={onContinueTeams}>Continue to Teams</button>}<button type="button" className={!onContinueTeams?"screenshot-primary":undefined} onClick={onClose}>Done</button></div></div> : preview ? <>
      <section aria-label="Review import">
        {(() => {
          const summary = summariseImport(preview, { storage, kind, alliance, legion, unresolved: exceptions.length,
            excluded: evaluated.filter(item => item.edit.skip && item.player).map(item => ({ id: item.player.id, name: item.player.name, rowId: item.row.rowId })) });
          const rowOf = id => evaluated.find(item => item.player?.id === id)?.row.rowId;
          return <>
            <ImportChangeReview summary={summary} alliance={alliance} legion={legion}
              totals={{ capacity, source: { join: rows.filter(row => row.registration === 'combatant').length, sub: rows.filter(row => row.registration === 'substitute').length },
                matched: { join: evaluated.filter(item => item.player && !item.edit.skip && (item.edit.role ?? (item.row.registration === 'combatant' ? 'join' : null)) === 'join').length, sub: evaluated.filter(item => item.player && !item.edit.skip && (item.edit.role ?? (item.row.registration === 'substitute' ? 'sub' : null)) === 'sub').length },
                projected: { join: Object.values(projected).filter(value => value === 'join').length, sub: Object.values(projected).filter(value => value === 'sub').length } }} disabled={working || !!outcome} total={new Set(preview.changes.map(change => change.id)).size}
              heldCount={heldCount} onExclude={id => { const rowId = rowOf(id); if (rowId) { update(rowId, { skip: true }); setFilter('all'); } }}
              onRestore={id => { const item = evaluated.find(entry => entry.player?.id === id); if (item) update(item.row.rowId, { skip: false }); }}/>
          </>;
        })()}
        <p className="ri-places">Other registrations aren’t changed.</p>
        {outcome || working
          ? <ImportSaveStatus outcome={outcome} busy={working} onAction={onSaveAction}/>
          : <div className="stage9-action-footer"><button type="button" className="screenshot-primary" onClick={() => runSave('save')}>{preview.changes.some(change => change.destructive) ? 'Confirm moves and removals' : 'Save import'}</button>
            <button type="button" onClick={() => setPreview(null)}>Keep reviewing</button></div>}
      </section>
      {status && <p role="alert">{status}</p>}
    </> : <>
      {heldCount > 0 && <div className="ri-held-banner" role="status"><span><strong>{heldCount} {heldCount === 1 ? 'entry is' : 'entries are'} held back.</strong> {heldCount === 1 ? 'It isn’t' : 'They aren’t'} part of this import until you resolve {heldCount === 1 ? 'it' : 'them'}.</span>{onBackToList && <button type="button" onClick={onBackToList}>Back to list</button>}</div>}
      <p className="stage9-review-counts" role="status">{rows.length} imported · <span className="ri-count-good">{destinations.size} matched</span> · <span className="ri-count-warn">{exceptions.length} to check</span>{evaluated.length > active.length ? ' · '+(evaluated.length-active.length)+' skipped' : ''}</p>
      <div className="compact-methods" role="group" aria-label="Filter players">
        <button type="button" aria-pressed={filter==='review'} onClick={()=>setFilter('review')}>To check</button>
        <button type="button" aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>All players</button>
      </div>
      <fieldset className="compact-review-list" disabled={working} aria-label="Imported players">
        {visible.map(item => {
          const { row, edit, match, player, powerText, power, powerPending, previousPower, unusualPower, conflict, needsReview, registrationPending, proposedRole } = item;
          const title = row.name || 'Name not read';
          const requiresReview = needsReview || duplicate(item);
          const showFields = !edit.skip && openId === row.rowId && (requiresReview || editing);
          const changing = showFields && editing;
          const actionable = edit.skip || requiresReview || editMatched || showFields;
          const Summary = actionable ? 'button' : 'div';
          const label = edit.skip ? 'Restore' : showFields ? 'Close details for' : requiresReview ? 'Review' : 'Edit';
          const toggle = event => {
            if (edit.skip) { update(row.rowId,{skip:false}); return; }
            setEditing(!requiresReview && !showFields);
            setOpenId(showFields ? null : row.rowId);
            const button = event.currentTarget;
            if (!showFields) requestAnimationFrame(()=>button.scrollIntoView({block:'nearest'}));
          };
          const query = String(edit.search ?? '').trim().toLocaleLowerCase();
          const normalized = normaliseBulkName(query);
          const candidates = query ? players.filter(candidate =>
            [candidate.name, candidate.playerId, candidate.id, ...(candidate.searchFields ?? [])].some(value =>
              String(value ?? '').toLocaleLowerCase().includes(query) ||
              normalized && normaliseBulkName(value).includes(normalized))).slice(0,8) : match.candidates;
          const choice = edit.choice ?? (!query && !player ? match.suggested?.id : null);
          const here = target.registrations[player?.id];
          const current = assignments.get(player?.id) ?? [];
          return <article key={row.rowId} data-imported-name={title} className={showFields?'compact-review-item is-expanded':'compact-review-item'}>
            <Summary className="compact-review-row" {...(actionable ? {
              type:'button', 'aria-label':label+' '+title,
              'aria-expanded':edit.skip ? undefined : showFields, 'aria-describedby':'reading-power-'+row.rowId, onClick:toggle,
            } : {})}>
              <span aria-label={edit.skip?'Skipped':requiresReview?'Check match':'Player found'} className={requiresReview?'compact-review-warning':'compact-review-check'}>{edit.skip?'↷':requiresReview?'!':'✓'}</span>
              <span className="compact-review-id"><strong title={player?.name || title}>{player?.name || title}</strong>
                <small data-tone={edit.skip||requiresReview?'attention':(edit.role ?? proposedRole ?? here)==='join'?'confirmed':undefined}>{edit.skip?'Set aside':requiresReview?'Confirm identity':roleName(edit.role ?? proposedRole ?? here ?? '')}</small></span>
              <span id={'reading-power-'+row.rowId} className="compact-review-power">{power?.toLocaleString() ?? '—'}</span>
              {actionable && <span className="compact-review-chevron" aria-hidden="true">{edit.skip?'Restore':showFields?'⌃':'›'}</span>}
            </Summary>
            {showFields && <div className="ocr-reading-fields">
              {player && player.name !== title && <p>Imported name: <strong>{title}</strong></p>}
              {match.idConflict && <p role="alert">Check player ID {row.fid} against the imported username before selecting a player.</p>}
              {duplicate(item) && <p role="alert">This player appears more than once. Keep one or change the match.</p>}
              {row.evidence.map(({ sourceIndex, bounds }) => <details key={sourceIndex+':'+bounds?.top}>
                <summary>Screenshot evidence</summary><Evidence file={sources[sourceIndex].file} bounds={bounds}/>
              </details>)}
              {row.otherLegion > 0 && <p>Dispatched to Legion {row.otherLegion}</p>}
              {(row.voted || row.battleRequest) && <p>{[row.voted && 'Voted', row.battleRequest && 'Battle Request'].filter(Boolean).join(' · ')}</p>}
              {(!player || changing) ? <>
                {row.nameAlternatives?.length > 0 && <p>Other possible names: {row.nameAlternatives.join(' · ')}</p>}
                {onRetryUsername && !player && row.evidence.length > 0 && <button type="button" disabled={!!retrying} onClick={()=>retryUsername(row)}>{retrying===row.rowId?'Rereading username…':'Reread username'}</button>}
                {edit.retryNote && <p role="status">{edit.retryNote.name?'Additional reading: '+edit.retryNote.name:edit.retryNote.message}</p>}
                <label>Search roster for {title}<input type="search" value={edit.search ?? ''} onChange={event=>update(row.rowId,{search:event.target.value,choice:null,remember:false})}/></label>
                {candidates.map(candidate => <button key={candidate.id} type="button" className="stage9-candidate-card" aria-pressed={candidate.id === choice}
                  onClick={()=>update(row.rowId,{choice:candidate.id,remember:false})}>
                  <span className="stage9-candidate-identity"><strong>{candidate.name}</strong><small>{candidate.alliance || 'Alliance unknown'} · ID {candidate.playerId || candidate.id}{candidate.furnaceLevel ? ' · '+candidate.furnaceLevel : ''}</small></span>
                  {avatarAssist && !query && avatarSuggestion?.rowId===row.rowId && avatarSuggestion?.candidateId===candidate.id && <small>Avatar similarity</small>}
                </button>)}
                {choice && onRememberOcrAlias && row.name?.trim() && <label><input type="checkbox" checked={!!edit.remember} onChange={event=>update(row.rowId,{remember:event.target.checked})}/> Remember this spelling for future imports</label>}
                {aliasError?.id === row.rowId && <p role="alert">{aliasError.message}</p>}
                <button type="button" disabled={!choice} onClick={()=>confirmIdentity(row,edit,choice)}>Confirm match</button>
              </> : <button type="button" onClick={()=>setEditing(true)}>Change match</button>}
              {player && mode !== 'roles' && (powerPending || conflict || power === null || changing) && <>
                <div className="stage9-registration-comparison"><div><small>Existing troop power</small><strong>{previousPower?.toLocaleString() ?? 'Not recorded'}</strong></div><div><small>Proposed troop power</small><strong>{power?.toLocaleString() ?? 'Unreadable'}</strong></div></div>
                {unusualPower && <p className="stage9-power-warning" role="alert">Unusually large change: {previousPower.toLocaleString()} → {power.toLocaleString()}. Check the troop power units.</p>}
                <label>Troop power for {title}<input inputMode="decimal" value={powerText} onChange={event=>update(row.rowId,{power:event.target.value,keepPower:false,powerConfirmed:false})}/></label>
                {row.powerConflict?.length > 1 && <div className="ocr-power-choices" aria-label="Competing troop powers">
                  {row.powerConflict.map(value=><button type="button" key={value} aria-pressed={powerText===String(value)} onClick={()=>update(row.rowId,{power:String(value),keepPower:false,powerConfirmed:false})}>{value.toLocaleString()}</button>)}
                </div>}
                <button type="button" disabled={power===null} onClick={()=>{update(row.rowId,{powerConfirmed:true,powerApproval:{previous:previousPower,next:power}});setEditing(false);}}>Confirm troop power</button>
                {row.source==='paste' && <button type="button" onClick={()=>{update(row.rowId,{keepPower:true});setEditing(false);}}>{power===null && previousPower==null ? 'Continue without troop power' : 'Keep existing troop power'}</button>}
              </>}
              {player && mode !== 'powers' && (registrationPending || changing) && <>
                <div className="stage9-registration-comparison"><div><small>Imported registration</small><strong>{roles[row.registration] || 'Unknown'}</strong></div><div><small>Existing registration</small><strong>{current.length ? current.map(assignmentLabel).join(' / ') : roleName(here || '')}</strong></div></div>
                <select aria-label={'Registration for '+title} value={edit.role ?? proposedRole ?? ''} onChange={event=>update(row.rowId,{role:event.target.value,registrationReviewed:false})}>
                  <option value="">Keep existing</option><option value="join">Legion {legion} combatant</option>
                  <option value="sub">Legion {legion} substitute</option>
                  {here && <option value="remove">Remove Legion {legion} registration</option>}
                </select>
                <button type="button" onClick={()=>{update(row.rowId,{role:edit.role ?? '',registrationReviewed:true});setEditing(false);}}>{edit.role?'Confirm registration':'Keep existing registration'}</button>
              </>}
              {conflict && <label><input type="checkbox" checked={!!edit.checked} onChange={event=>update(row.rowId,{checked:event.target.checked})}/> I’ve checked this player.</label>}
              <button type="button" onClick={()=>{update(row.rowId,{skip:true});setOpenId(null);}}>Skip this player</button>

            </div>}
          </article>;
        })}
      </fieldset>
      {filter==='review' && !exceptions.length && <p>Everything is ready to import.</p>}
      <details className="stage9-review-options"><summary>Review options</summary><label>Import mode
        <select value={mode} disabled={working || powerOnly} onChange={event=>{setMode(event.target.value);setPreview(null);}}>
          <option value="powers">Troop powers only</option>
          <option value="roles">Registrations only</option>
          <option value="both">Troop powers and registrations</option>
        </select>
      </label>
      <label><input type="checkbox" checked={editMatched} onChange={event=>setEditMatched(event.target.checked)}/> Show edit controls for matched players</label>
      {counts.length>0 && <details><summary>Registration totals and coverage</summary>
        {counts.map(count=><p key={count.role}>{roles[count.role]} · In list {count.conflict?'totals conflict':count.expected??'unreadable'} · Read {count.detected} · Player found {new Set(confirmed.filter(item=>item.row.registration===count.role&&(!item.conflict||item.edit.checked)).map(item=>item.player.id)).size}</p>)}
      </details>}
      </details>
      {status && <p role="alert">{status}</p>}
      <div className="stage9-action-footer">
        <button type="button" className="screenshot-primary" disabled={working || !active.length || !!exceptions.length} onClick={prepare}>Review {modeLabels[mode]} changes</button>
        <button type="button" disabled={working} onClick={onClose}>Back to import</button>
      </div>
    </>}
  </section>;
}
