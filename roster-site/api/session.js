import {gameApiConfig} from '../server/gameApi.js';
import {accessContext,organiserName,linkedPlayerId,updateSessionProfile,configured,cookie,passwordMatches,sameOrigin,sessionToken,respond} from '../server/access.js';
const attempts=new Map();
export default async function handler(req,res){
  if(!configured())return respond(res,503,{error:'Site access is not configured yet.'});
  if(req.method==='GET'){
    const context=accessContext(req);
    return respond(res,200,context?{authenticated:true,role:context.role,organiser:context.organiser,playerId:context.playerId,draftScope:{workspace:context.workspaceId,principal:context.actor}}:{authenticated:false,role:null});
  }
  if(!['POST','PATCH','DELETE'].includes(req.method))return respond(res,405,{error:'Method not allowed'});
  if(!sameOrigin(req))return respond(res,403,{error:'Open this website directly to sign in.'});
  if(req.method==='DELETE'){res.setHeader('Set-Cookie',cookie('',true));return respond(res,200,{authenticated:false});}
  if(req.method==='PATCH'){
    const context=accessContext(req);
    if(!context)return respond(res,401,{error:'Sign in again to update your profile.'});
    const name=organiserName(req.body?.name??context.organiser);
    const playerId=req.body?.playerId===undefined?context.playerId:linkedPlayerId(req.body.playerId);
    if(!name||(req.body?.playerId!=null&&!playerId))return respond(res,400,{error:'Check your name and selected player profile.'});
    if(Object.hasOwn(req.body||{},'expected')){
      const expected=req.body.expected;
      if(!expected||typeof expected.name!=='string'||expected.name.length>60||
        (expected.playerId!==null&&!linkedPlayerId(expected.playerId))){
        return respond(res,400,{error:'Check your profile settings and try again.'});
      }
      if(expected.name!==(context.organiser??'')||expected.playerId!==context.playerId||
        (Object.hasOwn(expected,'principal')&&expected.principal!==context.actor)){
        return respond(res,409,{error:'Your profile changed. Review your current settings and try again.'});
      }
    }
    if(playerId&&playerId!==context.playerId){
      const config=gameApiConfig();
      if(!config)return respond(res,503,{error:'We couldn’t confirm your profile selection right now.'});
      try{
        const {base,key,token}=config;
        const response=await fetch(base.replace(/\/$/,'')+'/functions/v1/caroline3573-workspace',{method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key,'x-caroline-site-key':token},body:JSON.stringify({action:'read',workspaceId:context.workspaceId,actor:context.actor,role:context.role}),signal:AbortSignal.timeout(12000)});
        if(!response.ok){
          console.warn('Organiser profile validation rejected by workspace', {status:response.status});
          return respond(res,503,{error:'We couldn’t confirm your profile selection right now.'});
        }
        const result=await response.json();
        if(!Array.isArray(result.data?.players))return respond(res,503,{error:'Player profiles could not be checked. Try again later.'});
        if(!result.data.players.some(p=>p.id===playerId))return respond(res,404,{error:'This player profile could not be found. Choose another profile.'});
      }catch{
        console.warn('Organiser profile workspace request did not complete');
        return respond(res,503,{error:'We couldn’t confirm your profile selection right now.'});
      }
    }
    const updated=updateSessionProfile(req,{name,playerId});
    if(!updated)return respond(res,401,{error:'Sign in again to update your profile.'});
    res.setHeader('Set-Cookie',cookie(updated.token).replace(/Max-Age=\d+$/,'Max-Age='+updated.maxAge));
    return respond(res,200,{authenticated:true,organiser:name,playerId});
  }
  const ip=String(req.headers['x-forwarded-for']||'unknown').split(',')[0];
  const now=Date.now(),bucket=attempts.get(ip);
  if(bucket&&bucket.until>now&&bucket.count>=10)return respond(res,429,{error:'Too many attempts. Try again in 15 minutes.'});
  if(attempts.size>10000)for(const [key,value] of attempts)if(value.until<now)attempts.delete(key);
  const entry=bucket&&bucket.until>now?bucket:{count:0,until:now+15*60*1000};entry.count++;attempts.set(ip,entry);
  if(!passwordMatches(req.body?.password,process.env.ACCESS_PASSWORD_HASH))return respond(res,401,{error:'Incorrect password.'});
  const name=organiserName(req.body?.organiser);
  if(req.body?.organiser!=null&&!name)return respond(res,400,{error:'Enter an organiser name of up to 60 characters.'});
  attempts.delete(ip);const remember=req.body?.remember===true;res.setHeader('Set-Cookie',cookie(sessionToken(process.env,Date.now(),remember,name),false,remember));return respond(res,200,{authenticated:true,role:'leader',organiser:name});
}
