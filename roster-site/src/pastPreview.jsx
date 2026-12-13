import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { LocalStateScope } from './localStateScope.js';
import { LocalEvents } from './LocalEvents.jsx';
import { PastProfile } from './events/PastProfile.jsx';
const names = [
  'Little My',
  'Damon',
  'Ferjügn',
  'Aster',
  'Briar',
  'Cedar',
  'Dawn',
  'Ember',
  'Finch',
  'Gale',
  'Hazel',
  'Iris',
  'Jade',
  'Kai',
  'Luna',
  'Maple',
  'Nova',
  'Onyx',
  'Piper',
  'Quinn',
  'River',
  'Sage',
  'Tara',
  'Uma',
  'Violet',
  'Willow',
  'Xena',
  'Yuki',
  'Zion',
  'Aria',
  'Mika',
  'Emil',
  'Owen',
  'Sylvie',
  'Rina',
  'June',
  'Leo',
  'Freya',
  'Ash',
  'Rory',
  '晴空',
  '별빛',
  'Étoile',
  'ᴹᴿ Shadow',
  '雪❄',
  'Луна',
  'نور',
  '★ Lotus',
  'Echo',
  'Echo',
  'Atlas',
];
// Synthetic avatar images use the same URL field as a real roster.
const pictures = Object.values(
  import.meta.glob('./registrationAvatars/*.svg', { eager: true, import: 'default' }),
);
const players = names.map((username, i) => ({
  username,
  id: 'sample-' + i,
  allianceTag: i === 50 ? 'HOT' : 'ARC',
  fid: String(3573000 + i),
  allianceRank: 'R3',
  lastFoundryTroopPower: 9988,
  ...(i === 0 ? { alias: 'My Little' } : {}),
}));
const portraits = players.map((_, i) => new URL(pictures[i % pictures.length], location.href).href);
const key = 'attendance-sandbox-v1';
const load = () =>
  JSON.parse(localStorage.getItem(key) || 'null') || {
    id: '3573',
    revision: 0,
    players: players.map((p, i) => ({ ...p, avatarUrl: portraits[i] })),
    foundry: {},
  };
function Preview() {
  const [record, change] = useState(load),
    [profile, select] = useState(null),
    [message, notify] = useState('');
  useEffect(() => {
    const refresh = (e) => {
      if (e.key === key) change(load());
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  async function save(patch) {
    const store = () => {
      const latest = load();
      if (latest.revision !== record.revision) {
        change(latest);
        return false;
      }
      const next = { ...latest, ...patch, revision: latest.revision + 1 };
      localStorage.setItem(key, JSON.stringify(next));
      change(next);
      return true;
    };
    return navigator.locks ? navigator.locks.request(key, store) : store();
  }
  return (
    <LocalStateScope.Provider value="attendance-demo:">
      <main style={{ maxWidth: 760, margin: 'auto' }}>
        <aside style={{ color: '#adc2d6', fontSize: 12, padding: '14px 16px' }}>
          Attendance preview · Sample players · Saved in this browser
        </aside>
        {message}
        {profile ? (
          <>
            <button onClick={() => select(null)}>Back</button>
            <PastProfile workspace={record} id={profile} />
          </>
        ) : (
          <LocalEvents {...{ record, save, notify }} onProfile={select} />
        )}
      </main>
    </LocalStateScope.Provider>
  );
}
createRoot(document.getElementById('root')).render(<Preview />);
