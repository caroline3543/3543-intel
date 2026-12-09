import {useEffect,useRef} from 'react';
import {ageLabel,utc} from '../core.js';

export function Tabs({items,value,onChange,label,className=''}){
 const refs=useRef([]);
 const move=(event,index)=>{
  const keys={ArrowRight:1,ArrowLeft:-1};if(!keys[event.key])return;
  event.preventDefault();const next=(index+keys[event.key]+items.length)%items.length;refs.current[next]?.focus();onChange(items[next][0]);
 };
 return <div role="tablist" aria-label={label} className={'intel-tabs '+className}>
  {items.map(([id,text],i)=><button key={id} ref={el=>{refs.current[i]=el;}} type="button" role="tab" id={'tab-'+label+'-'+id} aria-selected={value===id} tabIndex={value===id?0:-1} onKeyDown={e=>move(e,i)} onClick={()=>onChange(id)}>{text}</button>)}
 </div>;
}
export function Chips({items,value,onChange,multi=false,label,allLabel=null}){
 const on=id=>multi?value.includes(id):value===id;
 return <div className="intel-chips" role="group" aria-label={label}>
  {allLabel&&<button type="button" aria-pressed={value.length===0} onClick={()=>onChange([])}>{allLabel}</button>}
  {items.map(([id,text])=><button key={id} type="button" aria-pressed={on(id)} onClick={()=>onChange(multi?(on(id)?value.filter(v=>v!==id):[...value,id]):id)}>{text}</button>)}
 </div>;
}
// Sort select fills the remaining width; the direction (and any display) controls keep a fixed 44px size.
export function Toolbar({sortLabel,sort,options,onSort,dir,onDir,children}){
 return <div className="intel-toolbar">
  <select aria-label={sortLabel} value={sort} onChange={e=>onSort(e.target.value)}>{options.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select>
  <button type="button" aria-label={'Sort direction: '+(dir==='asc'?'ascending':'descending')+'. Activate to reverse.'} onClick={()=>onDir(dir==='asc'?'desc':'asc')}>{dir==='asc'?'↑':'↓'}</button>
  {children}
 </div>;
}
export function Modal({title,onClose,children,labelledBy='intel-modal-title'}){
 const ref=useRef(null);
 useEffect(()=>{
  const d=ref.current;if(!d)return undefined;
  const opener=document.activeElement;
  if(!d.open)d.showModal?.();
  const close=()=>onClose();d.addEventListener('close',close);
  return()=>{d.removeEventListener('close',close);if(d.open)d.close();opener?.focus?.();};
 },[]);
 return <dialog ref={ref} aria-labelledby={labelledBy}><h2 id={labelledBy}>{title}</h2>{children}</dialog>;
}
export const Notice=({kind='',children,...rest})=><div className={'notice '+kind} role={kind==='error'?'alert':'status'} {...rest}>{children}</div>;
export function Freshness({at,label='Observed',now}){
 return <small title={at?utc(at):'No observation'}>{label} {at?ageLabel(at,now):'never'}</small>;
}
export function Progress({done,total}){return <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><i style={{width:(total?done/total*100:0)+'%'}}/></div>;}
export const FileDownload=(name,text,type='text/plain')=>{const url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
