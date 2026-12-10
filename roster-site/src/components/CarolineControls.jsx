import './carolineControls.css';

const paths={
  share:'M4 7h16m-4-4 4 4-4 4m4 6H4m4-4-4 4 4 4',
  export:'M12 16V3m-4 4 4-4 4 4M4 15v5h16v-5',
  import:'M12 3v13m-4-4 4 4 4-4M4 15v5h16v-5',
  profile:'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2 M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  profileAdd:'M15 20H3v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 3 1m6-1v8m-4-4h8M13 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  info:'M12 11v5m0-8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  activity:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm-2 9h4l3-4 4 6 3-3h4',
  versions:'M3 8l4-4h10l4 4v2H3V8Zm0 6h18m-16 4h14',
  link:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  close:'M6 6l12 12M18 6 6 18',
  check:'M9 12l2 2 4-5 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  alert:'M12 8v4m0 4h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  down:'m6 9 6 6 6-6',
  next:'m9 6 6 6-6 6',
  refresh:'M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3',
  sheet:'M3 5q0-2 2-2h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2ZM3 9h18M9 3v18',
  cloud:'M3 3l18 18M20 16a4 4 0 0 0-2-7h-1a6 6 0 0 0-9-3M5 8a5 5 0 0 0 2 9h7',
  history:'M3 12a9 9 0 1 1 3 7M3 5v7h7m2-5v5l3 2',
  external:'M14 3h7v7m0-7-10 10m7 0v5q0 2-2 2H6q-2 0-2-2V8q0-2 2-2h5',
  backup:'M12 2v12m-4-4 4 4 4-4M3 16v3q0 2 2 2h14q2 0 2-2v-3',
  settings:'M10 2h4l1 3 3 1 2-1 2 4-2 2v2l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2v-2L2 9l2-4 3 1 2-1ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  help:'M9 8a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 4h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  logout:'M10 3H5v18h5m0-9h11m-4-4 4 4-4 4',
};

export function CarolineIcon({name}) {
  return <svg className="ws-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]}/>
  </svg>;
}

export function CarolineButton({className = '', children, ...props}) {
  return <button type="button" className={'caroline-button '+className} {...props}>{children}</button>;
}

export function CarolineNotice({tone = 'neutral', className = '', children}) {
  return <p role="status" className={'caroline-notice '+className} data-tone={tone}>{children}</p>;
}

export function ServiceSummary({icon, title, subtitle, state}) {
  return <summary className="ws-service-summary">
    <CarolineIcon name={icon}/>
    <span>{title}<small>{subtitle}</small></span>
    <span className="ws-service-value" data-tone={state.tone}>{state.label}</span>
    <CarolineIcon name="down"/>
  </summary>;
}
