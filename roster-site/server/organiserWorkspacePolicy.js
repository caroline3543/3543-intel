import {can} from './organiserPolicy.js';
import {sameWorkspaceValue,validateWorkspace} from '../shared/workspace.js';
// Compare against a trusted snapshot at the exact commit revision.
// Until field and alliance mappings are audited, deny all other non-owner writes.
export function authorizeWorkspaceChange(account,before,after){
 try{validateWorkspace(before);validateWorkspace(after);}catch{return false;}
 if(can(account,'organisers.manage'))return true;
 if(!can(account,'prompt.edit'))return false;
 const strip=data=>{
  const copy=structuredClone(data);
  delete copy.settings.rosterExtractionInstructions;
  return copy;
 };
 if(!sameWorkspaceValue(strip(before),strip(after)))return false;
 const prompt=after.settings.rosterExtractionInstructions;
 return typeof prompt==='string'&&prompt.trim().length>0&&prompt.length<=12000;
}
