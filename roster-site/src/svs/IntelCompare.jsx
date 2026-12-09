import {useMemo,useState} from 'react';
import {useIntelligence} from '../intelligence/ui/useIntelligence.js';
import {sourceMembers,summarize,lead} from '../intelligence/compare.js';
import {rootSnapshots,checkpointsOf,isArchived} from '../intelligence/snapshots.js';
import {exactNumber,utc,ageLabel,splitKey} from '../intelligence/core.js';

// Compare saved intelligence sources. Reuses the same top-8 Labyrinth and city-power
// semantics as the live comparison; own-team sources are read-only views of own data.
const btn={border:'1px solid #344F69',borderRadius:10,background:'#1E3448',color:'#F1F7FD',padding:'10px 12px',minHeight:44,fontSize:13,fontWeight:650,cursor:'pointer'};
const field={boxSizing:'border-box',width:'100%',minWidth:0,borderRadius:9,background:'#0F1D30',border:'1px solid #344F69',color:'#F2F7FD',fontSize:16,padding:'10px 9px'};
const panel={background:'#15273A',border:'1px solid #344F69',borderRadius:15,padding:12};
const enc=s=>JSON.stringify(s),dec=v=>{try{return JSON.parse(v);}catch{return null;}};
function options(store,plan){
 const out=[];
 const live=Object.values(store.alliances).filter(a=>!a.archivedAt&&store.rosters[a.key]).map(a=>[enc({type:'alliance',key:a.key}),'['+a.tag+'] S'+a.state+' · live roster']);
 if(live.length)out.push(['Live alliances',live]);
 const roots=rootSnapshots(store).filter(s=>!isArchived(store,s.content.id));
 const name=s=>store.snapshotMeta[s.content.id]?.name||s.content.defaultName;
 if(roots.length){
  out.push(['Snapshots · at capture',roots.map(s=>[enc({type:'snapshot',id:s.content.id,mode:'capture'}),name(s)])]);
  out.push(['Snapshots · latest observed',roots.map(s=>[enc({type:'snapshot',id:s.content.id,mode:'latest'}),name(s)+' · latest'])]);
  const cps=roots.flatMap(r=>checkpointsOf(store,r.content.id));
  if(cps.length)out.push(['Checkpoints',cps.map(s=>[enc({type:'snapshot',id:s.content.id,mode:'capture'}),name(s)])]);
 }
 const colls=Object.values(store.collections).filter(c=>!c.archivedAt);
 if(colls.length)out.push(['Event collections · combined',colls.flatMap(c=>[[enc({type:'collection',id:c.id,mode:'capture'}),c.name+' · at capture'],[enc({type:'collection',id:c.id,mode:'latest'}),c.name+' · latest']])]);
 const teams=(plan?.teams||[]).filter(t=>t.members?.length);
 if(teams.length)out.push(['Our teams (read-only)',teams.map(t=>[enc({type:'team',id:t.id}),'Our '+t.host+' Legion '+(t.number??'')])]);
 return out;
}
function Column({sum,color}){
 const l=sum.lab;
 return <div style={{minWidth:0}}>
  <div style={{color,fontSize:12,fontWeight:700,overflowWrap:'anywhere'}}>{sum.label}</div>
  <div style={{fontSize:12,color:'#A8BFD5',marginTop:4}}>{sum.players} players{sum.duplicates?' ('+sum.duplicates+' duplicates removed)':''}</div>
  {[
   ['Labyrinth · top 8',l.top8?exactNumber(l.top8.total):'Needs 8 known scores ('+l.known+')'],
   ['Top 8 share of total',l.top8Share!=null?(l.top8Share*100).toFixed(1)+'%':'—'],
   ['Labyrinth · top 30',l.top30?exactNumber(l.top30.total):'Needs 30 known scores ('+l.known+')'],
   ['Labyrinth scores known',l.known+' / '+sum.players],
   ['City power total',sum.power.known?exactNumber(sum.power.total):'Unknown'],
   ['City power average',sum.power.average!=null?exactNumber(Math.round(sum.power.average)):'Unknown'],
   ['Troop power known',sum.troopPower.known+' / '+sum.players],
   ['FC8 or higher',sum.furnace.known?sum.furnace.fc8+' of '+sum.furnace.known:'Unknown'],
  ].map(([k,v])=><div key={k} style={{borderTop:'1px solid #30465B',padding:'8px 0',fontSize:12}}><div style={{color:'#A8BFD5'}}>{k}</div><div style={{fontSize:15,fontWeight:700,fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'}}>{v}</div></div>)}
  <div style={{fontSize:11,color:'#91A9BF',borderTop:'1px solid #30465B',paddingTop:8}}>Observed {sum.observed.from?(sum.observed.from===sum.observed.to?utc(sum.observed.from):utc(sum.observed.from)+' – '+utc(sum.observed.to)):'time unknown'}{sum.observed.to?' ('+ageLabel(sum.observed.to)+')':''}</div>
 </div>;
}
export function IntelCompare({players=[],plan=null}){
 const {store,ready}=useIntelligence();
 const groups=useMemo(()=>options(store,plan),[store,plan]);
 const flat=groups.flatMap(g=>g[1]);
 const [a,setA]=useState(''),[b,setB]=useState('');
 const [copy,setCopy]=useState('');
 const sums=[a,b].map(v=>{const src=dec(v);return src?summarize(sourceMembers(store,src,{players,plan})):null;});
 const ld=sums[0]&&sums[1]?lead(sums[0].lab.top8?.total??null,sums[1].lab.top8?.total??null):null;
 const text=()=>sums.filter(Boolean).map(s=>s.label+'\nPlayers: '+s.players+'\nLabyrinth top 8: '+(s.lab.top8?exactNumber(s.lab.top8.total):'insufficient data')+' (scores known: '+s.lab.known+'/'+s.players+')\nCity power total: '+(s.power.known?exactNumber(s.power.total):'unknown')+'\nObserved: '+(s.observed.to?utc(s.observed.to):'unknown')).join('\n\n')+'\n\nBased on saved observations; not a battle outcome prediction.';
 if(!ready)return <p role="status" style={{color:'#A8BFD5',fontSize:12}}>Opening saved intelligence…</p>;
 if(!flat.length)return <div style={{...panel,marginTop:13,fontSize:13,color:'#A8BFD5',lineHeight:1.5}}>No saved intelligence to compare yet. Track alliances and capture roster snapshots in Intelligence, then compare them here.</div>;
 return <div style={{...panel,marginTop:13}}>
  <h3 style={{margin:'0 0 4px',fontSize:17}}>Saved intelligence</h3>
  <div style={{fontSize:12,color:'#A8BFD5',marginBottom:12}}>Live alliances, roster snapshots, combined collections, checkpoints and our own teams</div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:9}}>
   {[[a,setA,'Side A','#89C4FF'],[b,setB,'Side B','#EBC18A']].map(([v,set,label,color])=><div key={label} style={{minWidth:0}}><label style={{color,fontSize:11,fontWeight:700}}>{label.toUpperCase()}<select aria-label={'Comparison source '+label} value={v} onChange={e=>set(e.target.value)} style={{...field,marginTop:7,fontSize:14}}><option value="">Choose a source</option>{groups.map(([g,items])=><optgroup key={g} label={g}>{items.map(([val,text])=><option key={val+text} value={val}>{text}</option>)}</optgroup>)}</select></label></div>)}
  </div>
  {sums.some(Boolean)&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:12,marginTop:14}}>{sums.map((s,i)=>s&&<Column key={i} sum={s} color={i?'#EBC18A':'#89C4FF'}/>)}</div>}
  {ld&&<div style={{marginTop:12,fontSize:13,fontWeight:700}}>{ld.winner===-1?'Top 8 Labyrinth totals are tied':ld.percent==null?'Percentage lead unavailable (lower total is zero)':(ld.winner===0?'Side A':'Side B')+' leads top 8 Labyrinth by '+ld.percent.toFixed(1)+'%'}</div>}
  {sums[0]&&sums[1]&&!ld&&<div style={{marginTop:12,fontSize:12,color:'#E0B56C'}}>Top 8 comparison needs at least 8 known Labyrinth scores on both sides. Unknown scores are never treated as zero.</div>}
  {sums.some(Boolean)&&<div style={{marginTop:12}}><button type="button" style={btn} onClick={async()=>{try{await navigator.clipboard.writeText(text());setCopy('Copied');}catch{setCopy('Copy unavailable');}}}>Copy results</button>{copy&&<span role="status" style={{fontSize:12,color:'#A8BFD5',marginLeft:10}}>{copy}</span>}</div>}
  <p style={{fontSize:11,color:'#91A9BF',lineHeight:1.5,marginTop:12}}>Values are the saved observations shown with their dates; refresh in Intelligence to update them. Own-team figures are read from this workspace and are never changed by enemy intelligence.</p>
 </div>;
}
