import {useEffect, useRef, useState} from 'react';

export const profileOf = session => ({name: session.organiser ?? '', playerId: session.playerId ?? null});
export const sameProfile = (a, b) => a?.name === b?.name && a?.playerId === b?.playerId;
const validProfile = profile => typeof profile?.name === 'string' && profile.name.length <= 60 &&
  (profile.playerId === null || typeof profile.playerId === 'string' && profile.playerId.length <= 128);
const prefix = '3573:organiser-profile:v1:';
function profileStorage() {
  try {return window.localStorage;} catch {return null;}
}
const asKey = scope => scope?.workspace === '3573-leaders' && typeof scope.principal === 'string' && /^[a-z0-9]{1,80}$/i.test(scope.principal)
  ? prefix + scope.principal : null;

export function readProfileDraft(storage, key) {
  if (!key) return null;
  try {
    const draft = JSON.parse(storage.getItem(key));
    return validProfile(draft?.base) && validProfile(draft?.next) ? draft : null;
  } catch {return null;}
}

export function writeProfileDraft(storage, key, draft) {
  if (!key) return false;
  try {
    if (draft) storage.setItem(key, JSON.stringify(draft));
    else storage.removeItem(key);
    const saved = readProfileDraft(storage, key);
    return draft ? sameProfile(saved?.base, draft.base) && sameProfile(saved?.next, draft.next) : !saved;
  } catch {return false;}
}

const request = (options = {}) => fetch('/api/session', {
  credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(16000), ...options,
});
const failed = 'We couldn’t save your profile link. Please try again.';
const unknown = 'We couldn’t check your profile status right now.';
const conflict = 'Your profile changed in another tab. Review the current profile before trying again.';

export function findProfilePlayers(players, query) {
  const normal = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();
  const term = normal(query);
  if (!term) return [];
  return players.flatMap(player => {
    const name = normal(player.username);
    const ids = [normal(player.fid), normal(player.id)];
    const rank = ids.includes(term) ? 0 : name === term ? 1 : name.startsWith(term) ? 2 :
      [name, ...ids].some(value => value.includes(term)) ? 3 : -1;
    return rank >= 0 ? [{player, rank}] : [];
  }).sort((a, b) => a.rank - b.rank).slice(0, 10).map(({player}) => player);
}

export function useOrganiserProfile() {
  const [view, setView] = useState({status: 'loading', current: null, draft: null, message: '', busy: false});
  const lock = useRef(false);
  const sessionKey = useRef(null);
  const alive = useRef(false);

  async function check(next, showSaving = false) {
    if (lock.current) return false;
    lock.current = true;
    if (showSaving) setView(previous => ({...previous, busy: true, message: ''}));
    let key = sessionKey.current, current = next ? view.current : null, draft = next;
    const update = (status, message = '', pending = null) => {
      if (alive.current) setView({status, current: current ?? null, draft: pending, message, busy: false});
    };
    const showCurrent = message => update(current.playerId ? 'linked' : 'unlinked', message);
    const showPending = () => {
      if (draft && writeProfileDraft(profileStorage(), key, draft)) {
        update('pending', 'Your profile selection is saved on this device and is waiting to sync.', draft);
      } else if (current) showCurrent('We couldn’t save your profile selection on this device. Please try again.');
      else update('unknown', unknown);
    };
    async function commit() {
      const response = await request();
      const session = await response.json();
      if (response.status === 401 || (response.ok && session.authenticated === false)) {
        if (alive.current) window.dispatchEvent(new Event('roster:locked'));
        return false;
      }
      if (!response.ok || !session.authenticated) throw Error('Profile status unavailable');
      key = asKey(session.draftScope);
      current = profileOf(session);
      if (next && sessionKey.current && key !== sessionKey.current) {
        sessionKey.current = key;
        showCurrent(conflict);
        return false;
      }
      sessionKey.current = key;
      const stored = readProfileDraft(profileStorage(), key);
      if (next && stored && !sameProfile(next.next, stored.next)) {
        update('conflict', 'Another profile selection is waiting to sync. Review it before saving a new one.', stored);
        return false;
      }
      draft = next ?? stored;
      if (!draft) {showCurrent(); return true;}
      if (sameProfile(draft.next, current)) {
        writeProfileDraft(profileStorage(), key, null);
        showCurrent(current.playerId ? 'Your player profile is linked.' : 'Profile settings saved.');
        return true;
      }
      if (!sameProfile(draft.base, current)) {
        update('conflict', conflict, readProfileDraft(profileStorage(), key));
        return false;
      }
      const saved = await request({method: 'PATCH', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({...draft.next, expected: {...draft.base, ...(key && {principal: session.draftScope.principal})}})});
      if (saved.status === 401) {
        if (alive.current) window.dispatchEvent(new Event('roster:locked'));
        return false;
      }
      if (saved.status >= 500 || saved.status === 429) {showPending(); return false;}
      if (saved.status === 409) {update('conflict', conflict, readProfileDraft(profileStorage(), key)); return false;}
      if (!saved.ok) {showCurrent(saved.status === 404 ? 'This player could not be confirmed. Choose another profile or try again later.' : failed); return false;}
      const confirmed = await request();
      const sessionAfter = await confirmed.json();
      if (!confirmed.ok || !sessionAfter.authenticated || asKey(sessionAfter.draftScope) !== key) throw Error('Profile status unavailable');
      current = profileOf(sessionAfter);
      if (!sameProfile(draft.next, current)) {update('conflict', conflict, readProfileDraft(profileStorage(), key)); return false;}
      writeProfileDraft(profileStorage(), key, null);
      showCurrent(current.playerId ? 'Your player profile is linked.' : 'Profile settings saved.');
      return true;
    }
    try {
      return await (navigator.locks ? navigator.locks.request('3573:profile-settings', commit) : commit());
    } catch {
      if (current && draft) showPending();
      else update('unknown', unknown);
      return false;
    } finally {lock.current = false;}
  }

  useEffect(() => {
    alive.current = true;
    void check();
    const online = () => void check();
    window.addEventListener('online', online);
    return () => {alive.current = false; window.removeEventListener('online', online);};
  }, []);

  function discard() {
    if (lock.current) return;
    if (!writeProfileDraft(profileStorage(), sessionKey.current, null)) {
      setView(previous => ({...previous, message: 'We couldn’t remove the saved selection. Please try again.'}));
      return;
    }
    void check(undefined, true);
  }

  return {...view, save: (base, next) => check({base, next}, true), retry: () => check(undefined, true), discard};
}
