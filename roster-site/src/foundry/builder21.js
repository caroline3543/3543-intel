import {ids,teamsOf,roleOf,problem,allocate,totals,powerText,sum} from './allocation21.js'
import {exchangeBuildings,openingSlots} from './buildingSlots.js'
const palette=['#5085F5','#FDF77F','#A3D16E','#D44A7B','#AF42EB','#5AC4F6']
const esc=s=>String(s??'').replace(/[&<>"']/g,k=>'&#'+k.charCodeAt(0)+';')
const modes=['Equal strength','Custom strength','Manual allocation']
const kinds={must:'Must be together',prefer:'Works well with',apart:'Keep apart'}
const options=(a,v)=>a.map(([id,name])=>`<option value="${esc(id)}" ${id===v?'selected':''}>${esc(name)}</option>`).join('')
const button=(key,text,primary=false)=>`<button type="button" data-action="${key}" class="${primary?'primary':''}">${esc(text)}</button>`
const tick=(name,label,val)=>`<label>${label}<input type="checkbox" data-field="${name}" ${val?'checked':''}></label>`
const empty=()=>({count:4,sizes:{},weights:{},mode:modes[0],language:true,preferred:true})
export function mountBuilder(host,initial,style){
 const root=host.shadowRoot||host.attachShadow({mode:'open'})
 let data=initial,players,plan,prefs,c,map,rules,leaders,locks,manual,meta,duties,order,stage,confirmed,base,dirty,stale,history=[],fold=false,msg='',editor=-1,query='',swap=-1,manage=false
 const signature=d=>JSON.stringify([d.players.map(p=>[p.id,p.power,p.languages]),d.plan.occurrenceId,d.plan.teamRevision,d.plan.teams,d.plan.assignments,d.plan.teamLocks,d.plan.teamLeaders,d.plan.teamMeta,d.plan.buildingOrder,d.plan.builder21,d.prefs])
 function load(){
  players=data.players;plan=data.plan;prefs=data.prefs||{}
  c=structuredClone(plan.builder21?.config||{...empty(),count:Math.max(3,plan.teamCount||4)})
  rules=structuredClone(prefs.rules??(data.pairs||[]).map(([a,b])=>[a,b,'prefer']))
  map={...plan.teams};locks={...plan.teamLocks};manual={...plan.manualTeams};leaders={...plan.teamLeaders}
  order=plan.buildingOrder||[];duties={...plan.builder21?.duties};meta=structuredClone(plan.teamMeta||{})
  for(const t of ids)if(plan.teamNames?.[t]&&!meta[t]?.name)meta[t]={...meta[t],name:plan.teamNames[t]}
  confirmed=!!Object.keys(map).length;stage=confirmed?'saved':'setup';dirty=false;stale=false;base=signature(data);history=[];editor=swap=-1;msg='';manage=false
 }
 const buildingIndex=t=>openingSlots(teamsOf(c),order,c).teams.indexOf(t)
 const name=t=>confirmed?meta[t]?.name||t:roleOf(c,buildingIndex(t))
 const colour=t=>confirmed?meta[t]?.colour||palette[ids.indexOf(t)]:'#8d9eb1'
 const person=i=>players[i]
 const pins=()=>Object.fromEntries(players.filter(p=>map[p.id]&&(locks[p.id]||manual[p.id])).map(p=>[p.id,map[p.id]]))
 function validate(final=false){
  const occupied=stage==='setup'?pins():{...map}
  for(const [t,id] of Object.entries(leaders)){
   if(!id)continue
   if(!teamsOf(c).includes(t)||!players.some(p=>p.id===id)||occupied[id]&&occupied[id]!==t)return 'Choose a different team leader or unlock the player.'
   occupied[id]=t
  }
  return problem(players,c,occupied,rules,final)
 }
 function snapshot(){return structuredClone({c,map,rules,leaders,locks,manual,meta,duties,order,stage,confirmed})}
 function remember(){history.push(snapshot());if(history.length>40)history.shift();dirty=true;if(stage==='saved')stage='edit'}
 function restore(){if(history.length)({c,map,rules,leaders,locks,manual,meta,duties,order,stage,confirmed}=history.pop());editor=swap=-1}
 function preview(){
  msg=validate();if(msg)return
  const fixed=pins()
  for(const [t,id] of Object.entries(leaders))if(id)fixed[id]=t
  const result=allocate(players,c,rules,fixed)
  if(result.issue){msg=result.issue;return}
  remember();map=c.mode===modes[2]?{...Object.fromEntries(Object.entries(map).filter(([,t])=>teamsOf(c).includes(t))),...fixed}:result.map
  stage='review';editor=-1;manage=false;host.scrollIntoView()
 }
 function changePlayer(i,to,j=-1){
  const id=person(i).id,other=person(j)?.id
  if([id,other].some(x=>x&&(locks[x]||Object.values(leaders).includes(x)))){msg='Unlock the player or change the leader first.';return}
  const next={...map}
  if(other){if(!map[id]||!map[other]){msg='Assign both players before swapping.';return}next[other]=map[id]}
  if(to)next[id]=to;else delete next[id]
  msg=problem(players,c,next,rules)
  if(msg)return
  remember();map=next;if(to)manual[id]=true;else delete manual[id];if(other)manual[other]=true
 }
 function save(clear=false){
  if(stale||data.sync==='conflict'){msg='Review the latest shared plan before saving.';return}
  if(!clear&&(msg=validate(true)))return
  if(teamsOf(c).some(t=>meta[t]?.name!==undefined&&!meta[t].name.trim())){msg='Enter a team name.';return}
  const active=teamsOf(c),slots=openingSlots(active,order,c),assignments={}
  for(const [id,t] of Object.entries(map)){
   const old=openingSlots(ids.slice(0,plan.teamCount||4),plan.buildingOrder,plan.builder21?.config).buildings[plan.teams?.[id]]
   const index=old?.indexOf(plan.assignments?.[id])??-1
   assignments[id]=duties[id]||slots.buildings[t][index]||slots.buildings[t][0]
  }
  if(!clear&&JSON.stringify(map)===JSON.stringify(plan.teams)&&JSON.stringify(order)===JSON.stringify(plan.buildingOrder||[])&&JSON.stringify(duties)===JSON.stringify(plan.builder21?.duties||{})&&c.count===plan.teamCount&&!!c.gather===!!plan.builder21?.config?.gather&&!!c.loot===!!plan.builder21?.config?.loot){
   for(const id of Object.keys(assignments))delete assignments[id]
   Object.assign(assignments,plan.assignments)
  }
  const patch={teamCount:c.count,teams:map,teamLocks:locks,manualTeams:manual,teamLeaders:leaders,teamMeta:meta,teamNames:Object.fromEntries(Object.entries(meta).filter(([,v])=>v.name).map(([k,v])=>[k,v.name])),buildingOrder:slots.teams,assignments,teamRevision:(plan.teamRevision||0)+1,builder21:{config:c,duties}}
  dirty=false
  Promise.resolve(data.save(structuredClone(patch),structuredClone({...prefs,rules}))).then(result=>{
   if(result?.error||result?.changed===false){dirty=true;msg=result.error||'Plan not applied. Check required relationships in both legions and review the latest plan.';render()}
  }).catch(()=>{dirty=true;msg='Could not save. Keep this page open and retry.';render()})
 }
 function relationships(){
  if(editor<0)return ''
  const me=person(editor)
  return `<section><h2>Teammates · ${esc(me.name)}</h2><input aria-label="Search players" placeholder="Search players" data-field="query" value="${esc(query)}">
   ${players.map((p,i)=>{if(i===editor||!p.name.toLowerCase().includes(query.toLowerCase()))return ''
   const selected=rules.filter(([a,b])=>[a,b].includes(me.id)&&[a,b].includes(p.id))
   return `<details ${selected.length?'open':''}><summary>${esc(p.name)} · ${selected.length}</summary>${Object.entries(kinds).map(([k,title])=>tick('rule:'+i+':'+k,title,selected.some(r=>r[2]===k))).join('')}</details>`}).join('')}
   ${button('done','Done')}</section>`
 }
 function player(p,i,setup=false){
  const count=rules.filter(([a,b])=>a===p.id||b===p.id).length
  return `<div class="player" data-player="${i}" draggable="${!setup}"><div class="row">${/^https:\/\//.test(p.avatarUrl)?`<img width="36" height="36" alt="" src="${esc(p.avatarUrl)}">`:''}<div class="grow"><strong>${esc(p.name)}</strong><br>${(p.languages||[]).map(l=>`<span class="chip">${esc(l)}</span>`).join(' ')}</div><span>${powerText(p.power)}</span></div>
  <div class="actions">${button('rel:'+i,'Teammates · '+count)}
  ${setup?'':`<select aria-label="Move ${esc(p.name)}" data-field="move:${i}">${options([['','Unassigned'],...teamsOf(c).map(t=>[t,name(t)])],map[p.id]||'')}</select>
  ${map[p.id]?button('lock:'+i,locks[p.id]?'Unlock':'Lock')+button('swap:'+i,swap===i?'Cancel':swap>=0?'Swap here':'Swap')+`<select aria-label="Duty for ${esc(p.name)}" data-field="duty:${i}">${options([['','Team duty'],['Gathering','Gathering'],['Looting','Looting']],duties[p.id]||'')}</select>`:''}`}</div>
  ${editor===i?relationships():''}</div>`
 }
 function setup(){
  const ts=teamsOf(c),fixed=sum(ts.map(t=>+c.sizes[t]||0)),issue=validate()
  const fields=k=>ts.map((t,i)=>`<label>${roleOf(c,i)}<span><input data-field="${k}:${t}" type="number" min="1" placeholder="Auto" value="${esc(c[k][t]??(k==='weights'?100:''))}">${k==='weights'?' %':''}</span></label>`).join('')
  return `<h1>Create teams</h1><p>${players.length} combatants available</p>
  <section><label>Teams<select data-field="count">${options([3,4,5,6].map(n=>[n,n]),c.count)}</select></label><hr>
  <h2>Specialist teams</h2>${tick('gather','Dedicated gathering team',c.gather)}${tick('loot','Dedicated looting team',c.loot)}
  <small>Optional. Uses teams from your selected team count.</small><hr>
  <h2>Players per team</h2>${fields('sizes')}<small>Leave blank to allocate automatically.</small>
  <p aria-live="polite" class="${issue?'warn':''}">${esc(issue||fixed+' specified. '+(players.length-fixed)+' will be allocated automatically.')}</p></section>
  <section><h2>Team strength</h2><select aria-label="Team strength" data-field="mode">${options(modes.map(m=>[m,m]),c.mode)}</select>
  <p>${['Balance troop power across teams.','Make selected teams stronger or weaker.','Choose players for each team.'][modes.indexOf(c.mode)]}</p>
  ${c.mode===modes[1]?fields('weights')+'<small>100% is standard strength. 50% is half as strong.</small>':''}</section>
  <section><h2>Allocation preferences</h2>${tick('language','Group by language',c.language)}<small>Keep players who share a language together where possible.</small>
  ${tick('preferred','Preferred teammates',c.preferred)}<small>Assign players who work well together when possible.</small><hr>
  <strong>Required relationships</strong><p>Must be together and Keep apart are always respected.</p>
  <details data-key="leaders"><summary>Assign team leaders</summary>${[...new Set([...ts,...Object.keys(leaders)])].map((t,i)=>`<label>${i>=ts.length?'Removed team':roleOf(c,i)}<select data-field="leader:${t}">${options([['','None'],...players.map(p=>[p.id,p.name])],leaders[t]||'')}</select></label>`).join('')}</details>
  <details data-key="people"><summary>Teammates</summary>${players.map((p,i)=>player(p,i,true)).join('')}</details>
  <div class="actions">${button('preset','Save preset')}${prefs.preset?button('load','Load preset'):''}</div></section>
  ${button('preview','Preview teams',true)}`
 }

 function review(){
  const ts=teamsOf(c),rows=totals(players,c,map),assigned=sum(rows.map(x=>x.n)),missing=players.length-sum(rows.map(x=>x.known)),issue=validate(true)
  const teamOptions=ts.map(t=>[t,name(t)])
  const groups=[...ts,''].map((t,j)=>{
   const members=players.map((p,i)=>map[p.id]===t||!t&&!map[p.id]?player(p,i):'').join('')
   if(!t&&!members)return ''
   return `<section data-team="${t}"><h2 style="color:${t&&confirmed?colour(t):'inherit'}">${t?esc(name(t)):'Unassigned'} ${t&&confirmed?' · '+roleOf(c,buildingIndex(t)):''}</h2>
   ${t?`<label>Team leader<select data-field="leader:${t}">${options([['','None'],...players.filter(p=>map[p.id]===t).map(p=>[p.id,p.name])],leaders[t]||'')}</select></label>`:''}${members}</section>`
  }).join('')
  return `<h1>${confirmed?'Teams':'Review teams'}</h1><section class="sticky">
  <div class="row"><strong>Team balance</strong><small>${assigned}/${players.length} assigned · ${players.length-assigned} unassigned</small>${button('fold',fold?'＋':'−')}</div>
  <div class="bar">${rows.map(x=>`<span style="flex:${x.value||0};background:${colour(x.t)}"></span>`).join('')}</div>
  ${fold?'':`<div class="stats" style="--cols:${ts.length>4?3:ts.length}">${rows.map(x=>`<div><small style="color:${confirmed?colour(x.t):'inherit'}">${esc(name(x.t))} · ${x.n}</small><br><strong>${powerText(x.value)}</strong><br><small>Goal ${powerText(x.target)}</small></div>`).join('')}</div>
  <small>${missing?'Estimate · Add troop power for '+missing+(missing===1?' player':' players')+' to improve balance.':'Closest available balance.'}</small>`}
  <div role="status" class="${issue?'warn':''}">${esc(issue||'No conflicts')}</div></section>
  <div class="actions">${button('settings','Rebalance teams')}${button('undo','Undo')}</div>
  ${confirmed?`<details data-key="manage"><summary>Manage teams</summary><section><h2>Rename teams and change colours</h2>
  ${ts.map((t,i)=>`<label>${roleOf(c,i)}<input maxlength="40" aria-label="Rename team ${i+1}" data-field="name:${t}" value="${esc(name(t))}"><input aria-label="Change colour ${i+1}" type="color" data-field="colour:${t}" value="${esc(colour(t))}"></label>`).join('')}
  ${button('reset','Reset names and colours')}<hr><h2>Swap teams</h2>
  <p>Exchange building assignments. Players stay with their teams.</p>
  <div class="actions"><select aria-label="First team" id="a">${options(teamOptions,ts[0])}</select><select aria-label="Second team" id="b">${options(teamOptions,ts[1])}</select>${button('exchange','Swap buildings')}</div>
  <hr>${button('clear','Clear teams')}</section></details>`:''}
  ${groups}
  ${stage==='saved'?button('buildings','Assign buildings',true):stage==='review'?button('confirm','Confirm teams',true):button('save','Save changes',true)}`
 }
 function render(){
  const open=[...root.querySelectorAll('details[open][data-key]')].map(d=>d.dataset.key)
  const active=root.activeElement,field=active?.dataset.field,pos=active?.selectionStart
  root.innerHTML=`<style>${style}</style><main><small>Events / Foundry / Teams</small>
  ${stale?'<p class="warn">The shared plan changed. Review it before saving.</p>'+button('reload','Load latest plan'):''}
  ${stage==='setup'?setup():review()}
  ${stage==='setup'&&confirmed?button('reload','Cancel changes'):''}
  <p role="status">${esc(dirty?'Unsaved changes':data.status||'')}</p>
  ${msg?`<div class="message" role="alert">${esc(msg)} ${button('dismiss','OK')}</div>`:''}</main>`
  for(const k of open){const d=root.querySelector('[data-key="'+k+'"]');if(d)d.open=true}
  if(field){
   const el=[...root.querySelectorAll('[data-field]')].find(x=>x.dataset.field===field)
   if(el){el.focus({preventScroll:true});if(pos!=null)el.setSelectionRange(pos,pos)}
  }
 }
 function input(el){
  const [k,t,kind]=el.dataset.field.split(':'),v=el.type==='checkbox'?el.checked:el.value
  msg=''
  if(k==='query')query=v
  else if(k==='move')changePlayer(+t,v)
  else{
   remember()
   if(k==='count'){c.count=+v;for(const t of ids.slice(c.count))if(!leaders[t])delete leaders[t]}
   else if(k==='sizes'||k==='weights'){
    c[k][t]=v
    const fixed=sum(teamsOf(c).map(id=>+c.sizes[id]||0)),issue=validate(),note=root.querySelector('[aria-live]')
    note.textContent=issue||fixed+' specified. '+(players.length-fixed)+' will be allocated automatically.'
    note.className=issue?'warn':''
    return
   }
   else if(k==='leader'){if(v)leaders[t]=v;else delete leaders[t]}
   else if(k==='name'||k==='colour'){
    meta[t]={...meta[t],[k]:k==='colour'?v.toUpperCase():v}
    if(k==='name'&&root.querySelector('[data-action="save"]'))return
   }
   else if(k==='duty')duties[person(+t).id]=v
   else if(k==='rule'){
    const a=person(editor).id,b=person(+t).id
    rules=rules.filter(([x,y,z])=>!(z===kind&&[x,y].includes(a)&&[x,y].includes(b)))
    if(v)rules.push([a,b,kind])
    msg=validate()
   }else c[k]=v
  }
  render()
 }
 root.oninput=e=>{if(e.target.dataset.field&&['number','text'].includes(e.target.type))input(e.target)}
 root.onchange=e=>{if(e.target.dataset.field&&!['number','text'].includes(e.target.type))input(e.target)}
 root.onclick=e=>{
  if(!e.target.dataset.action)return
  const [key,arg]=e.target.dataset.action.split(':'),i=+arg
  msg=''
  switch(key){
   case 'rel':editor=editor===i?-1:i;query='';break
   case 'done':editor=-1;break
   case 'preset':prefs={...prefs,preset:structuredClone(c)};base=signature({...data,prefs});data.preferences(prefs);break
   case 'load':remember();c=structuredClone(prefs.preset);break
   case 'preview':preview();break
   case 'confirm':if(!(msg=validate(true))){remember();confirmed=true;stage='edit';host.scrollIntoView()}break
   case 'save':
    if(new Set(teamsOf(c).map(t=>name(t).trim().toLowerCase()).filter(Boolean)).size!==c.count){msg='Choose a unique name for each team.';break}
    save();break
   case 'reload':load();break
   case 'fold':fold=!fold;break
   case 'undo':if(history.length)restore();else if(data.undo)data.undo();else msg='No changes to undo.';break
   case 'settings':stage='setup';editor=-1;host.scrollIntoView();break
   case 'buildings':if(!(msg=validate(true)))data.buildings();break
   case 'lock':{remember();const id=person(i).id;if(locks[id])delete locks[id];else locks[id]=true;break}
   case 'swap':if(swap<0)swap=i;else{if(i!==swap)changePlayer(swap,map[person(i).id],i);swap=-1}break
   case 'reset':if(confirm('Restore the default team names and colours. Players, leaders and building assignments will stay the same.')){remember();meta={}}break
   case 'clear':if(confirm('Clear teams, leaders, locks and building assignments? Registrations and troop power will stay.')){remember();map={};locks={};leaders={};manual={};order=[];meta={};duties={};save(true)}break
   case 'exchange':{
    const a=root.getElementById('a').value,b=root.getElementById('b').value
    const slots=openingSlots(teamsOf(c),order,c).buildings
    if(a===b){msg='Choose two different teams.';break}
    if(confirm(name(a)+' receives '+slots[b].join(', ')+'. '+name(b)+' receives '+slots[a].join(', ')+'. Swap buildings?')){
     remember();order=exchangeBuildings({buildingOrder:order,teams:{}},teamsOf(c),a,b).buildingOrder
    }break
   }
  }
  render()
 }
 let drag=null
 root.ondragstart=e=>{const p=e.target.closest('[data-player]');if(p){drag=+p.dataset.player;e.dataTransfer.setData('text/plain',String(drag))}}
 root.ondragover=e=>{if(drag!==null)e.preventDefault()}
 root.ondragend=()=>{drag=null}
 root.ondrop=e=>{e.preventDefault();const t=e.target.closest('[data-team]');if(t&&drag!==null){changePlayer(drag,t.dataset.team);drag=null;render()}}
 for(const type of ["click","change","input","dragstart","dragover","dragend","drop"]){const fn=root["on"+type];root["on"+type]=null;root.addEventListener(type,fn)}
 load();render()
 return next=>{
  const changed=signature(next)!==signature(data)||data.status!==next.status||data.sync!==next.sync
  data=next
  if(!changed)return
  if(signature(next)!==base){
   if(dirty)stale=true
   else load()
  }
  render()
 }
}

