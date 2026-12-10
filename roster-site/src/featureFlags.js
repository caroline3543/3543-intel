// Planners that are still in live testing. Delete a line (or set it to false) to remove that planner's
// Beta badge everywhere it appears; nothing else needs to change.
export const BETA_PLANNERS = Object.freeze({foundry:true});

export const isBetaPlanner = kind => BETA_PLANNERS[kind] === true;
