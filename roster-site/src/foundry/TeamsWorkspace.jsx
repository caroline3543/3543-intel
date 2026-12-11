import {useEffect,useMemo,useRef,useState} from 'react';
import {TEAM_NAMES} from '../../../src/services/eventPlanner.js';
import {applyTeamOp,balancePreview,previewFromResult,unmetPairs,teamDefs,teamRevision,teamTotals,lastUndoable,
  registrationChanges,planReadiness,announcement,planFingerprint,validateTeamName,validateTeamColour,TEAM_PALETTE,TEAM_NAME_LIMIT} from '../../../src/services/teamPlanning.js';
import {newOperationId} from '../../../src/services/importOperations.js';
import {balanceEventSquads} from './balanceEventSquads.js';
import {copyPlannerText} from '../planner/copyPlannerText.js';
import './teamsWorkspace.css';

const REASONS={
  'stale-revision':'Another organiser changed the teams. Review the latest teams and try again.',
  'stale-preview':'The teams changed after this preview. Preview again.',
  'leader-needs-resolution':'This player leads a team. Choose what happens to the leader seat first.',
  'locked':'Locked players stay where they are. Unlock them first.',
  'locked-on-removed-team':'Unlock the players on the removed teams first.',
  'same-team':'Those players are already on that team.',
  'not-a-combatant':'Only registered combatants can join a team.',
  'changed-since':'Those players were changed after this action, so it was left as it is.',
  'already-undone':'That change was already undone.',
  'event-changed':'The event changed. Reopen the planner and try again.',
};
const reasonText=(result)=>result.message||REASONS[result.reason]||'That change could not be made.';
const SYNC_TEXT={synced:'Synced',pending:'Not shared yet',syncing:'Syncing',failed:'Sync failed. Changes stay on this device.',conflict:'Sync needs review. Changes stay on this device.'};
const compact=value=>value>=1e9?(value/1e9).toFixed(2)+'B':(value/1e6).toFixed(2)+'M';
const languageSummary=members=>{
  const counts=new Map();
  for(const m of members)for(const language of (m.languages||[]).slice(0,1))counts.set(language,(counts.get(language)||0)+1);
  return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([name,n])=>name+' '+n).join(' · ');
};

export function TeamsWorkspace({kind,isFoundry,saved,joined,allEntries,chosen,legion,format,buildingsFor,teamworkPreferences,preferencesEnabled,setPreferencesEnabled,
  start,syncState,onOp,onSavePower,onOpenBuildings,elsewhereFor=()=>[],title='Battle plan',notify=()=>{}}){
  const rev=teamRevision(saved);
  const defs=teamDefs(saved);
  const ids=defs.map(d=>d.id);
  const def=Object.fromEntries(defs.map(d=>[d.id,d]));
  const teams=saved.teams||{},leaders=saved.teamLeaders||{},locks=saved.teamLocks||{};
  const eligible=joined.filter(p=>!elsewhereFor(p.id).length);
  const assigned=joined.filter(p=>teams[p.id]&&ids.includes(teams[p.id]));
  const unassigned=joined.filter(p=>!teams[p.id]);
  const missing=joined.filter(p=>!p.hasPower);
  const totals=useMemo(()=>teamTotals(saved,joined),[saved,joined]);
  const storeKey='3573:teams-open:'+kind+':'+chosen+':'+legion;
  const [open,setOpen]=useState(()=>{try{return JSON.parse(localStorage.getItem(storeKey)||'{}')}catch{return {}}});
  useEffect(()=>{try{setOpen(JSON.parse(localStorage.getItem(storeKey)||'{}'))}catch{setOpen({})}},[storeKey]);
  const toggle=id=>setOpen(prev=>{const next={...prev,[id]:!prev[id]};try{localStorage.setItem(storeKey,JSON.stringify(next))}catch{}return next});
  const [feedback,setFeedback]=useState(''),[pending,setPending]=useState([]),[failed,setFailed]=useState('');
  const [settingsOpen,setSettingsOpen]=useState(false),[mode,setMode]=useState('even'),[count,setCount]=useState(saved.teamCount||4);
  const [weights,setWeights]=useState({}),[useSizes,setUseSizes]=useState(false),[sizes,setSizes]=useState({}),[onlyNew,setOnlyNew]=useState(false);
  const [preview,setPreview]=useState(null),[leaderPick,setLeaderPick]=useState([]),[swapPair,setSwapPair]=useState(['','']);
  const [menu,setMenu]=useState(null),[resolve,setResolve]=useState(null);
  const [select,setSelect]=useState(false),[picked,setPicked]=useState([]);
  const [editing,setEditing]=useState(null);
  const [reviewOpen,setReviewOpen]=useState(false),[style,setStyle]=useState('compact'),[draft,setDraft]=useState(null);
  const buildingMap=count=>isFoundry?buildingsFor(count):undefined;

  // A device save is confirmed only when the operation shows up in the plan we were given back.
  useEffect(()=>{
    if(!pending.length)return;
    const have=new Set((saved.teamHistory||[]).map(entry=>entry.id));
    if(pending.every(item=>have.has(item.id))){setPending([]);return}
    const timer=setTimeout(()=>{
      setPending(current=>{
        const missingOps=current.filter(item=>!have.has(item.id));
        if(missingOps.length)setFailed('Not saved. The teams changed on another device first. Review them and try again.');
        return [];
      });
    },2500);
    return ()=>clearTimeout(timer);
  },[pending,saved.teamHistory]);

  const run=(partial,{quiet=false}={})=>{
    const op={id:newOperationId(),...(partial.type==='undo'||partial.type==='identity'||partial.type==='reset-identity'?{}:{expectedRevision:rev}),...partial};
    const ctx={buildings:buildingMap(saved.teamCount||4)};
    const result=applyTeamOp(saved,op,ctx);
    if(result.status!=='applied'){setFeedback(reasonText(result));return result}
    setFeedback('');setFailed('');
    setPending(current=>[...current,{id:op.id}]);
    onOp(op,ctx.buildings);
    if(!quiet)notify(result.entry?.label||'Teams updated');
    return result;
  };
  const undoable=lastUndoable(saved);
  const nameOf=id=>joined.find(p=>p.id===id)?.name||id;

  const buildPreview=()=>{
    const base={mode,count,onlyUnassigned:onlyNew,leaderIds:[...new Set([...Object.values(leaders),...leaderPick])]};
    if(mode==='custom')base.weights=Object.fromEntries(ids.concat(TEAM_NAMES).slice(0,count).map(t=>[t,Number(weights[t]??1)]));
    if(useSizes)base.sizes=Object.fromEntries(TEAM_NAMES.slice(0,count).map(t=>[t,Number(sizes[t]??0)]));
    const map=buildingMap(count);
    let result;
    if(mode==='even'&&!useSizes&&!onlyNew){
      const joinedIds=joined.filter(p=>!elsewhereFor(p.id).length);
      const raw=balanceEventSquads({players:joinedIds,count,leaderIds:base.leaderIds.filter(id=>joinedIds.some(p=>p.id===id)),plan:saved,preferences:teamworkPreferences||{},preserveAll:false,preferencesEnabled});
      if(raw.error)result={mode,baseRevision:rev,infeasible:[raw.error],changed:[],before:totals,after:null,unassigned:[],missingPower:missing.length,result:null};
      else{
        const alloc={...saved.assignments};
        if(map)for(const [colour,members] of Object.entries(raw.members)){
          const spots=map[colour],load=spots.map(()=>0);
          for(const player of members){
            const prev=teams[player.id]===colour?spots.indexOf(saved.assignments?.[player.id]):-1;
            const index=prev>=0?prev:load.indexOf(Math.min(...load));
            alloc[player.id]=spots[index];load[index]+=player.power||0;
          }
        }
        result=previewFromResult(saved,joined,{count,teams:raw.teams,leaders:raw.leaders,assignments:alloc,mode});
        result.keepLocks=raw.locks;
      }
    }else result=balancePreview(saved,joined,base,{buildings:map});
    if(result.result)result.unmet=unmetPairs(result.result.teams,teamworkPreferences);
    setPreview(result);
  };
  const stalePreview=preview&&preview.baseRevision!==rev;
  const applyPreview=()=>{
    if(!preview?.result||stalePreview)return;
    const result=run({type:'apply-balance',result:preview.result,expectedRevision:preview.baseRevision});
    if(result.status==='applied'){setPreview(null);setSettingsOpen(false)}
  };
  useEffect(()=>{if(preview&&preview.baseRevision!==rev&&preview.mode!=='stale')setFeedback('The teams changed after this preview. Preview again.')},[rev]);// eslint-disable-line

  const changes=useMemo(()=>registrationChanges(saved,allEntries),[saved,allEntries]);
  const readiness=useMemo(()=>planReadiness(saved,joined,{foundry:isFoundry,start}),[saved,joined,isFoundry,start]);
  const fingerprint=planFingerprint(saved);
  const fresh=announcement(saved,joined,{style,title}).text;
  const isStale=draft&&draft.fingerprint!==fingerprint;
  const bodyText=draft?draft.text:fresh;
  const copy=async()=>{
    const ok=await copyPlannerText(bodyText);
    notify(ok?'Announcement copied':'Copy failed. Select the text and copy it manually.');
  };

  const hasTeams=assigned.length>0;
  const combatantCount=eligible.length;
  const syncLine=SYNC_TEXT[syncState];
  const deviceLine=failed?'Save failed':pending.length?'Saving on this device':'Saved on this device';

  const moveTo=(playerId,to,resolveLeader)=>{
    const result=run({type:'move',playerId,to,resolveLeader});
    if(result.status==='applied'){setMenu(null);setResolve(null)}
    else if(result.reason==='leader-needs-resolution')setResolve({playerId,to});
  };

  const renderPlayer=(p,team)=>{
    const isLeader=leaders[team]===p.id;
    const isOpen=menu===p.id;
    const others=ids.filter(t=>t!==team);
    return <li key={p.id} className="tw-player" data-player={p.id}>
      <div className="tw-player-row">
        {select&&<input type="checkbox" className="tw-check" aria-label={'Select '+p.name} checked={picked.includes(p.id)} onChange={e=>setPicked(cur=>e.target.checked?[...cur,p.id]:cur.filter(x=>x!==p.id))}/>}
        <div className="tw-player-main">
          <span className="tw-name">{p.name}{isLeader&&<span className="tw-tag"> Leader</span>}{locks[p.id]&&<span className="tw-tag"> Locked</span>}</span>
          <span className="tw-sub">{p.hasPower?format(p.power):'Power not recorded'}{p.languages?.length?' · '+p.languages.slice(0,2).join(', '):''}</span>
        </div>
        <div className="tw-actions">
          <button type="button" className="tw-btn" aria-pressed={!!locks[p.id]} aria-label={(locks[p.id]?'Unlock ':'Lock ')+p.name} onClick={()=>run({type:'lock',playerIds:[p.id],locked:!locks[p.id]})}>{locks[p.id]?'Unlock':'Lock'}</button>
          <button type="button" className="tw-btn" aria-expanded={isOpen} aria-label={'Move player '+p.name} onClick={()=>{setMenu(isOpen?null:p.id);setResolve(null)}}>Move</button>
        </div>
      </div>
      {isOpen&&<div className="tw-menu" role="group" aria-label={'Options for '+p.name}>
        <span className="tw-label">Move player to</span>
        <div className="tw-choices">{others.map(t=><button type="button" key={t} className="tw-btn" disabled={!!locks[p.id]} onClick={()=>moveTo(p.id,t)}><i className="tw-dot" style={{background:def[t].colour}}/>{def[t].name}</button>)}</div>
        {locks[p.id]&&<p className="tw-hint">Unlock this player before moving them.</p>}
        {resolve?.playerId===p.id&&<div className="tw-resolve" role="alert"><span>{p.name} leads {def[team].name}. Moving them clears the leader seat.</span>
          <button type="button" className="tw-btn tw-primary" onClick={()=>moveTo(p.id,resolve.to,'clear')}>Move and clear leader</button>
          <button type="button" className="tw-btn" onClick={()=>setResolve(null)}>Keep leader</button></div>}
        <label className="tw-label" htmlFor={'swap-'+p.id}>Swap with</label>
        <select id={'swap-'+p.id} className="tw-select" value="" disabled={!!locks[p.id]} onChange={e=>{if(e.target.value){const r=run({type:'swap',a:p.id,b:e.target.value});if(r.status==='applied')setMenu(null)}}}>
          <option value="">Choose a player</option>
          {assigned.filter(o=>teams[o.id]!==team&&!locks[o.id]).map(o=><option key={o.id} value={o.id}>{o.name} · {def[teams[o.id]].name}</option>)}
        </select>
        {!isLeader&&<button type="button" className="tw-btn" onClick={()=>{const r=run({type:'leader',team,playerId:p.id});if(r.status==='applied')setMenu(null)}}>Make team leader</button>}
        {isLeader&&<button type="button" className="tw-btn" onClick={()=>run({type:'leader',team,playerId:null})}>Clear team leader</button>}
      </div>}
    </li>;
  };

  return <div className="tw" data-teams-workspace>
    <header className="tw-head">
      <div>
        {!hasTeams&&<h2 className="tw-h2">Teams</h2>}
        <p className="tw-muted" data-tw-counts>{joined.length} combatants · {assigned.length} assigned{unassigned.length?' · '+unassigned.length+' unassigned':''}{missing.length?' · '+missing.length+' '+(missing.length===1?'player has':'players have')+' no power recorded':''}</p>
      </div>
      <p className="tw-status" role="status" data-tw-status aria-live="polite">{deviceLine}{syncLine&&!failed?' · '+syncLine:''}</p>
    </header>
    <p className="tw-muted" data-tw-power-shared>Troop power is shared between both legions for this event.</p>
    {!start&&joined.length>0&&<p className="tw-hint" data-tw-time>Set the battle time early so players know when to be ready.</p>}
    {(feedback||failed)&&<p className="tw-alert" role="alert">{failed||feedback}</p>}
    {saved.powerReview&&hasTeams&&<section className="tw-section" aria-label="Troop power changed" data-tw-power-review>
      <h2 className="tw-h2 tw-warn">Troop power changed for {saved.powerReview.ids.length} {saved.powerReview.ids.length===1?'player':'players'}</h2>
      <p className="tw-muted">Team balance moved from {Math.round((saved.powerReview.spreadBefore??0)*100)}% to {Math.round((saved.powerReview.spreadAfter??0)*100)}% apart. Teams are unchanged. Check they still look right.</p>
      <button type="button" className="tw-btn" onClick={()=>run({type:'review-power'})}>Mark as reviewed</button>
    </section>}
    {Object.keys(saved.powerConflicts||{}).length>0&&<section className="tw-section" aria-label="Troop power conflicts" data-tw-power-conflicts>
      <h2 className="tw-h2 tw-warn">Troop power differs between legions</h2>
      <p className="tw-muted">Two older values were found. Choose the right one for each player.</p>
      <ul className="tw-list">{Object.entries(saved.powerConflicts).map(([id,options])=>{const who=joined.find(p=>String(p.id)===id)||allEntries?.find?.(p=>String(p.id)===id);return <li key={id}>{who?.name||id}: {options.map(o=><button key={o.legion} type="button" className="tw-btn" onClick={()=>onSavePower?.(id,o.value)}>{Number(o.value).toLocaleString()} (Legion {o.legion})</button>)}</li>})}</ul>
    </section>}

    {(changes.total>0||Object.keys(saved.teamVacancies||{}).length>0)&&hasTeams&&<section className="tw-section" aria-label="Registration changes" data-tw-changes>
      <h2 className="tw-h2 tw-warn">{changes.total||Object.keys(saved.teamVacancies||{}).length} registration {(changes.total||1)===1?'change':'changes'}</h2>
      <p className="tw-muted">Everything else stays as it is. Nothing is reassigned for you.</p>
      <ul className="tw-list">
        {changes.withdrawals.map(w=><li key={w.id}>{w.name} is no longer registered. {def[w.team]?.name||w.team} has a space{w.wasLeader?' and no leader':''}{w.building?' · was at '+w.building:''}.</li>)}
        {changes.newcomers.map(n=><li key={n.id}>{n.name} is registered but has no team.</li>)}
      </ul>
      {Object.keys(saved.teamVacancies||{}).length>0&&<button type="button" className="tw-btn" onClick={()=>run({type:'review-vacancies'})}>Mark changes as reviewed</button>}
      {changes.substitutes.length>0&&<p className="tw-muted">{changes.substitutes.length} substitutes are available. Choose who steps in yourself.</p>}
    </section>}

    {!hasTeams&&<section className="tw-section" data-tw-empty>
      <h2 className="tw-h2">Create teams</h2>
      <p className="tw-muted">{combatantCount} combatants · {combatantCount-missing.length}/{combatantCount} power recorded</p>
      {missing.length>0&&<p className="tw-muted">{missing.length} {missing.length===1?'player has':'players have'} no power recorded. You can still prepare teams.</p>}
    </section>}

    <section className="tw-section" aria-label="Balance settings">
      <div className="tw-row">
        <h2 className="tw-h2">{hasTeams?'Troop power balance':'Balance settings'}</h2>
        {hasTeams&&<button type="button" className="tw-btn" aria-expanded={settingsOpen} onClick={()=>setSettingsOpen(v=>!v)}>Balance settings</button>}
      </div>
      {hasTeams&&<div className="tw-bars" data-tw-bars>{defs.map(d=>{const t=totals[d.id]||{count:0,power:0,missing:0};const max=Math.max(1,...defs.map(x=>totals[x.id]?.power||0));
        return <div className="tw-bar-row" key={d.id}><span className="tw-bar-name"><i className="tw-dot" style={{background:d.colour}}/>{d.name}</span><div className="tw-bar"><i style={{width:(t.power/max*100)+'%',background:d.colour}}/></div><span className="tw-bar-val">{compact(t.power)}</span></div>})}</div>}
      {(!hasTeams||settingsOpen)&&<div className="tw-settings" data-tw-settings>
        <label className="tw-label" htmlFor="tw-count">Number of teams</label>
        <select id="tw-count" className="tw-select" value={count} onChange={e=>{setCount(Number(e.target.value));setPreview(null)}}>{[2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}</select>
        <div className="tw-choices" role="radiogroup" aria-label="Balance mode">
          <button type="button" role="radio" aria-checked={mode==='even'} className={'tw-btn'+(mode==='even'?' tw-on':'')} onClick={()=>{setMode('even');setPreview(null)}}>Even strength</button>
          <button type="button" role="radio" aria-checked={mode==='custom'} className={'tw-btn'+(mode==='custom'?' tw-on':'')} onClick={()=>{setMode('custom');setPreview(null)}}>Custom strength</button>
        </div>
        {mode==='custom'&&<div className="tw-weights">{TEAM_NAMES.slice(0,count).map(t=>{const name=def[t]?.name||t;return <label key={t} className="tw-weight"><span>{name}</span>
          <input type="number" min="1" step="1" inputMode="numeric" aria-label={'Relative weight for '+name} className="tw-input" value={weights[t]??1} onChange={e=>{setWeights(w=>({...w,[t]:e.target.value}));setPreview(null)}}/></label>})}
          <p className="tw-muted">Weights are relative. They become percentages of total power.</p></div>}
        <details className="tw-adv" data-tw-leaders><summary>Team leaders (optional) · {new Set([...Object.values(leaders),...leaderPick]).size}/{count}</summary>
          <div className="tw-choices" role="group" aria-label="Team leaders">{eligible.map(p=>{const on=leaderPick.includes(p.id)||Object.values(leaders).includes(p.id);const full=!on&&new Set([...Object.values(leaders),...leaderPick]).size>=count;
            return <button type="button" key={p.id} className={'tw-btn'+(on?' tw-on':'')} aria-pressed={on} disabled={full||Object.values(leaders).includes(p.id)} onClick={()=>{setLeaderPick(cur=>cur.includes(p.id)?cur.filter(x=>x!==p.id):[...cur,p.id]);setPreview(null)}}>{p.name}</button>})}</div></details>
        <label className="tw-check-row"><input type="checkbox" checked={useSizes} onChange={e=>{setUseSizes(e.target.checked);setPreview(null)}}/> Set team sizes</label>
        {useSizes&&<div className="tw-weights">{TEAM_NAMES.slice(0,count).map(t=>{const name=def[t]?.name||t;return <label key={t} className="tw-weight"><span>{name}</span>
          <input type="number" min="0" step="1" inputMode="numeric" aria-label={'Players on '+name} className="tw-input" value={sizes[t]??''} onChange={e=>{setSizes(w=>({...w,[t]:e.target.value}));setPreview(null)}}/></label>})}</div>}
        <label className="tw-check-row"><input type="checkbox" checked={preferencesEnabled} onChange={e=>{setPreferencesEnabled(e.target.checked);setPreview(null)}}/> Keep preferred teammates together and mix languages</label>
        {hasTeams&&<label className="tw-check-row"><input type="checkbox" checked={onlyNew} onChange={e=>{setOnlyNew(e.target.checked);setPreview(null)}}/> Only place unassigned players</label>}
        {hasTeams&&<details className="tw-adv" data-tw-swap-teams><summary>Swap two teams</summary>
          <div className="tw-choices"><select className="tw-select tw-assign" aria-label="First team" value={swapPair[0]} onChange={e=>setSwapPair([e.target.value,swapPair[1]])}><option value="">First team</option>{defs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
            <select className="tw-select tw-assign" aria-label="Second team" value={swapPair[1]} onChange={e=>setSwapPair([swapPair[0],e.target.value])}><option value="">Second team</option>{defs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
            <button type="button" className="tw-btn" disabled={!swapPair[0]||!swapPair[1]||swapPair[0]===swapPair[1]} onClick={()=>{const r=run({type:'swap-teams',a:swapPair[0],b:swapPair[1]});if(r.status==='applied')setSwapPair(['',''])}}>Swap teams</button></div>
          <p className="tw-muted">Players exchange teams. Leaders go with their players. Buildings and instructions stay in place.</p></details>}
        <p className="tw-muted">Locked players, manually moved players and leaders stay where they are.</p>
        <button type="button" className="tw-btn tw-primary" disabled={eligible.length<count} onClick={buildPreview}>Preview teams</button>
        {eligible.length<count&&<p className="tw-hint">Add at least {count} combatants to prepare {count} teams.</p>}
      </div>}
      {preview&&<div className="tw-preview" data-tw-preview role="region" aria-label="Team preview">
        {preview.infeasible.length>0?<ul className="tw-list tw-warn">{preview.infeasible.map(m=><li key={m}>{m}</li>)}</ul>:<>
          <p className="tw-muted">Preview only. Nothing changes until you apply.</p>
          <table className="tw-table"><thead><tr><th>Team</th><th>Now</th><th>After</th></tr></thead><tbody>
            {TEAM_NAMES.slice(0,preview.result?.teamCount||count).map(t=><tr key={t}><td><i className="tw-dot" style={{background:def[t]?.colour}}/>{def[t]?.name||t}</td>
              <td>{preview.before?.[t]?preview.before[t].count+' · '+compact(preview.before[t].power):'–'}</td><td>{preview.after?.[t]?preview.after[t].count+' · '+compact(preview.after[t].power):'–'}</td></tr>)}
          </tbody></table>
          <p className="tw-muted" data-tw-preview-summary>{preview.changed.length} {preview.changed.length===1?'player moves':'players move'}{preview.unassigned.length?' · '+preview.unassigned.length+' unassigned':''}{preview.missingPower?' · '+preview.missingPower+' without power':''}{preview.unmet?' · '+preview.unmet+' preferred '+(preview.unmet===1?'pairing is':'pairings are')+' split':''}</p>
        </>}
        {stalePreview&&<p className="tw-alert" role="alert">The teams changed after this preview. Preview again.</p>}
        <div className="tw-choices">
          {preview.result&&<button type="button" className="tw-btn tw-primary" disabled={stalePreview||!preview.changed.length&&preview.result.teamCount===saved.teamCount} onClick={applyPreview}>Apply teams</button>}
          <button type="button" className="tw-btn" onClick={()=>setPreview(null)}>Cancel</button>
        </div>
      </div>}
    </section>

    {unassigned.length>0&&hasTeams&&<section className="tw-section" aria-label="Unassigned players" data-tw-unassigned>
      <h2 className="tw-h2">Unassigned <span className="tw-muted">{unassigned.length}</span></h2>
      <ul className="tw-players">{unassigned.map(p=><li className="tw-player" key={p.id}><div className="tw-player-row"><div className="tw-player-main"><span className="tw-name">{p.name}</span><span className="tw-sub">{p.hasPower?format(p.power):'Power not recorded'}</span></div>
        <select className="tw-select tw-assign" aria-label={'Assign '+p.name+' to a team'} value="" onChange={e=>{if(e.target.value)run({type:'move',playerId:p.id,to:e.target.value})}}><option value="">Assign to…</option>{defs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></div></li>)}</ul>
    </section>}

    {hasTeams&&<section className="tw-section" aria-label="Teams">
      <div className="tw-row"><h2 className="tw-h2">Teams</h2>
        <div className="tw-choices">
          {undoable&&<button type="button" className="tw-btn" data-tw-undo onClick={()=>run({type:'undo',target:undoable.id})}>Undo {undoable.label.toLowerCase()}</button>}
          <button type="button" className="tw-btn" aria-pressed={select} onClick={()=>{setSelect(v=>!v);setPicked([])}}>{select?'Done':'Select players'}</button>
        </div></div>
      {select&&<div className="tw-bulk" role="toolbar" aria-label="Selected players"><span>{picked.length} selected</span>
        <select className="tw-select" aria-label="Move selected players to" value="" disabled={!picked.length} onChange={e=>{if(e.target.value){const r=run({type:'bulk-move',playerIds:picked,to:e.target.value});if(r.status==='applied'){setPicked([]);if(r.skipped?.length)setFeedback(r.skipped.length+' left in place: locked players and team leaders are not moved in bulk.')}}}}><option value="">Move to…</option>{defs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <button type="button" className="tw-btn" disabled={!picked.length} onClick={()=>run({type:'lock',playerIds:picked,locked:true})}>Lock</button>
        <button type="button" className="tw-btn" disabled={!picked.length} onClick={()=>run({type:'lock',playerIds:picked,locked:false})}>Unlock</button></div>}
      {defs.map(d=>{
        const members=assigned.filter(p=>teams[p.id]===d.id).sort((a,b)=>Number(b.hasPower)-Number(a.hasPower)||(b.power||0)-(a.power||0)||a.name.localeCompare(b.name));
        const t=totals[d.id]||{count:0,power:0,missing:0};const leader=leaders[d.id];const isOpen=!!open[d.id];
        const langs=languageSummary(members);
        return <div className="tw-panel" key={d.id} data-team={d.id}>
          <div className="tw-teamhead">
            <button type="button" className="tw-teambtn" aria-expanded={isOpen} aria-controls={'tw-body-'+d.id} onClick={()=>toggle(d.id)}>
              <span className="tw-teamtitle"><i className="tw-dot" style={{background:d.colour}}/>{d.name}</span>
              <span className="tw-sub">{t.count} {t.count===1?'player':'players'} · {compact(t.power)}{t.missing?' · '+t.missing+' power not recorded':''}{leader?' · Leader '+nameOf(leader):''}</span>
              {langs&&<span className="tw-sub tw-lang">{langs}</span>}
            </button>
            <button type="button" className="tw-btn" aria-label={'Edit team '+d.name} onClick={()=>setEditing({id:d.id,name:d.name,colour:d.colour})}>Edit</button>
          </div>
          {isOpen&&<ul className="tw-players" id={'tw-body-'+d.id}>{members.length?members.map(p=>renderPlayer(p,d.id)):<li className="tw-sub tw-empty">No players on this team yet.</li>}</ul>}
        </div>;
      })}
    </section>}

    {hasTeams&&<section className="tw-section" aria-label="Review and share" data-tw-review>
      <div className="tw-choices tw-footer">
        {isFoundry&&<button type="button" className="tw-btn" onClick={onOpenBuildings}>Assign buildings</button>}
        <button type="button" className="tw-btn tw-primary" aria-expanded={reviewOpen} onClick={()=>setReviewOpen(v=>!v)}>Review plan</button>
      </div>
      {reviewOpen&&<div className="tw-review">
        {readiness.blockers.length>0&&<><h3 className="tw-h3">Needs attention</h3><ul className="tw-list" data-tw-blockers>{readiness.blockers.map(b=><li key={b}>{b}</li>)}</ul></>}
        {readiness.warnings.length>0&&<><h3 className="tw-h3">Optional</h3><ul className="tw-list tw-muted" data-tw-warnings>{readiness.warnings.map(b=><li key={b}>{b}</li>)}</ul></>}
        {readiness.ready&&<p className="tw-ok">No blockers. The plan can be shared.</p>}
        <div className="tw-choices" role="radiogroup" aria-label="Announcement format">
          <button type="button" role="radio" aria-checked={style==='compact'} className={'tw-btn'+(style==='compact'?' tw-on':'')} onClick={()=>{setStyle('compact');setDraft(null)}}>Compact</button>
          <button type="button" role="radio" aria-checked={style==='detailed'} className={'tw-btn'+(style==='detailed'?' tw-on':'')} onClick={()=>{setStyle('detailed');setDraft(null)}}>Detailed</button>
        </div>
        {isStale&&<p className="tw-alert" role="alert" data-tw-stale>The plan changed since this announcement was written. <button type="button" className="tw-link" onClick={()=>setDraft(null)}>Use the current plan</button></p>}
        <textarea className="tw-text" rows={style==='detailed'?14:9} aria-label="Announcement" value={bodyText} onChange={e=>setDraft({text:e.target.value,fingerprint:draft?.fingerprint??fingerprint})}/>
        <button type="button" className="tw-btn tw-primary" onClick={copy}>Copy announcement</button>
      </div>}
    </section>}

    {editing&&<TeamDialog slot={saved} editing={editing} onClose={()=>setEditing(null)} onApply={(name,colour)=>{const r=run({type:'identity',team:editing.id,name,colour});if(r.status==='applied')setEditing(null);return r}} onReset={()=>{const r=run({type:'reset-identity',team:editing.id});if(r.status==='applied')setEditing(null)}}/>}
  </div>;
}

function TeamDialog({slot,editing,onClose,onApply,onReset}){
  const ref=useRef(null);
  const [name,setName]=useState(editing.name),[colour,setColour]=useState(editing.colour),[hex,setHex]=useState(editing.colour);
  useEffect(()=>{const el=ref.current;if(el&&!el.open){try{el.showModal()}catch{el.setAttribute('open','')}}},[]);
  const nameCheck=validateTeamName(name,slot,editing.id),colourCheck=validateTeamColour(colour,slot,editing.id);
  const pickColour=value=>{setHex(value);const v=validateTeamColour(value,slot,editing.id);if(v.ok)setColour(v.value)};
  const unchanged=nameCheck.ok&&colourCheck.ok&&nameCheck.value===editing.name&&colourCheck.value===editing.colour.toUpperCase();
  return <dialog ref={ref} className="tw-dialog" aria-labelledby="tw-edit-title" onCancel={onClose} onClose={onClose}>
    <h2 className="tw-h2" id="tw-edit-title">Edit team</h2>
    <div className="tw-preview-chip"><i className="tw-dot" style={{background:colourCheck.ok?colourCheck.value:'#5b6b7c'}}/>{nameCheck.ok?nameCheck.value:'Team name'}</div>
    <label className="tw-label" htmlFor="tw-name">Team name</label>
    <input id="tw-name" className="tw-input" maxLength={TEAM_NAME_LIMIT} value={name} onChange={e=>setName(e.target.value)} aria-invalid={!nameCheck.ok}/>
    {!nameCheck.ok&&<p className="tw-warn" role="alert">{nameCheck.error}</p>}
    <label className="tw-label" htmlFor="tw-colour">Team colour</label>
    <input id="tw-colour" className="tw-input tw-colour" type="color" value={colourCheck.ok?colourCheck.value.toLowerCase():'#000000'} onChange={e=>pickColour(e.target.value)}/>
    <div className="tw-swatches" role="group" aria-label="Suggested colours">{TEAM_PALETTE.map(c=><button type="button" key={c} className="tw-swatch" style={{background:c}} aria-label={'Use colour '+c} aria-pressed={colourCheck.ok&&colourCheck.value===c} onClick={()=>pickColour(c)}/>)}</div>
    <details className="tw-adv"><summary>Advanced</summary><label className="tw-label" htmlFor="tw-hex">HEX colour</label><input id="tw-hex" className="tw-input" value={hex} onChange={e=>pickColour(e.target.value)} aria-invalid={!colourCheck.ok}/></details>
    {!colourCheck.ok&&<p className="tw-warn" role="alert">{colourCheck.error}</p>}
    {colourCheck.warnings?.map(w=><p className="tw-warn" key={w}>{w}</p>)}
    <div className="tw-choices tw-dialog-actions">
      <button type="button" className="tw-btn" onClick={onReset}>Reset</button>
      <button type="button" className="tw-btn" onClick={onClose}>Cancel</button>
      <button type="button" className="tw-btn tw-primary" disabled={!nameCheck.ok||!colourCheck.ok||unchanged} onClick={()=>onApply(nameCheck.value,colourCheck.value)}>Apply changes</button>
    </div>
  </dialog>;
}
