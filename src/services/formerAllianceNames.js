import {FORMER_ALLIANCE_NAMES} from './state3573Alliances.js';

/** The current tag for an alliance that has been renamed; every other value is returned unchanged. */
export function currentAllianceTag(tag) {
  if (typeof tag !== 'string') return tag;
  const renamed = FORMER_ALLIANCE_NAMES[tag.trim().toUpperCase()];
  return renamed ?? tag;
}

const renameValues = map => {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return map;
  let changed = false;
  const next = {};
  for (const [key, value] of Object.entries(map)) {
    const renamed = currentAllianceTag(value);
    if (renamed !== value) changed = true;
    next[key] = renamed;
  }
  return changed ? next : map;
};

/**
 * Re-labels a renamed alliance (RKG -> BAD) in saved workspace data: players'
 * current alliance, TAL legion hosts and event plans. Pure and idempotent, and it
 * returns the SAME object when nothing needs to change, so it is safe to run on
 * every load. Alliance history, archives and notes are deliberately left alone.
 * A plan whose new key already exists is left under its old key rather than
 * overwriting the plan that is already there.
 */
export function renameFormerAlliances(workspace) {
  if (!workspace || typeof workspace !== 'object') return workspace;
  let next = workspace;
  const set = patch => { next = {...next, ...patch}; };

  if (Array.isArray(workspace.players) && workspace.players.some(player => currentAllianceTag(player?.allianceTag) !== player?.allianceTag)) {
    set({players: workspace.players.map(player => {
      const tag = currentAllianceTag(player?.allianceTag);
      return tag === player?.allianceTag ? player : {...player, allianceTag: tag};
    })});
  }

  const teams = workspace.talPlan?.teams;
  if (Array.isArray(teams) && teams.some(team => currentAllianceTag(team?.host) !== team?.host)) {
    set({talPlan: {...workspace.talPlan, teams: teams.map(team => {
      const host = currentAllianceTag(team?.host);
      return host === team?.host ? team : {...team, host};
    })}});
  }

  const foundry = workspace.foundry;
  if (foundry && typeof foundry === 'object') {
    const registeredUnder = renameValues(foundry.registeredUnder);
    let eventPlans = foundry.eventPlans;
    if (eventPlans && typeof eventPlans === 'object') {
      const renamedPlans = {};
      let changed = false;
      for (const [key, plan] of Object.entries(eventPlans)) {
        let targetKey = key;
        try {
          const slot = JSON.parse(key);
          if (Array.isArray(slot) && typeof slot[1] === 'string' && currentAllianceTag(slot[1]) !== slot[1]) {
            const candidate = JSON.stringify([slot[0], currentAllianceTag(slot[1]), ...slot.slice(2)]);
            if (!Object.hasOwn(eventPlans, candidate) && !Object.hasOwn(renamedPlans, candidate)) targetKey = candidate;
          }
        } catch { /* not a planner key */ }
        const under = plan && typeof plan === 'object' ? renameValues(plan.registeredUnder) : undefined;
        const nextPlan = under !== undefined && under !== plan.registeredUnder ? {...plan, registeredUnder: under} : plan;
        if (targetKey !== key || nextPlan !== plan) changed = true;
        renamedPlans[targetKey] = nextPlan;
      }
      if (changed) eventPlans = renamedPlans;
    }
    if (registeredUnder !== foundry.registeredUnder || eventPlans !== foundry.eventPlans) {
      set({foundry: {...foundry, ...(registeredUnder !== foundry.registeredUnder ? {registeredUnder} : {}), eventPlans}});
    }
  }
  return next;
}
