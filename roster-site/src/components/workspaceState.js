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
    refreshing||membership.running||sync.syncing||edits?'updating':
    ['limit','storage','provider'].includes(refreshResult)?refreshResult:
    membership.error?'provider':
    refreshResult==='partial'||membership.refresh?.failed?'membership':
    sync.joined&&sync.checkedAt?'healthy':'updating';
  if(kind==='updating'&&sync.syncing&&!edits)return {kind,title:'Checking for changes',description:'Waiting for the shared workspace to respond.'};
  if(kind==='healthy'&&sync.online===false)return {kind:'offline',title:'Offline',description:'Showing the last shared copy.'};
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
    sync.online===false?service('Offline','pending'):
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
//   Synced                           the shared backend has confirmed everything this device holds
//   Syncing…                         changes are being sent or received right now
//   Saved on this device             changes are on this device only; they have NOT been confirmed as shared
//   Another organiser made a change  the same thing was changed twice; a person has to choose
//   Sync failed / Couldn’t save  the backend could not complete a save (or this device could not keep it)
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
  const notSaved=kind==='failed'&&sync.savedOnDevice===false;
  const label=notSaved?'Couldn’t save':{synced:'Synced',syncing:'Syncing…','saved-locally':'Saved on this device','review-required':'Another organiser made a change','sync-failed':'Sync failed'}[state];
  const title=notSaved?'Keep this page open and try again.':{live:!online?'Offline. Showing the last shared copy.':'All changes are saved and shared.',
    syncing:'Saved on this device. Sharing now.',offline:'Saved on this device. We’ll share your changes when you’re back online.',
    pending:'Your latest changes haven’t been shared yet.',
    review:'You both changed the same information. Choose which version to keep.',
    failed:'Saved on this device. Other organisers haven’t received your changes.'}[kind];
  return {kind,state,label,title,color:{live:'#9DDDC6',syncing:'#bdd7ee',pending:'#e6bf7b',offline:'#e6bf7b',review:'#F5AC36',failed:'#E5A0A4'}[kind],fallback};
}
export function connectionLabel(sync){
  return sync.online===false?'Offline':sync.realtime==='live'?'Live updates':sync.realtime==='connecting'?'Connecting':'Periodic checks';
}
