import {useEffect,useMemo,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {PlayerIdentityAvatar} from '../../../src/components/players/PlayerIdentity.jsx';
import {groups,fold,difficult,fields,indexRoster,initialise,editBlock,registrationResult} from './registrationLines.js';
import './foundryRegistration.css';

const steps=[...Object.values(groups),'Review'];
const fmt=n=>n==null?'—':n.toLocaleString('en-NZ');
function Sheet({label,close,children}){
  const ref=useRef();
  useEffect(()=>{
    const el=ref.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={ref} className="fr-sheet" aria-label={label} onCancel={e=>{e.preventDefault();close()}}>
    <header><h3>{label}</h3><button onClick={close}>Done</button></header>{children}
  </dialog>;
}

export function FoundryRegistration({title,alliance,legion,draftKey,entries,localIds,registrations,limits,
  elsewhereFor,assignmentLabel,avatarFor,renderNoShow,onFeedback,onValidate,onSave,onClose,started,restored}){
  const [draft,setDraft]=useState(()=>initialise(restored,registrations,entries));
  const {blocks,step,original,pendingAction}=draft;
  const role=step===1?'join':'sub',block=blocks[role];
  const [sheet,setSheet]=useState(''),[query,setQuery]=useState(''),[scope,setScope]=useState('special');
  const [error,setError]=useState(''),[saving,setSaving]=useState(false),[draftIssue,setDraftIssue]=useState(false);
  const dialog=useRef(),content=useRef(),input=useRef(),flight=useRef(false);
  const [settled,settle]=useState(blocks);
  const waiting=settled!==blocks;
  const [typingLine,setTypingLine]=useState(null);
  function typeEntry(event){
    const {value,selectionStart}=event.currentTarget;
    const prefix=value.slice(0,selectionStart).split('\n');
    const line=prefix.length-1;
    const pasted=event.nativeEvent.inputType==='insertFromPaste'||event.nativeEvent.inputType==='insertFromDrop';
    // Keep live matching active, but wait for a boundary before flagging unfinished names.
    const finished=pasted||/[,\t|]/.test(prefix[line])||event.nativeEvent.inputType==='insertLineBreak';
    setTypingLine(finished?null:line);
    change(role,editBlock(block,value),finished);
  }
  useEffect(()=>{
    const timer=setTimeout(()=>settle(blocks),160);
    return ()=>clearTimeout(timer);
  },[blocks]);
  const roster=useMemo(()=>[...entries,...(draft.additions||[]).filter(p=>!entries.some(e=>e.id===p.id))],[entries,draft.additions]);
  const index=useMemo(()=>indexRoster(roster),[roster]);
  const {valid,issues,counts,action,roles}=useMemo(()=>registrationResult({...draft,blocks:settled},index,legion,limits,elsewhereFor),
    [settled,index,legion,limits,elsewhereFor,draft.moves,original]);
  const visibleIssues=issues.filter(r=>r.role!==role||r.i!==typingLine);
  const warning=onValidate(action.changes,original);
  const selected=valid.filter(r=>r.role===role);
  const missing=valid.filter(r=>r.power==null);
  const [recent,setRecent]=useState({});
  useEffect(()=>{
    setRecent(prev=>{
      const next={};
      for(const key of Object.keys(groups)){
        const ids=valid.filter(r=>r.role===key).map(r=>r.player.id);
        const prior=prev[key]||[];
        next[key]=[...ids.filter(id=>!prior.includes(id)).reverse(),...prior.filter(id=>ids.includes(id))];
      }
      return next;
    });
  },[valid]);
  const latest=(recent[role]||[]).map(id=>selected.find(r=>r.player.id===id)).filter(Boolean).slice(0,4);
  const changes=action.changes.length+action.powers.length;
  const dirty=changes||issues.length||pendingAction||waiting;
  useEffect(()=>{
    const modal=dialog.current;
    const prior=document.activeElement;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    modal.showModal();
    const viewport=window.visualViewport;
    const resize=()=>{
      modal.toggleAttribute("data-short", (viewport?.height||innerHeight)<580);
      if(!viewport)return;
      modal.style.setProperty('--registration-viewport',viewport.height+'px');
      modal.style.setProperty('--registration-offset',viewport.offsetTop+'px');
    };
    resize();
    viewport?.addEventListener('resize',resize);
    viewport?.addEventListener('scroll',resize);
    return ()=>{
      viewport?.removeEventListener('resize',resize);
      viewport?.removeEventListener('scroll',resize);
      modal.close();
      document.body.style.overflow=oldOverflow;
      prior?.focus();
    };
  },[]);
  useEffect(()=>{
    if(flight.current==='done')return;
    try{localStorage.setItem(draftKey,JSON.stringify(draft));setDraftIssue(false)}
    catch{setDraftIssue(true)}
  },[draft,draftKey]);
  useEffect(()=>{content.current.scrollTop=0},[step]);
  function close(saved=false,discard=false){
    if(flight.current&&!saved)return;
    if(!saved&&!discard&&dirty&&draftIssue){setError('Draft storage unavailable. Save before closing.');return}
    if(saved||discard||!dirty){try{localStorage.removeItem(draftKey)}catch{}}
    onClose(saved,!saved&&!discard&&dirty?'Registration draft kept on this device.':'');
  }
  function go(to){
    if(saving||pendingAction)return;
    setTypingLine(null);settle(blocks);setSheet('');setError('');setDraft(d=>({...d,step:to}));
  }
  function change(key,next,instant=true){
    const updated={...blocks,[key]:next};
    setDraft(d=>({...d,blocks:updated}));setError('');
    if(instant)settle(updated);
  }
  function replace(row,player,power){
    const key=row.role,b=blocks[key],lines=b.text.split('\n');
    if(!player)lines.splice(row.i,1);
    else lines[row.i]=player.name+', '+(power??'');
    const next=editBlock(b,lines.join('\n'));
    if(player)next.pins[row.i]={id:player.id,name:player.name};
    change(key,next);
  }
  function focusAt(pos){
    const field=input.current;
    field.focus({preventScroll:true});
    field.setSelectionRange(pos,pos);
    if(pos===field.value.length)field.scrollTop=field.scrollHeight;
  }
  function insert(player){
    const prefix=block.text+(block.text&&!block.text.endsWith('\n')?'\n':'');
    const text=prefix+player.name+', ';
    const pins={...block.pins,[prefix.split('\n').length-1]:{id:player.id,name:player.name}};
    // iOS requires focus during the originating tap. Close the modal and commit
    // the controlled value before setting the selection, without a timer.
    flushSync(()=>{setSheet('');change(role,{text,pins})});
    focusAt(text.length);
    onFeedback?.();
  }
  function correct(r){
    flushSync(()=>go(r.role==='join'?1:2));
    const lines=blocks[r.role].text.split('\n');
    const start=lines.slice(0,r.i).reduce((sum,s)=>sum+s.length+1,0);
    focusAt(start);
    input.current.setSelectionRange(start,start+r.raw.length);
  }
  function create(r){
    if(!r.name.trim()||r.name.length>80){setSheet('');setError('Check the player name before adding it.');return}
    if(!window.confirm('Add '+r.name+' to the '+alliance+' roster when you save registration?'))return;
    const p={id:'reg-'+crypto.randomUUID(),name:r.name,alliance,matched:true,created:true};
    setDraft(d=>({...d,additions:[...d.additions||[],p]}));
    replace(r,p,r.power);
  }
  async function save(){
    if(flight.current||(!pendingAction&&(waiting||issues.length||warning)))return;
    if(!pendingAction&&!changes){close(true);return}
    const newPlayers=valid.filter(r=>r.player.created).map(r=>({id:r.player.id,username:r.player.name}));
    const payload=pendingAction||{...action,newPlayers};
    flight.current=true;setSaving(true);setError('');
    setDraft(d=>({...d,pendingAction:payload}));
    try{
      const result=await onSave(payload,Boolean(pendingAction));
      if(result?.error){
        if(!result.pending)setDraft(d=>({...d,pendingAction:undefined}));
        setError(result.error);
      }else{flight.current='done';close(true)}
    }catch{setError('Couldn’t confirm the save. Check again.')}
    finally{if(flight.current!=='done'){flight.current=false;setSaving(false)}}
  }
  function identity(p,detail){
    return <><PlayerIdentityAvatar player={avatarFor(p)} variant="compact"/>
      <span className="fr-name"><strong>{p.name}</strong><small>{p.alliance||'No alliance'}{p.created?' · New player':''}{detail&&' · '+detail}</small></span></>;
  }
  function summaryRow(r){
    return <div key={r.player.id} className="fr-row">{identity(r.player)}
      <span>{fmt(r.power)}</span><span className="fr-check" aria-label="Matched">✓</span></div>;
  }
  function editable(r){
    return <div key={r.player.id} className="fr-row">{identity(r.player)}{r.player.recentNoShow&&renderNoShow?.()}
      <input aria-label={'Troop power for '+r.player.name} inputMode="numeric" placeholder="Enter power"
        defaultValue={r.power==null?'':fmt(r.power)} onChange={e=>{const value=e.target.value.replace(/,/g,'').trim();
          if(!/^\d*$/.test(value)||!Number.isSafeInteger(Number(value))){
            e.target.value=r.power??'';setError('Enter a whole number.');return
          }
          replace(r,r.player,value)
        }} onFocus={e=>{e.target.value=r.power??''}} onBlur={e=>{e.target.value=r.power==null?'':fmt(r.power)}}/>
      <button aria-label={'Remove '+r.player.name} onClick={()=>replace(r,null)}>×</button>
    </div>
  }
  const eligible=roster.filter(p=>p.matched&&!roles[p.id]&&(scope==='cross'||localIds.has(p.id)||p.alliance===alliance)
    &&(query.trim()?fields(p).some(f=>f.includes(fold(query))):scope!=='special'||difficult(p.name)))
    .sort((a,b)=>Number(difficult(b.name))-Number(difficult(a.name))||a.name.localeCompare(b.name));
  const review=step===3;
  const blocked=waiting||issues.length||warning;
  return <dialog className="registration-dialog fr" aria-label="Registration" ref={dialog} onCancel={e=>{e.preventDefault();close()}}>
    <div className="registration-shell">
      <header className="registration-header">
        <div><h2>Registration</h2><div>{title} · {alliance} · Legion {legion}</div></div>
        <button disabled={saving||draftIssue&&!!dirty} onClick={()=>close()}>Close</button>
        <nav>{steps.map((name,i)=><button key={name} aria-current={step===i+1?'step':undefined} disabled={!!pendingAction||saving} onClick={()=>go(i+1)}>{name}</button>)}</nav>
      </header>
      <div className="registration-content" ref={content} inert={saving?'':undefined}>
        {draftIssue&&<p role="alert">Draft storage unavailable. Keep this window open until you save.</p>}
        {started&&<p>Battle started. You can update power only.</p>}
        {review&&issues.length>0&&<button className="fr-warn" onClick={()=>setSheet('Needs review')}>Needs review · {issues.length} ›</button>}
        {!review?<><div className="fr-line"><h3>{groups[role]}</h3>
            {visibleIssues.length>0&&<button className="fr-warn" onClick={()=>setSheet('Needs review')}>Needs review · {visibleIssues.length} ›</button>}
            <strong>{counts[role]}/{limits[role]}</strong></div>
          <textarea key={role} ref={input} aria-label={groups[role]} spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off"
            placeholder={'Little My, 3456\nDamon, 4280\nFerjügn, 3920'} value={block.text}
            onChange={typeEntry} onBlur={()=>{settle(blocks);setTypingLine(null)}}
            onSelect={e=>{
              const {value,selectionStart}=e.currentTarget;
              if(typingLine!==null&&value.slice(0,selectionStart).split('\n').length-1!==typingLine)setTypingLine(null);
            }}/>
          <div className="fr-line"><small>One player per line</small><button onClick={()=>{settle(blocks);setQuery('');setScope('special');setSheet('Search players')}}>Search players</button></div>
          <div className="fr-line"><h3>Recently matched</h3><small aria-live="polite">{selected.length} matched</small></div>
          <div className="fr-list">{latest.map(summaryRow)}
            {!selected.length&&<p>Type a name or paste a list. Troop power is optional.</p>}</div>
          {selected.length>0&&<button className="fr-all" onClick={()=>{settle(blocks);setSheet('All players')}}>View all {selected.length} {selected.length===1?'player':'players'}</button>}
        </>:<>
          <h3>Review registration</h3>
          {Object.keys(groups).map(key=><button className="fr-line" key={key} disabled={!!pendingAction} onClick={()=>go(key==='join'?1:2)}>{groups[key]}<span>{counts[key]}/{limits[key]} ›</span></button>)}
          <div className="fr-line">Recorded troop power<strong>{fmt(valid.reduce((a,r)=>a+BigInt(r.power??0),0n))}</strong></div>
          <div className="fr-line"><small>{missing.length?missing.length+' missing power':'All power recorded'}</small>{!!missing.length&&!pendingAction&&<button onClick={()=>setSheet('Record missing power')}>Record missing power</button>}</div>
          {!issues.length&&<small>No unresolved entries</small>}
          {!!action.changes.filter(c=>c.expectedRole==='join'&&c.role!=='join').length&&<p>Removing combatants may affect their team assignments. Check Teams after saving.</p>}
          {valid.some(r=>r.player.created)&&<p>New roster players: {valid.filter(r=>r.player.created).map(r=>r.player.name).join(', ')}</p>}
          {Object.keys(groups).map(key=><details key={key}><summary>{groups[key]} · {counts[key]}</summary>{valid.filter(r=>r.role===key).map(pendingAction?summaryRow:editable)}</details>)}
          {!pendingAction&&<button disabled={saving} onClick={()=>{if(confirm('Discard this draft? Saved registrations will stay unchanged.'))close(false,true)}}>Discard draft</button>}
        </>}
      </div>
      <footer className="registration-footer">
        {(error||review&&!pendingAction&&warning)&&<p role="alert">{error||warning}</p>}
        {review?<button className="fr-primary" disabled={saving||!pendingAction&&!!blocked} onClick={save}>{saving?'Saving…':pendingAction?'Check save':'Save registration'}</button>:
          <button className="fr-primary" onClick={()=>go(step+1)}>{step===1?'Next: Substitutes':'Review registration'}</button>}
      </footer>
    </div>
    {sheet&&<Sheet label={sheet} close={()=>setSheet('')}>
      {sheet==='Search players'&&<>
        <input autoFocus type="search" aria-label="Search roster" placeholder="Name or player ID" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="fr-line">{[['special','Suggestions'],['all','Alliance'],['cross','All players']].map(([id,label])=><button key={id} aria-pressed={scope===id} onClick={()=>setScope(id)}>{label}</button>)}</div>
        {eligible.map(p=><button key={p.id} className="fr-row" onClick={()=>insert(p)}>{identity(p,p.fid||p.id)}<span>+</span></button>)}
        {!eligible.length&&<p>No suggestions. Search by name or choose All players.</p>}
      </>}
      {sheet==='Needs review'&&<>
        {!issues.length&&<p>All entries resolved.</p>}
        {issues.map(r=><section key={r.role+r.i}>
          <small>{groups[r.role]} · Line {r.i+1}</small><h3>{r.raw}</h3><p>{r.issue}</p>
          {['Possible match','Choose the correct player'].includes(r.issue)&&r.choices.map(p=><button className="fr-row" key={p.id} onClick={()=>replace(r,p,r.power)}>{identity(p,p.fid||p.id)}<span>Choose</span></button>)}
          {r.location&&<button onClick={()=>setDraft(d=>({...d,moves:{...d.moves,[r.player.id]:r.location}}))}>Move from {assignmentLabel(r.location)}</button>}
          {['Player not found','Possible match'].includes(r.issue)&&!!r.name&&<button onClick={()=>create(r)}>Add as new player</button>}
          <div className="fr-line"><button onClick={()=>correct(r)}>Correct entry</button><button onClick={()=>replace(r,null)}>Remove line</button></div>
        </section>)}
      </>}
      {sheet==='All players'&&selected.map(editable)}
      {sheet==='Record missing power'&&valid.map(r=><div key={r.player.id} className="fr-missing" data-recorded={r.power!=null}>{editable(r)}</div>)}
    </Sheet>}
  </dialog>
}
