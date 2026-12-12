export const key=(a,b)=>JSON.stringify([String(a),String(b)].sort())
export function links(p={}){
 const edges=new Map()
 for(const [a,b] of p.pairs||[])if(a!==b)edges.set(key(a,b),'preferred')
 for(const [k,v] of Object.entries(p.rules||{}))if(['apart','together'].includes(v))edges.set(k,v)
 return [...edges].map(([k,v])=>[...JSON.parse(k),v])
}
export function components(ids,p){
 const group=new Map(ids.map(id=>[String(id),[String(id)]]))
 const edges=links(p).filter(([a,b])=>group.has(a)&&group.has(b))
 for(const [a,b,type] of edges)if(type==='together'&&group.get(a)!==group.get(b)){
  const merged=group.get(a).concat(group.get(b))
  merged.forEach(id=>group.set(id,merged))
 }
 const apart=edges.filter(e=>e[2]==='apart')
 return {group,apart,edges,contradiction:apart.some(([a,b])=>group.get(a)===group.get(b))}
}
export function change(p,a,targets,type){
 const rules={...p.rules},pairs=new Map(links(p).filter(e=>e[2]==='preferred').map(([x,y])=>[key(x,y),[x,y]]))
 for(const b of targets){
  if(String(a)===String(b))return null
  const k=key(a,b)
  delete rules[k];pairs.delete(k)
  if(type==='preferred')pairs.set(k,JSON.parse(k))
  else if(type)rules[k]=type
 }
 const next={...p,rules,pairs:[...pairs.values()]}
 return components([...new Set(links(next).flatMap(([x,y])=>[x,y]))],next).contradiction?null:next
}
export const participants=slot=>Object.keys(slot.registrations||{}).filter(id=>slot.registrations[id]==='join')
export function conflicts(slot,p){
 const teams=slot.teams||{}
 return components(participants(slot),p).edges.filter(([a,b,t])=>t==='apart'?teams[a]&&teams[a]===teams[b]:t==='together'&&teams[a]!==teams[b])
}

// Search whole connected components, retaining the best complete allocation within the budget.
export function solve({players,prefs,ids,fixed={},leaderIds=[],caps,shares,budget=12000}){
 const by=new Map(players.map(p=>[String(p.id),p]))
 const {group,edges,contradiction}=components([...by.keys()],prefs)
 const fail={error:'Check team sizes, leaders, locks and relationships.'}
 if(contradiction)return fail
 const groups=[...new Set(group.values())].map(m=>{
  const pins=new Set(m.map(i=>fixed[i]).filter(Boolean))
  return {m,pins,leaders:m.filter(i=>leaderIds.includes(i)),power:m.reduce((s,i)=>s+(by.get(i).power||0),0),links:edges.filter(([a,b])=>m.includes(a)||m.includes(b))}
 }).sort((a,b)=>b.pins.size-a.pins.size||b.leaders.length-a.leaders.length||b.m.length-a.m.length||b.power-a.power)
 if(groups.some(g=>g.pins.size>1||g.leaders.length>1))return fail
 const total=groups.reduce((s,g)=>s+g.power,0)||1
 const bins=ids.map(id=>({id,m:[],load:0,leader:null}))
 const teams={}
 let best,score=Infinity,solutions=0
 function search(n,bonus){
  if(--budget<0||solutions>=150)return
  if(n===groups.length){
   if(bins.some(b=>!b.m.length&&caps?.[b.id]!==0))return
   solutions++
   const cost=bins.reduce((s,b)=>s+Math.abs(b.load/total-shares[b.id])+.01*Math.abs(b.m.length/players.length-shares[b.id]),0)-bonus
   if(cost<score){score=cost;best={teams:{...teams},leaders:Object.fromEntries(bins.filter(b=>b.leader).map(b=>[b.id,b.leader]))}}
   return
  }
  const g=groups[n]
  for(const b of [...bins].sort((a,b)=>(a.load+a.m.length)/shares[a.id]-(b.load+b.m.length)/shares[b.id])){
   if(g.pins.size&&!g.pins.has(b.id)||b.leader&&g.leaders.length||b.m.length+g.m.length>(caps?.[b.id]??30))continue
   const linked=g.links.filter(([x,y])=>teams[x]===b.id||teams[y]===b.id)
   if(linked.some(e=>e[2]==='apart'))continue
   const affinity=linked.filter(e=>e[2]==='preferred').length*.003+g.m.filter(x=>b.m.some(y=>by.get(x).languages?.some(l=>by.get(y).languages?.includes(l)))).length*.001
   const prev=b.leader
   b.leader=g.leaders[0]||prev;b.m.push(...g.m);b.load+=g.power
   g.m.forEach(i=>teams[i]=b.id)
   search(n+1,bonus+affinity)
   g.m.forEach(i=>delete teams[i])
   b.m.splice(-g.m.length);b.load-=g.power;b.leader=prev
   if(budget<0||solutions>=150)return
  }
 }
 search(0,0)
 return best||(budget<0?{error:'Search limit reached. Try fewer locks or different sizes.'}:fail)
}
