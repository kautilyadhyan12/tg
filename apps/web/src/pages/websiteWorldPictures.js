// THE PICTURES A 3D WORLD MAKES FOR ITSELF (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11): the grain of its
// floors, the soft shadow under things and the business's name for its signs. Drawn on the visitor's own device, so nothing is
// fetched for them.

import { bestLines, lineUnder } from './websiteWorldStills';

/** A canvas `w` by `h`, drawn by `draw(pen, w, h)`. */
export function pictureOf(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  return canvas;
}

/** The same row of chances every time: a floor looks the same on every visit. */
function chances(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A soft round spot, going to nothing at its edge. */
function spot(pen, x, y, size, rgb, much, hold = 0) {
  const fill = pen.createRadialGradient(x, y, 0, x, y, size);
  fill.addColorStop(0, `rgba(${rgb},${String(much)})`);
  if (hold > 0) fill.addColorStop(0.7, `rgba(${rgb},${String(hold)})`);
  fill.addColorStop(1, `rgba(${rgb},0)`);
  pen.fillStyle = fill;
  pen.fillRect(x - size, y - size, size * 2, size * 2);
}

const SIDE = 512;

function boards(pen) {
  const chance = chances(5);
  const high = 64;
  for (let row = 0; row < 8; row += 1) {
    const cut = chance() * SIDE;
    for (const k of [0, 1]) {
      const g = String(Math.round(116 + chance() * 26));
      pen.fillStyle = `rgb(${g},${g},${g})`;
      for (const over of [-SIDE, 0]) pen.fillRect(cut + k * 256 + over, row * high, 256, high);
      pen.fillStyle = 'rgba(40,30,20,.5)';
      for (const over of [-SIDE, 0]) pen.fillRect(cut + k * 256 + over, row * high, 1.6, high);
    }
    pen.fillStyle = 'rgba(40,30,20,.45)';
    pen.fillRect(0, row * high, SIDE, 1.4);
    for (let i = 0; i < 40; i += 1) {
      pen.fillStyle = `rgba(60,45,30,${String(0.03 + chance() * 0.05)})`;
      pen.fillRect(chance() * SIDE, row * high + chance() * high, 80 + chance() * 200, 1);
    }
  }
}

/** A gym's rubber: specks, and the joins of its tiles. */
function rubber(pen) {
  const chance = chances(9);
  pen.fillStyle = '#7e7e7e';
  pen.fillRect(0, 0, SIDE, SIDE);
  for (let i = 0; i < 5200; i += 1) {
    const g = chance() < 0.62 ? 40 + chance() * 60 : 150 + chance() * 90;
    const size = 0.8 + chance() * 1.9;
    pen.fillStyle = `rgba(${String(g)},${String(g * 0.97)},${String(g * 0.93)},${String(0.25 + chance() * 0.45)})`;
    pen.fillRect(chance() * SIDE, chance() * SIDE, size, size);
  }
  pen.fillStyle = 'rgba(10,10,10,.55)';
  for (const at of [0, 256]) {
    pen.fillRect(at, 0, 1.6, SIDE);
    pen.fillRect(0, at, SIDE, 1.6);
  }
  pen.fillStyle = 'rgba(230,220,210,.22)';
  for (const at of [2, 258]) {
    pen.fillRect(at, 0, 1, SIDE);
    pen.fillRect(0, at, SIDE, 1);
  }
}

function stone(pen) {
  const chance = chances(13);
  pen.fillStyle = '#808080';
  pen.fillRect(0, 0, SIDE, SIDE);
  for (let i = 0; i < 260; i += 1) {
    const g = chance() < 0.5 ? 96 : 160;
    const size = 20 + chance() * 90;
    const [x, y] = [chance() * SIDE, chance() * SIDE];
    for (const across of [x, x - SIDE]) for (const down of [y, y - SIDE]) spot(pen, across, down, size, `${String(g)},${String(g)},${String(g)}`, 0.09);
  }
  pen.fillStyle = 'rgba(70,60,50,.4)';
  for (const at of [0, 256]) {
    pen.fillRect(at, 0, 1.4, SIDE);
    pen.fillRect(0, at, SIDE, 1.4);
  }
}

/** Trees out of the window, out of focus. */
function trees(pen, w, h) {
  const chance = chances(21);
  const sky = pen.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#f4f7ea');
  sky.addColorStop(0.5, '#dfe9bf');
  sky.addColorStop(1, '#8aa35c');
  pen.fillStyle = sky;
  pen.fillRect(0, 0, w, h);
  const greens = ['96,138,58', '140,176,84', '70,108,48', '190,208,128', '232,238,190'];
  for (let i = 0; i < 420; i += 1) {
    const y = h * (0.12 + 0.95 * chance());
    const size = 8 + chance() * 26;
    const green = greens[Math.floor(chance() * (y < h * 0.4 ? 5 : 4))];
    const x = chance() * w;
    for (const over of [-w, 0]) spot(pen, x + over, y, size, green, 0.35 + 0.25 * (i / 420), 0.22);
  }
}

/** The grains a floor can have, by the number the world's file names them with; middle grey is the floor's own colour. */
export const GRAINS = [
  () =>
    pictureOf(4, 4, (pen) => {
      pen.fillStyle = '#808080';
      pen.fillRect(0, 0, 4, 4);
    }),
  () => pictureOf(SIDE, SIDE, boards),
  () => pictureOf(SIDE, SIDE, rubber),
  () => pictureOf(SIDE, SIDE, stone),
];
export const treesOutside = () => pictureOf(SIDE, 256, trees);

/** A square's soft shadow, the square itself not drawn. */
export const softShadow = () =>
  pictureOf(128, 128, (pen) => {
    pen.shadowColor = '#000';
    pen.shadowBlur = 22;
    pen.shadowOffsetX = 200;
    pen.fillStyle = '#000';
    pen.fillRect(-170, 30, 68, 68);
  });

const LETTERS = "'PG Inter', Inter, system-ui, sans-serif";
/** The lettering a sign is written in, to be there before it is. */
export const SIGN_FONT = `800 100px ${LETTERS}`;

const SIGN_PX = 1024;
/** The business's name as a picture, as big as its place takes: `{ picture, w, h }`, its own size in the world. */
export function nameSign(text, { fill, halo, w, h }) {
  const { lines, size } = bestLines(text, { w, h });
  const letters = size * SIGN_PX;
  const high = Math.ceil(lines.length * letters * 1.08 + 60);
  const picture = pictureOf(SIGN_PX, high, (ink) => {
    ink.font = `800 ${letters.toFixed(1)}px ${LETTERS}`;
    ink.textAlign = 'center';
    ink.letterSpacing = `${(-0.02 * letters).toFixed(2)}px`;
    ink.fillStyle = fill;
    if (halo !== undefined) {
      ink.shadowColor = halo;
      ink.shadowBlur = 26;
    }
    // Twice where it glows, so that the glow is seen.
    for (let k = 0; k < (halo === undefined ? 1 : 2); k += 1) lines.forEach((line, i) => ink.fillText(line, SIGN_PX / 2, high / 2 + lineUnder(i, lines.length) * letters));
  });
  return { picture, w, h: (w * high) / SIGN_PX };
}
