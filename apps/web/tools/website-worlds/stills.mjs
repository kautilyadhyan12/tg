// The still pictures of Showroom and Drive for each kind of business (ROADMAP Stage 2 item 29, Q13-d): drawn from the worlds in
// `apps/web/src/assets/website/{showroom,drive}/{kind}/`, by the website's own code, and written beside them, with the small one the business
// picks the look by and, for Showroom, a phone's copies of KWAZO's pictures. Needs ffmpeg and Edge or Chrome.
//
//   node apps/web/tools/website-worlds/stills.mjs                    every place
//   node apps/web/tools/website-worlds/stills.mjs drive gym          one style for one kind of business
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { openBrowser } from '../website-speed.mjs';

const WEB = fileURLToPath(new URL('../../', import.meta.url));
const ART = join(WEB, 'src/assets/website');
const STYLES = ['showroom', 'drive'];
/** How good each picture is kept: a phone's, a computer's, and a phone's copies of KWAZO's. */
const QUALITY = { phone: 44, wide: 68, wall: 44 };
/** KWAZO's pictures in the order they hang (`websiteArt.js`). */
const HUNG = [2, 5, 7, 8, 10, 4, 6, 1, 9, 3];

const [onlyStyle, onlyKind] = process.argv.slice(2);
const wanted = STYLES
  .filter((style) => onlyStyle === undefined || style === onlyStyle)
  .flatMap((style) => readdirSync(join(ART, style)).filter((kind) => onlyKind === undefined || kind === onlyKind).map((kind) => ({ style, kind })));

const work = mkdtempSync(join(tmpdir(), 'worlds-'));
const { build } = createRequire(createRequire(join(WEB, 'package.json')).resolve('vite'))('esbuild');
await build({ entryPoints: [fileURLToPath(new URL('./stills-page.js', import.meta.url))], bundle: true, format: 'iife', jsx: 'automatic', outfile: join(work, 'page.js'), logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } });
const site = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!DOCTYPE html><body style="margin:0"><script src="/page.js"></script>');
  const file = path === '/page.js' ? join(work, 'page.js') : join(ART, path);
  if (!existsSync(file)) return res.writeHead(404).end();
  return res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((ok) => site.listen(0, '127.0.0.1', ok));

const webp = (from, to, filter, quality) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', from, ...(filter === '' ? [] : ['-vf', filter]), '-map_metadata', '-1', '-c:v', 'libwebp', '-compression_level', '6', '-quality', String(quality), to]);
const browser = await openBrowser(work, 9600 + Math.floor(Math.random() * 300));
/** One kind's place, drawn: its pictures by their names. A page now and then never answers, or fails to open a picture: it is given up after a
 *  minute, and tried again. */
async function drawn({ style, kind }) {
  const tab = await browser.tab();
  await tab.send('Page.enable');
  await tab.send('Page.navigate', { url: `http://127.0.0.1:${site.address().port}/` });
  while ((await tab.run('document.title').catch(() => '')) !== 'ready') await sleep(50);
  const at = `/${style}/${kind}`;
  const what = { style, world: `${at}/place.world`, light: `${at}/light.webp`, photos: HUNG.map((n) => `/gallery/${kind}/${n}-wide.webp`) };
  const shots = await tab.run(`window.stills(${JSON.stringify(what)})`);
  // Not waited for: a page that is gone does not always answer.
  tab.send('Page.close').catch(() => {});
  await sleep(50);
  tab.close();
  return shots;
}
const GIVEN_UP = 60_000;
const inTime = (work) => Promise.race([work, sleep(GIVEN_UP, null, { ref: false })]).catch((e) => void console.log(String(e.message).split('\n')[0]));
/** Draws one kind's place and writes its files. */
async function make({ style, kind }) {
  const folder = join(ART, style, kind);
  let shots = null;
  for (let turn = 0; turn < 3; turn += 1) shots ??= await inTime(drawn({ style, kind }));
  if ((shots ?? null) === null) throw new Error(`${style} ${kind} was not drawn`);
  for (const [name, data] of Object.entries(shots)) {
    const png = join(work, `${style}-${kind}-${name}.png`);
    writeFileSync(png, Buffer.from(data.split(',')[1], 'base64'));
    webp(png, join(folder, `${name}.webp`), '', name.includes('own') ? 10 : QUALITY[name.endsWith('phone') ? 'phone' : 'wide']);
  }
  webp(join(work, `${style}-${kind}-first-phone.png`), join(folder, 'thumb.webp'), 'scale=240:-2', 60);
  if (style === 'showroom') for (const n of HUNG) webp(join(ART, 'gallery', kind, `${n}-wide.webp`), join(folder, `wall${n}.webp`), 'scale=270:-2', QUALITY.wall);
  const kb = (end) => (readdirSync(folder).filter((f) => end.test(f)).reduce((sum, f) => sum + statSync(join(folder, f)).size, 0) / 1000).toFixed(0);
  console.log(`${style} ${kind}: world ${kb(/place\.world$|light\.webp$/)} KB, a phone's stills ${kb(/-phone\.webp$/)} KB, a computer's ${kb(/-wide\.webp$/)} KB${style === 'showroom' ? `, walls ${kb(/^wall/)} KB` : ''}`);
}
/** Three at a time: as many as a small laptop has room for. */
const AT_ONCE = 3;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (wanted.length > 0) await make(wanted.shift());
}));
browser.close();
site.close();
process.exit(0);
