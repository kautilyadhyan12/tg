// THE WORST THING deleting the member pages could do (ROADMAP Stage 4 item 29b): a business owner opens a
// console page, or somebody opens an invitation link or the front desk, and meets a blank page because a
// file, a ready-made library or a picture it needed went with the member pages. This follows every
// import from the website's two pages (`index.html`, `home.html`), as the build does, and fails by name
// on anything they reach that is not there: a file, a library missing from package.json, a picture
// or any other file missing from public/.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = join(WEB, 'public');
const PACKAGE = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'));
const LIBRARIES = new Set(Object.keys(PACKAGE.dependencies ?? {}));
const TRIED = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.json', '.css'];
// An address the server answers with a file: its last part has an ending (`.jpg`, `.csv`, `.webmanifest`).
const SERVED = /\/[^/]*\.[a-z0-9]{2,11}$/i;
// The site's own address, as the front page, robots.txt and the sitemap write it for search engines and shares.
const SITE = /https:\/\/getkwazo\.com(\/[^"'\s<>#?]*)/g;
// The api's addresses (a download such as `/v1/orgs/…/member-list/export.csv`) are the server's, not public/'s.
const API = /^\/v\d+\//;

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const name = (p) => relative(WEB, p).split('\\').join('/');

function findFile(from, spec) {
  const base = spec.startsWith('/') ? join(WEB, spec) : resolve(dirname(from), spec);
  for (const end of TRIED) if (isFile(base + end)) return base + end;
  for (const end of TRIED.slice(1)) if (isFile(join(base, 'index' + end))) return join(base, 'index' + end);
  return null;
}

const libraryOf = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);

// What one file asks for: the files it imports, the libraries, the files it names by address, and the
// addresses it builds from pieces (which no walk can check).
function asks(file, text) {
  const imports = [];
  const pictures = [];
  const built = [];
  if (/\.(html|txt|xml)$/.test(file)) {
    for (const m of text.matchAll(/\s(?:src|href|content)="(\/[^"#?]+)"/g)) {
      if (m[1].startsWith('/src/')) imports.push(m[1]);
      else if (SERVED.test(m[1])) pictures.push(m[1]);
    }
    for (const m of text.matchAll(SITE)) if (SERVED.test(m[1])) pictures.push(m[1]);
  } else if (file.endsWith('.css')) {
    for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
      const u = m[1];
      // An address inside a picture written into the stylesheet (`url(%23noise)`) is the picture's own.
      if (/^(data:|https?:|#|%23)/.test(u)) continue;
      if (u.startsWith('/')) pictures.push(u);
      else imports.push(u.startsWith('.') ? u : './' + u);
    }
    for (const m of text.matchAll(/@import\s+['"]([^'"]+)['"]/g)) imports.push(m[1]);
  } else {
    for (const m of text.matchAll(/(?:^|[\n;])\s*(?:import|export)\s+(?:[^'";]*?\sfrom\s*)?['"]([^'"\n]+)['"]/g)) imports.push(m[1]);
    for (const m of text.matchAll(/\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g)) imports.push(m[1]);
    for (const m of text.matchAll(/new URL\(\s*['"]([^'"\n]+)['"]\s*,\s*import\.meta\.url/g)) imports.push(m[1]);
    for (const m of text.matchAll(/['"`(]((?:\/[\w.() -]+)+)(?:\?[^'"`)\s]*)?['"`)]/g)) if (SERVED.test(m[1]) && !m[1].startsWith('/src/') && !API.test(m[1])) pictures.push(m[1]);
    // Built from pieces, on one line: a template holding a `/` and a `${…}` that ends in a file ending, or a quoted
    // address joined with `+` to a quoted file ending.
    for (const m of text.matchAll(/`([^`\n]*\$\{[^`\n]*\.[a-z0-9]{2,11})(?:\?[^`\n]*)?`/gi)) if (m[1].includes('/') && !/\/v\d+\//.test(m[1])) built.push(m[1]);
    for (const m of text.matchAll(/['"](\/[^'"\n]*)['"]\s*\+[^;\n]*?['"`][^'"`\n]*\.[a-z0-9]{2,11}(?:\?[^'"`\n]*)?['"`]/gi)) if (!API.test(m[1])) built.push(m[0]);
  }
  return { imports: imports.map((s) => s.split('?')[0]), pictures, built };
}

function walk() {
  const reached = new Set();
  const missing = [];
  const unlisted = [];
  const noPicture = [];
  const pieces = [];
  // robots.txt and the sitemap are read by search engines, and name files of the site by its address.
  const queue = [join(WEB, 'index.html'), join(WEB, 'home.html'), join(WEB, 'vite.config.js'), join(PUBLIC, 'robots.txt'), join(PUBLIC, 'sitemap.xml')];
  while (queue.length) {
    const file = queue.pop();
    if (reached.has(file)) continue;
    reached.add(file);
    if (!isFile(file)) {
      missing.push(`${name(file)} is not there`);
      continue;
    }
    if (!/\.(html|txt|xml|css|m?jsx?|tsx?)$/.test(file)) continue;
    const { imports, pictures, built } = asks(file, readFileSync(file, 'utf8'));
    for (const spec of imports) {
      if (spec.startsWith('.') || spec.startsWith('/')) {
        const found = findFile(file, spec);
        if (found) queue.push(found);
        else missing.push(`${name(file)} imports ${spec}`);
      } else if (!spec.startsWith('node:') && !LIBRARIES.has(libraryOf(spec)) && !(file.endsWith('vite.config.js'))) {
        unlisted.push(`${name(file)} uses ${libraryOf(spec)}`);
      }
    }
    // A file is served from public/, or is one of the website's own pages (`home.html`).
    for (const p of pictures) if (!isFile(join(PUBLIC, p)) && !(p.endsWith('.html') && isFile(join(WEB, p)))) noPicture.push(`${name(file)} shows ${p}`);
    for (const p of built) pieces.push(`${name(file)} builds ${p}`);
  }
  return { reached: new Set([...reached].map(name)), missing, unlisted, noPicture, pieces };
}

describe('every page the website keeps has everything it uses', () => {
  const { reached, missing, unlisted, noPicture, pieces } = walk();

  it('the walk reaches the console, the kept pages and the front page (a walk that narrowed would prove nothing)', () => {
    for (const page of [
      'src/App.jsx',
      'src/pages/console/Overview.jsx',
      'src/pages/console/Members.jsx',
      'src/pages/console/Sell.jsx',
      'src/pages/console/Settings.jsx',
      'src/pages/checkin/CheckinDesk.jsx',
      'src/pages/admin/Admin.jsx',
      'src/pages/Login.jsx',
      'src/pages/InvitationLink.jsx',
      'src/pages/AgreementSignPage.jsx',
      'src/pages/DeleteAccountPage.jsx',
      'src/home/home.js',
      'src/home/home.css',
      'src/index.css',
    ]) {
      expect(reached, page).toContain(page);
    }
    expect(reached.size).toBeGreaterThan(300);
  });

  it('every file a page imports is there', () => {
    expect(missing).toEqual([]);
  });

  it('every library a page uses is in the website’s package list', () => {
    expect(unlisted).toEqual([]);
  });

  it('every picture, clip, icon or other file a page names by its address is in public/', () => {
    expect(noPicture).toEqual([]);
  });

  // Kd, at Q13-a's click-through: "there is no scrolling option in page in right". It was the console's own bar, 4 px wide.
  it('a website, at its console address too, and Your website have a bar to scroll by, as wide as any other page’s', () => {
    const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rulesOf = (css, selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, on]) => on.split(',').some((one) => one.trim() === selector)).map(([, , body]) => body).join(';');
    // The website's own files leave the browser's bar as it is.
    for (const file of ['./website.css', './pages/gymPage.css', './pages/websiteMoving.css']) expect(read(file), file).not.toContain('::-webkit-scrollbar');
    const page = rulesOf(read('./index.css'), 'html:has(.pg-full)');
    expect(page).toMatch(/scrollbar-width:\s*auto/);
    expect(page).toMatch(/scrollbar-color:/);
    for (const box of ['.c-wb-body', '.c-wb-scroll', '.c-wb-view']) {
      const rule = rulesOf(read('./components/console/console.css'), box);
      expect(rule, box).toMatch(/scrollbar-width:\s*auto/);
      expect(rule, box).toMatch(/scrollbar-color:\s*var\(--t3\) var\(--raise\)/);
    }
  });

  it("no page builds a file's address from pieces, which no walk could check: it names the file whole", () => {
    expect(pieces).toEqual([]);
  });
});
