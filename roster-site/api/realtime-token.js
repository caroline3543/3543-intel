import {accessContext,sameOrigin,respond} from '../server/access.js';
import {gameApiConfig} from '../server/gameApi.js';
import {WORKSPACE_ID} from '../shared/workspace.js';
// Leaders receive a receive-only Realtime session minted by the workspace function. The website holds
// no signing secret and no service-role key; it only relays the function's answer to a signed-in leader.
export default async function handler(req,res){
 if(req.method!=='POST')return respond(res,405,{error:'Method not allowed'});
 const access=accessContext(req);
 if(!access)return respond(res,401,{error:'Sign in again.'});
 if(access.role!=='leader'||access.workspaceId!==WORKSPACE_ID||!sameOrigin(req))return respond(res,403,{error:'Leader access is required.'});
 const config=gameApiConfig();
 // Unconfigured live updates are not an error for the app: it keeps its controlled polling fallback.
 if(!config)return respond(res,503,{error:'Live updates are not available.',code:'realtime_unconfigured'});
 try{
  const response=await fetch(`${config.base}/functions/v1/caroline3573-workspace`,{method:'POST',headers:{'Content-Type':'application/json',apikey:config.key,Authorization:`Bearer ${config.key}`,'x-caroline-site-key':config.token},body:JSON.stringify({action:'realtime-session',workspaceId:access.workspaceId,actor:access.actor,role:access.role}),signal:AbortSignal.timeout(15000)});
  const body=await response.json();
  // A failure here is transient (cold start, outage): the client retries with backoff. Only a missing
  // configuration is reported as permanent.
  if(!response.ok||typeof body.token!=='string'||!Number.isFinite(body.expiresAt)||body.topic!=='workspace:3573-leaders')
   return respond(res,503,{error:'Live updates are temporarily unavailable.',code:'realtime_unavailable'});
  return respond(res,200,{url:config.base,anonKey:config.key,token:body.token,expiresAt:body.expiresAt,topic:body.topic});
 }catch{return respond(res,503,{error:'Live updates are temporarily unavailable.',code:'realtime_unavailable'});}
}
