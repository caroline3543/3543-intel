import {useState} from 'react';
import {applyLeadershipBackup, createLeadershipBackup, readLeadershipBackup, reviewLeadershipBackup} from '../../shared/leadershipBackup.js';

const labels = {
  infantry: 'Infantry tier', lancer: 'Lancer tier', marksman: 'Marksman tier',
  lastFoundryTroopPower: 'Foundry troop power', lastCanyonClashTroopPower: 'Canyon Clash power',
};

export function LeadershipBackup({players, alliances, updateWorkspace, workbookUrl}) {
  const [alliance, setAlliance] = useState('');
  const [pending, setPending] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);

  function exportBackup() {
    const backup = createLeadershipBackup(players, alliance, crypto.randomUUID(), new Date().toISOString());
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = '3573-player-backup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function openBackup(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setPending(null);
    setSelected(new Set());
    setWorking(true);
    try {
      if (file.size > 2_000_000) throw Error('This player backup is too large.');
      const backup = readLeadershipBackup(await file.text());
      const review = reviewLeadershipBackup(players, backup);
      setPending({backup, ...review});
      setMessage(review.entries.length ? '' : 'There are no changes for players on this device.');
    } catch (error) {
      setMessage(error instanceof SyntaxError ? 'Choose a valid player backup JSON file.' : error.message);
    } finally {
      setWorking(false);
    }
  }

  async function checkSharedChanges() {
    setPending(null);
    setSelected(new Set());
    setMessage('Checking shared changes…');
    setWorking(true);
    try {
      const response = await fetch('/api/player-spreadsheet?leadership=1',
        {cache: 'no-store', signal: AbortSignal.timeout(20000)});
      const payload = await response.text();
      if (!response.ok) {
        const error = JSON.parse(payload).error;
        throw Error(error || 'Google Sheets could not be checked.');
      }
      const backup = readLeadershipBackup(payload);
      const review = reviewLeadershipBackup(players, backup);
      setPending({backup, ...review});
      setMessage(review.entries.length ? 'Shared changes are ready to review.' : 'There are no shared changes for players on this device.');
    } catch (error) {
      setMessage(error instanceof SyntaxError ? 'Google Sheets could not be checked.' : error.message);
    } finally {
      setWorking(false);
    }
  }

  async function applyBackup() {
    setWorking(true);
    const at = new Date().toISOString();
    const approvals = pending.entries.filter((_, i) => selected.has(i)).map(entry => ({entry, choice: 'shared'}));
    try {
      const result = await updateWorkspace(current => {
        const next = applyLeadershipBackup(current, pending.backup, approvals, at);
        if (next !== current) {
          const affected = new Set(approvals.map(({entry}) => entry.recordId));
          const recovery = createLeadershipBackup(current.players.filter(player => affected.has(String(player.id))), '', crypto.randomUUID(), at);
          localStorage.setItem('3573-player-backup-recovery', JSON.stringify(recovery));
        }
        return next;
      });
      if (result?.error) throw Error(result.error);
      setMessage(result?.changed ? 'Approved fields saved on this device.' : 'No fields changed.');
      setPending(null);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setWorking(false);
    }
  }

  return <div className="ws-subsection">
    {workbookUrl && <button type="button" className="ws-pill" disabled={working}
      onClick={checkSharedChanges}>Check leadership directories</button>}
    <label>Alliance to export <select value={alliance} onChange={event => setAlliance(event.target.value)}>
      <option value="">All alliances</option>{alliances.map(tag => <option key={tag}>{tag}</option>)}
    </select></label>
    <button type="button" className="ws-pill" disabled={!players.length} onClick={exportBackup}>Export player backup</button>
    <label>Import player backup <input type="file" accept=".json,application/json" onChange={openBackup} disabled={working}/></label>
    {message && <p role="status">{message}</p>}
    {pending?.unknown > 0 && <p>{pending.unknown} player records were skipped because their IDs are missing on this device.</p>}
    {!!pending?.entries.length && <fieldset disabled={working}>
      <legend>Choose which saved values to replace</legend>
      {pending.entries.map((entry, i) => <label key={JSON.stringify([entry.recordId, entry.field])} style={{display:'block'}}>
        <input type="checkbox" checked={selected.has(i)} onChange={event => {
          const checked = event.target.checked;
          setSelected(previous => {
            const next = new Set(previous);
            if (checked) next.add(i);
            else next.delete(i);
            return next;
          });
        }}/>
        {players.find(player => String(player.id) === entry.recordId)?.username ?? entry.recordId}
        {' · '}{labels[entry.field]}{' · '}{entry.local ?? 'Empty'} → {entry.shared ?? 'Clear'}
      </label>)}
      <button type="button" className="ws-pill" disabled={!selected.size} onClick={applyBackup}>Save selected fields</button>
    </fieldset>}
  </div>;
}
