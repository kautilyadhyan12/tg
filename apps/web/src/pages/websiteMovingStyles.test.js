// The styles of a moving design (ROADMAP Stage 2 item 29, Q13), read as text: no other test can see a price that the styles
// hide, a part that never comes in, or a first picture that jumps when the page's code arrives.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { paintBook } from './websiteComicBook';
import { FIELDS } from './websiteDotGrids';
import { GRIDS } from './websiteFlow';
import { gridAt } from './websiteGraphics';
import { APART, litAt } from './websiteRing';
import { FLIGHT, SCANS, UPRIGHT, besidePicture, lookedAt, paintFlight, paintRing } from './websiteStagePaint';
import { styleRules, styleSaid, styleSum } from './websiteTestPage';

const HERE = new URL('.', import.meta.url);
const textOf = (name) => readFileSync(new URL(name, HERE), 'utf8').replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
/** The moving designs' own files, by their name (`website…`): a new design's are among them the day they are made. */
const OWN = readdirSync(HERE).filter((name) => /^website.*\.(css|jsx?)$/.test(name) && !/\.test\.|TestPage/.test(name));
const SHEETS = OWN.filter((name) => name.endsWith('.css'));
const css = SHEETS.map(textOf).join('\n');
const rules = styleRules(css);
const said = styleSaid(rules);
const WIDE = '@container (min-width: 760px)';
const PHONE = '@container (max-width: 759.98px)';
/** Where the first screen of the designs of Q13-b and Q13-c has its words beside its picture. */
const BESIDE = `@media (min-width: 900px), (orientation: landscape) ${WIDE}`;
describe('one part runs into the next', () => {
  // Where the two meet between two of the screen's own dots (a laptop at 125 %, many phones), the browser half paints both, and the page
  // behind showed through as a dark hairline.
  it('the last picture’s fade reaches over the join into the words, whole there, in every design', () => {
    const fade = '.pg-close-words::before';
    expect([said(fade, 'bottom'), said(fade, 'right', WIDE)]).toEqual(['calc(100% - 2px)', 'calc(100% - 2px)']);
    for (const inside of ['', WIDE]) expect(said(fade, 'background', inside), inside).toMatch(/transparent, var\(--melts, var\(--pg-page\)\) calc\(100% - 2px\)\)$/);
    // Nobody paints it again: a design's own colour is `--melts`.
    expect(rules.filter((r) => r.on.includes(fade) && /background/.test(r.what)).map((r) => r.on)).toEqual([fade, fade]);
    expect(said(':is(.pg-liquid, .pg-dots) .pg-close-words', '--melts')).toBe('var(--pg-fill)');
  });

  it('a picture under a fade ends 2 px inside it, and the fade is whole that far: X-ray, Pull-back, Flyover, Showroom and Drive', () => {
    const cut = ':is(.pg-scan, .pg-steps, .pg-sky, .pg-world)';
    expect([said(cut, 'inset'), said(cut, 'overflow'), said(`:is(.pg-band, .pg-close) ${cut}`, 'top')]).toEqual(['0 0 2px', 'hidden', '2px']);
    // Nothing else says where they end.
    expect(rules.filter((r) => /\.pg-(scan|steps|sky|world)$/.test(r.on) && /(?:^|;)\s*(?:inset|top|bottom|height):/.test(r.what)).map((r) => r.on)).toEqual([]);
    expect(said(':is(.pg-xray, .pg-pull, .pg-flyover, .pg-showroom, .pg-drive) :is(.pg-band, .pg-close-pic)::after', 'background')).toBe('linear-gradient(var(--pg-page) 2px, transparent 26%, transparent 74%, var(--pg-page) calc(100% - 2px))');
    expect(said('.pg-stage-art::after', 'background')).toMatch(/var\(--pg-bg\) calc\(100% - 2px\)\)$/);
    for (const one of ['.pg-stage-art::after', '.pg-flyover .pg-stage-art::after']) expect(said(one, 'background', BESIDE), one).toMatch(/linear-gradient\(0deg, var\(--pg-bg\) 2px, transparent var\(--low/);
  });
});

describe('nothing a visitor needs is taken off the screen', () => {
  it('what the styles hide is this list and nothing else', () => {
    const hides = /(?:^|;)\s*(?:display: none|visibility: hidden|opacity: 0(?![.\d]))/;
    expect(rules.filter((r) => hides.test(r.what)).map((r) => `${r.inside} ${r.on}`.trim())).toEqual([
      // Paper cutouts: the four drawings that drop onto the board as a visitor scrolls (a page still for good has all six); the fade
      // over its last picture, which is a paper beside the words.
      ".pg-cutouts:not([data-motion='off']) .pg-laid-late",
      // And the drawing stuck to a small heading.
      '.pg-in.pg-cutouts .pg-help .pg-h2::after',
      '.pg-cutouts .pg-close-words::before',
      // Dots: its still dots, once the same dots move over them; the sheet of holes over a piece, once it has come in; and, on paper,
      // the moving dots and the sheet over a photo.
      ".pg-field[data-flows='yes'] .pg-spots",
      '.pg-dots [data-rise]:not(.pg-frames)::after',
      '.pg-dots .pg-frames .pg-frame::after',
      '@media print .pg-field canvas, .pg-dots .pg-frames .pg-frame::after',
      // Flyover: the drawing over a stop's words, on a phone, where there is no room for it.
      '.pg-stop-pic',
      // 3D gallery: the fade over its last picture, which hangs whole beside the words.
      '.pg-gallery .pg-close-words::before',
      // The arrows over the coaches, where a finger slides them, and where all of them are in sight; and the tape or the corners of a
      // box, on one coach with no photo, who stands in none.
      '.pg-arrows',
      '.pg-in .pg-team > .pg-coach-plain:only-child::before',
      "@container (min-width: 1000px) .pg-arrows[data-slides='narrow']",
      // Liquid's still dots, once the same dots flow over them.
      ".pg-flow[data-flows='yes'] .pg-drops",
      // Liquid's moving dots, on paper: the still ones are printed.
      '@media print .pg-flow canvas',
      // The fifth membership and those after it, until See all is ticked: with no code, on a screen, and never printed.
      "@media screen .pg-moving :is(.pg-open, .pg-col):not(:has(> .pg-more :checked)) > .pg-plans[data-all='no'] > li:nth-child(n + 5)",
      '.pg-moving .pg-more:has(:checked)',
      // The box behind See all, which is the button round it.
      '.pg-moving .pg-more > input',
      // A piece still under the window, on a page that moves: the page's code says which (`useComingIn`).
      "[data-rise='wait']",
      // A reason's line over a drawing, said on the page below.
      '.pg-comic .pg-say ~ .pg-note span',
      '@container (max-width: 359px) .pg-comic .pg-say ~ .pg-note',
      '@media print .pg-moving .pg-more',
      // The stops over a picture: only a page that moves has them, one is seen at a time (`paintWords`), and the page says the same
      // below. Nothing of theirs is on paper, or in a window too low to hold a screen.
      '.pg-stop',
      '@media (min-width: 900px), (orientation: landscape) @container (min-width: 760px) .pg-side::before',
      // In a low window, the third membership over a picture and then the second, where their words are long: the button to them
      // all stays in the window, and every one is on the page below.
      '@media (max-height: 740px) .pg-stop-plans[data-long] li:nth-child(n + 3)',
      '@media (max-height: 580px) .pg-stop-plans[data-long] li:nth-child(n + 2)',
      '@media print .pg-stage .pg-stops',
      '@media print :is(.pg-xray, .pg-liquid, .pg-dots) [data-rise]::after',
      '@media (max-height: 479px) .pg-stage .pg-stops',
      // Showroom and Drive: the name in the still picture of the other screen; the still picture, once the place is drawn over it; how to
      // drive, by a stop, whose words stand there then, and the half of it that is not for this hand; and on paper the drawn place, which
      // prints empty, and what is pressed.
      ".pg-shot-name[data-screen='wide']",
      '.pg-world:has(> [data-live]) .pg-shot',
      ".pg-pin[data-near='yes'] .pg-steer",
      '.pg-steer-thumb',
      '@media (pointer: coarse) .pg-steer-keys',
      "@media (min-width: 900px), (orientation: landscape) @container (min-width: 760px) .pg-shot-name[data-screen='phone']",
      '@media print .pg-world-live, .pg-stage > .pg-aside, .pg-steer',
      // X-ray's lens, until the mouse is over the picture; and the plan over a photo, on paper.
      '.pg-lens',
      '@media print .pg-xray .pg-frames .pg-frame::after',
    ]);
  });

  // What is said over a picture is held still while it is read, so a line under the window could never be reached. The lowest
  // window that holds a screen has 480 points, the page's bar 67 of them.
  it.each([
    ['a phone', 390, [390, 844], false],
    ['a tablet held upright', 820, [820, 1180], false],
    ['a big tablet held upright', 1024, [1024, 1366], true],
    ['a tablet on its side', 1180, [1180, 820], true],
    ['a small one on its side', 800, [800, 600], true],
    ['a phone on its side', 844, [844, 390], true],
    ['a laptop', 1366, [1366, 768], true],
    ['Your website on a laptop, Computer', 853, [1366, 768], true],
    ['Your website on a laptop, Phone', 390, [1366, 768], false],
  ])('the words are beside the picture or under it, the styles, the movement and the pictures alike: %s', (_, box, [width, height], beside) => {
    const holds = (query) =>
      query.split(',').some((one) =>
        [...one.matchAll(/\(([\w-]+): ([\w.]+)\)/g)].every(([, name, value]) => (name === 'min-width' ? width >= parseFloat(value) : name === 'max-width' ? width <= parseFloat(value) : (height >= width ? 'portrait' : 'landscape') === value)),
      );
    vi.stubGlobal('window', { innerWidth: width, innerHeight: height });
    const moves = besidePicture(box);
    vi.unstubAllGlobals();
    expect(moves).toBe(beside);
    expect(box >= 760 && holds(BESIDE.slice('@media '.length, BESIDE.indexOf(' @container')))).toBe(beside);
    if (box === width) expect(holds(UPRIGHT)).toBe(!beside);
    // Each design says it in the same words.
    for (const design of ['.pg-stage .pg-stage-art', '.pg-step', '.pg-scan', '.pg-cutouts .pg-stage-art', '.pg-drops', '.pg-spots', '.pg-place', '.pg-ring-room', '.pg-shot']) expect(rules.some((r) => r.inside === BESIDE && r.on === design), design).toBe(true);
  });

  it('the nine of Q13-b to Q13-d never hold a screen taller than the window', () => {
    const own = '.pg-moving:is(.pg-xray, .pg-cutouts, .pg-liquid, .pg-pull, .pg-flyover, .pg-gallery, .pg-dots, .pg-showroom, .pg-drive)';
    // It outweighs the least that Comic has, whatever the order of the files.
    const least = rules.filter((r) => r.what.includes('--pg-least:') && r.on !== '.pg-moving');
    expect(least.map((r) => `${r.inside} ${r.on}`.trim())).toEqual([own]);
    expect(Number(/--pg-least: (\d+)px/.exec(least[0].what)?.[1])).toBeLessThanOrEqual(480 - 67);
  });

  it('a part that has been reached is there: only one that waits is unseen, turned or in ink, and what moves it costs a weak phone little', () => {
    const waits = rules.filter((r) => r.on.includes("[data-rise='wait']"));
    expect(waits.map((r) => [r.on, r.what, r.inside])).toEqual([
      [".pg-cutouts [data-rise='wait']", 'translate: 0 -80px; rotate: 5deg;', ''],
      // Dots: the piece is there, seen through the holes of a sheet that fades.
      [".pg-dots [data-rise='wait']", 'opacity: 1; translate: none;', ''],
      [".pg-dots [data-rise='wait']:not(.pg-frames)::after", 'opacity: 1;', ''],
      [".pg-dots .pg-frames[data-rise='wait'] .pg-frame::after", 'opacity: 1;', ''],
      [".pg-flyover [data-rise='wait']", 'translate: 90px -24px; scale: 1.05;', ''],
      [".pg-gallery [data-rise='wait']", 'translate: none; transform: perspective(1100px) rotateY(-50deg);', ''],
      // X-ray and Liquid: the piece is there, under a cover that draws back.
      [".pg-liquid [data-rise='wait']", 'opacity: 1; translate: 0 30px;', ''],
      [".pg-liquid [data-rise='wait']:not(.pg-frames)::after", 'scale: 1 1.4;', ''],
      ["[data-rise='wait']", 'opacity: 0; translate: 0 28px;', ''],
      [".pg-close[data-rise='wait'] .pg-inked", 'clip-path: inset(0 0 100% 0);', ''],
      [".pg-comic [data-rise='wait']", 'translate: none; scale: 1.16; rotate: -2.5deg;', ''],
      // On a computer alone: on a phone it cost a frame in seven.
      [".pg-comic .pg-frames[data-rise='wait'] .pg-frame img", 'filter: grayscale(1) contrast(1.5);', WIDE],
      [".pg-pull [data-rise='wait']", 'translate: none; scale: 1.1;', ''],
      [".pg-pull [data-rise='wait'] .pg-frame img, .pg-pull .pg-close[data-rise='wait'] .pg-fill", 'scale: 1.55;', ''],
      [":is(.pg-showroom, .pg-drive) [data-rise='wait']", 'translate: 0 30px; scale: 0.95;', ''],
      [".pg-xray [data-rise='wait']", 'opacity: 1; translate: none;', ''],
      [".pg-xray [data-rise='wait']:not(.pg-frames)::after", 'scale: 1;', ''],
      [".pg-xray .pg-frames[data-rise='wait'] .pg-frame::after", 'scale: 1;', ''],
    ]);
    // Come in, a piece is drawn as if it had never waited: its other rules say how it gets there, and nothing else.
    const comes = rules.filter((r) => r.on.includes('[data-rise]') && r.inside === '' && !r.on.endsWith('::after'));
    expect(comes.length).toBeGreaterThan(2);
    for (const r of comes) for (const d of r.what.split(';').map((one) => one.trim()).filter(Boolean)) expect(d, r.on).toMatch(/^transition(-delay)?:|^position: relative$/);
    // A cover is drawn back to nothing once its piece has come in, and never takes a press.
    for (const cover of [':is(.pg-xray, .pg-liquid, .pg-dots) [data-rise]:not(.pg-frames)::after', '.pg-xray .pg-frames .pg-frame::after', '.pg-dots .pg-frames .pg-frame::after']) expect(rules.find((r) => r.on === cover)?.what, cover).toContain('pointer-events: none');
    expect(said('.pg-xray [data-rise]:not(.pg-frames)::after', 'scale')).toBe('0 1');
    expect(said('.pg-xray .pg-frames .pg-frame::after', 'scale')).toBe('0 1');
    expect(said('.pg-liquid [data-rise]:not(.pg-frames)::after', 'scale')).toBe('1 0');
    // And there is no other cover than these.
    expect(rules.filter((r) => /::(after|before)$/.test(r.on) && r.on.includes('[data-rise') && r.what.includes('content:')).map((r) => r.on)).toEqual([':is(.pg-xray, .pg-liquid, .pg-dots) [data-rise]:not(.pg-frames)::after']);
    for (const sheet of ['.pg-dots [data-rise]:not(.pg-frames)::after', '.pg-dots .pg-frames .pg-frame::after']) expect(said(sheet, 'opacity'), sheet).toBe('0');
    // Q14-b: a number of the page's own in a transition is worked out in everything inside the piece, at every frame: it halved
    // the frames under the first screen.
    for (const r of rules) for (const [, what] of r.what.matchAll(/(?:^|; ?)transition: ([^;]+)/g)) expect(what, r.on).not.toMatch(/--/);
    expect(css).not.toMatch(/@property|mix-blend-mode/);
  });

  // Q14-b. The visitor with a weak phone, or with no code yet, has the prices one screen down and every drawing's words.
  it('still, unless the page moves: the first screen is one screen tall, and nothing waits, hides or stands half drawn', () => {
    expect(said('.pg-moving .pg-tall', 'height')).toBe('var(--pg-pin)');
    // On a phone a design of Q13-b ends it under its last button, with no empty screen before the next part (Kd, 2026-12-24).
    const ends = rules.filter((r) => r.on.includes(".pg-in:not([data-motion='on']) "));
    expect(ends.map((r) => [r.inside, r.on])).toEqual([
      [`@media screen ${PHONE}`, ".pg-in:not([data-motion='on']) :is(.pg-tall:has(> .pg-stage), .pg-stage)"],
      [`@media screen ${PHONE}`, ".pg-in:not([data-motion='on']) .pg-side"],
    ]);
    expect(ends[0].what).toBe('height: auto;');
    const MOVES = /\[data-motion='on'\]/;
    // Whatever inks a drawing in, or paints a photo by how far it has come in, is behind the page moving; `--ink: 1` is whole.
    // A piece that waits does so only on a page that moves (`useComingIn`).
    const half = rules.filter((r) => /--ink:|will-change/.test(r.what) && !/--ink: 1(?![.\d])/.test(r.what));
    expect(half.filter((r) => !MOVES.test(r.on)).map((r) => [r.on, r.what])).toEqual([]);
    expect(half.length).toBeGreaterThan(2);
    // On a computer the comic page is whole too, from the first moment where the device asks for less motion.
    expect(said("[data-motion='off'] .pg-book", 'transform')).toBe('none');
    expect(said(".pg-moving:not([data-motion='on']) .pg-book", 'transform', '@media (prefers-reduced-motion: reduce)')).toBe('none');
    // Written after the close first view, or that would win.
    const at = (on) => rules.findIndex((r) => r.on === on && r.what.includes('transform'));
    expect(at("[data-motion='off'] .pg-book")).toBeGreaterThan(rules.findIndex((r) => r.on === '.pg-book' && r.inside === WIDE));
  });

  it('while it moves the first screen is held: a tall box, and in it a screen that stays under the bar', () => {
    expect(said('.pg-pin', 'position')).toBe('sticky');
    expect(said('.pg-pin', 'top')).toBe('var(--pg-bar)');
    expect(said("[data-motion='on'] .pg-tall", 'height')).toBe('calc(var(--pg-pin) * var(--pg-screens, 6))');
    // The keyboard sent back to its start stops with the bar over it, as a wheel does.
    expect(said('.pg-moving .pg-tall', 'scroll-margin-top')).toBe('var(--pg-bar)');
  });

  it('a link pressed before the page’s code comes glides, but not for somebody who asked for less motion', () => {
    const website = readFileSync(new URL('../website.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(website).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*html \{\s*scroll-behavior: auto;/);
    expect(website.indexOf('scroll-behavior: auto')).toBeGreaterThan(website.indexOf('scroll-behavior: smooth'));
  });

  it('printed, or in a very low window, nothing is held: the whole page of pictures is there, inked in', () => {
    for (const inside of ['@media print', '@media (max-height: 479px)']) {
      expect(said('.pg-moving .pg-tall', 'height', inside), inside).toBe('auto');
      expect(said('.pg-pin', 'position', inside), inside).toBe('relative');
      // The picture and the words of a design are shares of the same number (`--pg-pin`).
      expect(said('.pg-pin', '--pg-pin', inside), inside).toBe(said('.pg-pin', 'height', inside));
      expect(said('.pg-moving .pg-book', 'transform', inside), inside).toBe('none !important');
      expect(said('.pg-moving .pg-book .pg-panel', '--ink', inside), inside).toBe('1 !important');
    }
    expect(said('.pg-in [data-rise]', 'opacity', '@media print')).toBe('1 !important');
    // Printed while it moves: no drawing cut to its pencil, no photo left in ink.
    expect(said('.pg-moving .pg-inked', 'clip-path', '@media print')).toBe('none !important');
    expect(said('.pg-moving .pg-frame img', 'filter', '@media print')).toBe('none !important');
    // A sheet of paper is as narrow as a small tablet, where these slide sideways: nobody can slide paper.
    for (const row of ['.pg-moving .pg-plans', '.pg-in .pg-team', '.pg-in .pg-frames']) {
      expect(said(row, 'overflow', '@media print'), row).toBe('visible');
      expect(said(row, 'flex-wrap', '@media print'), row).toBe('wrap');
    }
  });

  it('printed, no box is split over two sheets, and the last sheet ends in paper, not in the app’s own black', () => {
    for (const box of ['.pg-moving .pg-plan', '.pg-close', '.pg-in .pg-box']) expect(said(box, 'break-inside', '@media print'), box).toBe('avoid');
    const base = styleSaid(styleRules(readFileSync(new URL('../website.css', import.meta.url), 'utf8').replace(/@layer base \{([\s\S]*)\}\s*$/, '$1')));
    expect(base('body', 'background-color')).toBe('#0A0908');
    expect(base('body', 'background-color', '@media print')).toBe('#fff');
  });

  it('printed before it was scrolled down, no piece of any design is still on its way in, over another', () => {
    // Each design's own start (tilted, shifted, too large) is as strong as the shared rule and comes after it: only `!important` ends it.
    const starts = rules
      .filter((r) => !r.inside.includes('print'))
      .flatMap((r) => r.on.split(', ').map((on) => ({ ...r, on })))
      .filter(({ on }) => on.includes("[data-rise='wait']") && !on.includes('::'))
      .flatMap(({ on, what }) => [...what.matchAll(/(?:^|;)\s*(opacity|transform|translate|scale|rotate):/g)].map(([, name]) => [on.split("[data-rise='wait']")[1].trim(), name]));
    expect(new Set(starts.map(([tail]) => tail))).toEqual(new Set(['', '.pg-frame img', '.pg-fill']));
    for (const [tail, name] of starts) expect(said(`.pg-in [data-rise] ${tail}`.trim(), name, '@media print'), `${tail} ${name}`).toBe(name === 'opacity' ? '1 !important' : 'none !important');
    expect(said('.pg-in [data-rise]', 'transition', '@media print')).toBe('none !important');
    // One the mouse had leaned lies flat, and so, on a screen, does a card whose Join has been opened.
    expect(said('.pg-gallery .pg-plan-open', 'transform')).toBe('none !important');
    expect(said('.pg-gallery [data-leans]', 'transform', '@media print')).toBe('none !important');
    // Liquid's and Dots' moving dots are a canvas, which prints empty: the still ones are printed.
    expect(said(".pg-field[data-flows='yes'] .pg-spots", 'visibility', '@media print')).toBe('visible');
    expect(said('.pg-field canvas', 'display', '@media print')).toBe('none');
    expect(said(".pg-flow[data-flows='yes'] .pg-drops", 'visibility', '@media print')).toBe('visible');
    expect(said('.pg-flow canvas', 'display', '@media print')).toBe('none');
  });
});

// Q14-b, the review: where a new design could move, or stand half drawn, without the tests above seeing it.
describe('a new design keeps the rule too', () => {
  const code = OWN.filter((name) => !name.endsWith('.css')).map((name) => [name, textOf(name)]);

  it('every stylesheet a moving design has is read here, and every one there is is used', () => {
    expect(SHEETS).toContain('websiteMoving.css');
    const page = readFileSync(new URL('GymPublicPage.jsx', HERE), 'utf8') + code.map(([, text]) => text).join('\n');
    const imported = [...page.matchAll(/import '\.\/([\w-]+\.css)'/g)].map(([, name]) => name);
    // `gymPage.css` is every look's, moving or not.
    expect(imported.filter((name) => name !== 'gymPage.css').sort()).toEqual([...SHEETS].sort());
  });

  it('a number the code moves is used only while the page moves, or where the still page has it whole', () => {
    const moved = new Set(code.flatMap(([, text]) => [...text.matchAll(/setProperty\('(--[\w-]+)'/g)].map(([, name]) => name)));
    expect(moved).toEqual(new Set(['--ink', '--sp', '--i']));
    const uses = (words) => [...moved].some((name) => words.includes(`var(${name})`) || words.includes(`var(${name},`));
    const still = rules.filter((r) => !r.on.includes("[data-motion='on']") && uses(r.what));
    expect(still.map((r) => `${r.on} · ${r.what.split(';').map((d) => d.trim()).filter(uses).join('; ')}`)).toEqual([
      // Which of its line a piece is, for its delay: it moves nothing by itself.
      '.pg-cutouts [data-rise] · transition-delay: calc(var(--i, 0) * 90ms)',
      '.pg-dots [data-rise]:not(.pg-frames)::after · transition-delay: calc(var(--i, 0) * 80ms)',
      '.pg-flyover [data-rise] · transition-delay: calc(var(--i, 0) * 90ms)',
      '.pg-gallery [data-rise] · transition-delay: calc(var(--i, 0) * 90ms)',
      '.pg-liquid [data-rise] · transition-delay: calc(var(--i, 0) * 80ms)',
      '.pg-liquid [data-rise]:not(.pg-frames)::after · transition-delay: calc(var(--i, 0) * 80ms)',
      '[data-rise] · transition-delay: calc(var(--i, 0) * 80ms)',
      // Whole: a panel's `--ink` is 1 but where the page moves.
      '.pg-inked · clip-path: inset(0 0 calc((1 - var(--ink)) * 100%) 0)',
      // The strip's middle.
      '.pg-comic .pg-track · transform: translateX(calc(8cqw - var(--sp, 0.5) * (100% - 84cqw)))',
      '.pg-comic [data-rise] · transition-delay: calc(var(--i, 0) * 70ms)',
      '.pg-pull [data-rise] · transition-delay: calc(var(--i, 0) * 80ms)',
      ':is(.pg-showroom, .pg-drive) [data-rise] · transition-delay: calc(var(--i, 0) * 90ms)',
      '.pg-xray [data-rise]:not(.pg-frames)::after · transition-delay: calc(var(--i, 0) * 90ms)',
    ]);
    expect(said('.pg-comic .pg-panel', '--ink')).toBe('1');
  });

  it('nothing moves by the styles alone, and what draws or runs by itself asks first whether the page moves (`useMoves`)', () => {
    expect(rules.filter((r) => /(?:^|[;\s])animation(-[a-z]+)?:/.test(r.what) && !r.on.includes("[data-motion='on']")).map((r) => r.on)).toEqual([]);
    const byItself = /<(canvas|video)\b|requestAnimationFrame|setInterval|setTimeout|\.animate\(|new Animation\(/;
    // The dots are drawn by `websiteGraphics.js`, for Liquid's flow and Dots' field alone; and each of those is started by the box the two
    // share, which asks before it starts one (and has no canvas until then: `websiteStyles`).
    // Showroom's and Drive's place runs in `websiteWorldRun.js`, which the box round the page alone fetches, once it has asked.
    const ASKED_FOR = ['websiteDrawn.js', 'websiteGraphics.js', 'websiteWorldDraw.js', 'websiteWorldRun.js'];
    expect(code.filter(([name, text]) => byItself.test(text) && !text.includes('useMoves(') && !ASKED_FOR.includes(name)).map(([name]) => name)).toEqual([]);
    const calls = (what, own) => code.filter(([name, text]) => name !== own && text.includes(what)).map(([name]) => name);
    expect(calls('runDots(', 'websiteGraphics.js')).toEqual(['websiteField.js', 'websiteFlow.js']);
    expect(calls('startFlow', 'websiteFlow.js')).toEqual(['websiteLiquid.jsx']);
    expect(calls('startField', 'websiteField.js')).toEqual(['websiteDots.jsx']);
    expect(textOf('websiteLiquid.jsx')).toMatch(/<LiveDots [^\n]*start=\{startFlow\}/);
    expect(textOf('websiteLiquid.jsx').split('startFlow')).toHaveLength(3);
    expect(textOf('websiteDots.jsx')).toMatch(/const start = useCallback\([^\n]*startField\([\s\S]*<LiveDots [^\n]*start=\{start\}/);
    expect(textOf('websiteDots.jsx').split('startField')).toHaveLength(3);
    expect(calls('websiteWorldRun\'', 'websiteWorldRun.js')).toEqual(['websiteWorld.jsx']);
    expect(calls('startWorld', 'websiteWorldDraw.js')).toEqual(['websiteWorldRun.js']);
    expect(textOf('websiteWorld.jsx')).toMatch(/if \(!on\) return undefined;[\s\S]*import\('\.\/websiteWorldRun'\)/);
    expect(textOf('websiteWorld.jsx').split('websiteWorldRun')).toHaveLength(2);
    expect(textOf('websiteCanvas.jsx')).toMatch(/if \(!on \|\|[^\n]*return undefined;[\s\S]*const going = start\(/);
  });
});

// ── The first view, worked out twice: by the styles before the page's code has come, and by the code. ──

/** A length or a number of the styles, for a window `w` wide whose held screen is `pin` tall. */
const measure = (words, names, w, pin) => styleSum(words, { ...names, '--pg-pin': `${String(pin)}px` }, { w, h: pin });

/** The comic page as the styles lay it out: its place in the held screen, and each picture's in it. */
function laidOut(w, pin) {
  const inside = w >= 760 ? WIDE : '';
  const px = (name) => parseFloat(said('.pg-book', name, inside));
  const parts = (name) =>
    [...said('.pg-book', name, inside).replace(/repeat\((\d+), (minmax\([^)]*\))\)/g, (_, n, one) => `${one} `.repeat(Number(n))).matchAll(/([\d.]+)fr/g)].map(([, n]) => Number(n));
  const areas = [...said('.pg-book', 'grid-template-areas', inside).matchAll(/'([^']+)'/g)].map(([, row]) => row.split(' '));
  const [top, bottom, gap] = [px('top'), px('bottom'), px('gap')];
  const width = w >= 760 ? measure(said('.pg-book', '--cw', WIDE), {}, w, pin) : w - 24;
  const share = (list, room) => {
    const each = (room - (list.length - 1) * gap) / list.reduce((all, n) => all + n, 0);
    let at = 0;
    return list.map((n) => {
      const box = [at, at + n * each];
      at += n * each + gap;
      return box;
    });
  };
  const columns = share(parts('grid-template-columns'), width);
  const rows = share(parts('grid-template-rows'), pin - top - bottom);
  const panels = ['a', 'b', 'c', 'd', 'e'].map((key) => {
    const row = areas.findIndex((r) => r.includes(key));
    const [left, right] = [columns[areas[row].indexOf(key)][0], columns[areas[row].lastIndexOf(key)][1]];
    const ink = { value: '' };
    return { key, ink, offsetLeft: left, offsetTop: rows[row][0], offsetWidth: right - left, offsetHeight: rows[row][1] - rows[row][0],
      style: { setProperty: (_, v) => (ink.value = v), removeProperty: () => (ink.value = '') } };
  });
  const book = {
    style: { transform: 'untouched' },
    offsetLeft: (w - width) / 2,
    offsetTop: top,
    parentElement: { clientWidth: w, clientHeight: pin },
    querySelectorAll: () => panels,
    querySelector: (on) => panels.find((p) => on.includes(`"${p.key}"`)) ?? null,
  };
  return { book, panels };
}
const read = (transform) => {
  const [, x, y, s] = /^translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)$/.exec(transform);
  return { x: Number(x), y: Number(y), s: Number(s) };
};
const SIZES = [
  [760, 700],
  [820, 1113],
  [1024, 701],
  [1351, 701],
  [1366, 400],
  [1920, 1013],
  [2560, 1373],
];

describe('the view through the comic page', () => {
  it.each(SIZES)('a window %i wide, %i tall under the bar: the page’s code starts exactly where the styles had drawn it', (w, pin) => {
    const { book } = laidOut(w, pin);
    // A little scrolled, still on the first picture: its place worked out by the code.
    paintBook(book, 0.02, true);
    const code = read(book.style.transform);
    const names = Object.fromEntries(['--cw', '--aw', '--ah', '--s'].map((name) => [name, said('.pg-book', name, WIDE)]));
    const [, x, y, s] = /^translate\((calc\(.+\)), (calc\(.+\))\) scale\((.+)\)$/.exec(said('.pg-book', 'transform', WIDE));
    expect(measure(x, names, w, pin)).toBeCloseTo(code.x, 0);
    expect(measure(y, names, w, pin)).toBeCloseTo(code.y, 0);
    expect(measure(s, names, w, pin)).toBeCloseTo(code.s, 2);
  });

  it('on a phone both start on the whole page', () => {
    const { book } = laidOut(390, 700);
    paintBook(book, 0.02, true);
    expect(read(book.style.transform)).toEqual({ x: 0, y: 0, s: 1 });
    expect(said('.pg-book', 'transform')).toBeUndefined();
  });

  it('not scrolled, the page is left as the styles have it', () => {
    const { book, panels } = laidOut(1351, 701);
    paintBook(book, 0, false);
    expect(book.style.transform).toBe('');
    expect(panels.map((p) => p.ink.value)).toEqual(['', '', '', '', '']);
  });

  it.each([
    ['a computer', 1351, 701, ['a', 'b', 'c', 'd', 'e']],
    ['a phone', 390, 700, [null, 'b', 'c', 'd', 'e']],
  ])('on %s it stops on each picture in turn, in the middle of the screen and inked in, those after it still in pencil', (_, w, pin, stops) => {
    stops.forEach((key, i) => {
      if (i === 0) return;
      const { book, panels } = laidOut(w, pin);
      paintBook(book, i / 5, true);
      const { x, y, s } = read(book.style.transform);
      const panel = panels.find((p) => p.key === key);
      expect(book.offsetLeft + x + (panel.offsetLeft + panel.offsetWidth / 2) * s, key).toBeCloseTo(w / 2, 0);
      expect(book.offsetTop + y + (panel.offsetTop + panel.offsetHeight / 2) * s, key).toBeCloseTo(pin / 2, 0);
      expect(panel.offsetWidth * s, key).toBeLessThanOrEqual(w);
      expect(panels.map((p) => Number(p.ink.value)), key).toEqual(panels.map((_p, j) => (j <= i ? 1 : 0)));
    });
  });

  it('at its end the whole page is there, every picture inked in', () => {
    for (const [w, pin] of [...SIZES, [390, 700]]) {
      const { book, panels } = laidOut(w, pin);
      paintBook(book, 1, false);
      expect(read(book.style.transform)).toEqual({ x: 0, y: 0, s: 1 });
      expect(panels.map((p) => p.ink.value)).toEqual(['1', '1.000', '1.000', '1.000', '1.000']);
    }
  });
});

// ── Q13-b and Q13-c. X-ray's line, the dots, the place and the ring, said twice as well. ──

describe('the still page stands where the moving one starts', () => {
  it('X-ray’s line starts, and goes as far, as the styles say', () => {
    const line = (on, inside = '') => ['--x0', '--x1'].map((name) => Number(said(on, name, inside)));
    expect(line('.pg-scan')).toEqual(SCANS.phone);
    expect(line('.pg-scan', BESIDE)).toEqual(SCANS.wide);
    expect(line('.pg-band .pg-scan')).toEqual(SCANS.band);
    expect(line('.pg-close .pg-scan')).toEqual(SCANS.close);
    expect(said('.pg-scan', '--k')).toBe('0');
  });

  it.each([
    ['phone', '.pg-drops', '', [[360, 380], [390, 440], [700, 560]]],
    ['wide', '.pg-drops', BESIDE, [[900, 700], [1366, 640], [1920, 940], [2560, 700]]],
    ['rowphone', '.pg-flow-row .pg-drops', '', [[360, 220], [390, 220]]],
    ['row', '.pg-flow-row .pg-drops', WIDE, [[760, 260], [1366, 340]]],
    ['close', '.pg-flow-close .pg-drops', '', [[360, 300], [600, 380]]],
  ])('Liquid’s dots, %s: the still picture lies exactly where the flow draws them', (name, on, inside, boxes) => lie(GRIDS[name], name, on, inside, boxes));

  it.each([
    ['phone', '.pg-spots', '', [[360, 380], [390, 440], [700, 560]]],
    ['wide', '.pg-spots', BESIDE, [[900, 700], [1366, 640], [1920, 940], [2560, 700]]],
    ['rowphone', '.pg-field-row .pg-spots', '', [[360, 220], [390, 220]]],
    ['row', '.pg-field-row .pg-spots', WIDE, [[760, 260], [1366, 340]]],
    ['close', '.pg-field-close .pg-spots', '', [[360, 300], [600, 380]]],
  ])('Dots’ dots, %s: the still picture lies exactly where they move', (name, on, inside, boxes) => lie(FIELDS[name], name, on, inside, boxes));

  it('on a computer the dots of the band and of the last picture are in the middle of their box again', () => {
    expect(said(':is(.pg-field-row, .pg-field-close) .pg-spots', 'left', BESIDE)).toBe(said('.pg-spots', 'left'));
  });

  /** A picture of dots lies where `gridAt` has the same dots. */
  function lie(grid, name, on, inside, boxes) {
    for (const [w, h] of boxes) {
      const { cell, left, top } = gridAt(grid, w, h);
      const names = Object.fromEntries(['--cell', '--cols', '--rows', '--foot'].map((one) => [one, said(on, one, inside)]).filter(([, value]) => value !== undefined));
      const at = (what) => measure(said(on, what, inside) ?? said(on, what) ?? said('.pg-spots', what), names, w, h);
      const where = `${name} in ${w} by ${h}`;
      expect(at('left'), where).toBeCloseTo(left, 0);
      expect(at('top'), where).toBeCloseTo(top, 0);
      expect(at('width'), where).toBeCloseTo(grid.w * cell, 0);
      expect(at('height'), where).toBeCloseTo(grid.h * cell, 0);
    }
  }

  // Flyover: the place, as big as the view comes close to, is drawn smaller until then, by the styles and then by the page's code.
  it.each([
    ['a phone', 390, 440, '', FLIGHT.phone],
    ['a computer', 1366, 640, BESIDE, FLIGHT.wide],
  ])('Flyover’s place on %s: whole at first, where the page’s code has it, and in sight at every stop', (_, w, h, inside, { big, across, down }) => {
    const numbers = Object.fromEntries(['--big', '--across', '--down'].map((name) => [name, Number(said('.pg-place', name, inside))]));
    expect(numbers).toEqual({ '--big': big, '--across': across, '--down': down });
    const fit = measure(said('.pg-place', '--fit', inside), {}, w, h);
    const [W, H] = [fit * big, (fit * big * 9) / 16];
    const stillAt = /^translate\((calc\(.+\)), (calc\(.+\))\) scale\((.+)\)$/.exec(said('.pg-place', 'transform'));
    const own = Object.fromEntries(Object.entries(numbers).map(([name, value]) => [name, String(value)]));
    const [x, y, s] = [styleSum(stillAt[1], own, { w, h, whole: W }), styleSum(stillAt[2], own, { w, h, whole: H }), styleSum(stillAt[3], own)];
    // The first screen of a page that has been scrolled by next to nothing.
    vi.stubGlobal('window', { innerWidth: w, innerHeight: h });
    const place = { style: {} };
    const box = { clientWidth: w, querySelector: () => place };
    const painted = (p, n) => {
      paintFlight(box, p, n);
      const [, ax, sx, ay, sy, size] = /^translate\(calc\(([\d.]+)cqw - ([\d.]+)%\), calc\(([\d.]+)cqh - ([\d.]+)%\)\) scale\(([\d.]+)\)$/.exec(place.style.transform);
      return { x: (ax * w - sx * W) / 100, y: (ay * h - sy * H) / 100, s: Number(size) };
    };
    const first = painted(0.0001, 4);
    expect(first.x).toBeCloseTo(x, 0);
    expect(first.y).toBeCloseTo(y, 0);
    expect(first.s).toBeCloseTo(s, 2);
    // All of it is in the box: nothing over its top or its foot, or past the side away from the words.
    expect(x + W * s).toBeLessThanOrEqual(w + 1);
    expect(y).toBeGreaterThanOrEqual(-1);
    expect(y + H * s).toBeLessThanOrEqual(h + 1);
    // At each stop the view is close, and what is looked at is where the styles say, over the place itself.
    for (const n of [1, 2, 3, 4]) {
      for (let j = 1; j <= n; j += 1) {
        const at = painted(j / n, n);
        const [fx, fy] = lookedAt(j, n);
        expect(at.s).toBe(1);
        expect(at.x + fx * W, `${String(j)} of ${String(n)}`).toBeCloseTo((across * w) / 100, 0);
        expect(at.y + fy * H, `${String(j)} of ${String(n)}`).toBeCloseTo((down * h) / 100, 0);
      }
    }
    vi.unstubAllGlobals();
  });

  it('3D gallery: a finger up or down scrolls the page and two zoom it, in Your website too; a photo still to come has its place, in the line colour', () => {
    for (const on of [".pg-gallery[data-motion='on'] .pg-stage-art", ".pg-gallery[data-motion='on'] [data-part='top'][data-covered] > button"]) expect(said(on, 'touch-action'), on).toBe('pan-y pinch-zoom');
    expect(said('.pg-card[data-photo] .pg-fill', 'background')).toBe('var(--pg-line)');
  });

  it('3D gallery’s ring starts as the styles have it, every card as bright as the page came with', () => {
    const fills = Array.from({ length: 10 }, () => ({ style: {} }));
    // The third card's photo has not come yet: the card has nothing on it, and the others keep their own places' light.
    const ring = { style: {}, children: fills.map((fill, i) => ({ querySelector: () => (i === 2 ? null : fill) })) };
    const box = { querySelector: () => ring, querySelectorAll: () => [] };
    paintRing(box, 0, 4, 0);
    expect(fills.map((el) => el.style.opacity)).toEqual(fills.map((_, i) => (i === 2 ? undefined : litAt(i * APART).toFixed(2))));
    expect(ring.style.transform.replace('0.00deg', '0deg')).toBe(said('.pg-ring', 'transform'));
    paintRing(box, null, 4, 0);
    expect([ring.style.transform ?? '', ...fills.map((el) => el.style.opacity ?? '')]).toEqual(Array(11).fill(''));
    // The cards stand as far apart as the code turns them.
    expect(said('.pg-ring .pg-card', 'transform')).toBe('rotateY(calc(var(--n) * 36deg)) translateZ(var(--far))');
  });
});
