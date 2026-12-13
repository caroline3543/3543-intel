import { useEffect, useRef, useState } from 'react';
import { fields, fold, difficult } from './registrationLines.js';
import './foundryRegistration.css';
export function Sheet({ label, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    const viewport = window.visualViewport;
    function fit() {
      el.style.setProperty('--registration-offset', viewport.offsetTop + 'px');
      el.style.setProperty('--registration-viewport', viewport.height + 'px');
    }
    if (viewport) {
      fit();
      viewport.addEventListener('resize', fit);
      viewport.addEventListener('scroll', fit);
    }
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      el.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="fr-sheet fr"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h3>{label}</h3>
        <button onClick={close}>Done</button>
      </header>
      {children}
    </dialog>
  );
}

export function PlayerSearch({ roster, excluded, local, insert, identity }) {
  const [query, setQuery] = useState(''),
    [scope, setScope] = useState('special');
  const term = fold(query.trim());
  const eligible = roster
    .filter(
      (p) =>
        p.matched &&
        !excluded(p) &&
        (scope === 'cross' || local(p)) &&
        (query.trim()
          ? p.name.includes(query.trim()) || (!!term && fields(p).some((f) => f.includes(term)))
          : scope !== 'special' || difficult(p.name)),
    )
    .sort((a, b) => Number(difficult(b.name)) - Number(difficult(a.name)) || a.name.localeCompare(b.name));
  return (
    <>
      <input
        autoFocus
        autoCorrect="off"
        spellCheck={false}
        autoCapitalize="none"
        type="search"
        aria-label="Search roster"
        placeholder="Name or player ID"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="fr-line">
        {[
          ['special', 'Suggestions'],
          ['all', 'Alliance'],
          ['cross', 'All players'],
        ].map(([id, label]) => (
          <button key={id} aria-pressed={scope === id} onClick={() => setScope(id)}>
            {label}
          </button>
        ))}
      </div>
      {eligible.map((p) => (
        <button key={p.id} className="fr-row" onClick={() => insert(p)}>
          {identity(p, p.fid || p.id)}
          <span>+</span>
        </button>
      ))}
      {!eligible.length && <p>No suggestions. Search by name or choose All players.</p>}
    </>
  );
}
