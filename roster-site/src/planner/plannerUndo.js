import {sameWorkspaceValue} from '../../shared/workspace.js';

function editablePlan(plan) {
  const {attribution, ...editable}=plan;
  return editable;
}

export function createPlannerUndo(before,after) {
  if(before.occurrenceId!==after.occurrenceId||sameWorkspaceValue(before,after))return null;
  return {previous:editablePlan(before),expected:editablePlan(after)};
}

export function undoPlannerChange(current,undo) {
  if(!sameWorkspaceValue(editablePlan(current),undo.expected))return null;
  return {...undo.previous,...(current.attribution?{attribution:current.attribution}:{})};
}
