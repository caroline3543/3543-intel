import {readPreferences,tapFeedback} from './preferences.js';

const wing='<path fill="#eaf0f7" d="M76 70Q28 63 12 17Q38 20 59 44Q38 15 45 7Q71 24 79 49Z"/><path fill="none" stroke="#bdcbd9" stroke-width="2" d="M24 32Q45 53 72 61M48 23L70 48"/>';
export const letter=`<svg viewBox="0 0 240 145" aria-hidden="true" class="sf-letter">
<g class="sf-float"><g class="sf-wing">${wing}</g><g transform="translate(240 0) scale(-1 1)"><g class="sf-wing sf-right">${wing}</g></g>
<rect x="60" y="36" width="120" height="83" rx="11" fill="#e7bc79"/>
<path d="M62 112L106 71H134L178 112" stroke="#bd904c" fill="none" stroke-width="2"/>
<path d="M61 43H179L127 86Q120 92 113 86Z" fill="#f6d79e"/>
<path d="M61 43L120 92L179 43" stroke="#cca164" fill="none" stroke-width="2"/>
<circle cx="120" cy="87" r="15" fill="#b98235"/><path d="M113 87l5 5 10-11" fill="none" stroke="#fff0c7" stroke-linecap="round" stroke-width="3"/>
<g fill="#f1c578" class="sf-stars"><path d="M34 3l3 8 8 3-8 3-3 8-3-8-8-3 8-3ZM196 106l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/><circle cx="48" cy="119" r="3"/><circle cx="188" cy="5" r="3"/></g></g></svg>`;
const tick='<svg class="sf-tick" viewBox="0 0 60 60" fill="none" stroke="#80c7b4" aria-hidden="true"><circle cx="30" cy="30" r="27" stroke-width="1.6"/><path d="M19 31l8 10 14-22" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const copy={
 local:['Saved on this device','Waiting to sync with other organisers.'],
 synced:['Saved and synced','Your changes are ready for other organisers.'],
 failed:['Couldn’t save changes','Your changes are still here. Try again.'],
 offline:['Saved on this device','Changes haven’t synced with other organisers yet.']
};
let active,trigger;
if(typeof document!=='undefined'){
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('button');
  if(b?.hasAttribute('data-sf-label')){e.preventDefault();e.stopImmediatePropagation();return;}
  if(b && /^(save|create|confirm|apply|finalise|update|retry)\b/i.test(b.textContent.trim())){
   trigger=b;setTimeout(()=>{if(trigger===b)trigger=null;},0);
  }
 },true);
}
export function mountStatus(host){
 host.innerHTML='<div class="sf-art" aria-hidden="true"></div><div role="status" aria-live="polite" aria-atomic="true"><strong></strong><small></small></div><button hidden type="button"></button>';
 const art=host.firstChild, heading=host.querySelector('strong'), detail=host.querySelector('small'), action=host.lastChild;
 return ({phase,label,slow,late,retry})=>{
  const [title,body]=copy[phase]||[late?(phase==='syncing'?'Still syncing…':'Still saving…'):phase==='syncing'?'Syncing…':'Saving '+label+'…',phase==='syncing'?'Saved on this device':'Keeping your changes safe.'];
  if(heading.textContent!==title)heading.textContent=title;
  if(detail.textContent!==body)detail.textContent=body;
  host.dataset.phase=phase;
  if(slow && ['saving','local','syncing'].includes(phase)){
   if(!art.firstChild)art.innerHTML=letter;
  }else if(phase==='synced'){
   if(art.firstChild)art.firstChild.classList.add('sf-fly');
   art.insertAdjacentHTML('beforeend',tick);
  }else art.replaceChildren();
  action.hidden=!retry;
  if(retry){action.textContent=phase==='offline'?'Retry sync':'Try again';action.onclick=retry;}
 };
}
export function startSave(label='changes',{host,button=trigger,finish}={}){
 if(typeof document==='undefined')return;
 const demo=!!host;
 if(!demo){
  active?.close();
  host=document.createElement('div');
  host.className='sf-status';
  if(host.showPopover)host.popover='manual';
  (document.querySelector('dialog[open]')||document.body).append(host);
 }
 const render=mountStatus(host), timers=[];
 const accessibleName=button?.getAttribute('aria-label');
 const compact=button && button.getBoundingClientRect().width<168;
 let phase='saving',spinner=false,slow=false,late=false,closed=false,done=false;
 const later=(fn,ms)=>timers.push(setTimeout(fn,ms));
 const clear=()=>timers.splice(0).forEach(clearTimeout);
 function unlock(){
  if(!button)return;
  delete button.dataset.sfLabel;delete button.dataset.sfSpinner;delete button.dataset.sfComplete;
  button.removeAttribute('aria-busy');
  if(accessibleName==null)button.removeAttribute('aria-label');
  else button.setAttribute('aria-label',accessibleName);
 }
 function close(){
  if(closed)return;
  closed=true;clear();unlock();
  if(!demo){host.remove();if(active===api)active=null;}
  finish?.();
 }
 function show(retry){
  if(closed)return;
  render({phase,label,slow,late,retry});
  if(!demo){
   if(!host.isConnected)document.body.append(host);
   if(host.showPopover&&!host.matches(':popover-open')){try{host.showPopover();}catch{host.removeAttribute('popover');}}
  }
  if(button){
   button.dataset.sfLabel=phase==='synced'?'✓ Complete':late?(phase==='syncing'?'Still syncing…':'Still saving…'):phase==='syncing'?'Syncing…':phase==='local'?'Saved on this device':'Saving '+label+'…';
   button.setAttribute('aria-label',button.dataset.sfLabel);
   if(compact)button.dataset.sfLabel=phase==='synced'?'✓':phase==='syncing'?'Syncing…':'Saving…';
   button.dataset.sfSpinner=String(spinner&&!done);
   button.dataset.sfComplete=String(phase==='synced');
   button.setAttribute('aria-busy',String(!done));
  }
 }
 function change(next,retry){
  if(closed||done||phase===next)return;
  phase=next;
  done=['synced','failed','offline'].includes(next);
  if(done)clear();
  show(retry?()=>{close();retry();}:null);
  if(next==='synced'){
   if(!demo)requestAnimationFrame(()=>{if(!closed&&!host.isConnected){document.body.append(host);host.showPopover?.();}});
   later(close,slow?1550:1100);
   try{tapFeedback(readPreferences().haptics);}catch{}
  }else if(done){
   unlock();
   if(!demo&&!finish)later(close,retry?15000:5000);
  }
 }
 const api={change,close,resubmit:button?()=>button.isConnected&&button.click():undefined};
 if(!demo)active=api;
 show();
 later(()=>{spinner=true;show();},300);
 later(()=>{slow=true;show();},2000);
 later(()=>{late=true;show();},5000);
 return api;
}
