// WHERE THINGS SIT ON A BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29; spec Part 3 §16.11), in every look. A business shows one coach
// or twelve, and photos of any shape, so each part's place is worked out from what is in it (Kd, 2026-12-24: "some boxes big
// some small , some pic big some small , uneveb layout"): every row starts and ends where the others do, boxes on one row are of one
// size, photos on one row of one height, and nothing stands alone beside an empty half. The styles are in websiteLayout.css.

const sum = (list) => list.reduce((all, one) => all + one, 0);

/** Photos together at least this many times as wide as they are tall lie in one row across the page. Narrower ones, which would be
 *  taller than the window there, stand beside the part's words. */
export const ACROSS = 2.2;

/** Where a part's photos go: `beside` its words, `across` the page under them, or null for none. */
export const photoSide = (shapes) => (shapes.length === 0 ? null : sum(shapes) < ACROSS ? 'beside' : 'across');

/** On a phone, photos too wide together to share its width at a height worth seeing (under 200 px) slide sideways, of one height. */
export const slidesOnPhone = (shapes) => shapes.length > 1 && sum(shapes) > 1.75;

/** Words this long are taller than the photo beside them: they start level with it, and it stays in sight while they are read. */
export const longWords = (words) => words.length > 900;

/** Words this long are read at the left, never line by line in the middle. */
export const wordsToRead = (words) => words.length > 240;

/** How many equal boxes stand on a row, of the numbers in `rows` (the biggest first): all of them where they fit on one, else the
 *  number that leaves the fewest places empty on the last row, which stands in the middle. */
export function columnsFor(count, rows) {
  if (count <= rows[0]) return Math.max(1, count);
  const empty = (across) => (across - (count % across)) % across;
  return rows.reduce((best, across) => (empty(across) < empty(best) ? across : best));
}

/** Memberships on a row, or coaches with no photos: `mid` on a tablet and in Your website, `big` on a computer. */
export const cardsAcross = (count) => ({ mid: columnsFor(count, [3, 2]), big: columnsFor(count, [4, 3]) });

/** How wide the widest of these prices is drawn, in a look's widest digit (`--digit`, gymPage.css): a comma, a point or a space is a
 *  little over half of one, a letter or a money sign up to 1.3. All of them are sized by it, from the box they are in, so none is ever
 *  cut or runs under the next box, and all on a row are of one size. */
export function priceWidth(amounts) {
  const widths = amounts.map((amount) => sum([...amount].map((letter) => (/\d/.test(letter) ? 1 : /[.,'’\s]/.test(letter) ? 0.6 : 1.3))));
  return Math.round(Math.max(0, ...widths) * 100) / 100;
}

/** Prices too long for four boxes on a small computer's row: as many stand there as on a tablet. */
export const longPrice = (wide) => wide > 9;

/** Where the box a Join opens stands among the memberships (their CSS `order`, ten apart): under the row its own is on, the others in
 *  their order and of one size still. `at`: its place in the list; `across`: how many stand on a row. */
export const orderOpen = (at, across) => (Math.floor(at / across) + 1) * across * 10 - 5;

/** How the coaches stand. One is laid out as a part of its own: the photo beside the words, or, with none, a box beside the heading.
 *  More: `cards`, `wide` ones with the photo beside the words where two photos held upright would be taller than the window. */
export function teamAs(shapes, count) {
  if (count === 1) return shapes.length === 1 ? 'one' : 'alone';
  if (shapes.length === 0) return 'plain';
  return count === 2 && sum(shapes) < ACROSS ? 'wide' : 'cards';
}

/** Parts as wide as the page: beside a photo a row of prices, classes, people or days has half the room it needs. */
const NEVER_BESIDE = ['memberships', 'classes', 'coaches', 'hours'];

/** Where the main photo and About us's own go in a design whose first screen is a picture of KWAZO's. `beside`: the part the main
 *  photo stands beside: About us, or, where the page shows none, the first part that can and has no photo of its own; null, on its own
 *  under the first screen. `together`: in one row with About us's own. `own`: where those go: `inside` About us, `under` it
 *  across the page, or beside the reasons that follow it (`highlights`). `parts`: those the page shows, in order;
 *  `shapesOf(part)`: its photos' shapes; `words`: whether About us has any. */
export function mainPhotoPlan({ parts, shapesOf, words }) {
  if (!parts.includes('about')) return { beside: parts.find((part) => !NEVER_BESIDE.includes(part) && shapesOf(part).length === 0) ?? null, together: false, own: 'inside' };
  const own = shapesOf('about');
  if (!words) return { beside: null, together: true, own: 'inside' };
  if (own.length === 0) return { beside: 'about', together: false, own: 'inside' };
  if (photoSide(own) === 'across') return { beside: 'about', together: false, own: 'under' };
  if (parts[parts.indexOf('about') + 1] === 'highlights' && shapesOf('highlights').length === 0) return { beside: 'about', together: false, own: 'highlights' };
  return { beside: null, together: true, own: 'inside' };
}
