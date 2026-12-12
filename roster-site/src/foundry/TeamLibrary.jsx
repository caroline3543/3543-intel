import {useState} from 'react'
export function Library({saved,library,updateLib,defs,run,hasTeams,setCount,setSettingsOpen,chooseSetup,setPreview}){
 const [message,say]=useState('')
 const setups=library.setups||{}
 const current=defs.map(d=>({...d,role:saved.teamMeta?.[d.id]?.role||'standard'}))
 function store(items,id=crypto.randomUUID(),initial=''){
  const name=window.prompt('Setup name',initial)?.trim()
  if(!name)return
  if(Object.entries(setups).some(([k,v])=>k!==id&&v.name.toLowerCase()===name.toLowerCase()))return say('Choose a different name.')
  updateLib({setups:{...setups,[id]:{name,items}}});say('Setup saved.')
 }
 function useSetup({items}){
  const matching=items.filter((item,i)=>item.id===current[i]?.id)
  if(!hasTeams){chooseSetup({items});setPreview(null);setCount(items.length);setSettingsOpen(true);return say('Preview teams to check the new setup.')}
  const review=matching.map((item,i)=>current[i].name+' → '+item.name+' ('+item.role+')').join('\n')
  if(!window.confirm((items.length!==current.length?'Different team counts. Only matching teams will change.\n':'')+review+'\nKeep all players in place and apply these settings?'))return
  run({type:'setup',items:current.map((item,i)=>matching[i]||item)})
 }
 return <details className="tw-adv team-library"><summary>Saved team setups</summary>
 {hasTeams&&<div className="tw-choices"><button className="tw-btn" onClick={()=>store(current)}>Save current setup</button>
 <button className="tw-btn" onClick={()=>run({type:'setup',reset:true,items:current})}>Reset names and colours</button></div>}
 <h3 className="tw-h3">Manage saved setups</h3>
 {!Object.keys(setups).length&&<p className="tw-sub">No saved setups for this alliance yet.</p>}
 {Object.entries(setups).map(([id,item])=><div key={id}><p>{item.name}{library.defaultId===id?' · Default':''}</p>
 <p className="tw-sub">{item.items.map(i=>i.name).join(' · ')}</p>
 <div className="tw-choices">{[['Use saved setup',()=>useSetup(item)],['Make default',()=>updateLib({defaultId:id})],['Rename',()=>store(item.items,id,item.name)],['Duplicate',()=>store(item.items,undefined,item.name+' copy')],['Delete',()=>{if(confirm('Delete '+item.name+' from saved setups?')){const next={...setups};delete next[id];updateLib({setups:next,...(library.defaultId===id?{defaultId:null}:{})})}}]].map(([text,fn])=><button key={text} className="tw-btn" onClick={fn}>{text}</button>)}</div></div>)}
 <p role="status">{message}</p></details>
}
