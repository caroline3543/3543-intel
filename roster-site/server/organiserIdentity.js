// Server-only adapter. Inject authenticated Supabase client and trusted account lookup.
export async function resolveOrganiserIdentity({token,auth,lookupAccount}){
 if(typeof token!=='string'||!token.trim()||token.length>16384||typeof auth?.getUser!=='function'||typeof lookupAccount!=='function')return null;
 try{
  const {data,error}=await auth.getUser(token);
  const id=data?.user?.id;
  if(error||typeof id!=='string'||!id)return null;
  const account=await lookupAccount(id);
  if(account?.id!==id||account.active!==true||!['owner','organiser','viewer'].includes(account.role))return null;
  return {id,active:true,role:account.role,permissions:Array.isArray(account.permissions)?[...account.permissions]:[],alliances:Array.isArray(account.alliances)?[...account.alliances]:[]};
 }catch{return null;}
}
