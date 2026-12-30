import { heldPress } from './floating';

/** THE BUTTON UNDER A LONG LIST: "View all 12 classes", then "View fewer" in the same place (Kd, 2026-12-30:
 *  what opens closes again). `all`: whether every row is shown (`rowsShown`); `count`: how many rows there are;
 *  `first`: how many show before it is pressed; `shown`: how many show now, where that can be more than `first`.
 *  A list with nothing more to show has no button. */
export default function ViewAll({ all, onChange, count, first, shown = first, label, className = 'c-btn c-btn-link self-start' }) {
  if (count <= (all === true ? first : shown)) return null;
  return (
    <button type="button" aria-expanded={all === true} onClick={(e) => heldPress(e.currentTarget, () => onChange(all !== true))} className={className}>
      {all === true ? 'View fewer' : label}
    </button>
  );
}
