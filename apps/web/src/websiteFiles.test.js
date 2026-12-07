// THE WORST THING deleting the member pages could do (ROADMAP Stage 4 item 29b): a business owner opens a
// console page, or somebody opens an invitation link or the front desk, and meets a blank page because a
// file, a ready-made library or a picture it needed went with the member pages. This follows every
// import from the website's two pages (`index.html`, `home.html`), as the build does, and fails by name
// on anything they reach that is not there: a file, a library missing from package.json, a picture
// missing from public/.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = join(WEB, 'public');
const PACKAGE = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'));
const LIBRARIES = new Set(Object.keys(PACKAGE.dependencies ?? {}));
const TRIED = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.json', '.css'];
const ASSET = /\.(png|jpe?g|gif|webp|webm|mp4|svg|ico|onnx|task|woff2?|txt|xml)$/i;

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const name = (p) => relative(WEB, p).split('\\').join('/');

function findFile(from, spec) {
  const base = spec.startsWith('/') ? join(WEB, spec) : resolve(dirname(from), spec);
  for (const end of TRIED) if (isFile(base + end)) return base + end;
  for (const end of TRIED.slice(1)) if (isFile(join(base, 'index' + end))) return join(base, 'index' + end);
  return null;
}

const libraryOf = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);

// What one file asks for: the files it imports, the libraries, and the pictures it names by address.
function asks(file, text) {
  const imports = [];
  const pictures = [];
  if (file.endsWith('.html')) {
    for (const m of text.matchAll(/\s(?:src|href)="(\/[^"#?]+)"/g)) {
      if (m[1].startsWith('/src/')) imports.push(m[1]);
      else if (ASSET.test(m[1])) pictures.push(m[1]);
    }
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
    for (const m of text.matchAll(/['"`(]((?:\/[\w.() -]+)+)['"`)]/g)) if (ASSET.test(m[1]) && !m[1].startsWith('/src/')) pictures.push(m[1]);
  }
  return { imports: imports.map((s) => s.split('?')[0]), pictures };
}

function walk() {
  const reached = new Set();
  const missing = [];
  const unlisted = [];
  const noPicture = [];
  const queue = [join(WEB, 'index.html'), join(WEB, 'home.html'), join(WEB, 'vite.config.js')];
  while (queue.length) {
    const file = queue.pop();
    if (reached.has(file)) continue;
    reached.add(file);
    if (!/\.(html|css|m?jsx?|tsx?)$/.test(file)) continue;
    const { imports, pictures } = asks(file, readFileSync(file, 'utf8'));
    for (const spec of imports) {
      if (spec.startsWith('.') || spec.startsWith('/')) {
        const found = findFile(file, spec);
        if (found) queue.push(found);
        else missing.push(`${name(file)} imports ${spec}`);
      } else if (!spec.startsWith('node:') && !LIBRARIES.has(libraryOf(spec)) && !(file.endsWith('vite.config.js'))) {
        unlisted.push(`${name(file)} uses ${libraryOf(spec)}`);
      }
    }
    for (const p of pictures) if (!isFile(join(PUBLIC, p))) noPicture.push(`${name(file)} shows ${p}`);
  }
  return { reached: new Set([...reached].map(name)), missing, unlisted, noPicture };
}

describe('every page the website keeps has everything it uses', () => {
  const { reached, missing, unlisted, noPicture } = walk();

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

  it('every picture, clip and icon a page shows by its address is in public/', () => {
    expect(noPicture).toEqual([]);
  });
});
