import {accessContext,respond,sameOrigin} from '../server/access.js';
import {attendancePreviewConfig,gameApiConfig,isAttendancePreview} from '../server/gameApi.js';
import {commitCastleOperation,validCastleOperation} from '../server/castleOperation.js';
import {quotaRestricted} from '../server/supabaseQuota.js';

export default async function handler(req,res) {
  const access = accessContext(req);
  if (!access) return respond(res,401,{error:'Sign in again to change availability.'});
  if (access.role !== 'leader' || access.workspaceId !== '3573-leaders' || !sameOrigin(req))
    return respond(res,403,{error:'Organiser access is required.'});
  if (req.method !== 'POST') return respond(res,405,{error:'Method not allowed'});
  const draftScope = req.headers['x-caroline-draft-scope'];
  if ((draftScope !== undefined || ['batch','rally'].includes(req.body?.type)) && draftScope !== access.actor)
    return respond(res,403,{code:'draft_session_changed',error:'Sign in again to open Castle Battle.'});
  if (!validCastleOperation(req.body)) return respond(res,400,{error:'Invalid availability change.'});
  const isPreview = isAttendancePreview();
  const config = isPreview ? attendancePreviewConfig() : gameApiConfig();
  if (!config) return respond(res,503,{error:'Shared availability is not configured.'});
  const {base,key,token} = config;
  const endpoint = isPreview ? 'caroline3573-attendance-qa' : 'caroline3573-workspace';
  const deadline = Date.now()+18000;
  const bridgeResponse = payload => fetch(base+'/functions/v1/'+endpoint,{
      method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key,'x-caroline-site-key':token},
      body:JSON.stringify({...payload,workspaceId:access.workspaceId,actor:access.actor,role:access.role}),
      signal:AbortSignal.timeout(Math.max(1,deadline-Date.now())),
  });
  const bridge = async payload => {
    const response = await bridgeResponse(payload);
    if(response.status===402)throw Object.assign(Error('Shared storage is restricted.'),{status:402});
    if (!response.ok && response.status !== 409) throw Error('Shared availability unavailable.');
    return response.json();
  };
  try {
    if(!isPreview){
      const response=await bridgeResponse({action:'castle-availability',operation:req.body});
      if(response.status===402)return quotaRestricted(res);
      const result=await response.json();
      const legacy=response.status===400&&['Invalid save request','Invalid availability change.'].includes(result.error);
      const missingPatch=response.status===501&&result.code==='castle_patch_unavailable';
      if(!legacy&&!missingPatch){
        if(![200,400,409,503].includes(response.status))throw Error('Shared availability unavailable.');
        return respond(res,response.status,result);
      }
    }
    const {status,...result} = await commitCastleOperation(req.body,access.actor,
      () => bridge({action:'read',responseCompression:'gzip'}),
      (revision,data) => bridge({action:'commit',revision,data,commitAck:1,responseCompression:'gzip'}));
    return respond(res,status,result);
  } catch(error) {
    if(error.status===402)return quotaRestricted(res);
    return respond(res,503,{error:'Availability could not be confirmed. Retry the same change.'});
  }
}
