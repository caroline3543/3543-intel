import {AttendanceExtension} from '../../src/components/players/SoftDarkProfile.jsx';
import {PastProfile} from './events/PastProfile.jsx';
import {LocalStateScope} from './localStateScope.js';
import {LocalEvents} from './LocalEvents.jsx';
import {NameChanges} from './components/NameChanges.jsx';
import {recordPlayerObservation,PROFILE_HISTORY_FIELDS} from '../../src/services/playerObservationService.js';
import React,{useEffect,useRef,useState} from 'react';
import {RosterTab} from '../../src/components/players/RosterTab.jsx';
import {newPlayer} from '../../src/data/playerSchema.js';
import {withBuiltinRole} from '../../src/utils/roles.js';
import {normalizeStateId} from '../../src/services/stateWorkspaceService.js';
import {allianceRows,mergeAllianceProfiles} from '../../src/services/allianceImportService.js';
import {fetchMightpulseAlliance} from '../../src/services/mightpulseService.js';
import {stateStore} from './stateStore.js';
import './stateSpaces.css';

export function StateSpaces({children,onLogout,preview=false}){
  const dialog=useRef(null),store=useRef(null);
  const [record,setRecord]=useState(null),[ids,setIds]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const active=record?.id||'3573';
  const selection=preview?'demo-state':'caroline-last-state';
  const storage=()=>store.current??=stateStore(preview);
  async function select(value,create=false){
    setBusy(true);setError('');
    try{
      const id=normalizeStateId(value);
      let next=null;
      if(id!=='3573'||preview){
        next=await storage().read(id);
        if(!next && !create)throw Error('Could not open that state.');
        if(!next)next=await storage().save({id,revision:0,players:[],notes:'',roles:[]});
      }
      setRecord(next);
      try{localStorage.setItem(selection,id)}catch{}
      dialog.current?.close();
      window.scrollTo(0,0);
    }catch(e){setError(e.message||'Could not open this state.')}
    finally{setBusy(false)}
  }
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let saved;
    try{saved=localStorage.getItem(selection)}catch{}
    select(saved||'3573',preview).finally(()=>setReady(true));
  },[]);
  useEffect(()=>{document.title=active+' · Caroline'},[active]);
  async function open(){
    setError('');dialog.current.querySelector("form").reset();dialog.current.showModal();
    try{setIds((await storage().list()).filter(id=>id!=='3573'))}
    catch{setError('Local storage unavailable. Check your browser settings.')}
  }
  function picker(disabled=false){
    return <button className="state-picker" disabled={disabled} aria-haspopup="dialog" aria-label={'Switch state, current state '+active} onClick={open}>{active} · Caroline <span>⌄</span></button>
  }
  return <>
    {ready&&(record?<LocalRoster key={active} {...{record,setRecord,picker,onLogout,preview}} store={storage()}/>:preview?<button onClick={open}>Choose state</button>:children(picker))}
    {error&&!dialog.current?.open&&<p role="alert">{error}</p>}
    <dialog className="state-ui" ref={dialog} aria-label="Switch state" onClose={()=>setError('')}>
      <div className="state-line"><h2>Switch state</h2><button onClick={()=>dialog.current.close()}>Close</button></div>
      {['3573',...ids].map(id=><button className="state-row" key={id} disabled={busy} aria-current={id===active} onClick={()=>select(id)}>
        State {id} {id===active?'✓':''}<small>{preview?'Preview':id==='3573'?'Shared with leaders':'This device'}</small></button>)}
      <form onSubmit={event=>{event.preventDefault();select(event.target.elements.number.value,true)}}>
        <label htmlFor="state-number">Add a state</label>
        <div className="state-line"><input id="state-number" name="number" placeholder="State number" inputMode="numeric" required pattern="[1-9][0-9]{0,4}"/><button className="gold" disabled={busy}>Open</button></div>
        <small>New rosters start empty. They stay in this browser and are separate from 3573.</small>
      </form>
      <div role="alert">{error}</div>
    </dialog>
  </>
}

function LocalRoster({record,setRecord,store,picker,onLogout,preview}){
  const {id,players}=record;
  const [tab,setTab]=useState('Members');
  const [profile,setProfile]=useState(null);
  function navigate(next){
    setTab(next);setPanel('');setRows(null);notify('');window.scrollTo(0,0);
  }
  function openProfile(key){setProfile(key);navigate('Members')}
  const [message,notify]=useState(''),[busy,setBusy]=useState(false),[notes,setNotes]=useState(record.notes);
  const [panel,setPanel]=useState(''),[rows,setRows]=useState(null);
  const alliances=new Set(players.map(p=>p.allianceTag).filter(Boolean)).size;
  const pending=useRef(false);
  const dirty=notes!==record.notes;
  async function save(patch,success='Saved on this device.'){
    if(pending.current)return false;
    pending.current=true;setBusy(true);
    try{
      const next=await store.save({...record,...patch});
      setRecord(next);notify(success);return true;
    }catch(e){notify(e.message||'Unable to save. Check available storage.');return false}
    finally{pending.current=false;setBusy(false)}
  }
  function update(list){
    const changes=new Map(list.map(p=>[p.id,p]));
    const observedAt=new Date().toISOString();
    return save({players:players.map(p=>{
      const next=changes.get(p.id);
      if(!next||!PROFILE_HISTORY_FIELDS.some(k=>next[k]!==p[k]))return next||p;
      const values=player=>Object.fromEntries(PROFILE_HISTORY_FIELDS.map(k=>[k,player[k]]));
      const observation={stateId:id,stream:'profile',observedAt};
      const prior=p.observationHistory?.some(e=>e.stream==='profile')?p:
        recordPlayerObservation(p,p,{...observation,observedAt:new Date(Date.parse(observedAt)-1).toISOString(),values:values(p)});
      return recordPlayerObservation(prior,next,{...observation,values:values(next)});
    })});
  }
  async function add(event){
    event.preventDefault();
    const form=event.currentTarget;
    const {username,tag,fid}=Object.fromEntries(new FormData(form));
    if(!username.trim())return notify('Enter a player name.');
    if(fid&&players.some(p=>String(p.fid)===fid))return notify('This player ID is already in the roster.');
    const player=newPlayer({username:username.trim(),fid,allianceTag:tag.trim(),stateId:id});
    if(await save({players:[...players,player]},player.username+' added.'))form.reset();
  }
  async function lookup(event){
    event.preventDefault();
    const tag=event.currentTarget.elements.tag.value.trim();
    setBusy(true);notify('Fetching '+tag+'…');setRows(null);
    try{
      const response=await fetchMightpulseAlliance(id,tag);
      if(!response.data?.alliance?.kid&&!response.data?.members?.every(m=>m.kid))throw Error('Unable to verify the roster state.');
      if(response.data?.alliance?.abbr&&response.data.alliance.abbr.toLowerCase()!==tag.toLowerCase())throw Error('The alliance tag did not match.');
      const members=allianceRows(response,id,tag);
      if(!members.length)throw Error('No players returned.');
      setRows(members);notify('');
    }catch(e){notify(e.message)}
    finally{setBusy(false)}
  }
  async function apply(){
    try{
      const result=mergeAllianceProfiles(players,rows,id);
      if(await save({players:result.players},'Roster updated.')){setRows(null);setPanel('')}
    }catch(e){notify(e.message)}
  }
  return <AttendanceExtension.Provider value={id=><PastProfile id={id} workspace={{...record,settings:{...record.settings,stateId:record.id}}}/>}> <LocalStateScope.Provider value={(preview?'demo:':'device:')+id+':'}>
    <main className="state-local" data-caroline-app="">
    <section className="state-ui">
      <div className="state-line">{picker(busy||dirty)}{!preview&&<button disabled={dirty||busy} onClick={onLogout}>Sign out</button>}</div>
      <small>{preview?'Preview · ':''}This browser only · {players.length} {players.length===1?'player':'players'} · {alliances} {alliances===1?'alliance':'alliances'}</small>
      <nav aria-label="State workspace" className="local-tabs">{['Members','Events','Changes'].map(name=>
        <button key={name} disabled={busy||dirty} aria-pressed={tab===name} onClick={()=>navigate(name)}>{name}</button>)}</nav>
      <p role="status">{message}</p>
      {tab==='Members'&&<>
      <div className="state-line">{['Add player',...preview?[]:['Load alliance'],'State notes'].map(label=><button key={label} disabled={busy||(dirty&&label!=='State notes')} aria-pressed={label===panel} onClick={()=>{if(dirty)return;setPanel(panel===label?'':label);notify('');setRows(null)}}>{label}</button>)}</div>
      {panel==='Add player'&&<form onSubmit={add}>
        <input required name="username" aria-label="Player name" placeholder="Player name" maxLength={80}/>
        <div className="state-line"><input name="tag" aria-label="Alliance tag" placeholder="Alliance tag" maxLength={16}/><input name="fid" placeholder="Player ID (optional)" aria-label="Player ID" inputMode="numeric" pattern="[1-9][0-9]{3,14}"/></div>
        <button className="gold" disabled={busy}>Add to {id}</button>
      </form>}
      {panel==='Load alliance'&&<form onSubmit={lookup}>
        <div className="state-line"><input required name="tag" placeholder="Alliance tag" aria-label="Alliance tag" maxLength={16} onChange={()=>setRows(null)}/><button disabled={busy}>Find alliance</button></div>
        {rows&&<><small>{rows[0].allianceTag} · {rows.length} players. Matching player IDs will be updated. Other players stay on the roster.</small><button type="button" className="gold" onClick={apply} disabled={busy}>Import to {id}</button></>}
      </form>}
      {panel==='State notes'&&<form onSubmit={e=>{e.preventDefault();save({notes})}}>
        <textarea aria-label="State notes" rows={5} value={notes} onChange={e=>{setNotes(e.target.value);notify('')}} placeholder="Alliance contacts, event times or plans"/>
        <div className="state-line"><button type="button" disabled={busy} onClick={()=>{setNotes(record.notes);setPanel('')}}>Cancel</button><button className="gold" disabled={busy||!dirty}>Save notes</button></div>
      </form>}
      {!players.length&&!panel&&<><h2>Start your roster</h2><small>Add a player{preview?'':' or load an alliance'} for state {id}. Switching states keeps each roster separate.</small></>}
      </>}
    </section>
    {tab==='Events'&&<div inert={busy?'':undefined}><LocalEvents {...{record,save,notify}} onProfile={openProfile}/></div>}
    {tab==='Changes'&&<NameChanges players={players} defaultChangeType="all" onOpen={openProfile}/>}
    {tab==='Members'&&!!players.length&&<div inert={busy?'':undefined}><RosterTab initialPlayerId={profile} onInitialPlayerOpened={()=>setProfile(null)} rosterState={id} adaptiveLayout players={players} events={[]} roles={withBuiltinRole(record.roles)} onSaveCustomRoles={roles=>save({roles})}
      onSavePlayer={player=>update([player])} onUpdatePlayers={update} onDeletePlayer={key=>{if(confirm('Remove this player from state '+id+'?'))save({players:players.filter(p=>p.id!==key)})}}
      teamworkPreferences={record.teamwork||{players:{},pairs:[]}} onSaveTeamworkPreferences={teamwork=>save({teamwork})}
      onLoadAlliance={preview?undefined:()=>{setPanel('Load alliance');window.scrollTo(0,0)}} showToast={notify}/></div>}
  </main></LocalStateScope.Provider></AttendanceExtension.Provider>
}
