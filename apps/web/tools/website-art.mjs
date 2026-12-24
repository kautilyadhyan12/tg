// The website styles' drawings for each kind of business, made small for the screen they show on (ROADMAP Stage 2 item 29,
// Q13; Kd, 2026-12-12: "these images and assets etc need to be compacted optimized"). Kd makes the pictures from the prompts
// the terminal gives him, one folder a kind of business; this picks each style's own pictures out of a folder and writes
// them as WebP at the widths the website asks for, under `apps/web/src/assets/website/{style}/{kind}/`. Needs ffmpeg and
// ffprobe on the laptop.
//
//   node apps/web/tools/website-art.mjs <folder of Kd's pictures>            every style below
//   node apps/web/tools/website-art.mjs <folder of Kd's pictures> comic      one style
//   node apps/web/tools/website-art.mjs <folder of Kd's pictures> comic gym  one style for one kind of business
//
// It prints each style's size. The website's own test (`websiteArt.test.js`) holds every kind of business to the size limit
// per visit.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { FIELDS, LIES, sunOf } from '../src/pages/websiteDotGrids.js';
import { cutOut, dotGrid, lightGrid, onBlack, thingOf, writeCutOut, writeDots, writeGrid, writeLight, writeOnPaper, writePoster, writeSoftEdged } from './website-art-shapes.mjs';

/** Kd's folder for each kind of business the app knows (`orgTypeSchema`). A clinic has none of its own. */
const FOLDERS = {
  gym: 'gym',
  studio: 'fitness studio',
  crossfit_box: 'cross fitbox',
  yoga_studio: 'yoga studio',
  pilates_studio: 'pilates studio',
  personal_trainer: 'personal training',
};

/** Which of a kind's pictures each style is drawn with, as Kd approved them in the demo of 2026-12-18. `cuts`: Paper cutouts'
 *  things round the board, by their place among the cut-outs. `figure`: who stands in the middle of Liquid (`black`: the last figure
 *  drawn on black, in the folder of the kind `from` names, else its own; or a cut-out; one who lies down is drawn wider, `LIES`);
 *  `beside`: the two things at their feet; `row`: the things in Liquid's band; Dots is drawn with the same. `cards`: the ring's ten, in the order they go round, each `[which wide
 *  picture, how far across it, down it, how high, whose where another kind's]`, in the picture's own points; `last`: the picture at the
 *  end of 3D gallery, `[which wide picture, how far across it]`. They are the rooms and things that look like photos, never the comic's
 *  drawings (Kd, 2026-12-24: "our comic type pic are not going along with the vibe"). */
const PICKS = {
  gym: { cuts: [1, 7, 2, 5, 8, 3], figure: 'black', from: 'crossfit_box', beside: [1, 2], row: [7, 1, 8, 5], cards: [[1, 443, 0, 900], [2, 0, 0, 900], [0, 300, 250, 500], [3, 925, 0, 900], [2, 540, 0, 680], [0, 780, 170, 440], [2, 925, 0, 900], [3, 0, 0, 900], [0, 940, 190, 440], [2, 250, 60, 540]], last: [3, 125] },
  studio: { cuts: [1, 8, 3, 7, 2, 6], figure: 8, beside: [3, 2], row: [8, 3, 7, 2], cards: [[1, 80, 0, 900], [0, 330, 250, 520], [2, 880, 20, 660, 'personal_trainer'], [0, 890, 160, 430], [2, 1040, 0, 640, 'pilates_studio'], [1, 700, 0, 900], [0, 640, 200, 480], [2, 270, 40, 560, 'gym'], [2, 1060, 380, 520, 'yoga_studio'], [1, 470, 0, 900, 'personal_trainer']], last: [1, 125] },
  crossfit_box: { cuts: [2, 8, 3, 7, 1, 6], figure: 8, beside: [2, 6], row: [8, 2, 4, 6], cards: [[1, 60, 0, 900], [2, 250, 0, 900], [0, 900, 250, 500], [3, 0, 0, 900], [1, 900, 0, 900], [2, 925, 0, 900], [0, 480, 250, 500], [2, 0, 300, 600], [3, 925, 0, 900], [3, 440, 200, 640]], last: [3, 125] },
  yoga_studio: { cuts: [3, 2, 1], figure: 'black', beside: [1, 2], row: [2, 1, 2, 1], cards: [[1, 420, 0, 900], [2, 0, 0, 900], [0, 690, 230, 500], [2, 925, 0, 900], [1, 925, 0, 900], [0, 330, 250, 480], [2, 520, 90, 640], [0, 1080, 60, 500], [2, 1060, 380, 520], [0, 130, 330, 520]], last: [2, 125] },
  pilates_studio: { cuts: [1, 8, 2, 7, 3, 6], figure: 1, beside: [2, 3], row: [8, 2, 5, 3], cards: [[1, 300, 0, 900], [2, 80, 0, 900], [0, 960, 180, 480], [2, 925, 0, 900], [3, 60, 0, 900], [1, 925, 0, 900], [0, 590, 110, 520], [2, 860, 0, 620], [2, 420, 330, 570], [3, 925, 0, 900]], last: [3, 125] },
  personal_trainer: { cuts: [1, 7, 2, 5, 3, 6], figure: 'black', beside: [2, 1], row: [7, 5, 1, 3], cards: [[1, 470, 0, 900], [2, 300, 0, 900], [0, 1180, 250, 460], [3, 0, 0, 900], [2, 925, 0, 900], [0, 400, 130, 560], [2, 870, 30, 520], [2, 0, 330, 570], [0, 800, 220, 480], [3, 925, 0, 900]], last: [3, 125] },
};

const size = (file) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim();
const kb = (bytes) => `${(bytes / 1000).toFixed(0)} KB`;
/** One picture as WebP, `filter` first (a crop), then its width; no metadata is carried into the file. */
const webp = (from, to, width, quality, filter = '') => {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', from, '-vf', `${filter}scale=${width}:-2`, '-map_metadata', '-1', '-c:v', 'libwebp', '-quality', String(quality), to]);
  return statSync(to).size;
};
/** A phone's window is tall: it is sent the middle of a wide picture, all it could show of it, at the size a phone needs. */
const MIDDLE = 'crop=1080:900,';
const wideAndPhone = (from, to, n, quality, write = webp) => {
  write(from, join(to, `${n}-wide.webp`), 1500, quality);
  write(from, join(to, `${n}-phone.webp`), 900, quality, MIDDLE);
};

/** About the page's own paper in Flyover (`PAGE_LOOKS.flyover.bg`). */
const PAPER = '#F5EEE7';
/** What each of Flyover's stops shows, by the comic's drawings: greeted, a close-up, the floor, leaving. */
const STOPS = { about: 2, memberships: 5, facilities: 3, visit: 6 };

/** Each style's pictures, written into `to` from a kind's own: `wide` (1600 by 900: the place from above, then Pull-back's, then
 *  X-ray's two), `drawn` (1536 by 1024: the comic's six), `cuts` (1254 by 1254: the cut-outs, then the figures on black). */
const STYLES = {
  comic(to, { drawn }) {
    drawn.forEach((file, i) => {
      for (const w of [720, 1100]) webp(file, join(to, `${i + 1}-${w}.webp`), w, 56);
    });
    webp(drawn[0], join(to, 'thumb.webp'), 240, 56);
  },
  pull(to, { wide }, kind) {
    // From one thing in the place to the whole of it. A studio has one of these pictures, and its room as it is drawn for X-ray.
    const steps = kind === 'studio' ? [wide[1], wide.at(-2)] : wide.slice(1, -2);
    // Each fades out at its sides, so that it melts into the next, wider one as the view pulls back; the last is all there is.
    steps.forEach((file, i) => wideAndPhone(file, to, i + 1, 60, i < steps.length - 1 ? writeSoftEdged : webp));
    webp(steps[1], join(to, 'thumb.webp'), 240, 50, 'crop=1350:900,');
  },
  xray(to, { wide }) {
    const [room, plan] = wide.slice(-2);
    wideAndPhone(room, to, 1, 52);
    wideAndPhone(plan, to, 2, 46);
    // Beside the style's name: the plan on the left of the line, the room on the right of it.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', plan, '-i', room, '-filter_complex', '[0]crop=600:900:0:0[a];[1]crop=750:900:600:0[b];[a][b]hstack,drawbox=x=596:w=8:color=0xCFE9FF:t=fill,scale=240:-2', '-map_metadata', '-1', '-c:v', 'libwebp', '-quality', '50', join(to, 'thumb.webp')]);
  },
  cutouts(to, { drawn, cuts }, kind) {
    drawn.forEach((file, i) => webp(file, join(to, `${i + 1}.webp`), 640, 46));
    webp(drawn[0], join(to, 'thumb.webp'), 240, 50);
    PICKS[kind].cuts.forEach((n, i) => writeCutOut(cutOut(cuts[n - 1]), join(to, `cut${i + 1}.webp`), 240, 60));
  },
  liquid(to, { cuts }, kind) {
    const { figure, from = kind, beside, row } = PICKS[kind];
    const low = LIES.includes(kind);
    const thing = (n) => thingOf(cutOut(cuts[n - 1]));
    const person = figure === 'black' ? thingOf(onBlack(picturesOf(from).cuts.at(-1)), true) : thing(figure);
    const [near, far] = beside.map(thing);
    // The poster: a sun behind the figure, the figure on a line, the two things either side of its feet. `r`: its size in dots.
    const poster = ({ w, h, r, foot, far: hasFar }) =>
      dotGrid({
        w,
        h,
        foot,
        sun: low ? { x: w / 2, y: foot - 0.16 * r, r: 0.36 * r } : { x: w / 2, y: foot - 0.3 * r, r: 0.4 * r },
        floor: [w / 2 - (hasFar ? 0.66 : 0.49) * r, w / 2 + (hasFar ? 0.66 : 0.49) * r],
        things: [
          { thing: person, x: w / 2, size: (low ? 0.95 : 0.72) * r },
          ...[-1, 1].map((side) => ({ thing: near, x: w / 2 + side * 0.33 * r, size: 0.25 * r, flip: side > 0 })),
          ...(hasFar ? [-1, 1].map((side) => ({ thing: far, x: w / 2 + side * 0.5 * r, size: 0.17 * r, flip: side > 0 })) : []),
        ],
      });
    /** The band: the things in a row, the figure in the middle. */
    const band = ({ w, h, each, order }) =>
      dotGrid({ w, h, foot: Math.round(h * 0.86), floor: [w * 0.04, w * 0.96], things: order.map((one, i) => ({ thing: one, x: ((i + 0.5) / order.length) * w, size: one === person ? each : each * 0.78, flip: order.indexOf(one) < i })) });
    const [a, b, c, d] = row.map((n, i) => (row.indexOf(n) < i ? null : thing(n)));
    const things = [a, b, c ?? a, d ?? b];
    const grids = {
      wide: poster({ w: 70, h: 50, r: 50, foot: 43, far: true }),
      phone: poster({ w: 39, h: 40, r: 39, foot: 36, far: false }),
      row: band({ w: 120, h: 30, each: 24, order: [things[0], things[1], person, things[2], things[3]] }),
      rowphone: band({ w: 42, h: 24, each: 18, order: [things[0], person, things[1]] }),
    };
    for (const [name, grid] of Object.entries(grids)) {
      writeGrid(grid, join(to, `${name}-grid.webp`));
      for (const which of ['shape', 'flow']) writeDots(grid, which, join(to, `${name}-${which}.webp`), name === 'wide' ? 14 : name === 'phone' ? 18 : 12);
    }
  },
};

/** The three with depth (Q13-c). */
Object.assign(STYLES, {
  flyover(to, { wide, drawn }) {
    writeOnPaper(wide[0], PAPER, join(to, 'place-wide.webp'), 1600, 62);
    writeOnPaper(wide[0], PAPER, join(to, 'place-phone.webp'), 1200, 58);
    // Beside the style's name, where the page is another colour: on its paper.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(to, 'place-phone.webp'), '-filter_complex', `color=0x${PAPER.slice(1)}:s=240x160,format=rgb24[g];[0]scale=224:-2[p];[g][p]overlay=8:(H-h)/2`, '-frames:v', '1', '-map_metadata', '-1', '-c:v', 'libwebp', '-quality', '60', join(to, 'thumb.webp')]);
    // On a computer alone: a phone's stops have no room for a drawing.
    for (const [stop, n] of Object.entries(STOPS)) webp(drawn[n - 1], join(to, `${stop}.webp`), 720, 50);
  },
  gallery(to, { wide }, kind) {
    const { cards, last } = PICKS[kind];
    cards.forEach(([n, x, y, high, from], i) => {
      const file = (from === undefined ? wide : picturesOf(from).wide)[n];
      const crop = `crop=${Math.round(high * 0.75)}:${high}:${x}:${y},`;
      webp(file, join(to, `${i + 1}-phone.webp`), 360, 60, crop);
      webp(file, join(to, `${i + 1}-wide.webp`), 540, 60, crop);
    });
    for (const [at, width] of [['phone', 720], ['wide', 1100]]) webp(wide[last[0]], join(to, `close-${at}.webp`), width, 56, `crop=1350:900:${last[1]}:0,`);
    // Beside the style's name: three of its cards.
    const three = [10, 1, 2].map((n) => join(to, `${n}-phone.webp`));
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...three.flatMap((file) => ['-i', file]), '-filter_complex', '[0]scale=66:88[a];[1]scale=90:120[b];[2]scale=66:88[c];color=0x0B0B0D:s=240x160,format=rgb24[g];[g][a]overlay=6:36[g1];[g1][c]overlay=168:36[g2];[g2][b]overlay=75:20', '-frames:v', '1', '-map_metadata', '-1', '-c:v', 'libwebp', '-quality', '60', join(to, 'thumb.webp')]);
  },
  dots(to, { cuts }, kind) {
    const { figure, from = kind, beside, row } = PICKS[kind];
    const low = LIES.includes(kind);
    const thing = (n) => thingOf(cutOut(cuts[n - 1]));
    const person = figure === 'black' ? thingOf(onBlack(picturesOf(from).cuts.at(-1)), true) : thing(figure);
    const [near, far] = beside.map(thing);
    const poster = (name, hasFar) => {
      const { w, r } = FIELDS[name];
      const pair = (one, across, size) => [-1, 1].map((side) => ({ thing: one, x: w / 2 + side * across * r, size: size * r, flip: side > 0 }));
      return [{ thing: person, x: w / 2, size: (low ? 0.95 : 0.72) * r }, ...pair(near, 0.33, 0.25), ...(hasFar ? pair(far, 0.5, 0.17) : [])];
    };
    const inRow = (name, order) => order.map((one, i) => ({ thing: one, x: ((i + 0.5) / order.length) * FIELDS[name].w, size: (one === person ? 0.8 : 0.62) * FIELDS[name].r, flip: order.indexOf(one) < i }));
    const things = row.map((n, i) => (row.indexOf(n) < i ? null : thing(n)));
    const [a, b, c, d] = things.map((one, i) => one ?? things[row.indexOf(row[i])]);
    const posters = { wide: poster('wide', true), phone: poster('phone', false), row: inRow('row', [a, b, person, c, d]), rowphone: inRow('rowphone', [a, person, b]) };
    const DOT = { wide: 7, phone: 9, row: 7, rowphone: 11 };
    for (const [name, stand] of Object.entries(posters)) {
      const grid = FIELDS[name];
      const light = lightGrid({ ...grid, things: stand });
      writeLight(grid, light, join(to, `${name}-light.webp`));
      for (const which of ['figure', 'sun']) writePoster(grid, { light, sun: sunOf(name, low) }, which, join(to, `${name}-${which}.webp`), DOT[name]);
    }
  },
});

const out = fileURLToPath(new URL('../src/assets/website/', import.meta.url));
const [source, only, onlyKind] = process.argv.slice(2);
if (source === undefined) {
  console.error('Give the folder that holds one folder for each kind of business.');
  process.exit(1);
}

/** A kind's pictures out of Kd's folder, by what each is for, told by their size. */
function picturesOf(kind) {
  const dir = join(source, FOLDERS[kind]);
  const bySize = {};
  for (const name of readdirSync(dir).filter((one) => /\.(jpe?g|png|webp)$/i.test(one)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) (bySize[size(join(dir, name))] ??= []).push(join(dir, name));
  const pictures = { wide: bySize['1600,900'] ?? [], drawn: bySize['1536,1024'] ?? [], cuts: bySize['1254,1254'] ?? [] };
  if (pictures.wide.length < 4 || pictures.drawn.length !== 6 || pictures.cuts.length < 4) throw new Error(`${kind}: ${Object.entries(pictures).map(([name, list]) => `${list.length} ${name}`).join(', ')}`);
  return pictures;
}

for (const kind of Object.keys(FOLDERS)) {
  if (onlyKind !== undefined && onlyKind !== kind) continue;
  for (const [style, make] of Object.entries(STYLES)) {
    if (only !== undefined && only !== style) continue;
    const to = join(out, style, kind);
    mkdirSync(to, { recursive: true });
    make(to, picturesOf(kind), kind);
    console.log(`${style} ${kind}: ${readdirSync(to).map((name) => `${name} ${kb(statSync(join(to, name)).size)}`).join(', ')}`);
  }
}
