import {useMemo,useState} from 'react';
import {generateMessages,mergeMessages,basisOf,splitMessage,copyAllText,stats,MESSAGE_SOFT_LIMIT,AUDIENCES} from '../../../../src/services/foundryV4/battlePlan.js';
import {copyPlannerText} from '../../planner/copyPlannerText.js';

// Plan workspace: chronological, collapsed instructions per audience. Generated from plan data, editable, and an
// edit is flagged (never silently replaced) when the plan changes underneath it.
export function BattlePlan({plan,names,startLabel,combatants,onBattle,onRoles,say}){
  const [editing,setEditing]=useState(null),[draft,setDraft]=useState('');
  const battle=plan.v4?.battle||{};
  const messages=useMemo(()=>mergeMessages(plan,generateMessages(plan,{names,startLabel})),[plan,names,startLabel]);
  const basis=basisOf(plan);
  const reviewedNow=battle.reviewedAt&&battle.reviewedBasis===basis;
  const copy=async(text,label,shared=true)=>{
    const ok=await copyPlannerText(text);
    say(ok?label+' copied':'Couldn’t copy. Select the text and copy it manually.');
    if(ok&&shared)onBattle({sharedAt:new Date().toISOString()});
  };
  const save=m=>{onBattle({messages:{...(battle.messages||{}),[m.key]:{text:draft,edited:true,basedOn:basis}}});setEditing(null)};
  const reset=m=>{const next={...(battle.messages||{})};delete next[m.key];onBattle({messages:next})};
  const keep=m=>onBattle({messages:{...(battle.messages||{}),[m.key]:{...battle.messages[m.key],basedOn:basis}}});
  const roles=plan.v4?.roles||{};
  const toggleFloater=id=>{const cur=roles[id]||[];const next=cur.includes('floater')?cur.filter(r=>r!=='floater'):[...cur,'floater'];
    const all={...roles,[id]:next};if(!next.length)delete all[id];onRoles(all)};
  const assigned=combatants.filter(p=>plan.teams?.[p.id]).length;
  if(!assigned)return <section className="fv4-plan" data-fv4-plan data-fv4-plan-empty aria-label="Battle plan">
    <h2 className="fv4-h">Battle plan</h2>
    <p className="fv4-sub">Messages for your players appear here once teams are set.</p>
  </section>;
  return <section className="fv4-plan" data-fv4-plan aria-label="Battle plan">
    <h2 className="fv4-h">Battle plan</h2>
    <p className="fv4-sub">Messages for your players, in the order they need them.</p>
    {battle.reviewedAt&&!reviewedNow&&<p className="fv4-warn" role="status" data-fv4-plan-changed>The plan changed after you reviewed it. Check the instructions again.</p>}
    <div className="fv4-plan-actions">
      <button type="button" className="fv4-btn" data-fv4-copy-all onClick={()=>copy(copyAllText(messages),'All player messages')}>Copy all player messages</button>
    </div>
    <div className="fv4-plan-list">
      {messages.map(m=>{const st=stats(m.text),parts=splitMessage(m.text);
        return <details key={m.key} className="fv4-msg" data-fv4-message={m.key} data-audience={m.audience}>
          <summary><span className="fv4-msg-title">{m.title}</span><span className="fv4-chip">{AUDIENCES[m.audience]}</span>{m.edited&&<span className="fv4-chip">Edited</span>}{m.stale&&<span className="fv4-chip fv4-chip-warn">Out of date</span>}</summary>
          {m.stale&&<p className="fv4-warn" role="alert" data-fv4-stale>The plan changed since you edited this. <button type="button" className="fv4-link" onClick={()=>reset(m)}>Use updated text</button> <button type="button" className="fv4-link" onClick={()=>keep(m)}>Keep my edit</button></p>}
          {editing===m.key
            ?<><textarea className="fv4-textarea" aria-label={'Edit '+m.title} value={draft} onChange={e=>setDraft(e.target.value)} rows={Math.min(14,draft.split('\n').length+1)}/>
              <div className="fv4-plan-actions"><button type="button" className="fv4-btn fv4-primary" onClick={()=>save(m)}>Save edit</button><button type="button" className="fv4-btn" onClick={()=>setEditing(null)}>Cancel</button></div></>
            :<><pre className="fv4-pre" data-fv4-text>{m.text}</pre>
              <p className="fv4-sub">{st.characters} characters · {st.lines} lines{parts.length>1?' · sends as '+parts.length+' messages of up to '+MESSAGE_SOFT_LIMIT:''}</p>
              <div className="fv4-plan-actions">
                <button type="button" className="fv4-btn" onClick={()=>copy(m.text,m.title,!m.private)}>Copy</button>
                <button type="button" className="fv4-btn" onClick={()=>{setEditing(m.key);setDraft(m.text)}}>Edit</button>
                {m.edited&&<button type="button" className="fv4-btn" onClick={()=>reset(m)}>Reset to generated</button>}
              </div></>}
          {m.private&&<p className="fv4-sub">Only you see this. It is never included when you copy all.</p>}
        </details>})}
    </div>
    <details className="fv4-msg" data-fv4-floaters>
      <summary><span className="fv4-msg-title">Floaters</span><span className="fv4-chip">{Object.keys(roles).filter(id=>(roles[id]||[]).includes('floater')).length} marked</span></summary>
      <div className="fv4-plan-actions" role="group" aria-label="Floaters">{combatants.map(p=><button type="button" key={p.id} className="fv4-btn" aria-pressed={(roles[p.id]||[]).includes('floater')} onClick={()=>toggleFloater(p.id)}>{p.name}</button>)}</div>
    </details>
  </section>;
}
