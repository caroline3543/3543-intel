import {useId} from 'react';

function Chevron() {
  return <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>;
}

// The alliance scope for the whole Events workspace. It sits above Events / Calendar / Reliability so it is
// obvious that it scopes all three. The whole bar is the control (a native select laid over it), which keeps
// keyboard, screen reader and mobile picker behaviour for free.
export function AllianceSelector({alliances, value, onChange, legions = [1, 2], hint = false, onDismissHint, notice = ''}) {
  const id = useId();
  const caption = value ? value + ' only · ' + (legions.length > 1 ? 'Both legions' : legions.length === 1 ? 'Legion ' + legions[0] : 'No legions planned')
    : 'State-wide overview · ' + alliances.length + ' alliances';
  return <div className="ev3-scope">
    <div className="ev3-scope-heading">
      <label id={id + '-label'} htmlFor={id}>Viewing events for</label>
      {value && <button type="button" className="ev3-link" onClick={() => onChange('')}>View all</button>}
    </div>
    <div className="ev3-selector" data-hint={hint ? 'true' : undefined}>
      <select id={id} value={value} aria-describedby={hint ? id + '-hint' : undefined} onChange={event => onChange(event.target.value)}>
        <option value="">All alliances</option>
        {alliances.map(tag => <option key={tag} value={tag}>{tag}</option>)}
      </select>
      <span className="ev3-selector-face" aria-hidden="true">
        <span className="ev3-selector-value">{value || 'All alliances'}</span>
        <small>{caption}</small>
      </span>
      <span className="ev3-selector-chevron" aria-hidden="true"><Chevron/></span>
    </div>
    {notice && <p className="ev3-notice" role="status">{notice}</p>}
    {hint && <div className="ev3-hint" id={id + '-hint'} role="note">
      <span><strong>Focus on your alliance</strong><small>Select your alliance above to see only its planners and outstanding tasks.</small></span>
      <button type="button" className="ev3-hint-close" aria-label="Dismiss alliance hint" onClick={onDismissHint}>×</button>
    </div>}
  </div>;
}
