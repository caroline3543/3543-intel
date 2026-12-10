export async function copyPlannerText(text, clipboard=globalThis.navigator?.clipboard) {
  if(!text||!clipboard?.writeText)return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
