import {useEffect,useState} from 'react';
import {mightpulseRequest} from '../../../src/services/mightpulseService.js';
import {normalizeRankings,rankingScore} from '../../../src/services/stateRankingsService.js';
import {ScoreDistribution} from './ScoreDistribution.jsx';
import {AllianceStandings} from './AllianceStandings.jsx';
import {CompareWorkspace} from '../compare/ui/CompareWorkspace.jsx';
import {INTENT_EVENT} from '../compare/state.js';

const panel={background:'#15273A',border:'1px solid #344F69',borderRadius:15,padding:12};
const field={boxSizing:'border-box',width:'100%',minWidth:0,borderRadius:9,background:'#0F1D30',border:'1px solid #344F69',color:'#F2F7FD',fontSize:16,padding:'10px 9px'};
const btn={border:'1px solid #344F69',borderRadius:10,background:'#1E3448',color:'#F1F7FD',padding:'10px 12px',minHeight:44,fontSize:13,fontWeight:650,cursor:'pointer'};
const fmt=v=>v==null?'—':Number(v).toLocaleString('en-US');
const valid=s=>/^[1-9][0-9]{0,4}$/.test(s);
function Side({label,value,color}){return <div style={{minWidth:0}}><div style={{color,fontSize:11,fontWeight:700}}>{label}</div><div style={{fontSize:25,fontWeight:800,marginTop:5,fontVariantNumeric:'tabular-nums'}}>{value}</div></div>}
export function SvsComparison({players=[],plan=null,lastLabSummary=null,onLabSummary}){
 const [mode,setMode]=useState('alliances'),[ourState,setOurState]=useState('3573'),[theirState,setTheirState]=useState('');
 const [rankings,setRankings]=useState(null),[busy,setBusy]=useState(''),[errors,setErrors]=useState([]);
 const [aboutData,setAboutData]=useState(false),[showCopyPreview,setShowCopyPreview]=useState(false),[top,setTop]=useState(10),[showPlayers,setShowPlayers]=useState(false),[sort,setSort]=useState('power'),[copyStatus,setCopyStatus]=useState('');
 useEffect(()=>{const show=()=>setMode('alliances');window.addEventListener(INTENT_EVENT,show);return()=>window.removeEventListener(INTENT_EVENT,show);},[]);
 const key=[mode,ourState,theirState].join('|');
 const ready=valid(ourState)&&valid(theirState);
 const rankData=rankings?.key===key?rankings:null;
  const sides=rankData?.sides.map((r,i)=>r?(r.rows||[]):null);
 const entries=sides?.map(r=>r?.slice(0,top)||[]);
 const stateScores=sides?.map(r=>r?.map(p=>p.score).filter(v=>v!=null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0)||null);
 const copyLines=()=>{
  const lines=['STATE COMPARISON',ourState+' vs '+theirState,''];
  if(mode==='state'&&sides)lines.push('LABYRINTH · PUBLISHED TOP 100','Entries found: '+sides.map((v,i)=>(i?theirState:ourState)+': '+(v?.length??'unavailable')).join(' · '),'');
  lines.push('Based on available data; not a battle outcome prediction.');
  return lines.join('\\n');
 };
 const copy=async()=>{try{await navigator.clipboard.writeText(copyLines());setCopyStatus('Copied');}catch{setCopyStatus('Copy unavailable');}};
 const loadLab=async()=>{
  if(mode!=='state'||!ready||busy)return;setBusy('lab');setErrors([]);
  const states=[ourState,theirState];
  const results=await Promise.allSettled(states.map(state=>mightpulseRequest('rankings',{state:Number(state),board:'labyrinth',limit:100}).then(x=>normalizeRankings(x,state,'labyrinth'))));
  setRankings({key,sides:results.map(r=>r.status==='fulfilled'?r.value:null),at:new Date().toISOString()});
  setErrors(results.flatMap((r,i)=>r.status==='rejected'?[states[i]+': '+(r.reason?.message||'Could not load Labyrinth')]:[]));setBusy('');
 };
 return <section style={{padding:'12px 16px 35px',color:'#F2F7FD'}}>
  {mode==='state'&&<>
 <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:14}}><div><h2 style={{fontSize:23,letterSpacing:'-.5px',margin:'0 0 3px'}}>Compare</h2><div style={{fontSize:12,color:'#A7BED4'}}>Battle intelligence</div></div><button style={{...btn,background:'transparent',border:0}} onClick={()=>setAboutData(v=>!v)}>ⓘ About data</button></div>
  {aboutData&&<div style={{...panel,fontSize:12,color:'#A8BFD5',lineHeight:1.5,marginBottom:12}}>Lab rankings show the published top 100, not every player. Alliance statistics use available roster records and exclude missing values. The chart shows Pre-FC through FC8. Lab results are saved after a successful lookup; refreshing does not modify Members or TAL.</div>}
  <div style={{background:'#15273A',borderRadius:14,padding:4,display:'grid',gridTemplateColumns:'1fr 1fr',gap:5,marginBottom:12}}>{[['state','States'],['alliances','Alliances']].map(([id,label])=><button key={id} aria-pressed={mode===id} onClick={()=>{setMode(id);setErrors([])}} style={{...btn,border:0,background:mode===id?'#416181':'transparent'}}>{label}</button>)}</div>
  </>}
 {mode==='alliances'&&<CompareWorkspace players={players} plan={plan} onStates={()=>setMode('state')}/>}
  {mode==='state'&&<div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:9}}>
   {[0,1].map(i=><div key={i} style={{minWidth:0}}><label style={{color:i?'#EBC18A':'#89C4FF',fontSize:11,fontWeight:700}}>{i?'OPPONENT':'YOUR SIDE'}</label><input style={{...field,marginTop:7}} aria-label={i?'Opponent state':'Your state'} inputMode="numeric" placeholder="State ID" value={i?theirState:ourState} onChange={e=>i?setTheirState(e.target.value):setOurState(e.target.value)}/></div>)}
  </div>}


  {mode==='state'&&ourState==='3573'&&<AllianceStandings players={players} lastLabSummary={lastLabSummary} onLabSummary={onLabSummary}/>}
  {mode==='state'&&<div style={{...panel,marginTop:13}}>
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10}}><div><h3 style={{margin:'0 0 4px',fontSize:17}}>Labyrinth rankings</h3><div style={{color:'#A8BFD5',fontSize:12}}>Published top 100 per state</div></div><button style={btn} disabled={!ready||!!busy} onClick={loadLab}>{busy==='lab'?'Loading…':rankData?'Refresh':'Compare'}</button></div>
   {rankData&&<><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginTop:16}}>{[0,1].map(i=><Side key={i} label={i?'OPPONENT':'YOUR SIDE'} color={i?'#EBC18A':'#89C4FF'} value={sides[i]?.length??'—'}/>)}</div><div style={{fontSize:12,color:'#A8BFD5',marginTop:8}}>Matching players in the published leaderboard. This is not an overall battle-strength score.</div>
    <ScoreDistribution title="Labyrinth score distribution" description="Published top-100 leaderboard sample" ours={stateScores?.[0]} theirs={stateScores?.[1]} ourLabel={ourState} theirLabel={theirState} coverageNote="This compares published leaderboard entries, not all players in either state. Scores from missing entries are excluded."/>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginTop:16}}><label style={{fontSize:12,color:'#A8BFD5'}}>Show top <select style={{...field,width:90,marginLeft:5,fontSize:13}} value={top} onChange={e=>setTop(Number(e.target.value))}>{[10,25,50,100].map(v=><option key={v}>{v}</option>)}</select></label><button style={btn} onClick={()=>setShowPlayers(v=>!v)}>{showPlayers?'Hide players':'Show players'}</button></div>
    {showPlayers&&<div style={{marginTop:12}}><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:5}}>{[0,1].map(i=><strong key={i} style={{color:i?'#EBC18A':'#89C4FF',fontSize:12}}>{i?theirState:ourState}</strong>)}</div>{Array.from({length:Math.max(entries[0]?.length||0,entries[1]?.length||0)},(_,j)=>{const pair=[entries[0]?.[j],entries[1]?.[j]],scores=pair.map(p=>p?Number(rankingScore(p,'labyrinth')):NaN);return <div key={j} style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,borderTop:'1px solid #30465B',padding:'9px 0',alignItems:'stretch'}}>{pair.map((p,i)=>{const score=scores[i],other=scores[1-i],valid=Number.isFinite(score)&&Number.isFinite(other);return <div key={i} style={{minWidth:0,display:'flex',flexDirection:'column',gap:5}}><strong style={{fontSize:12,overflowWrap:'anywhere'}}>{p?'#'+p.rank+' '+p.username:'No entry'}</strong><div style={{fontSize:12,fontVariantNumeric:'tabular-nums',fontWeight:700,color:!valid?'#AFC4D8':score>other?'#74D5A1':score<other?'#F49B9B':'#AFC4D8'}}>{p?'Score: '+rankingScore(p,'labyrinth'):'—'}{valid?(score>other?' ↑':score<other?' ↓':' ='):''}</div></div>})}</div>})}</div>}
   </>}
  </div>}
  {mode==='state'&&rankData&&<div style={{...panel,marginTop:14}}>
   <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}><div><strong style={{fontSize:16}}>Share comparison</strong><div style={{fontSize:12,color:'#A8BFD5',marginTop:3}}>Plain-language results for alliance chat</div></div><button style={{...btn,background:'transparent'}} onClick={()=>setShowCopyPreview(v=>!v)}>{showCopyPreview?'Hide':'Preview'}</button></div>
   {showCopyPreview&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontFamily:'inherit',fontSize:12,lineHeight:1.6,background:'#102238',padding:12,borderRadius:10}}>{copyLines()}</pre>}
   <button style={{...btn,width:'100%',marginTop:10,background:'#355879'}} onClick={copy}>Copy results</button>
  </div>}
  {mode==='state'&&errors.length>0&&<div role="alert" style={{...panel,marginTop:12,color:'#F2C58B'}}>{errors.map((e,i)=><div key={i}>{e}</div>)}</div>}
  {copyStatus&&<p role="status" style={{color:'#A8BFD5',fontSize:12}}>{copyStatus}</p>}
  <p style={{fontSize:11,color:'#91A9BF',lineHeight:1.5,marginTop:15}}>Alliance charts use recorded members, not the entire state. Lab rankings use the published top 100. Missing values are excluded.</p>
 </section>;
}
