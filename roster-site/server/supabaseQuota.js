import {respond} from './access.js';

export function quotaRestricted(res) {
 res.setHeader('Retry-After','300');
 return respond(res,503,{
  code:'storage_restricted',
  error:'Supabase has temporarily restricted shared storage. Edits stay on this device until sync resumes.'
 });
}
