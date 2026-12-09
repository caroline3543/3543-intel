export function confirmedPlanAttribution(working,confirmed) {
  if(!working||!confirmed||working.occurrenceId!==confirmed.occurrenceId)return undefined;
  return confirmed.attribution;
}
