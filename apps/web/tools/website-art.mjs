// The website styles' drawings for each kind of business, made small for the screen they show on (ROADMAP Stage 2 item 29,
// Q13; Kd, 2026-12-12: "these images and assets etc need to be compacted optimized"). Kd makes the pictures from the prompts
// the terminal gives him, one folder a kind of business; this picks each style's own pictures out of a folder and writes
// them as WebP at the widths the website asks for, under `apps/web/src/assets/website/{style}/{kind}/`. Needs ffmpeg and
// ffprobe on the laptop.
//
//   node apps/web/tools/website-art.mjs <folder of Kd's pictures>       every style below
//   node apps/web/tools/website-art.mjs <folder of Kd's pictures> comic one style
//
// It prints each picture's size before and after. The website's own test (`websiteArt.test.js`) holds every kind of
// business to the size limit per visit.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** Kd's folder for each kind of business the app knows (`orgTypeSchema`). A clinic has none of its own. */
const FOLDERS = {
  gym: 'gym',
  studio: 'fitness studio',
  crossfit_box: 'cross fitbox',
  yoga_studio: 'yoga studio',
  pilates_studio: 'pilates studio',
  personal_trainer: 'personal training',
};

/** Each style's pictures: which of a kind's pictures are its own (by their size in pixels, in the order Kd made them), how
 *  many, the widths written, and a small one of the first for the place a business picks its style. */
const STYLES = {
  comic: { width: 1536, height: 1024, count: 6, widths: [720, 1100], thumb: 240, quality: 56 },
};

const out = fileURLToPath(new URL('../src/assets/website/', import.meta.url));
const [source, only] = process.argv.slice(2);
if (source === undefined) {
  console.error('Give the folder that holds one folder for each kind of business.');
  process.exit(1);
}

const size = (file) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim();
const kb = (bytes) => `${(bytes / 1000).toFixed(0)} KB`;
const webp = (from, to, width, quality) => {
  // Scaled to the width, the height kept to the picture's shape; no metadata is carried into the file.
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', from, '-vf', `scale=${width}:-2`, '-map_metadata', '-1', '-c:v', 'libwebp', '-quality', String(quality), to]);
  return statSync(to).size;
};

for (const [style, s] of Object.entries(STYLES)) {
  if (only !== undefined && only !== style) continue;
  for (const [kind, folder] of Object.entries(FOLDERS)) {
    const dir = join(source, folder);
    const pictures = readdirSync(dir)
      .filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map((name) => join(dir, name))
      .filter((file) => size(file) === `${s.width},${s.height}`);
    if (pictures.length !== s.count) throw new Error(`${kind}: ${pictures.length} pictures of ${s.width} × ${s.height} for ${style}, ${s.count} wanted`);
    const to = join(out, style, kind);
    mkdirSync(to, { recursive: true });
    let before = 0;
    const after = Object.fromEntries(s.widths.map((w) => [w, 0]));
    pictures.forEach((file, i) => {
      before += statSync(file).size;
      for (const w of s.widths) after[w] += webp(file, join(to, `${i + 1}-${w}.webp`), w, s.quality);
    });
    const thumb = webp(pictures[0], join(to, 'thumb.webp'), s.thumb, s.quality);
    console.log(`${style} ${kind}: ${pictures.length} pictures, ${kb(before)} as made; ${s.widths.map((w) => `${kb(after[w])} at ${w} wide`).join(', ')}; the small one ${kb(thumb)}`);
  }
}
