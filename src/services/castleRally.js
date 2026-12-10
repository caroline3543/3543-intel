import {castleName,castleNorah,castleReadiness} from './castleJoiners.js';

export const RALLY_COLORS = ['Blue','Green','Pink','Yellow','Purple','Orange'];
export const EMPTY_RALLY = {teams:[],excluded:[]};
export const rallyPlan = board => board.battles[board.active]?.rallyPlan ?? EMPTY_RALLY;

export function primaryAssignments(plan) {
  return new Map(plan.teams.flatMap(team=>[
    ...(team.leader ? [[team.leader,{team,role:'leader'}]] : []),
    ...team.joiners.map(row=>[row.id,{team,role:'joiner',locked:row.locked}]),
  ]));
}

export function rallyPlayerIds(plan) {
  return [...plan.teams.flatMap(team=>[team.leader,team.backup,...team.joiners.map(row=>row.id)]),...plan.excluded].filter(Boolean);
}

export function moveRallyPlayer(plan, id, teamId, role) {
  const from = primaryAssignments(plan).get(id);
  const to = plan.teams.find(team=>team.id===teamId);
  if (from?.team.locked || from?.locked || (from?.role==='leader' && from.team.leaderLocked) ||
      (teamId && (!to || to.locked || (role==='leader' && to.leaderLocked)))) return plan;
  if (role==='joiner' && to.joiners.length>=to.slots && (from?.team.id!==teamId||from.role!=='joiner')) return plan;
  return {...plan,teams:plan.teams.map(team=>{
    const leader=team.leader===id ? '' : team.leader;
    const joiners=team.joiners.filter(row=>row.id!==id);
    if(team.id!==teamId) return {...team,leader,joiners};
    return {...team, leader:role==='leader'?id:leader, backup:team.backup===id?'':team.backup,
      joiners:role==='joiner'?[...joiners,{id,locked:false}]:joiners};
  })};
}

export function rallyReserves(plan,players,records) {
  const assigned = primaryAssignments(plan);
  const excluded = new Set(plan.excluded);
  return players.filter(player=>!assigned.has(player.id)&&!excluded.has(player.id)&&records[player.id]?.status==='available');
}

export function allocateRallies(plan,players,records,priority,regenerate,reliability=new Map()) {
  const teams=plan.teams.map(team=>team.locked||!regenerate ? team : {...team,joiners:team.joiners.filter(row=>row.locked)});
  const next={...plan,teams};
  const available=rallyReserves(next,players,records);
  const coordination=player=>{
    const mark=castleReadiness(records[player.id]);
    return Number(mark.fullBattle)+Number(mark.voice==='confirmed')+Number(castleNorah(player));
  };
  const powers=new Map(players.map(player=>{
    const latest=Object.values(player.plannerPowerReadings??{}).filter(reading=>
      Number.isSafeInteger(reading?.value)&&reading.value>0&&Number.isFinite(Date.parse(reading.at)))
      .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
    return [player.id,latest?.value??null];
  }));
  const power=player=>powers.get(player.id)??null;
  const rank=(a,b)=>{
    const ra=reliability.get(a.id),rb=reliability.get(b.id),pa=power(a),pb=power(b);
    if(priority==='Reliability first' && ra!=null && rb!=null && ra!==rb) return rb-ra;
    if(priority==='Coordination first' && coordination(a)!==coordination(b)) return coordination(b)-coordination(a);
    if((priority==='Strongest first'||priority==='Balanced teams') && pa!=null && pb!=null && pa!==pb) return pb-pa;
    return castleName(a).localeCompare(castleName(b)) || a.id.localeCompare(b.id);
  };
  // Compare verified values within the known cohort, keeping unmeasured players in their original positions.
  available.sort((a,b)=>castleName(a).localeCompare(castleName(b)) || a.id.localeCompare(b.id));
  const measured=priority==='Reliability first' ? player=>reliability.has(player.id) :
    priority==='Strongest first'||priority==='Balanced teams' ? player=>power(player)!=null : ()=>true;
  const ordered=available.filter(measured).sort(rank);
  let index=0;
  const pool=available.map(player=>measured(player)?ordered[index++]:player);
  const roster=new Map(players.map(player=>[player.id,player]));
  for(const player of pool){
    const open=teams.filter(team=>!team.locked && team.joiners.length<team.slots);
    if(!open.length) break;
    if(priority==='Balanced teams') open.sort((a,b)=>{
      const total=team=>{
        const values=[team.leader,...team.joiners.map(row=>row.id)].filter(Boolean).map(id=>roster.has(id)?power(roster.get(id)):null);
        return values.includes(null)?null:values.reduce((sum,value)=>sum+value,0);
      };
      const first=total(a), second=total(b);
      return a.joiners.length/a.slots-b.joiners.length/b.slots || (first!==null&&second!==null?first-second:0);
    });
    const team=open[0];
    const i=teams.indexOf(team);
    teams[i]={...team,backup:team.backup===player.id?'':team.backup,joiners:[...team.joiners,{id:player.id,locked:false}]};
  }
  return next;
}

export function copyRallyTeam(team,roster) {
  const name=id=>roster.has(id)?castleName(roster.get(id)):id;
  const entry=id=>{
    const tag=roster.get(id)?.allianceTag;
    return name(id)+(tag&&tag!==team.alliance?' ['+tag+' → '+team.alliance+']':'');
  };
  return [
    team.name.toUpperCase()+(/\brally$/i.test(team.name)?'':' RALLY')+' · '+team.alliance,
    'Leader: '+(team.leader?entry(team.leader):'Unassigned'),
    ...(team.backup?['Backup: '+entry(team.backup)]:[]),
    '', 'Joiners:',
    ...team.joiners.map(({id})=>'• '+entry(id)),
    ...(team.objective?['','Objective: '+team.objective]:[]),
    ...(team.notes?['Notes: '+team.notes]:[]),
  ].join('\n');
}
