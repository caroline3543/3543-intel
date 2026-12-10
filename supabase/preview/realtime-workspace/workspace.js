export const WORKSPACE_ID='3573-leaders';
export const SHARED_KEYS=['players','events','customRoles','settings','talPlan','talTeamPreferences','foundry'];
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// Reduced validation for the isolated preview project (shape, unique ids, protected keys).
export function validateWorkspace(data){
 if(!plain(data)||Object.keys(data).some(k=>!SHARED_KEYS.includes(k)))throw Error('Unrecognised workspace fields.');
 if(!Array.isArray(data.players)||data.players.length>5000||!Array.isArray(data.events)||!Array.isArray(data.customRoles)||!plain(data.settings)||data.settings.stateId!=='3573')throw Error('Invalid State 3573 workspace.');
 const ids=new Set(),fids=new Set();
 for(const p of data.players){
  if(!plain(p)||typeof p.id!=='string'||!p.id||ids.has(p.id))throw Error('Player IDs must be unique.');ids.add(p.id);
  if(p.fid){const fid=String(p.fid).trim();if(!/^[1-9]\d{3,14}$/.test(fid)||fids.has(fid))throw Error('Game IDs must be valid and unique.');fids.add(fid);}
 }
 function scan(value,depth=0){if(depth>40)throw Error('Workspace is too deeply nested.');if(value&&typeof value==='object')for(const [key,v] of Object.entries(value)){if(['__proto__','prototype','constructor','ACCESS_PASSWORD_HASH','SESSION_SECRET','GAME_SITE_TOKEN'].includes(key))throw Error('Protected workspace field.');scan(v,depth+1);}}
 scan(data);return data;
}
