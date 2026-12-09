const historyKey='3573:player-refresh-history:v1';
export function refreshHistory(){
  try{
    const records=JSON.parse(sessionStorage.getItem(historyKey));
    return Array.isArray(records)?records.slice(0,12):[];
  }catch{return [];}
}
export function saveRefreshHistory(records){
  try{sessionStorage.setItem(historyKey,JSON.stringify(records));}catch{}
}

export async function readRefreshReceipt(response,onAlliance){
  if(!response.ok||!response.headers.get('content-type')?.includes('application/x-ndjson')){
    const data=await response.json();
    if(!response.ok)throw Object.assign(Error('Refresh failed'),{status:response.status,code:data.code});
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
        if(event.type==='alliance')onAlliance(event.tag,event.verified);
        if(event.type==='result')result=event;
      }
    }
  }finally{reader.releaseLock();}
  if(!result)throw Error('Refresh confirmation was interrupted');
  if(result.status!==200)throw Object.assign(Error('Refresh failed'),{status:result.status,code:result.data?.code});
  return result.data;
}

const trackedFields=['username','allianceTag','allianceRank','furnaceLevel','power'];
export function samePlayerUpdates(before,after,tags){
  const relevant=players=>new Map(players.filter(player=>tags.includes(player.allianceTag)).map(player=>
    [player.id,JSON.stringify(trackedFields.map(key=>player[key]??null))]));
  const previous=relevant(before),next=relevant(after);
  return previous.size===next.size&&[...previous].every(([id,value])=>next.get(id)===value);
}
