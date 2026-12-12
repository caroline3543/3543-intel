import {useLocalScope} from '../localStateScope.js';
import {PlannerChoice,PlannerCopyText,PlannerSelectionCount} from '../planner/PlannerControls.jsx';
import {copyPlannerText} from '../planner/copyPlannerText.js';
import {guardedUndoChanges} from '../guardedUndo.js';
import {CastleRallyTeams} from './CastleRallyTeams.jsx';
import {indexLeadershipEvents} from '../../../src/services/eventLeadership.js';
import {memo,useEffect,useMemo,useRef,useState} from 'react';
import {PlayerIdentityAvatar,PlayerIdentityName} from '../../../src/components/players/PlayerIdentity.jsx';
import {state3573AllianceTags} from '../../../src/services/state3573Alliances.js';
import {CASTLE_TROOPS,CASTLE_STATUS_LABELS,castleReadiness,changeCastleReadiness,validCastleWindow,castleCopy,castleMark,castleMatches,castleMember,castleName,castlePool,castleRecords,nextCastleStatus} from '../../../src/services/castleJoiners.js';
import './castleJoinerFinder.css';

const settingsKey = 'caroline3573-castle-finder';
const paths = {
  infantry:'M12 3c2.4 2 5.3 3.5 8 4v5c0 4.5-4.3 8-8 9-3.7-1-8-4.5-8-9V7c2.7-.5 5.6-2 8-4Z',
  lancer:'m3 3 4 .7 13.2 13.2-2.8 2.8L4.2 6.5 3 3Zm-1 18 5.4-5.4m7 2.3 4.6-4.6M14 8l4.3-4.3L22 3l-.7 3.7-4.4 4.4M5.1 13l5 5m8 1 3 3',
  marksman:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 3v4m9 5h-4m-5 9v-4m-9-5h4',
  copy:'M8 6V5c0-1.7 1.3-3 3-3h7c1.7 0 3 1.3 3 3v8c0 1.7-1.3 3-3 3h-1M3 9c0-1.7 1.3-3 3-3h8c1.7 0 3 1.3 3 3v9c0 1.7-1.3 3-3 3H6c-1.7 0-3-1.3-3-3V9Z',
  unknown:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  available:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l3 3 5-6',
  unavailable:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9l6 6m0-6-6 6',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l-3 2',
  voice:'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1Zm16 0h-3v6h2a1 1 0 0 0 1-1Z',
  filters:'M3 6h8m4 0h6M3 12h3m4 0h11M3 18h12m4 0h2M11 4v4m-5 2v4m9 2v4',
  down:'m6 9 6 6 6-6',
};

function Icon({type,size=18}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[type]}/></svg>;
}

function readSettings(prefix='') {
  try {return JSON.parse(localStorage.getItem(prefix+settingsKey)) || {};} catch {return {};}
}


const extraFilters = [
  ['fullBattle','Full battle only'], ['partial','Partial availability'], ['unknown','Unknown availability'],
];
const bulkActions = [
  ['Mark available',{status:'available'}], ['Confirm full battle',{fullBattle:true}], ['Confirm voice',{voice:'confirmed'}],
  ['Mark unavailable',{status:'unavailable'}], ['Reset to Unknown',{status:'unknown'}],
  ['Remove full-battle confirmation',{fullBattle:false}], ['Remove voice confirmation',{voice:'unknown'}],
];

function ContextDialog({title,onClose,children}) {
  const ref = useRef(null);
  useEffect(()=>{
    const opener = document.activeElement;
    const dialog = ref.current;
    dialog.showModal();
    return ()=>{
      if (dialog.open) dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  },[]);
  return <dialog ref={ref} className="castle-dialog" aria-label={title} onClose={onClose}>
    <header><h3>{title}</h3><button type="button" onClick={()=>ref.current.close()} aria-label="Close">×</button></header>
    {children}
  </dialog>;
}

function ReadinessDetails({player,mark,canEdit,onSave,onClose}) {
  const [start,setStart] = useState(mark.window?.start ?? '');
  const [end,setEnd] = useState(mark.window?.end ?? '');
  const [voice,setVoice] = useState(mark.voice);
  const window = start || end ? {start,end} : null;
  return <ContextDialog title={castleName(player)+' readiness'} onClose={onClose}>
    <form onSubmit={event=>{
      event.preventDefault();
      const change = voice===mark.voice ? {} : {voice};
      if (start !== (mark.window?.start ?? '') || end !== (mark.window?.end ?? '')) change.window=window;
      onSave(change);
    }}>
      <fieldset disabled={!canEdit}>
        <legend>Partial availability (UTC)</legend>
        <div className="castle-times">
          <label>From <input type="time" value={start} onChange={event=>setStart(event.target.value)}/></label>
          <label>Until <input type="time" value={end} onChange={event=>setEnd(event.target.value)}/></label>
        </div>
        <button type="button" onClick={()=>{setStart('');setEnd('');}}>Clear window</button>
        <label>Voice chat <select value={voice} onChange={event=>setVoice(event.target.value)}>
          <option value="unknown">Unconfirmed</option><option value="confirmed">Confirmed</option>
          <option value="declined">Will not join</option>
        </select></label>
        <p>Voice chat is confirmed manually.</p>
        <button disabled={Boolean(window && !validCastleWindow(window))}>Save readiness</button>
      </fieldset>
    </form>
  </ContextDialog>;
}

const JoinerRow = memo(function JoinerRow({entry,record,canEdit,selecting,selected,onChange,onSelect,onDetail}) {
  const {player,troops,norah} = entry;
  const name = castleName(player);
  const {status,fullBattle,voice,window} = castleReadiness(record);
  return <li className="castle-joiner" data-player={player.id} data-selected={selected}>
    {selecting && <label className="castle-select-player">
      <input type="checkbox" aria-label={'Select '+name} checked={selected} onChange={()=>onSelect(player.id)}/>
    </label>}
    <div className="castle-avatar" aria-hidden="true"><PlayerIdentityAvatar player={player} variant="battle"/></div>
    <button type="button" className="castle-identity" aria-label={name+' readiness details'} aria-haspopup="dialog" onClick={()=>onDetail(player.id)}>
      <PlayerIdentityName player={player} name={name}/>{' '}<span>{player.allianceTag}</span>
      {norah && <small data-norah="true">Norah joiner</small>}
      {window && <small>Partial · {window.start}–{window.end} UTC</small>}
    </button>
    <div className="castle-troop-icons" role="group" aria-label="Recorded Helios troops">
      {CASTLE_TROOPS.map(([key,label],index)=><span key={key} role="img" data-helios={troops[index]}
        title={label+': '+(player.troops?.[key] || 'Unknown')} aria-label={label+': '+(player.troops?.[key] || 'Unknown')}>
        <Icon type={key} size={17}/>
      </span>)}
    </div>
    <div className="castle-row-actions">
      <button type="button" data-status={status} disabled={!canEdit||selecting} aria-label={name+' availability: '+CASTLE_STATUS_LABELS[status]}
        onClick={()=>onChange(player.id,{status:nextCastleStatus(status)})}><Icon type={status} size={14}/>{CASTLE_STATUS_LABELS[status]}</button>
      <button type="button" aria-pressed={fullBattle} disabled={!canEdit||selecting} aria-label={name+' full battle'}
        onClick={()=>onChange(player.id,{fullBattle:!fullBattle})}><Icon type="clock" size={15}/>Full battle</button>
      <button type="button" aria-pressed={voice==='confirmed'} disabled={!canEdit||selecting}
        aria-label={name+' voice chat'+(voice==='declined'?': will not join':'')}
        onClick={()=>onChange(player.id,{voice:voice==='confirmed'?'unknown':'confirmed'})}>
        <Icon type={voice==='declined'?'unavailable':'voice'} size={15}/>{voice==='declined'?'No voice':'Voice'}
      </button>
    </div>
  </li>;
});

export function CastleJoinerFinder({players,sync,initialAlliance,canEdit,haptic,workspace}) {
  const alliances = useMemo(()=>workspace?.localState?[...new Set(players.filter(castleMember).map(p=>p.allianceTag).filter(Boolean))]:state3573AllianceTags(players.filter(castleMember)),[players,workspace?.localState]);
  const [view,setView] = useState('Joiners');
  const attendance=useMemo(()=>view==='Rally teams'?indexLeadershipEvents(workspace).filter(event=>event.start<=Date.now()):[],[view,workspace]);
  const localScope=useLocalScope();
  const [settings,setSettings] = useState(()=>readSettings(localScope));
  const fallback = alliances.includes(initialAlliance) ? initialAlliance : alliances.find(tag=>players.some(p=>p.allianceTag===tag&&castleMember(p))) || alliances[0];
  const savedAlliances = Array.isArray(settings.alliances) ? settings.alliances.filter(tag=>alliances.includes(tag)) : [];
  const scope = settings.alliance === '' ? alliances : savedAlliances.length ? savedAlliances : [alliances.includes(settings.alliance)?settings.alliance:fallback];
  const required = Array.isArray(settings.required) ? settings.required.filter(key=>CASTLE_TROOPS.some(([type])=>type===key)) : [];
  const norahOnly = settings.norahOnly === true;
  const [filter,setFilter] = useState('all');
  const [filters,setFilters] = useState({});
  const [panel,setPanel] = useState(null);
  const [allianceDraft,setAllianceDraft] = useState([]);
  const [selection,setSelection] = useState(null);
  const [order,setOrder] = useState({});
  const [undo,setUndo] = useState(null);
  const [message,setMessage] = useState('');
  const [copyFallback,setCopyFallback] = useState('');
  const [dismissed,setDismissed] = useState(false);
  const battle = sync.current.active;
  const records = castleRecords(sync.current);
  const {counts,entries} = useMemo(()=>castlePool(players,scope),[players,JSON.stringify(scope)]);
  const {matches,languages,fullCount,voiceCount} = useMemo(()=>{
    const matches = castleMatches(entries,required,norahOnly,filter,records,sync.optimistic,order,filters);
    const languages = [...new Set(entries.flatMap(({player})=>player.languages ?? []))].sort();
    let fullCount=0,voiceCount=0;
    for (const {player} of entries) {
      const mark = sync.optimistic[player.id] ?? castleMark(records,player.id);
      if (mark?.fullBattle) fullCount++;
      if (mark?.voice==='confirmed') voiceCount++;
    }
    return {matches,languages,fullCount,voiceCount};
  },[entries,settings.required,norahOnly,filter,records,sync.optimistic,order,filters]);
  const visibleIds = useMemo(()=>new Set(matches.map(({player})=>player.id)),[matches]);
  const selected = new Set(selection ? [...selection].filter(id=>visibleIds.has(id)) : []);
  const detailsPlayer = typeof panel==='object' && panel?.player ? entries.find(({player})=>player.id===panel.player)?.player : null;
  const activeFilters = Object.values(filters).filter(Boolean).length;
  const editable = canEdit && !sync.starting;

  useEffect(()=>{
    try {localStorage.setItem(localScope+settingsKey,JSON.stringify(settings));} catch {/* Filter preferences are optional. */}
  },[settings]);
  useEffect(()=>{setOrder({});setSelection(null);setUndo(null);setPanel(null);setMessage('');},[battle]);

  useEffect(()=>{
    setSelection(previous=>previous && [...previous].some(id=>!visibleIds.has(id))
      ? new Set([...previous].filter(id=>visibleIds.has(id))) : previous);
  },[visibleIds]);

  function resetView() {
    haptic();
    setOrder({});
    setCopyFallback('');
    setSelection(previous=>previous ? new Set() : null);
  }

  function changeFilters(patch) {
    resetView();
    setSettings(previous=>({...previous,...patch}));
  }

  function changeExtras(patch) {
    resetView();
    setFilters(previous=>({...previous,...patch}));
  }

  function submit(ids,change,detailRecord) {
    if (!editable || !ids.length || !Object.keys(change).length) return;
    const operation = crypto.randomUUID();
    const previous = ids.map(player=>{
      const mark=detailRecord !== undefined ? detailRecord : sync.optimistic[player] ?? castleMark(records,player);
      return {player,expected:mark?.operation ?? null,...castleReadiness(mark)};
    });
    const changes = previous.map(({player,expected,...mark})=>({player,expected,...changeCastleReadiness(mark,change)}));
    haptic();
    setOrder(values=>({...Object.fromEntries(previous.map(({player,status})=>[player,status])),...values}));
    setDismissed(false);
    sync.enqueue({type:'batch',battle,operation,changes});
    setUndo({battle,changes:previous.map(mark=>({...mark,expected:operation}))});
    setMessage(ids.length===1 ? 'Readiness updated.' : 'Readiness updated for '+ids.length+' players.');
  }

  function undoChange() {
    if (!editable || undo?.battle!==battle) return;
    const changes=guardedUndoChanges(undo,battle,player=>(sync.optimistic[player]??castleMark(records,player))?.operation??null);
    setUndo(null);
    if(!changes){
      setMessage('Readiness changed since your edit. Check the latest list before trying again.');
      return;
    }
    haptic();
    sync.enqueue({type:'batch',battle,operation:crypto.randomUUID(),changes});
    setMessage('Undo requested.');
  }

  const latest = useRef(null);
  latest.current = {submit,records,optimistic:sync.optimistic};
  const onChange = useRef((id,change)=>latest.current.submit([id],change)).current;
  const onDetail = useRef(id=>setPanel({player:id,record:latest.current.optimistic[id] ?? castleMark(latest.current.records,id)})).current;
  const onSelect = useRef(id=>setSelection(previous=>{
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  })).current;

  async function copy() {
    haptic();
    setDismissed(false);
    const output = castleCopy(matches,scope.length===1?scope[0]:'');
    const copied=await copyPlannerText(output);
    setCopyFallback(copied?'':output);
    setMessage(copied?matches.length+' usernames copied.':'Select the usernames to copy.');
  }

  return <section className="castle-finder" aria-label="Castle Battle Joiner Finder">
    <button type="button" className="castle-alliance" aria-label={'Alliance: '+(settings.alliance===''?'All alliances':scope.join(', '))}
      aria-haspopup="dialog" onClick={()=>{setAllianceDraft(scope);setPanel('alliance');}}>
      <span>{settings.alliance===''?'All alliances':scope.join(', ')}</span><Icon type="down" size={15}/>
    </button>
    <div className="castle-segments rally-navigation" role="group" aria-label="Castle Battle view">
      {['Joiners','Rally teams'].map(tab=><PlannerChoice key={tab} selected={tab===view} onClick={()=>{
        haptic();setPanel(null);setView(tab);
      }}>{tab}</PlannerChoice>)}
    </div>
    {view==='Rally teams' && <CastleRallyTeams key={battle} players={players} alliances={alliances} sync={sync} canEdit={canEdit}
      haptic={haptic} attendance={attendance} Dialog={ContextDialog}/>}
    {view==='Joiners' && <>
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
      <div className="castle-match-actions">
        <button type="button" aria-label={'More filters'+(activeFilters?' ('+activeFilters+' active)':'')} aria-haspopup="dialog"
          data-active={Boolean(activeFilters)} onClick={()=>setPanel('filters')}><Icon type="filters" size={19}/></button>
        <button type="button" aria-label="Copy matching usernames" disabled={!matches.length} onClick={copy}><Icon type="copy" size={19}/></button>
      </div>
    </div>
    <div className="castle-segments" role="group" aria-label="Availability filter">
      {['all','available','unavailable'].map(status=><button type="button" key={status} aria-pressed={filter===status}
        onClick={()=>{resetView();setFilter(status);}}>{status==='all'?'All':CASTLE_STATUS_LABELS[status]}</button>)}
    </div>
    <div className="castle-readiness-summary">
      <div role="group" aria-label="Readiness of all Helios joiners in selected alliances">
        <button type="button" aria-pressed={Boolean(filters.fullBattle)} onClick={()=>changeExtras({fullBattle:!filters.fullBattle})}>{fullCount} full battle</button>
        <span aria-hidden="true"> · </span>
        <button type="button" aria-pressed={filters.voice==='confirmed'} onClick={()=>changeExtras({voice:filters.voice==='confirmed'?'':'confirmed'})}>{voiceCount} voice chat</button>
      </div>
      {canEdit && <button type="button" onClick={()=>setSelection(selection ? null : new Set())}>{selection?'Exit selection':'Select'}</button>}
    </div>
    {selection && <div className="castle-selection">
      <PlannerSelectionCount count={selected.size}/>
      <button type="button" onClick={()=>setSelection(new Set(matches.map(({player})=>player.id)))}>Select all visible</button>
      <button type="button" onClick={()=>setSelection(new Set())}>Deselect all</button>
    </div>}
    {matches.length ? <ul className="castle-card castle-list">
      {matches.map(entry=><JoinerRow key={entry.player.id} entry={entry}
        record={sync.optimistic[entry.player.id] ?? castleMark(records,entry.player.id)}
        selecting={Boolean(selection)} selected={selected.has(entry.player.id)} canEdit={editable}
        onChange={onChange} onSelect={onSelect} onDetail={onDetail}/>)}
    </ul> : <p className="castle-card castle-empty">No joiners match these filters.</p>}
    <button type="button" className="castle-copy" disabled={!matches.length} onClick={copy}><Icon type="copy" size={17}/> Copy {matches.length} {matches.length===1?'username':'usernames'}</button>
    <PlannerCopyText label="Matching usernames to copy" value={copyFallback}/>
    <small className="castle-note">Based on recorded troop tiers</small>
    <details className="castle-session"><summary>Battle availability</summary>
      <p>Starting a new battle keeps previous records and clears readiness for the new battle.</p>
      <button type="button" disabled={!editable||sync.pending} onClick={()=>setPanel('start')}>Start new battle</button>
      {!canEdit && <p>Connect to the shared workspace to edit readiness.</p>}
    </details>
    {(selection || sync.pending || (!dismissed && (sync.status || sync.notice || message || undo))) && <div className="castle-dock">
      {(sync.pending || (!dismissed && (sync.status || sync.notice || message || undo))) && <div className="castle-save">
        <span role="status">{sync.notice || [message,sync.status].filter(Boolean).join(' · ')}</span>
        {sync.waiting && sync.pending && <button type="button" onClick={sync.retry}>Retry</button>}
        {undo?.battle===battle && !sync.notice && <button type="button" disabled={!editable} onClick={undoChange}>Undo</button>}
        {!sync.pending && <button type="button" aria-label="Dismiss readiness message" onClick={()=>setDismissed(true)}>×</button>}
      </div>}
      {selection && <div className="castle-bulk" aria-label="Bulk readiness actions">
        {bulkActions.slice(0,3).map(([label,change])=><button type="button" key={label} disabled={!editable||!selected.size} onClick={()=>submit([...selected],change)}>{label}</button>)}
        <button type="button" disabled={!editable||!selected.size} aria-haspopup="dialog" aria-label="More bulk actions" onClick={()=>setPanel('bulk')}>More</button>
      </div>}
    </div>}
    {panel==='filters' && <ContextDialog title="Joiner filters" onClose={()=>setPanel(null)}>
      <label>Search players <input type="search" value={filters.search ?? ''} onChange={event=>changeExtras({search:event.target.value})}/></label>
      <div className="castle-options">{extraFilters.map(([name,label])=><label key={name}>
        <input type="checkbox" checked={Boolean(filters[name])} onChange={event=>changeExtras({[name]:event.target.checked})}/>{label}
      </label>)}</div>
      <label>Voice chat <select value={filters.voice ?? ''} onChange={event=>changeExtras({voice:event.target.value})}>
        <option value="">Any</option><option value="confirmed">Confirmed</option><option value="unconfirmed">Unconfirmed</option>
      </select></label>
      <label>Language <select value={filters.language ?? ''} onChange={event=>changeExtras({language:event.target.value})}>
        <option value="">Any</option>{languages.map(language=><option key={language}>{language}</option>)}
      </select></label>
      <footer><button type="button" onClick={()=>{resetView();setFilters({});}}>Reset filters</button><button type="button" onClick={()=>setPanel(null)}>Done</button></footer>
    </ContextDialog>}
    {panel==='bulk' && <ContextDialog title="Bulk readiness" onClose={()=>setPanel(null)}>
      <div className="castle-options">{bulkActions.slice(3).map(([label,change])=><button type="button" key={label} disabled={!editable||!selected.size}
        onClick={()=>{submit([...selected],change);setPanel(null);}}>{label}</button>)}</div>
    </ContextDialog>}
    {panel==='start' && <ContextDialog title="Start new Castle Battle?" onClose={()=>setPanel(null)}>
      <p>Every player starts with Unknown availability and unconfirmed voice chat.</p>
      <button type="button" disabled={!editable||sync.pending} onClick={()=>{
        haptic();setDismissed(false);sync.enqueue({type:'start',battle,operation:crypto.randomUUID()});setPanel(null);
      }}>Start battle</button>
    </ContextDialog>}
    {detailsPlayer && <ReadinessDetails player={detailsPlayer}
      mark={castleReadiness(panel.record)}
      canEdit={editable&&!selection} onClose={()=>setPanel(null)}
      onSave={change=>{submit([detailsPlayer.id],change,panel.record);setPanel(null);}}/>}
    </>}
    {panel==='alliance' && <ContextDialog title="Alliances" onClose={()=>setPanel(null)}>
      <button type="button" onClick={()=>setAllianceDraft(alliances)}>Select all</button>
      <div className="castle-options">{alliances.map(tag=><label key={tag}>
        <input type="checkbox" checked={allianceDraft.includes(tag)} onChange={event=>setAllianceDraft(draft=>event.target.checked?[...draft,tag]:draft.filter(value=>value!==tag))}/>{tag}
      </label>)}</div>
      <button type="button" disabled={!allianceDraft.length} onClick={()=>{
        changeFilters({alliance:allianceDraft.length===alliances.length?'':null,alliances:alliances.filter(tag=>allianceDraft.includes(tag))});
        setPanel(null);
      }}>Done</button>
    </ContextDialog>}
  </section>;
}
