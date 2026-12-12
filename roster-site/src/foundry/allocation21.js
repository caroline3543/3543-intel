export const ids=['Blue','Yellow','Green','Pink','Purple','Teal']
export const powerText=n=>n==null?'Unknown':n.toLocaleString('en-NZ')
export const sum=a=>a.reduce((v,x)=>v+x,0)
export const teamsOf=c=>ids.slice(0,c.count)
export const roleOf=(c,i)=>c.loot&&i===c.count-1?'Looting team':c.gather&&i===c.count-1-Number(!!c.loot)?'Gathering team':'Building team '+(i+1)
export const weight=(c,t)=>c.mode==='Custom strength'?Number(c.weights[t]??100):100
export function totals(players,c,map){
 const ts=teamsOf(c),known=players.filter(p=>Number.isFinite(p.power)),total=sum(known.map(p=>p.power))
 return ts.map(t=>{
  const group=players.filter(p=>map[p.id]===t),read=group.filter(p=>Number.isFinite(p.power))
  return {t,n:group.length,known:read.length,value:read.length?sum(read.map(p=>p.power)):null,target:known.length?Math.round(total*weight(c,t)/sum(ts.map(k=>weight(c,k)))):null}
 })
}
export function problem(players,c,map,rules,final=false){
 const ts=teamsOf(c),fixed=ts.filter(t=>c.sizes[t]!==''&&c.sizes[t]!=null),remaining=players.length-sum(fixed.map(t=>+c.sizes[t])),auto=ts.length-fixed.length
 if(fixed.some(t=>!Number.isInteger(+c.sizes[t])||+c.sizes[t]<1))return 'Enter whole team sizes of at least 1.'
 if(players.length<ts.length)return 'Add combatants or choose fewer teams.'
 if(remaining<auto)return 'Reduce team sizes by '+(auto-remaining)+' players.'
 if(!auto&&remaining)return 'Set a team to Auto to allocate the remaining players.'
 if(ts.some(t=>!(weight(c,t)>0&&Number.isFinite(weight(c,t)))))return 'Enter a positive percentage for each team.'
 const people=new Map(players.map(p=>[p.id,p.name])),parent=new Map(players.map(p=>[p.id,p.id]))
 function root(x){while(parent.get(x)!==x)x=parent.get(x);return x}
 const pairs=rules.filter(([a,b])=>people.has(a)&&people.has(b))
 for(const [a,b,k] of pairs)if(k==='must')parent.set(root(a),root(b))
 const pinned=new Map()
 for(const p of players){
  const t=map[p.id],g=root(p.id)
  if(!t){if(final)return 'Assign every combatant.';continue}
  if(!ts.includes(t))return 'Unlock or move a player before removing their team.'
  if(pinned.has(g)&&pinned.get(g)!==t)return p.name+' · These players must stay together. Unlock or move a player to resolve this conflict.'
  pinned.set(g,t)
 }
 for(const [a,b,k] of pairs)if(k==='apart'&&(root(a)===root(b)||pinned.has(root(a))&&pinned.get(root(a))===pinned.get(root(b))))return people.get(a)+' and '+people.get(b)+' · These players must be on separate teams. Check locks and required relationships.'
 for(const t of ts){
  const n=players.filter(p=>pinned.get(root(p.id))===t).length
  if(+c.sizes[t]&&(n>+c.sizes[t]||final&&n!==+c.sizes[t]))return 'Check the size of '+roleOf(c,ts.indexOf(t))+'. Unlock or move a player to resolve this conflict.'
  if(final&&!n)return 'Each team needs at least one player.'
 }
 return ''
}
export function allocate(players,c,rules,pins={},limit=45000){
 const issue=problem(players,c,pins,rules)
 if(issue)return {issue}
 const ts=teamsOf(c),by=new Map(players.map(p=>[p.id,[p]])),edges=rules.filter(([a,b])=>by.has(a)&&by.has(b))
 for(const [a,b,k] of edges)if(k==='must'&&by.get(a)!==by.get(b)){
  const g=by.get(a).concat(by.get(b));for(const p of g)by.set(p.id,g)
 }
 const pow=g=>sum(g.map(p=>p.power??0)),groups=[...new Set(by.values())]
 const apart=new Map(groups.map(g=>[g,new Set()]))
 for(const [a,b,k] of edges)if(k==='apart'){apart.get(by.get(a)).add(by.get(b));apart.get(by.get(b)).add(by.get(a))}
 const pin=g=>g.map(p=>pins[p.id]).find(Boolean)
 groups.sort((a,b)=>Number(!!pin(b))-Number(!!pin(a))||apart.get(b).size-apart.get(a).size||b.length-a.length||pow(b)-pow(a)||a[0].id.localeCompare(b[0].id))
 const dist=new Map(),bins=ts.map(()=>[]),total=pow(players)||1,weights=sum(ts.map(t=>weight(c,t)))
 const free=ts.filter(t=>!+c.sizes[t]),avg=(players.length-sum(ts.map(t=>+c.sizes[t]||0)))/(free.length||1)
 const score=(i,g)=>{
  const t=ts[i],set=bins[i].flat(),target=weight(c,t)/weights
  function cost(a){return 8*(pow(a)/total-target)**2+2*((a.length-(+c.sizes[t]||avg))/players.length)**2}
  let value=cost(set.concat(g))-cost(set)
  if(c.language)for(const p of g)if(set.some(q=>p.languages?.some(l=>l&&q.languages?.includes(l))))value-=.006
  if(c.preferred)for(const [a,b,k] of edges)if(k==='prefer'&&((by.get(a)===g&&dist.get(by.get(b))===i)||(by.get(b)===g&&dist.get(by.get(a))===i)))value-=.025
  return value
 }
 let steps=0
 function search(j,left){
  if(++steps>limit)return false
  const counts=bins.map(b=>sum(b.map(g=>g.length)))
  if(sum(ts.map((t,i)=>Math.max(0,(+c.sizes[t]||1)-counts[i])))>left)return false
  if(j===groups.length)return true
  const g=groups[j],locked=pin(g)
  const choices=ts.map((t,i)=>i).filter(i=>(!locked||ts[i]===locked)&&counts[i]+g.length<=(+c.sizes[ts[i]]||players.length)&&!bins[i].some(h=>apart.get(g).has(h)))
  if(c.mode!=='Manual allocation')choices.sort((a,b)=>score(a,g)-score(b,g)||a-b)
  for(const i of choices){
   bins[i].push(g);dist.set(g,i)
   if(search(j+1,left-g.length))return true
   bins[i].pop();dist.delete(g)
   if(steps>limit)break
  }
  return false
 }
 if(!search(0,players.length))return {issue:steps>limit?'Search limit reached. Try fewer fixed sizes.':'No valid allocation. Review team sizes, leaders, locks and required relationships.'}
 // Improve a feasible allocation by exchanging equal-sized, unpinned components.
 function quality(){
  let loss=0
  for(let i=0;i<ts.length;i++){
   const people=bins[i].flat()
   loss+=8*(pow(people)/total-weight(c,ts[i])/weights)**2
   if(c.language)for(const p of people)if(people.some(q=>q!==p&&p.languages?.some(l=>l&&q.languages?.includes(l))))loss-=.003
  }
  if(c.preferred)for(const [a,b,k] of edges)if(k==='prefer'&&dist.get(by.get(a))===dist.get(by.get(b)))loss-=.025
  return loss
 }
 if(c.mode!=='Manual allocation'){
  let best=quality()
  const movable=groups.filter(g=>!pin(g))
  for(let pass=0;pass<4;pass++){
   let improved=false
   for(let x=0;x<movable.length;x++)for(let y=x+1;y<movable.length;y++){
    const a=movable[x],b=movable[y],i=dist.get(a),j=dist.get(b)
    if(i===j||a.length!==b.length||bins[i].some(g=>g!==a&&apart.get(b).has(g))||bins[j].some(g=>g!==b&&apart.get(a).has(g)))continue
    const u=bins[i].indexOf(a),v=bins[j].indexOf(b)
    bins[i][u]=b;bins[j][v]=a;dist.set(a,j);dist.set(b,i)
    const candidate=quality()
    if(candidate<best-1e-10){best=candidate;improved=true}
    else{bins[i][u]=a;bins[j][v]=b;dist.set(a,i);dist.set(b,j)}
   }
   if(!improved)break
  }
 }
 const map=Object.fromEntries(players.map(p=>[p.id,ts[dist.get(by.get(p.id))]]))
 return {map,issue:problem(players,c,map,rules,true)}
}

export function relationshipConflict(plan,rules=[]){
 const joined=Object.keys(plan.registrations||{}).filter(id=>plan.registrations[id]==='join')
 const people=joined.map(id=>({id,name:'Player'}))
 if(!people.length)return ''
 const c={count:plan.teamCount||4,sizes:{},weights:{}}
 while(people.length<c.count)people.push({id:'unused-'+people.length})
 return problem(people,c,plan.teams||{},rules)
}
export function invalidChange(before,after){
 if(!after?.eventPlans)return false
 for(const [key,plan] of Object.entries(after.eventPlans)){
  if(!key.startsWith('["foundry",')||!plan)continue
  const old=before?.eventPlans?.[key]
  if(old===plan&&before?.builderPreferences===after.builderPreferences)continue
  const issue=relationshipConflict(plan,after.builderPreferences?.rules)
  if(issue&&(!old||!relationshipConflict(old,before?.builderPreferences?.rules)||JSON.stringify(old.teams)!==JSON.stringify(plan.teams)))return true
 }
 return false
}
