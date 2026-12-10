import {CarolineButton,CarolineIcon as Icon,CarolineNotice,ServiceSummary} from './CarolineControls.jsx';
import {useEffect,useRef,useState} from 'react';
import {WorkspaceSync,downloadDeviceBackup} from './WorkspaceSync.jsx';
import {PortableLeadership} from './PortableLeadership.jsx';
import {LeadershipBackup} from './LeadershipBackup.jsx';
import {relativeTime,workspaceServices,workspaceBackupRisk,connectionLabel} from './workspaceState.js';
import './workspace.css';

function Row({icon,children,onClick,disabled,expanded,href}) {
  const tail=href?'external':expanded===undefined?'next':'down';
  const content=<><Icon name={icon}/><span>{children}</span><Icon name={tail}/></>;
  return href?<a className="ws-row" href={href} target="_blank" rel="noopener noreferrer">{content}</a>:
    <button type="button" className="ws-row" onClick={onClick} disabled={disabled} aria-expanded={expanded}>{content}</button>;
}
export function WorkspaceOptions({sync,data,status,membership,schedule,action,refreshNotice,progress,refreshResult,refreshLog,refreshTimes,localStatus,refreshing,sheet,onSheetSync,updateWorkspace,saveTransfer,onRefresh,onReview,onExport,exporting,canExportFiltered,canExportTal,onPublish,onJoin,onRetry,onResolve,onClose,returnFocus,onLogout,onHelp,onAlliance}) {
  const panel=useRef(null), close=useRef(onClose);
  close.current=onClose;
  const [section,setSection]=useState(null), [confirm,setConfirm]=useState(false);
  const alliances=[...new Set((data.players||[]).map(player=>player.allianceTag).filter(Boolean))].sort();
  const [exportAlliance,setExportAlliance]=useState('');
  const needsSettings=['unpublished','join'].includes(sync.mode)||Boolean(sync.conflicts?.length);
  useEffect(()=>{
    const previous=returnFocus??document.activeElement, element=panel.current, overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    element.querySelector('button')?.focus();
    function key(event){
      if(event.key==='Escape'){event.preventDefault();close.current();}
      if(event.key!=='Tab')return;
      const controls=[...element.querySelectorAll('button:not(:disabled),a[href],summary,select:not(:disabled),input:not(:disabled)')].filter(el=>el.getClientRects().length);
      const first=controls[0], last=controls.at(-1);
      if(!element.contains(document.activeElement)){event.preventDefault();(event.shiftKey?last:first)?.focus();}
      else if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    }
    document.addEventListener('keydown',key);
    return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',key);if(previous?.isConnected)previous.focus();};
  },[]);
  const last=relativeTime(sync.updatedAt),lastSynced=relativeTime(sync.checkedAt);
  const risk=workspaceBackupRisk(sync,data);
  // Retrieval and saving are different events. The device-recorded times describe what the
  // provider returned; the workspace's lastApiRefresh only says when a refresh was last
  // written to the shared workspace, so it is a fallback and is labelled as such.
  const lastRefresh=refreshTimes?.lastSuccess||refreshLog.find(item=>item.succeeded?.length)?.at||data.settings?.lastApiRefresh?.at;
  const lastSavedToWorkspace=data.settings?.lastApiRefresh?.at;
  const lastAttempt=refreshTimes?.lastAttempt;
  const lastComplete=refreshTimes?.lastComplete;
  const failedSinceSuccess=lastAttempt&&lastRefresh&&Date.parse(lastAttempt)>Date.parse(lastRefresh)+1000;
  const when=value=>new Date(value).toLocaleString();
  const states=workspaceServices({sync,sheet,refreshing,refreshResult,lastRefresh});
  const toggle=key=>setSection(value=>value===key?null:key);
  const refresh=membership.refresh;
  return <div className="ws-overlay" onClick={onClose}><section className="ws-panel" ref={panel} role="dialog" aria-modal="true" aria-labelledby="workspace-title" onClick={e=>e.stopPropagation()}>
    <header className="ws-header"><h2 id="workspace-title">Workspace</h2><button type="button" aria-label="Close Workspace" onClick={onClose}><Icon name="close"/></button></header>
    <section className="ws-card ws-refresh" aria-labelledby="ws-refresh-title">
      <div className="ws-card-heading"><h3 id="ws-refresh-title"><Icon name="refresh"/>Player data</h3>
        {lastRefresh&&<span title={when(lastRefresh)}>Last retrieved {relativeTime(lastRefresh)}</span>}</div>
      {failedSinceSuccess&&<p className="ws-attempt-note" role="status">Latest attempt {relativeTime(lastAttempt)} did not retrieve new player data.</p>}
      <CarolineButton className="ws-refresh-primary" disabled={action.disabled} onClick={onRefresh}>
        <Icon name="refresh"/>{refreshing?'Refreshing player data…':action.label==='Retry failed updates'?'Retry failed alliances':
          action.disabled?action.label:'Refresh player data'}</CarolineButton>
      <p>Check for updated player information and alliance changes.</p>
      {!!Object.keys(progress).length&&<div className="ws-refresh-progress" aria-label="Alliance refresh progress">
        {refreshing&&<p role="status">{Object.values(progress).filter(state=>state!=='Checking').length} of {Object.keys(progress).length} alliances responded</p>}
        <ul>{Object.entries(progress).map(([tag,state])=><li key={tag} data-state={state}>{tag} · {state}</li>)}</ul>
      </div>}
      {refreshNotice&&<CarolineNotice tone={states.player.tone}>{refreshNotice}</CarolineNotice>}
      <details><summary className="ws-service-summary"><Icon name="history"/><span>Refresh history</span><Icon name="down"/></summary>
        {refreshLog.length? <ul className="ws-refresh-history">{refreshLog.map((item,i)=><li key={item.at+i}>
          <time dateTime={item.at}>{new Date(item.at).toLocaleString()}</time><p>{item.summary}</p>
          {(item.correlationId||item.results?.length>0)&&<details className="ws-technical"><summary>Technical details</summary>
            {item.correlationId&&<p>Reference <code>{item.correlationId}</code></p>}
            {item.category&&<p>Category · {item.category}</p>}
            {item.local&&<p>Saved here · {item.local} · Shared sync · {item.remote??'unknown'}</p>}
            {item.results?.length>0&&<ul>{item.results.map(r=><li key={r.tag}>{r.tag} · {r.category?r.category+(r.providerStatus?' (HTTP '+r.providerStatus+')':''):'verified'} · {r.received===null||r.received===undefined?'no roster received':r.accepted+' of '+r.received+' players accepted'} · {r.attempts} {r.attempts===1?'try':'tries'} · {r.durationMs} ms</li>)}</ul>}
          </details>}</li>)}</ul>:
          <p>No refreshes recorded on this device yet.</p>}
      </details>
    </section>
    <section className="ws-card ws-services" aria-labelledby="ws-services-title">
      <h3 id="ws-services-title">Service status</h3>
      <details>
        <ServiceSummary icon="refresh" title="Player updates" subtitle="Whiteout Stats" state={states.player}/>
        <div className="ws-details">
          {lastAttempt&&<p>Last attempted refresh · {when(lastAttempt)}</p>}
          {lastRefresh&&<p>Last successful retrieval · {when(lastRefresh)}</p>}
          {lastComplete?<p>Last complete roster refresh · {when(lastComplete)} <small>(all five priority alliances)</small></p>:
            lastRefresh&&<p>Last complete roster refresh · not yet recorded on this device</p>}
          {!refreshTimes?.lastSuccess&&lastSavedToWorkspace&&<p>Last saved to the shared workspace · {when(lastSavedToWorkspace)}</p>}
          {localStatus&&<p>Player data on this device · {({shared:'saved to the shared workspace',device:'saved on this device',temporary:'temporary view only',not_saved:'not saved'})[localStatus]}</p>}
          {refresh?.queued>0&&<p>Latest verification batch · {refresh.finished} of {refresh.queued} players checked <small>(this batch only)</small></p>}
          {refresh?.failed>0&&<button type="button" className="ws-link" disabled={membership.running}
            onClick={membership.start}>Retry {refresh.failed} membership checks</button>}
          {schedule.stale>0&&<p>{schedule.stale} active players without a verified refresh in the past 72 hours <small>(all active players)</small></p>}
          {schedule.needsReview>0&&<button type="button" className="ws-link" onClick={onReview}>Review {schedule.needsReview} memberships</button>}
        </div>
      </details>
      <details>
        <ServiceSummary icon="cloud" title="Cross-device sync" subtitle={lastSynced?'Last synced '+lastSynced+' · '+connectionLabel(sync):last?'Shared data updated '+last:'Shared workspace'} state={states.cloud}/>
        <div className="ws-details"><h4>{status.title}</h4><p>{status.description}</p>
          {sync.issue&&!sync.conflicts?.length&&<button className="ws-link" onClick={onRetry} disabled={sync.syncing}>Check shared changes</button>}
        </div>
      </details>
      <details>
        <ServiceSummary icon="sheet" title="Player spreadsheet" subtitle="Google Sheets" state={states.sheet}/>
        <div className="ws-details">
          {sheet.lastSyncedAt&&relativeTime(sheet.lastSyncedAt)&&<p>Last spreadsheet sync · {relativeTime(sheet.lastSyncedAt)}</p>}
          {sheet.message&&<p role="status">{sheet.message}</p>}
          {!!sheet.conflicts&&<p>{sheet.conflicts} spreadsheet edits need review</p>}
          {!!sheet.invalid&&<p>{sheet.invalid} spreadsheet edits need correcting</p>}
          {sheet.connected&&!sheet.canSync&&sync.issue&&<p>The spreadsheet can be opened. Sync can resume when shared saving is available.</p>}
          {sheet.url&&<Row icon="external" href={sheet.url}>Open player spreadsheet</Row>}
          <Row icon="refresh" disabled={!sheet.connected||!sheet.canSync||sheet.running} onClick={onSheetSync}>{sheet.running?'Syncing spreadsheet changes…':'Sync spreadsheet changes'}</Row>
        </div>
      </details>
    </section>
    {risk&&<section className="ws-card ws-risk" aria-label="Device backup warning">
      <h3><Icon name="alert"/>{sync.conflicts?.length?'Changes need reviewing':sync.savedOnDevice?'Changes waiting to sync':'Changes aren’t saved yet'}</h3>
      <p>Download a backup before signing out or switching devices.</p>
      <button type="button" className="ws-link" onClick={()=>downloadDeviceBackup(data)}><Icon name="backup"/>Download device backup</button>
    </section>}
    <PortableLeadership {...{data,sync,alliances,saveTransfer}}/>
    <div className="ws-card ws-actions" aria-label="Workspace actions">
      <Row icon="sheet" disabled={exporting||!data.players?.length} expanded={section==='export'} onClick={()=>toggle('export')}>{exporting?'Exporting…':'Export roster'}</Row>
      {section==='export'&&<div className="ws-subsection ws-export"><p>Download an Excel roster for spreadsheet use and reporting.</p>
        <button className="ws-link" disabled={exporting} onClick={()=>onExport('all')}>All recorded players</button>
        {canExportFiltered&&<button className="ws-link" disabled={exporting} onClick={()=>onExport('filtered')}>Current Members filters</button>}
        {canExportTal&&<button className="ws-link" disabled={exporting} onClick={()=>onExport('tal')}>TAL workbook</button>}
        {alliances.length>0&&<div className="ws-export-alliance">
          <select value={exportAlliance} onChange={event=>setExportAlliance(event.target.value)} aria-label="Alliance to export">
            <option value="">Choose alliance</option>{alliances.map(tag=><option key={tag} value={tag}>{tag}</option>)}
          </select>
          <button className="ws-link" disabled={!exportAlliance||exporting} onClick={()=>onExport('alliance',exportAlliance)}>Export alliance</button>
        </div>}
      </div>}
      <Row icon="backup" expanded={section==='backups'} onClick={()=>toggle('backups')}>Backups</Row>
      {section==='backups'&&<div className="ws-subsection"><p>Keep a recovery copy of the information on this device.</p>
        <LeadershipBackup players={data.players||[]} alliances={alliances} updateWorkspace={updateWorkspace} workbookUrl={sheet.url}/>
        <button className="ws-pill" onClick={()=>downloadDeviceBackup(data)}>Download current device backup</button>
        {sync.deviceBackup&&<button className="ws-pill" onClick={()=>downloadDeviceBackup(sync.deviceBackup)}>Download previous device backup</button>}
      </div>}
      <Row icon="settings" expanded={section==='settings'||needsSettings} onClick={()=>toggle('settings')}>Workspace settings</Row>
      {(section==='settings'||needsSettings)&&<div className="ws-subsection">
        <Row icon="refresh" disabled={sheet.fallback} onClick={onAlliance}>Add or refresh alliance</Row>
        <WorkspaceSync {...{sync,data,onPublish,onJoin,onRetry,onResolve}}/>
      </div>}
      <Row icon="help" onClick={onHelp}>Help</Row>
    </div>
    {onLogout&&<div className="ws-card ws-signout">
      <Row icon="logout" onClick={()=>(sync.dirty&&(sync.base||!sync.savedOnDevice))||sync.conflicts?.length?setConfirm(true):onLogout()}>Sign out</Row>
      {confirm&&<div className="ws-subsection"><p>Some changes haven’t reached the shared roster. Download a backup before signing out.</p><button className="ws-pill" onClick={()=>downloadDeviceBackup(data)}>Download device backup</button><button className="ws-link" onClick={onLogout}>Sign out anyway</button><button className="ws-link" onClick={()=>setConfirm(false)}>Stay signed in</button></div>}
    </div>}
  </section></div>;
}
