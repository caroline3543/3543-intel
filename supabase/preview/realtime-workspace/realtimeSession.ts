// Issues the receive-only Realtime session used by leaders. It is a genuine Supabase Auth session
// for one service user whose app_metadata (settable only with the service role) names the workspace,
// so the website never holds a JWT signing secret and this works with any project key algorithm.
// The realtime.messages policy accepts exactly one private topic for this claim.
export const REALTIME_TOPIC='workspace:3573-leaders';
const EMAIL='realtime-3573-leaders@caroline.invalid';
const REUSE_UNTIL_MS=20*60*1000;
let cached:{token:string;expiresAt:number}|null=null;
type AuthClient={auth:{admin:{generateLink:Function;updateUserById:Function}}};
type AnonClient={auth:{verifyOtp:Function}};
export async function realtimeSession(admin:AuthClient,anon:AnonClient,now=Date.now()){
 // Auth rate-limits token verification per IP, and every leader shares this function's address.
 if(cached&&cached.expiresAt-now>REUSE_UNTIL_MS)return {...cached,topic:REALTIME_TOPIC};
 const link=await admin.auth.admin.generateLink({type:'magiclink',email:EMAIL});
 if(link.error)throw link.error;
 const user=link.data.user,hash=link.data.properties?.hashed_token;
 if(!user?.id||!hash)throw Error('Realtime session unavailable');
 if(user.app_metadata?.workspace!=='3573-leaders'){
  const updated=await admin.auth.admin.updateUserById(user.id,{app_metadata:{workspace:'3573-leaders'}});
  if(updated.error)throw updated.error;
 }
 const verified=await anon.auth.verifyOtp({token_hash:hash,type:'magiclink'});
 const session=verified.data?.session;
 if(verified.error||!session?.access_token||!Number.isFinite(session.expires_at))throw verified.error||Error('Realtime session unavailable');
 cached={token:session.access_token,expiresAt:session.expires_at*1000};
 return {...cached,topic:REALTIME_TOPIC};
}
export function resetRealtimeSessionCache(){cached=null;}
