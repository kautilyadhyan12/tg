// WHERE EVERY DOT OF "DOTS" STANDS (ROADMAP Stage 2 item 29, Q13-c; spec Part 3 §16.11): the figure, the sun behind it, the floor it
// stands on and the field all round. Said once: the page's code draws them moving (`websiteField.js`), and the still picture the page
// arrives with is made of the very same sums (`tools/website-art.mjs`). No imports, so that the tool can read it.

/** How each picture of dots stands in its box, in dots of the figure: its columns and rows, the row its things stand on (`foot`), where
 *  its middle is across the box and its foot down it, how big a dot's place may be as shares of the box's width and height, how
 *  many dots the poster is high (`r`), how far apart the field's own dots are (`gap`), and how far the floor goes either side of the
 *  middle (`floor`). The styles say the same (`websiteDots.css`), for the still picture. */
export const FIELDS = {
  wide: { w: 170, h: 110, foot: 107, across: 0.68, down: 0.86, byWidth: 0.0041, byHeight: 0.008, r: 125, gap: 4.2, floor: 82 },
  phone: { w: 98, h: 93, foot: 90, across: 0.5, down: 0.9, byWidth: 0.01, byHeight: 0.01, r: 100, gap: 4.6, floor: 48 },
  row: { w: 204, h: 51, foot: 44, across: 0.5, down: 0.86, byWidth: 1 / 204, byHeight: 1 / 51, r: 51, gap: 2.9, floor: 94 },
  rowphone: { w: 72, h: 41, foot: 35, across: 0.5, down: 0.86, byWidth: 1 / 72, byHeight: 1 / 41, r: 41, gap: 2.9, floor: 33 },
  close: { w: 170, h: 110, foot: 107, across: 0.5, down: 0.88, byWidth: 1 / 170, byHeight: 0.008, r: 125, gap: 4.2, floor: 82 },
};

/** The kinds of business whose figure lies down. */
export const LIES = ['pilates_studio'];

/** The sun behind the figure, in shares of the poster's height: how far over the floor its middle is, and how big it is. A figure that
 *  lies down has a lower, smaller one. A row of things has none. */
export const SUNS = { stands: { up: 0.3, size: 0.4 }, lies: { up: 0.16, size: 0.36 } };
export function sunOf(name, low) {
  const { w, foot, r } = FIELDS[name];
  if (name.startsWith('row')) return null;
  const { up, size } = low ? SUNS.lies : SUNS.stands;
  return { x: w / 2, y: foot - up * r, r: size * r };
}

/** A dot of the figure is drawn where it is at least this bright. */
const SEEN = 0.1;
/** The middle of the figure's dot `i` along row `j`: every other row starts half a dot in, as a printed picture's do. */
export const dotAt = (i, j) => [i + (j % 2 === 1 ? 0.75 : 0.25), j + 0.5];

/** The figure's dots, `[x, y, radius, light]` each: `light(p)` is how bright point `p` of its picture is, 0 to 1. */
export function figureDots({ w, h }, light) {
  const out = [];
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const l = light(j * w + i);
      if (l < SEEN) continue;
      out.push([...dotAt(i, j), 0.21 + 0.26 * l, l]);
    }
  }
  return out;
}

/** How far round a dot of the figure the sun behind it is hidden, in dots. */
const ROUND = 2;
/** Whether the figure stands in front of a point: a dot of it is there, or close by. */
export function coverOf({ w, h }, light) {
  const all = new Uint8Array(w * h);
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      if (light(j * w + i) < SEEN) continue;
      for (let y = Math.max(0, j - ROUND); y <= Math.min(h - 1, j + ROUND); y += 1) all.fill(1, y * w + Math.max(0, i - ROUND), y * w + Math.min(w, i + ROUND + 1));
    }
  }
  return (x, y) => x >= 0 && x < w && y >= 0 && y < h && all[Math.floor(y) * w + Math.floor(x)] === 1;
}

/** The field's dots from `left` to `right` and `top` to `bottom`: `sun` those in the sun, `[x, y, radius, hidden]`, biggest at its top and
 *  smaller down to the floor, 1 for one behind the figure (`covered`); and `field` the rest, whose size is the wave's. Their rows
 *  are counted from the floor's middle, wherever the box ends. */
export function fieldDots({ w, foot, gap }, sun, { left, right, top, bottom }, covered) {
  const out = { sun: [], field: [] };
  for (let j = Math.floor((foot - bottom) / gap); foot - (j + 0.5) * gap > top; j += 1) {
    const y = foot - (j + 0.5) * gap;
    const shift = Math.abs(j % 2) === 1 ? 0.5 : 0;
    for (let i = Math.floor((left - w / 2) / gap - shift); w / 2 + (i + shift) * gap < right; i += 1) {
      const x = w / 2 + (i + shift) * gap;
      if (sun === null || y > foot - 0.4 * gap || Math.hypot(x - sun.x, y - sun.y) >= sun.r) {
        out.field.push([x, y]);
        continue;
      }
      const down = (y - (sun.y - sun.r)) / (foot - (sun.y - sun.r));
      out.sun.push([x, y, gap * (0.42 - 0.27 * down), covered(x, y) ? 1 : 0]);
    }
  }
  return out;
}

/** The floor: a fine line of dots, thinning out at its two ends. */
export function floorDots({ w, foot, floor, r }) {
  const step = r / 100;
  const out = [];
  for (let x = -floor; x <= floor; x += step) out.push([w / 2 + x, foot, 0.0026 * r * Math.min(1, (floor - Math.abs(x)) / (0.09 * r))]);
  return out.filter(([, , size]) => size > 0);
}

/** A field dot at rest, in shares of the space between two, and how much it is seen; the wave makes it bigger. */
export const REST = { size: 0.032, field: 0.6, sun: 0.95 };
/** How much a dot of the figure is seen, by how bright it is. */
export const shadeOf = (light) => 0.32 + 0.68 * light;
