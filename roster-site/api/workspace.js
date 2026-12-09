import {quotaRestricted} from '../server/supabaseQuota.js';
import {commitAttendance} from '../server/attendanceOperation.js';
import {validateEventPlannerData} from '../server/eventPlannerValidation.js';
import {attendancePreviewConfig,gameApiConfig,isAttendancePreview} from '../server/gameApi.js';
import {gzipSync,gunzipSync} from 'node:zlib';
import {accessContext,sameOrigin,respond} from '../server/access.js';
import {validateWorkspace,WORKSPACE_ID} from '../shared/workspace.js';
import {hasOrganiserCommand,ORGANISER_COMMIT_ACTION} from '../shared/organiserAttribution.js';
function compressed(res,status,data){res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.setHeader('Content-Encoding','gzip');return res.status(status).send(gzipSync(Buffer.from(JSON.stringify(data))));}
export default async function handler(req,res){
 const access=accessContext(req);
 if(!access)return respond(res,401,{error:'Sign in again. Your pending edits stay on this device.'});
 if(access.role!=='leader'||access.workspaceId!==WORKSPACE_ID)return respond(res,403,{error:'Leader access is required.'});
 if(!['GET','POST'].includes(req.method))return respond(res,405,{error:'Method not allowed'});
 if(req.method==='POST'&&!sameOrigin(req))return respond(res,403,{error:'Open this website directly to save.'});
 const body={action:'read',workspaceId:WORKSPACE_ID,actor:access.actor,role:access.role};
 if(req.method==='GET'&&/^\d+$/.test(String(req.query?.revision||'')))body.since=Number(req.query.revision);
 if(req.query?.delta==='1'&&Number.isSafeInteger(body.since))body.deltaVersion=1;
 const attendance=req.method==='POST' ? req.body?.attendance : null;
 if(req.method==='POST'&&!attendance){
  try{
   const input=req.body;
   if(!input||Object.keys(input).some(k=>!['revision','encoded','data'].includes(k))||!Number.isSafeInteger(input.revision)||input.revision<0)throw Error('Invalid save request.');
   const data=input.encoded?JSON.parse(gunzipSync(Buffer.from(input.encoded,'base64'),{maxOutputLength:24*1024*1024}).toString('utf8')):input.data;
   if(JSON.stringify(data).length>24*1024*1024)throw Error('Workspace is too large. Export a backup.');
   body.data=validateEventPlannerData(validateWorkspace(data));
   // Older workspace bundles reject this action before they can store a raw command.
   body.action=hasOrganiserCommand(body.data)?ORGANISER_COMMIT_ACTION:'commit';
   body.revision=input.revision;
   body.organiserIdentity={organiser:access.organiser,playerId:access.playerId};
   if(req.query?.ack==='1')body.commitAck=1;
  }catch(e){return respond(res,400,{error:e.message||'Invalid workspace data.'});}
 }
 const preview=attendancePreviewConfig();
 const config=isAttendancePreview()?preview:gameApiConfig();
 if(!config)return respond(res,503,{error:'Shared storage is not configured.'});
 if(!preview&&!attendance)body.responseCompression='gzip';
 const {base,key,token}=config;
 const endpoint=preview?'caroline3573-attendance-qa':'caroline3573-workspace';
 const deadline=Date.now()+26000;
 async function bridge(payload){
  const response=await fetch(`${base.replace(/\/$/,'')}/functions/v1/${endpoint}`,{method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:`Bearer ${key}`,'x-caroline-site-key':token},body:JSON.stringify(payload),signal:AbortSignal.timeout(attendance?Math.max(1,Math.min(14000,deadline-Date.now())):25000)});
  if(response.status===402)return {status:402,result:null};
  const result=await response.json();
  if (attendance && response.status>=400 && response.status!==409) throw Error(response.status===503?'Attendance storage is busy. Tap Retry to check or complete the same save.':'Unable to save attendance. Tap Retry to try the same save again.');
  return {result,status:response.status};
 }
 try{
  if(attendance){
   async function attendanceBridge(fields){
    const {status,result}=await bridge({...body,...fields});
    if(status===402)throw Object.assign(Error('Shared storage is temporarily restricted.'),{status});
    return result;
   }
   const result=await commitAttendance(attendance,access.actor,
    scope=>attendanceBridge({...scope,action:'attendance-snapshot'}),
    patch=>attendanceBridge({...patch,action:'attendance-commit'}),
    {name:access.organiser,playerId:access.playerId});
   return respond(res,200,result);
  }
  const {result,status}=await bridge(body);
  if(status===402)return quotaRestricted(res);
  if(body.action===ORGANISER_COMMIT_ACTION&&status===400&&result?.error==='Invalid save request')
   return respond(res,503,{error:'Shared storage cannot confirm organiser changes yet. Review the shared plan before retrying.'});
  return compressed(res,status,result);
 }catch(error){if(error.status===402)return quotaRestricted(res);return respond(res,attendance?409:502,{error:attendance?(['TimeoutError','AbortError'].includes(error.name)?'Attendance storage is taking too long. Tap Retry to check or complete the same save.':error.message):'Shared storage is unavailable. Edits are saved on this device.'});}
}
