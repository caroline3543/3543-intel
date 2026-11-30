import {useState} from 'react';

export function ShareReport({text,label}) {
  const [message,setMessage] = useState('');
  const [showText,setShowText] = useState(false);
  return <div>
    <button className="command-button" type="button" onClick={async () => {
      try {await navigator.clipboard.writeText(text); setMessage('Copied');}
      catch {setShowText(true); setMessage('Select the report text to copy');}
    }}>{label}</button>
    {message && <span className="command-copy-status" role="status">{message}</span>}
    {showText && <textarea className="command-copy-text" aria-label={label + ' text'} readOnly value={text} onFocus={e => e.target.select()}/>}
  </div>;
}

