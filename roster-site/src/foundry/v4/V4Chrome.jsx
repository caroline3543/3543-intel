import './v4.css';
import {STAGES} from '../../../../src/services/foundryV4/readiness.js';
import {PlayerAvatar} from '../../../../src/components/players/PlayerAvatar.jsx';

// Stage navigation: free movement between the five workspaces; the current one is marked with aria-current.
export function V4Stages({view, readiness, onView}) {
  return <nav className="fv4-stages" aria-label="Planner workspaces">
    {STAGES.map(([id, label], index) => <button key={id} type="button" className="fv4-stage" aria-current={view === id ? 'step' : undefined}
      data-state={readiness.stages[id].state} aria-label={label + ': ' + readiness.stages[id].detail} onClick={() => onView(id)}>
      <span>{label}</span><i aria-hidden="true">{readiness.stages[id].state === 'done' ? '✓' : ''}</i>
    </button>)}
  </nav>;
}

// One dominant, context-aware next action. Fixed to the bottom with safe-area padding; the page reserves its height.
export function V4ActionBar({action, onAction, disabled}) {
  return <div className="fv4-bar" role="region" aria-label="Next step" data-fv4-bar>
    <div className="fv4-bar-inner">
      <small data-fv4-hint>{action.hint}</small>
      <button type="button" className="fv4-primary" disabled={disabled} onClick={() => onAction(action)} data-fv4-next>{action.label}</button>
    </div>
  </div>;
}

export const TeamChip = ({name, colour}) => <span className="fv4-chip fv4-team-chip" style={{color:colour, background:colour + '22'}}>{name}</span>;
export const Chip = ({children, tone}) => <span className="fv4-chip" data-tone={tone}>{children}</span>;

// Compact player row. Avatar falls back to initials. Language chips use the full language name. Power is raw and unknown is
// shown as "Not recorded", never 0. `actions` are accessible buttons (swap arrows, menu) with 44px targets.
export function PlayerRow({player, power, languages = [], chips = [], onOpen, actions, selected, children, ...rest}) {
  return <div className="fv4-row" data-selected={selected || undefined} {...rest}>
    <PlayerAvatar player={player} size={34}/>
    <div className="fv4-row-main">
      {onOpen ? <button type="button" className="legion-player-name" style={{background:'none',border:0,padding:0,color:'inherit',font:'inherit',textAlign:'left',minHeight:0,cursor:'pointer'}} onClick={onOpen}>{player.username || player.name}</button>
        : <div className="fv4-row-name">{player.username || player.name}</div>}
      <div className="fv4-row-meta">{languages.map(language => <Chip key={language}>{language}</Chip>)}{chips}</div>
      {children}
    </div>
    <span className="fv4-row-power" data-unknown={power == null || undefined}>{power == null ? 'Not recorded' : Number(power).toLocaleString('en-NZ')}</span>
    {actions}
  </div>;
}
