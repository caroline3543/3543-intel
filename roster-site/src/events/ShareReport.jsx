import {PlannerCopyText} from '../planner/PlannerControls.jsx';
import {copyPlannerText} from '../planner/copyPlannerText.js';
import {useState} from 'react';

export function ShareReport({text,label,variant}) {
  const [message,setMessage] = useState('');
  const [showText,setShowText] = useState(false);
  return <div className={variant === 'outline' ? 'report-copy' : undefined}>
    <button className="command-button" type="button" onClick={async () => {
      const copied=await copyPlannerText(text);
      setShowText(!copied);
      setMessage(copied?'Copied':'Select the report text to copy');
    }}>{variant === 'outline' && <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="2" y="6" width="12" height="12" rx="3"/><path d="M6 6V5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-1"/></svg>}{label}</button>
    {message && <span className="command-copy-status" role="status">{message}</span>}
    {showText && <PlannerCopyText className="command-copy-text" label={label+' text'} value={text}/>}
  </div>;
}

