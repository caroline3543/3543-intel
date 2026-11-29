import {useEffect,useRef,useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {attendanceCounts,attendanceRows,attendanceStatus} from '../../../src/services/eventAttendance.js';
import './plannerAttendance.css';
import {attendanceOpen,eventStart} from '../../../src/services/eventPlanner.js';

const utc = value => new Date(value).toISOString().slice(0,16).replace('T',' ')+' UTC';

export function PlannerSchedule({plan,onSchedule,onNewEvent,card,button}) {
  const [clock,setClock] = useState(Date.now);
  const [date,setDate] = useState(plan.date||'');
  const [time,setTime] = useState(plan.time||'');
  const [dateTouched,setDateTouched] = useState(false);
  const [timeTouched,setTimeTouched] = useState(false);
  useEffect(()=>{
    const tick=()=>setClock(Date.now());
    const interval=setInterval(tick,1000);
    return ()=>clearInterval(interval);
  },[]);
  useEffect(()=>{setDate(plan.date||'');setTime(plan.time||'');setDateTouched(false);setTimeTouched(false);},[plan.date,plan.time,plan.occurrenceId]);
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
      <summary style={{cursor:'pointer',fontWeight:650}}>
        Event schedule · {currentStart?utc(currentStart):'Set UTC start'}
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
        {!started&&<button type="submit" style={{...button,justifySelf:'start'}} disabled={!canSave}>Save schedule</button>}
      </form>
      {started&&<button type="button" style={{...button,marginTop:8}} disabled={!attendanceOpen(currentStart,clock)} onClick={()=>{
        if(window.confirm('Start a new event for this legion? The previous attendance and power history are kept.')){onNewEvent();}
      }}>Start a new event</button>}
    </details>
  </>;
}

const statuses = [['','Pending'],['no-show','No show'],['excused','Excused'],['attended','Attended']];
const labels = Object.fromEntries([...statuses,['not-called','Not called up']]);
const icons = {attended:'✓', 'no-show':'×', excused:'○'};

export function PlannerAttendance({kind,alliance,legion,plan,players,operations,attendanceRevision,onAttendance,onOpenPlayerProfile}) {
  const [clock,setClock]=useState(Date.now);
  const [occurrence,setOccurrence]=useState('');
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('all');
  const [menu,setMenu]=useState(null);
  const [confirmation,setConfirmation]=useState(null);
  const [saving,setSaving]=useState(false);
  const [feedback,setFeedback]=useState(null);
  const [retry,setRetry]=useState(null);
  const [noShows,setNoShows]=useState({});
  const noShowQueue=useRef(Promise.resolve());
  const [bulkIds,setBulkIds]=useState(()=>{try{return JSON.parse(sessionStorage.getItem('3573-attendance-undo'))||{};}catch{return {};}});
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
  const unlockAt=Date.parse(start)+3600000;
  const open=attendanceOpen(start,clock);
  const settled=edit=>edit.phase==='saved'&&(operations?.[edit.action.operationId]||
    (Number.isSafeInteger(edit.revision)&&attendanceRevision>=edit.revision));
  useEffect(()=>{
    setNoShows(edits=>{
      const remaining=Object.entries(edits).filter(([,edit])=>!settled(edit));
      return remaining.length===Object.keys(edits).length?edits:Object.fromEntries(remaining);
    });
  },[operations,attendanceRevision,noShows]);
  const edits=Object.values(noShows).filter(edit=>edit.action.occurrenceId===selected);
  const savingNoShows=edits.some(edit=>edit.phase==='saving');
  const failedNoShows=edits.filter(edit=>edit.phase==='failed');
  const rows=attendanceRows(players,{kind,alliance,legion,occurrenceId:selected}).map(row=>{
    const edit=noShows[JSON.stringify([selected,row.player.id])];
    if(!edit||edit.phase==='failed'||settled(edit))return row;
    return {...row,record:{...row.record,result:edit.action.result,attendanceEdit:edit.action.operationId}};
  });
  const counts=attendanceCounts(rows);
  const resolved=counts.attended+counts['no-show']+counts.excused;
  const pending=rows.filter(({record})=>attendanceStatus(record)==='');
  const bulkId=bulkIds[selected];
  const undoId=bulkId&&operations?.[bulkId]?.occurrenceId===selected&&rows.some(({record})=>record.attendanceEdit===bulkId)?bulkId:null;
  const visible=rows.filter(({player,record})=>(filter==='all'||attendanceStatus(record)===filter)&&
    (player.username||player.alias||player.id).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>(a.player.username||a.player.id).localeCompare(b.player.username||b.player.id));

  async function save(fields) {
    const action={occurrenceId:selected,operationId:crypto.randomUUID(),...fields};
    setSaving(true);
    setFeedback(null);
    setRetry(null);
    setMenu(null);
    setConfirmation(null);
    try {
      const result=await onAttendance(action);
      if(result?.error) throw Error(result.error);
      if(!Number.isInteger(result?.changed)) throw Error('Attendance save could not be verified.');
      if(action.type==='bulk'&&result.changed||action.type==='undo'){
        const next={...bulkIds};
        if(action.type==='undo') delete next[action.occurrenceId];
        else next[action.occurrenceId]=action.operationId;
        setBulkIds(next);
        try{sessionStorage.setItem('3573-attendance-undo',JSON.stringify(next));}catch{}
      }
      setFeedback({text:action.type==='bulk'?result.changed+' marked attended.':action.type==='undo'?result.changed+' restored to pending.':'Attendance saved.'});
    }catch(error){
      setFeedback({error:true,text:error.message});
      setRetry(action);
    }finally{setSaving(false);}
  }

  function saveNoShow(key, action, name) {
    setNoShows(edits=>({...edits,[key]:{action,name,phase:'saving'}}));
    setFeedback(null);
    setMenu(null);
    noShowQueue.current=noShowQueue.current.then(async()=>{
      try{
        const result=await onAttendance(action);
        if(result?.error)throw Error(result.error);
        if(!Number.isInteger(result?.changed))throw Error('Attendance save could not be verified.');
        setNoShows(edits=>({...edits,[key]:{action,name,phase:'saved',revision:result.revision}}));
      }catch(error){
        setNoShows(edits=>({...edits,[key]:{action,name,phase:'failed',error:error.message}}));
      }
    });
  }

  function renderRow({player,record}) {
    const name=player.username||player.alias||String(player.id);
    const sub=record.role==='sub';
    const status=attendanceStatus(record);
    const editKey=JSON.stringify([selected,player.id]);
    const rowEdit=noShows[editKey];
    const rowSaving=rowEdit?.phase==='saving';
    const individual={type:'individual',playerId:player.id,expectedEdit:record.attendanceEdit||record.markedAt||''};
    return <div key={player.id} className="attendance-row" data-status={status}>
      <button className="attendance-avatar" aria-label={'Open profile for '+name} onClick={()=>onOpenPlayerProfile?.(player.id)}><PlayerAvatar player={player} size={40}/></button>
      <div className="attendance-player"><strong>{name}</strong><small>{icons[status]&&<span aria-hidden="true">{icons[status]} </span>}{labels[status]}{rowSaving&&' · Saving…'}</small></div>
      <button type="button" aria-label={'Mark no show for '+name} aria-pressed={status==='no-show'} disabled={saving||rowSaving||rowEdit?.phase==='failed'||status==='not-called'} onClick={()=>saveNoShow(editKey,{
        ...individual,occurrenceId:selected,operationId:crypto.randomUUID(),result:status==='no-show'?'':'no-show'
      },name)}>No show</button>
      <button type="button" aria-label={'Attendance actions for '+name} disabled={saving||savingNoShows||status==='not-called'} aria-expanded={menu===player.id} onClick={()=>setMenu(menu===player.id?null:player.id)}>•••</button>
      {sub&&<label className="attendance-callup"><input type="checkbox" checked={!!record.calledUp} disabled={saving||savingNoShows} onChange={e=>{
        const calledUp=e.target.checked;
        if(!calledUp&&record.result&&record.result!=='not-called'){
          setConfirmation({title:'Remove call-up?',text:'Attendance for '+name+' will be cleared.',action:{...individual,calledUp,clearResult:true}});
        }else save({...individual,calledUp});
      }}/> Called up</label>}
      {menu===player.id&&<div className="attendance-actions" aria-label={'Set attendance for '+name}>
        {[['attended','Mark attended'],['excused','Mark excused'],['','Reset to pending']].map(([result,label])=><button type="button" key={label} onClick={()=>save({...individual,result})}>{label}</button>)}
      </div>}
    </div>;
  }

  return <section className="planner-attendance" aria-label="Record attendance">
    <h2>Attendance</h2>
    <div>{alliance} · Legion {legion}</div>
    {start&&<div className="attendance-secondary">{utc(start)}</div>}
    {choices.size>1&&<label>Attendance event <select value={selected} disabled={saving||savingNoShows} onChange={e=>{setOccurrence(e.target.value);setFeedback(null);setRetry(null);setMenu(null);}}>
      {[...choices].sort((a,b)=>b[1].localeCompare(a[1])).map(([id,date])=><option value={id} key={id}>{utc(date)}{id===plan.occurrenceId?' · Current':''}</option>)}
    </select></label>}
    {!start&&<p className="attendance-card">Set the event schedule under Players to record attendance.</p>}
    {start&&!open&&<div className="attendance-card">
      <strong>Attendance is locked</strong>
      <p>Attendance opens one hour after the event starts.</p>
      <div>{new Date(unlockAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})} local</div>
      <small>{utc(unlockAt)}</small>
    </div>}
    {open&&<>
      <div className="attendance-card">
        <div className="attendance-counts">{[['attended','Attended'],['no-show','No show'],['excused','Excused'],['','Pending']].map(([id,label])=><div key={id} data-status={id}><strong>{counts[id]}</strong><small>{label}</small></div>)}</div>
        <progress value={resolved} max={resolved+pending.length||1} aria-label="Attendance completion"/>
      </div>
      <input type="search" aria-label="Search attendance usernames" placeholder="Search usernames" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="attendance-filters" aria-label="Attendance filters">{[['all','All'],...statuses].map(([id,label])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>{setFilter(id);setMenu(null);}}>{label}</button>)}</div>
      <div className="attendance-rosters">
        {[['join','Combatants'],['sub','Substitutes']].map(([role,label])=><section key={role} aria-label={label}>
          <h3>{label}</h3>
          {visible.some(({record})=>record.role===role)?visible.filter(({record})=>record.role===role).map(renderRow):<p className="attendance-secondary">No matching {label.toLowerCase()}.</p>}
        </section>)}
      </div>
      <footer className="attendance-footer">
        {feedback&&<p role={feedback.error?'alert':'status'}>{feedback.text} {retry&&<button type="button" onClick={()=>save(retry)}>Retry</button>}</p>}
        {(saving||savingNoShows)&&<span role="status">Saving to shared workspace…</span>}
        {failedNoShows.map(({action,name,error})=>{
          const key=JSON.stringify([action.occurrenceId,action.playerId]);
          return <p key={key} role="alert">{name} · {error}{' '}
            <button type="button" disabled={saving} onClick={()=>saveNoShow(key,action,name)}>Retry</button>{' '}
            <button type="button" onClick={()=>setNoShows(({[key]:dismissed,...edits})=>edits)}>Dismiss</button>
          </p>;
        })}
        <div>{undoId&&<button disabled={saving||savingNoShows||failedNoShows.length>0} type="button" onClick={()=>save({type:'undo',bulkId:undoId})}>Undo</button>}
          <button className="attendance-primary" type="button" disabled={saving||savingNoShows||failedNoShows.length>0||!pending.length} onClick={()=>setConfirmation({
            title:'Confirm attendance',
            text:pending.length+' pending players across the entire legion will be marked attended, including players hidden by search or filters. '+(counts['no-show']+counts.excused)+' existing exceptions will be kept.',
            action:{type:'bulk',playerIds:pending.map(({player})=>player.id)}
          })}>{pending.length?'Mark remaining '+pending.length+' as attended':resolved?'Attendance complete':'No eligible players'}</button>
        </div>
      </footer>
    </>}
    {confirmation&&<AttendanceConfirmation confirmation={confirmation} onCancel={()=>setConfirmation(null)} onConfirm={()=>save(confirmation.action)}/>}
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
