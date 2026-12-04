import {castleMember} from '../../src/services/castleJoiners.js';
import {EMPTY_RALLY,primaryAssignments,rallyPlayerIds,RALLY_COLORS} from '../../src/services/castleRally.js';

const text=(value,max)=>typeof value==='string'&&value.length<=max;
const keys=(value,n)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===n;
const player=value=>text(value,128);
export const validRallyPlan=plan=>keys(plan,2)&&Array.isArray(plan.teams)&&plan.teams.length<=40&&
  Array.isArray(plan.excluded)&&plan.excluded.length<=2000&&plan.excluded.every(id=>id&&player(id))&&
  new Set(plan.excluded).size===plan.excluded.length&&plan.teams.every(team=>keys(team,12)&&
    text(team.id,36)&&team.id&&text(team.name,60)&&team.name.trim()&&RALLY_COLORS.includes(team.color)&&
    text(team.alliance,40)&&team.alliance&&player(team.leader)&&player(team.backup)&&
    typeof team.locked==='boolean'&&typeof team.leaderLocked==='boolean'&&
    text(team.objective,160)&&text(team.notes,600)&&Number.isInteger(team.slots)&&team.slots>=1&&team.slots<=30&&
    Array.isArray(team.joiners)&&team.joiners.length<=team.slots&&team.joiners.every(row=>keys(row,2)&&row.id&&player(row.id)&&typeof row.locked==='boolean'));

export function applyRallyPlan(board,battle,input,players) {
  if(battle.rallyOperation===input.operation) return {board,unchanged:true};
  if((battle.rallyOperation??null)!==input.expected) return {board,error:'The rally plan changed on another device. Review the current plan.'};
  const old=battle.rallyPlan??EMPTY_RALLY;
  const next=input.plan;
  const assignments=primaryAssignments(next);
  const expected=next.teams.reduce((sum,team)=>sum+team.joiners.length+Number(Boolean(team.leader)),0);
  if(assignments.size!==expected||new Set(next.teams.map(team=>team.id)).size!==next.teams.length||
    next.teams.some(team=>team.backup&&(team.leader===team.backup||team.joiners.some(row=>row.id===team.backup))))
    return {board,error:'Resolve conflicting rally assignments before saving.'};
  const existing=new Set(rallyPlayerIds({...old,excluded:[]}));
  const roster=new Map(players.map(player=>[player.id,player]));
  if(rallyPlayerIds({...next,excluded:[]}).some(id=>!existing.has(id)&&!castleMember(roster.get(id))) ||
    next.excluded.some(id=>!old.excluded.includes(id)&&!castleMember(roster.get(id))))
    return {board,error:'A player is no longer in the eligible roster.'};
  const settings=['id','name','color','alliance','leader','backup','leaderLocked','objective','notes','slots'];
  for(const team of old.teams){
    const replacement=next.teams.find(item=>item.id===team.id);
    if(team.locked&&(!replacement||settings.some(key=>team[key]!==replacement[key])||team.joiners.length!==replacement.joiners.length||
      team.joiners.some((row,index)=>row.id!==replacement.joiners[index].id||row.locked!==replacement.joiners[index].locked)))
      return {board,error:'Unlock the team before changing it.'};
    if(team.leaderLocked&&replacement?.leader!==team.leader) return {board,error:'Unlock the rally leader before changing them.'};
    if(team.joiners.some(row=>row.locked&&!replacement?.joiners.some(item=>item.id===row.id)))
      return {board,error:'Unlock the joiner before moving or removing them.'};
  }
  return {board:{...board,battles:{...board.battles,[board.active]:{...battle,rallyPlan:next,rallyOperation:input.operation}}}};
}
