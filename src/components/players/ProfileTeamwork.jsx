import {Relationships} from './Relationships.jsx'
import {useEffect,useRef,useState} from 'react';
import {StatusChip} from './StatusChip.jsx';
import './profileTeamwork.css';
import {C,LANGUAGES} from '../../utils/constants.js';
import {ProfileSection,profileButton} from './ProfileParts.jsx';
import {normaliseRallyPreferences} from '../../services/talTeamPreferences.js';

const traits=[['priority','Priority joiner'],['reliable','Reliable'],['strategy','Understands strategy'],['voice','Voice chat'],['punctual','On time']];
const pairKey=(a,b)=>[String(a),String(b)].sort().join(':');
// Unassessed stays Unknown (undefined): it is never treated as No or Off.
const STATUS={voice:[{value:true,label:'On',tone:'positive'},{value:false,label:'Off',tone:'negative'},{value:undefined,label:'Unknown',tone:'neutral'}],
 yesNo:[{value:true,label:'Yes',tone:'positive'},{value:false,label:'No',tone:'negative'},{value:undefined,label:'Unknown',tone:'neutral'}]};
const SOFT_TRAITS=[['voice','Voice chat',STATUS.voice],['reliable','Reliable',STATUS.yesNo],['strategy','Understands strategy',STATUS.yesNo]];

// One trait for one player; undefined clears it back to Unknown. Every other stored field (drafts, libraries, rules)
// is kept and only the normalised teamwork fields are replaced.
export function teamworkChange(preferences,playerId,key,value){
 const values={...preferences.players?.[String(playerId)]};
 if(value===undefined)delete values[key];else values[key]=value;
 return {...preferences,...normaliseRallyPreferences({...preferences,players:{...preferences.players,[String(playerId)]:values}})};
}
// Teamwork chips save on every tap; the shown value is restored if the save is refused.
function SoftTeamwork({player,players,preferences,onSavePreferences}){
 const values=preferences.players?.[String(player.id)]||{};
 const [pending,setPending]=useState({});
 const [status,setStatus]=useState(null);
 const editor=useRef(null),clear=useRef(null);
 useEffect(()=>{setPending(p=>{const next={...p};for(const k of Object.keys(next))if(values[k]===next[k].value)delete next[k];return next;});},[preferences]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>()=>clearTimeout(clear.current),[]);
 const shown=key=>key in pending?pending[key].value:(typeof values[key]==='boolean'?values[key]:undefined);
 async function change(key,value){
  const before=shown(key);
  setPending(p=>({...p,[key]:{value}}));setStatus('saving');clearTimeout(clear.current);
  let failed=false;
  try{const result=await onSavePreferences(teamworkChange(preferences,player.id,key,value));failed=Boolean(result&&result.error);}catch{failed=true;}
  if(failed){setPending(p=>({...p,[key]:{value:before}}));setStatus('error');}
  else{setStatus('saved');clear.current=setTimeout(()=>setStatus(null),1600);}
 }
 const feedback=<span className="tw-status" role="status" aria-live="polite" data-state={status||undefined}>
  {status==='saving'?'Saving…':status==='saved'?'Saved':status==='error'?'Couldn’t save. Restored.':''}</span>;
 return <>
  <ProfileSection title="Teamwork" action={feedback}>
   {SOFT_TRAITS.map(([key,title,options])=><div key={key} className="tw-row">
     <span>{title}</span>
     <StatusChip label={title} value={shown(key)} options={options} disabled={!onSavePreferences} onChange={v=>change(key,v)}/>
   </div>)}
  </ProfileSection>
  {onSavePreferences&&<ProfileSection title="Player relationships" action={<button type="button" className="tw-edit" aria-label="Edit player relationships" onClick={()=>editor.current?.()}>Edit</button>}>
   <Relationships profile id={player.id} people={players} prefs={preferences} save={onSavePreferences} editorRef={editor}/>
  </ProfileSection>}
 </>;
}
export function ProfileTeamwork({softDark=false,...props}){
 return softDark?<SoftTeamwork {...props} players={props.players||[]} preferences={props.preferences||{}}/>:<LegacyTeamwork {...props}/>;
}
function LegacyTeamwork({player,players=[],preferences={},onSavePreferences,onSavePlayer}){
 const [partner,setPartner]=useState('');
 const [partnerQuery,setPartnerQuery]=useState('');
 const values=preferences.players?.[String(player.id)]||{};
 const pairs=(preferences.pairs||[]).filter(([a,b])=>String(a)===String(player.id)||String(b)===String(player.id));
 const options=players.filter(p=>p.id!==player.id).filter(p=>{const q=partnerQuery.trim().toLocaleLowerCase();return q&&[p.username,p.alias,p.fid,...(p.pastUsernames||[])].some(v=>String(v||'').toLocaleLowerCase().includes(q));}).sort((a,b)=>(a.username||a.alias||'').localeCompare(b.username||b.alias||'')).slice(0,8);
 const name=id=>players.find(p=>String(p.id)===String(id))?.username||String(id);
 function save(next){onSavePreferences?.(normaliseRallyPreferences(next));}
 function trait(key,checked){save({...preferences,players:{...preferences.players,[String(player.id)]:{...values,[key]:checked}}});}
 function addPair(){if(!partner||String(partner)===String(player.id))return;
   const a=String(player.id),b=String(partner);
   if(!(preferences.pairs||[]).some(([x,y])=>pairKey(x,y)===pairKey(a,b)))save({...preferences,pairs:[...(preferences.pairs||[]),[a,b]]});
   setPartner('');setPartnerQuery('');
 }
 function removePair(a,b){save({...preferences,pairs:(preferences.pairs||[]).filter(([x,y])=>pairKey(x,y)!==pairKey(a,b))});}
 return <ProfileSection title="Teamwork">
   {<><p style={{fontSize:13,color:C.icy,lineHeight:1.5}}>Officer-recorded preferences for working together. Not an automatic assessment of the player.</p>
   <label style={{fontSize:13,color:C.icy,display:'block',margin:'10px 0 14px'}}>Voice communication language
     <select aria-label="Preferred voice communication language" value={player.communicationLanguage||''}
       onChange={e=>onSavePlayer?.({...player,communicationLanguage:e.target.value,profileLastUpdated:new Date().toISOString()})}
       style={{...profileButton,width:'100%',marginTop:6}}>
       <option value="">Not specified (use spreadsheet or game language)</option>
       {LANGUAGES.map(lang=><option key={lang} value={lang}>{lang}</option>)}
     </select>
     <span style={{display:'block',fontSize:12,marginTop:5}}>Spreadsheet language: {player.sheetLanguage||'Not recorded'} · Game UI language: {player.gameLanguage||'Not recorded'}. Neither confirms spoken fluency.</span>
   </label>
   {traits.map(([key,title])=><label key={key} style={{display:'flex',gap:10,alignItems:'center',minHeight:44,fontSize:14,color:C.white}}>
     <input type="checkbox" checked={values[key]===true} onChange={e=>trait(key,e.target.checked)}/>{title}
   </label>)}
   </>}
   {<><p style={{fontSize:13,color:C.icy,margin:'12px 0 6px'}}>Works well with</p>
   {pairs.map(([a,b])=><div key={pairKey(a,b)} style={{display:'flex',gap:8,justifyContent:'space-between',alignItems:'center',minHeight:40}}>
     <span style={{fontSize:13,color:C.white}}>{name(String(a)===String(player.id)?b:a)}</span>
     <button type="button" style={profileButton} onClick={()=>removePair(a,b)}>Remove</button>
   </div>)}
   <div style={{display:'grid',gridTemplateColumns:'1fr auto',gap:8,alignItems:'start'}}>
      <div style={{minWidth:0}}>
       <input aria-label="Search teammates by name or Player ID" autoComplete="off" style={{...profileButton,width:'100%',minWidth:0,textAlign:'left'}} placeholder="Search name or Player ID" value={partnerQuery} onChange={e=>{setPartnerQuery(e.target.value);setPartner('');}}/>
       {!!partnerQuery.trim()&&<div role="listbox" aria-label="Matching teammates" style={{background:C.section,borderRadius:10,maxHeight:270,overflowY:'auto',marginTop:4}}>
        {options.map(p=><button type="button" role="option" aria-selected={partner===String(p.id)} key={p.id} onClick={()=>{setPartner(String(p.id));setPartnerQuery(p.username||p.alias||p.fid||p.id);}} style={{...profileButton,width:'100%',display:'block',textAlign:'left',minHeight:48,color:partner===String(p.id)?C.gold:C.white}}>
         <strong>{p.username||p.alias||'Unknown'}</strong><span style={{display:'block',fontSize:12,color:C.icy}}>[{p.allianceTag||'?'}] · {p.fid||'ID missing'}</span>
        </button>)}
        {!options.length&&<p style={{padding:10,fontSize:13,color:C.icy}}>No matching player. Try a Player ID.</p>}
       </div>}
      </div>
      <button type="button" style={profileButton} disabled={!partner} onClick={addPair}>Add</button>
   </div></>}
 </ProfileSection>;
}
