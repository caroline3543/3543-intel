const paths = {
  attended: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 12l3 3 5-6',
  'no-show': 'M12 21 4.3 13.3a5.2 5.2 0 0 1 7.7-7l-2 4 4 3-2 4m0-11a5.2 5.2 0 0 1 7.7 7L12 21',
  excused: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z M9 12l2 2 4-4',
  'not-called': 'M6 12h12',
  '': 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  foundry: 'M3 21V10l6 3V9l6 4V3h4l2 18H3Zm4-4h1m4 0h1m4 0h1',
  canyon: 'm14.5 17.5 3 3m-3-5 7-7V3H16l-5 5m5 11 3-3M3 3h5.5l9 9-4.5 4.5-10-10V3Zm0 18 5-5m-3-3 5 5',
};

export function AttendanceIcon({status, size = 18}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[status]}/>
  </svg>;
}
