import {categoryMessage} from '../shared/retrievalCategories.js';
import {PRIORITY_ALLIANCES} from '../../src/services/state3573Alliances.js';

// Bounded, durable refresh history. It lives in localStorage (not sessionStorage)
// so diagnosis survives a closed tab and does not depend on Vercel's short log
// retention. It holds only organiser-visible facts: no keys, URLs or player rows.
const historyKey='3573:player-refresh-history:v2';
const timesKey='3573:player-refresh-times:v1';
export const MAX_HISTORY=20;

function defaultStorage(){try{return globalThis.localStorage??null;}catch{return null;}}

export function refreshHistory(store=defaultStorage()){
  try{
    const records=JSON.parse(store?.getItem(historyKey));
    return Array.isArray(records)?records.filter(item=>item&&typeof item.at==='string').slice(0,MAX_HISTORY):[];
  }catch{return [];}
}
export function saveRefreshHistory(records,store=defaultStorage()){
  try{store?.setItem(historyKey,JSON.stringify(records.slice(0,MAX_HISTORY)));return true;}catch{return false;}
}

/**
 * Three different questions, three different answers:
 *  - lastAttempt:  the last time a refresh was started, whatever happened
 *  - lastSuccess:  the last time at least one alliance list was retrieved and verified
 *  - lastComplete: the time all five priority alliances were each last retrieved,
 *                  i.e. the OLDEST of the five per-alliance success times
 */
export function readRefreshTimes(store=defaultStorage()){
  let saved={};
  try{saved=JSON.parse(store?.getItem(timesKey))||{};}catch{saved={};}
  const alliances=saved.alliances&&typeof saved.alliances==='object'?saved.alliances:{};
  const stamps=PRIORITY_ALLIANCES.map(tag=>Date.parse(alliances[tag]));
  const lastComplete=stamps.every(Number.isFinite)?new Date(Math.min(...stamps)).toISOString():null;
  return {lastAttempt:saved.lastAttempt??null,lastSuccess:saved.lastSuccess??null,lastComplete,alliances};
}
export function recordRefreshTimes({at,succeeded=[]},store=defaultStorage()){
  const previous=readRefreshTimes(store);
  const alliances={...previous.alliances};
  for(const tag of succeeded)if(PRIORITY_ALLIANCES.includes(tag))alliances[tag]=at;
  const next={lastAttempt:at,lastSuccess:succeeded.length?at:previous.lastSuccess,alliances};
  try{store?.setItem(timesKey,JSON.stringify(next));}catch{}
  return readRefreshTimes(store);
}

/** Reads the streamed or plain receipt. Failures keep their category and correlation id. */
export async function readRefreshReceipt(response,onAlliance){
  const fail=(status,data)=>Object.assign(Error('Refresh failed'),{status,code:data?.code,category:data?.category,
    correlationId:data?.correlationId??data?.retrieval?.correlationId,retryAfterMs:data?.retryAfterMs,retrieval:data?.retrieval});
  if(!response.ok||!response.headers.get('content-type')?.includes('application/x-ndjson')){
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw fail(response.status,data);
    return data;
  }
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending='',result;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      pending+=value;
      let newline;
      while((newline=pending.indexOf('\n'))>=0){
        const event=JSON.parse(pending.slice(0,newline));
        pending=pending.slice(newline+1);
        if(event.type==='alliance')onAlliance(event.tag,event.verified,event.category);
        if(event.type==='result')result=event;
      }
    }
  }finally{reader.releaseLock();}
  if(!result)throw Object.assign(Error('Refresh confirmation was interrupted'),{category:'network'});
  if(result.status!==200)throw fail(result.status,result.data);
  return result.data;
}

const trackedFields=['username','allianceTag','allianceRank','furnaceLevel','power'];
export function samePlayerUpdates(before,after,tags){
  const relevant=players=>new Map(players.filter(player=>tags.includes(player.allianceTag)).map(player=>
    [player.id,JSON.stringify(trackedFields.map(key=>player[key]??null))]));
  const previous=relevant(before),next=relevant(after);
  return previous.size===next.size&&[...previous].every(([id,value])=>next.get(id)===value);
}

const words=['no','one','two','three','four','five'];
const count=n=>words[n]??String(n);
const sentence=text=>text.charAt(0).toUpperCase()+text.slice(1);

/**
 * Plain-language outcome of a refresh that retrieved at least one alliance.
 *
 *  local:  'shared'    the server saved it to the shared workspace
 *          'device'    merged into this device's workspace and saved here
 *          'temporary' only held in a temporary read-only view
 *          'not_saved' retrieved, but could not be kept on this device
 *  remote: 'saved' | 'unavailable' | 'not_attempted'
 *
 * Synchronisation success is never reported as retrieval success: wording
 * always starts from what the provider returned.
 */
export function describeOutcome({requested,succeeded,unavailable=[],local,remote,found,failureCategory}){
  const total=requested.length;
  const head=succeeded.length===total
    ? `${sentence(count(total))} of ${count(total)} alliance lists refreshed`
    : `${sentence(count(succeeded.length))} of ${count(total)} alliances updated successfully`;
  const players=Number.isFinite(found)?` · ${found} players found.`:'.';
  const retry=unavailable.length?` Retry ${unavailable.join(', ')} to check the remaining alliances.`:'';
  let where='';
  if(local==='not_saved')where=' The data could not be saved on this device. Download a backup before closing.';
  else if(local==='temporary')where=' It is available in a temporary read-only view only and may be lost when this tab closes.';
  else if(local==='device'&&remote!=='saved')where=' Player information saved locally. Cross-device sync is unavailable.';
  const reason=unavailable.length&&failureCategory?` ${categoryMessage(failureCategory)}`:'';
  const tone=local==='not_saved'||local==='temporary'?'action':unavailable.length?'pending':'success';
  return {summary:head+players+where+reason+retry,tone};
}

/** Text for a refresh that retrieved nothing. Existing data is never touched. */
export function describeFailure({category,kind}){
  return categoryMessage(category??(kind==='limit'?'rate_limited':'unknown'))+' Your existing roster is unchanged.';
}

/** One bounded history entry. Only scalar, organiser-visible facts. */
export function historyEntry({at,summary,succeeded=[],unavailable=[],retrieval,category,local,remote,correlationId}){
  return {
    at,summary,succeeded,unavailable,
    correlationId:retrieval?.correlationId??correlationId??null,
    category:category??null,local:local??null,remote:retrieval?.remote??remote??null,
    results:(retrieval?.results??[]).map(item=>({tag:item.tag,category:item.category,providerStatus:item.providerStatus,
      attempts:item.attempts,durationMs:item.durationMs,received:item.received,accepted:item.accepted})),
  };
}
