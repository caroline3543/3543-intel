import {useId,useState} from 'react';
import {PresenceRow} from './PlannerContextBar.jsx';
import {usePresence} from '../components/usePresence.js';

// Compact presence for one planner: assigned organisers and who is connected right now. The full
// organiser panel (assign, restore, activity) stays available behind "Manage".
export function PlannerPresence({kind,attribution,players,sync,children}){
 const [open,setOpen]=useState(false),panelId=useId();
 const {people,unavailable}=usePresence(kind,Boolean(sync));
 const assigned=[attribution?.primaryOrganiser,...(attribution?.supportingOrganisers||[])].filter(Boolean);
 const live=!sync||unavailable?'unavailable':'live';
 return <div className="pc-presence-wrap">
  <PresenceRow assigned={assigned} players={players} active={people.map(p=>({name:p.name||p.actor}))} live={live} open={open} onToggle={()=>setOpen(v=>!v)} panelId={panelId}/>
  <div id={panelId} hidden={!open}>{children}</div>
 </div>;
}
