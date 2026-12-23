// WHERE THINGS SIT ON A BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29; spec Part 3 §16.11), in every look. A business shows one coach
// or twelve, and photos of any shape, so each part's place is worked out from what is in it (Kd, 2026-12-24: "some boxes big
// some small , some pic big some small , uneveb layout"): every row starts and ends where the others do, boxes on one row are of one
// size, photos on one row of one height, and nothing stands alone beside an empty half. The styles are in websiteLayout.css.

const sum = (list) => list.reduce((all, one) => all + one, 0);

/** Photos together at least this many times as wide as they are tall lie in one row across the page. Narrower ones, which would be
 *  taller than the window there, stand beside the part's words. */
export const ACROSS = 2.1;

/** Where a part's photos go: `beside` its words, `across` the page under them, or null for none. */
export const photoSide = (shapes) => (shapes.length === 0 ? null : sum(shapes) < ACROSS ? 'beside' : 'across');

/** On a phone, photos too wide together to share its width at a height worth seeing (under 200 px) slide sideways, of one height. */
export const slidesOnPhone = (shapes) => shapes.length > 1 && sum(shapes) > 1.75;

/** Words this long are taller than the photo beside them: they start level with it, and it stays in sight while they are read. */
export const longWords = (words) => words.length > 900;

/** How many columns `n` short lines stand in, `most` or one fewer: the fewest places left empty at the end. */
export function columnsFor(n, most) {
  if (n <= most) return Math.max(1, n);
  const empty = (columns) => (columns - (n % columns)) % columns;
  return empty(most - 1) < empty(most) ? most - 1 : most;
}

/** How the memberships stand: `cards` side by side, or `rows` one under another, as a price list: beside photos, one alone, and more
 *  than fit on one row, where the last row of cards would be part empty. */
export const plansAs = (count, beside) => (!beside && count >= 2 && count <= 4 ? 'cards' : 'rows');

/** How the coaches stand. One is laid out as a part of its own: the photo beside the words, or, with none, a box beside the heading.
 *  More: `cards`, `wide` ones with the photo beside the words where two photos held upright would be taller than the window. */
export function teamAs(shapes, count) {
  if (count === 1) return shapes.length === 1 ? 'one' : 'alone';
  if (shapes.length === 0) return 'plain';
  return count === 2 && sum(shapes) < ACROSS ? 'wide' : 'cards';
}

/** Where the main photo and About us's own go in a design whose first screen is a picture of KWAZO's. `beside`: the part the main
 *  photo stands beside: About us, or, where the page shows none, the first part that can and has no photo of its own; null, on its own
 *  under the first screen. `together`: in one row with About us's own. `own`: where those go: `inside` About us, `under` it
 *  across the page, or beside the reasons that follow it (`highlights`). `parts`: those the page shows, in order; `can`: the parts
 *  that can stand beside a photo; `shapesOf(part)`: its photos' shapes; `words`: whether About us has any. */
export function mainPhotoPlan({ parts, can, shapesOf, words }) {
  if (!parts.includes('about')) return { beside: parts.find((part) => can.includes(part) && shapesOf(part).length === 0) ?? null, together: false, own: 'inside' };
  const own = shapesOf('about');
  if (!words) return { beside: null, together: true, own: 'inside' };
  if (own.length === 0) return { beside: 'about', together: false, own: 'inside' };
  if (photoSide(own) === 'across') return { beside: 'about', together: false, own: 'under' };
  if (parts[parts.indexOf('about') + 1] === 'highlights' && shapesOf('highlights').length === 0) return { beside: 'about', together: false, own: 'highlights' };
  return { beside: null, together: true, own: 'inside' };
}
