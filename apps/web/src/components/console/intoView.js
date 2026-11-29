/** A ref for a box that opens under what was pressed: once, as it is first drawn, the page moves just enough to
 *  show all of it (its buttons too), clear of the bar at the top and a phone's tabs (`.c-cls-ask`'s margins). One
 *  function for every box, so it runs when the box opens and never again while it is open. */
export function intoView(el) {
  if (el !== null && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
}
