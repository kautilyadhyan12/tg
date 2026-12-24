// How smoothly a business's moving website runs, and what it weighs, measured on the built website in a real browser (ROADMAP
// Stage 2 item 29, Q14-b; spec Part 3 §16.11). Every design in MOVING_LOOKS must pass: `src/pages/websiteSpeed.test.js` reads
// what `--write` keeps in `website-speed.json`, and GitHub refuses a design that moves with no passing result there.
//
//   node apps/web/tools/website-speed.mjs                 every design, in headless Edge or Chrome (about a minute)
//   node apps/web/tools/website-speed.mjs comic --write   one, and keep its result
//   node apps/web/tools/website-speed.mjs comic --phone --write   the same on the Android phone on the USB cable, in its Chrome
//   node apps/web/tools/website-speed.mjs comic --weak    on one screen alone (--ordinary, --weak or --computer)
//   node apps/web/tools/website-speed.mjs --serve         only serves the pages, to be looked at, until Ctrl+C
//
// Run it with the laptop on its charger and nothing else running: on battery every number is about half. It builds the website
// by itself into a folder of its own and draws the page as the server does; it needs no database, no api and no package.
//
// What is measured: the page is scrolled from its top to its foot (a wheel; a finger on the real phone), and each frame is timed.
// A page that did not come to its foot does not pass: one that never moved is always smooth.
//   an ordinary phone   a phone's screen, the processor slowed 4 times
//   a weak phone        slowed 6 times: smooth, or the page has turned itself into its still picture
//   a computer          a laptop's screen, not slowed
//   the still page      on both screens, every price and Join is there to be seen and pressed: nothing lies over one
//   long prices         on four screens, from a laptop to a folded phone, each is whole in its box: no end is cut or under the next box
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { SPEED_LIMITS, designMark, passes, stillPasses } from './website-speed-limits.mjs';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RESULTS = join(WEB, 'tools', 'website-speed.json');
/** A phone's own photo, whole. A website shows its 1200-wide copy (`smallPhoto`). */
const PHOTO = resolve(WEB, '../api/test/fixtures/photos/iphone16.jpg');

/** The website, built as `vite build` builds it but by itself, into `out`. */
export async function buildWebsite(out) {
  const { build, loadEnv } = await import('vite');
  const { default: react } = await import('@vitejs/plugin-react');
  const { contentSecurityPolicyPlugin } = await import('../src/contentSecurityPolicy.js');
  const { websiteBuildPlugin } = await import('../websiteBuild.js');
  process.chdir(WEB);
  const plugin = websiteBuildPlugin({ build, plugins: () => [react(), contentSecurityPolicyPlugin(loadEnv('production', WEB, 'VITE_'))] });
  plugin.configResolved({ root: WEB, mode: 'production', build: { outDir: out } });
  await plugin.closeBundle();
  return out;
}

const id = (n) => `eeeeeeee-eeee-4eee-8eee-${String(n).padStart(12, '0')}`;
const COACHES = [1, 2, 3, 4].map((n) => id(70 + n));
const line = (n, name, amount, over = {}) => ({ typeId: id(n), name, description: 'Every class and open gym, every day of the week.', ask: 'join', free: false, price: `${amount} every month`, amount, per: 'every month', details: ['All classes', 'Open gym'], ...over });
/** Prices as long as a business in India, or one paid by the year, has them. */
const LONG = ['₹1,20,000.00', '$1,250.00', '₹45,000.00', 'CA$999,999.99'].map((amount, n) => line(n + 1, ['Yearly', 'Half a year', 'Three months', 'Family'][n], amount));
/** A website with everything on it: seven memberships, photos in every part, four coaches, classes, questions and an offer. `long`: four
 *  with long prices in place of the seven. */
export const websitePage = (look, orgType = 'gym', long = false) => ({
  name: 'Iron House',
  city: 'Austin',
  orgType,
  look,
  headline: 'Strength for everyone',
  about: 'A friendly place with free weights, machines and coached classes.\n\nCome as you are. A coach meets you at the door, shows you round and writes your first plan with you.',
  facilities: ['free_weights', 'showers'],
  ownFacilities: ['Boxing ring', 'Turf lane'],
  photos: ['main', 'about', 'about', 'memberships', 'facilities', 'facilities', 'facilities', 'faq', ...COACHES.map((one) => `coach:${one}`)].map((place, i) => ({ id: id(40 + i), width: 2000, height: 1500, place, small: { width: 1200, height: 900 } })),
  logo: null,
  hours: { mode: 'scheduled', timezone: 'America/Chicago', clockFormat: '12h', week: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, sessions: [{ opensMinute: 360, closesMinute: 1320 }] })), savedWeek: [], closures: [] },
  robotCheckKey: 'site-key',
  memberships: long ? LONG : [...['Gold', 'Silver', 'Students', 'Couples', 'Mornings', 'Weekends'].map((name, n) => line(n + 1, name, `$${String(35 + n * 5)}.00`)), line(9, 'First week', 'Free', { ask: 'trial', free: true, price: 'Free', per: '' })],
  reach: { address: '100 Congress Ave, Austin TX', phone: '512 555 0100', whatsapp: null, email: 'desk@example.com' },
  links: { instagram: 'https://www.instagram.com/example/', facebook: null, tiktok: null, youtube: null, website: null },
  highlights: [{ title: 'Open early', line: 'From 6 every morning' }, { title: 'Coached', line: 'Somebody is always on the floor' }, { title: 'No contract', line: 'Leave any month' }, { title: 'Free parking', line: 'Behind the building' }],
  questions: [{ question: 'Can I visit first?', answer: 'Yes, your first week is free.' }, { question: 'Do I need to be fit?', answer: 'No. Most people start from nothing.' }],
  offer: { title: 'First month half price', line: 'For anyone who joins this month.', ends: new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10) },
  sections: [],
  coaches: COACHES.map((one, n) => ({ id: one, name: ['Sam Lee', 'Ana Ruiz', 'Tom Hall', 'Mia Chen'][n], role: 'Coach', words: 'Strength and conditioning since 2015.' })),
  timetable: { today: new Date().toISOString().slice(0, 10), clockFormat: '12h', cutDays: [], kinds: [{ name: 'Spin', description: 'Forty-five minutes on the bike.' }], classes: [{ day: new Date().toISOString().slice(0, 10), startMinute: 1080, minutes: 45, name: 'Spin', coach: 'Sam Lee', cancelled: false, online: false }] },
  parts: ['about', 'highlights', 'memberships', 'classes', 'facilities', 'coaches', 'faq', 'hours'],
});

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
/** Serves the built website in `dist` as the server and Caddy do: `/{look}` is a website in that look (`/{look}/{kind}` for a kind
 *  of business, `/{look}-long` with long prices), drawn, its data in it. */
export async function serveWebsite(dist, { port = 0 } = {}) {
  const built = readFileSync(join(dist, 'gym.html'), 'utf8');
  // The page names the file that draws it, as the api reads it.
  const drawing = /<!--website-drawn:(website-draw-[0-9a-f]+\.mjs)-->/.exec(built)?.[1];
  if (drawing === undefined) throw new Error('the built page names no file that draws it');
  const { drawWebsite } = await import(pathToFileURL(join(dist, drawing)).href);
  const page = (path) => {
    // The website reads its name from the whole address, so the page with long prices has one of a single part.
    const [first, orgType] = path.split('/').filter(Boolean);
    const [look, long] = first.split('-');
    const written = { slug: path.split('/').filter(Boolean).at(-1), page: websitePage(look, orgType, long === 'long'), drawn: { at: new Date().toISOString(), locale: 'en-US', embedded: false } };
    const data = JSON.stringify(written).replace(/[<>&]/g, (ch) => `\\u00${ch.charCodeAt(0).toString(16)}`);
    return built.replace(`<!--website-drawn:${drawing}-->`, () => drawWebsite(written)).replace('<!--website-page-->', () => `<script type="application/json" id="website-page">${data}</script>`);
  };
  const site = { photo: readFileSync(PHOTO) };
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const send = (body, type, more = {}) => {
      const small = /text|svg/.test(type) ? gzipSync(body) : null;
      res.writeHead(200, { 'content-type': type, ...(small === null ? {} : { 'content-encoding': 'gzip' }), ...more });
      res.end(small ?? body);
    };
    const file = join(dist, pathname);
    if (pathname.startsWith('/assets/') && existsSync(file) && statSync(file).isFile()) {
      return send(readFileSync(file), TYPES[extname(file)] ?? 'application/octet-stream', { 'cache-control': 'public, max-age=31536000' });
    }
    if (pathname.includes('/photos/')) return send(site.photo, 'image/jpeg', { 'cache-control': 'public, max-age=31536000' });
    if (pathname.startsWith('/v1/') || extname(pathname) !== '') {
      res.writeHead(pathname.endsWith('/visits') ? 204 : 404);
      return res.end();
    }
    try {
      return send(page(pathname), 'text/html; charset=utf-8', { 'cache-control': 'no-store' });
    } catch (e) {
      res.writeHead(500);
      return res.end(String(e));
    }
  });
  await new Promise((up) => server.listen(port, '127.0.0.1', up));
  return Object.assign(site, { port: server.address().port, close: () => new Promise((down) => server.close(down)) });
}

/** The site's photos from now on: 1200 wide, made in a browser as the app makes a photo's small copy when it is added. */
export async function smallPhoto(browser, site) {
  const tab = await browser.tab();
  await tab.send('Page.enable');
  await tab.send('Page.navigate', { url: `http://localhost:${site.port}/photos/whole` });
  let made = null;
  for (let i = 0; i < 50 && made === null; i += 1) {
    await sleep(100);
    made = await tab.run("(() => { const img = document.images[0]; if (!img?.complete || !img.naturalWidth) return null; const c = document.createElement('canvas'); c.width = 1200; c.height = 900; c.getContext('2d').drawImage(img, 0, 0, 1200, 900); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; })()").catch(() => null);
  }
  if (made === null) throw new Error('the photo did not open');
  site.photo = Buffer.from(made, 'base64');
  await tab.send('Page.close');
  tab.close();
}

/** A browser's own tools over their web socket: `send(method, params)`, and `on(method, hear)`. */
async function talk(address) {
  const ws = new WebSocket(address);
  await new Promise((up, bad) => {
    ws.addEventListener('open', up, { once: true });
    ws.addEventListener('error', () => bad(new Error(`the browser does not answer at ${address}`)), { once: true });
  });
  let n = 0;
  const waiting = new Map();
  const hearing = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id !== undefined) {
      const { done, bad, method } = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error === undefined) done(m.result);
      else bad(new Error(`${method}: ${m.error.message}`));
    } else for (const hear of hearing.get(m.method) ?? []) hear(m.params);
  });
  const send = (method, params = {}) =>
    new Promise((done, bad) => {
      n += 1;
      waiting.set(n, { done, bad, method });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  return {
    send,
    on: (method, hear) => hearing.set(method, [...(hearing.get(method) ?? []), hear]),
    run: async (js) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true });
      if (exceptionDetails !== undefined) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    close: () => ws.close(),
  };
}
const json = async (url, init) => (await fetch(url, init)).json();
async function answering(port) {
  for (let i = 0; i < 60; i += 1) {
    try {
      return await json(`http://127.0.0.1:${port}/json/version`);
    } catch {
      await sleep(250);
    }
  }
  throw new Error('the browser did not open');
}

const BROWSERS = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge'];
/** A headless browser of its own; `tab()` opens a page in it. */
export async function openBrowser(folder, port = 9377) {
  const program = BROWSERS.find((one) => existsSync(one));
  if (program === undefined) throw new Error('no Edge or Chrome on this computer');
  const child = spawn(program, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${join(folder, 'browser')}`, '--no-first-run', '--disable-background-timer-throttling', 'about:blank'], { stdio: 'ignore' });
  await answering(port);
  return {
    tab: async () => talk((await json(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).webSocketDebuggerUrl),
    close: () => child.kill(),
  };
}

/** A phone's screen or a laptop's, the processor slowed `slow` times. */
export async function screenOf(tab, { wide = false, slow = 1 }) {
  await tab.send('Emulation.setDeviceMetricsOverride', wide ? { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false } : { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await tab.send('Emulation.setTouchEmulationEnabled', { enabled: !wide });
  await tab.send('Emulation.setCPUThrottlingRate', { rate: slow });
}

/** Times every frame while `window.__timing` is on, with where the page was. */
const TIMER = `(() => { window.__frames = []; let last = 0; const step = (now) => { if (window.__timing) { if (last) window.__frames.push([now - last, Math.round(scrollY)]); last = now; } else last = 0; requestAnimationFrame(step); }; requestAnimationFrame(step); })()`;
const SECONDS = 12;

/** One visit, scrolled from the top to the foot in twelve seconds: `{ fps, late, still, kb }`. */
export async function visit(tab, url, { wide = false, real = false } = {}) {
  const fetched = new Map();
  let bytes = 0;
  tab.on('Network.responseReceived', ({ requestId, response }) => fetched.set(requestId, response.url));
  tab.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    if (/\/assets\/.*\.(webp|woff2)$/.test(fetched.get(requestId) ?? '')) bytes += encodedDataLength;
  });
  await Promise.all([tab.send('Page.enable'), tab.send('Network.enable'), tab.send('Runtime.enable')]);
  await tab.send('Network.setBlockedURLs', { urls: ['*challenges.cloudflare.com*'] });
  await tab.send('Network.setCacheDisabled', { cacheDisabled: true });
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: TIMER });
  await tab.send('Page.navigate', { url });
  for (let i = 0; i < 200; i += 1) {
    if (await tab.run("document.readyState === 'complete' && !!document.querySelector('.pg-in')?.dataset.motion").catch(() => false)) break;
    await sleep(100);
  }
  await sleep(600);
  const from = await tab.run("({ motion: document.querySelector('.pg-in').dataset.motion, room: document.documentElement.scrollHeight - innerHeight, held: (document.querySelector('.pg-tall')?.offsetHeight ?? 0) - innerHeight, w: innerWidth, h: innerHeight, gb: navigator.deviceMemory })");
  await tab.run('window.__timing = true');
  await tab.send('Input.synthesizeScrollGesture', { x: Math.round(from.w / 2), y: Math.round(from.h * 0.6), yDistance: -from.room, speed: Math.round(from.room / SECONDS), gestureSourceType: real ? 'touch' : 'mouse', preventFling: true });
  const got = await tab.run("(() => { window.__timing = false; return { frames: window.__frames, motion: document.querySelector('.pg-in').dataset.motion, foot: Math.round(document.documentElement.scrollHeight - innerHeight - scrollY) }; })()");
  // One that turned still did it once the finger rested: asked again a moment later.
  await sleep(400);
  const motion = await tab.run("document.querySelector('.pg-in').dataset.motion");
  const speed = (frames) => {
    const spent = frames.reduce((sum, [ms]) => sum + ms, 0);
    return frames.length === 0 ? null : { fps: Math.round((frames.length * 1000) / spent), late: Math.round((100 * frames.filter(([ms]) => ms > 34).length) / frames.length) };
  };
  const held = speed(got.frames.filter(([, y]) => y <= from.held));
  const under = speed(got.frames.filter(([, y]) => y > from.held));
  return { ...speed(got.frames), held, under, began: from.motion, still: motion !== 'on', foot: got.foot, kb: Math.round(bytes / 1000), ...(real ? { gb: from.gb, screen: `${from.w} by ${from.h}` } : {}) };
}

/** How much of the computer other programs use, in a hundred, read over a second and a half. */
async function busy() {
  const read = () => cpus().reduce(([idle, all], { times }) => [idle + times.idle, all + Object.values(times).reduce((a, b) => a + b, 0)], [0, 0]);
  const [idle, all] = read();
  await sleep(1500);
  const [idleNow, allNow] = read();
  return Math.round(100 * (1 - (idleNow - idle) / Math.max(1, allNow - all)));
}
/** Waits up to a minute for a computer nobody else is using: beside another folder's tests Comic measured 28 frames a second
 *  where it makes 45. */
async function quiet() {
  for (let i = 0; i < 40; i += 1) if ((await busy()) <= 20) return true;
  return false;
}

/** Opens a page as a device that asks for less motion has it, and waits until it is there. */
async function openStill(tab, url, wide) {
  await Promise.all([tab.send('Page.enable'), tab.send('Runtime.enable')]);
  await screenOf(tab, { wide });
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await tab.send('Page.navigate', { url });
  for (let i = 0; i < 200; i += 1) {
    if (await tab.run("document.readyState === 'complete' && document.querySelector('.pg-in')?.dataset.motion === 'off'").catch(() => false)) break;
    await sleep(100);
  }
}

/** The screens long prices are looked at on: a laptop, a small computer, a phone and a folded one. */
const PRICE_SCREENS = [[1366, 768], [1024, 768], [360, 740], [280, 653]];
/** Long prices (`/{look}-long`): how many are `seen` whole, of how many, on all of those screens. Each is brought into the window;
 *  it must lie within its own box, and what the browser finds at its two ends must be itself. */
export async function pricesWhole(tab, url) {
  await openStill(tab, url, true);
  const all = { seen: 0, of: 0, lost: [] };
  for (const [width, height] of PRICE_SCREENS) {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 760 });
    await sleep(300);
    const got = await tab.run(`(async () => {
      await document.fonts.ready;
      const lost = [];
      const prices = [...document.querySelectorAll('.pg-plan .pg-amount')];
      for (const el of prices) {
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const words = document.createRange();
        words.selectNodeContents(el);
        const at = words.getBoundingClientRect();
        const plan = el.closest('.pg-plan');
        const box = plan.getBoundingClientRect();
        const { paddingLeft, paddingRight } = getComputedStyle(plan);
        const inside = at.left >= box.left + parseFloat(paddingLeft) - 0.5 && at.right <= box.right - parseFloat(paddingRight) + 0.5;
        const itself = [at.left + 2, at.right - 2].every((x) => el.contains(document.elementFromPoint(x, at.y + at.height / 2)));
        if (!inside || !itself || at.width === 0) lost.push(el.textContent + ' at ${width}');
      }
      return { seen: prices.length - lost.length, of: prices.length, lost };
    })()`);
    all.seen += got.seen;
    all.of += got.of;
    all.lost.push(...got.lost);
  }
  return all;
}

/** The still page: how many of its prices and Joins are `seen`, of how many. Each is brought into the window, and what the browser finds
 *  at its middle must be itself. */
export async function stillPage(tab, url, { wide = false } = {}) {
  await openStill(tab, url, wide);
  await tab.run("document.querySelector('.pg-more input')?.click()");
  await sleep(400);
  return tab.run(`(() => {
    const lost = [];
    const all = [...document.querySelectorAll('.pg-price, .pg-plan .pg-btn, .pg-nav .pg-btn')];
    for (const el of all) {
      if (!el.closest('.pg-nav')) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      let whole = r.width > 0 && r.height > 0;
      for (let up = el; up !== null; up = up.parentElement) if (Number(getComputedStyle(up).opacity) < 1) whole = false;
      if (!whole || hit === null || !el.contains(hit)) lost.push(el.textContent.trim());
    }
    return { seen: all.length - lost.length, of: all.length, lost };
  })()`);
}

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' });

async function main() {
  const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
  // Read as text: the file's own imports are the website's, which node alone does not open.
  const [, list] = /MOVING_LOOKS = \[([^\]]*)\]/.exec(readFileSync(join(WEB, 'src/pages/gymPageLooks.js'), 'utf8'));
  const MOVING_LOOKS = [...list.matchAll(/'([a-z]+)'/g)].map(([, look]) => look);
  const asked = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const looks = asked.length > 0 ? asked : MOVING_LOOKS;
  const folder = mkdtempSync(join(tmpdir(), 'website-speed-'));
  const began = Date.now();
  let site;
  let browser;
  try {
    console.log('building the website...');
    const dist = await buildWebsite(join(folder, 'dist'));
    site = await serveWebsite(dist, { port: flags.includes('--serve') ? 8196 : 0 });
    console.log(`built in ${Math.round((Date.now() - began) / 1000)} s; served at http://localhost:${site.port}/${looks[0]}`);
    if (flags.includes('--serve')) return await new Promise(() => {});
    const results = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : {};
    let failed = 0;
    const say = (look, where, got) => {
      const ok = passes(where, got);
      if (!ok) failed += 1;
      const part = (one) => (one === null ? 'none' : `${one.fps} a second, ${one.late}% late`);
      console.log(`${ok ? 'pass' : 'FAIL'}  ${look}, ${SPEED_LIMITS[where].name}: ${got.fps} frames a second, ${got.late}% slower than 34 ms (first screen ${part(got.held)}; under it ${part(got.under)}); ${got.began !== 'on' ? 'still from the start' : got.still ? 'turned still' : 'moved throughout'}; ${got.kb} KB; ${got.foot} px from the foot${got.gb === undefined ? '' : `; ${got.gb} GB, ${got.screen}`}`);
    };
    browser = await openBrowser(folder);
    await smallPhoto(browser, site);
    console.log(`photos of ${Math.round(site.photo.length / 1000)} KB, 1200 wide`);
    if (flags.includes('--phone')) {
      adb('reverse', `tcp:${site.port}`, `tcp:${site.port}`);
      adb('forward', 'tcp:9378', 'localabstract:chrome_devtools_remote');
      for (const look of looks) {
        const url = `http://localhost:${site.port}/${look}`;
        adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
        adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url, 'com.android.chrome');
        await answering(9378);
        await sleep(1500);
        const page = (await json('http://127.0.0.1:9378/json')).find((t) => t.url.startsWith(`http://localhost:${site.port}/`));
        const tab = await talk(page.webSocketDebuggerUrl);
        const got = await visit(tab, url, { real: true });
        say(look, 'real', got);
        results[look] = { ...results[look], real: { on: new Date().toISOString().slice(0, 10), mark: designMark(look), ...got } };
        // Its own tab alone: the phone is somebody's, and so are its other tabs.
        await tab.send('Page.close');
        tab.close();
      }
      adb('reverse', '--remove', `tcp:${site.port}`);
      adb('forward', '--remove', 'tcp:9378');
    } else {
      for (const look of looks) {
        const screens = [['phone', '--ordinary', { slow: 4 }], ['weak', '--weak', { slow: 6 }], ['computer', '--computer', { wide: true }]];
        const some = screens.filter(([, flag]) => flags.includes(flag));
        for (const [where, , screen] of some.length > 0 ? some : screens) {
          if (!(await quiet())) throw new Error('another program is using this computer: nothing measured now would be true. Try again once it is quiet.');
          const tab = await browser.tab();
          await screenOf(tab, screen);
          const got = await visit(tab, `http://localhost:${site.port}/${look}`, screen);
          if ((await busy()) > 35) throw new Error('another program began to use this computer while it measured: run it again.');
          say(look, where, got);
          results[look] = { ...results[look], [where]: { on: new Date().toISOString().slice(0, 10), ...got } };
          await tab.send('Page.close');
          tab.close();
        }
        const stillThere = {};
        for (const [where, wide] of [['phone', false], ['computer', true]]) {
          const tab = await browser.tab();
          stillThere[where] = await stillPage(tab, `http://localhost:${site.port}/${look}`, { wide });
          await tab.send('Page.close');
          tab.close();
        }
        const tab = await browser.tab();
        stillThere.prices = await pricesWhole(tab, `http://localhost:${site.port}/${look}-long`);
        await tab.send('Page.close');
        tab.close();
        if (!stillPasses(stillThere)) failed += 1;
        const { phone, computer, prices } = stillThere;
        console.log(`${stillPasses(stillThere) ? 'pass' : 'FAIL'}  ${look}, the still page: ${phone.seen} of ${phone.of} prices and Joins to be seen and pressed on a phone, ${computer.seen} of ${computer.of} on a computer, ${prices.seen} of ${prices.of} long prices whole${[...phone.lost, ...computer.lost, ...prices.lost].map((words) => `; lost: ${words}`).join('')}`);
        results[look] = { ...results[look], stillPage: stillThere, mark: some.length > 0 ? results[look].mark : designMark(look) };
      }
    }
    if (flags.includes('--write')) {
      writeFileSync(RESULTS, `${JSON.stringify(results, null, 2)}\n`);
      console.log('kept in tools/website-speed.json');
    }
    console.log(failed === 0 ? `every one passes (${Math.round((Date.now() - began) / 1000)} s in all)` : `${failed} did not pass`);
    process.exitCode = failed === 0 ? 0 : 1;
  } finally {
    browser?.close();
    await site?.close();
    await sleep(500);
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      // The browser is still letting go of its folder.
    }
  }
}
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
