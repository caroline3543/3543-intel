import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
const TTL=8*60*60;
const validAccount=a=>a?.active===true&&typeof a.id==='string'&&a.id.length>0&&Number.isSafeInteger(a.sessionVersion)&&a.sessionVersion>=0&&['owner','organiser','viewer'].includes(a.role);
function sign(payload,secret){return createHmac('sha256',secret).update('organiser-v1:'+payload).digest('base64url');}
export function issueOrganiserSession(account,secret,now=Date.now()){
 if(!validAccount(account)||typeof secret!=='string'||secret.length<32)throw Error('Invalid session configuration');
 const payload=Buffer.from(JSON.stringify({sub:account.id,v:account.sessionVersion,exp:Math.floor(now/1000)+TTL,nonce:randomBytes(16).toString('hex')})).toString('base64url');
 return payload+'.'+sign(payload,secret);
}
export async function verifyOrganiserSession(token,secret,lookupAccount,now=Date.now()){
 if(typeof token!=='string'||token.length>4096||typeof secret!=='string'||secret.length<32||typeof lookupAccount!=='function')return null;
 const parts=token.split('.');if(parts.length!==2)return null;
 const [payload,signature]=parts;
 const a=Buffer.from(signature),b=Buffer.from(sign(payload,secret));
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 try{
 const claims=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
 const time=Math.floor(now/1000);
 if(typeof claims.sub!=='string'||!Number.isSafeInteger(claims.v)||!Number.isSafeInteger(claims.exp)||claims.exp<=time||claims.exp>time+TTL)return null;
 const account=await lookupAccount(claims.sub);
 if(!validAccount(account)||account.id!==claims.sub||account.sessionVersion!==claims.v)return null;
 return {id:account.id,active:true,role:account.role,permissions:Array.isArray(account.permissions)?[...account.permissions]:[],alliances:Array.isArray(account.alliances)?[...account.alliances]:[]};
 }catch{return null;}
}
