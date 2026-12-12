import {Instructions} from './Instructions.jsx'
import {sameWorkspaceValue} from '../../shared/workspace.js'
import {useState} from 'react'
import {teamDefs} from '../../../src/services/teamPlanning.js'
import {conflicts} from '../../../src/services/relationships.js'
import {assess,initialRanks,omissions,owner,phases,points,sites,strategyCopy} from './phases.js'
import './battle.css'

const hints={players:'Add the players registered for this battle.',strategy:'Decide what your teams should focus on.',teams:'Organise players around your strategy.',plan:'Confirm what each team should do during battle.',review:'Check outstanding decisions and prepare instructions.'}
const fmt=n=>n.toLocaleString('en-NZ')
export function Battle(props){
 if(!props.isFoundry||!hints[props.view])return props.children
 return <Workspace {...props}/>
}
function Workspace({registrationSummary,saved,view,setView,joined,subs,chosen,legion,update,teamworkPreferences:prefs,onSaveTeamworkPreferences:save,children}){
 const [time,phase]=useState(0),[guide,help]=useState(true),[detail,details]=useState(false),[group,byTeam]=useState(false)
 const [minutes,duration]=useState(15),[first,capture]=useState(false)
 const p=saved.strategy||{}, defs=teamDefs(saved), members=id=>joined.filter(x=>saved.teams[x.id]===id)
 const active=defs.filter(d=>members(d.id).length),ids=active.map(d=>d.id)
 const {missing,spread,intent}=assess(p,ids)
 const ranks=p.ranks||initialRanks
 const label=id=>active.find(d=>d.id===id)?.name||omissions[id]||'Needs review'
 const [history,remember]=useState(null)
 const write=(fields,msg)=>{
  const previous={strategy:saved.strategy||{},teamMeta:saved.teamMeta||{}}
  const expected={...previous,...fields}
  remember({previous,expected,redo:false})
  update(fields,msg)
 }
 const change=patch=>write({strategy:{...p,version:1,...patch}})
 const safe=history&&sameWorkspaceValue(history.expected,{strategy:saved.strategy||{},teamMeta:saved.teamMeta||{}})
 function reverse(){
  if(!safe)return
  update(history.previous)
  remember({previous:history.expected,expected:history.previous,redo:!history.redo})
 }

 const scope='foundry:'+chosen,lib=prefs.libraries?.[scope]||{}
 const strategies=lib.strategies||{}
 function store(){
  const name=prompt('Strategy name')?.trim()
  if(!name)return
  const item={name,count:defs.length,plan:strategyCopy({...p,roles:Object.fromEntries(defs.map(d=>[d.id,saved.teamMeta?.[d.id]?.role||'standard']))})}
  save({...prefs,libraries:{...prefs.libraries,[scope]:{...lib,strategies:{...strategies,[crypto.randomUUID()]:item}}}})
 }
 const unplaced=joined.filter(x=>!ids.includes(saved.teams[x.id])).length
 const unknown=joined.filter(x=>!x.hasPower).length
 const leaders=active.filter(d=>!members(d.id).some(x=>x.id===saved.teamLeaders?.[d.id]))
 const ack=JSON.stringify(intent)
 const warnings=[joined.length!==30&&joined.length+' of 30 combatants registered',(!saved.date||!saved.time)&&'Set the battle time',unknown>0&&unknown+' with unknown troop power. Team balance is provisional.',unplaced>0&&unplaced+' unassigned',conflicts(saved,prefs).length>0&&'Review player relationships',leaders.length>0&&'Choose leaders for '+leaders.map(d=>d.name).join(', '),missing.length>0&&'Review coverage for '+missing.join(', '),p.gather&&!ids.includes(owner(p,sites[0],15))&&'Choose the Boiler Room team before gathering',...spread.map(id=>label(id)+' covers distant buildings. Consider assigning a closer team.')].filter(Boolean)
 const next=!joined.length?'players':!p.mode&&view!=='strategy'?'strategy':!active.length||unplaced?'teams':missing.length?'plan':'review'
 const go=id=>{setView(id);window.scrollTo(0,0)}
 const phasePicker=<div className="bf-line">{phases.map((t,i)=><button key={t} aria-pressed={t===time} onClick={()=>phase(t)}>{t}–{phases[i+1]||60} min</button>)}</div>
 const options=Object.entries(omissions).concat(active.map(d=>[d.id,d.name])).map(([id,n])=><option key={id} value={id}>{n}</option>)
 const card=(s)=>{
  const id=owner(p,s,time),key=time+'-'+s.id,hand=time===30&&s.id==='boiler'&&p.gather
  return <div className="bf-line" key={s.id}><span>{hand?'Boiler Room handover':s.name}<small>{fmt(s.rate)} pts/min{detail&&' · '+fmt(s.rate*5)+' first occupation · '+fmt(points(s,minutes,first))+' theoretical points'}</small></span>
  <select aria-label={'Assign '+s.name} value={ids.includes(id)?id:omissions[id]?id:'open'} onChange={e=>hand?change({handover:e.target.value}):change({orders:{...p.orders,[key]:e.target.value}})}>{options}</select>
  {!hand&&p.orders?.[key]&&time>s.opens&&<button onClick={()=>change({orders:{...p.orders,[key]:''}})}>Inherit</button>}</div>
 }
 const open=sites.filter(s=>s.opens<=time).sort((a,b)=>ranks[a.id]-ranks[b.id])
 const summary=<><h3>{view==='review'?'Readiness':'Registration'}</h3>{[['Combatants',joined.length+'/30'],['Substitutes',subs.length+'/10'],['Troop power',joined.length>unknown?fmt(joined.reduce((n,x)=>n+(x.power||0),0)):'—'],['Unknown power',unknown]].map(([n,v])=><div className="bf-line" key={n}>{n}<strong>{v}</strong></div>)}</>
 const map=<><h3>Battlefield</h3>{phasePicker}<div className="bf-map">{sites.map((s,i)=>{
 const id=owner(p,s,time),d=active.find(x=>x.id===id)
 return <span key={s.id} style={{left:s.x+'%',top:s.y+'%',opacity:id==='closed'?.55:1}}><b style={{background:d?.colour||'#a8b5c3'}}>{d?ids.indexOf(id)+1:id==='closed'?'×':id==='leave'?'–':id==='defer'?'…':'?'}</b>{['Boiler','Repair IV','Mercenary','Prototype I','Repair I','Imperial','Repair II','Prototype II','Munitions','Repair III','Transit'][i]}</span>
 })}</div>{active.map((d,i)=><small key={d.id}>{i+1} · {d.name}</small>)}<small>× Closed · ? Review · – Undefended · … Decide in battle</small>{time===30&&<small>Weapon Workshops open{p.gather?' · '+label(owner(p,sites[0],15))+' to gather':''}</small>}</>
 const side=['strategy','plan'].includes(view)?map:summary
 return <div className={'bf bf-'+view}>
 <div className="bf-ui bf-line">{guide?<span>{hints[view]}</span>:<span/>} {history&&(safe?<button onClick={reverse}>{history.redo?'Redo':'Undo'}</button>:<small>Plan changed. Review the latest decisions.</small>)}<button onClick={()=>help(!guide)}>{guide?'Guided':'Compact'}</button></div>
 <div className="bf-grid">
 {view==='players'?<aside className="bf-registration">{registrationSummary}</aside>:view!=='teams'&&<aside className="bf-ui bf-panel"><details open={window.innerWidth>=768}><summary>{['plan','strategy'].includes(view)?'Phase map':'Battle summary'}</summary>{side}</details></aside>}
 <div className="bf-main">
 {view==='strategy'&&<div className="bf-ui">
 <section className="bf-panel"><h2>Battle strategy</h2>
 <div className="bf-line">{['Simple','Advanced'].map(n=><button key={n} aria-pressed={p.mode===n} onClick={()=>change({mode:n})}>{n}</button>)}</div>
 <small>{p.mode==='Advanced'?'Plan building coverage and responsibilities throughout the battle.':'Simple is a good starting point. You can change styles without losing your work.'}</small>
 <label className="bf-line">Starting point<select value={p.template||''} onChange={e=>{
 const template=e.target.value
 if(p.template&& !confirm('Replace priority groups and the gathering switch? Team assignments stay in place.'))return
 change({template,gather:template==='Gathering support',ranks:template==='High-value buildings'?{...initialRanks,one:2,two:2,i:3,ii:3,iii:3,iv:3}:template==='Custom'?ranks:initialRanks})
 }}><option value="" disabled>Choose</option>{['Balanced control','High-value buildings','Gathering support','Custom'].map(n=><option key={n}>{n}</option>)}</select></label></section>
 <section className="bf-panel"><h3>Team setup</h3>
 <small>Set a player count or leave it blank to distribute remaining players. Standard strength is 100%.</small>
 {defs.map(d=><div className="bf-line" key={d.id}><span>{d.name}</span>
 <select aria-label={d.name+' role'} value={saved.teamMeta?.[d.id]?.role||'standard'} onChange={e=>{const role=e.target.value;write({teamMeta:{...saved.teamMeta,[d.id]:{...saved.teamMeta?.[d.id],role}},strategy:{...p,version:1,roles:{...p.roles,[d.id]:role}}})}}><option value="standard">Building</option><option value="gather">Gathering</option><option value="loot">Looting</option></select>
 {['sizes','weights'].map(k=><label key={k}><input type="number" min="1" max={k==='sizes'?30:500} aria-label={d.name+(k==='sizes'?' players':' strength')} placeholder="Auto" value={p[k]?.[d.id]??(k==='sizes'?'':100)} onChange={e=>change({[k]:{...Object.fromEntries(defs.map(x=>[x.id,k==='sizes'?'':100])),...p[k],[d.id]:e.target.value}})}/>{k==='weights'?'%':''}</label>)}</div>)}
 <label className="bf-line">Boiler team gathers after 30 minutes<input type="checkbox" checked={!!p.gather} onChange={()=>change({gather:!p.gather})}/></label>
 <details><summary>Organiser handover</summary><label>Private note<textarea maxLength={600} value={p.note||''} onChange={e=>change({note:e.target.value})}/></label>
 <button onClick={()=>change({checkpoint:strategyCopy(p)})}>Save restore point</button>
 {p.checkpoint&&<button onClick={()=>confirm('Restore coverage and targets as a new edit? Current players and team identities are kept.')&&change({...p.checkpoint,ack:''})}>Restore decisions</button>}</details>
 <details><summary>Reuse strategy</summary>{!Object.keys(strategies).length&&<small>No saved strategies</small>}
 {Object.entries(strategies).map(([id,item])=><button key={id} onClick={()=>{
 if(confirm(item.name+' · '+item.count+' teams'+(item.count!==defs.length?' · Different team counts. Review unmatched assignments.':'')+' Replace priorities, roles and coverage? Players, locks and power stay in place.')){
 const teamMeta={...saved.teamMeta}
 defs.forEach(d=>{if(item.plan.roles[d.id])teamMeta[d.id]={...teamMeta[d.id],role:item.plan.roles[d.id]}})
 write({teamMeta,strategy:{...structuredClone(item.plan),mode:p.mode||'Simple'}},'Strategy applied')
 }
 }}>{item.name}</button>)}
 {save&&<button onClick={store}>Save strategy</button>}</details></section>
 {p.mode==='Advanced'&&<section className="bf-panel"><h3>Building priorities</h3><small>Buildings in the same group have equal priority.</small>{[...sites].sort((a,b)=>ranks[a.id]-ranks[b.id]).map(s=><label className="bf-line" key={s.id}>{s.name}<select value={ranks[s.id]} onChange={e=>change({ranks:{...ranks,[s.id]:Number(e.target.value)}})}>{[1,2,3,4,5].map(n=><option key={n} value={n}>Priority {n}</option>)}</select></label>)}</section>}
 </div>}
 {view==='plan'&&<div className="bf-ui bf-panel"><h2>Battle responsibilities</h2>{phasePicker}
 <div className="bf-line"><button onClick={()=>byTeam(!group)}>{group?'By team':'By building'}</button><button onClick={()=>details(!detail)}>{detail?'Compact':'Details'}</button></div>
 {detail&&<div className="bf-line"><label>Minutes <input type="number" min="0" max="60" value={minutes} onChange={e=>duration(e.target.value)}/></label><label>First occupation <input type="checkbox" checked={first} onChange={()=>capture(!first)}/></label></div>}
 {group?[...new Set(open.map(s=>owner(p,s,time)))].map(id=><section key={id}><h3>{label(id)}</h3>{open.filter(s=>owner(p,s,time)===id).map(card)}</section>):open.map(card)}
 <button onClick={()=>go('buildings')}>Individual building assignments</button></div>}
 {view==='review'&&<div className="bf-ui"><section className="bf-panel"><h2>Review battle plan</h2>{warnings.map(w=><p key={w}>{w}</p>)}{intent.length>0&&<label><input type="checkbox" checked={p.ack===ack} onChange={()=>change({ack:p.ack===ack?'':ack})}/> Reviewed · {intent.join(', ')}</label>}</section><Instructions {...{saved,active,joined,chosen,legion,update,change,phasePicker,time}}/></div>}
 {children}
 </div></div>
 <div className="bf-ui bf-foot"><small>Next step</small><button onClick={()=>go(next)}>{{players:'Add registrations',strategy:'Prepare strategy',teams:'Prepare teams',plan:'Review coverage',review:'Review battle plan'}[next]}</button></div>
 </div>
}
