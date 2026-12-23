import { ease } from './websiteMotion';

// HOW THE VIEW GOES THROUGH THE COMIC PAGE (ROADMAP Stage 2 item 29, Q13-a): from picture to picture as the visitor scrolls,
// then the whole page, each picture inked in as it is reached.

const between = (a, b, k) => a + (b - a) * k;
/** The panels in the order the view reads them; null is the whole page. A phone shows the whole page first. */
export const WIDE = ['a', 'b', 'c', 'd', 'e', null];
const NARROW = [null, 'b', 'c', 'd', 'e', null];

/** How much of each picture is inked, as last written: one at a time changes, and writing the others again made a weak phone work
 *  out all five at every frame (Q14-b). */
const inked = new WeakMap();
const ink = (el, much) => {
  if (inked.get(el) === much) return;
  inked.set(el, much);
  if (much === null) el.style.removeProperty('--ink');
  else el.style.setProperty('--ink', much);
};

/** The held page at `p`, 0 to 1. At 0 the styles have it where it stands (`.pg-book` in websiteMoving.css), so the page the
 *  server drew does not move when its code comes. */
export function paintBook(book, p, moving) {
  const pin = book.parentElement;
  const W = pin.clientWidth;
  const H = pin.clientHeight;
  const will = moving ? 'transform' : '';
  if (book.style.willChange !== will) book.style.willChange = will;
  const panels = [...book.querySelectorAll('[data-panel]')];
  if (p === 0 || W === 0 || H === 0) {
    book.style.transform = '';
    for (const el of panels) ink(el, null);
    return;
  }
  const order = W < 760 ? NARROW : WIDE;
  const view = (key) => {
    const el = key === null ? null : book.querySelector(`[data-panel="${key}"]`);
    if (el === null) return { s: 1, x: 0, y: 0 };
    const s = Math.min(W < 760 ? 1.6 : 2.2, (W * 0.94) / el.offsetWidth, (H * 0.92) / el.offsetHeight);
    return {
      s,
      x: W / 2 - book.offsetLeft - (el.offsetLeft + el.offsetWidth / 2) * s,
      y: H / 2 - book.offsetTop - (el.offsetTop + el.offsetHeight / 2) * s,
    };
  };
  const at = p * (order.length - 1);
  const i = Math.min(order.length - 2, Math.floor(at));
  const k = ease((at - i - 0.18) / 0.64);
  const from = view(order[i]);
  const to = view(order[i + 1]);
  book.style.transform = `translate(${between(from.x, to.x, k).toFixed(2)}px, ${between(from.y, to.y, k).toFixed(2)}px) scale(${between(from.s, to.s, k).toFixed(4)})`;
  panels.forEach((el, j) => ink(el, j === 0 ? '1' : ease((at - j + 0.55) / 0.5).toFixed(3)));
}
