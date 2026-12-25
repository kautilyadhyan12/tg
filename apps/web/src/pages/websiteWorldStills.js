// WHAT THE STILL PICTURES OF THE 3D PLACES NEED TO KNOW (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11): every visit has
// this. The places themselves come after, for a page that moves (`websiteWorldRun.js`, `websiteWalk.js`, `websiteTown.js`), and
// `websiteWorld.test.js` holds them to what is said here.

/** How wide and how high each still picture is, on a phone and beside the words, by what it is of; the styles (`websiteWorld.css`) and the
 *  tool that draws them hold to it. */
export const SHOTS = {
  first: { phone: [1000, 720], wide: [2100, 1000] },
  band: { phone: [800, 500], wide: [1700, 520] },
  close: { phone: [760, 520], wide: [1200, 820] },
};

/** Where the business's name is written: its middle, the way it faces, how wide and high it may be, what it is on (`SIGNS`), and the still
 *  pictures it is written in (`seen`): those with nothing in front of it, a still picture's name being laid over the whole of it. In Showroom over
 *  the door, over the desk and in the last room; in Drive over the front of the building. */
export const HALL_SIGNS = [
  { at: [0, 3.86, 0.03], n: [0, 0, 1], w: 6.4, h: 1.15, say: 'dark', seen: ['first'] },
  { at: [2.15, 2.2, -7.88], n: [0, 0, 1], w: 3.7, h: 0.95, say: 'light', seen: ['close'] },
  { at: [3.6, 2.1, -29.9], n: [0, 0, 1], w: 5.6, h: 1, say: 'on', seen: [] },
];
export const TOWN_SIGNS = [{ at: [-0.5, 4.62, -21.5], n: [0, 0, 1], w: 9.6, h: 1.3, say: 'dark', seen: ['first', 'close'] }];
/** How a sign's letters are, by what the sign is on; on the business's own colour they are what the page writes on it. */
export const SIGNS = { dark: { fill: '#1d1b19' }, light: { fill: '#fff6e6', halo: 'rgba(255,214,150,.9)' } };

/** Where each still picture with a name in it was seen from: where the first screen starts, and the last picture half way past. */
export const hallStills = {
  first: (wide) => ({ eye: [0.2, 1.65, 9.2], look: [0, 2.05, 0], ...(wide ? { tall: 48, across: 0.3, down: 0.12 } : { tall: 62, across: 0, down: 0.32 }) }),
  close: () => ({ eye: [-2.25, 1.6, -2.75], look: [2, 1.4, -7.2], tall: 50 }),
};
export const townStills = {
  first: (wide) => (wide ? { eye: [6.92, 20.74, 50.02], look: [3.4, 0.5, 13.5], tall: 34, across: 0.28, down: 0 } : { eye: [7.624, 24.788, 57.324], look: [3.4, 0.5, 13.5], tall: 34, across: 0, down: 0.05 }),
  close: (wide) => ({ eye: [-23.353, 29, 40.788], look: [0, 0, -2], tall: wide ? 38 : 44 }),
};

/** A name broken into `n` lines of about one length, never in the middle of a word. */
export function inLines(text, n) {
  const words = text.trim().split(/\s+/);
  const most = Math.ceil(text.length / n);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line !== '' && `${line} ${word}`.length > most + 2 && lines.length < n - 1) {
      lines.push(line);
      line = word;
    } else line = line === '' ? word : `${line} ${word}`;
  }
  lines.push(line);
  return lines;
}

/** The letters of the signs' lettering (Inter at its heaviest) by how wide they are where a line is 100 high, measured from it. */
const WIDTHS = Object.entries({ 22: ' ', 28: 'ijl', 29: 'I', 34: "‘’',.:·", 36: '!;', 38: '()[]`t|/\\', 42: 'fr', 46: '-1•', 49: '_^{}–', 57: 'Ls”“', 59: '*?z"7FJakx', 61: 'ceEovy', 64: '5bdghnpqu2', 66: 'P#$3689BRS', 69: '&TZ+04<=>~', 73: 'DU', 76: 'CKGHYX', 78: 'ANOVQ', 87: 'w', 94: 'mM', 104: '%@W—' });
const WIDTH_OF = new Map(WIDTHS.flatMap(([width, letters]) => [...letters].map((letter) => [letter, Number(width)])));
/** Any other letter: one of an alphabet, or a whole sign of Chinese, Japanese or Korean. */
const OTHER = 72;
const SQUARE = 100;
const SQUARES_FROM = 0x1100;
/** How wide a line is, for letters 1 high. A letter with a mark on it is as wide as without. */
export const lineWidth = (line) => [...line.normalize('NFD').replace(/\p{M}/gu, '')].reduce((sum, letter) => sum + (WIDTH_OF.get(letter) ?? (letter.codePointAt(0) < SQUARES_FROM ? OTHER : SQUARE)), 0) / 100;

/** How far under a sign's middle line `i` of `many` stands, for letters 1 high: its capitals are about its middle. The still picture and the moving one
 *  both write it here, so the name stays where it is as one takes over from the other. */
export const lineUnder = (i, many) => (i - (many - 1) / 2) * 1.08 + 0.36;

/** On one line, two or three: whichever lets the name be written biggest in a place `w` by `h`. Returns `{ lines, size }`, `size` as a part of `w`. */
export function bestLines(text, { w, h }) {
  let best = null;
  for (let n = 1; n <= Math.min(3, text.trim().split(/\s+/).length); n += 1) {
    const lines = inLines(text, n);
    const size = Math.min(0.92 / Math.max(...lines.map(lineWidth)), (h / w - 0.03) / (lines.length * 1.08));
    if (best === null || size > best.size) best = { lines, size };
  }
  return best;
}
