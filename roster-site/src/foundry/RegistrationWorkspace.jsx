import {FoundryRegistration} from './FoundryRegistration.jsx';
import {useEffect,useRef,useState} from 'react';
import {PlayerIdentityAvatar,PlayerIdentityName} from '../../../src/components/players/PlayerIdentity.jsx';
import {isParticipant,formatPlannerPower} from '../../../src/services/eventPlanner.js';
import {parsePastedRoster} from './rosterScreenshotModel.js';
import './registrationWorkspace.css';

const steps=['Combatants','Substitutes','Power','Review'];
const groups=[['join','Combatants'],['sub','Substitutes']];
const norm=value=>String(value).normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
const names=player=>[player.name,...(player.searchFields||[])].map(norm);
const validPower=value=>/^\d+$/.test(value)&&Number.isSafeInteger(Number(value));
const candidateSort={
  rank:(a,b)=>(Number(b.rank[1])||0)-(Number(a.rank[1])||0)||b.power-a.power||a.name.localeCompare(b.name),
  name:(a,b)=>a.name.localeCompare(b.name),
  power:(a,b)=>Number(b.hasPower)-Number(a.hasPower)||b.power-a.power||a.name.localeCompare(b.name),
};

export function registrationDraftKey(kind,alliance,legion,occurrence) {
  return '3573-registration-v1:'+JSON.stringify([kind,alliance,legion,occurrence]);
}

export function readRegistrationDraft(key) {
  try {
    const draft=JSON.parse(localStorage.getItem(key));
    return draft?.original&&draft.roles&&draft.powers&&draft.moves&&[1,2,3,4].includes(draft.step)?draft:null;
  } catch {return null;}
}

export function RegistrationWorkspace(props) {
  return props.kind==='foundry'
    ? <FoundryRegistration key={props.draftKey} {...props} restored={readRegistrationDraft(props.draftKey)}/>
    : <LegacyRegistration {...props}/>;
}

function LegacyRegistration({kind,title,alliance,legion,draftKey,entries,localIds,registrations,limits,
  elsewhereFor,assignmentLabel,avatarFor,renderNoShow,onFeedback,onValidate,onSave,onClose,started}) {
  const [draft,setDraft]=useState(()=>readRegistrationDraft(draftKey)||{
    original:{...registrations},roles:Object.fromEntries(Object.entries(registrations).filter(([,role])=>isParticipant(role))),
    powers:{},moves:{},step:1,
  });
  const {step,roles,powers,moves,original,pendingAction}=draft;
  const [search,setSearch]=useState('');
  const [scope,setScope]=useState('all');
  const [sort,setSort]=useState('rank');
  const [crossAlliance,setCrossAlliance]=useState(false);
  const [pasteOpen,setPasteOpen]=useState(false);
  const [paste,setPaste]=useState('');
  const [pasteFeedback,setPasteFeedback]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [editingPower,setEditingPower]=useState(null);
  const [draftIssue,setDraftIssue]=useState(false);
  const inFlight=useRef(false),dialog=useRef(null),content=useRef(null);
  const format=value=>formatPlannerPower(value,kind);
  const selected=entries.filter(p=>isParticipant(roles[p.id]));
  const count=role=>Object.values(roles).filter(value=>value===role).length;
  const dirty=Boolean(pendingAction)||Object.keys(powers).length>0||Object.keys(roles).length!==Object.values(original).filter(isParticipant).length||
    Object.entries(roles).some(([id,role])=>original[id]!==role);
  const powerFor=p=>{
    if(powers[p.id]!==undefined)return validPower(powers[p.id])?Number(powers[p.id]):null;
    return p.hasPower&&validPower(String(p.power))?p.power:null;
  };
  const total=role=>selected.filter(p=>roles[p.id]===role).reduce((sum,p)=>sum+BigInt(powerFor(p)??0),0n);
  const compactTotal=role=>{
    const exact=total(role);
    if(!selected.some(p=>roles[p.id]===role&&powerFor(p)!==null))return '—'
    return kind==='foundry'?exact.toLocaleString('en-NZ'):format(Number(exact));
  };
  const missing=selected.filter(p=>powerFor(p)===null).length;
  const changes=[...new Set([...Object.keys(original).filter(id=>isParticipant(original[id])),...Object.keys(roles)])]
    .filter(id=>(roles[id]||'')!==(original[id]||'')&&(!isParticipant(original[id])?Boolean(roles[id]):true))
    .map(id=>({id,role:roles[id]||'',expectedRole:original[id]||'',...(roles[id]&&moves[id]?{moveFrom:moves[id]}:{})}));
  const invalidPower=Object.values(powers).some(value=>value!==''&&!validPower(value));
  const warning=onValidate(changes,original);
  const role=step===1?'join':'sub';
  const query=norm(search);
  const candidates=step<3?entries.filter(p=>p.matched&&(localIds.has(p.id)||roles[p.id]||crossAlliance&&query)
    &&(step===1||roles[p.id]!=='join')&&(scope!=='selected'||roles[p.id]===role)&&(!query||names(p).some(value=>value.includes(query)))).sort(candidateSort[sort]):[];

  useEffect(()=>{
    const modal=dialog.current;
    const prior=document.activeElement;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    modal.showModal();
    const viewport=window.visualViewport;
    const resize=()=>{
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
    try {localStorage.setItem(draftKey,JSON.stringify(draft));setDraftIssue(false);}
    catch {setDraftIssue(true);}
  },[draft,draftKey]);
  useEffect(()=>{
    if(!dirty)return;
    const beforeUnload=event=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',beforeUnload);
    return ()=>window.removeEventListener('beforeunload',beforeUnload);
  },[dirty]);
  useEffect(()=>{content.current?.scrollTo(0,0);},[step]);

  function go(next) {
    setSearch('');setScope('all');setError('');
    setDraft(previous=>({...previous,step:next}));
  }
  function close(saved=false) {
    if(inFlight.current&&!saved)return;
    if(!saved&&pendingAction) {
      onClose(false,'Not confirmed yet. Reopen registration to check it was saved.');
      return;
    }
    if(!saved&&dirty&&!window.confirm('Discard registration changes?'))return;
    try {localStorage.removeItem(draftKey);} catch {}
    onClose(saved);
  }
  function select(player) {
    const selected=roles[player.id]===role;
    if(!selected&&count(role)>=limits[role])return;
    const locations=elsewhereFor(player.id);
    if(!selected&&locations.length) {
      if(locations.length!==1){setError('Resolve this player’s duplicate assignments before moving them.');return;}
      if(!window.confirm('Move player from '+assignmentLabel(locations[0])+'?'))return;
    }
    setDraft(previous=>{
      const next={...previous,roles:{...previous.roles},moves:{...previous.moves}};
      if(selected){delete next.roles[player.id];delete next.moves[player.id];}
      else {
        next.roles[player.id]=role;
        if(locations.length)next.moves[player.id]=locations[0];
      }
      return next;
    });
    setError('');onFeedback?.();
  }
  function editPower(player,value) {
    const text=value.replace(/,/g,'').trim();
    setDraft(previous=>{
      const next={...previous.powers};
      if(player.hasPower&&text===String(player.power))delete next[player.id];
      else next[player.id]=text;
      return {...previous,powers:next};
    });
  }
  function finishPowerEdit(player) {
    setEditingPower(null);
    if(powers[player.id]!=='')return;
    setDraft(previous=>{
      const next={...previous.powers};
      delete next[player.id];
      return {...previous,powers:next};
    });
  }
  function applyPaste() {
    const parsed=parsePastedRoster(paste);
    if(parsed.error){setPasteFeedback(parsed.error);return;}
    const updates={};
    for(const row of parsed.rows) {
      const exact=selected.filter(p=>norm(p.name)===norm(row.name));
      const matching=exact.length?exact:selected.filter(p=>names(p).includes(norm(row.name)));
      if(matching.length!==1||!Number.isSafeInteger(row.power)||row.power<0){
        setPasteFeedback('Check the selected player and exact troop power for '+(row.name||'an unnamed row')+'.');
        return;
      }
      const id=matching[0].id;
      if(Object.hasOwn(updates,id)){setPasteFeedback('Provide one reading per player. Check '+row.name+'.');return;}
      updates[id]=String(row.power);
    }
    setDraft(previous=>({...previous,powers:{...previous.powers,...updates}}));
    setPasteFeedback('Added '+Object.keys(updates).length+' power readings to this draft.');
    setPaste('');
  }
  async function save() {
    if(inFlight.current||(!pendingAction&&(invalidPower||warning)))return;
    const readings=selected.filter(p=>powers[p.id]!==undefined&&powers[p.id]!==''&&(!p.hasPower||Number(powers[p.id])!==p.power))
      .map(p=>({id:p.id,value:Number(powers[p.id])}));
    if(!pendingAction&&!changes.length&&!readings.length){close(true);return;}
    inFlight.current=true;setSaving(true);setError('');
    const action=pendingAction||{changes,powers:readings,original};
    if(!pendingAction)setDraft(previous=>({...previous,pendingAction:action}));
    try {
      const result=await onSave(action,Boolean(pendingAction));
      if(result?.error){
        if(!result.pending)setDraft(previous=>({...previous,pendingAction:undefined}));
        setError(result.error);
        return;
      }
      close(true);
    } catch {setDraft(previous=>({...previous,pendingAction:action}));setError('Couldn’t confirm the save. Check again.');}
    finally {inFlight.current=false;setSaving(false);}
  }
  function identity(p,showNoShow=false) {
    return <><span aria-hidden="true"><PlayerIdentityAvatar player={avatarFor(p)} variant="compact"/></span><span className="registration-identity">
      <PlayerIdentityName player={p} name={p.name}/>{showNoShow&&p.recentNoShow&&renderNoShow()}
    </span></>;
  }
  function summary() {
    return <div className="registration-summary" aria-label="Registration totals">
      {groups.map(([id,label])=><div key={id}><span>{label}</span><strong>{count(id)}/{limits[id]}</strong>
        <small title={total(id).toString()}>{compactTotal(id)} troop power</small></div>)}
      <p role="status">{missing} {missing===1?'player':'players'} without recorded power</p>
    </div>;
  }
  function powerRows(id,label) {
    const rows=selected.filter(p=>roles[p.id]===id&&(step===4||scope!=='missing'||powerFor(p)===null||editingPower===p.id));
    if(step===4)return <details className="registration-review-group" key={id}><summary>{label} <span>{count(id)}/{limits[id]}</span></summary>
      <div className="registration-group">{rows.map(p=><div className="registration-player" key={p.id}>{identity(p)}
        <small>{powerFor(p)===null?'Power not recorded':format(powerFor(p))}</small></div>)}</div></details>;
    return <section key={id} aria-label={label}><h3>{label}</h3><div className="registration-group">{rows.map(p=><label className="registration-player" key={p.id}>
      {identity(p)}<input aria-label={'Draft troop power for '+p.name} inputMode="numeric" type="text" maxLength={20}
        placeholder="Enter troop power" aria-invalid={powers[p.id]!==undefined&&powers[p.id]!==''&&!validPower(powers[p.id])||undefined}
        value={powers[p.id]??(p.hasPower?String(p.power):'')} onFocus={()=>setEditingPower(p.id)} onBlur={()=>finishPowerEdit(p)} onChange={e=>editPower(p,e.target.value)}/>
    </label>)}{!rows.length&&<p className="registration-empty">{scope==='missing'?'Everyone here has power recorded.':'No '+label.toLowerCase()+' selected.'}</p>}</div></section>;
  }
  return <dialog ref={dialog} className="registration-dialog" aria-labelledby="registration-title" onCancel={event=>{event.preventDefault();close();}}>
    <div className="registration-shell" role="region" aria-label={step<3?'Guided registration':step===3?'Participant troop power':'Registration review'}>
      <header className="registration-header">
        <div><h2 id="registration-title">Registration</h2><div>{title} · {alliance} · Legion {legion}</div></div>
        <button type="button" onClick={()=>close()} disabled={saving}>Cancel</button>
        <ol aria-label="Registration progress">{steps.map((label,index)=><li key={label} data-complete={index+1<step||undefined}
          aria-current={step===index+1?'step':undefined}>{label}</li>)}</ol>
      </header>
      <div className="registration-content" ref={content}>
        <div className="registration-step-title"><h3>{['Select combatants','Select substitutes','Troop power','Review'][step-1]}</h3>
          {step<3&&<strong role="status">{count(role)}/{limits[role]} selected</strong>}</div>
        {draftIssue&&<p role="alert">This draft won’t be kept if you close the page.</p>}
        {step<3?<><div className="registration-filters">
          <input type="search" aria-label="Search registration candidates" placeholder="Search usernames" value={search} onChange={e=>setSearch(e.target.value)}/>
          <div className="registration-filter-row"><div className="planner-segments" aria-label="Player filter">{[['all','All players'],['selected','Selected']].map(([value,label])=>
            <button key={value} type="button" aria-pressed={scope===value} onClick={()=>setScope(value)}>{label}</button>)}</div>
            <select aria-label="Sort registration candidates" value={sort} onChange={e=>setSort(e.target.value)}><option value="rank">Rank</option><option value="name">Username</option><option value="power">Troop power</option></select></div>
          <label className="registration-cross"><input type="checkbox" checked={crossAlliance} onChange={e=>setCrossAlliance(e.target.checked)}/> Include other alliances</label>
        </div>
        <div className="registration-group">{candidates.map(p=>{
          const isSelected=roles[p.id]===role,location=elsewhereFor(p.id)[0];
          return <button key={p.id} type="button" className="registration-player" aria-pressed={isSelected} data-role-feedback=""
            disabled={started||!isSelected&&count(role)>=limits[role]} onClick={()=>select(p)}>
            {identity(p,true)}<span className="registration-meta">
              <span>{p.alliance}{p.hasPower?' · '+format(p.power):' · Power not recorded'}</span>
              {location&&<small>{assignmentLabel(location)}</small>}
            </span><span className="registration-choice" aria-hidden="true">{isSelected?'✓':''}</span>
          </button>;
        })}{!candidates.length&&<p className="registration-empty">No matching players.</p>}</div></>:<>
          {summary()}
          {step===3&&<><p className="registration-hint">Record troop power for this battle.</p><div className="registration-filter-row"><div className="planner-segments" aria-label="Power filter">
            {[['all','All players'],['missing','Power not recorded']].map(([value,label])=><button key={value} type="button" aria-pressed={scope===value} onClick={()=>setScope(value)}>{label}</button>)}</div>
            <button type="button" aria-expanded={pasteOpen} onClick={()=>setPasteOpen(open=>!open)}>Paste troop power</button></div>
            {pasteOpen&&<div className="registration-paste"><label>Player and troop power<textarea value={paste} onChange={e=>setPaste(e.target.value)} placeholder={'Player name\t443581938'}/></label>
              <button type="button" onClick={applyPaste}>Apply to draft</button>{pasteFeedback&&<p role="status">{pasteFeedback}</p>}</div>}
          </>}
          {step===3&&invalidPower&&<p className="registration-warning" role="alert">Enter troop power as a whole number.</p>}
          {groups.map(([id,label])=>powerRows(id,label))}
        </>}
        {started&&step<3&&<p className="registration-warning">This battle has started. Registration is locked.</p>}
        {step===4&&!pendingAction&&warning&&<p className="registration-warning" role="alert">{warning}</p>}
        {step===4&&changes.some(change=>change.moveFrom)&&<p className="registration-warning">Moves also update the legions players are leaving.</p>}
      </div>
      <footer className="registration-footer">
        {!saving&&(error||pendingAction)&&<p role="alert">{error||'Your last save isn’t confirmed yet.'}</p>}
        <div>{step>1&&<button type="button" onClick={()=>go(step-1)} disabled={saving||Boolean(pendingAction)}>Back</button>}
        <button type="button" className="registration-primary" disabled={saving||(!pendingAction&&(step===3&&invalidPower||step===4&&Boolean(warning)))}
          onClick={()=>step<4?go(step+1):void save()}>
          {saving?'Saving…':pendingAction?'Check save':['Next: Substitutes','Next: Troop power','Review','Save registration'][step-1]}
        </button></div>
      </footer>
    </div>
  </dialog>;
}
