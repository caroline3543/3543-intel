import { createRoot } from 'react-dom/client'
import { LivePlanner } from './LivePlanner.jsx'
import { GuidedApp } from './guided/GuidedApp.jsx'
import '../events/eventCommandCentre.css'

createRoot(document.getElementById('root')).render(<main className="caroline-command-main" style={{ maxWidth: 'none' }}>{new URLSearchParams(window.location.search).get('live') === '1' ? <LivePlanner onBack={() => { window.location.search = '' }}/> : <GuidedApp dataset={new URLSearchParams(window.location.search).get('dataset') === '180' ? 'applicants-180' : 'applicants-56'} allowDatasetSwitch/>}</main>)
