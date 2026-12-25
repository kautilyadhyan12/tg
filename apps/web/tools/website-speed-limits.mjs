// What a moving design must reach to be let onto a business's website (ROADMAP Stage 2 item 29, Q14-b), read by the tool that
// measures it (`website-speed.mjs`) and by the test GitHub runs (`src/pages/websiteSpeed.test.js`).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';

const PAGES = new URL('../src/pages/', import.meta.url);
const ART = new URL('../src/assets/website/', import.meta.url);

/** The files that say how the moving designs move and are painted: the shared movement, every design's styles, and each file that
 *  uses the movement or draws the dots. A new design's are among them the day they are made. */
export const designFiles = () =>
  readdirSync(PAGES)
    .filter((name) => /^website.*\.(css|jsx?)$/.test(name) && !/\.test\.|TestPage/.test(name))
    .filter((name) => name.endsWith('.css') || name === 'websiteMotion.js' || readFileSync(new URL(name, PAGES), 'utf8').match(/from '\.\/website(Motion|Graphics)'/) !== null || name === 'websiteGraphics.js')
    .sort();

/** What was measured, in a few letters: those files, without their comments and spacing, and the design's own drawings. It is
 *  kept with a result, and one whose design has changed since is no result any more. */
export function designMark(look) {
  const mark = createHash('sha256');
  for (const name of designFiles()) mark.update(`${name}\n${readFileSync(new URL(name, PAGES), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').replace(/\s+/g, ' ')}\n`);
  const art = new URL(`${look}/`, ART);
  if (existsSync(art)) for (const file of readdirSync(art, { recursive: true }).map((one) => String(one).replaceAll('\\', '/')).sort()) if (statSync(new URL(file, art)).isFile()) mark.update(`${file} ${statSync(new URL(file, art)).size}\n`);
  return mark.digest('hex').slice(0, 12);
}

/** `fps`: the frames a second at least; `late`: the share of frames slower than 34 ms at most, in a hundred; `kb`: the
 *  design's drawings and lettering at most, for one visit. */
export const SPEED_LIMITS = {
  phone: { name: 'an ordinary phone', fps: 45, late: 10, kb: 450 },
  weak: { name: 'a weak phone', fps: 45, late: 10, kb: 450 },
  computer: { name: 'a computer', fps: 50, late: 5, kb: 900 },
  real: { name: 'a real phone', fps: 45, late: 10, kb: 450 },
};

/** The designs merged before their speed test (Kd, 2026-12-24, `rulings/2026-12-23-q13b.md`, `rulings/2026-12-24-q13c.md` and `rulings/2026-12-25-q13d.md`). It is run on his own laptop,
 *  ROADMAP Stage 5 item 10a, before the live server is given them; each comes off this list then. Any other design is measured before it is merged. */
export const SPEED_OWED = ['comic', 'xray', 'cutouts', 'liquid', 'pull', 'flyover', 'gallery', 'dots', 'showroom', 'drive'];

/** How far from its foot a page may be left and still count as scrolled through: a page that never moved is always smooth. */
const FOOT_PX = 100;

/** Whether what was measured passes. On a weak phone a design that turned itself into its still picture does too: that is what
 *  the visitor should get there. */
export function passes(where, got) {
  const { fps, late, kb } = SPEED_LIMITS[where];
  if (!(got.kb > 0 && got.kb <= kb) || got.began !== 'on' || !(Math.abs(got.foot) <= FOOT_PX)) return false;
  return (where === 'weak' && got.still) || (!got.still && got.fps >= fps && got.late <= late);
}

/** Whether the still page passes: every price and every Join, on a phone and on a computer, there to be seen and pressed, and every long
 *  price whole in its box (`prices`). `seen` of `of`, as the browser found them. */
export const stillPasses = (got) => ['phone', 'computer', 'prices'].every((where) => got?.[where]?.of > 0 && got[where].seen === got[where].of);
