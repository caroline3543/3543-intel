// In-memory stand-in for /api/workspace: revision-checked commits, unchanged replies and a
// "bell" listener list that mirrors the database trigger (revision number only, never data).
import {validateWorkspace} from '../../roster-site/shared/workspace.js';
export function workspaceServer(initial=null){
 let data=initial?structuredClone(initial):null,revision=initial?1:0;
 const listeners=new Set(),log=[];
 const api={
  get data(){return data;},get revision(){return revision;},log,offline:false,
  onBell(listener){listeners.add(listener);return()=>listeners.delete(listener);},
  async request(method,input){
   if(api.offline)throw Error('Offline');
   log.push(method+(method==='GET'&&input?.revision!=null?':since':''));
   if(method==='GET'){
    if(input?.revision!=null&&input.revision===revision)return {unchanged:true,revision,updatedAt:new Date().toISOString()};
    return {data:structuredClone(data),revision,updatedAt:new Date().toISOString()};
   }
   if(input.revision!==revision)return {conflict:true,data:structuredClone(data),revision,updatedAt:new Date().toISOString()};
   validateWorkspace(input.data);
   data=structuredClone(input.data);revision++;
   for(const listener of listeners)listener(revision);
   return {data:structuredClone(data),revision,updatedAt:new Date().toISOString()};
  },
 };
 return api;
}
