import {createHash,createHmac} from 'node:crypto';
import {gameApiConfig} from './gameApi.js';
// The browser never receives a service-role or site credential. It gets a short-lived token that
// the realtime.messages policy accepts for exactly one receive-only topic.
export const REALTIME_TOPIC='workspace:3573-leaders';
export const REALTIME_TOKEN_TTL=10*60;
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function uuidFor(actor){
 const h=createHash('sha256').update('caroline-realtime:'+actor).digest('hex');
 return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
}
export function realtimeConfig(env=process.env){
 const secret=env.REALTIME_JWT_SECRET;
 if(typeof secret!=='string'||secret.length<32)return null;
 const api=gameApiConfig(env);
 return api?{url:api.base,anonKey:api.key,secret}:null;
}
export function mintRealtimeToken(access,config,now=Date.now()){
 const iat=Math.floor(now/1000),exp=iat+REALTIME_TOKEN_TTL;
 const unsigned=`${b64({alg:'HS256',typ:'JWT'})}.${b64({aud:'authenticated',role:'authenticated',sub:uuidFor(access.actor),workspace:access.workspaceId,iat,exp})}`;
 return {token:`${unsigned}.${createHmac('sha256',config.secret).update(unsigned).digest('base64url')}`,expiresAt:exp*1000};
}
