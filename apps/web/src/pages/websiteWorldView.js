// WHERE A 3D WORLD IS SEEN FROM (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11): the sums of a view and what is under
// a point of it. No browser is asked for anything here.

export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => {
  const long = Math.hypot(a[0], a[1], a[2]) || 1;
  return a.map((v) => v / long);
};
/** `a` with `k` of the way to `b` gone, each of their numbers. */
export const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export const clamp = (v, least = 0, most = 1) => Math.min(most, Math.max(least, v));

/** The furthest that is drawn, in metres. */
const FURTHEST = 160;
/** The view from `eye` to `look`, as the graphics take it: `tall` its opening in degrees, `aspect` its box's width over its height, and
 *  its middle moved `across` and `down` that box, in halves of it. */
export function viewOf({ eye, look, tall, aspect, across = 0, down = 0, near = 0.08 }) {
  const z = unit(minus(eye, look));
  const x = unit(cross([0, 1, 0], z));
  const y = cross(z, x);
  const f = 1 / Math.tan((tall * Math.PI) / 360);
  const a = f / aspect;
  const k = (FURTHEST + near) / (near - FURTHEST);
  const q = (2 * FURTHEST * near) / (near - FURTHEST);
  const t = [-dot(x, eye), -dot(y, eye), -dot(z, eye)];
  const m = [];
  for (let i = 0; i < 3; i += 1) m.push(a * x[i] - across * z[i], f * y[i] - down * z[i], k * z[i], -z[i]);
  m.push(a * t[0] - across * t[2], f * t[1] - down * t[2], k * t[2] + q, -t[2]);
  return new Float32Array(m);
}

/** Where a place in the world is on the picture: across and up it, -1 to 1, and how far off (nothing in front of it: 0 or less). */
export function seenAt(view, [x, y, z]) {
  const row = (r) => view[r] * x + view[4 + r] * y + view[8 + r] * z + view[12 + r];
  const far = row(3);
  return [row(0) / far, row(1) / far, far];
}

/** Which of `sheets` (each its four `corners`, round from the lower left) is nearest under a point of the picture, 0 to 1 across and down
 *  it; null for none. */
export function sheetAt(view, sheets, x, y) {
  const at = [x * 2 - 1, 1 - y * 2];
  let best = null;
  let nearest = Infinity;
  for (const sheet of sheets) {
    const c = sheet.corners.map((corner) => seenAt(view, corner));
    const facing = c.every(([, , far]) => far > 0.05) && c.every((a, i) => {
      const b = c[(i + 1) % 4];
      return (b[0] - a[0]) * (at[1] - a[1]) - (b[1] - a[1]) * (at[0] - a[0]) >= 0;
    });
    if (facing && c[0][2] < nearest) {
      nearest = c[0][2];
      best = sheet;
    }
  }
  return best;
}

/** A colour of the page's, `#rrggbb`, as light adds it up. */
export const asLight = (hex) =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.trim().slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
