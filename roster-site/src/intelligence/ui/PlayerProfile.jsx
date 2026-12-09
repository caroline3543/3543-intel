import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Kv} from './PlayerList.jsx';
import {Notice} from './parts.jsx';
import {ProfileTroops} from '../../../../src/components/players/ProfileTroops.jsx';
import {setWatch,setTroopTier} from '../manual.js';
import {changesFor} from '../analysis.js';
import {exactNumber,signed,utc,ageLabel,locationLabel} from '../core.js';

const TYPES=['infantry','lancer','marksman'];
// Abbreviated power always shows two decimals (252.45M); small values stay exact.
export function power2(n){
 if(n==null||!Number.isFinite(Number(n)))return 'Unknown';
 const v=Number(n),a=Math.abs(v);
 if(a>=1e9)return (v/1e9).toFixed(2)+'B';
 if(a>=1e6)return (v/1e6).toFixed(2)+'M';
 if(a>=1e4)return (v/1e3).toFixed(2)+'K';
 return exactNumber(v);
}
const changeLabel=c=>c.type==='alliance'?'Alliance':c.type==='lab'?'Labyrinth':c.type==='name'?'Name':c.type==='state'?'State':'Furnace';
export const fmtChange=c=>c.type==='alliance'?(c.before?locationLabel(c.before):'No alliance')+' → '+(c.after?locationLabel(c.after):'No alliance'):c.type==='lab'?exactNumber(c.before)+' → '+exactNumber(c.after)+' ('+signed(c.after-c.before)+')':c.type==='state'?'S'+c.before+' → S'+c.after:c.before+' → '+c.after;

// One profile layout for the Players tab and snapshot rosters:
// identity facts, quick stats, troop tiers, Hero gear entry, troop power, recent intelligence, details.
export function PlayerProfile({row,children}){
 const {store,api,openGear}=useIntel();
 const player=store.players[row.fid];
 const troops=player?.manual?.troops||null;
 const changes=useMemo(()=>changesFor(store,[row.fid]).slice(0,3),[store,row.fid]);
 const gear=player?.gear?.current||null;
 // The Members selector edits a plain player-shaped object; adapt it to the Intelligence store.
 // Each changed type is saved through updateConfirmed so a failed save leaves the old tier on screen.
 const adapter={troops:{...(troops||{})},troopTiersChangedAt:troops?.updatedAt||null};
 const onSave=async next=>{
  for(const t of TYPES){
   const value=next.troops?.[t]||null;
   if((troops?.[t]||null)!==value)await api.updateConfirmed(s=>setTroopTier(s,row.fid,t,value));
  }
 };
 const l=player?.latest||{};
 return <div className="intel-profile">
  <div className="intel-stats" role="group" aria-label="Quick stats">
   <div><small>Labyrinth score</small><strong>{row.lab?exactNumber(row.lab.score):'Unknown'}</strong>{row.lab&&row.lastKnown&&<small className="muted">Observed {utc(row.lab.at).slice(0,10)}</small>}</div>
   <div><small>State rank</small><strong>{row.lab?.rank!=null?'#'+row.lab.rank:'—'}</strong><small className="muted">{row.lab?.rank!=null?(row.lab.scope?.replace(/^state:(\d+):top(\d+)$/,'S$1 top $2')||'state'):'Not on the state top 100'}</small></div>
   <div><small>City power</small><strong title={row.power!=null?exactNumber(row.power):undefined}>{power2(row.power)}</strong></div>
  </div>
  <ProfileTroops bare player={adapter} onSave={onSave}/>
  <button type="button" className="intel-gear-row" onClick={()=>openGear(row.fid)} aria-label={'Hero gear for '+row.name}>
   <span className="gear-ico" aria-hidden="true">⚙</span>
   <span className="grow"><b>Hero gear</b><br/><small className="muted">{gear?(gear.heroes.length?gear.heroes.length+' Arena defence '+(gear.heroes.length===1?'hero':'heroes')+' · observed '+utc(gear.observedAt||gear.retrievedAt).slice(0,10):'No equipment reported · retrieved '+utc(gear.retrievedAt).slice(0,10)):'Not retrieved yet · opens the retrieval view'}</small></span>
   <span aria-hidden="true">›</span>
  </button>
  {row.troopPower!=null&&<Kv k="Troop power">{exactNumber(row.troopPower)}</Kv>}
  {changes.length>0&&<div className="intel-recent"><small className="muted">Recent intelligence</small>{changes.map(c=><div key={c.id} className="intel-kv"><span>{changeLabel(c)}</span><span>{fmtChange(c)}<br/><small className="muted">{utc(c.at).slice(0,10)}</small></span></div>)}</div>}
  <details className="intel-more"><summary>Data details</summary>
   <Kv k="Furnace">{row.furnace||'Unknown'}</Kv>
   {row.lab&&<Kv k="Score observed">{utc(row.lab.at)}</Kv>}
   <Kv k="Score growth">{row.growth?signed(row.growth.delta)+' since '+utc(row.growth.fromAt).slice(0,10):'No earlier score'}</Kv>
   <Kv k="Location observed">{row.locationAt?utc(row.locationAt)+' ('+ageLabel(row.locationAt)+')':'Never'}</Kv>
   <Kv k="Troop tiers changed">{troops?.updatedAt?utc(troops.updatedAt):'Not recorded'}</Kv>
   <Kv k="Player ID"><span style={{userSelect:'all'}}>{row.fid}</span></Kv>
   <Kv k="Observations">{(store.observations[row.fid]||[]).length}</Kv>
   {children}
  </details>
  <div className="row"><button type="button" aria-pressed={!!row.watch} onClick={()=>api.update(s=>setWatch(s,row.fid,!row.watch))}>{row.watch?'★ Remove from watchlist':'☆ Watch'}</button></div>
  <small className="muted">Troop tiers are entered by hand and kept per observation; a refresh never overwrites them. They never change our own members.</small>
 </div>;
}
