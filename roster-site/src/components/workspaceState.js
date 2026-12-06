import {systemMessage} from '../../shared/systemMessages.js';

export function relativeTime(at,now=Date.now()) {
  const elapsed=now-Date.parse(at??'');
  if (!Number.isFinite(elapsed)||elapsed < -60000) return null;
  if(elapsed<60000) return 'just now';
  const minutes=Math.floor(elapsed/60000), hours=Math.floor(minutes/60), days=Math.floor(hours/24);
  if(!hours) return minutes+' min ago';
  if(!days) return hours+' hr ago';
  if(days===1) return 'yesterday';
  return days+' days ago';
}
export function describeWorkspace(sync,membership,refreshing,fallback,isPending=sync.dirty,refreshResult) {
  const edits=sync.joined&&sync.base&&isPending;
  const kind=sync.conflicts?.length?'conflict':
    edits&&sync.issue&&!sync.savedOnDevice?'unsaved':
    fallback?'fallback':
    edits&&sync.savedOnDevice?'pending':
    sync.issue?sync.issueKind||'offline':
    refreshing||membership.running||edits?'updating':
    ['limit','storage','provider'].includes(refreshResult)?refreshResult:
    membership.error?'provider':
    refreshResult==='partial'||membership.refresh?.failed?'membership':
    sync.joined&&sync.checkedAt?'healthy':'updating';
  return {...systemMessage(kind),kind};
}
export function membershipAction({membership,refreshing,blocked,result}) {
  if(refreshing||membership.running||result==='busy') return {label:'Updating…',disabled:true};
  if(result==='limit') return {label:'Refresh temporarily paused',disabled:true};
  if(blocked) return {label:'Refresh unavailable',disabled:true};
  if(result==='partial'||membership.refresh?.failed) return {label:'Retry failed updates',disabled:false};
  return {label:'Refresh priority alliances',disabled:false};
}

const service=(label,tone='neutral')=>({label,tone});

export function workspaceBackupRisk(sync,data){
  const hasData=Boolean(data.players?.length||data.events?.length||data.customRoles?.length||data.talPlan||Object.keys(data.foundry?.eventPlans||{}).length);
  return Boolean(sync.conflicts?.length||sync.dirty&&(sync.joined||hasData)&&(sync.issue||!sync.savedOnDevice));
}

export function workspaceServices({sync,sheet,refreshing,refreshResult,lastRefresh}){
  const player=refreshing?service('Checking','progress'):
    refreshResult==='partial'?service('Partial','pending'):
    refreshResult==='limit'?service('Paused','pending'):
    refreshResult?service('Check again','action'):
    lastRefresh?service('Received','success'):service('Not checked');
  const cloud=sync.conflicts?.length?service('Review needed','action'):
    sync.issue||sync.joined&&sync.dirty?service('Waiting','pending'):
    sync.syncing?service('Checking','progress'):
    sync.joined&&sync.checkedAt?service('Synced','success'):
    sync.mode==='unpublished'?service('On this device'):service('Not connected');
  const spreadsheet=sheet.running?service('Syncing','progress'):
    sheet.checking?service('Checking','progress'):
    sheet.connected?service('Connected','success'):
    sheet.message||sheet.connected===false?service('Unavailable','action'):service('Not checked');
  return {player,cloud,sheet:spreadsheet};
}
