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

// One compact, honest status for the header, using exactly five explicit states:
//   Synced          the shared backend has confirmed everything this device holds
//   Syncing         changes are being sent or received right now
//   Saved locally   changes are on this device only; they have NOT been confirmed as shared
//   Review required another organiser changed the same thing; a person has to choose
//   Sync failed     the backend refused or could not complete a save; changes stay on this device and retry
// `live` below means the realtime channel is connected; with it down the app still checks periodically.
export function syncIndicator(sync,fallback=false){
  const online=sync.online!==false;
  if(!sync.joined)return null;
  const review=Boolean(sync.conflicts?.length);
  const waiting=Boolean(sync.dirty||review);
  const kind=review?'review':
    !online&&(waiting||sync.issue)?'offline':
    sync.issue&&sync.issueKind!=='offline'?'failed':
    sync.issue?(online?'failed':'offline'):
    waiting&&sync.syncing?'syncing':
    waiting?'pending':
    sync.syncing?'syncing':
    'live';
  const state={live:'synced',syncing:'syncing',offline:'saved-locally',pending:'saved-locally',review:'review-required',failed:'sync-failed'}[kind];
  const label={synced:'Synced',syncing:'Syncing','saved-locally':'Saved locally','review-required':'Review required','sync-failed':'Sync failed'}[state];
  const title={live:!online?'Offline. Showing the last copy the shared backend confirmed.':sync.realtime==='live'?'Everything is confirmed by the shared backend. Live updates are on.':'Everything is confirmed by the shared backend. Checking for other organisers\' changes every few seconds.',
    syncing:'Saving or retrieving changes',offline:'Saved on this device only. Not yet shared with other organisers. It will sync when you are back online.',
    pending:'Saved on this device only. Not yet confirmed as shared with other organisers.',
    review:'You and another organiser changed the same thing. Review required before this can be shared.',
    failed:'The shared backend could not save. Your changes are kept on this device and will retry.'}[kind];
  return {kind,state,label,title,color:{live:'#9DDDC6',syncing:'#bdd7ee',pending:'#e6bf7b',offline:'#e6bf7b',review:'#F5AC36',failed:'#E5A0A4'}[kind],fallback};
}
export function connectionLabel(sync){
  return sync.realtime==='live'?'Live updates':sync.online===false?'Offline':'Periodic checks';
}
