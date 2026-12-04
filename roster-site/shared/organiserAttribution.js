// Attribution is self-declared; it never grants permissions.
export function attributionIdentity(access,players=[]){
 if(!access?.organiser)return null;
 const player=players.find(p=>p.id===access.playerId);
 return {name:access.organiser,playerId:player?.id||null,username:player?.username||null,alliance:player?.allianceTag||null,actor:access.actor};
}
export function recordPlanEdit(previous,identity,now=Date.now()){
 if(!identity)return previous||null;
 const at=new Date(now).toISOString();
 return {...previous,createdBy:previous?.createdBy||identity,createdAt:previous?.createdAt||at,primaryOrganiser:previous?.primaryOrganiser||identity,supportingOrganisers:previous?.supportingOrganisers||[],lastEditedBy:identity,lastEditedAt:at};
}
export function changePlanOrganisers(previous,primary,supporting){
 if(!previous||!primary?.name||!Array.isArray(supporting)||supporting.length>20)return previous;
 const key=p=>p.playerId?'player:'+p.playerId:'actor:'+p.actor;
 const seen=new Set([key(primary)]);
 const unique=supporting.filter(p=>{if(!p?.name||(!p.playerId&&!p.actor)||seen.has(key(p)))return false;seen.add(key(p));return true;});
 return {...previous,primaryOrganiser:primary,supportingOrganisers:unique};
}
