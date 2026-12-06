import {PlannerCopyText,PlannerHeading} from '../planner/PlannerControls.jsx';
import {copyPlannerText} from '../planner/copyPlannerText.js';
import {useMemo,useState} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {CASTLE_TROOPS,castleMatches,castleMember,castleName,castleNorah,castleReadiness,castleRecords,castleTroops} from '../../../src/services/castleJoiners.js';
import {allocateRallies,copyRallyTeam,moveRallyPlayer,primaryAssignments,rallyPlan,rallyReserves,RALLY_COLORS} from '../../../src/services/castleRally.js';
import {combatantAttendance} from '../../../src/services/attendanceHistory.js';

const priorities=['Reliability first','Coordination first','Strongest first','Balanced teams'];
const colors=['#6caafa','#7ccea2','#ec9abd','#f4c472','#bc9de8','#eb9d74'];
const byName=(a,b)=>castleName(a).localeCompare(castleName(b));

export function CastleRallyTeams({players,alliances,sync,canEdit,haptic,attendance,Dialog}) {
  const battle=sync.current.active;
  const saved=sync.current.battles[battle];
  const plan=sync.pendingRally?.plan??rallyPlan(sync.current);
  const records=useMemo(()=>({...castleRecords(sync.current),...sync.optimistic}),[sync.current,sync.optimistic]);
  const roster=useMemo(()=>new Map(players.map(player=>[player.id,player])),[players]);
  const eligible=useMemo(()=>players.filter(castleMember).sort(byName),[players]);
  const assignments=primaryAssignments(plan);
  const backups=new Map();
  for(const team of plan.teams)if(team.backup)backups.set(team.backup,[...(backups.get(team.backup)??[]),team.name]);
  const reserves=rallyReserves(plan,eligible,records);
  const [open,setOpen]=useState([]);
  const [panel,setPanel]=useState(null);
  const [message,setMessage]=useState('');
  const [clipboard,setClipboard]=useState('');
  const [reserveOpen,setReserveOpen]=useState(false);
  const [reserveSearch,setReserveSearch]=useState('');
  const [reserveFilter,setReserveFilter]=useState('');
  const editable=canEdit&&!sync.starting;
  const name=id=>roster.has(id)?castleName(roster.get(id)):id;
  const current=plan.teams.find(team=>team.id===panel?.team);
  const reliability=useMemo(()=>{
    const history=new Map();
    for(const event of attendance??[]) for(const row of event.rows??[]){
      if(!history.has(row.id))history.set(row.id,[]);
      history.get(row.id).push(row.record);
    }
    return new Map([...history].flatMap(([id,rows])=>{
      const result=combatantAttendance(rows);
      return result.sample?[[id,result.rate]]:[];
    }));
  },[attendance]);
  const transfers=plan.teams.flatMap(team=>[team.leader,team.backup,...team.joiners.map(row=>row.id)].filter(id=>roster.get(id)?.allianceTag&&roster.get(id).allianceTag!==team.alliance).map(id=>name(id)+' ['+roster.get(id).allianceTag+' → '+team.alliance+']'));
  function save(next){
    if(!editable||next===plan)return;
    haptic();
    sync.enqueue({type:'rally',battle,operation:crypto.randomUUID(),expected:sync.pendingRally?.operation??saved?.rallyOperation??null,plan:next});
  }
  function update(team){save({...plan,teams:plan.teams.map(item=>item.id===team.id?team:item)});}
  function create(draft){
    const team={...draft,id:crypto.randomUUID()};
    save({...plan,teams:[...plan.teams,team]});
    setOpen(values=>[...values,team.id]);
    setPanel(null);
  }
  function defaults(){
    return {name:'Team '+(plan.teams.length+1),color:RALLY_COLORS[plan.teams.length%RALLY_COLORS.length],alliance:alliances[0]??'',
      leader:'',backup:'',locked:false,leaderLocked:false,objective:'',notes:'',slots:6,joiners:[]};
  }
  async function copy(value){
    haptic();
    const copied=await copyPlannerText(value);
    setClipboard(copied?'':value);
    setMessage(copied?'Copied.':'Select the text below to copy.');
  }
  function choose(team,id,role){
    if(role==='backup'){update({...team,backup:id});setPanel(null);return;}
    const from=assignments.get(id);
    if(from&&(from.team.id!==team.id||from.role!==role)){
      setPanel({kind:'move',team:team.id,id,role,from:from.team.id,fromRole:from.role});return;
    }
    save(moveRallyPlayer(plan,id,team.id,role));setPanel(null);
  }
  function reorder(team,from,to){
    if(!editable||team.locked||to<0||to>=team.joiners.length||from===to)return;
    const joiners=[...team.joiners];
    if(joiners.slice(Math.min(from,to),Math.max(from,to)+1).some(row=>row.locked))return;
    const [row]=joiners.splice(from,1);
    joiners.splice(to,0,row);
    update({...team,joiners});
  }
  function identity(id,team){
    const player=roster.get(id);
    const mark=castleReadiness(records[id]);
    const warnings=[mark.status==='unavailable'?'Unavailable':mark.status==='unknown'?'Availability unknown':'',
      mark.window?'Partial · '+mark.window.start+'–'+mark.window.end+' UTC':'',
      player?.allianceTag&&player.allianceTag!==team.alliance?'Transfer to '+team.alliance:'',!castleMember(player)?'Review roster membership':'',
      backups.get(id)?.filter(label=>label!==team.name).length?'Backup for '+backups.get(id).filter(label=>label!==team.name).join(', '):''].filter(Boolean);
    return <div className="rally-person">{player&&<div className="castle-avatar" aria-hidden="true"><PlayerAvatar player={player} size={30}/></div>}<div>
      <strong>{name(id)}</strong> {player?.allianceTag}<small>{[player&&castleNorah(player)?'Norah':null,
      player?castleTroops(player).map((yes,index)=>yes?['Inf','Lan','Mark'][index]:null).filter(Boolean).join('/'):'',mark.fullBattle?'Full battle':null,
      mark.voice==='confirmed'?'Voice':mark.voice==='declined'?'No voice':null].filter(Boolean).join(' · ')}</small>
      {warnings.length>0&&<small className="rally-warning">{warnings.join(' · ')}</small>}</div></div>;
  }

  return <section className="rally-workspace" aria-label="Rally Team Builder">
    <PlannerHeading className="rally-heading" title="Rally teams" subtitle={plan.teams.length+' teams · '+reserves.length+' available reserves'}>
      <button type="button" disabled={!editable||plan.teams.length>=40} onClick={()=>setPanel({kind:'settings'})}>New team</button>
    </PlannerHeading>
    <div className="rally-actions">
      <button type="button" disabled={!plan.teams.length} onClick={()=>copy(plan.teams.map(team=>copyRallyTeam(team,roster)).join('\n\n'))}>Copy all teams</button>
      <button type="button" disabled={!plan.teams.length} aria-haspopup="dialog" onClick={()=>setPanel({kind:'actions'})}>More rally actions</button>
    </div>
    {plan.teams.map(team=>{
      const expanded=open.includes(team.id);
      const teamEditable=editable&&!team.locked;
      const ids=[team.leader,...team.joiners.map(row=>row.id)].filter(Boolean);
      return <article className="castle-card rally-card" key={team.id} style={{'--rally-color':colors[RALLY_COLORS.indexOf(team.color)]}}>
        <button className="rally-card-toggle" type="button" aria-expanded={expanded} onClick={()=>setOpen(values=>expanded?values.filter(id=>id!==team.id):[...values,team.id])}>
          <span><strong>{team.name}</strong> · {team.alliance}<small>{team.leader?name(team.leader):'Leader needed'} · {team.joiners.length} filled · {team.slots-team.joiners.length} vacant{team.locked?' · Locked':''}</small></span><span aria-hidden="true">{expanded?'⌃':'⌄'}</span>
        </button>
        {expanded&&<div className="rally-expanded">
          {team.leader&&<div><small>Primary leader{team.leaderLocked?' · Locked':''}</small>{identity(team.leader,team)}</div>}
          {team.backup&&<div><small>Backup leader</small>{identity(team.backup,team)}</div>}
          <small>{ids.filter(id=>records[id]?.fullBattle).length} full battle · {ids.filter(id=>records[id]?.voice==='confirmed').length} voice · {team.joiners.filter(({id})=>castleNorah(roster.get(id)??{})).length} Norah</small>
          {team.joiners.map(({id,locked},index)=><div className="rally-joiner" key={id} draggable={teamEditable&&!locked}
            onDragStart={event=>{event.dataTransfer.setData('text/x-castle-rally',team.id+':'+index);}}
            onDragOver={event=>{if(event.dataTransfer.types.includes('text/x-castle-rally'))event.preventDefault();}}
            onDrop={event=>{
              event.preventDefault();
              const [source,position]=event.dataTransfer.getData('text/x-castle-rally').split(':');
              if(source===team.id&&/^\d+$/.test(position))reorder(team,Number(position),index);
            }}>
            {identity(id,team)}
            <button type="button" disabled={!teamEditable} aria-label={'Manage '+name(id)} onClick={()=>setPanel({kind:'joiner',team:team.id,id})}>{locked?'Locked':'⋯'}</button>
          </div>)}
          <div className="rally-actions">
            <button type="button" disabled={!teamEditable||team.joiners.length>=team.slots} onClick={()=>setPanel({kind:'pick',team:team.id,role:'joiner'})}>Add joiner</button>
            <button type="button" disabled={!editable} onClick={()=>setPanel({kind:'settings',team:team.id})}>Team settings</button>
            <button type="button" onClick={()=>copy(copyRallyTeam(team,roster))}>Copy team</button>
          </div>
        </div>}
      </article>;
    })}
    <details className="castle-card rally-card rally-reserves" onToggle={event=>{if(event.target===event.currentTarget)setReserveOpen(event.currentTarget.open);}}>
      <summary>Reserve pool · {reserves.length} available</summary>
      {reserveOpen&&<>
      <label>Search reserves <input type="search" value={reserveSearch} onChange={e=>setReserveSearch(e.target.value)}/></label>
      <label>Reserve filter <select value={reserveFilter} onChange={event=>setReserveFilter(event.target.value)}>
        <option value="">All available</option><option value="full">Full battle</option><option value="voice">Voice confirmed</option><option value="norah">Norah joiners</option>
      </select></label>
      <button type="button" disabled={!reserves.length} onClick={()=>copy(reserves.map(player=>castleName(player)+' ['+player.allianceTag+']').join('\n'))}>Copy reserves</button>
      {reserves.filter(player=>(!reserveFilter||(reserveFilter==='norah'?castleNorah(player):reserveFilter==='voice'?records[player.id]?.voice==='confirmed':records[player.id]?.fullBattle))&&[castleName(player),player.allianceTag,...(player.languages??[])].some(value=>value.toLowerCase().includes(reserveSearch.toLowerCase()))).map(player=><div className="rally-joiner" key={player.id}>
        <span>{castleName(player)} · {player.allianceTag}{backups.has(player.id)&&<small>Backup for {backups.get(player.id).join(', ')}</small>}</span>
        <button type="button" disabled={!editable} onClick={()=>setPanel({kind:'reserve',id:player.id})}>Manage</button>
      </div>)}
      {plan.excluded.length>0&&<details><summary>Excluded · {plan.excluded.length}</summary>{plan.excluded.map(id=><button type="button" key={id} disabled={!editable} onClick={()=>save({...plan,excluded:plan.excluded.filter(item=>item!==id)})}>Restore {name(id)}</button>)}</details>}
      </>}
    </details>
    <p role="status">{[sync.notice||sync.status,message].filter(Boolean).join(' · ')}</p>
    {sync.pending&&sync.waiting&&<button type="button" onClick={sync.retry}>Retry</button>}
    <PlannerCopyText label="Rally text to copy" value={clipboard}/>
    {panel?.kind==='settings'&&<Dialog title={current?'Team settings':'New team'} onClose={()=>setPanel(null)}>
      <TeamSettings team={current??defaults()} alliances={alliances} onSave={draft=>{if(current){update(draft);setPanel(null);}else create(draft);}}/>
      {current&&<div className="rally-actions">
        <button type="button" onClick={()=>{update({...current,locked:!current.locked});setPanel(null);}}>{current.locked?'Unlock team':'Lock team'}</button>
        <button type="button" disabled={current.locked||current.leaderLocked} onClick={()=>setPanel({kind:'pick',team:current.id,role:'leader'})}>Choose primary leader</button>
        <button type="button" disabled={current.locked} onClick={()=>setPanel({kind:'pick',team:current.id,role:'backup'})}>Choose backup leader</button>
        <button type="button" disabled={current.locked||!current.leader} onClick={()=>{update({...current,leaderLocked:!current.leaderLocked});setPanel(null);}}>{current.leaderLocked?'Unlock leader':'Lock leader'}</button>
        <button type="button" disabled={current.locked||!current.backup} onClick={()=>{update({...current,backup:''});setPanel(null);}}>Clear backup</button>
        <button type="button" disabled={current.locked||current.leaderLocked||!current.leader} onClick={()=>{update({...current,leader:''});setPanel(null);}}>Clear leader</button>
        <button type="button" disabled={plan.teams.length>=40} onClick={()=>create({...current,name:(current.name+' copy').slice(0,60),leader:'',backup:'',leaderLocked:false,locked:false,joiners:[]})}>Duplicate structure</button>
        <button type="button" disabled={current.locked||current.leaderLocked||current.joiners.some(row=>row.locked)} onClick={()=>setPanel({kind:'delete',team:current.id})}>Delete team</button>
      </div>}
    </Dialog>}
    {panel?.kind==='delete'&&current&&<Dialog title={'Delete '+current.name+'?'} onClose={()=>setPanel(null)}><button type="button" onClick={()=>{save({...plan,teams:plan.teams.filter(team=>team.id!==current.id)});setPanel(null);}}>Delete team</button></Dialog>}
    {panel?.kind==='pick'&&current&&<Dialog title={panel.role==='joiner'?'Add joiner':panel.role==='backup'?'Choose backup leader':'Choose primary leader'} onClose={()=>setPanel(null)}>
      <PlayerPicker players={eligible} records={records} assignments={assignments} backups={backups} role={panel.role} team={current} onChoose={id=>choose(current,id,panel.role)}/>
    </Dialog>}
    {panel?.kind==='move'&&current&&<Dialog title={'Move '+name(panel.id)+'?'} onClose={()=>setPanel(null)}>
      <p>{name(panel.id)} is assigned as {panel.fromRole} in {plan.teams.find(team=>team.id===panel.from)?.name}.</p>
      <button type="button" disabled={assignments.get(panel.id)?.team.id!==panel.from||assignments.get(panel.id)?.role!==panel.fromRole} onClick={()=>{save(moveRallyPlayer(plan,panel.id,current.id,panel.role));setPanel(null);}}>Confirm move</button>
    </Dialog>}
    {panel?.kind==='joiner'&&current&&<Dialog title={'Manage '+name(panel.id)} onClose={()=>setPanel(null)}>
      {(()=>{
        const index=current.joiners.findIndex(row=>row.id===panel.id);
        const row=current.joiners[index];
        if(!row)return null;
        return <div className="rally-actions">
          <button type="button" disabled={index===0||row.locked||current.joiners[index-1]?.locked} onClick={()=>reorder(current,index,index-1)}>Move up</button>
          <button type="button" disabled={index===current.joiners.length-1||row.locked||current.joiners[index+1]?.locked} onClick={()=>reorder(current,index,index+1)}>Move down</button>
          <button type="button" onClick={()=>{update({...current,joiners:current.joiners.map(item=>item===row?{...item,locked:!item.locked}:item)});setPanel(null);}}>{row.locked?'Unlock assignment':'Lock assignment'}</button>
          <button type="button" disabled={row.locked} onClick={()=>{const next=moveRallyPlayer(plan,row.id,'','');save({...next,excluded:next.excluded.filter(id=>id!==row.id)});setPanel(null);}}>Move to reserves</button>
          <button type="button" disabled={row.locked} onClick={()=>{save(moveRallyPlayer(plan,row.id,'',''));setPanel(null);}}>Remove joiner</button>
          {plan.teams.filter(team=>team.id!==current.id&&!team.locked&&team.joiners.length<team.slots).map(team=><button type="button" disabled={row.locked} key={team.id}
            onClick={()=>choose(team,row.id,'joiner')}>Move to {team.name}</button>)}
        </div>;
      })()}
    </Dialog>}
    {panel?.kind==='reserve'&&<Dialog title={name(panel.id)} onClose={()=>setPanel(null)}>
      <button type="button" onClick={()=>{save({...plan,excluded:[...new Set([...plan.excluded,panel.id])]});setPanel(null);}}>Exclude from reserve pool</button>
      {plan.teams.filter(team=>!team.locked&&team.joiners.length<team.slots).map(team=><button key={team.id} type="button" onClick={()=>choose(team,panel.id,'joiner')}>Assign to {team.name}</button>)}
    </Dialog>}
    {panel?.kind==='actions'&&<Dialog title="Rally actions" onClose={()=>setPanel(null)}>
      <div className="rally-actions">
        <button type="button" disabled={!editable} onClick={()=>setPanel({kind:'allocate'})}>Auto allocation</button>
        <button type="button" disabled={!transfers.length} onClick={()=>{void copy([...new Set(transfers)].join('\n'));setPanel(null);}}>Copy transfers</button>
      </div>
    </Dialog>}
    {panel?.kind==='allocate'&&<Dialog title="Automatic allocation" onClose={()=>setPanel(null)}>
      <Allocation plan={plan} preview={(priority,regenerate)=>allocateRallies(plan,eligible,records,priority,regenerate,reliability)}
        name={name} records={records} confirm={next=>{save(next);setPanel(null);}}/>
    </Dialog>}
  </section>;
}

function TeamSettings({team,alliances,onSave}){
  const [draft,setDraft]=useState(team);
  const field=(label,key,max)=><label>{label}<input value={draft[key]} maxLength={max} required={key==='name'} onChange={event=>setDraft({...draft,[key]:event.target.value})}/></label>;
  return <form onSubmit={event=>{event.preventDefault();onSave(draft);}}><fieldset disabled={team.locked}>
    {field('Team name','name',60)}
    <label>Team colour<select value={draft.color} onChange={event=>setDraft({...draft,color:event.target.value})}>{RALLY_COLORS.map(color=><option key={color}>{color}</option>)}</select></label>
    <label>Planned battle alliance<select value={draft.alliance} onChange={event=>setDraft({...draft,alliance:event.target.value})}>{[...new Set([draft.alliance,...alliances])].map(tag=><option key={tag}>{tag}</option>)}</select></label>
    <label>Joiner positions<input type="number" min={Math.max(1,team.joiners.length)} max={30} value={draft.slots} onChange={event=>setDraft({...draft,slots:Number(event.target.value)})} required/></label>
    {field('Objective','objective',160)}
    <label>Commander notes<textarea maxLength={600} value={draft.notes} onChange={event=>setDraft({...draft,notes:event.target.value})}/></label>
    <button type="submit" disabled={!draft.name.trim()||!draft.alliance}>Save team</button>
  </fieldset></form>;
}

function PlayerPicker({players,records,assignments,backups,team,role,onChoose}){
  const [search,setSearch]=useState('');
  const [any,setAny]=useState(role!=='joiner');
  const [alliance,setAlliance]=useState('');
  const [status,setStatus]=useState('');
  const [voice,setVoice]=useState(false);
  const [full,setFull]=useState(false);
  const [norah,setNorah]=useState(false);
  const [troop,setTroop]=useState('');
  const [language,setLanguage]=useState('');
  const [limit,setLimit]=useState(35);
  const entries=useMemo(()=>players.map(player=>({player,troops:castleTroops(player),norah:castleNorah(player)})),[players]);
  const inScope=entries.filter(({player})=>(!alliance||player.allianceTag===alliance)&&(any||!assignments.has(player.id)));
  const matching=castleMatches(inScope,troop?[troop]:[],norah,status||(any?'all':'available'),records,{},{},{search,fullBattle:full,voice:voice?'confirmed':'',language}).map(({player})=>player);
  return <>
    <label>Search players<input type="search" value={search} onChange={event=>{setSearch(event.target.value);setLimit(35);}}/></label>
    <label className="rally-checkbox"><input type="checkbox" checked={any} onChange={event=>setAny(event.target.checked)}/> Include other eligible players</label>
    <details><summary>Player filters</summary>
      <label>Current alliance<select value={alliance} onChange={event=>setAlliance(event.target.value)}><option value="">All alliances</option>{[...new Set(players.map(player=>player.allianceTag))].sort().map(tag=><option key={tag}>{tag}</option>)}</select></label>
      <label>Availability<select value={status} onChange={event=>{setStatus(event.target.value);if(event.target.value!=='available')setAny(true);}}>
        <option value="">Any</option><option value="available">Available</option><option value="unavailable">Unavailable</option><option value="unknown">Unknown</option>
      </select></label>
      <label>Helios troop<select value={troop} onChange={event=>setTroop(event.target.value)}><option value="">Any</option>{CASTLE_TROOPS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Language<select value={language} onChange={event=>setLanguage(event.target.value)}><option value="">Any</option>{[...new Set(players.flatMap(player=>player.languages??[]))].sort().map(value=><option key={value}>{value}</option>)}</select></label>
      <label className="rally-checkbox"><input type="checkbox" checked={full} onChange={event=>setFull(event.target.checked)}/> Full battle</label>
      <label className="rally-checkbox"><input type="checkbox" checked={voice} onChange={event=>setVoice(event.target.checked)}/> Voice confirmed</label>
      <label className="rally-checkbox"><input type="checkbox" checked={norah} onChange={event=>setNorah(event.target.checked)}/> Norah joiners</label>
    </details>
    <div className="rally-picker">{matching.slice(0,limit).map(player=>{
      const assignment=assignments.get(player.id);
      const mark=castleReadiness(records[player.id]);
      const same=assignment?.team.id===team.id;
      const blocked=role==='backup'?same:assignment?.team.locked||assignment?.locked||
        (assignment?.role==='leader'&&assignment.team.leaderLocked)||(same&&assignment.role===role);
      return <button type="button" key={player.id} disabled={blocked} onClick={()=>onChoose(player.id)}>
        <strong>{castleName(player)}</strong> · {player.allianceTag}
        <small>{[mark.status,mark.window?'Partial':null,mark.fullBattle?'Full battle':null,mark.voice==='confirmed'?'Voice':null,
          castleNorah(player)?'Norah':null,assignment?assignment.team.name+' ('+assignment.role+')':null,
          backups.has(player.id)?'Backup for '+backups.get(player.id).join(', '):null].filter(Boolean).join(' · ')}</small>
      </button>;
    })}</div>
    {matching.length>limit&&<button type="button" onClick={()=>setLimit(limit+35)}>Show more players</button>}
    {!matching.length&&<p>No players match these filters.</p>}
  </>;
}

function Allocation({plan,preview,name,records,confirm}){
  const [priority,setPriority]=useState(priorities[0]);
  const [regenerate,setRegenerate]=useState(false);
  const [result,setResult]=useState(null);
  const next=result?.source===plan&&result.records===records?result.next:null;
  return <>
    <label>Priority<select value={priority} onChange={event=>{setPriority(event.target.value);setResult(null);}}>{priorities.map(value=><option key={value}>{value}</option>)}</select></label>
    <label>Scope<select value={regenerate?'regenerate':'fill'} onChange={event=>{setRegenerate(event.target.value==='regenerate');setResult(null);}}>
      <option value="fill">Fill vacant positions</option><option value="regenerate">Regenerate unlocked assignments</option>
    </select></label>
    <button type="button" onClick={()=>setResult({source:plan,records,next:preview(priority,regenerate)})}>Preview allocation</button>
    {next&&<><ul>{next.teams.map(team=><li key={team.id}>{team.name} · {team.joiners.map(row=>name(row.id)).join(', ')||'No joiners'}</li>)}</ul>
      <button type="button" onClick={()=>confirm(next)}>Apply allocation</button></>}
  </>;
}
