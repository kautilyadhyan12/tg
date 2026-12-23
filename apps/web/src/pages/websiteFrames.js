// A BUSINESS'S OWN PHOTOS IN A MOVING DESIGN (ROADMAP Stage 2 item 29, Q13; spec Part 3 §16.11): each whole, at its own shape,
// its frame the photo itself (Kd, 2026-12-10 and 2026-12-23), so a frame is never given a shape of its own. Photos side by side
// share one height, each as wide as its shape asks.

/** The shape a photo is given until its own is known: one picked in Your website and not yet loaded. */
export const SHAPE_UNKNOWN = 4 / 3;
/** A photo's shape, its width over its height, or null when its size is not known. */
export const shapeOf = (photo) => (photo.width > 0 && photo.height > 0 ? photo.width / photo.height : null);

/** How wide a photo is itself, for the styles (`--own`): it is never drawn larger, where it would be a blur. */
export const ownWidth = (photo) => (photo.width > 0 ? { '--own': `${String(photo.width)}px` } : {});

/** The widest a line of photos may be, in photo heights, before each is too low to see on a phone: two tall ones and a square
 *  fit; two wide ones do not. */
const LINE_MOST = 2.4;
const sum = (list) => list.reduce((all, one) => all + one, 0);
/** How tall these lines are together, across a column one wide: a photo on its own is never taller than the column is wide. */
const tallness = (lines) => sum(lines.map((line) => Math.min(1, 1 / sum(line))));

/** One to three photos' shapes, in the business's order, as the lines they are drawn in on a phone or beside words: on one line
 *  while they fit, else one on its own and two together, whichever way is lower. */
export function photoLines(shapes) {
  if (shapes.length < 2 || sum(shapes) <= LINE_MOST) return [shapes];
  if (shapes.length === 2) return [[shapes[0]], [shapes[1]]];
  const [a, b, c] = shapes;
  const first = [[a], [b, c]];
  const last = [[a, b], [c]];
  return tallness(last) < tallness(first) ? last : first;
}

/** What each photo's place is told, for the styles: its shape (`--r`), its line's shapes together (`--line`) and the gaps in that
 *  line (`--gaps`). */
export const photoPlaces = (shapes) => photoLines(shapes).flatMap((line) => line.map((r) => ({ '--r': r, '--line': sum(line), '--gaps': line.length - 1 })));
/** The same for the whole row, which a wide page draws on one line. */
export const photoRow = (shapes) => ({ '--line': sum(shapes), '--gaps': shapes.length - 1 });

/** A coach's photo: its own shape, but never a card too narrow for a name or wider than a phone. Past these the photo is still
 *  whole, with the card's colour beside it. */
export const coachShape = (shape) => Math.min(1.8, Math.max(0.62, shape));
