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
export function successHaptic(){
 try{tapFeedback(readPreferences().haptics);}catch{}
}
let trigger;
const actions=new WeakMap();
if(typeof document!=='undefined'){
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('button');
  if(!button)return;
  if(button.hasAttribute('data-sf-label')){
   event.preventDefault();event.stopImmediatePropagation();return;
  }
  if(/^(save|create|confirm|apply|finalise|update|retry|try again)\b/i.test(button.textContent.trim())){
   trigger=button;
   setTimeout(()=>{if(trigger===button)trigger=null;},0);
  }
 },true);
}
export const localFailure='Couldn’t save attendance';
export const unshared='Changes haven’t synced with other organisers yet.';
export function statusText(phase,label,late){
 if(phase==='local'||phase==='offline')return 'Saved on this device';
 if(phase==='synced')return 'Saved and synced';
 if(phase==='failed')return label==='attendance'?localFailure:'Couldn’t save changes';
 if(phase==='syncing')return late?'Still syncing…':'Syncing with other organisers…';
 return late?'Still saving…':'Saving '+label+'…';
}

// A slot belongs to the action's footer. It never follows the user to another page.
export function startSave(label='changes',{host,button=trigger,finish}={}){
 if(typeof document==='undefined')return;
 const slot=host||button?.closest('.ar-ft')?.querySelector('[data-save-slot]')||button?.parentElement?.querySelector('[data-save-slot]');
 const owner=slot||button;
 if(owner)actions.get(owner)?.close();
 const timers=[];
 let phase='saving',spinner=false,slow=false,late=false,closed=false,done=false;
 const name=button?.getAttribute('aria-label');
 const compact=button && button.getBoundingClientRect().width<190;
 const later=(fn,ms)=>timers.push(setTimeout(fn,ms));
 const clear=()=>timers.splice(0).forEach(clearTimeout);
 const art=document.createElement('div');
 art.className='sf-art';art.setAttribute('aria-hidden','true');
 const live=document.createElement('span');
 live.className='sf-live';live.setAttribute('role','status');live.setAttribute('aria-atomic','true');
 if(slot)slot.replaceChildren(art,live);
 else if(button)button.insertAdjacentElement('beforebegin',live);
 function unlock(){
  if(!button)return;
  delete button.dataset.sfLabel;delete button.dataset.sfSpinner;delete button.dataset.sfComplete;
  button.removeAttribute('aria-busy');
  if(name==null)button.removeAttribute('aria-label');else button.setAttribute('aria-label',name);
 }
 function close(){
  if(closed)return;
  closed=true;clear();unlock();art.remove();live.remove();
  if(owner)actions.delete(owner);
  finish?.();
 }
 function show(){
  if(closed)return;
  const text=statusText(phase,label,late);
  if(live.textContent!==text)live.textContent=text;
  if(slow&&slot&&!done&&!art.firstChild)art.innerHTML=letter;
  if(!button)return;
  button.dataset.sfLabel=compact?(phase==='synced'?'✓':phase==='syncing'?'Syncing…':'Saving…'):phase==='synced'&&!slot?'✓ '+text:text;
  button.setAttribute('aria-label',text);
  button.dataset.sfSpinner=String(spinner&&!done&&!(slot&&slow));
  button.dataset.sfComplete=String(phase==='synced');
  button.setAttribute('aria-busy',String(!done));
 }
 function change(next,retry){
  if(closed||done||phase===next)return;
  phase=next;
  done=['synced','failed','offline'].includes(next);
  if(done)clear();
  show();
  if(next==='synced'){
   if(art.firstChild)art.firstChild.classList.add('sf-fly');
   art.insertAdjacentHTML('beforeend',tick);
   successHaptic();
   later(close,slow?1450:1000);
  }else if(done){
   unlock();art.replaceChildren();
   live.className='sf-error';
   const detail=document.createElement('small');
   detail.textContent=next==='offline'?unshared:'Your changes are still here. Try again.';
   live.append(detail);
   if(retry){
    const action=document.createElement('button');
    action.type='button';action.textContent=next==='offline'?'Retry sync':'Try again';
    action.onclick=()=>{close();retry();};live.append(action);
   }
   if(!slot&&!button?.isConnected)close();
  }
 }
 const api={change,close};
 if(owner)actions.set(owner,api);
 show();
 later(()=>{spinner=true;show();},300);
 later(()=>{slow=true;show();},2000);
 later(()=>{late=true;show();},5000);
 return api;
}
