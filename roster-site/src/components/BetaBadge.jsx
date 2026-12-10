import {isBetaPlanner} from '../featureFlags.js';
import './betaBadge.css';

// Small and quiet: the planner's name stays the heading. It follows the text colour, so it suits both themes.
export function BetaBadge({kind}) {
  return isBetaPlanner(kind) ? <span className="beta-badge" title="Live testing">Beta</span> : null;
}
