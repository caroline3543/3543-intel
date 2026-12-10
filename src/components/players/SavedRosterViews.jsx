import {useState} from 'react';
import {rosterViewFilters,rosterViewLimit} from '../../services/rosterViews.js';
import {C} from '../../utils/constants.js';

const presets=[
  {id:'all',name:'All players',filters:{}},{id:'castle',name:'Castle joiners',filters:{castleJoiners:true}},
  {id:'rally',name:'Rally leaders',filters:{role:'Rally Lead'}},{id:'helios',name:'Helios players',filters:{heliosAny:true}},
  {id:'review',name:'Needs review',filters:{},trackingView:'review'},
].map(view=>({...view,filters:rosterViewFilters(view.filters),sort:'name',sortDirection:'asc',trackingView:view.trackingView??'current'}));

export function SavedRosterViews({views,onUpdate,onApply,definition,search,control}) {
  const [editing,setEditing]=useState(null),[name,setName]=useState(''),[notice,setNotice]=useState('');
  function begin(view){setEditing(view?.id??'new');setName(view?.name??'');setNotice('');}
  function store(next,message){
    const saved=onUpdate(next);
    setNotice(saved?message:'We couldn’t save views on this device. Existing views are unchanged.');
    if(saved)setEditing(null);
  }
  function submit(event){
    event.preventDefault();
    const nextName=name.trim();
    if(!nextName)return;
    if(views.some(view=>view.id!==editing&&view.name.toLocaleLowerCase()===nextName.toLocaleLowerCase())){
      setNotice('A view already has this name.');return;
    }
    if(editing==='new'){
      if(views.length>=rosterViewLimit)return;
      store([...views,{id:crypto.randomUUID(),name:nextName,...definition}],'View saved on this device.');
    }else store(views.map(view=>view.id===editing?{...view,name:nextName}:view),'View renamed.');
  }
  const selected=[...views,...presets].find(view=>!search&&view.sort===definition.sort&&view.sortDirection===definition.sortDirection&&
    view.trackingView===definition.trackingView&&Object.entries(view.filters).every(([key,value])=>definition.filters[key]===value));
  return <section className="roster-saved-views" aria-label="Saved roster views">
    <div className="roster-views-bar">
      <span>Saved views</span>
      <div className="roster-view-chips">
        {[...presets,...views].map(view=><button key={view.id} type="button" aria-pressed={selected?.id===view.id}
          onClick={()=>onApply(view)}>{view.name}</button>)}
      </div>
    </div>
    <details style={{marginBottom:10}}>
    <summary style={{minHeight:36,display:'list-item',alignContent:'center',cursor:'pointer',fontSize:13,color:C.icy}}>
      Manage views
    </summary>
    <div style={{display:'grid',gap:8,background:C.card,borderRadius:12,padding:10}}>
      <p style={{fontSize:12,color:C.icy,margin:0}}>Views save filters and sorting on this device. Results use the current roster.</p>
      {views.map(view=><div key={view.id} style={{display:'flex',gap:6,flexWrap:'wrap'}}>
        <button type="button" style={{...control,flex:'1 1 90px',textAlign:'left'}} onClick={()=>onApply(view)}>{view.name}</button>
        <button type="button" style={control} aria-label={'Rename '+view.name} onClick={()=>begin(view)}>Rename</button>
        <button type="button" style={control} aria-label={'Delete '+view.name}
          onClick={()=>store(views.filter(item=>item.id!==view.id),'View deleted.')}>Delete</button>
      </div>)}
      {!editing&&<button type="button" style={control} disabled={views.length>=rosterViewLimit} onClick={()=>begin()}>Save current view</button>}
      {editing&&<form onSubmit={submit} style={{display:'grid',gap:8}}>
        <label style={{display:'grid',gap:5}}>View name
          <input autoFocus maxLength={40} required value={name} onChange={e=>setName(e.target.value)} style={{...control,width:'100%',fontSize:16}}/>
        </label>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <button type="submit" style={control}>Save view</button>
          <button type="button" style={control} onClick={()=>setEditing(null)}>Cancel</button>
        </div>
      </form>}
      {notice&&<p role="status" style={{margin:0,fontSize:13,color:C.icy}}>{notice}</p>}
    </div>
  </details></section>;
}
