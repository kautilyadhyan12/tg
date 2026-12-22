// WHAT THE BUILD ADDS TO A BUSINESS'S WEBSITE (`gym.html`; ROADMAP Stage 2 item 29, Q14-a), so a first visit shows the name,
// the prices and Join as soon as the page itself has come:
//   1. its styles inside the page, not in two files the browser must fetch before it may draw anything;
//   2. one more file, `website-draw-<its own hash>.mjs`: the website's own component, built for the server, which the api runs
//      to draw the page before sending it. The page names it, so a page and its drawing are always of one build.
// Both are read from the finished build, so nothing here can differ from what the visitor's browser runs.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** Where the api writes the drawn page in, and where the build names the file that draws it (`gymPage/websiteDrawing.ts`). */
export const DRAWN_MARK = '<!--website-drawn-->';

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

/** Vite's part. `build`: Vite's own; `plugins`: those the drawing file is built with. */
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
    // After every file is written: the page's stylesheets have their last names by now.
    async closeBundle() {
      const made = await build({
        root,
        mode,
        configFile: false,
        logLevel: 'warn',
        plugins: plugins(),
        // React's quick build, whatever the machine that runs it calls itself.
        define: { 'process.env.NODE_ENV': '"production"' },
        // One file with everything in it: the server's image holds none of the website's packages.
        ssr: { noExternal: true },
        build: { ssr: 'src/websiteDraw.jsx', write: false, minify: true, rollupOptions: { output: { codeSplitting: false } } },
      });
      const chunks = (Array.isArray(made) ? made : [made]).flatMap((one) => one.output).filter((one) => one.type === 'chunk');
      if (chunks.length !== 1) throw new Error(`the website's drawing was built as ${chunks.length} files, not one`);
      const { code } = chunks[0];
      const file = `website-draw-${createHash('sha256').update(code).digest('hex').slice(0, 16)}.mjs`;
      await writeFile(join(out, file), code);
      const page = join(out, 'gym.html');
      const html = await withStylesInside(await readFile(page, 'utf8'), (href) => readFile(join(out, href), 'utf8'));
      await writeFile(page, withDrawing(html, file));
    },
  };
}
