p='FoundryTab.jsx'
s=open(p).read()
def rep(a,b):
    global s
    assert a in s, a[:90]
    s=s.replace(a,b,1)
rep("import {buildingSlots,exchangeBuildings} from './buildingSlots.js';","""import {buildingSlots,exchangeBuildings} from './buildingSlots.js';
import {StrategyView,PlanView,ReviewView,NextAction,useBattleEdits} from './battle/BattleWorkspace.jsx';
import {readiness as battleReadiness} from '../../../src/services/foundry/plan.js';
import {libraryOf,saveStrategy,deleteStrategy} from '../../../src/services/foundry/library.js';
import {battleOf} from '../../../src/services/foundry/strategy.js';
import {suggestLeaders} from '../../../src/services/foundry/intelligence.js';
import {newOperationId} from '../../../src/services/importOperations.js';""")
rep("onTeamOp=()=>{},syncState,saveState,onRetrySync}){","onTeamOp=()=>{},syncState,saveState,onRetrySync,onBattleOp,archives=[]}){")
rep("views={[['players','Players'],['teams','Teams'],...(isFoundry?[['buildings','Buildings']]:[]),['attendance','Attendance']]} view={view}",
    "views={isFoundry?[['players','Players'],['strategy','Strategy'],['teams','Teams'],['plan','Plan'],['review','Review']]:[['players','Players'],['teams','Teams'],['attendance','Attendance']]} view={isFoundry&&view==='buildings'?'plan':isFoundry&&view==='attendance'?'review':view}")
rep("  {id:'history',label:'Event history',","  ...(isFoundry?[{id:'attendance',label:'Attendance',onSelect:()=>{setView('attendance');onAttendanceView?.(true);}}]:[]),\n  {id:'history',label:'Event history',")
rep("  {view==='attendance'&&<PlannerAttendance","""  {isFoundry&&nextBar}
  {isFoundry&&view==='strategy'&&<StrategyView slot={saved} defs={battleDefs} teamIds={colours} edits={battleEdits} onTeamOp={runTeamOp} library={library} onStrategy={strategyOp} notify={battleNotify} archives={archives} onOpenTeams={()=>setView('teams')}/>}
  {isFoundry&&view==='plan'&&<><PlanView slot={saved} defs={battleDefs} teamIds={colours} edits={battleEdits} names={nameMap} memberCounts={memberCounts} notify={battleNotify}/>
    <p style={{maxWidth:1280,margin:'12px auto'}}><button type="button" className="fb-link" onClick={()=>setView('buildings')}>Player positions within teams</button></p></>}
  {isFoundry&&view==='review'&&<ReviewView slot={saved} defs={battleDefs} teamIds={colours} edits={battleEdits} names={nameMap} readiness={planState} entries={allianceEntries} prefs={teamworkPreferences} traits={teamworkPreferences.players||{}}
    title={title} alliance={chosen} legion={legion} kind={kind} onGo={goStage} onReplace={replacePlayer} notify={battleNotify} memberCounts={memberCounts}
    legacy={<details className="fb-card"><summary className="fb-muted">Earlier message format and plan review</summary><button type="button" className="fb-link" onClick={()=>setView('buildings')}>Open player positions and earlier share messages</button></details>}/>}
  {view==='attendance'&&<PlannerAttendance""")
rep(" const plannerMenuItems=[",""" // --- Foundry programme: one plan for strategy, map, timeline and instructions ---
 const battleState=battleOf(saved);
 const battleDefs=teamDefs(saved).filter(d=>colours.includes(d.id));
 const nameMap=useMemo(()=>Object.fromEntries(entries.map(p=>[p.id,p.name])),[entries]);
 const memberCounts=Object.fromEntries(colours.map(c=>[c,joined.filter(p=>teams[p.id]===c).length]));
 const library=libraryOf(teamworkPreferences,kind,chosen);
 const battleNotify=(text,undoFn)=>say(text,undoFn?{label:'Undo',run:undoFn}:null);
 const battleEdits=useBattleEdits({slot:saved,onBattleOp:op=>onBattleOp?.(op),notify:battleNotify});
 const strategyOp=op=>{const result=op.type==='delete'?deleteStrategy(teamworkPreferences,kind,chosen,op.itemId):saveStrategy(teamworkPreferences,kind,chosen,op);
  if(result.status!=='applied'){say(result.reason==='stale'?'Another organiser changed this strategy. Review it first.':result.reason==='duplicate-name'?'Choose a different name.':'That strategy couldn’t be saved.');return false}
  onSaveTeamworkPreferences?.(result.prefs);say(op.type==='delete'?'Strategy deleted':'Strategy saved for future events');return true;};
 const planState=useMemo(()=>battleReadiness(saved,{players:joined,preferences:teamworkPreferences,names:nameMap,capacity:limits?.join??30}),[saved,joined,teamworkPreferences,nameMap]);
 const goStage=(stage)=>{setView(stage==='players'?'players':stage);if(stage==='players'&&!joined.length)setRosterAction('add');};
 const runTeamOp=(partial,offset=0)=>onTeamOp({id:newOperationId(),...(['identity','reset-identity','undo','setup'].includes(partial.type)?{}:{expectedRevision:(saved.teamRevision||0)+offset}),...partial},buildingsFor(partial.count||colours.length));
 // Targeted replacement: only the departing player's team changes; the newcomer brings any must-stay-together group.
 const replacePlayer=(leavingId,option,info)=>{
  const result=onChangeRoles([{id:leavingId,role:'out',expectedRole:registrations[leavingId]||''},...(registrations[option.id]==='join'?[]:[{id:option.id,role:'join',expectedRole:registrations[option.id]||''}])]);
  if(result?.error){say(result.error);return}
  if(info.team)setTimeout(()=>runTeamOp({type:'move',playerId:option.id,to:info.team}),0);
  say((nameMap[option.id]||'Player')+' replaces '+(nameMap[leavingId]||'player')+'. Other teams are unchanged.'+(info.wasLeader?' Choose a new leader.':''));
 };
 // Leader suggestions use role factors (voice, strategy, reliability, language reach), not simply the strongest player.
 const suggestTeamLeaders=()=>{const named=[];for(const c of colours){if(saved.teamLeaders?.[c])continue;const members=joined.filter(p=>teams[p.id]===c);const pick=suggestLeaders(members,teamworkPreferences.players||{})[0];if(pick){runTeamOp({type:'leader',team:c,playerId:pick.id},named.length);named.push(teamTitle(c)+': '+(nameMap[pick.id]||pick.id))}}say(named.length?'Suggested leaders chosen. '+named.join(' · ')+'. Change them in Teams.':'Choose leaders in Teams.');};
 const nextBar=view!=='attendance'&&battleState.assist!=='compact'?<NextAction readiness={planState} assist={battleState.assist} onGo={goStage} view={view==='buildings'?'plan':view} onSuggestLeaders={suggestTeamLeaders}/>:null;
 const plannerMenuItems=[""")
rep("onOpenBuildings={()=>{setView('buildings');}}/>}","onOpenBuildings={()=>{setView(isFoundry?'plan':'buildings');}} battleWeights={isFoundry?battleState.strength||{}:{}}/>}")
open(p,'w').write(s)
p='EventPlanner.jsx'
s=open(p).read()
a="syncState={syncState} onTeamOp={(teamOp,buildings)=>update({teamOp,buildings})}"
assert a in s
s=s.replace(a,a+"""
    onBattleOp={battleOp=>update({battleOp})}
    archives={Object.entries(storage?.eventArchives||{}).filter(([,a])=>a.kind===kind&&a.alliance===alliance&&a.plan?.battle).map(([id,a])=>({id,name:'Legion '+a.legion+' · '+(a.plan.date||a.archivedAt.slice(0,10)),battle:a.plan.battle}))}""")
open(p,'w').write(s)
