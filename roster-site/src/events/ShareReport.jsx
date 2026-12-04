import {useState} from 'react';

export function ShareReport({text,label,variant}) {
  const [message,setMessage] = useState('');
  const [showText,setShowText] = useState(false);
  return <div className={variant === 'outline' ? 'report-copy' : undefined}>
    <button className="command-button" type="button" onClick={async () => {
      try {await navigator.clipboard.writeText(text); setMessage('Copied');}
      catch {setShowText(true); setMessage('Select the report text to copy');}
    }}>{variant === 'outline' && <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="2" y="6" width="12" height="12" rx="3"/><path d="M6 6V5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-1"/></svg>}{label}</button>
    {message && <span className="command-copy-status" role="status">{message}</span>}
    {showText && <textarea className="command-copy-text" aria-label={label + ' text'} readOnly value={text} onFocus={e => e.target.select()}/>}
  </div>;
}

