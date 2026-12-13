// Approved relationship icons, used on every surface that shows relationships:
// works well with = user-round-check, must stay together = lock, keep apart = user-round-x.
const shapes = {
  preferred: <><circle cx="10" cy="8" r="5"/><path d="M2 21a8 8 0 0 1 13.292-6"/><path d="m16 19 2 2 4-4"/></>,
  together: <><circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/></>,
  apart: <><circle cx="10" cy="8" r="5"/><path d="M2 21a8 8 0 0 1 11.873-7"/><path d="m17 17 5 5"/><path d="m22 17-5 5"/></>,
};
export const RELATIONSHIP_LABELS = {preferred: 'Works well with', together: 'Must stay together', apart: 'Keep apart'};
export function RelationshipIcon({type, size = 14, strokeWidth = 1.8}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[type]}</svg>;
}
