import { bringInSight, bringOverFoot } from './floating';

/** A ref for a box that opens under what was pressed: once, as it is first drawn, the page moves just enough to
 *  show all of it (its buttons too), clear of whatever is pinned over it: the bar at the top, a phone's tabs, a panel's
 *  foot. One function for every box, so it runs when the box opens and never again while it is open. */
export function intoView(el) {
  if (el !== null) bringInSight(el);
}

/** As `intoView`, for a form whose buttons are pinned over its foot: a line it adds while it is open (which Terminal, the
 *  card that is charged) would land behind them, so each time it grows, its last line is brought clear of them. */
export function growsInView(el) {
  if (el === null) return undefined;
  bringInSight(el);
  if (typeof ResizeObserver !== 'function') return undefined;
  let tall = el.offsetHeight;
  const sizes = new ResizeObserver(() => {
    const was = tall;
    tall = el.offsetHeight;
    const foot = tall > was ? el.querySelector('.c-inbox-a') : null;
    if (foot !== null && foot.previousElementSibling !== null) bringOverFoot(foot.previousElementSibling, foot);
  });
  sizes.observe(el);
  return () => sizes.disconnect();
}
