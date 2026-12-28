import { bringInSight } from './floating';

/** A ref for a box that opens under what was pressed: once, as it is first drawn, the page moves just enough to
 *  show all of it (its buttons too), clear of whatever is pinned over it: the bar at the top, a phone's tabs, a panel's
 *  foot. One function for every box, so it runs when the box opens and never again while it is open. */
export function intoView(el) {
  if (el !== null) bringInSight(el);
}
