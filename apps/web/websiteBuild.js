// HOW A BUSINESS'S WEBSITE IS BUILT (`gym.html`; ROADMAP Stage 2 item 29, Q14-a), so a first visit shows the name, the prices
// and Join as soon as the page itself has come, and its form soon after:
//   1. by itself, after the console and the front page: built with them it shared their files, and a visitor downloaded 215 KB
//      of code where 127 is the website's own (2026-12-22);
//   2. its styles inside the page, not in a file the browser must fetch before it may draw anything;
//   3. with one more file, `website-draw-<its own hash>.mjs`: the website's own component, built for the server, which the api
//      runs to draw the page before sending it. The page names it, so a page and its drawing are always of one build;
//   4. with every picture a file of its own (`picturesAsFiles`), so a visitor downloads only the ones their page shows.
import { createHash } from 'node:crypto';
import { access, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** Where the api writes the drawn page in, and where the build names the file that draws it (`gymPage/websiteDrawing.ts`). */
export const DRAWN_MARK = '<!--website-drawn-->';

/** Vite packs a file under 4 KB into the code that names it: every look's and every kind's small pictures, in every visit. Never one of
 *  ours, nor a 3D world; anything else as Vite would. */
export const picturesAsFiles = (file) => (/\.(webp|world)$/.test(file) ? false : undefined);

/** The page with each of its stylesheets written into it. `read(href)`: a built stylesheet's words. */
export async function withStylesInside(html, read) {
  const links = [...html.matchAll(/[ \t]*<link rel="stylesheet"[^>]*? href="([^"]+)"[^>]*>\r?\n?/g)];
  if (links.length === 0) throw new Error('gym.html names no stylesheet: the website would arrive with no look');
  let css = '';
  for (const [, href] of links) css += await read(href);
  if (/<\/style/i.test(css)) throw new Error('a stylesheet holds "</style", which would end the page’s own');
  let page = html;
  for (const [link] of links) page = page.split(link).join('');
  const end = page.indexOf('</head>');
  return `${page.slice(0, end)}<style>${css}</style>\n  ${page.slice(end)}`;
}

/** The page naming the file that draws it. */
export function withDrawing(html, file) {
  if (html.split(DRAWN_MARK).length !== 2) throw new Error('gym.html has lost the place its drawing goes');
  return html.split(DRAWN_MARK).join(`<!--website-drawn:${file}-->`);
}

/** Vite's part. `build`: Vite's own; `plugins`: those the website is built with, its page and its drawing file alike. */
export function websiteBuildPlugin({ build, plugins }) {
  let root = '';
  let out = '';
  let mode = 'production';
  return {
    name: 'website-build',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      out = resolve(config.root, config.build.outDir);
      mode = config.mode;
    },
    // After the console and the front page are written: into the same folder, beside them.
    async closeBundle() {
      const shared = { root, mode, configFile: false, logLevel: 'warn' };
      await build({
        ...shared,
        plugins: plugins(),
        build: { outDir: out, emptyOutDir: false, copyPublicDir: false, assetsInlineLimit: picturesAsFiles, rollupOptions: { input: join(root, 'gym.html') } },
      });
      const made = await build({
        ...shared,
        plugins: plugins(),
        // React's quick build, whatever the machine that runs it calls itself.
        define: { 'process.env.NODE_ENV': '"production"' },
        // One file with everything in it: the server's image holds none of the website's packages.
        ssr: { noExternal: true },
        build: { ssr: 'src/websiteDraw.jsx', write: false, minify: true, assetsInlineLimit: picturesAsFiles, rollupOptions: { output: { codeSplitting: false } } },
      });
      const chunks = (Array.isArray(made) ? made : [made]).flatMap((one) => one.output).filter((one) => one.type === 'chunk');
      if (chunks.length !== 1) throw new Error(`the website's drawing was built as ${chunks.length} files, not one`);
      const { code } = chunks[0];
      // The lettering the drawing asks for early must be the very files the page's styles name.
      for (const [font] of code.matchAll(/\/assets\/[\w.-]+\.woff2/g)) await access(join(out, font));
      const file = `website-draw-${createHash('sha256').update(code).digest('hex').slice(0, 16)}.mjs`;
      await writeFile(join(out, file), code);
      const page = join(out, 'gym.html');
      const html = await withStylesInside(await readFile(page, 'utf8'), (href) => readFile(join(out, href), 'utf8'));
      await writeFile(page, withDrawing(html, file));
    },
  };
}
