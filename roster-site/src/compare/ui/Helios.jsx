import {TYPES,TYPE_LABELS,selectionLabel,ruleLabel,matchingRuleApplies,selectionValid} from '../troops.js';
import {heliosSelection} from '../engine.js';
import {Id,slotStyle,pctText,plural} from './parts.jsx';

const Icon={
 infantry:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z"/></svg>,
 lancer:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14.5 17.5 6-6V4h-7.5l-6 6M13 19l-2 2-2-2M5 14l-2 2 2 2M2 22l4-4M9.5 5.5 3 12l3 3"/></svg>,
 marksman:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>,
};
const CLS={infantry:'inf',lancer:'lan',marksman:'mar'};
const RULE_HELP=(sel)=>{
 const names=sel.types.map(k=>TYPE_LABELS[k]);const others=TYPES.filter(k=>!sel.types.includes(k)).map(k=>TYPE_LABELS[k]);
 const list=names.join(' and ');
 return sel.exact?'Players with '+list+' and no '+others.join(' or ')+'.':'Players with '+list+', who may also have '+others.join(' or ')+'.';
};

export function Helios({rows,uiState,setUi}){
 const h=uiState.helios,sel=heliosSelection(h);
 const set=patch=>setUi({helios:{...h,...patch}});
 const toggle=k=>set({types:h.types.includes(k)?h.types.filter(x=>x!==k):TYPES.filter(t=>t===k||h.types.includes(t))});
 const maxRoster=Math.max(1,...rows.map(r=>r.source.rosterSize));
 const players=uiState.heliosScale!=='percent';
 const valid=selectionValid(sel);
 const anyIncomplete=rows.some(r=>r.helios.totals.incomplete>0);
 return <section id="cmp-helios" className="cmp-sec" aria-labelledby="cmp-helios-h">
  <header><h2 id="cmp-helios-h">Helios troops</h2></header>
  <h3 style={{fontSize:14,color:'var(--muted)',fontWeight:500}}>Total confirmed Helios players</h3>
  <div className="cmp-stats" data-testid="helios-totals">{rows.map((r,i)=>{const t=r.helios.totals;return <div key={r.source.id}>
   <Id source={r.source} i={i}/><div className="cmp-big">{t.confirmed}</div>
   <small>of {plural(t.roster,'player')} · {pctText(t.pct)}</small>
   {t.noInformation===t.roster&&t.roster>0&&<small className="cmp-flag" style={{display:'block'}}>No troop information recorded</small>}
  </div>;})}</div>
  <div className="cmp-hsplit">
   <div>
    <h3>Compare Helios combinations</h3>
    <div className="seg" role="group" aria-label="Comparison mode" style={{marginTop:8}}>
     <button type="button" aria-pressed={h.mode==='types'} onClick={()=>set({mode:'types'})}>Troop types</button>
     <button type="button" aria-pressed={h.mode==='count'} onClick={()=>set({mode:'count'})}>Number of types</button>
    </div>
    {h.mode==='types'?<>
     <p className="muted" style={{marginTop:10,fontSize:13}}>Choose the troop types players must have. Select more than one to find players with all of them.</p>
     <div className="cmp-tiles" role="group" aria-label="Troop types">{TYPES.map(k=><button type="button" key={k} className={'cmp-tile '+CLS[k]} aria-pressed={h.types.includes(k)} onClick={()=>toggle(k)}>
      <span className="chk" aria-hidden="true">{h.types.includes(k)?'✓':''}</span>{Icon[k]}<span>{TYPE_LABELS[k]}</span><small>{h.types.includes(k)?'Selected':'Not selected'}</small></button>)}</div>
     {matchingRuleApplies(sel)&&<div role="group" aria-label="Matching rule">
      <div className="seg" style={{display:'flex'}}>
       <button type="button" className="grow" aria-pressed={!h.exact} onClick={()=>set({exact:false})}>Including other types</button>
       <button type="button" className="grow" aria-pressed={!!h.exact} onClick={()=>set({exact:true})}>Only selected types</button>
      </div>
      <p className="muted" style={{marginTop:6,fontSize:13}}>{RULE_HELP(sel)}</p></div>}
    </>:<>
     <p className="muted" style={{marginTop:10,fontSize:13}}>Choose exactly how many Helios troop types a player has, whichever types they are.</p>
     <div className="cmp-tiles" role="group" aria-label="Number of Helios types">{[1,2,3].map(n=><button type="button" key={n} className="cmp-tile cnt" aria-pressed={h.count===n} onClick={()=>set({count:n})}>
      <span className="chk" aria-hidden="true">{h.count===n?'✓':''}</span><span className="n">{n}</span><span>Helios {n===1?'type':'types'}</span></button>)}</div>
     <p className="muted" style={{fontSize:13}}>{h.count===1?'Infantry only, Lancer only or Marksman only.':h.count===2?'Any two types, with the third confirmed not Helios.':'All three types confirmed Helios.'}</p>
    </>}
   </div>
   <div aria-live="polite" data-testid="helios-results">
    {!valid?<p className="muted" style={{paddingTop:6}}>Select at least one troop type to see results.</p>:<>
     <div className="row between"><div><h3>{selectionLabel(sel)}</h3><small>{ruleLabel(sel)}</small></div>
      <div className="seg" role="group" aria-label="Bar scale">
       <button type="button" aria-pressed={players} onClick={()=>setUi({heliosScale:'players'})}>Players</button>
       <button type="button" aria-pressed={!players} onClick={()=>setUi({heliosScale:'percent'})}>Percentage</button></div></div>
     {rows.map((r,i)=>{const m=r.helios.match;const w=players?m.matching/maxRoster*100:(m.pct??0);
      return <div className="cmp-result" key={r.source.id}>
       <div className="top"><Id source={r.source} i={i}/><span><b className="cmp-big num" style={{fontSize:25}}>{m.matching}</b>{'  '}<small className="num">{pctText(m.pct)} of roster</small></span></div>
       <div className="cmp-track" role="img" aria-label={r.source.short+': '+m.matching+' of '+m.roster+' players, '+pctText(m.pct)}><i className={'cmp-fill k'+(i%4)} style={{...slotStyle(i),width:Math.min(100,w)+'%'}}/></div>
       <small className="num">{m.matching} of {plural(m.roster,'player')}{m.incomplete>0&&<span className="cmp-flag"> · {m.incomplete} with incomplete troop information</span>}</small>
       {m.state==='confirmed-zero'&&<small style={{display:'block'}}>Confirmed: no players match.</small>}
       {m.state==='zero-unconfirmed'&&<small className="cmp-flag" style={{display:'block'}}>0 confirmed matches. {plural(m.possible,'player')} with unknown troop types could match.</small>}
       {m.state==='matches'&&m.possible>0&&<small className="cmp-flag" style={{display:'block'}}>{plural(m.possible,'more player')} could match once troop information is complete.</small>}
      </div>;})}
     <small className="muted">{players?'Bars use the largest roster ('+maxRoster+' players) as the full width.':'Bars use a fixed 0–100% scale.'}</small>
    </>}
   </div>
  </div>
  <details><summary>{anyIncomplete?'Some troop information is missing':'About Helios troop information'}</summary>
   <div>{rows.map((r,i)=>{const t=r.helios.totals,m=r.helios.match;return <p key={r.source.id} style={{margin:'6px 0'}}><Id source={r.source} i={i}/> · {t.roster-t.incomplete} of {t.roster} fully assessed · {t.incomplete} incomplete{t.noInformation?' ('+t.noInformation+' with none recorded)':''}{valid&&m.possible>0?' · '+m.possible+' could change the current result':''}</p>;})}
    <p className="muted" style={{marginTop:8}}>Only confirmed Helios troops are counted. If a troop type has not been recorded for a player, it is treated as unknown, never as “not Helios”, and that player is left out of matches that depend on it. Real quantities may therefore be higher than shown. Helios status is never guessed from furnace level or power.</p>
    <p className="muted" style={{marginTop:8}}>Troop types come from our Members records and from troop tiers entered in Intelligence. Alliance lookups from the game service do not include troop types, so looked-up alliances show as unknown.</p></div>
  </details>
 </section>;
}
