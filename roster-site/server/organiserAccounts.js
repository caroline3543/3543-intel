import {PERMISSIONS,can} from './organiserPolicy.js';
const roles=['organiser','viewer'];
export function validateOrganiserGrant(actor,input){
 if(!can(actor,'organisers.manage'))throw Error('Owner access required');
 if(!input||typeof input.id!=='string'||!input.id.trim()||input.id===actor.id||!roles.includes(input.role)||typeof input.active!=='boolean')throw Error('Invalid organiser grant');
 if(!Array.isArray(input.permissions)||input.permissions.some(p=>!PERMISSIONS.includes(p)||p==='organisers.manage'||(input.role==='viewer'&&p!=='players.view')))throw Error('Invalid permissions');
 if(!Array.isArray(input.alliances)||input.alliances.some(a=>typeof a!=='string'||!a.trim()||a.length>32))throw Error('Invalid alliance scope');
 return {id:input.id,role:input.role,active:input.active,permissions:[...new Set(input.permissions)],alliances:[...new Set(input.alliances)]};
}
export function organiserAccountRepository(client){
 return {async lookupAccount(id){
  const {data,error}=await client.from('caroline3573_organiser_accounts').select('id,role,active,permissions,alliances').eq('id',id).maybeSingle();
  if(error)throw Error('Account lookup unavailable');
  return data;
 }};
}
