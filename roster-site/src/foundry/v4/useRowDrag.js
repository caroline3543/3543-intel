import {useEffect, useRef, useState} from 'react';

// Whole-row reordering that is safe on touch screens. A finger must rest on a row for a moment before it becomes a
// drag; moving earlier is treated as a scroll and nothing is grabbed. While dragging the page does not scroll, no text is
// selected and the iOS callout menu is suppressed. Mouse drags start after a few pixels. `onMove(from,to)` is the only
// side effect, and the same function backs the visible move buttons, so the keyboard and touch paths cannot diverge.
const INTERACTIVE = 'button,select,input,textarea,a,summary,label,[data-no-drag]';
const HOLD_MS = 280, SLOP = 8;

export function useRowDrag({onMove}) {
  const [root, ref] = useState(null); // callback ref: the list may mount after the hook (a later workflow step)
  const [state, setState] = useState(null); // {from, over}
  const live = useRef({onMove});
  live.current.onMove = onMove;

  useEffect(() => {
    if (!root) return undefined;
    let timer = null, start = null, drag = null;
    const rowAt = (x, y) => {
      const element = document.elementsFromPoint(x, y).map(node => node.closest?.('[data-row-index]')).find(node => node && root.contains(node));
      return element ? Number(element.getAttribute('data-row-index')) : null;
    };
    const begin = (from, touch) => { drag = {from, over:from, touch}; setState({from, over:from}); };
    const track = (x, y) => {
      const over = rowAt(x, y);
      if (over !== null && drag && over !== drag.over) { drag.over = over; setState({from:drag.from, over}); }
    };
    const finish = commit => {
      clearTimeout(timer); timer = null;
      const done = drag; drag = null; start = null; setState(null);
      if (commit && done && done.over !== done.from) live.current.onMove(done.from, done.over);
    };
    const rowOf = target => target.closest?.('[data-row-index]');
    const onTouchStart = event => {
      const row = rowOf(event.target);
      if (!row || event.target.closest(INTERACTIVE) || event.touches.length !== 1) return;
      const touch = event.touches[0], index = Number(row.getAttribute('data-row-index'));
      start = {x:touch.clientX, y:touch.clientY};
      timer = setTimeout(() => { timer = null; begin(index, true); navigator.vibrate?.(8); }, HOLD_MS);
    };
    const onTouchMove = event => {
      const touch = event.touches[0];
      if (drag) { event.preventDefault(); track(touch.clientX, touch.clientY); return; }
      if (timer && start && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > SLOP) { clearTimeout(timer); timer = null; }
    };
    const onTouchEnd = () => finish(Boolean(drag));
    const onMouseDown = event => {
      if (event.button !== 0) return;
      const row = rowOf(event.target);
      if (!row || event.target.closest(INTERACTIVE)) return;
      start = {x:event.clientX, y:event.clientY, index:Number(row.getAttribute('data-row-index'))};
      event.preventDefault(); // no text selection while pressing a row
    };
    const onMouseMove = event => {
      if (drag) { track(event.clientX, event.clientY); return; }
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) begin(start.index, false);
    };
    const onMouseUp = () => { if (drag) finish(true); else start = null; };
    const noMenu = event => { if (rowOf(event.target)) event.preventDefault(); };
    root.addEventListener('touchstart', onTouchStart, {passive:true});
    root.addEventListener('touchmove', onTouchMove, {passive:false});
    root.addEventListener('touchend', onTouchEnd); root.addEventListener('touchcancel', () => finish(false));
    root.addEventListener('mousedown', onMouseDown); root.addEventListener('contextmenu', noMenu);
    window.addEventListener('mousemove', onMouseMove); window.addEventListener('mouseup', onMouseUp);
    return () => {
      clearTimeout(timer);
      root.removeEventListener('touchstart', onTouchStart); root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd); root.removeEventListener('mousedown', onMouseDown); root.removeEventListener('contextmenu', noMenu);
      window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp);
    };
  }, [root]);
  return {ref, dragging:state};
}
