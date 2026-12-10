import {sameWorkspaceValue} from './workspace.js';
const fields=['registrations','registeredUnder','teams','assignments','records'];
export function preparePlanRestoration(current,reviewed,versionIndex){
 if(!current||!reviewed||!sameWorkspaceValue(current,reviewed))throw Error('This plan changed since you opened it. Review the latest plan before restoring.');
 if(!Number.isSafeInteger(versionIndex)||versionIndex<0)throw Error('Choose a previous version.');
 const version=current.attribution?.versions?.[versionIndex];
 if(!version?.plan||typeof version.plan!=='object'||Array.isArray(version.plan))throw Error('This version is no longer available.');
 if(Object.keys(version.plan).some(key=>!fields.includes(key)))throw Error('This version contains unsupported information.');
 const next={...current};
 for(const key of fields){
  if(Object.hasOwn(version.plan,key))next[key]=structuredClone(version.plan[key]);
  else delete next[key];
 }
 return next;
}
