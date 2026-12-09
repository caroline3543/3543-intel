import {useMemo,useRef,useState,useEffect} from 'react';
import './HeroGear.css';
import {shareGearImage} from './gearExport.js';
import {GROUPS,SLOTS,heroRows,groupTotal,scaleFor,totalLabel,slotText,slotValue,qualityColor,readView,writeView} from './gearModel.js';

// Shared Hero gear subview (Members and Intelligence). Purely presentational: the owner passes the
// heroes it already holds and decides what "refresh" does, so this adds no request of its own.
const fmtTime=iso=>{if(!iso)return null;const d=new Date(iso);return Number.isNaN(d.getTime())?null:d.toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});};
const initials=n=>String(n||'?').split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
const sub=r=>[r.troop,r.generation!=null?'Gen '+r.generation:null,r.rarity].filter(Boolean).join(' · ');
const stat=r=>[r.level!=null?'Lv '+r.level:null,r.stars!=null?r.stars+'★':null,r.position!=null?'Arena slot '+r.position:null].filter(Boolean).join(' · ');

function Img({src,alt='',fallback}){
 const [bad,setBad]=useState(false);
 return src&&!bad?<img src={src} alt={alt} loading="lazy" crossOrigin="anonymous" onError={()=>setBad(true)}/>:<span aria-hidden="true">{fallback}</span>;
}
function Portrait({row,small}){
 return <span className="portrait" style={{'--rc':qualityColor(row.rarity)||undefined}}><Img src={row.icon} fallback={initials(row.name)}/></span>;
}
function Slot({row,slotKey,label,onOpen,metric}){
 const slot=row.slots[slotKey],txt=slotText(slot,'enhancement');
 if(!slot)return <span className="slot empty" role="img" aria-label={row.name+' '+label+': no slot reported'}><span className="e">—</span></span>;
 return <button type="button" className="slot" style={{'--q':qualityColor(slot.quality)||undefined}} onClick={()=>onOpen({row,slotKey,label})}
  aria-label={`${row.name} ${label}: enhancement ${slotText(slot,'enhancement')}, mastery ${slotText(slot,'mastery')}${slot.quality?', '+slot.quality:''}. Open details`}>
  <span className="art"><Img src={slot.icon} fallback={label[0]}/></span>
  <span className="e">{slot.enhancement==null?<span className="unk">?</span>:slot.enhancement}</span>
  <span className="m">{slot.mastery==null?'':'M'+slot.mastery}</span>
 </button>;
}
function Inspector({sel,onClose}){
 const ref=useRef(null);useEffect(()=>{ref.current?.focus();},[sel]);
 if(!sel)return null;
 const {row,label}=sel,slot=row.slots[sel.slotKey];
 const kv=(k,v)=><div className="hg-kv"><span>{k}</span><span>{v}</span></div>;
 return <section className="hg-inspect" aria-label={row.name+' '+label+' details'}>
  <div className="hg-bar"><h3 ref={ref} tabIndex={-1} style={{flex:1}}>{row.name} · {label}</h3><button type="button" onClick={onClose} aria-label="Close slot details">✕</button></div>
  {kv('Item',slot?.name||'Not reported')}
  {kv('Quality',slot?.quality||'Not reported')}
  {kv('Enhancement',slotText(slot,'enhancement')+(slot?.red&&slot.enhancementRaw!=null?' (reported '+slot.enhancementRaw+')':''))}
  {kv('Mastery',slotText(slot,'mastery'))}
 </section>;
}
function Legend(){
 return <div className="hg-legend" aria-label="Legend">
  {GROUPS.map(g=><span key={g.key}><i style={{background:g.color}}/>{g.label}: {g.slots.map(s=>SLOTS.find(x=>x.key===s).label).join(' + ')}</span>)}
  <span>Enhancement / Mastery levels as reported. “?” = not reported.</span>
 </div>;
}

export function EquipmentMatrix({rows,onOpen}){
 return <div className="hg-scroll" tabIndex={0} role="region" aria-label="Hero equipment matrix (scrolls sideways on small screens)">
  <table>
   <colgroup><col style={{width:140}}/>{[0,1,2,3,4].map(i=><col key={i} className="c"/>)}</colgroup>
   <thead><tr>
    <th className="hero" scope="col">Hero</th><th scope="col">Widget</th>
    <th className="leth" scope="col">Goggles</th><th className="leth" scope="col">Boots</th>
    <th className="health" scope="col">Gloves</th><th className="health" scope="col">Belt</th>
   </tr></thead>
   <tbody>{rows.map(r=><tr key={r.index}>
    <td className="hero"><div className="herobtn"><Portrait row={r}/><span><span className="hname">{r.name}</span><span className="hsub">{sub(r)}</span><span className="hsub">{stat(r)}</span></span></div></td>
    <td>{r.widget.present?<span className="slot" style={{'--q':'var(--gold)'}} role="img" aria-label={r.name+' exclusive widget level '+(r.widget.level??'not reported')}><span className="art"><Img src={r.widget.icon} fallback="W"/></span><span className="e">{r.widget.level??'?'}</span></span>
     :<span className="slot empty" role="img" aria-label={r.name+': no exclusive widget'}><span className="e">—</span></span>}</td>
    {['goggles','boots','gloves','belt'].map(k=><td key={k}><Slot row={r} slotKey={k} label={SLOTS.find(s=>s.key===k).label} onOpen={onOpen}/></td>)}
   </tr>)}</tbody>
  </table>
 </div>;
}

export function GearChart({rows,metric,onMetric}){
 const scale=useMemo(()=>scaleFor(rows,metric),[rows,metric]);
 const pct=v=>Math.min(100,(v/scale.max)*100)+'%';
 return <div className="hg-chart">
  <div className="hg-bar"><span className="hg-note" style={{flex:1}}>Equipment levels only, one common scale for every hero.</span>
   <div className="hg-seg" role="radiogroup" aria-label="Chart measure">
    {[['enhancement','Enhancement'],['mastery','Mastery']].map(([k,l])=><button key={k} type="button" role="radio" aria-checked={metric===k} onClick={()=>onMetric(k)}>{l}</button>)}
   </div>
  </div>
  <div className="hg-axis" aria-hidden="true">{scale.ticks.map(t=><span key={t} style={{left:(t/scale.max*100)+'%'}}>{t}</span>)}</div>
  {rows.map(r=>{
   return <div className="hg-row" key={r.index}>
    <div className="top"><Portrait row={r}/><span><span className="hname">{r.name}</span><span className="hsub">{sub(r)}</span></span></div>
    <div className="hg-bars">
     {GROUPS.map(g=>{
      const t=groupTotal(r,g.key,metric);
      return <div key={g.key} className="hg-line">
       <b style={{color:g.color}}>{g.label}</b>
       <div className="hg-track" role="img" aria-label={`${r.name} ${g.label} ${metric}: ${totalLabel(t)}`}>
        <div className="hg-fill" style={{width:t.total==null?'0':pct(t.total),'--c':g.color}}>
         {t.parts.filter(p=>p.value!=null&&p.value>0).map(p=><span key={p.key} className="seg" aria-hidden="true" title={p.label+' '+p.value} style={{width:(p.value/t.total*100)+'%'}}/>)}
        </div>
       </div>
       <p className="hg-val">{t.status==='unknown'?<span className="unk">Unknown</span>:<b>{totalLabel(t)}</b>}{' '}<small>({t.parts.map(p=>p.label+' '+(p.value==null?'?':p.value)).join(' + ')})</small></p>
      </div>;
     })}
    </div>
   </div>;
  })}
  <Legend/>
 </div>;
}

export function HeroGearView({heroes,identity,observedAt,retrievedAt,source='Retrieved',status,busy=false,onRefresh,onBack,backLabel='Back to profile',exportable=true,shareHook=shareGearImage,
 title='Hero gear',metaLabel='Arena defence team',view:viewProp,onViewChange}){
 const [viewState,setViewState]=useState(()=>viewProp||readView());
 const view=viewProp||viewState;
 const [metric,setMetric]=useState('enhancement'),[sel,setSel]=useState(null),[shareBusy,setShareBusy]=useState(false),[shareMsg,setShareMsg]=useState(null);
 const rows=useMemo(()=>heroRows(heroes),[heroes]);
 const setView=v=>{writeView(v);setViewState(v);onViewChange?.(v);};
 const onShare=async()=>{
  if(shareBusy)return;setShareBusy(true);setShareMsg(null);
  try{const r=await shareHook({heroes,identity,observedAt,retrievedAt,view,metric});setShareMsg(r==='cancelled'?null:{kind:'ok',text:r==='shared'?'Image shared.':'Image downloaded.'});}
  catch(e){setShareMsg({kind:'bad',text:'Unable to create the image: '+(e?.message||'unknown error')});}
  finally{setShareBusy(false);}
 };
 const dest=view==='chart'?'Equipment':'Chart';
 const obs=fmtTime(observedAt),ret=fmtTime(retrievedAt);
 return <div className="hg" data-testid="hero-gear" data-view={view}>
  <div className="hg-head">
   <div className="hg-bar">
    {onBack&&<button type="button" className="ico" onClick={onBack} aria-label={backLabel}>‹</button>}
    <h2 id="hg-title">{title}</h2>
    <button type="button" className="ico" onClick={()=>setView(view==='chart'?'equipment':'chart')} aria-label={'Switch to '+dest+' view'} title={'Show '+dest+' view'} data-testid="gear-swap">{view==='chart'?'▦':'▤'}</button>
    {exportable&&<button type="button" className="ico" disabled={shareBusy||!rows.length} onClick={onShare} aria-label="Share hero gear as an image" title="Share as image">⤴</button>}
    {onRefresh&&<button type="button" className="ico" disabled={busy} onClick={onRefresh} aria-label={busy?'Retrieving hero gear':'Refresh hero gear'} title="Refresh">{busy?'…':'↻'}</button>}
   </div>
   {identity&&<div className="hg-id"><b>{identity.name}</b>{identity.alliance?' · '+identity.alliance:''}{identity.state?' · State '+identity.state:''}</div>}
   <div className="hg-meta">{metaLabel}{obs?' · Observed '+obs:' · Observation time unknown'}{ret?' · '+source+' '+ret:''}</div>
   <div className={'hg-status '+(((busy?null:shareMsg)||status)?.kind||'info')} role="status" aria-live="polite">{busy?'Retrieving… showing saved data':(shareMsg||status)?.text||''}</div>
  </div>
  {!rows.length?<div className="hg-empty"><b style={{color:'var(--text)'}}>No equipment information available</b>
   <span>No Arena defence heroes were reported for this player yet.</span>{onRefresh&&<button type="button" disabled={busy} onClick={onRefresh}>{busy?'Retrieving…':'Retrieve hero gear'}</button>}</div>
  :view==='chart'?<GearChart rows={rows} metric={metric} onMetric={setMetric}/>
  :<><EquipmentMatrix rows={rows} onOpen={setSel}/><Inspector sel={sel} onClose={()=>setSel(null)}/><Legend/></>}
 </div>;
}
