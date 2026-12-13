import { useEffect, useRef, useState } from 'react';
import { PlayerAvatar } from '../../../src/components/players/PlayerAvatar.jsx';
import { search, sameName, transferredRow } from './recorder.js';

export const Avatar = ({ p, size = 34 }) => (
  <span className="ar-av" aria-hidden="true">
    <PlayerAvatar player={{ ...p, username: p.username || p.name }} size={size} />
  </span>
);

// The same three scopes as Search players in Foundry registration: suggestions for this list,
// the alliance, then everyone. Choosing a player hands it back and closes the sheet.
export function PlayerSearchSheet({ index, suggestions = [], alliance, recorded = new Set(), initialQuery = '', title = 'Search players', onPick, onClose, allowTransfer = false }) {
  const [q, setQ] = useState(initialQuery);
  const [scope, setScope] = useState(initialQuery ? 'all' : suggestions.length ? 'special' : 'all');
  const input = useRef();
  useEffect(() => {
    input.current?.focus();
  }, []);
  const everyone = [...index.byId.values()];
  let list;
  if (q.trim()) list = search(index, q).filter((p) => scope === 'cross' || !alliance || p.allianceTag === alliance || scope === 'special');
  else if (scope === 'special') list = suggestions;
  else list = everyone.filter((p) => scope === 'cross' || !alliance || p.allianceTag === alliance).sort((a, b) => a.name.localeCompare(b.name));
  if (q.trim() && !list.length && scope !== 'cross') list = search(index, q);
  list = list.slice(0, 60);
  return (
    <div className="ar-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ar-sheet ar-tall" role="dialog" aria-modal="true" aria-label={title}>
        <div className="ar-sh">
          <b>{title}</b>
          <button type="button" className="ar-txt" onClick={onClose}>
            Done
          </button>
        </div>
        <input
          ref={input}
          className="ar-inp"
          type="search"
          placeholder="Name or player ID"
          aria-label="Search roster"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="ar-scopes" role="group" aria-label="Show">
          {[
            ['special', 'Suggestions'],
            ['all', 'Alliance'],
            ['cross', 'All players'],
          ].map(([id, label]) => (
            <button type="button" key={id} aria-pressed={scope === id} onClick={() => setScope(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="ar-list">
          {allowTransfer && q.trim() && <button type="button" className="ar-prow" onClick={()=>onPick(transferredRow(q))}>
            <span className="ar-nm">Transferred out<small>Add “{q.trim()}” to this event without a profile</small></span>
          </button>}
          {list.map((p) => {
            const has = recorded.has(p.id);
            return (
              <button type="button" className="ar-prow" key={p.id} aria-disabled={has || undefined} onClick={() => !has && onPick(p)}>
                <Avatar p={p} />
                <span className="ar-nm">
                  {p.name}
                  <small>{[p.allianceTag || 'No alliance', (/^\d/.test(q) || sameName(index, p)) && (p.fid ?? p.id) ? 'ID ' + (p.fid ?? p.id) : '', has && 'Already recorded'].filter(Boolean).join(' · ')}</small>
                </span>
                {!has && <span className="ar-tag">+</span>}
              </button>
            );
          })}
          {!list.length && (
            <p className="ar-sub">{q.trim() ? 'No players match. Try part of a name, a former name or a player ID.' : 'No suggestions. Search by name or choose All players.'}</p>
          )}
        </div>
      </div>
    </div>
  );
}
