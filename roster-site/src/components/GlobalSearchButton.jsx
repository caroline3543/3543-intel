import './globalPlayerSearch.css';

export function GlobalSearchButton({onClick}) {
  return <button className="global-player-trigger" type="button" aria-label="Find a player" aria-haspopup="dialog" onClick={onClick}>
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4 4" strokeLinecap="round"/>
    </svg>
  </button>;
}
