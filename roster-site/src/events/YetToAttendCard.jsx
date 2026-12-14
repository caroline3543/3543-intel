import {useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {playerName} from './eventPresentation.js';
import {ShareReport} from './ShareReport.jsx';
import {yetToAttendText} from './yetToAttend.js';

const PREVIEW = 5;

// Reliability: members with no attended event in the recorded history. Sits under Repeat no-shows.
export function YetToAttendCard({rows, scope, onProfile}) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, PREVIEW);
  return <section className="events-reliability" aria-labelledby="yet-to-attend">
    <h3 id="yet-to-attend">Yet to attend{rows.length ? ' · ' + rows.length : ''}</h3>
    <p className="events-reliability-note">Members with no attended event in the recorded history.</p>
    <div className="events-repeat-list">
      {rows.length ? shown.map(row => <button key={row.id} type="button" className="command-card events-yet-row" onClick={() => onProfile(row.player.id)}
        aria-label={'Open profile, ' + playerName(row) + ', ' + row.detail}>
        <PlayerAvatar player={row.player} size={39}/>
        <span><strong>{playerName(row)}</strong><small>{row.detail}</small></span>
      </button>) : <p className="command-empty">Everyone has attended at least one event.</p>}
    </div>
    {rows.length > PREVIEW && <button type="button" className="events-secondary" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Show fewer' : 'Show all ' + rows.length}</button>}
    {rows.length > 0 && <ShareReport variant="outline" label="Copy list" text={yetToAttendText(rows, scope)}/>}
  </section>;
}
