import {useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {searchPlayers} from '../../../src/services/authorisedPlayerSearch.js';
import {PlayerIdentity} from '../../../src/components/players/PlayerIdentity.jsx';
import {registrationDestinations} from './globalPlayerSearch.js';
import {NameChanges} from './NameChanges.jsx';
import './globalPlayerSearch.css';

export function GlobalPlayerSearch({players,plan,storage,cached,canEdit,canRegister,onProfile,onAdd,onClose}) {
  const dialog=useRef(null),input=useRef(null),inFlight=useRef(false),listId=useId(),headingId=useId();
  const [query,setQuery]=useState(''),[active,setActive]=useState(-1),[selected,setSelected]=useState(null);
  const [section,setSection]=useState('actions'),[destination,setDestination]=useState(null),[role,setRole]=useState('');
  const [saving,setSaving]=useState(false),[notice,setNotice]=useState('');
  const results=useMemo(()=>searchPlayers(players,query),[players,query]);
  const player=players.find(row=>row.id===selected);
  const destinations=useMemo(()=>canRegister?registrationDestinations(storage,player):[],[canRegister,storage,player]);
  useLayoutEffect(()=>{
    const panel=dialog.current,opener=document.activeElement,overflow=document.body.style.overflow;
    const viewport=window.visualViewport;
    function resize(){
      if(!viewport||viewport.scale!==1){
        panel.style.removeProperty('--search-viewport');
        panel.style.removeProperty('--search-viewport-bottom');
        return;
      }
      panel.style.setProperty('--search-viewport',viewport.height+'px');
      panel.style.setProperty('--search-viewport-bottom',Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+'px');
    }
    panel.showModal();
    resize();
    viewport?.addEventListener('resize',resize);
    viewport?.addEventListener('scroll',resize);
    input.current.focus({preventScroll:true});
    document.body.style.overflow='hidden';
    return ()=>{
      viewport?.removeEventListener('resize',resize);
      viewport?.removeEventListener('scroll',resize);
      panel.close();
      document.body.style.overflow=overflow;
      opener?.focus({preventScroll:true});
    };
  },[]);
  useLayoutEffect(()=>{
    if(player)dialog.current.querySelector('[data-search-back]')?.focus({preventScroll:true});
  },[player?.id,section]);
  function select(id){setSelected(id);setSection('actions');setDestination(null);setRole('');setNotice('');}
  function back(){setSelected(null);setActive(-1);requestAnimationFrame(()=>input.current?.focus());}
  function onKey(event){
    if(event.nativeEvent.isComposing||!results.length)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      const step=event.key==='ArrowDown'?1:-1;
      const next=active<0?(step===1?0:results.length-1):(active+step+results.length)%results.length;
      setActive(next);
      document.getElementById(listId+'-'+next)?.scrollIntoView({block:'nearest'});
    }else if(event.key==='Enter'&&active>=0&&results[active]){
      event.preventDefault();select(results[active].id);
    }
  }
  async function copy(value,label){
    try{await navigator.clipboard.writeText(value);setNotice(label+' copied.');}
    catch{setNotice('Copy didn’t work. Select the text to copy it manually.');}
  }
  async function add(event){
    event.preventDefault();
    if(inFlight.current||!canRegister||!destination||!role)return;
    inFlight.current=true;setSaving(true);setNotice('');
    try{
      const result=await onAdd(player.id,destination,role);
      setNotice(result.error||result.message);
      if(result.verified){setSection('actions');setDestination(null);setRole('');}
      else if(result.pending){setDestination(null);setRole('');}
    }catch{setNotice('We couldn’t confirm the registration. Check the event before trying again.');}
    finally{inFlight.current=false;setSaving(false);}
  }
  return <dialog ref={dialog} className="global-player-dialog" aria-labelledby={headingId} onCancel={event=>{
    event.preventDefault();if(!inFlight.current)onClose();
  }}>
    <header><h2 id={headingId}>Find a player</h2><button type="button" disabled={saving} aria-label="Close player search" onClick={onClose}>×</button></header>
    {!player?<div className="global-player-body">
      {cached&&<p role="status">{players.length?'Showing previously retrieved players.':'Player search is temporarily unavailable.'}</p>}
      <div className="global-player-query">
        <input ref={input} role="combobox" aria-label="Search username, nickname or player ID" value={query}
          aria-autocomplete="list" aria-expanded={Boolean(results.length)} aria-controls={results.length?listId:undefined}
          aria-activedescendant={active>=0&&results[active]?listId+'-'+active:undefined}
          placeholder="Username, nickname or player ID" autoComplete="off"
          onChange={e=>{setQuery(e.target.value);setActive(-1);}} onKeyDown={onKey}/>
        {query&&<button type="button" aria-label="Clear player search" onClick={()=>{setQuery('');setActive(-1);input.current.focus();}}>×</button>}
      </div>
      {results.length>0?<div id={listId} role="listbox" aria-label="Matching players">
        {results.map((row,index)=><button type="button" role="option" id={listId+'-'+index} key={row.id}
          tabIndex={-1} aria-selected={index===active} onClick={()=>select(row.id)}>
          <PlayerIdentity player={row}/>
        </button>)}
      </div>:query.trim()&&(!cached||players.length>0)?<p role="status">No matching players found.</p>:null}
    </div>:<div className="global-player-body">
      <button type="button" data-search-back disabled={saving}
        onClick={section==='actions'?back:()=>{setSection('actions');setNotice('');}}>
        {section==='actions'?'‹ Search results':'‹ Player actions'}
      </button>
      <PlayerIdentity player={player}/>
      {section==='actions'&&<div className="global-player-actions">
        <button type="button" onClick={()=>onProfile(player.id,false)}>View profile</button>
        {canEdit&&<button type="button" onClick={()=>onProfile(player.id,true)}>Edit profile</button>}
        {player.username&&<button type="button" onClick={()=>copy(player.username,'Username')}>Copy username</button>}
        {player.fid&&<button type="button" onClick={()=>copy(String(player.fid),'Player ID')}>Copy player ID</button>}
        <button type="button" onClick={()=>setSection('changes')}>View changes</button>
        {destinations.length>0&&<button type="button" onClick={()=>{setSection('event');setNotice('');}}>Add to event plan</button>}
      </div>}
      {section==='changes'&&<NameChanges players={[player]} plan={plan} defaultChangeType="all" onOpen={()=>onProfile(player.id,false)}/>}
      {section==='event'&&<form className="global-player-event" onSubmit={add}>
        <label>Destination<select disabled={saving} required value={destination?.key||''}
          onChange={e=>setDestination(destinations.find(item=>item.key===e.target.value)||null)}>
          <option value="">Choose an event and legion</option>
          {destinations.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}
        </select></label>
        <label>Registration role<select disabled={saving} required value={role} onChange={e=>setRole(e.target.value)}>
          <option value="">Choose a role</option><option value="join">Combatant</option><option value="sub">Substitute</option>
        </select></label>
        {destination&&role&&<p>{destination.label} · {role==='join'?'Combatant':'Substitute'}</p>}
        <button className="global-player-confirm" disabled={saving||!canRegister||!destination||!role}>
          {saving?'Confirming shared save…':'Confirm registration'}
        </button>
      </form>}
      {notice&&<p role="status">{notice}</p>}
    </div>}
  </dialog>;
}
