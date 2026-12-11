import { useId, useState } from 'react';
import { describeEntry } from './rosterImportAnalysis.js';
import { validateEntryFields, rosterPasteHeader } from './parseRosterPaste.js';
import './rosterImportPrepare.css';

const registrationOptions = ['Combatant', 'Substitute', 'Unassigned', 'Other legion'];
const registrationText = {combatant: 'Combatant', substitute: 'Substitute', unassigned: 'Unassigned', 'other-legion': 'Other legion'};

export function ImportSteps({ current = 1 }) {
  const steps = ['Prepare', 'Match', 'Review'];
  return <ol className="ri-steps" aria-label="Import steps">
    {steps.map((label, i) => <li key={label} aria-current={i + 1 === current ? 'step' : undefined} data-state={i + 1 < current ? 'done' : i + 1 === current ? 'current' : 'todo'}>{i + 1}. {label}</li>)}
  </ol>;
}

function EntryBox({ row, label }) {
  const d = describeEntry(row);
  return <div className="ri-entry">
    {label && <small>{label}</small>}
    <strong>{d.name}</strong>
    <div><span>{d.power}</span><span>{d.registration}</span></div>
  </div>;
}

function fieldsOf(row) {
  return { name: row.name ?? '', power: row.power == null ? '' : String(row.power), legion: String(row.legion ?? ''), registration: registrationText[row.registration] ?? '' };
}

// Edits one or more entries in place. Uses the importer's own validation, so a fixed row obeys
// exactly the rules of a pasted one.
function EntryEditor({ items, defaultLegion, onSave, onCancel, title }) {
  const [values, setValues] = useState(() => items.map(item => item.fields ?? fieldsOf(item.row)));
  const [errors, setErrors] = useState([]);
  const uid = useId();
  const set = (i, patch) => { setValues(v => v.map((value, j) => j === i ? { ...value, ...patch } : value)); setErrors([]); };
  function save() {
    const found = values.map(value => validateEntryFields(value, defaultLegion).error ?? null);
    if (found.some(Boolean)) { setErrors(found); return; }
    onSave(items.map((item, i) => ({ rowId: item.rowId, raw: item.raw, fields: values[i] })));
  }
  return <form className="ri-editor" onSubmit={event => { event.preventDefault(); save(); }} aria-label={title}>
    {items.map((item, i) => {
      const prefix = uid + i;
      return <fieldset key={item.rowId}>
        <legend>{items.length > 1 ? 'Entry ' + (i + 1) : 'Player details'}</legend>
        <label>Username<input value={values[i].name} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={e => set(i, { name: e.target.value })} /></label>
        <div className="ri-editor-pair">
          <label>Troop power<input inputMode="numeric" value={values[i].power} placeholder="Not recorded" aria-invalid={errors[i]?.field === 'power' || undefined} aria-describedby={errors[i] ? prefix + 'e' : undefined} onChange={e => set(i, { power: e.target.value })} /></label>
          <label>Legion<select value={values[i].legion} onChange={e => set(i, { legion: e.target.value })}><option value="1">1</option><option value="2">2</option></select></label>
        </div>
        <label>Registration<select value={values[i].registration} onChange={e => set(i, { registration: e.target.value })}>
          <option value="">Not stated</option>{registrationOptions.map(o => <option key={o}>{o}</option>)}
        </select></label>
        {errors[i] && <p id={prefix + 'e'} className="ri-error" role="alert">{errors[i].message}</p>}
      </fieldset>;
    })}
    <div className="ri-actions"><button type="submit" className="ri-primary">Save changes</button><button type="button" onClick={onCancel}>Cancel</button></div>
  </form>;
}

function ExceptionCard({ exception, defaultLegion, handlers }) {
  const [editing, setEditing] = useState(false);
  const { kind } = exception;
  const rows = exception.rows ?? [];
  const items = kind === 'malformed'
    ? [{ rowId: exception.rowId, raw: exception.raw, fields: exception.draft }]
    : rows.map(row => ({ rowId: row.rowId, raw: row.raw, row }));
  const saveEdits = changes => { handlers.onEdit(changes); setEditing(false); };
  return <article className="ri-card" data-kind={kind} aria-label={exception.title + ' — ' + exception.description}>
    <header><span className="ri-icon" aria-hidden="true">!</span><h3>{exception.title}</h3></header>
    <p>{exception.description}</p>
    {kind === 'malformed' && <p className="ri-source"><span>As pasted</span><code>{exception.raw.replace(/\t/g, ' ⇥ ') || '(empty)'}</code></p>}
    {editing
      ? <EntryEditor title={exception.title} items={items} defaultLegion={defaultLegion} onSave={saveEdits} onCancel={() => setEditing(false)} />
      : <>
        {kind === 'duplicate' && <EntryBox row={exception.recommended} label={exception.variant === 'partial' ? 'Recommended entry' : 'Combined entry'} />}
        {(kind === 'conflict') && <ul className="ri-choices">{rows.map(row => <li key={row.rowId}>
          <EntryBox row={row} />
          <button type="button" onClick={() => handlers.onDecide(exception.id, { action: 'use', line: row.line })}>Use this entry</button>
        </li>)}</ul>}
        <div className="ri-actions">
          {kind === 'duplicate' && <button type="button" className="ri-primary-outline" onClick={() => handlers.onDecide(exception.id, { action: 'keep-recommended' })}>{exception.variant === 'partial' ? 'Keep complete entry' : 'Combine entries'}</button>}
          {kind === 'unnamed' && <button type="button" className="ri-primary-outline" onClick={() => handlers.onMatch(exception.rowId)}>Match to existing player</button>}
          {(kind === 'duplicate' || kind === 'conflict') && <button type="button" onClick={() => setEditing(true)}>Edit entries</button>}
          {(kind === 'malformed' || kind === 'unnamed') && <button type="button" onClick={() => setEditing(true)}>Edit player details</button>}
          {(kind === 'duplicate' || kind === 'conflict') && <button type="button" onClick={() => handlers.onDecide(exception.id, { action: 'keep-separate' })}>Keep separate</button>}
          {kind === 'unnamed' && <button type="button" onClick={() => handlers.onAcknowledge(exception.rowId, exception.raw)}>Continue with missing information</button>}
          {(kind === 'malformed' || kind === 'unnamed') && <button type="button" onClick={() => handlers.onExclude([{ rowId: exception.rowId, raw: exception.raw }])}>Exclude entry</button>}
          {kind === 'conflict' && <button type="button" onClick={() => handlers.onDecide(exception.id, { action: 'exclude' })}>Exclude entries</button>}
        </div>
      </>}
  </article>;
}

const decisionText = { 'keep-recommended': 'Kept the complete entry', 'keep-separate': 'Kept separate', use: 'Chose one entry', exclude: 'Excluded', continue: 'Continuing with missing information' };

function Stat({ value, label, tone }) {
  return <div className="ri-stat" data-tone={tone}><strong>{value.toLocaleString('en-US')}</strong><span>{label}</span></div>;
}

export function ImportPrepare({
  analysis, defaultLegion, text, onText, editorOpen, onToggleEditor, powerOnly, disabled, stale,
  handlers, onContinue, onClipboard, instructions, status, draftStatus, continuing, resume = [], onResume,
}) {
  const { summary, exceptions, advisories, exactDuplicates, discarded, warnings, overflow } = analysis;
  const open = exceptions.filter(e => e.status === 'open');
  const resolved = exceptions.filter(e => e.status === 'resolved');
  const hasList = Boolean(text.trim()) && (summary.recognised > 0 || exceptions.length > 0);
  const held = summary.held;
  const tiles = [
    ['combatants', summary.combatants, 'Combatants', 'good'], ['substitutes', summary.substitutes, 'Substitutes', 'info'],
    ['unassigned', summary.unassigned, 'Unassigned', 'muted'], ['otherLegion', summary.otherLegion, 'Other legion', 'muted'],
    ['unknownRegistration', summary.unknownRegistration, 'Registration not stated', 'warn'], ['missingPower', summary.missingPower, 'Troop power missing', 'warn'],
    ['exactDuplicatesRemoved', summary.exactDuplicatesRemoved, 'Exact duplicates removed', 'muted'], ['needsReview', summary.needsReview, 'Needs review', 'warn'],
  ].filter(([, value]) => value > 0);
  const legionsPresent = [1, 2].filter(l => summary.legions[l].total > 0);
  const canContinue = summary.recognised > 0 && !disabled && !stale;

  return <section className="ri-prepare" aria-label="Prepare player list">
    <ImportSteps current={1} />
    {!hasList || editorOpen
      ? <div className="ri-editor-box">
        <label htmlFor="ri-list">{powerOnly ? 'Paste troop power' : 'Paste your player list'}</label>
        <textarea id="ri-list" rows={hasList ? 8 : 6} wrap="off" value={text} placeholder={rosterPasteHeader} disabled={disabled}
          autoCapitalize="off" autoCorrect="off" spellCheck={false}
          onPaste={() => onText(null, { pasted: true })}
          onChange={event => onText(event.target.value, { inputType: event.nativeEvent?.inputType })} />
        <div className="ri-actions">
          {!text.trim() && onClipboard && <button type="button" onClick={onClipboard} disabled={disabled}>Paste from clipboard</button>}
          {hasList && <button type="button" onClick={onToggleEditor}>Done editing</button>}
        </div>
      </div>
      : null}
    {text.trim() && !hasList && <p className="ri-note" role="status">We couldn’t find any players in that text. Paste one player per line, or open the screenshot instructions below.</p>}
    {hasList && <div className="ri-received">
      <span className="ri-received-icon" aria-hidden="true">✓</span>
      <div><h3>Player list received</h3><p>{summary.recognised.toLocaleString('en-US')} {summary.recognised === 1 ? 'player' : 'players'} recognised{legionsPresent.length === 2 ? ' · both legions' : legionsPresent.length === 1 ? ' · Legion ' + legionsPresent[0] : ''}</p></div>
      {!editorOpen && <button type="button" onClick={onToggleEditor}>Edit list</button>}
    </div>}
    {hasList && tiles.length > 0 && <div className="ri-stats" role="group" aria-label="Import summary">
      {tiles.map(([key, value, label, tone]) => <Stat key={key} value={value} label={label} tone={tone} />)}
    </div>}
    {overflow > 0 && <p className="ri-note" role="status">Only the first {summary.recognised + summary.held} entries were read. {overflow} more {overflow === 1 ? 'row was' : 'rows were'} left out. Import the rest as a second list.</p>}
    {warnings.map(w => <p key={w.legion + w.role} className="ri-note" role="status">{w.message} You can still match players. Final registration limits are checked before anything is saved.</p>)}
    {open.map(exception => <ExceptionCard key={exception.id} exception={exception} defaultLegion={defaultLegion} handlers={handlers} />)}
    {resolved.length > 0 && <details className="ri-disclosure"><summary>{resolved.length} resolved</summary>
      <ul className="ri-resolved">{resolved.map(e => <li key={e.id}><span><strong>{e.rows?.[0]?.name || 'Entry'}</strong> · {decisionText[e.decision] ?? 'Resolved'}</span>
        <button type="button" onClick={() => handlers.onUndo(e)}>Undo</button></li>)}</ul>
    </details>}
    {advisories.length > 0 && <details className="ri-disclosure"><summary>{advisories.length} {advisories.length === 1 ? 'note' : 'notes'} on similar names</summary>
      <ul className="ri-notes">{advisories.map(a => <li key={a.id}>{a.description}</li>)}</ul>
    </details>}
    {(exactDuplicates.length > 0 || discarded.length > 0) && <details className="ri-disclosure"><summary>Set aside from this import</summary>
      <ul className="ri-notes">
        {exactDuplicates.map(d => <li key={'x' + d.keptLine}>{d.name} · {d.removedLines.length} exact {d.removedLines.length === 1 ? 'copy' : 'copies'} removed</li>)}
        {discarded.map(d => <li key={'d' + d.line}>{d.name || 'Entry'} · {d.reason}</li>)}
      </ul>
    </details>}
    {instructions}
    {draftStatus && <p className="ri-draft" role={draftStatus.state === 'failed' ? 'alert' : 'status'} data-state={draftStatus.state}>{draftStatus.message}</p>}
    {stale && <p role="alert" className="ri-note">This list was for a different battle. Paste it again or start a new list.</p>}
    {status && <p role="status" className="ri-status">{status}</p>}
    <div className="stage9-action-footer ri-footer">
      {held > 0 && summary.recognised > 0 && <p className="ri-held" role="status">{held} {held === 1 ? 'entry is' : 'entries are'} held back until resolved. The rest can continue.</p>}
      {held > 0 && summary.recognised === 0 && <p className="ri-held" role="status">Resolve the entries above to continue.</p>}
      {resume.length > 1
        ? resume.map(group => <button key={group.legion} type="button" className="screenshot-primary" disabled={disabled} onClick={() => onResume(group)}>Match Legion {group.legion} · {group.rows.length} {group.rows.length === 1 ? 'player' : 'players'}</button>)
        : <button type="button" className="screenshot-primary" disabled={resume.length ? disabled : !canContinue || continuing} onClick={() => resume.length ? onResume(resume[0]) : onContinue()}>{continuing ? 'Preparing…' : 'Continue to player matching'}</button>}
      <p className="ri-footnote">Your roster won’t change until you confirm the import.</p>
    </div>
  </section>;
}
