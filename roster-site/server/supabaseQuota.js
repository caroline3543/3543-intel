import {respond} from './access.js';

export function quotaRestricted(res) {
 res.setHeader('Retry-After','300');
 return respond(res,503,{
  code:'storage_restricted',
  error:'Saving changes is temporarily limited. Try again when saving becomes available.'
 });
}
