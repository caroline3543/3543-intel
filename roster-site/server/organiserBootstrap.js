// Run only from a trusted administrative context, never a public endpoint.
export async function bootstrapOwner({configuredOwnerId,authAdmin,repository}){
 if(typeof configuredOwnerId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(configuredOwnerId))throw Error('Explicit owner UUID required');
 const {data,error}=await authAdmin.getUserById(configuredOwnerId);
 if(error||data?.user?.id!==configuredOwnerId||!data.user.email_confirmed_at)throw Error('Verified owner identity required');
 // Repository must insert only, never upsert or replace an existing owner.
 return repository.insertOwner({id:configuredOwnerId,role:'owner',active:true,permissions:[],alliances:[]});
}
