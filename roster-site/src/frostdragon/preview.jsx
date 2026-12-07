import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Frostdragon } from './Frostdragon.jsx'
import { readPreviewRoster } from './previewRoster.js'
import '../events/eventCommandCentre.css'

function Preview() {
  const [roster, setRoster] = useState(null)
  const [error, setError] = useState('')
  const [showSource, setShowSource] = useState(true)
  return <main className="caroline-command-main frost-preview">
    {showSource && <section className="command-centre" aria-label="Preview data">
      <h2>Isolated preview</h2>
      <p>Drafts are saved in this browser. Public registration, shared storage and live player retrieval are under development.</p>
      {roster ? <p>{roster.players.length} State 3573 players · {roster.source} snapshot · Retrieved {roster.retrievedAt.replace('T', ' ').replace('Z', ' UTC')} · {Math.floor((Date.now() - Date.parse(roster.retrievedAt)) / 3600000)} hours old</p>
        : <p>No verified State 3573 snapshot is loaded. Manual registration is available.</p>}
      <label>Load a State 3573 roster snapshot<input type="file" accept=".json,application/json" onChange={async event => {
        const file = event.target.files?.[0]
        if (!file) return
        try {
          if (file.size > 1024 * 1024) throw new Error('Use a snapshot under 1 MB.')
          setRoster(readPreviewRoster(JSON.parse(await file.text())))
          setError('')
        } catch (failure) {
          setError(failure instanceof SyntaxError ? 'Choose a valid JSON roster snapshot.' : failure.message)
        }
      }}/></label>
      {error && <p role="alert">{error}</p>}
      <button className="command-button" onClick={() => setShowSource(false)}>Hide preview details</button>
    </section>}
    <Frostdragon players={roster?.players ?? []} onBack={() => { setShowSource(true); window.scrollTo(0, 0) }} backLabel="Preview data"/>
  </main>
}
createRoot(document.getElementById('root')).render(<Preview/>)
