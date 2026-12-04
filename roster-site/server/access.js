import {createHmac,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
const COOKIE='__Host-caroline_access';
const TTL=8*60*60;
const REMEMBER_TTL=30*24*60*60;
export function passwordHash(password,salt=randomBytes(16).toString('hex')){return `${salt}:${scryptSync(password,salt,32).toString('hex')}`;}
export function passwordMatches(password,hash){
  if(typeof password!=='string'||password.length>256||!hash)return false;
  const [salt,value]=hash.split(':');
  if(!salt||!/^[a-f0-9]{64}$/.test(value||''))return false;
  return timingSafeEqual(Buffer.from(value,'hex'),scryptSync(password,salt,32));
}
function sign(payload,env){return createHmac('sha256',env.SESSION_SECRET).update(`${payload}:${env.ACCESS_PASSWORD_HASH}`).digest('base64url');}
export function configured(env=process.env){
  const hostedPreview=env.VERCEL_ENV!=='production'&&['fix/3573-ocr-upgrade','fix/3573-review-speed','fix/3573-paste-first','fix/3573-paste-only'].includes(env.VERCEL_GIT_COMMIT_REF);
  return !hostedPreview&&Boolean(env.SESSION_SECRET?.length>=32&&env.ACCESS_PASSWORD_HASH?.includes(':'));
}
export function organiserName(value){
  if(typeof value!=='string')return null;
  const name=value.normalize('NFC').trim().replace(/\s+/gu,' ');
  return name.length>=1&&name.length<=60&&!/[\p{Cc}\p{Cf}]/u.test(name)?name:null;
}
export function sessionToken(env=process.env,now=Date.now(),remember=false,name=null){
  const payload=Buffer.from(JSON.stringify({role:'leader',workspaceId:'3573-leaders',organiser:organiserName(name),exp:Math.floor(now/1000)+(remember?REMEMBER_TTL:TTL),nonce:randomBytes(16).toString('hex')})).toString('base64url');
  return `${payload}.${sign(payload,env)}`;
}
function sessionClaims(req,env=process.env,now=Date.now()){
  if(!configured(env))return false;
  const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
  const [payload,signature,...rest]=token.split('.');
  if(rest.length||!payload||!signature)return false;
  const expected=sign(payload,env),a=Buffer.from(signature),b=Buffer.from(expected);
  if(a.length!==b.length||!timingSafeEqual(a,b))return false;
  try{const value=JSON.parse(Buffer.from(payload,'base64url'));const {exp}=value;if(!Number.isInteger(exp)||exp<=Math.floor(now/1000)||exp>Math.floor(now/1000)+REMEMBER_TTL)return null;if(value.role&&value.role!=='leader'||value.workspaceId&&value.workspaceId!=='3573-leaders')return null;return {...value,nonce:value.nonce||payload};}catch{return null;}
}
export function linkedPlayerId(value){
 return typeof value==='string'&&value.length<=128&&value.length>0&&!/[\p{Cc}\p{Cf}]/u.test(value)?value:null;
}
export function accessContext(req,env=process.env,now=Date.now()){
 const value=sessionClaims(req,env,now);if(!value)return value;
 return {role:'leader',workspaceId:'3573-leaders',organiser:organiserName(value.organiser),playerId:linkedPlayerId(value.playerId),actor:createHmac('sha256',env.SESSION_SECRET).update(value.nonce).digest('hex').slice(0,24)};
}
// Preserve the original expiry and draft principal when changing self-declared attribution.
export function updateSessionProfile(req,{name,playerId},env=process.env,now=Date.now()){
 const value=sessionClaims(req,env,now);if(!value)return null;
 const payload=Buffer.from(JSON.stringify({...value,organiser:organiserName(name),playerId:linkedPlayerId(playerId)})).toString('base64url');
 return {token:payload+'.'+sign(payload,env),maxAge:value.exp-Math.floor(now/1000)};
}
export function authorized(req,env=process.env,now=Date.now()){return Boolean(accessContext(req,env,now));}
export function cookie(token,clear=false,remember=false){return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${clear?0:remember?REMEMBER_TTL:TTL}`;}
export function sameOrigin(req){
  const origin=req.headers.origin;
  return typeof origin==='string'&&origin===`https://${req.headers.host}`;
}
export function respond(res,status,data){res.setHeader('Cache-Control','no-store');return res.status(status).json(data);}
