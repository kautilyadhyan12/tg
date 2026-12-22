// THE FRONT PAGE (ROADMAP Stage 4 items 12a and 12c). The worst it could do to a real person: a business owner on
// some screen cannot reach Sign in or Start free trial, or is locked out of signing in and the console, or the
// console's security rules are quietly weakened. Those come first; the rest checks that the page keeps its own
// strict rules, uses only files that are here, and says what the app says.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_AGE_LOWEST, CURRENT_DISCLAIMER_VERSION, DISCLAIMER_WORDINGS, LEGAL_PATHS } from '@app/shared';
import { contentSecurityPolicy, contentSecurityPolicyPlugin, frontPageContentSecurityPolicy, isFrontPage } from '../contentSecurityPolicy.js';

const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');
const exists = (relative) => existsSync(new URL(relative, import.meta.url));
const filesIn = (relative) => readdirSync(new URL(relative, import.meta.url)).sort();
const page = read('../../home.html');
const css = read('./home.css');
const script = read('./home.js');
const caddy = read('../../../../infra/Caddyfile.selfhost').replace(/\r\n/g, '\n');
const directivesOf = (policy) => Object.fromEntries(policy.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

// The web site's block of the server's settings, every line trimmed, comments out; the business websites' own site after it
// (Q6) is not this site's.
const webStart = caddy.indexOf('{$WEB_DOMAIN} {');
const siteLines = caddy.slice(webStart, caddy.indexOf('\n}\n', webStart) + 2).split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#'));

// The stylesheet, comments out, split into the rules outside every `@media` and each `@media` block's own rules
// (the sheet nests no deeper than one `@media` around plain rules).
const MEDIA_BLOCK = /@media([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
function sheet(text) {
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = [...plain.matchAll(MEDIA_BLOCK)].map((m) => ({ media: m[1].trim(), body: m[2] }));
  return { outside: plain.replace(MEDIA_BLOCK, ''), blocks };
}

describe('a business owner reaches Sign in and Start free trial on every screen (the worst thing, 12c)', () => {
  const links = [...page.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map(([, attrs, words]) => ({ attrs, words: words.trim() }));

  it('every Sign in and every Start free trial opens the sign-in page, and there are enough of them', () => {
    const signIn = links.filter((l) => l.words === 'Sign in');
    const start = links.filter((l) => /^Start (?:your )?free trial$/.test(l.words));
    // The bar on smaller screens, the menu, the end of the page.
    expect(signIn).toHaveLength(3);
    // The bar, the opening, the console's section, the end of the page.
    expect(start).toHaveLength(4);
    for (const l of [...signIn, ...start]) expect(l.attrs).toMatch(/\shref="\/login"/);
  });

  it('keeps Sign in in the bar wherever the menu folds the links away', () => {
    // The bar's own Sign in is the link before the Menu button.
    expect(page).toMatch(/<a class="nav-signin" href="\/login">Sign in<\/a>\s*<button class="menu-toggle"/);
    // Outside any screen size the links show and the bar's own Sign in does not: Sign in is among the links.
    const { outside, blocks } = sheet(css);
    expect(outside).toMatch(/\.nav-links \{ display: flex;/);
    expect(outside).toMatch(/\.nav-signin \{ display: none;/);
    // The screen sizes that hide the links are exactly these two, and both lie inside the one that shows the bar's own
    // Sign in (up to 1060 px wide), which nothing hides again.
    const hiding = blocks.filter((b) => /\.nav-links \{[^}]*display: none/.test(b.body)).map((b) => b.media);
    expect(hiding.sort()).toEqual(['(max-width: 760px)', '(min-width: 761px) and (max-width: 1060px)']);
    const showing = blocks.filter((b) => /\.nav-signin \{[^}]*display: inline-block/.test(b.body)).map((b) => b.media);
    expect(showing).toEqual(['(max-width: 1060px)']);
    expect([...css.matchAll(/\.nav-signin[^{]*\{[^}]*display:\s*none/g)]).toHaveLength(1);
    expect(blocks.filter((b) => /\.nav-signin[^{]*\{[^}]*display:\s*none/.test(b.body))).toEqual([]);
    // The menu still opens on those screens: its button is right before the links.
    expect(page).toMatch(/<button class="menu-toggle" type="button" aria-expanded="false" aria-controls="nav-links">Menu<\/button>\s*<div class="nav-links" id="nav-links">/);
  });

  it('hides and moves nothing on a screen that asks for less motion, on paper, or before the script has run (12c, the motion)', () => {
    const { outside, blocks } = sheet(css.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, ''));
    expect(outside).not.toMatch(/animation(?:-name)?\s*:/);
    expect(outside).not.toMatch(/will-reveal|\.is-in\b/);
    const moving = blocks.filter((b) => /animation(?:-name)?\s*:|will-reveal/.test(b.body));
    expect(moving.length).toBeGreaterThan(2);
    for (const b of moving) expect(b.media, b.body.slice(0, 80)).toMatch(/prefers-reduced-motion: no-preference/);
    // What waits hidden for the visitor to reach it waits only on a screen, never on paper.
    for (const b of blocks.filter((x) => /will-reveal/.test(x.body))) expect(b.media).toMatch(/^screen and /);
    // The opening's headline has its lines written in the page, so its first frame never waits for the script.
    expect(page).toMatch(/<h1 id="hero-title"><span class="ln">Manage your<\/span><br><span class="ln">business in<\/span><br><span class="ln"><em>one place\.<\/em><\/span><\/h1>/);
  });
});

describe('signing in and the console are where they were', () => {
  it("shows the front page at the site's own address alone; every other address is still the console", () => {
    const rewrites = siteLines.filter((l) => l.startsWith('rewrite'));
    expect(rewrites).toEqual(['rewrite @front /home.html']);
    // The matcher is the bare address, exactly: not a prefix, not a pattern, not a list.
    expect(siteLines.filter((l) => l.startsWith('@front'))).toEqual(['@front path /']);
    // Everything else falls through to the console's page, as before.
    expect(siteLines).toContain('try_files {path} /index.html');
    expect(siteLines.filter((l) => l.startsWith('try_files'))).toHaveLength(1);
  });

  it("keeps the console's own page whole, and builds both pages", async () => {
    const console_ = read('../../index.html');
    expect(console_).toContain('<div id="root"></div>');
    expect(console_).toContain('<script type="module" src="/src/main.jsx"></script>');
    const { default: config } = await import('../../vite.config.js');
    const built = config({ mode: 'production', command: 'build' });
    const input = built.build.rollupOptions.input;
    expect(Object.keys(input).sort()).toEqual(['home', 'main']);
    // The third, a business's website on its own address (Q6), is built after them by itself (Q14-a; `websiteBuild.test.js`).
    expect(built.plugins.flat().map((plugin) => plugin.name)).toContain('website-build');
    expect(input.main.replaceAll('\\', '/')).toMatch(/\/apps\/web\/index\.html$/);
    expect(input.home.replaceAll('\\', '/')).toMatch(/\/apps\/web\/home\.html$/);
  });
});

describe("the security rules: the console's unchanged, the front page's stricter", () => {
  const plugin = contentSecurityPolicyPlugin({ VITE_API_URL: 'https://api.getkwazo.com' });
  plugin.configResolved({ command: 'build' });
  const metaFor = (ctx) => plugin.transformIndexHtml('', ctx)[0].attrs.content;

  it("writes the console's policy, exactly as before, into the console's page", () => {
    const consolePolicy = contentSecurityPolicy({ apiAddresses: ['https://api.getkwazo.com'] });
    expect(metaFor({ path: '/index.html', filename: '/repo/apps/web/index.html' })).toBe(consolePolicy);
    // A page whose name only ends like the front page's is not the front page.
    expect(metaFor({ path: '/myhome.html', filename: '/repo/apps/web/myhome.html' })).toBe(consolePolicy);
    expect(isFrontPage({ filename: 'C:\\repo\\apps\\web\\home.html' })).toBe(true);
    expect(isFrontPage(undefined)).toBe(false);
  });

  it('gives the front page a policy that runs only its own script and lets in nothing from anywhere else', () => {
    expect(metaFor({ path: '/home.html', filename: '/repo/apps/web/home.html' })).toBe(frontPageContentSecurityPolicy());
    const built = directivesOf(frontPageContentSecurityPolicy());
    expect(built['script-src']).toEqual(["'self'"]);
    expect(built['style-src']).toEqual(["'self'"]);
    expect(built['default-src']).toEqual(["'self'"]);
    expect(built['object-src']).toEqual(["'none'"]);
    expect(built['frame-src']).toEqual(["'none'"]);
    expect(built['base-uri']).toEqual(["'self'"]);
    expect(built['form-action']).toEqual(["'self'"]);
    for (const [name, values] of Object.entries(built)) {
      for (const value of values) {
        expect(value, name).not.toMatch(/unsafe|^\*$|^https?:|^wss?:|^blob:/);
      }
    }
    expect(built['img-src']).toEqual(["'self'", 'data:']);
  });

  it("allows written-in scripts only on Vite's own development server, never in a build", () => {
    const dev = directivesOf(frontPageContentSecurityPolicy({ dev: true }));
    expect(dev['script-src']).toContain("'unsafe-inline'");
    const devPlugin = contentSecurityPolicyPlugin({});
    devPlugin.configResolved({ command: 'serve' });
    expect(devPlugin.transformIndexHtml('', { path: '/home.html' })[0].attrs.content).toBe(frontPageContentSecurityPolicy({ dev: true }));
  });

  it("holds exactly these server rules for the site, nothing added, nothing taken away", () => {
    // Pinned whole (12a's security pass, L2): one added line such as `header @front -Content-Security-Policy`
    // would let the front page be framed while every line checked below was still there. A change here is
    // deliberate, and is run with `node tools/check-web-locally.mjs <build>` before it is pinned again.
    expect(siteLines).toEqual([
      '{$WEB_DOMAIN} {',
      'root * /srv/web',
      '@notEmbed not {',
      'path_regexp ^/gyms/[^/]+/?$',
      'query embed=1',
      '}',
      'header @notEmbed Content-Security-Policy "frame-ancestors \'none\'"',
      'header {',
      'Strict-Transport-Security "max-age=31536000; includeSubDomains"',
      'X-Content-Type-Options "nosniff"',
      'Referrer-Policy "strict-origin-when-cross-origin"',
      '}',
      '@hashed {',
      'path /assets/*',
      'file',
      '}',
      'header @hashed Cache-Control "public, max-age=31536000, immutable"',
      '@missingAsset {',
      'path /assets/*',
      'not file',
      '}',
      'header @missingAsset Cache-Control "no-store"',
      '@page not path /assets/*',
      'header @page Cache-Control "no-cache"',
      // A business's website moved to its own address (Q6): an old link goes there for good.
      '@movedWebsite path_regexp movedWebsite ^/gyms/([a-z0-9-]{1,100})/?$',
      'redir @movedWebsite https://{$PAGES_DOMAIN}/{re.movedWebsite.1}{?query} 301',
      'encode zstd gzip',
      'handle /assets/* {',
      'file_server',
      '}',
      'handle {',
      '@front path /',
      'rewrite @front /home.html',
      'try_files {path} /index.html',
      'file_server',
      '}',
      'log {',
      'output stdout',
      'format filter {',
      'wrap json',
      'fields {',
      'request>uri regexp "\\?.*$" ""',
      'request>headers>Referer delete',
      '}',
      '}',
      '}',
      '}',
    ]);
  });

  it("keeps the server's rules on every page, the front page's address included", () => {
    // Only a gym's page as its embed escapes "never in a frame"; the bare address is not one.
    expect(siteLines).toContain('@notEmbed not {');
    expect(siteLines).toContain('path_regexp ^/gyms/[^/]+/?$');
    expect(siteLines).toContain('header @notEmbed Content-Security-Policy "frame-ancestors \'none\'"');
    expect(siteLines).toContain('Strict-Transport-Security "max-age=31536000; includeSubDomains"');
    expect(siteLines).toContain('X-Content-Type-Options "nosniff"');
    expect(siteLines).toContain('Referrer-Policy "strict-origin-when-cross-origin"');
  });
});

describe('the front page keeps its own rules', () => {
  it('runs no script written into the page, and no style either', () => {
    const scripts = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    for (const [, attrs, inside] of scripts) {
      if (/type="application\/ld\+json"/.test(attrs)) {
        expect(() => JSON.parse(inside)).not.toThrow();
        continue;
      }
      expect(attrs).toMatch(/\bsrc="\/src\/home\/home\.js"/);
      expect(inside.trim()).toBe('');
    }
    expect(scripts.length).toBe(2);
    expect(page).not.toMatch(/\son[a-z]+\s*=/i);
    expect(page).not.toMatch(/\sstyle\s*=/i);
    expect(page).not.toMatch(/<style\b/i);
    expect(page).not.toMatch(/javascript:/i);
    // The script never writes a whole style attribute (a policy would refuse it); it sets style properties.
    expect(script).not.toMatch(/setAttribute\(\s*['"]style['"]/);
    expect(script).not.toMatch(/\.innerHTML\s*=|insertAdjacentHTML|document\.write/);
  });

  it('names no other site but its own address, for Google and shared links', () => {
    // An inline drawing's `xmlns` names its format and is never fetched; it is the one exception.
    const outside = [...page.matchAll(/(?<!xmlns=")https?:\/\/[^\s"'<>)]+/g)].map((m) => m[0]);
    expect(outside.length).toBeGreaterThan(5);
    for (const address of outside) expect(address).toMatch(/^https:\/\/(getkwazo\.com\/|schema\.org$)/);
    for (const [, ns] of page.matchAll(/xmlns="([^"]+)"/g)) expect(ns).toBe('http://www.w3.org/2000/svg');
    expect(css).not.toMatch(/https?:\/\//);
    // The script names one address: the drawings' format, needed to make an icon, never fetched.
    expect([...script.matchAll(/https?:\/\/[^\s"'`]+/g)].map((m) => m[0])).toEqual(['http://www.w3.org/2000/svg']);
    expect(script).toContain('const svgNS = "http://www.w3.org/2000/svg";');
  });

  it("links only to the app's own pages, its own scenes and the support address", () => {
    const ids = new Set([...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const pages = new Set(['/login', ...Object.values(LEGAL_PATHS)]);
    for (const [, href] of page.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
      if (href.startsWith('#')) expect(ids.has(href.slice(1)), href).toBe(true);
      else if (href.startsWith('mailto:')) expect(href).toBe('mailto:support@getkwazo.com');
      else expect(pages.has(href), href).toBe(true);
    }
    for (const [, target] of page.matchAll(/\sdata-go="([^"]+)"/g)) expect(ids.has(target), target).toBe(true);
    // Every legal page is linked from the end of the page.
    for (const path of Object.values(LEGAL_PATHS)) expect(page).toContain(`href="${path}"`);
  });

  it('uses only files that are in the repository', () => {
    const local = [...page.matchAll(/\s(?:src|href)="(\/[^"#]+)"/g)].map((m) => m[1]).filter((p) => !pagesAndRoutes(p));
    expect(local.length).toBeGreaterThan(12);
    for (const file of local) {
      const where = file.startsWith('/src/') ? `../..${file}` : `../../public${file}`;
      expect(exists(where), file).toBe(true);
    }
    // The eight photos, each shown, and nothing left in the folder that the page does not show.
    const photos = new Set(local.filter((p) => p.startsWith('/src/home/img/')).map((p) => p.slice('/src/home/img/'.length)));
    expect([...photos].sort()).toEqual(filesIn('./img'));
    expect(photos.size).toBe(8);
    // Fraunces and its italic, and Figtree in four weights (one file each: a variable file drew one thin weight in Safari's engine, 12a-ii).
    const fromCss = [...css.matchAll(/url\(\.\/([^)]+)\)/g)].map((m) => m[1]);
    expect(fromCss.sort()).toEqual(['fonts/figtree-400.woff2', 'fonts/figtree-500.woff2', 'fonts/figtree-600.woff2', 'fonts/figtree-700.woff2', 'fonts/fraunces-600-italic.woff2', 'fonts/fraunces-800.woff2']);
    // four different files, not one weight copied four times
    const weights = [400, 500, 600, 700].map((w) => readFileSync(new URL(`./fonts/figtree-${String(w)}.woff2`, import.meta.url)).toString('base64'));
    expect(new Set(weights).size).toBe(4);
    for (const file of fromCss) expect(exists(`./${file}`), file).toBe(true);
    // Each font's licence sits beside it, and the folder holds nothing else.
    expect(filesIn('./fonts')).toEqual(['OFL-figtree.txt', 'OFL-fraunces.txt', ...fromCss.map((f) => f.slice('fonts/'.length))].sort());
    // The script imports nothing, so the page loads no console code; its icons point at drawings in the page.
    expect(script).not.toMatch(/^\s*import\b|\bimport\(/m);
    const drawings = new Set([...page.matchAll(/<symbol id="(i-[a-z]+)"/g)].map((m) => m[1]));
    for (const [, id] of page.matchAll(/<use href="#([^"]+)"/g)) expect(drawings.has(id), id).toBe(true);
    for (const [, motifs] of page.matchAll(/data-motifs="([^"]+)"/g)) for (const m of motifs.split(' ')) expect(drawings.has(`i-${m}`), m).toBe(true);
    expect(script).toContain('drawing.setAttribute("href", "#i-" + motifs[');
  });

  it('tells Google the name, the words and the picture to show, and where the page lives', () => {
    expect(page).toContain('<title>KWAZO – Fitness Business Software &amp; Fitness App</title>');
    expect(page).toContain('<meta property="og:title" content="KWAZO – Fitness Business Software &amp; Fitness App">');
    expect(page).toContain('<meta name="description" content="Manage members, memberships, payments, check-ins and classes with KWAZO. Individuals can also track workouts, nutrition, runs and fitness goals.">');
    expect(page).toContain('<meta property="og:description" content="Manage members, memberships, payments, check-ins and classes with KWAZO. Individuals can also track workouts, nutrition, runs and fitness goals.">');
    const solo = page.slice(page.indexOf('<section class="solo"'), page.indexOf('</section>', page.indexOf('<section class="solo"')));
    expect(solo).toContain('<p>Training on your own? KWAZO works for you too. Track reps, check your form, scan meals and track your fitness goals.</p>');
    expect(page.split('Training on your own? KWAZO works for you too. Track reps, check your form, scan meals and track your fitness goals.').length).toBe(2);
    expect(page.match(/<title>([^<]+)<\/title>/)[1].length).toBeLessThanOrEqual(60);
    const description = page.match(/<meta name="description" content="([^"]+)">/)[1];
    expect(description.length).toBeLessThanOrEqual(155);
    expect(page).toContain('<link rel="canonical" href="https://getkwazo.com/">');
    expect(page).toContain('<meta property="og:image" content="https://getkwazo.com/og-image.jpg">');
    const data = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    expect(data['@graph'].find((n) => n['@type'] === 'WebSite')).toMatchObject({ name: 'KWAZO', url: 'https://getkwazo.com/' });
    expect(read('../../public/robots.txt')).toContain('Sitemap: https://getkwazo.com/sitemap.xml');
    expect(read('../../public/sitemap.xml')).toContain('<loc>https://getkwazo.com/</loc>');
    expect(read('../../index.html')).toContain('<title>KWAZO</title>');
  });
});

describe('what the front page says', () => {
  const text = page.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ');

  it("shows the app's own legal notice, word for word", () => {
    // The paragraph Before you start showed until 43b (v5): the app now shows one line (v6) and keeps the paragraph in the
    // Terms of Use; the front page keeps it whole (Kd, 2026-12-20).
    expect(CURRENT_DISCLAIMER_VERSION.sign_up).toBe('v6');
    const notice = DISCLAIMER_WORDINGS.sign_up['v5'];
    // Since 14e-i the notice names no age (16 and over, 18 in some countries: the Terms say so).
    expect(notice).not.toMatch(/\d/);
    expect(text).toContain(notice);
  });

  it("names the app's own ages in the design's sentences (14e-i; Kd, 2026-12-07: updated, in the design's style)", () => {
    expect(APP_AGE_LOWEST).toBe(16);
    expect(text).toContain("Who can use KWAZO? KWAZO is intended for people aged 16 or older where local law allows it, and 18 or older everywhere else, including India. Users aged 16 or 17 need a parent or guardian's consent.");
    expect(text).toContain('You must be 16 or older to use this app where local law allows it, and 18 or older everywhere else. This app provides');
    // The design's words from before 14e-i, which are no longer true.
    expect(text).not.toMatch(/adults aged 18|must be 18 or older to use/i);
    // Every age the page names is one of the app's two.
    for (const [, age] of text.matchAll(/\b(\d+) or older\b/g)) expect(['16', '18'], age).toContain(age);
  });

  it('shows no price anywhere (Kd, 2026-11-14: "PRICES WILL NOT BE SHOWN")', () => {
    expect(text).not.toMatch(/[$€£₹]|\b(?:USD|INR|EUR|GBP)\b|per month|\/\s?mo(?:nth)?\b|per year|\/\s?yr\b/i);
    // A bare number by a period of time reads as a price too: "from 49 a month", "49 monthly", "79/month billed yearly".
    expect(text).not.toMatch(/\d[\d.,]*\s*(?:\/\s*|a\s+|an\s+|per\s+|each\s+)?(?:months?|monthly|years?|yearly|annual(?:ly)?|weeks?|weekly)\b/i);
    expect(text).not.toMatch(/\b(?:billed|pricing|price|plans? from|subscription)\b/i);
  });

  it('speaks to every fitness business, never to gyms alone (Kd, 2026-11-15)', () => {
    // "gym" may name a place someone trains ("a gym or studio membership"), never the customer.
    // The one use allowed (round one, L2): every other "gym" in the words, the pictures' descriptions or the head fails.
    expect(text.replace(/a gym or studio membership/g, '')).not.toMatch(/\bgyms?\b|\bgym's\b/i);
    // Kd's design describes one photo's people as gym members, and keeps its words (Kd, 2026-12-07: "dont change any wording").
    const designWords = ['Three gym members chat on a bench after class'];
    for (const [, value] of page.matchAll(/\s(?:content|alt|title|aria-label)="([^"]*)"/g)) {
      if (!designWords.includes(value)) expect(value).not.toMatch(/\bgyms?\b/i);
    }
    expect(text).toContain('For fitness businesses');
    expect(page).not.toMatch(/content="[^"]*\bgym (?:management|owner)/i);
  });

  it('never calls KWAZO a health or medical app', () => {
    expect(text).not.toMatch(/\bhealth app\b/i);
    expect(text).toContain('Is KWAZO a medical app?');
    expect(text).toContain('It is not a medical app');
  });
});

function pagesAndRoutes(path) {
  return path === '/login' || Object.values(LEGAL_PATHS).includes(path);
}

describe('the member pass', () => {
  it('shows the whole KWAZO wordmark on both of its sides, not only the orange Z (Kd, 2026-12-08)', () => {
    const hex = (rule, name) => {
      const from = css.indexOf(rule + ' {');
      expect(from, rule).toBeGreaterThan(-1);
      const body = css.slice(from, css.indexOf('}', from));
      const at = body.lastIndexOf(name + ': ');
      expect(at, rule + ' ' + name).toBeGreaterThan(-1);
      const value = body.slice(at + name.length + 2).split(';')[0].trim();
      return value.slice(value.lastIndexOf('#'), value.lastIndexOf('#') + 7);
    };
    const light = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    expect(ratio(hex('.pass-imprint', 'color'), hex('.pass-front', 'background'))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(hex('.pass-booking .pass-imprint', 'color'), hex('.pass-booking', 'background'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the example meal scan', () => {
  it("shows its allergens, and only foods its photo shows (Kd, 2026-12-08)", () => {
    // The words of each item in the list that starts with this tag.
    const items = (start) => {
      const from = page.indexOf(start);
      expect(from, start).toBeGreaterThan(-1);
      return page.slice(from + start.length, page.indexOf('</ul>', from)).split('</li>').map((item) => item.replace('<li>', '').trim()).filter(Boolean);
    };
    expect(items('<ul class="meal-foods" aria-label="Foods detected">')).toEqual(['Egg', 'Tomato', 'Chicken']);
    expect(page).toContain('<div class="allergen-label" id="allergen-label">Allergen information</div>');
    // The egg, and the crumbled cheese (milk), that the photo shows.
    expect(items('<ul class="allergen-tags" aria-labelledby="allergen-label">')).toEqual(['Egg', 'Milk']);
    expect(page).not.toContain('>Avocado<');
  });
});
