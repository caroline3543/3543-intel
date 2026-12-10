import {useEffect,useState} from 'react';
import '../carolineLayout.css';
const tabs=[
 ['members','Members','M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87'],
 ['events','Events','M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z'],
 ['svs','Compare','M3 3v18h18 M7 16l4-5 4 3 5-7'],
 ['changes','Changes','M3 12a9 9 0 1 0 3-6.7M3 3v6h6M12 7v5l3 2'],
 ['intelligence','Intelligence','M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 3v3M12 18v3M3 12h3M18 12h3']
];
export const NAV_COLLAPSED_KEY='caroline3573_nav_collapsed';
function readCollapsed(){try{return window.localStorage.getItem(NAV_COLLAPSED_KEY)==='1';}catch{return false;}}
function writeCollapsed(value){try{window.localStorage.setItem(NAV_COLLAPSED_KEY,value?'1':'0');}catch{/* preference simply is not remembered */}}
const NARROW_QUERY='(min-width:768px) and (max-width:899px)';
function useNarrow(){
 const [narrow,setNarrow]=useState(()=>typeof window!=='undefined'&&!!window.matchMedia&&window.matchMedia(NARROW_QUERY).matches);
 useEffect(()=>{
  if(!window.matchMedia)return undefined;
  const mq=window.matchMedia(NARROW_QUERY);
  const sync=()=>setNarrow(mq.matches);
  sync();
  mq.addEventListener?.('change',sync);
  return()=>mq.removeEventListener?.('change',sync);
 },[]);
 return narrow;
}
// Mobile: bottom tab bar. Tablet and desktop: a full-height side column that collapses to icons.
// The saved preference is kept; when space is short the rail collapses automatically (unless the user opens it for this visit)
// and the preferred state returns as soon as space does.
export function BottomNav({tab,onChange}){
 const [preferred,setPreferred]=useState(readCollapsed);
 const [override,setOverride]=useState(null);
 const narrow=useNarrow();
 useEffect(()=>{if(!narrow)setOverride(null);},[narrow]);
 const collapsed=narrow?(override===null?true:override):preferred;
 const toggle=()=>{
  if(narrow){setOverride(!collapsed);return;}
  setPreferred(!collapsed);writeCollapsed(!collapsed);
 };
 const toggleLabel=collapsed?'Expand sidebar':'Collapse sidebar';
 return <nav aria-label="Main navigation" className="caroline-navigation" data-collapsed={collapsed?'true':'false'}>
  <div className="caroline-nav-head">
   <button type="button" className="caroline-nav-toggle" aria-expanded={!collapsed} aria-controls="caroline-nav-items" aria-label={toggleLabel} data-tip={collapsed?toggleLabel:undefined} onClick={toggle}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>{collapsed?<path d="m14 10 2 2-2 2"/>:<path d="m16 10-2 2 2 2"/>}</svg>
    <span>{collapsed?'Expand':'Collapse'}</span>
   </button>
  </div>
  <div id="caroline-nav-items" className="caroline-nav-items">
  {tabs.map(([id,label,path])=>{
   const current=tab===id||(id==='events'&&['foundry','castle','canyon','tal'].includes(tab));
   return <button key={id} type="button" aria-current={current?'page':undefined} aria-label={label} data-tip={collapsed?label:undefined} onClick={()=>onChange(id)}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/>{id==='members'&&<circle cx="9" cy="7" r="4"/>}</svg>
    <span>{label}</span>
   </button>;
  })}
  </div>
 </nav>;
}
