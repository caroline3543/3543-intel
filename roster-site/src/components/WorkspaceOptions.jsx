import {useEffect,useRef,useState} from 'react';
import {WorkspaceSync,downloadDeviceBackup} from './WorkspaceSync.jsx';
import {PortableLeadership} from './PortableLeadership.jsx';
import {LeadershipBackup} from './LeadershipBackup.jsx';
import {relativeTime} from './workspaceState.js';
import './workspace.css';

const paths={
  close:'M6 6l12 12M18 6 6 18',
  check:'M9 12l2 2 4-5 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  alert:'M12 8v4m0 4h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  down:'m6 9 6 6 6-6',
  next:'m9 6 6 6-6 6',
  refresh:'M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3',
  sheet:'M3 5q0-2 2-2h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2ZM3 9h18M9 3v18',
  external:'M14 3h7v7m0-7-10 10m7 0v5q0 2-2 2H6q-2 0-2-2V8q0-2 2-2h5',
  backup:'M12 2v12m-4-4 4 4 4-4M3 16v3q0 2 2 2h14q2 0 2-2v-3',
  settings:'M10 2h4l1 3 3 1 2-1 2 4-2 2v2l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2v-2L2 9l2-4 3 1 2-1ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  help:'M9 8a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 4h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  logout:'M10 3H5v18h5m0-9h11m-4-4 4 4-4 4',
};
function Icon({name}) {
  return <svg className="ws-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
function Row({icon,children,onClick,disabled,expanded,href}) {
  const tail=href?'external':expanded===undefined?'next':'down';
  const content=<><Icon name={icon}/><span>{children}</span><Icon name={tail}/></>;
  return href?<a className="ws-row" href={href} target="_blank" rel="noopener noreferrer">{content}</a>:
    <button type="button" className="ws-row" onClick={onClick} disabled={disabled} aria-expanded={expanded}>{content}</button>;
}
export function WorkspaceOptions({sync,data,status,membership,schedule,action,refreshNotice,sheet,onSheetSync,updateWorkspace,saveTransfer,onRefresh,onReview,onExport,exporting,canExportFiltered,canExportTal,onPublish,onJoin,onRetry,onResolve,onClose,onLogout,onHelp,onAlliance}) {
  const panel=useRef(null), close=useRef(onClose);
  close.current=onClose;
  const [section,setSection]=useState(null), [details,setDetails]=useState(false), [confirm,setConfirm]=useState(false);
  const alliances=[...new Set((data.players||[]).map(player=>player.allianceTag).filter(Boolean))].sort();
  const [exportAlliance,setExportAlliance]=useState('');
  const needsSettings=['unpublished','join'].includes(sync.mode)||Boolean(sync.conflicts?.length);
  useEffect(()=>{
    const previous=document.activeElement, element=panel.current, overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    element.querySelector('button')?.focus();
    function key(event){
      if(event.key==='Escape'){event.preventDefault();close.current();}
      if(event.key!=='Tab')return;
      const controls=[...element.querySelectorAll('button:not(:disabled),a[href],summary,select:not(:disabled),input:not(:disabled)')].filter(el=>el.getClientRects().length);
      const first=controls[0], last=controls.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    }
    element.addEventListener('keydown',key);
    return()=>{document.body.style.overflow=overflow;element.removeEventListener('keydown',key);if(previous?.isConnected)previous.focus();};
  },[]);
  const last=relativeTime(sync.updatedAt||sync.checkedAt);
  const risk=(sync.joined&&sync.dirty&&sync.base&&!!sync.issue)||!!sync.conflicts?.length;
  const toggle=key=>setSection(value=>value===key?null:key);
  const refresh=membership.refresh;
  return <div className="ws-overlay" onClick={onClose}><section className="ws-panel" ref={panel} role="dialog" aria-modal="true" aria-labelledby="workspace-title" onClick={e=>e.stopPropagation()}>
    <header className="ws-header"><h2 id="workspace-title">Workspace</h2><button type="button" aria-label="Close Workspace" onClick={onClose}><Icon name="close"/></button></header>
    <section className="ws-card ws-status" aria-label="Synchronisation status">
      <div role="status" className={'ws-state ws-'+status.kind}><Icon name={status.kind==='healthy'?'check':status.kind==='updating'?'refresh':'alert'}/><h3>{status.title}</h3></div>
      <p>{status.description}</p>
      {risk&&<div className="ws-backup-warning"><p>Download a backup before signing out or switching devices.</p><button className="ws-pill" onClick={()=>downloadDeviceBackup(data)}><Icon name="backup"/>Download device backup</button></div>}
      {last&&<p className="ws-time">Last successful sync · {last}</p>}
      <button className="ws-disclosure" type="button" onClick={()=>setDetails(v=>!v)} aria-expanded={details}>Sync details<Icon name="down"/></button>
      {details&&<div className="ws-details">
        {refresh?.queued>0&&<p>{refresh.finished} of {refresh.queued} player memberships checked</p>}
        {refresh?.failed>0&&<p>{refresh.failed} membership checks failed</p>}
        {schedule.stale>0&&<p>{schedule.stale} active players without a verified refresh in the past 72 hours</p>}
        {schedule.needsReview>0&&<button type="button" className="ws-link" onClick={onReview}>Review {schedule.needsReview} memberships</button>}
        <p>Player spreadsheet · {sheet.connected?'Connected':sheet.checking?'Checking connection':'Connection unavailable'}</p>
        {Number.isInteger(sheet.conflicts)&&sheet.conflicts>0&&<p>{sheet.conflicts} spreadsheet edits need review</p>}
        {Number.isInteger(sheet.invalid)&&sheet.invalid>0&&<p>{sheet.invalid} spreadsheet edits need correcting</p>}
        {sync.issue&&!sync.conflicts?.length&&<button className="ws-link" onClick={onRetry} disabled={sync.syncing}>Check shared changes</button>}
      </div>}
    </section>
    <PortableLeadership {...{data,sync,alliances,saveTransfer}}/>
    <section className="ws-card ws-database" aria-label="Player database">
      <div className="ws-database-heading"><Icon name="sheet"/><div><h3>Player database</h3><span>Google Sheets</span></div></div>
      <p>View player information and bulk edit approved fields.</p>
      <p className="ws-time">{sheet.checking?'Checking connection…':sheet.connected?(relativeTime(sheet.lastSyncedAt)?'Last spreadsheet sync · '+relativeTime(sheet.lastSyncedAt):'Connected'):'Spreadsheet connection unavailable'}</p>
      {sheet.message&&<p role="status" className="ws-sheet-message">{sheet.message}</p>}
      {sheet.url&&<Row icon="external" href={sheet.url}>Open player spreadsheet</Row>}
      <Row icon="refresh" disabled={!sheet.connected||!sheet.canSync||sheet.running} onClick={onSheetSync}>{sheet.running?'Syncing spreadsheet changes…':'Sync spreadsheet changes'}</Row>
    </section>
    <div className="ws-card ws-actions" aria-label="Workspace actions">
      <Row icon="refresh" disabled={action.disabled} onClick={onRefresh}>{action.label}</Row>
      {refreshNotice&&<p role="status" className="ws-details">{refreshNotice}</p>}
      <Row icon="sheet" disabled={exporting||!data.players?.length} expanded={section==='export'} onClick={()=>toggle('export')}>{exporting?'Exporting…':'Export roster'}</Row>
      {section==='export'&&<div className="ws-subsection ws-export">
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
      {section==='backups'&&<div className="ws-subsection">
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
      <Row icon="logout" onClick={()=>sync.dirty&&sync.base||sync.conflicts?.length?setConfirm(true):onLogout()}>Sign out</Row>
      {confirm&&<div className="ws-subsection"><p>Some changes haven’t reached the shared roster. Download a backup before signing out.</p><button className="ws-pill" onClick={()=>downloadDeviceBackup(data)}>Download device backup</button><button className="ws-link" onClick={onLogout}>Sign out anyway</button><button className="ws-link" onClick={()=>setConfirm(false)}>Stay signed in</button></div>}
    </div>}
  </section></div>;
}
