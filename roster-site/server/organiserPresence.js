// Presence is advisory, temporary and never grants editing permissions.
export const PRESENCE_TTL_SECONDS=120;
export const PRESENCE_HEARTBEAT_SECONDS=45;
export function presenceRecord(access,input,now=Date.now()){
 if(access?.role!=='leader'||access.workspaceId!=='3573-leaders'||!access.organiser||!access.actor)throw Error('Sign in with your organiser name.');
 if(!['foundry','canyon','tal'].includes(input?.kind)||!['viewing','editing'].includes(input?.mode))throw Error('Invalid planner activity.');
 const section=input.section||'overview';
 if(!['overview','registration','teams','assignments','attendance','organisers'].includes(section))throw Error('Invalid planner section.');
 return {actor:access.actor,name:access.organiser,playerId:access.playerId||null,kind:input.kind,section,mode:input.mode,expiresAt:now+PRESENCE_TTL_SECONDS*1000};
}
export function visiblePresence(records,actor,kind,now=Date.now()){
 return records.filter(r=>r&&r.actor!==actor&&r.kind===kind&&Number.isFinite(r.expiresAt)&&r.expiresAt>now).map(({actor,name,playerId,section,mode})=>({actor,name,playerId,section,mode}));
}
