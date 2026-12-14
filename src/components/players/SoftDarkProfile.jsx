import {EVENT_NAMES,formatPlannerPower} from '../../services/eventPlanner.js';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ALLIANCE_RANKS} from '../../utils/constants.js';
import {verifiedMembershipTime} from '../../services/rosterViewService.js';
import {providerField} from '../../services/gameLanguageService.js';
import {latestTroopPowers} from '../../services/rosterExportRows.js';
import {lastProfileLocation} from '../../services/profileLocation.js';
import {PlayerAvatar} from './PlayerAvatar.jsx';
import {CopyPlayerId} from './CopyPlayerId.jsx';
import {ProfileSection, ProfileRow} from './ProfileParts.jsx';
import {ProfileTroops} from './ProfileTroops.jsx';
import {MemberHeroGear,HeroGearRow,gearSubtitle} from './gear/MemberHeroGear.jsx';
import {activeStateId as gearStateId} from '../../services/stateWorkspaceService.js';
import {ProfileIdentity} from './ProfileIdentity.jsx';
import {ProfileJoiners} from './ProfileJoiners.jsx';
import {createContext as createAttendanceContext,useContext as useAttendanceContext} from 'react';
export const AttendanceExtension=createAttendanceContext(null);
function ExtraAttendance({id}){
 const render=useAttendanceContext(AttendanceExtension);
 return render?.(id)??null;
}
import {ProfileEventReliability} from './ProfileEventReliability.jsx';
import {ProfileTeamwork} from './ProfileTeamwork.jsx';
import {ProfileNotes} from './ProfilePlanning.jsx';
import {RecordedActivity} from './RecordedActivity.jsx';
import {PlayerHistorySection} from './PlayerHistorySection.jsx';
import {PlayerEquipmentSection} from './PlayerEquipmentSection.jsx';
import {PlayerRankingsSection} from './PlayerRankingsSection.jsx';
import './SoftDarkProfile.css';

const compact = new Intl.NumberFormat('en', {notation:'compact', maximumFractionDigits:1});
const whole = new Intl.NumberFormat('en', {maximumFractionDigits:0});
const shortDate = new Intl.DateTimeFormat('en-NZ', {day:'numeric', month:'short', timeZone:'UTC'});
const movementDate = new Intl.DateTimeFormat('en-NZ', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
const number = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
export function profileAge(raw, now = Date.now()) {
  const time = typeof raw === 'number' ? raw : Date.parse(raw || '');
  if (!Number.isFinite(time) || time <= 0 || time > now) return '';
  const seconds = Math.floor((now - time) / 1000);
  for (const [unit, duration] of [['day',86400], ['hour',3600], ['minute',60]]) {
    const count = Math.floor(seconds / duration);
    if (count) return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
  }
  return 'just now';
}

function Stats({items, events = false}) {
  return <div className={`soft-profile-stats${events ? ' event-stats' : ''}`}>
    {items.map(([label, raw, timestamp]) => {
      const value = number(raw);
      const rank = label === 'Lab rank';
      const formatter = rank || label === 'Lab score' ? whole : compact;
      return <div key={label}>
        <span>{label}</span>
        <strong data-missing={value === null || undefined} title={value === null ? undefined : String(value)}>
          {value === null ? 'Not recorded' : events ? formatPlannerPower(value,label==='Canyon Clash'?'canyon':'foundry') : (rank ? '#' : '') + formatter.format(value)}
        </strong>
        {events && value !== null && <small>{profileAge(timestamp) || 'Date not recorded'}</small>}
      </div>;
    })}
  </div>;
}

function eventPowers(player, events, talRecord) {
  const latest = latestTroopPowers(player, events);
  const savedTalPower = player.lastTalTroopPower ?? player.lastTALTroopPower;
  const savedTalTime = player.lastTalTroopPowerAt ?? player.lastTALTroopPowerAt;
  const planTalTime = talRecord?.troopPowerRecordedAt;
  const usePlan = number(talRecord?.troopPower) !== null && (number(savedTalPower) === null ||
    (Date.parse(planTalTime) || 0) > (Date.parse(savedTalTime) || 0));
  return [
    ['Foundry','foundry',player.lastFoundryTroopPower,player.lastFoundryTroopPowerAt],
    ['TAL','tal',usePlan ? talRecord.troopPower : savedTalPower,usePlan ? planTalTime : savedTalTime],
    ['Canyon Clash','canyon',player.lastCanyonClashTroopPower ?? player.lastCanyonTroopPower,player.lastCanyonClashTroopPowerAt ?? player.lastCanyonTroopPowerAt],
  ].map(([label, key, value, at]) => {
    const record = latest[key];
    const directTime = Date.parse(at || '');
    return record && (number(value) === null || !Number.isFinite(directTime) || record.time > directTime)
      ? [label, record.power, record.time] : [label, value, at];
  });
}

function Location({location}) {
  const [feedback,setFeedback] = useState('');
  const available = number(location?.x) !== null && number(location?.y) !== null;
  const coordinates = available ? `X: ${Number(location.x)} · Y: ${Number(location.y)}` : '';
  const age = profileAge(location?.observedAt);
  async function copy() {
    try {await navigator.clipboard.writeText(coordinates);setFeedback('Copied');}
    catch {setFeedback('Copy unavailable. Select the coordinates to copy.');}
  }
  return <ProfileSection title="Last known location">
    {available ? <div className="soft-profile-row"><div><strong>{coordinates}</strong><p className="soft-profile-muted">{age ? 'Seen ' + age : 'Observation time not recorded'}</p></div><button type="button" className="soft-profile-button" aria-label="Copy coordinates" onClick={copy}>Copy</button></div>
      : <p className="soft-profile-muted">Not recorded</p>}
    {feedback && <p className="soft-profile-muted" role="status">{feedback}</p>}
  </ProfileSection>;
}

function Movements({history = []}) {
  const moves = history.filter(move => move && move.from !== move.to)
    .sort((a,b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)).slice(0,4);
  return <ProfileSection title="Last 4 alliance movements">
    {moves.length ? moves.map((move,index) => {
      const date = new Date(move.at || NaN);
      const valid = Number.isFinite(date.getTime());
      return <div className="soft-profile-row soft-profile-divider" key={move.id || index}>
        <span>{move.from || 'No Alliance'} → {move.to || 'No Alliance'}</span>
        <time dateTime={valid ? date.toISOString() : undefined} title={valid ? movementDate.format(date) : undefined}>{valid ? shortDate.format(date) : 'Date not recorded'}</time>
      </div>;
    }) : <p className="soft-profile-muted">Not recorded</p>}
  </ProfileSection>;
}

function More({player,onSave,canFetchEquipment}) {
  const activity = providerField(player,'last_active_at');
  const ranks = {...player.providerRankings};
  const details = {...player.providerDetails?.ranks};
  delete ranks.labyrinth;
  delete details.labyrinth;
  delete details.labyrinth_rank;
  const readings=Object.values(player.plannerPowerReadings||{}).sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
  const utc=at=>Number.isFinite(Date.parse(at))?new Date(at).toISOString().slice(0,16).replace('T',' ')+' UTC':'Date not recorded';
  return <ProfileSection title="More">
    <details><summary>Power history</summary><PlayerHistorySection player={player}/>
      {readings.map((row,index)=><ProfileRow key={index} label={EVENT_NAMES[row.kind]+' · '+utc(row.at)} value={formatPlannerPower(row.value,row.kind)}/>)}
    </details>
    <details><summary>Kills &amp; activity</summary>
      <ProfileRow label="Kills" value={number(player.kills ?? player.providerStats?.kills)?.toLocaleString() ?? 'Not recorded'}/>
      {activity != null ? <RecordedActivity value={activity}/> : <ProfileRow label="Last known activity" value="Not recorded"/>}
    </details>
    <details><summary>Heroes &amp; gear</summary>
      {[
        ['Total hero power', player.totalHeroPower ?? player.heroesTotalPower ?? providerField(player,'heroes_total_power')],
        ['Total pet power', player.totalPetPower ?? providerField(player,'pet_total_power')],
        ['Total expert power', player.totalExpertPower ?? providerField(player,'expert_total_power')],
      ].map(([name,raw]) => <ProfileRow key={name} label={name} value={number(raw)?.toLocaleString() ?? 'Not recorded'}/>)}
      <fieldset disabled={!onSave}><PlayerEquipmentSection player={player} onSave={canFetchEquipment ? onSave : undefined}/></fieldset>
    </details>
    <details><summary>Other rankings</summary><PlayerRankingsSection player={{...player,providerRankings:ranks,providerDetails:{...player.providerDetails,ranks:details}}}/></details>
  </ProfileSection>;
}

const inspectorQuery='(min-width:1024px)';

export function SoftDarkProfile({player,onCheckState,stateCheck,onClose,adaptiveLayout=false,returnFocus,editIdentity=false,events = [],onSave,players,teamworkPreferences,onSaveTeamworkPreferences,canFetchEquipment=true,talRecord,onRememberOcrAlias}) {
  const [aliasDraft,setAliasDraft]=useState('');
  const [gearOpen,setGearOpen]=useState(false),gearRow=useRef(null);
  const [aliasBusy,setAliasBusy]=useState(false);
  const [editingAlias,setEditingAlias]=useState(null);
  async function saveSpelling(value,previous=null){
    if(aliasBusy)return;
    setAliasBusy(true);
    setAliasFeedback('');
    try{
      const result=await onRememberOcrAlias(player.id,value,previous);
      if(!result?.verified){setAliasFeedback(result?.error||'Spelling save could not be verified.');return;}
      setAliasDraft('');
      setEditingAlias(null);
      setAliasFeedback(value===null?'Spelling removed.':'Spelling saved.');
    }catch{setAliasFeedback('Unable to save spelling.');}
    finally{setAliasBusy(false);}
  }
  const [aliasFeedback,setAliasFeedback]=useState('');
  const panel = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [docked,setDocked] = useState(()=>adaptiveLayout&&window.matchMedia(inspectorQuery).matches);
  useLayoutEffect(()=>{
    if(!adaptiveLayout)return;
    const query=window.matchMedia(inspectorQuery);
    const update=()=>setDocked(query.matches);
    query.addEventListener('change',update);
    update();
    return ()=>query.removeEventListener('change',update);
  },[adaptiveLayout]);
  useLayoutEffect(()=>{
    const previous=returnFocus??document.activeElement;
    if(!panel.current.contains(document.activeElement))panel.current.focus({preventScroll:true});
    return ()=>{if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[returnFocus]);
  useEffect(() => {
    const sheet=panel.current;
    const previousOverflow=document.body.style.overflow;
    const viewport=window.visualViewport;
    function resizeSheet(){
      if(!viewport||viewport.scale!==1){
        sheet.style.removeProperty('--profile-visual-height');
        sheet.style.removeProperty('--profile-visual-offset');
        return;
      }
      sheet.style.setProperty('--profile-visual-height',viewport.height+'px');
      sheet.style.setProperty('--profile-visual-offset',Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+'px');
    }
    if(!docked){
      document.body.style.overflow='hidden';
      resizeSheet();
      viewport?.addEventListener('resize',resizeSheet);
      viewport?.addEventListener('scroll',resizeSheet);
    }
    function handleKey(event) {
      if(event.defaultPrevented)return;
      if(event.key==='Escape'){event.preventDefault();close.current();return;}
      if(docked||event.key!=='Tab')return;
      const controls=[...sheet.querySelectorAll('button,input,select,textarea,summary,a[href]')]
        .filter(el=>!el.matches(':disabled')&&el.getClientRects().length&&!el.closest('details:not([open]) :not(summary)'));
      const first=controls[0],last=controls.at(-1);
      if(event.shiftKey&&[first,sheet].includes(document.activeElement)){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    }
    const keyboardTarget=sheet;
    keyboardTarget.addEventListener('keydown',handleKey);
    return ()=>{
      keyboardTarget.removeEventListener('keydown',handleKey);
      if(!docked){
        document.body.style.overflow=previousOverflow;
        viewport?.removeEventListener('resize',resizeSheet);
        viewport?.removeEventListener('scroll',resizeSheet);
        sheet.style.removeProperty('--profile-visual-height');
        sheet.style.removeProperty('--profile-visual-offset');
      }
    };
  },[docked]);
  const name = player.username || player.alias || 'Unknown';
  const verified = profileAge(verifiedMembershipTime(player));
  const lab = player.providerRankings?.labyrinth;
  return <div className={docked?'soft-profile-inspector':'soft-profile-backdrop'} onClick={docked?undefined:onClose}>
    <section className="soft-profile" role={docked?'region':'dialog'} aria-modal={docked?undefined:true} aria-label={`Player profile: ${name}`} ref={panel} tabIndex={-1} onClick={event => event.stopPropagation()}>
      <header className="soft-profile-header">
        <PlayerAvatar player={player} size={37} color="#a7cdfa"/>
        <div className="soft-profile-name"><h2>{name}</h2><span>{player.membershipStatus==='transferred_out'?['Transferred out',player.transferDestinationState&&'State '+player.transferDestinationState,player.transferDestinationAlliance].filter(Boolean).join(' · '):[player.allianceTag || (verified ? 'No Alliance' : ''),player.furnaceLevel].filter(Boolean).join(' · ')}</span></div>
        <CopyPlayerId fid={player.fid} compact/>
        <button type="button" className="soft-profile-close" aria-label="Close profile" onClick={onClose}>×</button>
        <p className="soft-profile-muted">{verified ? 'Membership verified ' + verified : 'Membership not verified'}</p>
      </header>
      <div className="soft-profile-body">
        {gearOpen?<MemberHeroGear player={player} onSave={canFetchEquipment?onSave:undefined} onBack={()=>{setGearOpen(false);requestAnimationFrame(()=>gearRow.current?.querySelector('button')?.focus());}}/>:<>
        <ProfileTroops player={player} onSave={onSave} softDark tierAge={profileAge(player.troopTiersChangedAt)}/>
        <div ref={gearRow}><HeroGearRow onOpen={()=>setGearOpen(true)} subtitle={gearSubtitle((player.providerDetails&&String(player.providerDetails.stateId)===gearStateId()?player.providerDetails.heroes?.items?.length:0)||0,player.providerDetails?.cachedAt)}/></div>
        <ProfileSection title="Quick stats"><Stats items={[
          ['City power', player.power ?? player.cityPower ?? player.providerStats?.power],
          ['Lab score', lab?.score ?? player.providerDetails?.ranks?.labyrinth],
          ['Lab rank', lab?.rank ?? player.providerDetails?.ranks?.labyrinth_rank],
        ]}/></ProfileSection>
        <ProfileSection title="Last recorded event power"><Stats events items={eventPowers(player,events,talRecord)}/></ProfileSection>
        {onCheckState&&<ProfileSection title="State membership">
          <div className="soft-profile-row">
            <span role="status">{player.membershipStatus==='transferred_out'
              ? ['Transferred out',player.transferDestinationState].filter(Boolean).join(' · ')
              : stateCheck?.status==='verified'?'State '+stateCheck.state:'3573 roster'}</span>
            <button type="button" className="soft-profile-button" disabled={stateCheck?.status==='loading'} onClick={()=>onCheckState(player)}>{stateCheck?.status==='loading'?'Checking…':'Check state'}</button>
          </div>
          {stateCheck?.status==='error'&&<p role="alert">{stateCheck.message}</p>}
          {player.membershipStatus==='transferred_out'&&stateCheck?.state==='3573'&&<p role="status">Back in 3573. Restore this player from Transferred out.</p>}
        </ProfileSection>}
        <Location location={lastProfileLocation(player)}/>
        <ProfileSection title="Alliance rank">
          <div className="soft-profile-ranks">{ALLIANCE_RANKS.map(rank => <button key={rank} type="button" className="soft-profile-button" aria-pressed={player.allianceRank === rank} disabled={!onSave} onClick={() => onSave({...player,allianceRank:player.allianceRank === rank ? null : rank})}>{rank}</button>)}</div>
        </ProfileSection>
        <Movements history={player.allianceHistory}/>
        <ProfileIdentity player={player} onSave={onSave} softDark initiallyEditing={editIdentity}/>
        <details className="soft-profile-section">
          <summary>Data details</summary><details><summary>Remembered OCR spellings ({Array.isArray(player.ocrAliases)?player.ocrAliases.length:0})</summary>
          {onRememberOcrAlias && onSave && <>
            <form onSubmit={event=>{event.preventDefault();if(aliasDraft.trim())void saveSpelling(aliasDraft,editingAlias);}}>
              <label>{editingAlias?'Edit OCR spelling':'New OCR spelling'}<input value={aliasDraft} onChange={event=>setAliasDraft(event.target.value)} maxLength={128} disabled={aliasBusy}/></label>
              <button type="submit" className="soft-profile-button" disabled={aliasBusy||!aliasDraft.trim()}>{aliasBusy?'Saving…':editingAlias?'Save spelling':'Add spelling'}</button>
              {editingAlias&&<button type="button" className="soft-profile-button" disabled={aliasBusy} onClick={()=>{setEditingAlias(null);setAliasDraft('');}}>Cancel</button>}
            </form>
            {aliasFeedback && <p role="status">{aliasFeedback}</p>}
          </>}
          {(Array.isArray(player.ocrAliases)?player.ocrAliases:[]).map(alias=><div key={alias} className="soft-profile-row" style={{gap:8,flexWrap:'wrap'}}>
            <span style={{flex:1,overflowWrap:'anywhere'}}>{alias}</span>
            {onRememberOcrAlias&&onSave&&<button type="button" className="soft-profile-button" disabled={aliasBusy} aria-label={'Edit OCR spelling '+alias} onClick={()=>{setEditingAlias(alias);setAliasDraft(alias);setAliasFeedback('');}}>Edit</button>}
            <button type="button" className="soft-profile-button" disabled={!onSave||aliasBusy} aria-label={'Remove OCR spelling '+alias} onClick={()=>{
              if(!window.confirm('Remove remembered spelling '+alias+'?'))return;
              if(onRememberOcrAlias)void saveSpelling(null,alias);
              else onSave({...player,ocrAliases:player.ocrAliases.filter(value=>value!==alias)});
            }}>Remove</button>
          </div>)}
        </details></details>
        <ProfileJoiners player={player} onSave={onSave} softDark/>
        <ProfileTeamwork player={player} players={players} preferences={teamworkPreferences} onSavePreferences={onSaveTeamworkPreferences} softDark/>
        <ExtraAttendance id={player.id}/>
        <ProfileEventReliability key={player.id} records={player.plannerAttendance}/>
        <ProfileNotes player={player} onSave={onSave} softDark/>
        <More player={player} onSave={onSave} canFetchEquipment={canFetchEquipment}/>
        </>}
      </div>
    </section>
  </div>;
}
