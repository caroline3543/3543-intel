import {accessContext,sameOrigin,respond} from '../server/access.js';
import {presenceRecord} from '../server/organiserPresence.js';
import {exchangePresence} from '../server/presenceStore.js';
export default async function handler(req,res){
 if(req.method!=='POST')return respond(res,405,{error:'Method not supported.'});
 const access=accessContext(req);
 if(!access||!sameOrigin(req))return respond(res,403,{error:'Sign in to view organiser activity.'});
 let record;
 try{record=presenceRecord(access,req.body);}catch{return respond(res,400,{error:'Invalid organiser activity.'});}
 const url=process.env.KV_REST_API_URL,token=process.env.KV_REST_API_TOKEN;
 if(!url||!token)return respond(res,503,{error:'Live activity is temporarily unavailable.'});
 try{
  const people=await exchangePresence(async(script,keys,args)=>{
   const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(['EVAL',script,keys.length,...keys,...args]),signal:AbortSignal.timeout(4000)});
   if(!response.ok)throw Error('Presence unavailable');
   const result=await response.json();
   if(result.error)throw Error('Presence unavailable');
   return result.result;
  },record);
  return respond(res,200,{people});
 }catch{return respond(res,503,{error:'Live activity is temporarily unavailable. You can still edit your plan.'});}
}
