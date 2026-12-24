// HOW 3D GALLERY'S RING TURNS (ROADMAP Stage 2 item 29, Q13-c; spec Part 3 §16.11): the sums alone, for the page's code and its tests.
import { ease } from './websiteMotion';

/** The cards of the ring, and how far apart they stand, in degrees. */
export const CARDS = 10;
export const APART = 360 / CARDS;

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
