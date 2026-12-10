import {useEffect,useRef} from 'react';
export const SLOT_COLOURS=['var(--s0)','var(--s1)','var(--s2)','var(--s3)'];
export const slotStyle=i=>({'--c':SLOT_COLOURS[i%4]});
// Identity = text name + shape marker + colour. Fills add a pattern so charts do not rely on colour alone.
export function Id({source,i}){return <span className="cmp-id" style={slotStyle(i)}><span className={'cmp-mark k'+(i%4)} aria-hidden="true"/><b>{source.short||source.label}</b></span>;}
export function Dialog({title,onClose,children,id}){
 const ref=useRef(null);
 useEffect(()=>{
  const d=ref.current;if(!d)return undefined;
  const opener=document.activeElement;
  if(!d.open)d.showModal?.();
  const close=()=>onClose();d.addEventListener('close',close);
  return()=>{d.removeEventListener('close',close);if(d.open)d.close();opener?.focus?.();};
 },[]);
 return <dialog ref={ref} aria-labelledby={id}><h2 id={id}>{title}</h2>{children}</dialog>;
}
export const reducedMotion=()=>typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const pctText=v=>v==null?'—':v.toFixed(1)+'%';
export const plural=(n,w,p=w+'s')=>n+' '+(n===1?w:p);
