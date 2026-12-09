import {useEffect,useId,useRef,useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {CarolineButton,CarolineIcon,CarolineNotice} from './CarolineControls.jsx';
import './organiserProfile.css';
import './planAttribution.css';

const date=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'});
const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'});
const recordedName=person=>person?.name||person?.username;
const linkedIdentity=person=>[person?.username!==recordedName(person)?person?.username:null,person?.alliance].filter(Boolean).join(' · ');

function RecordedTime({value}) {
  const stamp=Date.parse(value);
  if(!Number.isFinite(stamp))return null;
  return <time dateTime={new Date(stamp).toISOString()}>{date.format(stamp)} · {clock.format(stamp)} UTC</time>;
}

function activityFieldLabel(field) {
  return ({registrations:'registration',registeredUnder:'registration details',teams:'teams',assignments:'building assignments',
    powerByPlayer:'troop power',attendance:'attendance',organisers:'organisers',occurrenceId:'event occurrence',records:'player selections'})[field]||'plan details';
}

function Disclosure({icon,label,children,onFeedback}) {
  return <details className="plan-disclosure">
    <summary onClick={onFeedback}><CarolineIcon name={icon}/><span>{label}</span><CarolineIcon name="next"/></summary>
    <div className="plan-disclosure-content">{children}</div>
  </details>;
}

function ManagementSheet({attribution,players,onAssign,onClose,returnFocus,fallbackFocus}) {
  const id=useId(),dialogRef=useRef(null),closeRef=useRef(null);
  const [query,setQuery]=useState(''),[primary,setPrimary]=useState(attribution?.primaryOrganiser?.playerId||'');
  const [supporting,setSupporting]=useState(()=> (attribution?.supportingOrganisers||[]).map(p=>p.playerId).filter(Boolean));
  const eligible=players.filter(p=>p.membershipStatus!=='transferred_out');
  const matches=eligible.filter(p=>[p.username,p.id,p.fid].some(value=>String(value||'').toLowerCase().includes(query.trim().toLowerCase()))).slice(0,15);
  const valid=eligible.some(p=>p.id===primary)&&supporting.every(id=>eligible.some(p=>p.id===id));
  useEffect(()=>{
    const dialog=dialogRef.current,overflow=document.body.style.overflow;
    dialog.showModal();
    closeRef.current.focus({preventScroll:true});
    document.body.style.overflow='hidden';
    return ()=>{
      dialog.close();
      document.body.style.overflow=overflow;
      (returnFocus?.isConnected&&!returnFocus.disabled?returnFocus:fallbackFocus.current)?.focus({preventScroll:true});
    };
  },[returnFocus,fallbackFocus]);

  return <dialog className="organiser-profile-dialog plan-management-dialog" ref={dialogRef} aria-labelledby={id}
    onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing){event.preventDefault();onClose();}}}
    onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className="organiser-profile-sheet">
      <header><h2 id={id}>Manage plan organisers</h2><button type="button" className="profile-close" ref={closeRef}
        aria-label="Close organiser management" onClick={onClose}><CarolineIcon name="close"/></button></header>
      <div className="profile-fields">
        <label>Search organisers<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      </div>
      <p>Primary: <strong>{eligible.find(p=>p.id===primary)?.username||'Choose a player'}</strong></p>
      <p>Supporting: {supporting.map(id=>eligible.find(p=>p.id===id)?.username||id).join(', ')||'None'}</p>
      {!matches.length&&<p>No matching players.</p>}
      <ul className="plan-management-results">{matches.map(player=><li key={player.id}>
        <div className="plan-management-identity"><PlayerAvatar player={player} size={32}/>
          <span><strong>{player.username||player.id}</strong>{player.allianceTag&&<small>{player.allianceTag}</small>}</span></div>
        <div className="plan-management-actions">
          <CarolineButton aria-pressed={primary===player.id} onClick={()=>{setPrimary(player.id);setSupporting(list=>list.filter(id=>id!==player.id));}}>{primary===player.id?'Primary':'Make primary'}</CarolineButton>
          <CarolineButton disabled={primary===player.id||(!supporting.includes(player.id)&&supporting.length>=20)}
            onClick={()=>setSupporting(list=>list.includes(player.id)?list.filter(id=>id!==player.id):[...list,player.id])}>{supporting.includes(player.id)?'Remove support':'Add support'}</CarolineButton>
        </div>
      </li>)}</ul>
      <footer className="profile-actions"><CarolineButton onClick={onClose}>Cancel</CarolineButton>
        <CarolineButton className="profile-confirm" disabled={!valid} onClick={()=>{onAssign({primaryPlayerId:primary,supportingPlayerIds:supporting});onClose();}}>Save organiser assignments</CarolineButton>
      </footer>
    </section>
  </dialog>;
}

export function PlanOrganisers({attribution,label,players=[],onAssign,onRestore,attendanceActivity=[],cached,pending,onFeedback}) {
  const [expanded,setExpanded]=useState(false),[opener,setOpener]=useState(null),[review,setReview]=useState(null);
  const bodyId=useId(),toggle=useRef(null);
  const {primaryOrganiser:primary,lastEditedBy:editor,lastEditedAt,createdBy,createdAt}=attribution||{};
  const supporting=attribution?.supportingOrganisers||[];
  const activity=attribution?.activity||[];
  const versions=attribution?.versions||[];
  const avatar=players.find(player=>player.id===primary?.playerId);
  const openManager=event=>setOpener(event.currentTarget);
  const primaryRow=<>
    <span className="plan-organisers-avatar">{avatar?<PlayerAvatar player={avatar} size={40}/>:<CarolineIcon name={primary?'profile':'profileAdd'}/>}</span>
    <span className="plan-organisers-text">
      <strong>{recordedName(primary)||(onAssign?'Assign primary organiser':'Primary organiser')}</strong>
      <small>{primary?['Primary organiser',primary.alliance].filter(Boolean).join(' · '):'No organiser assigned'}</small>
    </span>
    {onAssign&&<CarolineIcon name="next"/>}
  </>;
  return <section className="plan-organisers" aria-label={label?label+' organisers':'Plan organisers'}>
    <div className="plan-organisers-header">
      <h2><button type="button" ref={toggle} aria-expanded={expanded} aria-controls={bodyId}
        onClick={()=>setExpanded(value=>!value)}><span>Plan organisers</span><CarolineIcon name={expanded?'down':'next'}/></button></h2>
      {onAssign&&<button type="button" className="plan-organisers-manage" aria-haspopup="dialog" onClick={openManager}>Manage</button>}
    </div>
    {label&&<p className="plan-organisers-context">{label}</p>}
    {!expanded&&<p className="plan-organisers-summary">
      <span>{recordedName(primary)||'No organiser assigned'}</span>
      {recordedName(editor)&&<small>Last edited by {recordedName(editor)} <RecordedTime value={lastEditedAt}/></small>}
    </p>}
    {pending&&<CarolineNotice tone="pending">Plan changes are waiting for shared confirmation.</CarolineNotice>}
    {!pending&&cached&&<CarolineNotice>Showing attribution from the last confirmed shared copy.</CarolineNotice>}
    <div id={bodyId} hidden={!expanded} className="plan-organisers-body">
      {onAssign?<button type="button" className="plan-organisers-identity" aria-haspopup="dialog" onClick={openManager}>{primaryRow}</button>:
        <div className="plan-organisers-identity">{primaryRow}</div>}
      {!!supporting.length&&<p className="plan-organisers-support">Supporting organisers · {supporting.map(recordedName).filter(Boolean).join(', ')}</p>}
      <section className="plan-organisers-identity plan-organisers-edit" aria-label="Last edited by">
        <span className="plan-organisers-avatar"><CarolineIcon name="history"/></span>
        {recordedName(editor)?<span className="plan-organisers-text">
          <small>Last edited by</small><strong>{recordedName(editor)}</strong>
          {linkedIdentity(editor)&&<small>{linkedIdentity(editor)}</small>}<RecordedTime value={lastEditedAt}/>
        </span>:<small>No edit recorded</small>}
      </section>
      <Disclosure icon="activity" label="Activity history" onFeedback={onFeedback}>
        <dl className="plan-organisers-creation"><dt>Created by</dt><dd><strong>{recordedName(createdBy)||'Not recorded'}</strong>
          {linkedIdentity(createdBy)&&<small>{linkedIdentity(createdBy)}</small>}<RecordedTime value={createdAt}/></dd></dl>
        {activity.length?<ol className="plan-organisers-timeline">{[...activity].reverse().map((entry,index)=><li key={entry.at+':'+index}>
          <p><strong>{recordedName(entry.editor)||'Unknown organiser'}</strong> {entry.fields.includes('restoration')?'restored a previous version':'updated '+entry.fields.map(activityFieldLabel).join(', ')}</p>
          {linkedIdentity(entry.editor)&&<small>{linkedIdentity(entry.editor)}</small>}<RecordedTime value={entry.at}/>
        </li>)}</ol>:<p>No recorded activity yet.</p>}
        {!!attendanceActivity.length&&<><strong>Attendance activity</strong><ul className="plan-organisers-timeline">{attendanceActivity.slice(-30).reverse().map(receipt=><li key={receipt.id}>{receipt.organiser.name} updated attendance ({receipt.changed} changes)</li>)}</ul></>}
      </Disclosure>
      <Disclosure icon="versions" label="Previous versions" onFeedback={onFeedback}>
        {versions.length?<ol className="plan-organisers-timeline">{[...versions].map((version,index)=>({version,index})).reverse().map(({version,index})=><li key={version.at+':'+index}>
          <RecordedTime value={version.at}/><p>Replaced by {recordedName(version.editor)||'Unknown organiser'}</p>
          {onRestore&&<CarolineButton onClick={()=>setReview({index,at:version.at,reviewedAt:lastEditedAt,fields:Object.keys(version.plan||{})})}>Review version</CarolineButton>}
        </li>)}</ol>:<p>No previous versions available.</p>}
        {review&&<div className="plan-restoration-review"><p>Restore {review.fields.map(activityFieldLabel).join(', ')}? Attendance and player profiles will not be restored.</p>
          <div className="plan-management-actions">
            <CarolineButton disabled={!onRestore||review.reviewedAt!==lastEditedAt} onClick={()=>{if(window.confirm('Restore this previous plan?')){onRestore({index:review.index,at:review.at,reviewedAt:review.reviewedAt});setReview(null);}}}>Confirm restoration</CarolineButton>
            <CarolineButton onClick={()=>setReview(null)}>Cancel</CarolineButton>
          </div>
        </div>}
      </Disclosure>
      <details className="plan-organisers-info"><summary onClick={onFeedback}><CarolineIcon name="info"/>Organiser identities are self-reported.</summary>
        <p>Organiser names are self-reported through shared leader access. A linked player profile is chosen by the organiser. The app does not independently verify who used the shared sign-in.</p>
      </details>
    </div>
    {opener&&onAssign&&<ManagementSheet attribution={attribution} players={players} onAssign={onAssign} onClose={()=>setOpener(null)} returnFocus={opener} fallbackFocus={toggle}/>}
  </section>;
}
