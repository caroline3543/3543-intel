import {useEffect, useMemo, useRef, useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {findProfilePlayers} from '../organiserProfile.js';
import './organiserProfile.css';

const label = {
  loading: 'Checking profile status', unknown: 'Profile status unknown', conflict: 'Profile needs review',
  unlinked: 'Player profile not linked', pending: 'Profile link waiting to sync', linked: 'Player profile linked',
};

function ProfileIcon({path = 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2 M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0'}) {
  return <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>;
}

export function ProfileSettingsButton({profile, onOpen}) {
  return <button type="button" className="profile-settings-button" data-state={profile.status}
    aria-label={'Profile settings, ' + label[profile.status]} aria-haspopup="dialog" onClick={onOpen}><ProfileIcon/></button>;
}

export function UnlinkedProfileCard({onOpen}) {
  return <section className="profile-attention" aria-labelledby="profile-attention-title">
    <h2 id="profile-attention-title"><ProfileIcon path="M12 8v4m0 4h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0"/>Player profile not linked</h2>
    <p>Link your in-game profile to prepare for collaborative event planning, so other leaders can see who creates, edits and updates shared plans.</p>
    <button type="button" className="profile-attention-link" onClick={onOpen}>
      <ProfileIcon path="M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2"/>Link my profile
    </button>
    <p className="profile-support">Recommended for all leaders and event organisers.</p>
  </section>;
}

function Identity({player, fallback}) {
  if (!player) return <span>{fallback}</span>;
  return <><PlayerAvatar player={player} size={36}/><span className="profile-result-name"><strong>{player.username || player.id}</strong>
    <small>{player.allianceTag || 'No alliance'}{player.fid && ' · ' + player.fid}</small></span></>;
}

export function ProfileSettings({profile, players, cached, onClose, onSaved}) {
  const ref = useRef(null);
  const closeButton = useRef(null);
  const [query, setQuery] = useState('');
  const [name, setName] = useState(profile.draft?.next.name ?? profile.current?.name ?? '');
  const [selected, setSelected] = useState(profile.draft?.next.playerId ?? null);
  const matches = useMemo(() => findProfilePlayers(players, query), [players, query]);
  const current = players.find(player => player.id === profile.current?.playerId);
  const candidate = players.find(player => player.id === selected);
  const editable = profile.current && !['unknown', 'conflict', 'pending'].includes(profile.status);
  const validName = !!name.trim() && !/[\p{Cc}\p{Cf}]/u.test(name);
  const proposedName = name.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const linked = profile.current?.playerId;

  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    closeButton.current.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      (previous?.isConnected ? previous : document.querySelector('.profile-settings-button'))?.focus();
    };
  }, []);

  useEffect(() => {
    setName(profile.draft?.next.name ?? profile.current?.name ?? '');
    setSelected(profile.draft?.next.playerId ?? null);
  }, [profile.current?.name, profile.current?.playerId, profile.draft]);

  async function save(playerId) {
    if (!editable || profile.busy || !validName) return;
    if (await profile.save(profile.current, {name: proposedName, playerId})) onSaved(playerId);
  }

  return <dialog className="organiser-profile-dialog" ref={ref} aria-labelledby="organiser-profile-title"
    onCancel={event => {event.preventDefault(); if (!profile.busy) onClose();}}
    onClick={event => {if (event.target === event.currentTarget && !profile.busy) onClose();}}>
    <section className="organiser-profile-sheet">
      <header><h2 id="organiser-profile-title">Your player profile</h2>
        <button type="button" className="profile-close" aria-label="Close profile settings" ref={closeButton}
          disabled={profile.busy} onClick={onClose}>×</button></header>
      {profile.status === 'loading' && <p role="status">Checking your profile…</p>}
      {profile.busy && <p role="status">Saving profile settings…</p>}
      {!!profile.message && <p role="status" className="profile-message" data-state={profile.status}>{profile.message}</p>}
      {['unknown', 'conflict', 'pending'].includes(profile.status) && <div className="profile-actions">
        <button type="button" className="ws-pill" disabled={profile.busy} onClick={profile.retry}>
          {profile.status === 'pending' ? 'Retry sync' : 'Check profile status'}</button>
        {profile.draft && <button type="button" className="ws-pill" disabled={profile.busy} onClick={profile.discard}>Discard saved selection</button>}
      </div>}
      {!!linked && <div className="profile-identity"><small>Current linked profile</small><div><Identity player={current} fallback={linked}/></div></div>}
      <fieldset disabled={profile.busy} className="profile-fields">
        <label>Display name<input value={name} maxLength={60} autoComplete="nickname" onChange={event => setName(event.target.value)}/></label>
        <label>Search username or player ID<input type="search" value={query} maxLength={128} autoComplete="off"
          onChange={event => setQuery(event.target.value)}/></label>
        {cached && !!players.length && <p>Showing previously retrieved players.</p>}
        {!players.length && <p>{cached ? 'Player search is temporarily unavailable. You can try again later.' : 'No players have been saved in this workspace yet.'}</p>}
        {!!players.length && !!query.trim() && !matches.length && <p>No matching players found. Try another username or player ID.</p>}
        {!!matches.length && <ul className="profile-results" aria-label="Matching players">{matches.map(player =>
          <li key={player.id}><button type="button" aria-pressed={selected === player.id} onClick={() => setSelected(player.id)}>
            <Identity player={player}/>{selected === player.id && <span className="profile-selected">Selected</span>}
          </button></li>)}</ul>}
        {!!selected && <div className="profile-identity"><small>{linked && linked !== selected ? 'Proposed replacement' : 'Selected profile'}</small>
          <div><Identity player={candidate} fallback={selected}/></div></div>}
        <div className="profile-actions">
          <button type="button" className="ws-pill profile-confirm" disabled={!editable || !validName || !selected || selected === linked}
            onClick={() => save(selected)}>Confirm profile link</button>
          <button type="button" className="ws-pill" disabled={!editable || !validName || proposedName === profile.current?.name}
            onClick={() => save(linked ?? null)}>{linked ? 'Save display name' : 'Save name only'}</button>
          {linked && <button type="button" className="ws-pill" onClick={() => save(null)} disabled={!editable || !validName}>Unlink profile</button>}
        </div>
      </fieldset>
      <aside className="profile-why" aria-labelledby="profile-why-title">
        <h3 id="profile-why-title">Why link your profile?</h3>
        <p>Linking prepares for future collaboration so leaders can:</p>
        <ul><li>Identify who made changes to shared plans.</li><li>Recognise organisers across alliances.</li>
          <li>Support future plan ownership and edit history.</li></ul>
        <p>Linking identifies your chosen player profile. It does not verify account ownership or change your access permissions.</p>
        <p>These settings are saved for this sign-in. Other devices have their own profile settings.</p>
      </aside>
      <button type="button" className="ws-link" disabled={profile.busy} onClick={onClose}>{linked ? 'Done' : 'Set up later'}</button>
    </section>
  </dialog>;
}
