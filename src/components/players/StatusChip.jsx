import {useEffect, useRef, useState} from 'react';

// One-tap status chip: a tap advances to the next value; a long press (or right-click, or ↓) opens a direct choice.
const Check = () => <path d="M20 6 9 17l-5-5"/>;
const Cross = () => <path d="M18 6 6 18M6 6l12 12"/>;
const Minus = () => <path d="M5 12h14"/>;
const TONE_ICON = {positive: Check, negative: Cross, neutral: Minus};
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* unsupported */ } };

export function StatusChip({label, value, options, onChange, disabled = false}) {
  const index = Math.max(0, options.findIndex(o => o.value === value));
  const current = options[index];
  const [menu, setMenu] = useState(false);
  const timer = useRef(null), held = useRef(false), wrap = useRef(null);
  const Icon = TONE_ICON[current.tone];
  const choose = next => { setMenu(false); if (next.value !== value) { buzz(8); onChange(next.value); } };
  const cycle = () => choose(options[(index + 1) % options.length]);
  const open = () => { if (disabled) return; held.current = true; buzz(15); setMenu(true); };
  useEffect(() => {
    if (!menu) return;
    wrap.current?.querySelector('[role="menuitemradio"][aria-checked="true"]')?.focus();
    const away = e => { if (!wrap.current?.contains(e.target)) setMenu(false); };
    // Native listener on the chip so Escape closes only the chooser, before the profile sheet's own Escape handler.
    const node = wrap.current;
    const escape = e => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); setMenu(false); node.querySelector('.status-chip')?.focus(); };
    document.addEventListener('pointerdown', away);
    node.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', away); node.removeEventListener('keydown', escape); };
  }, [menu]);
  const release = () => clearTimeout(timer.current);
  return <span className="status-chip-wrap" ref={wrap}>
    <button type="button" className="status-chip" data-tone={current.tone} disabled={disabled}
      aria-label={label + ': ' + current.label + '. Tap to change, press and hold to choose'} aria-haspopup="menu" aria-expanded={menu}
      onPointerDown={e => { if (e.button !== 0) return; held.current = false; timer.current = setTimeout(open, 450); }}
      onPointerUp={release} onPointerLeave={release} onPointerCancel={release}
      onClick={() => { if (held.current) { held.current = false; return; } cycle(); }}
      onContextMenu={e => { e.preventDefault(); release(); open(); }}
      onKeyDown={e => { if (e.key === 'ArrowDown' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); open(); } }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><Icon/></svg>
      {current.label}
    </button>
    {menu && <span className="status-chip-menu" role="menu" aria-label={label}
      onKeyDown={e => {
        const items = [...wrap.current.querySelectorAll('[role="menuitemradio"]')], at = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus(); }
      }}>
      {options.map(o => { const OptionIcon = TONE_ICON[o.tone];
        return <button type="button" role="menuitemradio" key={String(o.value)} aria-checked={o.value === value} data-tone={o.tone} onClick={() => choose(o)}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><OptionIcon/></svg>{o.label}
        </button>; })}
    </span>}
  </span>;
}
