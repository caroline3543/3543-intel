import {accessContext,sameOrigin,respond} from '../server/access.js';
import {mintRealtimeToken,realtimeConfig,REALTIME_TOPIC} from '../server/realtimeToken.js';
import {WORKSPACE_ID} from '../shared/workspace.js';
export default function handler(req,res){
 if(req.method!=='POST')return respond(res,405,{error:'Method not allowed'});
 const access=accessContext(req);
 if(!access)return respond(res,401,{error:'Sign in again.'});
 if(access.role!=='leader'||access.workspaceId!==WORKSPACE_ID||!sameOrigin(req))return respond(res,403,{error:'Leader access is required.'});
 const config=realtimeConfig();
 // Unconfigured live updates are not an error for the app: it keeps its controlled polling fallback.
 if(!config)return respond(res,503,{error:'Live updates are not available.',code:'realtime_unconfigured'});
 const {token,expiresAt}=mintRealtimeToken(access,config);
 return respond(res,200,{url:config.url,anonKey:config.anonKey,token,expiresAt,topic:REALTIME_TOPIC});
}
