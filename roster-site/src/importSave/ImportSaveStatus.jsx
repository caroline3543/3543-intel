import {BUTTONS,describeReason,describeSaveOutcome} from './saveCopy.js';

// Shows exactly where a save stands and what the organiser can do about it. Controls are only disabled while an
// operation is actually running, and the saver bounds every operation, so this never leaves anyone stuck.
export function ImportSaveStatus({outcome,busy=false,onAction}) {
  const copy=describeSaveOutcome(outcome);
  if(busy)return <div className="ri-save ri-save-busy" role="status" aria-live="polite" aria-busy="true"><strong>Saving import…</strong></div>;
  if(!copy.title)return null;
  const reason=describeReason(outcome);
  const alert=copy.tone==='error'||outcome?.state==='uncertain';
  return <div className={'ri-save ri-save-'+copy.tone} role={alert?'alert':'status'} aria-live={alert?'assertive':'polite'} data-save-state={outcome?.state} data-save-reason={outcome?.reason} data-save-detail={outcome?.detail}>
    <strong className="ri-save-title">{copy.title}</strong>
    {copy.body&&<p className="ri-save-body">{copy.body}</p>}
    {reason&&<p className="ri-save-reason">{reason}</p>}
    {copy.actions.length>0&&<div className="stage9-action-footer ri-save-actions">
      {copy.actions.map((action,index)=><button key={action} type="button" className={index===0?'screenshot-primary':undefined} onClick={()=>onAction(action)}>{BUTTONS[action]}</button>)}
    </div>}
  </div>;
}
