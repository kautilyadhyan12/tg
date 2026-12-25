// THE WALK THROUGH SHOWROOM (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), as Kd passed it in the demo of 2026-12-25: in at the front
// door and from room to room, to a place for each stop. Pure: how far the visitor has scrolled goes in, where they stand and what they
// look at comes out.
import { ease } from './websiteMotion';
import { between, clamp, minus } from './websiteWorldView';

/** The way in metres, from outside the door: which stop a place is for, where the visitor's eyes are, and what they look at. */
const WAY = [
  ['open', [0.2, 1.65, 9.2], [0, 2.05, 0]],
  [null, [0, 1.62, 4], [0, 1.7, -4]],
  [null, [-0.3, 1.6, -0.4], [1.1, 1.5, -7]],
  ['about', [-1.0, 1.6, -2.2], [1.9, 1.45, -7.5]],
  [null, [-2.3, 1.6, -5.9], [-2.0, 1.5, -12]],
  ['memberships', [-3.35, 1.6, -8.8], [-0.8, 1.5, -11.7]],
  [null, [-2.6, 1.62, -12.2], [-1.3, 1.5, -20]],
  ['facilities', [-3.5, 1.72, -14.9], [2.2, 1.1, -21.5]],
  [null, [-3.35, 1.7, -19.6], [1.2, 1.2, -27]],
  ['visit', [-2.5, 1.6, -25.0], [3.4, 1.4, -29.6]],
];

/** A smooth line through four numbers' two middle ones, `f` of the way between them. */
const through = (a, b, c, d, f) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3);
const at = (u) => {
  const i = Math.min(WAY.length - 2, Math.floor(u));
  const four = [i - 1, i, i + 1, i + 2].map((j) => WAY[clamp(j, 0, WAY.length - 1)]);
  const [eye, look] = [1, 2].map((part) => [0, 1, 2].map((axis) => through(...four.map((place) => place[part][axis]), u - i)));
  return { eye, look };
};

/** How far along each of many small steps of the way is, by how much is walked and how much the head turns, so that the walk goes at an
 *  even pace. */
const STEPS = 360;
const FAR = (() => {
  const far = [0];
  let was = at(0);
  for (let i = 1; i <= STEPS; i += 1) {
    const now = at((i / STEPS) * (WAY.length - 1));
    far.push(far[i - 1] + Math.hypot(...minus(now.eye, was.eye)) + 0.4 * Math.hypot(...minus(now.look, was.look)));
    was = now;
  }
  return far;
})();
const placeAt = (s) => {
  let a = 0;
  let b = STEPS;
  while (b - a > 1) {
    const middle = (a + b) >> 1;
    if (FAR[middle] <= s) a = middle;
    else b = middle;
  }
  return at(((a + (s - FAR[a]) / Math.max(1e-6, FAR[b] - FAR[a])) / STEPS) * (WAY.length - 1));
};
const farTo = (stop) => FAR[Math.round((WAY.findIndex(([key]) => key === stop) / (WAY.length - 1)) * STEPS)];

/** The place a stop of the page's is shown from: a business that gives no address and no hours has Get in touch where Visit us would be. */
export const placeOfStop = (key) => (key === 'touch' ? 'visit' : key);

/** Where the visitor is, `p` of the way past `stops` (their keys): between which two places, and how far. */
export function legOf(p, stops) {
  const n = stops.length;
  const gone = clamp(p) * n;
  const i = Math.min(n - 1, Math.floor(gone));
  const place = (j) => (j === 0 ? 'open' : placeOfStop(stops[j - 1]));
  return { from: place(i), to: place(i + 1), k: ease(gone - i) };
}

/** `look`, seen from `eye`, once the head has turned by `yaw` and lifted by `pitch`. */
function lookedRound(eye, look, yaw, pitch) {
  const d = minus(look, eye);
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  return [eye[0] + d[0] * c - d[2] * s, eye[1] + d[1] + pitch * Math.hypot(d[0], d[2]), eye[2] + d[0] * s + d[2] * c];
}

/** How far each half of the door slides. */
const OPENS = 1.24;

/** Showroom's three pictures. `wide`: the words are beside the picture, not under it. `head`: how far the visitor looks to the side and up,
 *  -1 to 1, by the mouse or a finger. */
export const showroom = {
  first({ p, stops, wide, head = [0, 0] }) {
    const { from, to, k } = legOf(p, stops);
    const { eye, look } = placeAt(farTo(from) + (farTo(to) - farTo(from)) * k);
    const open = OPENS * ease((7.6 - eye[2]) / 3.4);
    // Outside, the front of the building stands lower, over the words.
    const outside = ease((eye[2] - 2) / 7);
    return {
      eye,
      look: lookedRound(eye, look, head[0] * (wide ? 0.24 : 1), head[1] * 0.12),
      tall: wide ? 48 : 62,
      across: wide ? 0.3 : 0,
      down: wide ? 0.12 * outside : 0.06 + 0.26 * outside,
      // Behind the front wall, but for the glass.
      hide: eye[2] > 0 ? ['trees'] : [],
      moves: { doorL: { by: [-open, 0, 0] }, doorR: { by: [open, 0, 0] } },
    };
  },
  band: ({ sp, wide }) => ({ eye: [-3.0, 1.75, -15.2 - 9.5 * sp], look: [4, 1.15, -17.4 - 9.5 * sp], tall: wide ? 30 : 44 }),
  close: ({ sp }) => ({ eye: between([-3.0, 1.6, -2.3], [-1.5, 1.6, -3.2], sp), look: [2.0, 1.4, -7.2], tall: 50 }),
};
