import { useState } from 'react';
import { C, TIER_OPTIONS } from '../../utils/constants.js';
import { ProfileSection, profileButton } from './ProfileParts.jsx';
const types=[['infantry','Infantry',C.inf],['lancer','Lancer',C.lan],['marksman','Marksman',C.mar]];
// `bare` drops the section card so the editor can sit inside another layout (Intelligence).
// onSave may return a promise: the selector then closes only after the save is confirmed, and a
// rejected save leaves the previously confirmed tier on screen with a clear message.
export function ProfileTroops({player,onSave,softDark=false,tierAge,bare=false,compact=false}) {
  const [editing,setEditing]=useState(null);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const current=types.find(([key])=>key===editing);
  async function choose(value){
    if(saving)return;
    if((player.troops?.[editing]||null)===value){setEditing(null);return;}
    const at=new Date().toISOString(),label=current[1],previous=player.troops?.[editing]||null;
    setSaving(true);setMessage('');setError('');
    try{
      const result=onSave({...player,troops:{...player.troops,[editing]:value},tiersUpdatedAt:at,troopTiersChangedAt:at,profileLastUpdated:at});
      if(result&&typeof result.then==='function')await result;
      setMessage(`${label} saved: ${value||'Unknown'}`);setEditing(null);
    }catch(e){
      setError(`${label} was not saved and is still ${previous||'Unknown'}. ${e?.message||'Try again.'}`);
    }finally{setSaving(false);}
  }
  const Outer=bare?'div':ProfileSection,outerProps=bare?{}:{title:'Troop tiers'};
  return <Outer {...outerProps}>
    {!softDark&&!compact&&<p style={{fontSize:14,color:C.icy,margin:'0 0 12px'}}>Tap a troop type to change its tier.</p>}
    <div className={softDark?'soft-profile-tiers':undefined} style={softDark?undefined:{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8}}>{types.map(([key,label,color])=><button key={key} disabled={!onSave} className={softDark?'soft-profile-button':undefined} style={softDark?undefined:{...profileButton,padding:compact?'6px 4px':'12px 4px',minHeight:44,borderColor:editing===key?color:C.border}} aria-label={`Edit ${label.toLowerCase()} tier: ${player.troops?.[key]||'Unknown'}`} aria-expanded={editing===key} onClick={()=>{setEditing(editing===key?null:key);setMessage('');}}>{softDark?<>{label}<strong style={{color}}>{player.troops?.[key]||'Not recorded'}</strong></>:<><span style={{display:'block',fontSize:13,color:C.icy,marginBottom:compact?2:8}}>{label}</span><span style={{display:'block',fontSize:compact?14:16,fontWeight:700,color,overflowWrap:'anywhere'}}>{player.troops?.[key]||'Unknown'}</span></>}</button>)}</div>
    {softDark&&<p className="soft-profile-muted soft-profile-tier-age">{tierAge?'Tiers last changed '+tierAge:'Tier change date not recorded'}</p>}
    {current && <div style={{marginTop:14,paddingTop:14,borderTop:`1px solid ${C.border}`}} role="group" aria-label={`${current[1]} tier`}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}><strong style={{fontSize:14}}>Choose {current[1].toLowerCase()} tier</strong><button style={profileButton} onClick={()=>setEditing(null)}>Cancel</button></div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{[...new Set([player.troops?.[editing],...TIER_OPTIONS].filter(Boolean)),null].map(tier=><button key={tier||'unknown'} disabled={saving} aria-pressed={(player.troops?.[editing]||null)===tier} onClick={()=>choose(tier)} style={{...profileButton,color:player.troops?.[editing]===tier?C.gold:C.icy,borderColor:player.troops?.[editing]===tier?C.gold:C.border}}>{tier||'Unknown'}</button>)}</div>
    </div>}
    {saving&&<p role="status" style={{fontSize:14,color:C.icy,marginBottom:0}}>Saving…</p>}
    {error&&<p role="alert" style={{fontSize:14,color:C.red,marginBottom:0}}>{error}</p>}
    {message && <p role="status" style={{fontSize:14,color:C.green,marginBottom:0}}>{message}</p>}
  </Outer>;
}
