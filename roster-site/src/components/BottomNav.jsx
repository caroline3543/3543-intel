import {useState} from 'react';
import '../carolineLayout.css';
const tabs=[
 ['members','Members','M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87'],
 ['events','Events','M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z'],
 ['svs','Compare','M3 3v18h18 M7 16l4-5 4 3 5-7'],
 ['changes','Changes','M3 12a9 9 0 1 0 3-6.7M3 3v6h6M12 7v5l3 2']
];
export const NAV_COLLAPSED_KEY='caroline3573_nav_collapsed';
function readCollapsed(){try{return window.localStorage.getItem(NAV_COLLAPSED_KEY)==='1';}catch{return false;}}
function writeCollapsed(value){try{window.localStorage.setItem(NAV_COLLAPSED_KEY,value?'1':'0');}catch{/* preference simply is not remembered */}}
// Mobile: bottom tab bar. Tablet and desktop: a full-height side column that collapses to icons.
export function BottomNav({tab,onChange}){
 const [collapsed,setCollapsed]=useState(readCollapsed);
 const toggle=()=>setCollapsed(value=>{writeCollapsed(!value);return !value;});
 return <nav aria-label="Main navigation" className="caroline-navigation" data-collapsed={collapsed?'true':'false'}>
  <div className="caroline-nav-head">
   <span className="caroline-nav-brand">3573</span>
   <button type="button" className="caroline-nav-toggle" aria-expanded={!collapsed} aria-controls="caroline-nav-items" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} data-tip={collapsed?'Expand sidebar':undefined} onClick={toggle}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>{collapsed?<path d="M13.5 9.5 16 12l-2.5 2.5"/>:<path d="M16 9.5 13.5 12l2.5 2.5"/>}</svg>
   </button>
  </div>
  <div id="caroline-nav-items" className="caroline-nav-items">
  {tabs.map(([id,label,path])=>{
   const current=tab===id||(id==='events'&&['foundry','castle','canyon','tal'].includes(tab));
   return <button key={id} type="button" aria-current={current?'page':undefined} aria-label={label} data-tip={collapsed?label:undefined} onClick={()=>onChange(id)}>
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={current?'2.2':'1.85'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/>{id==='members'&&<circle cx="9" cy="7" r="4"/>}</svg>
    <span>{label}</span>
   </button>;
  })}
  </div>
 </nav>;
}
