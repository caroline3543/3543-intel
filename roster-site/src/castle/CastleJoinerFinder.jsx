import {memo,useEffect,useMemo,useRef,useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {state3573AllianceTags} from '../../../src/services/state3573Alliances.js';
import {CASTLE_TROOPS,CASTLE_STATUS_LABELS,castleCopy,castleMark,castleMatches,castleMember,castleName,castlePool,castleRecords,nextCastleStatus} from '../../../src/services/castleJoiners.js';
import './castleJoinerFinder.css';

const settingsKey = 'caroline3573-castle-finder';
const paths = {
  infantry:'M12 3c2.4 2 5.3 3.5 8 4v5c0 4.5-4.3 8-8 9-3.7-1-8-4.5-8-9V7c2.7-.5 5.6-2 8-4Z',
  lancer:'m3 3 4 .7 13.2 13.2-2.8 2.8L4.2 6.5 3 3Zm-1 18 5.4-5.4m7 2.3 4.6-4.6M14 8l4.3-4.3L22 3l-.7 3.7-4.4 4.4M5.1 13l5 5m8 1 3 3',
  marksman:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 3v4m9 5h-4m-5 9v-4m-9-5h4',
  copy:'M8 6V5c0-1.7 1.3-3 3-3h7c1.7 0 3 1.3 3 3v8c0 1.7-1.3 3-3 3h-1M3 9c0-1.7 1.3-3 3-3h8c1.7 0 3 1.3 3 3v9c0 1.7-1.3 3-3 3H6c-1.7 0-3-1.3-3-3V9Z',
  unknown:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  available:'m5 12 4 4 10-10',
  unavailable:'m6 6 12 12M18 6 6 18',
  reset:'M4 10a8 8 0 1 1 1.5 7M4 4v6h6',
};

function Icon({type,size=18}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[type]}/></svg>;
}

function readSettings() {
  try {return JSON.parse(localStorage.getItem(settingsKey)) || {};} catch {return {};}
}

async function saveAvailability(operation) {
  const res = await fetch('/api/castle-availability',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(operation),signal:AbortSignal.timeout(22000)});
  const result = await res.json();
  if (res.status === 401) window.dispatchEvent(new Event('roster:locked'));
  return {...result, retryable:res.status>=500};
}

const JoinerRow = memo(function JoinerRow({entry,status,pending,canEdit,onChange}) {
  const {player,troops,norah} = entry;
  const name = castleName(player);
  return <li className="castle-joiner" data-player={player.id}>
    <PlayerAvatar player={player} size={34}/>
    <div className="castle-identity"><strong>{name}</strong> <span>{player.allianceTag}</span>
      <small data-norah={norah}>{norah?'Norah joiner':'Other joiner'}</small></div>
    <div className="castle-troop-icons" aria-label="Recorded Helios troops">
      {CASTLE_TROOPS.map(([key,label],index)=><span key={key} data-helios={troops[index]}
        title={label+': '+(player.troops?.[key] || 'Unknown')} aria-label={label+': '+(player.troops?.[key] || 'Unknown')}>
        <Icon type={key} size={17}/>
      </span>)}
    </div>
    <div className="castle-row-actions">
      <button type="button" data-status={status} disabled={!canEdit||pending} aria-label={name+' availability: '+CASTLE_STATUS_LABELS[status]}
        onClick={()=>onChange(player.id,nextCastleStatus(status))}><Icon type={status} size={14}/>{CASTLE_STATUS_LABELS[status]}</button>
      <button type="button" className="castle-reset" disabled={!canEdit||pending||status==='unknown'} aria-label={'Reset '+name+' to Unknown'}
        onClick={()=>onChange(player.id,'unknown')}><Icon type="reset" size={15}/></button>
    </div>
  </li>;
});

export function CastleJoinerFinder({players,board,revision,initialAlliance,canEdit,haptic}) {
  const alliances = useMemo(()=>state3573AllianceTags(players.filter(castleMember)),[players]);
  const [settings,setSettings] = useState(readSettings);
  const fallback = alliances.includes(initialAlliance) ? initialAlliance : alliances.find(tag=>players.some(p=>p.allianceTag===tag&&castleMember(p))) || alliances[0];
  const alliance = settings.alliance === '' || alliances.includes(settings.alliance) ? settings.alliance : fallback;
  const required = Array.isArray(settings.required) ? settings.required.filter(key=>CASTLE_TROOPS.some(([type])=>type===key)) : [];
  const norahOnly = settings.norahOnly === true;
  const [filter,setFilter] = useState('all');
  const [pending,setPending] = useState({});
  const inFlight = useRef(new Set());
  const [receipt,setReceipt] = useState(null);
  const [order,setOrder] = useState({});
  const [notice,setNotice] = useState(null);
  const [copyFallback,setCopyFallback] = useState('');
  const current = receipt?.revision > revision ? receipt.board : board;
  const battle = current.active;
  const records = castleRecords(current);
  const {counts,entries} = useMemo(()=>castlePool(players,alliance),[players,alliance]);
  const optimistic = Object.fromEntries(Object.entries(pending).filter(([,operation])=>operation.battle===battle));
  const matches = castleMatches(entries,required,norahOnly,filter,records,optimistic,order);
  useEffect(()=>{
    try {localStorage.setItem(settingsKey,JSON.stringify(settings));} catch {/* Keep filters in memory. */}
  },[settings]);
  useEffect(()=>{setOrder({});setNotice(previous=>previous?.battle && previous.battle!==battle ? null : previous);},[battle]);
  useEffect(()=>{setCopyFallback('');},[alliance,settings,filter,battle]);

  function changeFilters(patch) {
    haptic();setOrder({});setSettings(previous=>({...previous,...patch}));
  }

  async function submit(operation,previous) {
    const key = operation.player ?? '';
    if (!canEdit || inFlight.current.has(key)) return;
    const name = key ? castleName(players.find(player=>player.id===key) ?? {id:key}) : '';
    const ready = operation.type === 'set' ? {battle:operation.battle,operation,previous} : {battle:operation.battle,operation};
    inFlight.current.add(key);
    setPending(values=>({...values,[key]:operation}));
    setNotice(null);
    try {
      const result = await saveAvailability(operation);
      if (Number.isSafeInteger(result.revision)&&result.board)
        setReceipt(old=>!old||result.revision>old.revision ? result : old);
      if (result.error) {
        setNotice({...ready,message:result.error,retry:result.retryable});
      } else if (!result.board) {
        throw Error('Unconfirmed availability response');
      } else if (operation.type === 'set') {
        setNotice({...ready,message:name+' · '+CASTLE_STATUS_LABELS[operation.status],undo:true});
      } else {
        setNotice({message:'New Castle Battle started.'});
      }
    } catch {
      setNotice({...ready,message:'Availability could not be confirmed. Retry the same change.',retry:true});
    } finally {
      inFlight.current.delete(key);
      setPending(values=>Object.fromEntries(Object.entries(values).filter(([id])=>id!==key)));
    }
  }

  const latest = useRef(null);
  latest.current = {records,battle,submit,haptic};
  const changeStatus = useRef((player,status)=>{
    const {records,battle,submit,haptic} = latest.current;
    const mark = castleMark(records,player);
    const previous = mark?.status ?? 'unknown';
    haptic();
    setOrder(values=>Object.hasOwn(values,player) ? values : {...values,[player]:previous});
    void submit({type:'set',battle,player,status,expected:mark?.operation ?? null,operation:crypto.randomUUID()},previous);
  }).current;

  function undo() {
    if (!notice?.undo || notice.battle!==battle) return;
    const {operation,previous} = notice;
    haptic();
    void submit({...operation,status:previous,expected:operation.operation,operation:crypto.randomUUID()},operation.status);
  }

  async function copy() {
    haptic();
    const output = castleCopy(matches,alliance);
    try {
      await navigator.clipboard.writeText(output);
      setNotice({message:matches.length+' usernames copied.'});
      setCopyFallback('');
    } catch {
      setCopyFallback(output);
      setNotice({message:'Select the usernames to copy.'});
    }
  }

  return <section className="castle-finder" aria-label="Castle Battle Joiner Finder">
    <select className="castle-alliance" aria-label="Alliance" value={alliance} onChange={event=>changeFilters({alliance:event.target.value})}>
      {alliances.map(tag=><option key={tag} value={tag}>{tag}</option>)}<option value="">All alliances</option>
    </select>
    <h2>Joiner finder</h2>
    <div className="castle-card castle-controls">
      <div className="castle-troops" aria-label="Required Helios troops">
        {CASTLE_TROOPS.map(([key,label],index)=>{
          const selected = required.includes(key);
          return <button type="button" key={key} aria-pressed={selected}
            onClick={()=>changeFilters({required:selected?required.filter(type=>type!==key):[...required,key]})}>
            <Icon type={key} size={22}/><strong>{counts[index]}</strong><span>{label}</span><i aria-hidden="true">{selected?'✓':''}</i>
          </button>;
        })}
      </div>
      <button className="castle-norah" type="button" role="switch" aria-checked={norahOnly} onClick={()=>changeFilters({norahOnly:!norahOnly})}>
        <i aria-hidden="true">{norahOnly?'✓':''}</i>Norah joiners only
      </button>
    </div>
    <div className="castle-matches"><div><h3 aria-live="polite">{matches.length} matching {matches.length===1?'joiner':'joiners'}</h3>
      <p>{CASTLE_TROOPS.filter(([key])=>required.includes(key)).map(([,label])=>label).join(' + ')||'Any Helios troop'}</p></div>
      <button type="button" aria-label="Copy matching usernames" disabled={!matches.length} onClick={copy}><Icon type="copy" size={19}/></button>
    </div>
    <div className="castle-segments" role="group" aria-label="Availability filter">
      {['all','available','unavailable'].map(status=><button type="button" key={status} aria-pressed={filter===status}
        onClick={()=>{haptic();setOrder({});setFilter(status);}}>{status==='all'?'All':CASTLE_STATUS_LABELS[status]}</button>)}
    </div>
    {matches.length ? <ul className="castle-card castle-list">
      {matches.map(entry=><JoinerRow key={entry.player.id} entry={entry}
        status={optimistic[entry.player.id]?.status ?? castleMark(records,entry.player.id)?.status ?? 'unknown'}
        pending={Object.hasOwn(optimistic,entry.player.id)} canEdit={canEdit} onChange={changeStatus}/>)}
    </ul> : <p className="castle-card castle-empty">No joiners match these filters.</p>}
    <button type="button" className="castle-copy" disabled={!matches.length} onClick={copy}><Icon type="copy" size={17}/> Copy {matches.length} {matches.length===1?'username':'usernames'}</button>
    {copyFallback && <textarea aria-label="Matching usernames to copy" readOnly value={copyFallback} onFocus={event=>event.target.select()}/>}
    <small className="castle-note">Based on recorded troop tiers</small>
    <details className="castle-session"><summary>Battle availability</summary>
      <p>Availability is confirmed manually. Starting a new battle keeps the previous records and gives every joiner an Unknown status.</p>
      <button type="button" disabled={!canEdit||Object.keys(pending).length>0}
        onClick={()=>{haptic();void submit({type:'start',battle,operation:crypto.randomUUID()});}}>Start new battle</button>
      {!canEdit && <p>Connect to the shared workspace to edit availability.</p>}
    </details>
    {notice && <div className="castle-notice" role={notice.retry?'alert':'status'}>
      <span>{notice.message}</span>
      {notice.retry && <button type="button" onClick={()=>void submit(notice.operation,notice.previous)}>Retry</button>}
      {notice.undo && <button type="button" onClick={undo}>Undo</button>}
      <button type="button" aria-label="Dismiss availability message" onClick={()=>setNotice(null)}>×</button>
    </div>}
  </section>;
}
