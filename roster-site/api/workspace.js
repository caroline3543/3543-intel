import {commitAttendance} from '../server/attendanceOperation.js';
import {validateEventPlannerData} from '../server/eventPlannerValidation.js';
import {gameApiConfig} from '../server/gameApi.js';
import {gzipSync,gunzipSync} from 'node:zlib';
import {accessContext,sameOrigin,respond} from '../server/access.js';
import {validateWorkspace,WORKSPACE_ID} from '../shared/workspace.js';
function compressed(res,status,data){res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.setHeader('Content-Encoding','gzip');return res.status(status).send(gzipSync(Buffer.from(JSON.stringify(data))));}
export default async function handler(req,res){
 const access=accessContext(req);
 if(!access)return respond(res,401,{error:'Sign in again. Your pending edits stay on this device.'});
 if(access.role!=='leader'||access.workspaceId!==WORKSPACE_ID)return respond(res,403,{error:'Leader access is required.'});
 if(!['GET','POST'].includes(req.method))return respond(res,405,{error:'Method not allowed'});
 if(req.method==='POST'&&!sameOrigin(req))return respond(res,403,{error:'Open this website directly to save.'});
 const body={action:'read',workspaceId:WORKSPACE_ID,actor:access.actor,role:access.role};
 if(req.method==='GET'&&/^\d+$/.test(String(req.query?.revision||'')))body.since=Number(req.query.revision);
 const attendance=req.method==='POST' ? req.body?.attendance : null;
 if(req.method==='POST'&&!attendance){
  try{
   const input=req.body;
   if(!input||Object.keys(input).some(k=>!['revision','encoded','data'].includes(k))||!Number.isSafeInteger(input.revision)||input.revision<0)throw Error('Invalid save request.');
   const data=input.encoded?JSON.parse(gunzipSync(Buffer.from(input.encoded,'base64'),{maxOutputLength:24*1024*1024}).toString('utf8')):input.data;
   if(JSON.stringify(data).length>24*1024*1024)throw Error('Workspace is too large. Export a backup.');
   body.action='commit';body.revision=input.revision;body.data=validateEventPlannerData(validateWorkspace(data));
  }catch(e){return respond(res,400,{error:e.message||'Invalid workspace data.'});}
 }
 const config=gameApiConfig();
 if(!config)return respond(res,503,{error:'Shared storage is not configured.'});
 const {base,key,token}=config;
 async function bridge(payload){
  const response=await fetch(`${base.replace(/\/$/,'')}/functions/v1/caroline3573-workspace`,{method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:`Bearer ${key}`,'x-caroline-site-key':token},body:JSON.stringify(payload),signal:AbortSignal.timeout(attendance?5500:25000)});
  const result=await response.json();
  if (attendance && response.status>=400 && response.status!==409) throw Error('Shared storage is unavailable. Retry after checking sync.');
  return {result,status:response.status};
 }
 try{
  if(attendance){
   const result=await commitAttendance(attendance,access.actor,
    async()=>{const {result}=await bridge(body);if(!result.data)throw Error('Open the shared workspace before recording attendance.');return result;},
    async(revision,data)=>(await bridge({...body,action:'commit',revision,data:validateEventPlannerData(validateWorkspace(data))})).result);
   return respond(res,200,result);
  }
  const {result,status}=await bridge(body);
  return compressed(res,status,result);
 }catch(error){return respond(res,attendance?409:502,{error:attendance?error.message:'Shared storage is unavailable. Edits are saved on this device.'});}
}
