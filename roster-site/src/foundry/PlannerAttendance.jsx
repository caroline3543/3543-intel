import {useLocalScope} from '../localStateScope.js';
import {PlannerChoice} from '../planner/PlannerControls.jsx';
import {useEffect,useRef,useState} from 'react';
import {AttendanceIcon} from '../../../src/components/players/AttendanceIcon.jsx';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {attendanceProgress,attendanceRows,attendanceStatus,canUndoBulkAttendance,pendingCombatant} from '../../../src/services/eventAttendance.js';
import './plannerAttendance.css';
import {attendanceOpen,eventStart} from '../../../src/services/eventPlanner.js';

const utc = value => new Date(value).toISOString().slice(0,16).replace('T',' ')+' UTC';

export function PlannerSchedule({plan,onSchedule,onNewEvent,card,button}) {
  const [clock,setClock] = useState(Date.now);
  const [date,setDate] = useState(plan.date||'');
  const [time,setTime] = useState(plan.time||plan.timeHint||'');
  const [dateTouched,setDateTouched] = useState(false);
  const [timeTouched,setTimeTouched] = useState(false);
  useEffect(()=>{
    const tick=()=>setClock(Date.now());
    const interval=setInterval(tick,1000);
    return ()=>clearInterval(interval);
  },[]);
  useEffect(()=>{setDate(plan.date||'');setTime(plan.time||plan.timeHint||'');setDateTouched(false);setTimeTouched(false);},[plan.date,plan.time,plan.occurrenceId]);
  const currentStart = eventStart(plan.date,plan.time);
  const started = currentStart!==null && Date.parse(currentStart)<=clock;
  const typedDate=date.trim(), typedTime=time.trim();
  const validDate=Boolean(eventStart(typedDate,'00:00'));
  const validTime=Boolean(eventStart('2026-01-01',typedTime));
  const dateError=dateTouched&&typedDate!==''&&!validDate;
  const timeError=timeTouched&&typedTime!==''&&!validTime;
  const canSave=!started&&validDate&&validTime&&(typedDate!==plan.date||typedTime!==plan.time);
  const fieldStyle={...button,display:'block',width:'100%',minWidth:0,maxWidth:'100%',boxSizing:'border-box',marginTop:4,textAlign:'left',fontSize:16,fontVariantNumeric:'tabular-nums'};
  return <>
    <details style={card}>
      <summary className="planner-schedule-summary">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/>
        </svg>
        Battle time · {currentStart?utc(currentStart):'Set time'}
      </summary>
      <form onSubmit={e=>{e.preventDefault();if(canSave)onSchedule(typedDate,typedTime);}} style={{display:'grid',gap:10,marginTop:8}}>
        <label>Date (YYYY-MM-DD)
          <input aria-label="Event date (UTC)" type="text" autoComplete="off" spellCheck={false}
            placeholder="YYYY-MM-DD" value={date} disabled={started} aria-invalid={dateError||undefined}
            aria-describedby={dateError?'planner-date-error':undefined}
            onChange={e=>setDate(e.target.value)} onBlur={()=>setDateTouched(true)} style={fieldStyle}/>
          {dateError&&<span id="planner-date-error" style={{display:'block',marginTop:4,color:'#f3adad'}}>Enter a valid date in YYYY-MM-DD format.</span>}
        </label>
        <label>Start time (UTC, 24-hour)
          <input aria-label="Event start time (UTC)" type="text" autoComplete="off" spellCheck={false}
            placeholder="HH:MM, e.g. 20:30" value={time} disabled={started} aria-invalid={timeError||undefined}
            aria-describedby={timeError?'planner-time-error':undefined}
            onChange={e=>setTime(e.target.value)} onBlur={()=>setTimeTouched(true)} style={fieldStyle}/>
          {timeError&&<span id="planner-time-error" style={{display:'block',marginTop:4,color:'#f3adad'}}>Enter a UTC time from 00:00 to 23:59.</span>}
        </label>
        {!started&&<button type="submit" style={{...button,justifySelf:'start'}} disabled={!canSave}>Save time</button>}
      </form>
      {started&&<button type="button" style={{...button,marginTop:8}} disabled={!attendanceOpen(currentStart,clock)} onClick={()=>{
        if(window.confirm('Plan the next battle for this legion? Previous attendance and power history are kept.')){onNewEvent();}
      }}>Plan next battle</button>}
    </details>
  </>;
}

const statuses = [['','Not recorded'],['no-show','No-show'],['excused','Excused'],['attended','Attended']];
const labels = Object.fromEntries([...statuses,['not-called','Not called up']]);

export function PlannerAttendance({kind,alliance,legion,plan,players,operations,attendanceRevision,onAttendance,onOpenPlayerProfile,historicalView=false}) {
  const [clock,setClock]=useState(Date.now);
  const [occurrence,setOccurrence]=useState('');
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('all');
  const [menu,setMenu]=useState(null);
  const [confirmation,setConfirmation]=useState(null);
  const [saving,setSaving]=useState(false);
  const [feedback,setFeedback]=useState(null);
  const [retry,setRetry]=useState(null);
  const [correcting,setCorrecting]=useState(null);
  const [rowEdits,setRowEdits]=useState({});
  const editQueue=useRef(Promise.resolve());
  const queuedEdits=useRef(new Map());
  const bulkInFlight=useRef(false);
  const [bulkPreview,setBulkPreview]=useState(null);
  const localScope=useLocalScope();
  const [bulkIds,setBulkIds]=useState(()=>{try{return JSON.parse(sessionStorage.getItem(localScope+'3573-attendance-undo'))||{};}catch{return {};}});
  useEffect(()=>{
    const interval=setInterval(()=>setClock(Date.now()),1000);
    return ()=>clearInterval(interval);
  },[]);
  const current=eventStart(plan.date,plan.time);
  const choices=new Map(current?[[plan.occurrenceId,current]]:[]);
  for (const player of players) {
    for (const [id,row] of Object.entries(player.plannerAttendance||{})) {
      if(row.kind===kind&&row.alliance===alliance&&row.legion===legion) choices.set(id,row.startAt);
    }
  }
  const selected=choices.has(occurrence)?occurrence:current?plan.occurrenceId:[...choices.keys()].sort((a,b)=>choices.get(b).localeCompare(choices.get(a)))[0];
  const start=choices.get(selected);
  const historical=Boolean(start)&&(historicalView||selected!==plan.occurrenceId);
  const unlockAt=Date.parse(start)+3600000;
  const open=attendanceOpen(start,clock);
  const settled=edit=>edit.phase==='saved'&&(operations?.[edit.action.operationId]||
    (Number.isSafeInteger(edit.revision)&&attendanceRevision>=edit.revision));
  useEffect(()=>{
    setRowEdits(edits=>{
      const remaining=Object.entries(edits).filter(([,edit])=>!settled(edit));
      return remaining.length===Object.keys(edits).length?edits:Object.fromEntries(remaining);
    });
  },[operations,attendanceRevision,rowEdits]);
  const edits=Object.values(rowEdits).filter(edit=>edit.action.occurrenceId===selected);
  const savingRows=edits.some(edit=>edit.phase==='saving');
  const failedRows=edits.filter(edit=>edit.phase==='failed');
  const rows=attendanceRows(players,{kind,alliance,legion,occurrenceId:selected}).map(row=>{
    const edit=rowEdits[JSON.stringify([selected,row.player.id])];
    const record=row.record;
    if(edit&&edit.phase!=='failed'&&!settled(edit))return {...row,record:{...record,
      result:edit.action.calledUp===false?'':edit.action.result??(record.result==='not-called'?'':record.result),
      calledUp:edit.action.calledUp??record.calledUp,attendanceEdit:edit.action.operationId}};
    if(bulkPreview?.occurrenceId!==selected||settled(bulkPreview))return row;
    const {action}=bulkPreview;
    if(action.type==='bulk'&&pendingCombatant(record)&&action.playerIds.includes(row.player.id))
      return {...row,record:{...record,result:'attended',attendanceEdit:action.operationId}};
    if(action.type==='undo'&&canUndoBulkAttendance(record,action.bulkId))
      return {...row,record:{...record,result:'',attendanceEdit:action.operationId}};
    return row;
  });
  const {counts,resolved,total,label,rate,participated}=attendanceProgress(rows);
  const pending=rows.filter(({record})=>pendingCombatant(record));
  const complete=label==='Attendance complete';
  const uncalled=rows.filter(({record})=>record.role==='sub'&&attendanceStatus(record)==='not-called').length;
  const bulkId=bulkIds[selected];
  const undoId=bulkId&&operations?.[bulkId]?.occurrenceId===selected&&rows.some(({record})=>canUndoBulkAttendance(record,bulkId))?bulkId:null;
  const visible=rows.filter(({player,record})=>(filter==='all'||attendanceStatus(record)===filter)&&
    (player.username||player.alias||player.id).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>(a.player.username||a.player.id).localeCompare(b.player.username||b.player.id));

  async function save(fields) {
    if(bulkInFlight.current||queuedEdits.current.size)return;
    const action={occurrenceId:selected,operationId:crypto.randomUUID(),...fields};
    bulkInFlight.current=true;
    setBulkPreview({action,occurrenceId:action.occurrenceId,phase:'saving'});
    setSaving(true);
    setFeedback(null);
    setRetry(null);
    setMenu(null);
    setConfirmation(null);
    try {
      const result=await onAttendance(action);
      if(result?.error) throw Error(result.error);
      if(!Number.isInteger(result?.changed)) throw Error('Couldn’t confirm this was saved. Check before trying again.');
      setBulkPreview({action,occurrenceId:action.occurrenceId,phase:'saved',revision:result.revision});
      if(action.type==='bulk'&&result.changed||action.type==='undo'){
        const next={...bulkIds};
        if(action.type==='undo') delete next[action.occurrenceId];
        else next[action.occurrenceId]=action.operationId;
        setBulkIds(next);
        try{sessionStorage.setItem(localScope+'3573-attendance-undo',JSON.stringify(next));}catch{}
      }
      setFeedback({text:action.type==='bulk'?result.changed+' marked attended.':action.type==='undo'?result.changed+' restored to pending.':'Attendance saved'});
    }catch(error){
      setBulkPreview(null);
      setFeedback({error:true,text:error.message});
      setRetry(action);
    }finally{bulkInFlight.current=false;setSaving(false);}
  }

  function saveIndividual(fields, name) {
    if(bulkInFlight.current)return;
    const key=JSON.stringify([fields.occurrenceId||selected,fields.playerId]);
    const previous=queuedEdits.current.get(key);
    const action={occurrenceId:selected,operationId:crypto.randomUUID(),...fields};
    if(previous){
      const last=previous.action;
      if(last.result===action.result&&last.calledUp===action.calledUp)return;
      action.expectedEdit=last.operationId;
      // Preserve unacknowledged fields when replacing the projected row.
      if(action.calledUp!==false)action.result??=last.result;
      action.calledUp??=last.calledUp;
    }
    const job={action,name,phase:'saving'};
    queuedEdits.current.set(key,job);
    setRowEdits(edits=>({...edits,[key]:job}));
    setFeedback(null);
    setMenu(null);
    setConfirmation(null);
    editQueue.current=editQueue.current.then(async()=>{
      function finish(fields){
        if(queuedEdits.current.get(key)!==job)return;
        queuedEdits.current.delete(key);
        setRowEdits(edits=>({...edits,[key]:{...job,...fields}}));
      }
      try{
        const result=await onAttendance(action);
        if(result?.error)throw Error(result.error);
        if(!Number.isInteger(result?.changed))throw Error('Couldn’t confirm this was saved. Check before trying again.');
        finish({phase:'saved',revision:result.revision});
      }catch(error){
        finish({phase:'failed',error:error.message});
      }
    });
  }

  function renderRow({player,record}) {
    const name=player.username||player.alias||String(player.id);
    const sub=record.role==='sub';
    const status=attendanceStatus(record);
    const legacyCallUp=sub&&status==='not-called'&&record.calledUp===true&&
      (record.result==null||record.result===''||record.result==='pending');
    const editKey=JSON.stringify([selected,player.id]);
    const rowEdit=rowEdits[editKey];
    const rowSaving=rowEdit?.phase==='saving';
    const individual={type:'individual',playerId:player.id,expectedEdit:record.attendanceEdit||record.markedAt||''};
    const disabled=saving||rowEdit?.phase==='failed';
    function clearCallUp() {
      const action={...individual,calledUp:false,clearResult:true};
      if(legacyCallUp)saveIndividual(action,name);
      else setConfirmation({title:'Mark as not called up?',text:'The recorded attendance for '+name+' will be cleared.',action,name});
    }
    const actions=sub
      ? [['no-show','Mark no-show'],['excused','Mark excused'],['attended','Mark attended']]
      : [['attended','Mark attended'],['excused','Mark excused'],['','Mark as not recorded']];
    // A previous event is read-only once a result is recorded. Only an audited correction changes it.
    if(historical&&record.result){
      return <div key={player.id} className="attendance-row" data-status={status}>
        <button className="attendance-avatar" aria-label={'Open profile for '+name} onClick={()=>onOpenPlayerProfile?.(player.id)}><PlayerAvatar player={player} size={40}/></button>
        <div className="attendance-player"><strong>{name}</strong><small><AttendanceIcon status={status} size={15}/>{labels[status]}{record.corrections?.length?' · Corrected':''}</small></div>
        <button type="button" className="attendance-correct" aria-label={'Correct attendance for '+name} disabled={saving}
          onClick={()=>setCorrecting({player,record,name,expectedEdit:record.attendanceEdit||record.markedAt||''})}>Correct</button>
      </div>;
    }
    return <div key={player.id} className="attendance-row" data-status={status}>
      <button className="attendance-avatar" aria-label={'Open profile for '+name} onClick={()=>onOpenPlayerProfile?.(player.id)}><PlayerAvatar player={player} size={40}/></button>
      <div className="attendance-player"><strong>{name}</strong><small><AttendanceIcon status={status} size={15}/>{labels[status]}{rowSaving&&' · Saving…'}</small></div>
      {sub ? status==='not-called'&&<button type="button" className="attendance-participated" aria-label={'Mark '+name+' as participated'}
        disabled={disabled} onClick={()=>saveIndividual({...individual,calledUp:true,result:'attended'},name)}>Participated</button>
        : <button type="button" aria-label={'Mark no-show for '+name} aria-pressed={status==='no-show'} disabled={disabled}
          onClick={()=>saveIndividual({...individual,result:status==='no-show'?'':'no-show'},name)}>No show</button>}
      {(status!=='not-called'||legacyCallUp)&&<button type="button" className="attendance-menu" aria-label={'Attendance actions for '+name}
        disabled={disabled} aria-expanded={menu===player.id} onClick={()=>setMenu(menu===player.id?null:player.id)}>•••</button>}
      {menu===player.id&&<div className="attendance-actions" aria-label={'Set attendance for '+name}>
        {!legacyCallUp&&actions.filter(([result])=>result!==status).map(([result,label])=><button type="button" key={label} onClick={()=>saveIndividual({...individual,result},name)}>{label}</button>)}
        {sub&&<button type="button" onClick={clearCallUp}>Mark not called up</button>}
      </div>}
    </div>;
  }

  return <section className="planner-attendance" aria-label="Record attendance">
    {start&&!historicalView&&<h2>Attendance</h2>}
    {start&&!historicalView&&<div>{alliance} · Legion {legion}</div>}
    {start&&!historicalView&&<div className="attendance-secondary">{utc(start)}</div>}
    {historical&&!historicalView&&<p className="attendance-historical" role="note">Past battle · Read only. Records change only through a correction, which needs a reason.</p>}
    {choices.size>1&&!historicalView&&<label>Attendance event <select value={selected} disabled={saving||savingRows} onChange={e=>{setOccurrence(e.target.value);setFeedback(null);setRetry(null);setMenu(null);}}>
      {[...choices].sort((a,b)=>b[1].localeCompare(a[1])).map(([id,date])=><option value={id} key={id}>{utc(date)}{id===plan.occurrenceId?' · Current':''}</option>)}
    </select></label>}
    {!start&&<div className="attendance-empty"><h2>Attendance not started</h2><small>Set the battle time under Players.</small></div>}
    {start&&!open&&<div className="attendance-card">
      <strong>Attendance opens later</strong>
      <p>It opens an hour after the battle starts.</p>
      <div>{new Date(unlockAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})} local</div>
      <small>{utc(unlockAt)}</small>
    </div>}
    {open&&<>
      <div className="attendance-card">
        <div className="attendance-counts">{[['attended','Attended'],['no-show','No-show'],['excused','Excused'],['','Not recorded']].map(([id,label])=><div key={id} data-status={id}><strong>{counts[id]}</strong><small>{label}</small></div>)}</div>
        {participated>0&&<small className="attendance-secondary">Participated: {participated}</small>}
        {uncalled>0&&<small className="attendance-secondary">Not called up: {uncalled}</small>}
        <progress value={resolved} max={total||1} aria-label="Attendance completion"/>
        {rate!==null&&<small className="attendance-secondary attendance-rate">Attendance rate {rate}%</small>}
      </div>
      <input type="search" aria-label="Search attendance usernames" placeholder="Search usernames" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="attendance-filters" role="group" aria-label="Attendance filters">{[['all','All'],...statuses].map(([id,label])=><PlannerChoice key={id} selected={filter===id} onClick={()=>{setFilter(id);setMenu(null);}}>{label}</PlannerChoice>)}</div>
      <div className="attendance-rosters">
        {[['join','Combatants'],['sub','Substitutes']].map(([role,label])=><section key={role} aria-label={label}>
          <h3>{label}</h3>
          {visible.some(({record})=>record.role===role)?visible.filter(({record})=>record.role===role).map(renderRow):<p className="attendance-secondary">No matching {label.toLowerCase()}.</p>}
        </section>)}
      </div>
      <footer className="attendance-footer">
        {feedback&&<p role={feedback.error?'alert':'status'}>{feedback.text} {retry&&<button type="button" onClick={()=>save(retry)}>Retry</button>}</p>}
        {(saving||savingRows)&&<span role="status">Saving…</span>}
        {failedRows.map(({action,name,error})=>{
          const key=JSON.stringify([action.occurrenceId,action.playerId]);
          return <p key={key} role="alert">{name} · {error}{' '}
            <button type="button" disabled={saving} onClick={()=>saveIndividual(action,name)}>Retry</button>{' '}
            <button type="button" onClick={()=>setRowEdits(({[key]:dismissed,...edits})=>edits)}>Dismiss</button>
          </p>;
        })}
        <div>{undoId&&<button disabled={saving||savingRows||failedRows.length>0} type="button" onClick={()=>save({type:'undo',bulkId:undoId})}>Undo</button>}
          {selected===plan.occurrenceId&&pending.length>0&&<small className="attendance-secondary">{pending.length} {pending.length===1?'combatant still needs':'combatants still need'} attendance recorded.</small>}
          {selected===plan.occurrenceId&&pending.length>0&&<button className="attendance-primary" type="button" disabled={saving||savingRows||failedRows.length>0} onClick={()=>setConfirmation({
            title:'Mark remaining as attended?',
            text:pending.length+' '+(pending.length===1?'combatant':'combatants')+' not recorded will be marked attended, including any hidden by search or filters. Recorded results and substitutes are not changed.',
            action:{type:'bulk',occurrenceId:selected,playerIds:pending.map(({player})=>player.id)}
          })}>Mark remaining combatants as attended</button>}
          {complete&&<span className="attendance-complete" role="status"><AttendanceIcon status="attended" size={16}/>Attendance complete</span>}
          {!total&&<span className="attendance-secondary attendance-footer-note">No players to record</span>}
        </div>
      </footer>
    </>}
    {correcting&&<AttendanceCorrection target={correcting} eventLabel={alliance+' · Legion '+legion+' · '+utc(start)} onCancel={()=>setCorrecting(null)}
      onSave={async(result,reason)=>{
        const action={type:'correct',occurrenceId:selected,operationId:crypto.randomUUID(),playerId:correcting.player.id,expectedEdit:correcting.expectedEdit,result,reason};
        const response=await onAttendance(action);
        if(response?.error)throw Error(response.error);
        if(!Number.isInteger(response?.changed))throw Error('Couldn’t confirm the correction was saved. Check before trying again.');
        setCorrecting(null);
        setFeedback({text:'Correction saved for '+correcting.name+'.'});
      }}/>}
    {confirmation&&<AttendanceConfirmation confirmation={confirmation} onCancel={()=>setConfirmation(null)} onConfirm={()=>confirmation.name?saveIndividual(confirmation.action,confirmation.name):save(confirmation.action)}/>}
  </section>;
}

function AttendanceConfirmation({confirmation,onCancel,onConfirm}) {
  useEffect(()=>{
    const dialog=document.getElementById('attendance-confirmation');
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog id="attendance-confirmation" className="attendance-dialog" aria-labelledby="attendance-confirm-title" onCancel={onCancel}>
    <h3 id="attendance-confirm-title">{confirmation.title}</h3>
    <p>{confirmation.text}</p>
    <div><button autoFocus type="button" onClick={onCancel}>Cancel</button><button className="attendance-primary" type="button" onClick={onConfirm}>Confirm</button></div>
  </dialog>;
}

// A correction names the player and the event, keeps the original value, and needs a reason.
function AttendanceCorrection({target,eventLabel,onCancel,onSave}) {
  const {record,name}=target;
  const current=record.result||'';
  const sub=record.role==='sub';
  const options=sub?[['attended','Participated'],['no-show','No show'],['excused','Excused'],['','Not called up']]:[['attended','Attended'],['no-show','No show'],['excused','Excused']];
  const [result,setResult]=useState(options.find(([id])=>id!==current)?.[0]??'');
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const valid=reason.trim().length>=8&&result!==current;
  const label=value=>sub&&value===''?'Not called up':labels[value]||'Pending';
  useEffect(()=>{
    const dialog=document.getElementById('attendance-correction');
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  async function submit(event) {
    event.preventDefault();
    if(!valid||busy)return;
    setBusy(true);setError('');
    try{await onSave(result,reason.trim());}catch(failure){setError(failure.message);setBusy(false);}
  }
  return <dialog id="attendance-correction" className="attendance-dialog attendance-correction" aria-labelledby="attendance-correction-title" onCancel={onCancel}>
    <form onSubmit={submit}>
      <h3 id="attendance-correction-title">Correct attendance</h3>
      <dl className="attendance-correction-facts">
        <div><dt>Player</dt><dd>{name}</dd></div>
        <div><dt>Event</dt><dd>{eventLabel}</dd></div>
        <div><dt>Recorded now</dt><dd>{label(current)}</dd></div>
      </dl>
      <label>Corrected value<select value={result} onChange={event=>setResult(event.target.value)}>{options.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>
      <label>Reason for correction<textarea required minLength={8} maxLength={500} value={reason} placeholder="Why is the recorded value wrong?" onChange={event=>setReason(event.target.value)}/></label>
      <p className="attendance-secondary">{label(current)} → {label(result)} · the original value, your name and the reason are kept in the audit trail.</p>
      {error&&<p role="alert">{error}</p>}
      <div><button type="button" onClick={onCancel}>Cancel</button><button className="attendance-primary" type="submit" disabled={!valid||busy}>{busy?'Saving…':'Save correction'}</button></div>
    </form>
  </dialog>;
}
