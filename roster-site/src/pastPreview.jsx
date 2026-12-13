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
const key = 'attendance-sandbox-v2';
// Demo fixtures only. Production reads the selected workspace.
function sampleHistory(){
  const samples = [
    ['2026-12-06',1,'14:00','full',26,3,1,8],
    ['2026-12-06',2,'19:00','full',21,2,0,4,3],
    ['2026-11-22',1,'','absent',0,3,1,0],
    ['2026-11-22',2,'19:00','known',7,1,0,0],
    ['2026-11-08',1,'14:00','full',28,1,1,6],
    ['2026-10-25',2,'','full',25,2,2,7,0,1]
  ];
  return Object.fromEntries(samples.map(([date,legion,time,method,...counts],i)=>{
    const id='demo-'+i;
    const rows=counts.flatMap((n,k)=>Array(n).fill(['attended','no-show','excused','not-called','pending','unknown'][k]))
      .map((status,j)=>({id:players[j].id,name:players[j].username,status,role:status==='not-called'?'sub':'join',confirmed:status==='no-show'}));
    return [id,{id,version:id,state:'3573',date,time,legion,kind:'foundry',alliance:'ARC',method,rows}];
  }));
}
// Two finished planner battles (archived), so planner rows show their attendance rate.
function plannerBattles(){
  const battles = [['2026-12-13','02:00',2,24,4],['2026-11-29','19:00',1,30,3]];
  const archives = {}, attendance = {};
  battles.forEach(([date,time,legion,size,absent],b)=>{
    const occurrenceId = JSON.stringify(['foundry','ARC',legion])+':demo-'+b, startAt = date+'T'+time+':00.000Z';
    const ids = players.slice(0,size).map(p=>p.id);
    archives[occurrenceId] = {kind:'foundry',alliance:'ARC',legion,archivedAt:startAt,plan:{occurrenceId,date,time,teamCount:4,
      registrations:Object.fromEntries(ids.map(id=>[id,'join'])),registeredUnder:Object.fromEntries(ids.map(id=>[id,'ARC'])),teams:{},assignments:{}}};
    ids.forEach((id,i)=>{(attendance[id] ??= {})[occurrenceId] = {kind:'foundry',alliance:'ARC',legion,role:'join',startAt,
      result:i<absent?'no-show':'attended',markedAt:startAt};});
  });
  return {archives, attendance};
}
const load = () =>
  (()=>{ try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } })() || {
    id: '3573',
    revision: 0,
    players: players.map((p, i) => ({ ...p, avatarUrl: portraits[i], plannerAttendance: plannerBattles().attendance[p.id] })),
    foundry: {pastEvents:sampleHistory(), eventArchives: plannerBattles().archives},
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
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable: keep the change in this tab */ }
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
          <LocalEvents initialHistory={{historyKind:'foundry',alliance:'ARC'}} {...{ record, save, notify }} onProfile={select} />
        )}
      </main>
    </LocalStateScope.Provider>
  );
}
createRoot(document.getElementById('root')).render(<Preview />);
