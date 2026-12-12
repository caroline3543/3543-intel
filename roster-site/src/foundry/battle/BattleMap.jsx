// Foundry programme R12: battlefield map. Points (circle area ∝ points/min), Coverage (team symbols and dashed
// geographic connectors, not routes) and Combined. Neutral before assignment; suggested drawn dashed.
import {BUILDINGS, MAP_VIEWBOX, PHASES} from '../../../../src/services/foundry/battlefield.js';

const NEUTRAL = '#5B6B7C';
export function BattleMap({resolved, defs = [], phase = 'opening', mode = 'combined', selected, onSelect, suggested = null, caption, compact = false}) {
  const colour = Object.fromEntries(defs.map(d => [d.id, d.colour]));
  const name = Object.fromEntries(defs.map(d => [d.id, d.name]));
  const rows = resolved?.[phase] || {};
  const radius = b => 6 + Math.sqrt(b.perMinute) * 0.42;
  const held = {};
  for (const b of BUILDINGS) { const r = rows[b.id]; if (r?.state === 'assigned') (held[r.team] ??= []).push(b); }
  const lines = mode === 'points' ? [] : Object.entries(held).flatMap(([team, list]) => list.slice(1).map((b, i) => [team, list[i], b]));
  const label = b => { const r = rows[b.id]; if (!r || r.state === 'closed') return 'not yet open'; if (r.state === 'assigned') return name[r.team] + ' team'; return {unassigned: 'needs review', undefended: 'leave undefended', decide: 'decide in battle'}[r.state]; };
  return <figure className="fb-map" data-map-mode={mode} data-map-phase={phase}>
    <svg viewBox={`0 0 ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`} role="group" aria-label={'Battlefield, ' + (PHASES.find(p => p.id === phase)?.label || '') + ' phase. Approximate reference positions.'}>
      <rect x="4" y="4" width={MAP_VIEWBOX.width - 8} height={MAP_VIEWBOX.height - 8} rx="14" fill="#141E28" stroke="#2B3948"/>
      {lines.map(([team, a, b]) => <line key={team + a.id + b.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colour[team]} strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="4 4"/>)}
      {BUILDINGS.map(b => {
        const r = rows[b.id] || {state: 'closed'};
        const c = r.state === 'assigned' ? colour[r.team] : NEUTRAL;
        const s = suggested?.[b.id];
        const closed = r.state === 'closed';
        return <g key={b.id} className="fb-node" tabIndex={onSelect ? 0 : -1} role={onSelect ? 'button' : 'img'} aria-pressed={onSelect ? selected === b.id : undefined}
          aria-label={b.name + ', ' + b.perMinute + ' points per minute, ' + label(b)}
          onClick={() => onSelect?.(b.id)} onKeyDown={e => { if (onSelect && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(b.id); } }}>
          <circle cx={b.x} cy={b.y} r={mode === 'coverage' ? 13 : radius(b)} fill={c} fillOpacity={closed ? 0.06 : r.state === 'assigned' ? 0.22 : 0.1}
            stroke={selected === b.id ? '#D8B66D' : c} strokeWidth={selected === b.id ? 2.5 : 1.4}
            strokeDasharray={closed || r.state === 'decide' || s ? '3 3' : r.state === 'undefended' ? '1 3' : undefined}/>
          {mode !== 'points' && r.state === 'assigned' && <text x={b.x} y={b.y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill={c}>{(name[r.team] || '?').slice(0, 1)}</text>}
          {r.state === 'unassigned' && mode !== 'points' && <text x={b.x} y={b.y + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#D8B66D">!</text>}
          {!compact && <text x={b.x} y={b.y + (mode === 'coverage' ? 13 : radius(b)) + 11} textAnchor="middle" fontSize="9.5" fill={closed ? '#6F7E8D' : '#C9D3DD'}>{b.short}</text>}
          {!compact && mode !== 'coverage' && <text x={b.x} y={b.y + (mode === 'coverage' ? 13 : radius(b)) + 21} textAnchor="middle" fontSize="8.5" fill="#8C9AA8">{b.perMinute}/min</text>}
        </g>;
      })}
    </svg>
    <figcaption className="fb-legend">
      {defs.filter(d => held[d.id]).map(d => <span key={d.id}><i style={{background: d.colour}}/>{d.name}</span>)}
      <span><i className="fb-dashed"/>Decide in battle / not open</span>
      <span><i className="fb-dotted"/>Leave undefended</span>
      <span className="fb-muted">{caption || 'Approximate reference positions. Lines show which buildings share a team, not routes.'}</span>
    </figcaption>
  </figure>;
}
