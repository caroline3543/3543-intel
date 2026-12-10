// Synthetic provider responses for the Intelligence acceptance tests. Entirely fictional.
export const T=(h,m=0)=>new Date(Date.UTC(2026,11,8,h,m)).toISOString(); // 8 Dec 2026
export const fidOf=(state,index)=>String(Number(state)*100000+index+1000+1).padStart(9,'0').replace(/^0+/,'')||'1';
const mk=(state,i)=>String(800000000+Number(state)*1000+i);
export const playerFid=(state,i)=>mk(state,i);
export function member(state,i,extra={}){
 return {chief_id:mk(extra.home||state,i),kid:Number(state),nick_name:extra.name||('P'+state+'_'+i),power:extra.power===undefined?50_000_000+i*1_000_003:extra.power,
  furnace_level:extra.furnace===undefined?(30+5*(1+i%10)):extra.furnace,cached_at:extra.cachedAt||undefined};
}
export const rosterResponse=(state,tag,members,{at=T(10),complete=false,name=null}={})=>({retrieved_at:at,data:{alliance:{abbr:tag,kid:Number(state),name:name||tag+' alliance',...(complete?{}:{})},members,...(complete?{complete:true}:{})}});
export const boardResponse=(state,rows,{at=T(10),cachedAt=null}={})=>({retrieved_at:at,data:{ok:true,kid:Number(state),board:'labyrinth',...(cachedAt?{captured_at:cachedAt}:{}),rows:rows.map((r,i)=>({chief_id:r.fid,nick_name:r.name||'n',abbr:r.tag||'',rank:r.rank??i+1,score:r.score}))}});
export const playerResponse=(fid,state,tag,{name='Moved',power=60_000_000,furnace=60,at=T(11),cachedAt}={})=>({retrieved_at:at,data:{ok:true,chief_id:String(fid),...(cachedAt?{cached_at:cachedAt}:{}),
 player:{chief_id:String(fid),kid:Number(state),nick_name:name,power,furnace_level:furnace,alliance:tag===null?null:tag===undefined?undefined:{abbr:tag,kid:Number(state)}}}});
// A scripted provider: routes `request(action, params)` to canned responses or errors.
export function provider(script){
 const calls=[];
 const fn=async(action,params)=>{
  calls.push({action,params});
  const handler=script[action]?.(params,calls.length);
  if(handler instanceof Error)throw handler;
  if(handler===undefined)throw Object.assign(new Error('Not scripted'),{status:404});
  return handler;
 };
 fn.calls=calls;return fn;
}
export const providerError=(status,message='Provider failed',category=null)=>Object.assign(new Error(message),{status,category});
