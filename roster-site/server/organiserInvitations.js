import {can} from './organiserPolicy.js';
import {validateOrganiserGrant} from './organiserAccounts.js';
export async function inviteOrganiser({actor,email,role,permissions,alliances,authAdmin,repository}){
 if(!can(actor,'organisers.manage'))throw Error('Owner access required');
 if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw Error('Invalid email');
 // Validate all grants before sending email.
 validateOrganiserGrant(actor,{id:'pending-invite',role,permissions,alliances,active:false});
 const {data,error}=await authAdmin.inviteUserByEmail(email.trim());
 if(error||!data?.user?.id)throw Error('Invitation failed');
 const row=validateOrganiserGrant(actor,{id:data.user.id,role,permissions,alliances,active:false});
 // If insertion fails, the invited identity has no application access.
 return repository.insertPending(row);
}
