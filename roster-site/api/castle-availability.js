import {accessContext,respond,sameOrigin} from '../server/access.js';
import {attendancePreviewConfig,gameApiConfig,isAttendancePreview} from '../server/gameApi.js';
import {commitCastleOperation} from '../server/castleOperation.js';

export default async function handler(req,res) {
  const access = accessContext(req);
  if (!access) return respond(res,401,{error:'Sign in again to change availability.'});
  if (access.role !== 'leader' || access.workspaceId !== '3573-leaders' || !sameOrigin(req))
    return respond(res,403,{error:'Organiser access is required.'});
  if (req.method !== 'POST') return respond(res,405,{error:'Method not allowed'});
  const isPreview = isAttendancePreview();
  const config = isPreview ? attendancePreviewConfig() : gameApiConfig();
  if (!config) return respond(res,503,{error:'Shared availability is not configured.'});
  const {base,key,token} = config;
  const endpoint = isPreview ? 'caroline3573-attendance-qa' : 'caroline3573-workspace';
  const deadline = Date.now()+18000;
  const bridge = async payload => {
    const response = await fetch(base+'/functions/v1/'+endpoint,{
      method:'POST',headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key,'x-caroline-site-key':token},
      body:JSON.stringify({...payload,workspaceId:access.workspaceId,actor:access.actor,role:access.role}),
      signal:AbortSignal.timeout(Math.max(1,deadline-Date.now())),
    });
    if (!response.ok && response.status !== 409) throw Error('Shared availability unavailable.');
    return response.json();
  };
  try {
    const {status,...result} = await commitCastleOperation(req.body,access.actor,
      () => bridge({action:'read'}),(revision,data) => bridge({action:'commit',revision,data}));
    return respond(res,status,result);
  } catch {
    return respond(res,503,{error:'Availability could not be confirmed. Retry the same change.'});
  }
}
