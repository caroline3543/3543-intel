// Foundry programme R12: battlefield map. Points (circle area ∝ points/min), Coverage (team symbols and dashed
// geographic connectors, not routes) and Combined. Neutral before assignment; suggested drawn dashed.
import {useRef,useState} from 'react';
import {BUILDINGS, MAP_VIEWBOX, PHASES} from '../../../../src/services/foundry/battlefield.js';

const NEUTRAL = '#5B6B7C';
export function BattleMap({resolved, defs = [], phase = 'opening', mode: initialMode = 'combined', exportTitle, gathering, selected, onSelect, suggested = null, caption, compact = false, large = false}) {
  const [mode,setMode]=useState(initialMode);
  const [full,setFull]=useState(false);
  const dialog=useRef(null);
  const [error,setError]=useState('');
  const svg=useRef(null);
  const symbol=team=>String(defs.findIndex(d=>d.id===team)+1);
  const colour = Object.fromEntries(defs.map(d => [d.id, d.colour]));
  const name = Object.fromEntries(defs.map(d => [d.id, d.name]));
  const rows = resolved?.[phase] || {};
  const radius = b => Math.sqrt(b.perMinute) * 0.56;
  const held = {};
  for (const b of BUILDINGS) { const r = rows[b.id]; if (r?.state === 'assigned') for (const t of [r.team, ...(r.shared || [])]) (held[t] ??= []).push(b); }
  const lines = mode === 'points' ? [] : Object.entries(held).flatMap(([team, list]) => list.slice(1).map((b, i) => [team, list[i], b]));
  const label = b => { const r = rows[b.id]; if (!r || r.state === 'closed') return 'not yet open'; if (r.state === 'assigned') return [r.team, ...(r.shared || [])].map(t => name[t]).join(' and ') + (r.shared?.length ? ' teams' : ' team'); return {unassigned: 'needs review', undefended: 'leave undefended', decide: 'decide in battle'}[r.state]; };
  async function download() {
    const phaseInfo=PHASES.find(p=>p.id===phase);
    const image=new Image();
    const copy=svg.current.cloneNode(true);
    copy.setAttribute('width','1080'); copy.setAttribute('height','1095');
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'}));
    try {
      setError(''); image.src=url; await image.decode();
      const lines=[];
      for(const b of BUILDINGS) {
        const r=rows[b.id];
        if(!r||r.state==='closed') continue;
        const previous=resolved[PHASES[PHASES.indexOf(phaseInfo)-1]?.id]?.[b.id];
        const from=previous?.team && previous.team!==r.team?' · from '+name[previous.team]:'';
        lines.push([b.short+' · '+(r.team?symbol(r.team)+'  ':'')+label(b)+from,colour[r.team]||'#C9D3DD']);
      }
      if(phase==='final' && gathering && name[gathering.team]) lines.push(['Workshops · '+name[gathering.team]+(gathering.scope==='players'?' · selected players':' · whole team'),colour[gathering.team]]);
      const canvas=document.createElement('canvas');
      canvas.width=1080; canvas.height=1240+lines.length*50;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#101720';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#F0F3F7';ctx.font='600 32px system-ui';ctx.fillText(exportTitle,32,46,1016);
      ctx.fillStyle='#D8B66D';ctx.font='26px system-ui';
      ctx.fillText(phaseInfo.label+' · '+phaseInfo.start+'–'+phaseInfo.end+' min · Approximate positions',32,88);
      ctx.drawImage(image,0,100);
      lines.forEach(([text,c],i)=>{ctx.fillStyle=c;ctx.fillText(text,36,1230+i*50,1008)});
      const a=document.createElement('a');a.download='Foundry-'+phase+'.png';a.href=canvas.toDataURL();a.click();
    } catch { setError('Couldn’t save the map. Try again.'); }
    finally {URL.revokeObjectURL(url);}
  }
  return <figure className="fb-map" data-map-mode={mode} data-map-phase={phase}>
    {!compact&&<div className="fv-maptools">
      <select className="fb-select" aria-label="Map layers" value={mode} onChange={e=>setMode(e.target.value)}>
        {[['points','Points'],['coverage','Coverage'],['combined','Points and coverage']].map(([id,l])=><option key={id} value={id}>{l}</option>)}</select>
      {!large&&<button type="button" className="fb-btn" onClick={()=>{setFull(true);dialog.current?.showModal()}}>Expand</button>}
    </div>}
    {!large&&<dialog ref={dialog} className="fv-large" aria-label="Full-screen battlefield" onClose={()=>setFull(false)}>
      <div className="fb-row"><b>Battlefield · {PHASES.find(p=>p.id===phase)?.label}</b><button type="button" className="fb-btn" onClick={()=>dialog.current.close()}>Close</button></div>
      {full&&<div className="fv-largemap"><BattleMap large {...{resolved,defs,phase,gathering,selected,suggested,caption}} mode={mode} onSelect={onSelect?id=>{dialog.current.close();onSelect(id)}:undefined}/></div>}
    </dialog>}
    <svg fontFamily="system-ui,sans-serif" ref={svg} viewBox={`0 0 ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`} role="group" aria-label={'Battlefield, ' + (PHASES.find(p => p.id === phase)?.label || '') + ' phase. Approximate reference positions.'}>
      <rect x="4" y="4" width={MAP_VIEWBOX.width - 8} height={MAP_VIEWBOX.height - 8} rx="14" fill="#141E28" stroke="#2B3948"/>
      {lines.map(([team, a, b]) => <line key={team + a.id + b.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colour[team]} strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="4 4"/>)}
      {BUILDINGS.map(b => {
        const r = rows[b.id] || {state: 'closed'};
        const c = r.state === 'assigned' ? colour[r.team] : NEUTRAL;
        const s = suggested?.[b.id];
        const above=['proto1','repair2'].includes(b.id);
        const x=b.id==='repair1'?43:b.id==='repair2'?314:b.x;
        const top=b.y+(above? -1:1)*((mode==='coverage'?13:radius(b))+14)-(above&&mode!=='coverage'?10:0);
        const closed = r.state === 'closed';
        return <g key={b.id} className="fb-node" tabIndex={onSelect ? 0 : -1} role={onSelect ? 'button' : 'img'} aria-pressed={onSelect ? selected === b.id : undefined}
          aria-label={b.name + ', ' + b.perMinute + ' points per minute, ' + label(b)}
          onClick={() => onSelect?.(b.id)} onKeyDown={e => { if (onSelect && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(b.id); } }}>
          <circle cx={b.x} cy={b.y} r="23" fill="transparent"/>
          <circle cx={b.x} cy={b.y} r={mode === 'coverage' ? 13 : radius(b)} fill={c} fillOpacity={closed ? 0.06 : r.state === 'assigned' ? 0.22 : 0.1}
            stroke={selected === b.id ? '#D8B66D' : c} strokeWidth={selected === b.id ? 2.5 : 1.4}
            strokeDasharray={closed?'2 5':s?'6 3':r.state==='decide'?'4 2' : r.state === 'undefended' ? '1 3' : undefined}/>
          {r.shared?.map((t, i) => <circle key={t} cx={b.x} cy={b.y} r={(mode === 'coverage' ? 13 : radius(b)) + 4 + i * 4} fill="none" stroke={colour[t]} strokeWidth="1.6"/>)}
          {mode !== 'points' && r.state === 'assigned' && <text x={b.x} y={b.y + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill={c}>{[r.team, ...(r.shared || [])].map(symbol).join('+')}</text>}
          {r.state === 'unassigned' && mode !== 'points' && <text x={b.x} y={b.y + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#D8B66D">!</text>}
          {['closed','undefended','decide'].includes(r.state)&&<text x={b.x} y={b.y+4} textAnchor="middle" fontSize="12" fill="#B2C1D0">{{closed:'·',undefended:'−',decide:'?'}[r.state]}</text>}
          {!compact&&<text x={x} y={top} textAnchor="middle" fontSize="13" fontWeight="600" fill={closed?'#A8B5C3':'#F0F3F7'}>{b.short}</text>}
          {!compact&&mode!=='coverage'&&<text x={x} y={top+13} textAnchor="middle" fontSize="11" fill="#B2C1D0">{b.perMinute}/min</text>}
        </g>;
      })}
    </svg>
    <figcaption className="fb-legend">
      {defs.filter(d => held[d.id]).map(d => <span key={d.id}><i style={{background: d.colour}}/>{symbol(d.id)} · {d.name}</span>)}
      {suggested&&<span>Dashed · Suggested</span>}
      <details className="fv-key"><summary>Map key and scoring</summary>
        <p>! Needs a team · ? Decide in battle · − Leave undefended · Dotted ring with a dot inside · Opens later</p>
        <p>{caption} Positions are approximate. Lines connect buildings assigned to the same team. Travel routes are unknown.</p>
        <p>Circle area shows points per minute in Points and Combined.</p>
      </details>
      {exportTitle && <button type="button" className="fb-btn" onClick={download}>Save phase map</button>}
      {error && <span role="alert">{error}</span>}
    </figcaption>
  </figure>;
}
