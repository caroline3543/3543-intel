import {useState} from 'react';
import {BUILDINGS, MAP_SIZE} from '../../../../src/services/foundryV4/buildings.js';

// Schematic battlefield. Marker positions are measured from the supplied reference (docs/foundry-v4/references/battlefield-map.png);
// no territory geometry is drawn because none was specified. Marker colour is the owning team's colour, the same colour used in
// the priority rows, the team cards and the instructions.
export function BattleMap({owners, ranked = [], colours, names, active = [], phase}) {
  const {width, height} = MAP_SIZE;
  const [open, setOpen] = useState(false);
  const visible = BUILDINGS.filter(item => phase === 'main' || item.phase === 'opening');
  return <figure className="fv4-map" data-expanded={open || undefined} aria-label={'Battlefield map, ' + (phase === 'main' ? 'after 15 minutes' : 'first 15 minutes')}>
    <svg viewBox={'-30 -50 ' + (width + 60) + ' ' + (height + 130)} role="img" aria-label="Building positions coloured by responsible team">
      {visible.map(item => {
        const team = owners[item.id], isRanked = ranked.includes(item.id) || Boolean(team), colour = team ? colours[team] : '#7B8491', ignored = !isRanked;
        const label = item.short;
        return <g key={item.id} transform={'translate(' + item.x + ' ' + item.y + ')'} opacity={ignored ? .55 : 1}>
          <rect x="-26" y="-26" width="52" height="52" rx="8" transform="rotate(45)" fill={team ? colour + '33' : 'none'} stroke={colour} strokeWidth="4" strokeDasharray={ignored || !team ? '8 7' : undefined}/>
          {team && <circle r="9" fill={colour}/>}
          {open && <text y="54" textAnchor="middle" className="fv4-map-label">{label}</text>}
          {open && team && <text y="82" textAnchor="middle" className="fv4-map-team" fill={colour}>{names[team] || team}</text>}
        </g>;
      })}
    </svg>
    <figcaption><button type="button" className="fv4-link fv4-map-toggle" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Hide labels' : 'Show labels'}</button>{active.map(team => <span key={team} className="fv4-map-key"><i style={{background:colours[team]}}/>{names[team] || team}</span>)}<span className="fv4-map-key"><i className="fv4-map-ign"/>No team</span></figcaption>
  </figure>;
}
