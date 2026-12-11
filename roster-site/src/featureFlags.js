// Planners that are still in live testing. Delete a line (or set it to false) to remove that planner's
// Beta badge everywhere it appears; nothing else needs to change.
export const BETA_PLANNERS = Object.freeze({foundry:true});

export const isBetaPlanner = kind => BETA_PLANNERS[kind] === true;

// Foundry V4 guided planner (Players, Strategy, Teams, Plan, Review). Build-time only: off in production builds.
export const FOUNDRY_V4 = import.meta.env?.VITE_FOUNDRY_V4 === '1';
export const isFoundryV4 = kind => FOUNDRY_V4 && kind === 'foundry';
