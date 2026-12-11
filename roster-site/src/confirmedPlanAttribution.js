import {assignPlanOrganisers,attributionIdentity} from '../shared/organiserAttribution.js';

export function confirmedPlanAttribution(working,confirmed) {
  if(!working||!confirmed||working.occurrenceId!==confirmed.occurrenceId)return undefined;
  return confirmed.attribution;
}

// What the organiser sees. The shared copy is authoritative, but an assignment this device has saved
// and not yet had confirmed is shown now, using the same rules the server applies when it confirms it.
// If the rules cannot be applied (no organiser name, or a profile that is no longer available) nothing
// is invented: the shared attribution is shown and the failed save is reported elsewhere.
export function displayedPlanAttribution(working,confirmed,players,profile,now=Date.now()) {
  // With no shared copy to compare against (not joined yet, or a first load), the plan's own saved attribution is
  // still shown, so an organiser who was already assigned never appears as "No organiser".
  const shared=confirmed?confirmedPlanAttribution(working,confirmed):working?.attribution;
  const request=working?.organiserAssignment;
  if(!request||!profile?.name)return shared;
  try{
    const editor=attributionIdentity({organiser:profile.name,playerId:profile.playerId,actor:'this-device'},players);
    return assignPlanOrganisers(shared,request,players,editor,now)||shared;
  }catch{return shared;}
}
