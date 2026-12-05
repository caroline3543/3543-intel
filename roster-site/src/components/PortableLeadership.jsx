import {useRef, useState} from 'react';
import {
  applyPortableBackup, createPortableBackup, playerCategories, readPortableBackup, reviewPortableBackup, TRANSFER_LIMIT,
} from '../../shared/leadershipBackup.js';
import {downloadDeviceBackup} from './WorkspaceSync.jsx';

const labels = {
  username: 'Username', alias: 'Nickname', pastUsernames: 'Past names', membership: 'Alliance membership',
  power: 'City power', furnaceLevel: 'Furnace level', infantry: 'Infantry tier', lancer: 'Lancer tier',
  marksman: 'Marksman tier', joinerHeroes: 'Joiner heroes', languages: 'Languages', gameLanguage: 'Game language',
  lastFoundryTroopPower: 'Foundry troop power', lastCanyonClashTroopPower: 'Canyon Clash power',
  lastTalTroopPower: 'TAL power', labyrinth: 'Labyrinth rank', newPlayer: 'New player',
  priority: 'Priority joiner', reliable: 'Reliable', strategy: 'Strategy', voice: 'Teamwork voice preference', punctual: 'Punctual',
};
const categoryLabel = key => playerCategories[key]?.label ?? 'Legacy player backup';
const entryKey = ({recordId, field}) => JSON.stringify([recordId, field]);
const choices = ['shared', 'local', 'skip'];
const receiptLabel = {exported: 'Export prepared', imported: 'Import saved', rejected: 'File rejected'};
const allCategories = Object.keys(playerCategories);

function display(field, value) {
  if (value == null || value === '') return 'Empty';
  if (field === 'membership') return [value.allianceTag || 'No alliance', value.allianceRank, value.membershipStatus,
    value.transferDestinationState && 'State ' + value.transferDestinationState, value.transferDestinationAlliance]
    .filter(Boolean).join(' · ');
  if (field === 'labyrinth') return '#' + value.rank;
  if (field === 'joinerHeroes') return value.map(hero =>
    [hero.hero, hero.skillLevel != null && 'skill ' + hero.skillLevel,
      (hero.stars ?? hero.starLevel) != null && (hero.stars ?? hero.starLevel) + ' stars'].filter(Boolean).join(' ')).join(', ') || 'Empty';
  if (Array.isArray(value)) return value.join(', ') || 'Empty';
  return String(value);
}

function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const transferPaths={
  share:'M4 7h16m-4-4 4 4-4 4m4 6H4m4-4-4 4 4 4',
  export:'M12 16V3m-4 4 4-4 4 4M4 15v5h16v-5',
  import:'M12 3v13m-4-4 4 4 4-4M4 15v5h16v-5',
  history:'M3 12a9 9 0 1 1 3 7M3 5v7h7m2-5v5l3 2',
  down:'m6 9 6 6 6-6',
};
function TransferIcon({name}){
  return <svg className="ws-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={transferPaths[name]}/></svg>;
}

export function PortableLeadership({data, sync, alliances, saveTransfer}) {
  const input = useRef(null);
  const busy = useRef(false);
  const [section, setSection] = useState(null);
  const [alliance, setAlliance] = useState('');
  const [categories, setCategories] = useState(allCategories);
  const [file, setFile] = useState(null);
  const [pending, setPending] = useState(null);
  const [selected, setSelected] = useState({});
  const [limit, setLimit] = useState(40);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const {history = [], applied = {}, recovery} = sync.transfers ?? {};
  const names = new Map(data.players.map(player => [player.id, player.username]));
  const changeCount = pending?.entries.filter(entry => selected[entryKey(entry)] === 'shared').length ?? 0;
  const resolvedCount = pending?.entries.filter(entry => choices.slice(0, 2).includes(selected[entryKey(entry)])).length ?? 0;

  async function work(action) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setMessage('');
    try { await action(); }
    catch (error) { setMessage(error.message || 'The transfer could not be saved on this device.'); }
    finally { busy.current = false; setWorking(false); }
  }

  function prepareExport() {
    setFile(null);
    void work(async () => {
      let outgoing;
      const at = new Date().toISOString();
      const id = crypto.randomUUID();
      const name = '3573-leadership-' + new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date(at)) + '.json';
      await saveTransfer(state => {
        const backup = createPortableBackup(state.local, {alliance, categories, id, exportedAt: at,
          base: state.base, revision: state.revision});
        if (!backup.players.length) throw Error('No recorded player information matches this selection.');
        const content = JSON.stringify(backup);
        readPortableBackup(content);
        outgoing = new File([content], name, {type: 'application/json'});
        return {data: state.local, receipt: {kind: 'exported', id, at, name, categories, records: backup.players.length}};
      });
      setFile(outgoing);
      setMessage('File ready to share or save.');
    });
  }

  function openFile(event) {
    const incoming = event.target.files[0];
    event.target.value = '';
    if (!incoming) return;
    setSection('import');
    setPending(null);
    setSelected({});
    setLimit(40);
    void work(async () => {
      const at = new Date().toISOString();
      const name = incoming.name.slice(0, 160);
      try {
        if (incoming.size > TRANSFER_LIMIT) throw Error('This leadership file is too large.');
        const buffer = await incoming.arrayBuffer();
        const backup = readPortableBackup(new TextDecoder('utf-8', {fatal: true}).decode(buffer));
        const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)),
          byte => byte.toString(16).padStart(2, '0')).join('');
        const prior = Object.hasOwn(applied, backup.id) ? applied[backup.id] : null;
        if (prior && prior.digest !== digest) throw Error('A different file already used this export ID.');
        const review = reviewPortableBackup(data, backup, sync.base, sync.revision);
        const handled = new Set(prior?.handled);
        const entries = review.entries.filter(entry => !handled.has(entryKey(entry)));
        const conflicts = entries.filter(entry => entry.kind === 'conflict').length;
        setPending({backup, name, digest, entries, conflicts, unknown: review.unknown});
        setSelected(Object.fromEntries(entries.filter(entry => entry.kind === 'incoming').map(entry => [entryKey(entry), 'shared'])));
        if (!entries.length) setMessage(prior ? 'This file has already been reviewed.' : 'There are no changes to review.');
      } catch (error) {
        const detail = error instanceof SyntaxError || error instanceof TypeError ?
          'Choose a valid leadership JSON file.' : error.message;
        await saveTransfer(state => ({data: state.local, receipt: {kind: 'rejected', at, name, detail}}))
          .catch(() => {});
        setMessage(detail);
      }
    });
  }

  function applyImport() {
    void work(async () => {
      const at = new Date().toISOString();
      const {backup, name, digest, entries, conflicts} = pending;
      const approvals = entries.filter(entry => selected[entryKey(entry)] === 'shared').map(entry => ({entry, choice: 'shared'}));
      const handled = entries.filter(entry => choices.slice(0, 2).includes(selected[entryKey(entry)])).flatMap(entry =>
        entry.field === 'newPlayer' ? [entryKey(entry), ...Object.keys(entry.shared.fields)
          .map(field => entryKey({recordId: entry.recordId, field}))] : [entryKey(entry)]);
      const receipt = await saveTransfer(state => {
        const prior = Object.hasOwn(state.transfers?.applied ?? {}, backup.id) ? state.transfers.applied[backup.id] : null;
        if (prior && (prior.digest !== digest || handled.some(key => prior.handled.includes(key)))) {
          throw Error('This file was already reviewed. Open it again to see any remaining changes.');
        }
        const next = applyPortableBackup(state.local, backup, approvals, at, state.base, state.revision);
        return {data: next, receipt: {kind: 'imported', at, id: backup.id, name, categories: backup.categories ?? ['legacy'],
          records: new Set(approvals.map(({entry}) => entry.recordId)).size,
          conflicts, deferred: entries.length - handled.length, fields: approvals.length,
          imported: {digest, handled: [...(prior?.handled ?? []), ...handled]}}};
      });
      setMessage(receipt.fields ? receipt.records + ' player records updated on this device.' : 'Your existing values were kept.');
      setPending(null);
    });
  }

  return <section className="ws-card ws-transfer" aria-labelledby="portable-heading">
    <details open>
    <summary className="ws-service-summary"><TransferIcon name="share"/><span><strong id="portable-heading">Share data with leaders</strong><small>Manual data sharing</small></span><TransferIcon name="down"/></summary>
    <p>Exchange saved information with other leaders when automatic sync is unavailable.</p>
    <div className="ws-transfer-actions">
      <button type="button" className="ws-pill ws-transfer-primary" aria-expanded={section === 'export'}
        disabled={!sync.ready || !data.players.length || working}
        onClick={() => {setSection(section === 'export' ? null : 'export'); setMessage('');}}><TransferIcon name="export"/>Export data</button>
      <button type="button" className="ws-pill" disabled={!sync.ready || working} onClick={() => input.current.click()}><TransferIcon name="import"/>Import data</button>
      <input ref={input} hidden type="file" aria-label="Choose leadership data file" accept=".json,application/json" onChange={openFile}/>
    </div>
    <p className="ws-sharing-reminder">Only share files in authorised private leadership channels.</p>
    {section === 'export' && <fieldset className="ws-transfer-form" disabled={working}>
      <legend>Choose player information</legend>
      <label htmlFor="transfer-alliance">Alliance</label>
      <select id="transfer-alliance" value={alliance} onChange={event => {setFile(null); setAlliance(event.target.value);}}>
        <option value="">All alliances</option>{alliances.map(tag => <option key={tag}>{tag}</option>)}
      </select>
      {allCategories.map(key => <label className="ws-transfer-check" key={key}>
        <input type="checkbox" checked={categories.includes(key)} onChange={event => {
          setFile(null);
          setCategories(event.target.checked ? [...categories, key] : categories.filter(category => category !== key));
        }}/>{categoryLabel(key)}
      </label>)}
      <button type="button" className="ws-pill" disabled={!categories.length} onClick={prepareExport}>Prepare file</button>
      {file && <div className="ws-transfer-actions">
        <button type="button" className="ws-pill" onClick={() => download(file)}>Save file</button>
        {navigator.canShare?.({files: [file]}) && <button type="button" className="ws-pill" onClick={async () => {
          try { await navigator.share({files: [file]}); }
          catch (error) { if (error.name !== 'AbortError') setMessage('Sharing is unavailable. Use Save file to download it.'); }
        }}>Share file</button>}
      </div>}
    </fieldset>}
    {message && <p role="status">{message}</p>}
    {section === 'import' && pending && <div>
      <p>{pending.entries.filter(entry => entry.field === 'newPlayer').length} new players · {pending.conflicts} conflicts · {pending.entries.length} changes</p>
      {!!pending.unknown && <p>{pending.unknown} players need a file that includes their names and alliance.</p>}
      {!!pending.entries.length && <fieldset className="ws-transfer-form" disabled={working}>
        <legend>Review changes</legend>
        {pending.entries.slice(0, limit).map(entry => {
          const key = entryKey(entry);
          return <label className="ws-transfer-change" key={key}>
            <strong>{names.get(entry.recordId) ?? entry.shared?.fields?.username ?? entry.recordId} · {labels[entry.field]}</strong>
            {entry.field !== 'newPlayer' && <small>On this device: {display(entry.field, entry.local)} · In file: {display(entry.field, entry.shared)}</small>}
            <select value={selected[key] ?? 'skip'} onChange={event => setSelected({...selected, [key]: event.target.value})}>
              <option value="skip">Defer</option><option value="local">Keep existing</option><option value="shared">Use imported value</option>
            </select>
          </label>;
        })}
        {pending.entries.length > limit && <button type="button" className="ws-link" onClick={() => setLimit(limit + 40)}>Show more changes</button>}
        <button type="button" className="ws-pill" disabled={!resolvedCount} onClick={applyImport}>
          {changeCount ? 'Apply ' + changeCount + ' approved changes' : 'Keep existing values'}
        </button>
      </fieldset>}
    </div>}
    <details className="ws-transfer-history">
      <summary className="ws-service-summary"><TransferIcon name="history"/><span>Transfer history</span><TransferIcon name="down"/></summary>
      {!history.length && <p>No transfers on this device yet.</p>}
      {history.map((item, index) => <p key={item.at + index}><strong>{receiptLabel[item.kind]}</strong> · {new Date(item.at).toLocaleString()}<br/>
        {item.name}{item.categories?.length ? ' · ' + item.categories.map(categoryLabel).join(', ') : ''}
        {item.records != null ? ' · ' + item.records + ' player records' : ''}
        {item.conflicts != null ? ' · ' + item.conflicts + ' conflicts · ' + item.deferred + ' deferred' : ''}
        {item.detail ? ' · ' + item.detail : ''}</p>)}
      {recovery && <button type="button" className="ws-pill" onClick={() => downloadDeviceBackup(recovery.data)}>Download pre-import recovery snapshot</button>}
    </details>
    </details>
  </section>;
}
