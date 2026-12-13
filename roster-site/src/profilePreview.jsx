import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SoftDarkProfile} from '../../src/components/players/SoftDarkProfile.jsx';

const ago = hours => new Date(Date.now() - hours * 3600000).toISOString();
const teammate = {id:'sample-2',fid:'357300013',username:'Juniper',allianceTag:'HOT'};
const others = [{id:'sample-3',fid:'357300014',username:'Caroline',allianceTag:'HOT'},{id:'sample-4',fid:'357300015',username:'Solace',allianceTag:'WAR'},
  {id:'sample-5',fid:'357300016',username:'Ember',allianceTag:'RKG'},{id:'sample-6',fid:'357300017',username:'Tides',allianceTag:'WAR'}];
const pk = (a,b) => JSON.stringify([a,b].sort());
const complete = {
  id:'sample-1',fid:'357300012',username:'Northvale',allianceTag:'WAR',allianceRank:'R3',furnaceLevel:'FC6',
  country:'New Zealand',gameLanguage:'en',languages:['English'],
  membershipLastSuccessfulAt:ago(2.1),troopTiersChangedAt:ago(73),
  troops:{infantry:'FC6',lancer:'FC6',marksman:'FC5'},
  power:252451388,providerRankings:{labyrinth:{score:18420,rank:24}},kills:2121064,
  lastFoundryTroopPower:112400000,lastFoundryTroopPowerAt:ago(97),

  lastCanyonClashTroopPower:116200000,lastCanyonClashTroopPowerAt:ago(169),
  lastKnownLocation:{x:432,y:618,observedAt:ago(2.1)},
  allianceHistory:[
    {from:'LUN',to:'WAR',at:'2026-11-23T00:00:00Z'},{from:'ARC',to:'LUN',at:'2026-11-14T00:00:00Z'},
    {from:'HOT',to:'ARC',at:'2026-11-09T00:00:00Z'},{from:'RKG',to:'HOT',at:'2026-11-02T00:00:00Z'},
  ],
  joinerHeroes:[{hero:'Jessie',skillLevel:5,verified:true},{hero:'Seo-yoon',skillLevel:4,verified:true}],
  notes:'Prefers early UTC events.',
  totalHeroPower:16800000,totalPetPower:9200000,totalExpertPower:4600000,
};
const attendance = Object.fromEntries([
  ['foundry', ['attended','attended','no-show','attended','excused','attended','no-show','attended','excused','attended']],
  ['canyon', ['no-show','attended','excused','not-called','']],
].flatMap(([kind, results]) => results.map((result, index) => [kind + '-' + index, {
  kind, alliance: 'WAR', legion: kind === 'foundry' ? 1 : 2, startAt: ago(24 * (results.length-index+1)),
  role: result === 'not-called' ? 'sub' : 'join', result,
}])));
const sparse = {id:'sample-1',fid:'357300012',username:'NorthvaleWithAVeryLongDecoratedUsername✦'};
const params = new URLSearchParams(window.location.search);
const edgeAttendance = {
  foundry: {...attendance['foundry-0'], result:'attended'},
  canyon: {...attendance['canyon-0'], result:'no-show'},
};
const previewPlayer = params.has('sparse') ? sparse : {
  ...complete, plannerAttendance: params.has('reliability-edge') ? edgeAttendance : attendance,
};

function Preview() {
  const [player,setPlayer] = useState(previewPlayer);
  const [open,setOpen] = useState(true);
  const [teamwork,setTeamwork] = useState({players:{[player.id]:{voice:true,strategy:false}},pairs:[[player.id,teammate.id],[player.id,'sample-3']],
    rules:{[pk(player.id,'sample-4')]:'together',[pk(player.id,'sample-5')]:'apart'}});
  // ?fail simulates a refused shared save so the chip's restore can be checked.
  const saveTeamwork = params.has('fail') ? () => new Promise(resolve => setTimeout(() => resolve({error:'Shared saving is unavailable.'}), 500))
    : next => new Promise(resolve => setTimeout(() => { setTeamwork(next); resolve(); }, 350));
  const editable = !params.has('readonly');
  return <main>
    <div style={{padding:'12px 16px'}}><small>Sample player · Preview only</small>{!open&&<p><button type="button" onClick={()=>setOpen(true)}>Open player profile</button></p>}</div>
    {open&&<SoftDarkProfile player={player} players={[player,teammate,...others]} onClose={()=>setOpen(false)}
      onSave={editable ? setPlayer : undefined} teamworkPreferences={teamwork}
      onSaveTeamworkPreferences={editable ? saveTeamwork : undefined} canFetchEquipment={false} talRecord={params.has('sparse') ? undefined : {troopPower:108700000,troopPowerRecordedAt:ago(289)}}/>}
  </main>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
