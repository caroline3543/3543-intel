// Foundry programme R13: battle timeline A2. Horizontal proportional 0–60 axis, independent parallel blocks,
// uninterrupted continuing assignments, translucent team colour with a solid leading edge, sticky time axis and lane
// labels, by team / building / phase over the same data, direct tap to edit, optional drag with an accessible
// alternative, visual handover links and explicit deferred / intentional / unassigned states. Mobile scrolls
// horizontally instead of shrinking labels.
import {useState,useRef} from 'react';
import {BUILDING, BUILDINGS, PHASES, BATTLE_END} from '../../../../src/services/foundry/battlefield.js';
import {blocksForTeam, blocksForBuilding} from '../../../../src/services/foundry/plan.js';

const STATE_LABEL = {defend: '', gather: 'Gather', looting: 'Loot', floater: 'Floater', gathering: 'Gather', unassigned: 'Needs review', undefended: 'Leave undefended', decide: 'Decide in battle'};
const pct = m => (m / BATTLE_END * 100) + '%';

export function Timeline({expanded=false,tl, defs, view, onView, selected, onSelect, readOnly = false, onDrop, filter = 'all', onFilter, memberCounts = {}}) {
  const dialog=useRef(null);
  const [large,setLarge]=useState(false);
  const [drag, setDrag] = useState(null);
  const colour = Object.fromEntries(defs.map(d => [d.id, d.colour]));
  const name = Object.fromEntries(defs.map(d => [d.id, d.name]));
  const teams = defs.filter(d => filter === 'all' || filter === d.id);
  const blockLabel = (b, laneKind) => {
    if (b.kind === 'defend') return laneKind === 'building' ? [b.team, ...(b.shared || [])].map(t => name[t]).join(' + ') : BUILDING[b.building].short + (b.shared?.length ? ' · with ' + b.shared.map(t => name[t]).join(', ') : '');
    if (b.kind === 'gather') return 'Gather · Workshops' + (b.players ? ' (' + b.players.length + ')' : '');
    return (laneKind === 'team' && b.building ? BUILDING[b.building].short + ' · ' : '') + STATE_LABEL[b.kind];
  };
  const Block = ({b, laneKind}) => {
    const c = b.team ? colour[b.team] : '#8C9AA8';
    const handover = tl.links.find(l=>l.building===b.building && l.at===b.start && l.to===b.team);
    const text = (handover?'↳ ':'')+blockLabel(b, laneKind);
    const aria = (b.building ? BUILDING[b.building].name : '') + (b.team ? ', ' + name[b.team] + ' team' + (b.shared?.length ? ', shared with ' + b.shared.map(t => name[t]).join(' and ') : '') : '') + ', ' + b.start + ' to ' + b.end + ' minutes' + (b.kind !== 'defend' ? ', ' + STATE_LABEL[b.kind] : '');
    return <button type="button" className="fb-event" disabled={readOnly} title={handover?name[handover.from]+" → "+name[handover.to]:aria} data-kind={b.kind} data-active={!!selected && selected === b.building || undefined}
      style={{'--c': c, left: pct(b.start), width: `calc(${pct(b.end - b.start)} - 2px)`}} aria-label={aria}
      draggable={!readOnly && b.kind === 'defend' && !!onDrop} onDragStart={e => { setDrag(b); e.dataTransfer.setData('text/plain', b.id); }} onDragEnd={() => setDrag(null)}
      onClick={() => onSelect?.(b.building, b)}><span style={{marginLeft:'clamp(0px, calc(var(--pan, 0px) - '+(b.start/(b.end-b.start)*100)+'%), calc(100% - 112px))'}}>{text}</span></button>;
  };
  // Explicit handover connectors: where a block ends because the building passes on, a pill at that minute names the
  // next owner (or the intentional state) in that owner's colour.
  const connectors = (blocks) => blocks.flatMap(b => {
    if (!b.building || b.end >= BATTLE_END) return [];
    const link = tl.links.find(l => l.building === b.building && l.at === b.end && l.from === b.team);
    const mark = tl.markers.find(m => m.building === b.building && m.at === b.end && m.from === b.team);
    if (!link && !mark) return [];
    const text = link ? '→ ' + name[link.to] : mark.needsHandover ? '! Handover' : mark.state === 'decide' ? '? Decide' : '− Undefended';
    return [<span key={'c' + b.id} className="fv-conn" data-kind={link ? 'handover' : mark.state} style={{left: pct(b.end), '--c': link ? colour[link.to] : '#B2C1D0'}}
      aria-label={BUILDING[b.building].name + ' at ' + b.end + ' minutes: ' + (link ? 'handed over to ' + name[link.to] : STATE_LABEL[mark.state] || 'needs a handover')}>{text}</span>];
  });
  const Lane = ({label, sub, blocks, laneKind, team, ariaLabel, empty}) => <div className="fb-line" data-drop={drag && team && drag.team !== team ? 'ok' : undefined}
    onDragOver={e => { if (drag && team && drag.team !== team) e.preventDefault(); }} onDrop={e => { e.preventDefault(); if (drag && team) onDrop?.(drag, team); setDrag(null); }}>
    <div className="fb-label" aria-label={ariaLabel}>{label}{sub && <small>{sub}</small>}</div>
    {empty ? <div className="fv-emptylane">{empty}</div> : <div className="fb-track">{blocks.map(b => <Block key={b.id} b={b} laneKind={laneKind}/>)}{laneKind === 'team' && connectors(blocks)}</div>}
  </div>;
  // Lanes stack only when blocks overlap in time, so parallel duties never obscure each other.
  const pack = blocks => { const lanes = []; for (const b of blocks) { const lane = lanes.find(l => l.every(x => x.end <= b.start || x.start >= b.end)); if (lane) lane.push(b); else lanes.push([b]); } return lanes; };
  const handovers = tl.links.map(l => ({...l, text: BUILDING[l.building].short + ': ' + name[l.from] + ' → ' + name[l.to] + ' at ' + l.at + ' min'}))
    .concat(tl.markers.map(m => ({...m, text: BUILDING[m.building].short + ' at ' + m.at + ' min: ' + (m.needsHandover ? 'handover needed' : STATE_LABEL[m.state].toLowerCase())})));
  return <section className="fb-timeline" aria-label="Battle timeline">
    <div className="fb-row"><h3 className="fb-h3">Battle timeline</h3>
      {!expanded&&<button className="fb-link" type="button" onClick={()=>{setLarge(true);dialog.current.showModal()}}>Full screen</button>}
    </div>
    {!expanded&&<dialog className="fv-large" ref={dialog} onClose={()=>setLarge(false)} aria-label="Full-screen battle timeline">
      <button type="button" className="fb-btn" onClick={()=>dialog.current.close()}>Close</button>
      {large&&<Timeline expanded {...{tl,defs,view,onView,selected,readOnly,onDrop,filter,onFilter,memberCounts}} onSelect={(id,b)=>{dialog.current.close();onSelect?.(id,b)}}/>}
    </dialog>}
    <div className="fb-toolbar">
      <select className="fb-select" aria-label="Timeline view" value={view} onChange={e => onView(e.target.value)}>{[['team', 'By team'], ['building', 'By building'], ['phase', 'By phase']].map(([id, l]) =>
        <option key={id} value={id}>{l}</option>)}</select>
      {onFilter && <select className="fb-select" aria-label="Show teams" value={filter} onChange={e => onFilter(e.target.value)}><option value="all">All teams</option>{defs.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
    </div>
    <small className="fv-swipe">Swipe across to see all 60 minutes →</small>
    <div className="fb-scroll" onScroll={e=>e.currentTarget.style.setProperty('--pan',e.currentTarget.scrollLeft+'px')} tabIndex={0} aria-label="Timeline, scroll horizontally">
      <div className="fb-calendar">
        <div className="fb-axis"><div className="fb-label">Minutes</div><div className="fb-ticks"><div className="fv-phasebar"><b>Opening</b><b>Expansion</b><b>Final</b></div>{[0, 15, 30, 45, 60].map(n => <span key={n} style={{left: pct(n)}}>{n}</span>)}</div></div>
        {view === 'team' && teams.map(d => {
          const lanes = pack(blocksForTeam(tl, d.id));
          if (!lanes.length) return <div className="fb-group" key={d.id}><Lane team={d.id} laneKind="team" blocks={[]} ariaLabel={d.name + ' team'} label={<b style={{color: d.colour}}>{d.name}</b>} sub={(memberCounts[d.id] ?? 0) + ' players'} empty="No building responsibilities"/></div>;
          return <div className="fb-group" key={d.id}>{lanes.map((blocks, i) =>
            <Lane key={i} team={d.id} laneKind="team" blocks={blocks} ariaLabel={d.name + ' team'} label={i ? '' : <b style={{color: d.colour}}>{d.name}</b>} sub={i ? '' : (memberCounts[d.id] ?? 0) + ' players'}/>)}</div>;
        })}
        {view === 'team' && tl.blocks.some(b=>!b.team) && <div className="fb-group">{pack(tl.blocks.filter(b=>!b.team)).map((blocks,i)=><Lane key={i} label={i?'':'No team'} laneKind="team" blocks={blocks} ariaLabel="No team"/>)}</div>}
        {view === 'building' && BUILDINGS.filter(b => filter === 'all' || tl.blocks.some(x => x.building === b.id && x.team === filter)).map(b =>
          <div className="fb-group" key={b.id}><Lane laneKind="building" blocks={blocksForBuilding(tl, b.id).filter(x => filter === 'all' || x.team === filter || !x.team)} label={b.short} sub={b.perMinute + '/min'} ariaLabel={b.name}/></div>)}
        {view === 'phase' && PHASES.map(p => {
          const starting = tl.blocks.filter(b => b.start === p.start && (filter === 'all' || b.team === filter));
          return <div className="fb-group" key={p.id}><h4 className="fb-phase">{p.start}–{p.end} min · {p.label}{p.id !== 'opening' && <small> · changes starting now; continuing duties shown in By team</small>}</h4>
            {starting.length ? starting.map(b => <Lane key={b.id} laneKind="team" blocks={[b]} label={b.team ? <b style={{color: colour[b.team]}}>{name[b.team]}</b> : 'Unassigned'} ariaLabel={b.team ? name[b.team] : 'No team'}/>) : <p className="fb-muted fb-pad">No changes start in this phase.</p>}</div>;
        })}
      </div>
    </div>
    {handovers.length > 0 && <ul className="fb-handovers" aria-label="Handovers">{handovers.map(h => <li key={h.building + h.at} data-needs={h.needsHandover || undefined}><span aria-hidden="true" style={{color:colour[h.from]}}>↳</span> {h.text}</li>)}</ul>}
    {!readOnly && onDrop && <p className="fb-muted">Select a building to edit its assignment.</p>}
  </section>;
}
