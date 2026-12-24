// HOW 3D GALLERY'S RING TURNS, AND WHAT IS ON IT (ROADMAP Stage 2 item 29, Q13-c; spec Part 3 §16.11): the sums alone, for the page's code
// and its tests.
import { GYM_PAGE_WHEEL_ALONE } from '@app/shared';
import { ease } from './websiteMotion';

/** The cards of the ring, and how far apart they stand, in degrees. */
export const CARDS = 10;
export const APART = 360 / CARDS;

/** What is on the ring's cards, each `{ photo }`, one of the business's own, or `{ art }`, one of KWAZO's `cards`. Under five of its own,
 *  KWAZO's stand in the places left; from five on the ring is the business's alone, and a photo that comes twice stands straight across
 *  from itself, so nobody sees it beside itself. */
export function onRing(photos, cards) {
  const n = Math.min(photos.length, CARDS);
  if (n < GYM_PAGE_WHEEL_ALONE) return cards.map((art, i) => (i < n ? { photo: photos[i] } : { art }));
  const half = CARDS / 2;
  const twice = CARDS - n;
  return Array.from({ length: CARDS }, (_, i) => ({ photo: photos[i < half ? i : i - half < twice ? i - half : i - twice] }));
}

/** The widest card, KWAZO's being 1 wide and 4/3 high. */
const WIDEST = 1.2;
/** The card of a photo `shape` wide for its height: the photo's own shape, so that it is whole (Kd, 2026-12-10). */
export function cardFor(shape) {
  const w = Math.min(WIDEST, (4 / 3) * shape);
  return { w, h: w / shape };
}

/** How far the ring has been turned by a scroll `p` of the way past `n` stops: once round over all of them, and at each stop a card
 *  faces the visitor. */
export function turnedBy(p, n) {
  const at = Math.min(1, Math.max(0, p)) * n;
  const i = Math.min(n - 1, Math.floor(at));
  const card = (stop) => Math.round((CARDS * stop) / n);
  return APART * (card(i) + (card(i + 1) - card(i)) * ease(at - i));
}

/** How bright a card is that is turned `angle` away from the visitor: whole in front, half at the sides, a little more at the back. */
export function litAt(angle) {
  const facing = Math.cos((angle * Math.PI) / 180);
  return 0.5 + 0.5 * Math.max(0, facing) + 0.12 * Math.max(0, -facing);
}

/** The ring let go by a finger or the mouse, a sixtieth of a second later: it glides, slower and slower, and comes to rest with a card in
 *  front. `spin` is how far it was turned by hand and `speed` how fast, in degrees. */
export function glide({ spin, speed }) {
  if (Math.abs(speed) > 0.35) return { spin: spin + speed, speed: speed * 0.95 };
  const home = Math.round(spin / APART) * APART;
  const left = home - spin;
  return Math.abs(left) < 0.05 ? { spin: home, speed: 0 } : { spin: spin + left * 0.12, speed: 0 };
}

/** The curved wall between the parts: how many cards it has, and which stands in the middle as it goes past, `sp` 0 to 1. The first of
 *  them come again at its end, so that it has no end in sight. */
export const WALL = 14;
export const inMiddle = (sp) => 4 + 5 * sp;
