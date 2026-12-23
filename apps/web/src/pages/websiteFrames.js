// A BUSINESS'S OWN PHOTOS IN A MOVING DESIGN (ROADMAP Stage 2 item 29, Q13; spec Part 3 §16.11): each whole, at its own shape,
// its frame the photo itself (Kd, 2026-12-10 and 2026-12-23), so a frame is never given a shape of its own. Photos side by side
// share one height, each as wide as its shape asks.

/** The shape a photo is given until its own is known: one picked in Your website and not yet loaded. */
export const SHAPE_UNKNOWN = 4 / 3;
/** A photo's shape, its width over its height, or null when its size is not known. */
export const shapeOf = (photo) => (photo.width > 0 && photo.height > 0 ? photo.width / photo.height : null);

/** A photo is drawn up to this many times its own size: past it, it is a blur. */
const LARGEST = 1.5;
/** One row of photos, for the styles (websiteLayout.css): their shapes together (`--line`), the widest of them (`--most`), the gaps between
 *  them (`--gaps`) and the tallest the row may be, for the smallest of them (`--tall`). `photos` have their own sizes, where known. */
export const photoRow = (photos, shapes) => ({
  '--line': shapes.reduce((all, one) => all + one, 0),
  '--most': Math.max(...shapes),
  '--gaps': shapes.length - 1,
  '--tall': `${String(Math.min(9999, ...photos.filter((photo) => photo.height > 0).map((photo) => Math.round(photo.height * LARGEST))))}px`,
});

/** A coach's photo: its own shape, but never a card too narrow for a name or wider than a phone. Past these the photo is still
 *  whole, with the card's colour beside it. */
export const coachShape = (shape) => Math.min(1.8, Math.max(0.62, shape));
