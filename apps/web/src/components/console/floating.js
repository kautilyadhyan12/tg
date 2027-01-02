import { useEffect } from 'react';
import { flushSync } from 'react-dom';

/* What opens over a page from a field: a list, a calendar. Where it has room, and whose Escape it is. */

const EDGE_PX = 8;

/** The top or bottom edge of what is pinned over `field`'s column there (a panel's foot, a form's Save bar, a phone's
 *  tabs), read off the window as it stands; null where nothing is pinned. */
function pinnedEdge(field, x, y, side) {
  let el = document.elementFromPoint(x, y);
  for (; el !== null && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    // Its own foot, pinned inside it, covers nothing of it.
    if (el.contains(field) || field.contains(el)) return null;
    if (!/sticky|fixed/.test(getComputedStyle(el).position)) continue;
    const at = el.getBoundingClientRect();
    return side === 'under' ? at.top : at.bottom;
  }
  return null;
}

/** The part of the window `field`'s column can be seen in: inside every box that scrolls round it, and clear of what is
 *  pinned over it (`pinnedTop` and `pinnedBottom`: how much of that box those bars cover). */
export function inSight(field) {
  let top = 0;
  let bottom = window.innerHeight;
  for (let box = field.parentElement; box !== null; box = box.parentElement) {
    if (box === document.body || box === document.documentElement) break;
    if (!/auto|scroll|hidden/.test(getComputedStyle(box).overflowY)) continue;
    const edge = box.getBoundingClientRect();
    top = Math.max(top, edge.top);
    bottom = Math.min(bottom, edge.bottom);
  }
  if (typeof document.elementFromPoint !== 'function') return { top, bottom, pinnedTop: 0, pinnedBottom: 0 };
  const whole = { top, bottom };
  const at = field.getBoundingClientRect();
  const x = Math.min(Math.max(at.left + at.width / 2, 1), window.innerWidth - 1);
  // Two at most on a side: a form's Save bar over a phone's tabs.
  for (let i = 0; i < 2; i += 1) {
    const under = pinnedEdge(field, x, bottom - 2, 'under');
    if (under !== null && under > at.top) bottom = Math.min(bottom, under);
    const over = pinnedEdge(field, x, top + 2, 'over');
    if (over !== null && over < at.bottom) top = Math.max(top, over);
  }
  return { top, bottom, pinnedTop: top - whole.top, pinnedBottom: whole.bottom - bottom };
}

/** The space a list has over and under its field. */
export function roomAround(field) {
  const at = field.getBoundingClientRect();
  const { top, bottom } = inSight(field);
  return { over: at.top - top - EDGE_PX * 2, under: bottom - at.bottom - EDGE_PX * 2 };
}

/** What opens under a field narrower than itself (half a row) keeps its own width and starts at the field's left, moved
 *  back only as far as it must to stay inside the boxes round it. `side`: `left` where it floats over the page. */
export function keepWidth(el, field, width, side = 'marginLeft') {
  const at = field.getBoundingClientRect();
  if (at.width === 0 || at.width >= width) return;
  let left = EDGE_PX;
  let right = document.documentElement.clientWidth - EDGE_PX;
  for (let box = field.parentElement; box !== null && box !== document.body; box = box.parentElement) {
    const style = getComputedStyle(box);
    if (!/auto|scroll|hidden/.test(style.overflowX + style.overflowY)) continue;
    const edge = box.getBoundingClientRect();
    left = Math.max(left, edge.left + (parseFloat(style.paddingLeft) || 0));
    right = Math.min(right, edge.left + box.clientWidth - (parseFloat(style.paddingRight) || 0));
  }
  const wide = Math.min(width, right - left);
  if (wide <= at.width) return;
  el.style.maxWidth = 'none';
  el.style.width = `${String(Math.round(wide))}px`;
  el.style[side] = `${String(Math.round(Math.max(left, Math.min(at.left, right - wide)) - at.left))}px`;
}

/** Brings what has just opened whole into sight, clear of the bars pinned over it; one taller than the room shows its top. */
export function bringInSight(el) {
  if (typeof el.scrollIntoView !== 'function') return;
  const { top, bottom, pinnedTop, pinnedBottom } = inSight(el);
  const at = el.getBoundingClientRect();
  if (at.height > 0 && at.top >= top && at.bottom <= bottom) return;
  el.style.scrollMarginTop = `${String(Math.round(pinnedTop) + EDGE_PX)}px`;
  el.style.scrollMarginBottom = `${String(Math.round(pinnedBottom) + EDGE_PX)}px`;
  el.scrollIntoView({ block: 'nearest' });
}

/** Brings a form's last line out from behind its own buttons, pinned over its foot; left where it is while it is clear of them. */
export function bringOverFoot(line, foot) {
  if (typeof line.scrollIntoView !== 'function') return;
  const { top } = foot.getBoundingClientRect();
  if (line.getBoundingClientRect().bottom <= top) return;
  line.style.scrollMarginBottom = `${String(Math.round(window.innerHeight - top) + EDGE_PX)}px`;
  line.scrollIntoView({ block: 'nearest' });
}

/** A press on a button under a list, which adds or takes away rows over it. Fewer rows would pull the button up out of the
 *  window: it stays where it was pressed, with the end of the list over it. More rows open in sight, under the last one.
 *  A button that goes with its own press leaves its row in its place, and the keyboard on the button still there. */
export function heldPress(button, change) {
  const row = button.parentElement;
  const were = [button, row].map((el) => el.getBoundingClientRect().top);
  flushSync(change);
  const gone = !button.isConnected;
  if (gone) row.querySelector('button')?.focus({ preventScroll: true });
  const moved = gone ? row.getBoundingClientRect().top - were[1] : button.getBoundingClientRect().top - were[0];
  if (moved >= 0) return;
  let box = row;
  while (box !== null && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  (box ?? window).scrollBy(0, moved);
}

const OPEN = new Set();

/** While something floats, Escape closes it alone: a panel round it stays open (`useBoxKeys`). */
export const isFloating = () => OPEN.size > 0;

export function useFloating(open) {
  useEffect(() => {
    if (!open) return undefined;
    const me = {};
    OPEN.add(me);
    return () => {
      OPEN.delete(me);
    };
  }, [open]);
}
