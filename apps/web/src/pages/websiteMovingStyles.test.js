// The styles of a moving design (ROADMAP Stage 2 item 29, Q13), read as text: no other test can see a price that the styles
// hide, a part that never comes in, or a first picture that jumps when the page's code arrives.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { paintBook } from './websiteComicBook';
import { GRIDS, gridAt } from './websiteFlow';
import { SCANS, UPRIGHT, besidePicture } from './websiteStagePaint';

const HERE = new URL('.', import.meta.url);
const textOf = (name) => readFileSync(new URL(name, HERE), 'utf8').replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
/** The moving designs' own files, by their name (`website…`): a new design's are among them the day they are made. */
const OWN = readdirSync(HERE).filter((name) => /^website.*\.(css|jsx?)$/.test(name) && !/\.test\.|TestPage/.test(name));
const SHEETS = OWN.filter((name) => name.endsWith('.css'));
const css = SHEETS.map(textOf).join('\n');
/** Every rule: what it is on, what it says, and the @media, @container or @supports it is in ('' for none). */
const rules = [];
for (let at = 0, inside = [], start = 0; at < css.length; at += 1) {
  if (css[at] === '}') {
    inside = inside.slice(0, -1);
    start = at + 1;
  } else if (css[at] === '{') {
    const on = css.slice(start, at).trim().replace(/\s+/g, ' ');
    if (/^@(media|container|supports)/.test(on)) inside = [...inside, on];
    else {
      const end = css.indexOf('}', at);
      rules.push({ inside: inside.join(' '), on, what: css.slice(at + 1, end).trim().replace(/\s+/g, ' ') });
      at = end;
    }
    start = at + 1;
  }
}
const WIDE = '@container (min-width: 760px)';
/** Where the first screen of the designs of Q13-b has its words beside its picture. */
const BESIDE = `@media (min-width: 900px), (orientation: landscape) ${WIDE}`;
/** What the styles say of `name` on `on`, the last word of it. */
const said = (on, name, inside = '') =>
  rules
    .filter((r) => r.inside === inside && r.on.split(',').some((one) => one.trim() === on))
    .flatMap((r) => r.what.split(';').map((d) => d.trim()))
    .filter((d) => d.startsWith(`${name}:`))
    .map((d) => d.slice(name.length + 1).trim())
    .at(-1);

describe('nothing a visitor needs is taken off the screen', () => {
  it('what the styles hide is this list and nothing else', () => {
    const hides = /(?:^|;)\s*(?:display: none|visibility: hidden|opacity: 0(?![.\d]))/;
    expect(rules.filter((r) => hides.test(r.what)).map((r) => `${r.inside} ${r.on}`.trim())).toEqual([
      // Paper cutouts: the four drawings that drop onto the board as a visitor scrolls (a page still for good has all six); the fade
      // over its last picture, which is a paper beside the words.
      ".pg-cutouts:not([data-motion='off']) .pg-laid-late",
      '.pg-cutouts .pg-close-words::before',
      // Liquid's still dots, once the same dots flow over them.
      ".pg-flow[data-flows='yes'] .pg-dots",
      // The fifth membership and those after it, until See all is ticked: with no code, on a screen, and never printed.
      "@media screen .pg-moving .pg-open:not(:has(> .pg-more :checked)) > .pg-plans[data-all='no'] > li:nth-child(n + 5)",
      '.pg-moving .pg-more:has(:checked)',
      // The box behind See all, which is the button round it.
      '.pg-moving .pg-more > input',
      // On a phone, where a finger slides the coaches; a tick beside a box of its own; a reason's line, said on the page below.
      '.pg-moving .pg-arrows',
      '.pg-moving .pg-highlight > .pg-ic',
      // A piece still under the window, on a page that moves: the page's code says which (`useComingIn`).
      "[data-rise='wait']",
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
      '@media print :is(.pg-xray, .pg-liquid) [data-rise]::after',
      '@media (max-height: 479px) .pg-stage .pg-stops',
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
    for (const design of ['.pg-stage .pg-stage-art', '.pg-step', '.pg-scan', '.pg-cutouts .pg-stage-art', '.pg-dots']) expect(rules.some((r) => r.inside === BESIDE && r.on === design), design).toBe(true);
  });

  it('the four of Q13-b never hold a screen taller than the window', () => {
    const own = '.pg-moving:is(.pg-xray, .pg-cutouts, .pg-liquid, .pg-pull)';
    // It outweighs the least that Comic has, whatever the order of the files.
    const least = rules.filter((r) => r.what.includes('--pg-least:') && r.on !== '.pg-moving');
    expect(least.map((r) => `${r.inside} ${r.on}`.trim())).toEqual([own]);
    expect(Number(/--pg-least: (\d+)px/.exec(least[0].what)?.[1])).toBeLessThanOrEqual(480 - 67);
  });

  it('a part that has been reached is there: only one that waits is unseen, turned or in ink, and what moves it costs a weak phone little', () => {
    const waits = rules.filter((r) => r.on.includes("[data-rise='wait']"));
    expect(waits.map((r) => [r.on, r.what, r.inside])).toEqual([
      [".pg-cutouts [data-rise='wait']", 'translate: 0 -80px; rotate: 5deg;', ''],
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
      [".pg-xray [data-rise='wait']", 'opacity: 1; translate: none;', ''],
      [".pg-xray [data-rise='wait']:not(.pg-frames)::after", 'scale: 1;', ''],
      [".pg-xray .pg-frames[data-rise='wait'] .pg-frame::after", 'scale: 1;', ''],
    ]);
    // Come in, a piece is drawn as if it had never waited: its other rules say how it gets there, and nothing else.
    const comes = rules.filter((r) => r.on.includes('[data-rise]') && r.inside === '' && !r.on.endsWith('::after'));
    expect(comes.length).toBeGreaterThan(2);
    for (const r of comes) for (const d of r.what.split(';').map((one) => one.trim()).filter(Boolean)) expect(d, r.on).toMatch(/^transition(-delay)?:|^position: relative$/);
    // A cover is drawn back to nothing once its piece has come in, and never takes a press.
    for (const cover of [':is(.pg-xray, .pg-liquid) [data-rise]:not(.pg-frames)::after', '.pg-xray .pg-frames .pg-frame::after']) expect(rules.find((r) => r.on === cover)?.what, cover).toContain('pointer-events: none');
    expect(said('.pg-xray [data-rise]:not(.pg-frames)::after', 'scale')).toBe('0 1');
    expect(said('.pg-xray .pg-frames .pg-frame::after', 'scale')).toBe('0 1');
    expect(said('.pg-liquid [data-rise]:not(.pg-frames)::after', 'scale')).toBe('1 0');
    // And there is no other cover than these.
    expect(rules.filter((r) => /::(after|before)$/.test(r.on) && r.on.includes('[data-rise') && r.what.includes('content:')).map((r) => r.on)).toEqual([':is(.pg-xray, .pg-liquid) [data-rise]:not(.pg-frames)::after']);
    // Q14-b: a number of the page's own in a transition is worked out in everything inside the piece, at every frame: it halved
    // the frames under the first screen.
    for (const r of rules) for (const [, what] of r.what.matchAll(/(?:^|; ?)transition: ([^;]+)/g)) expect(what, r.on).not.toMatch(/--/);
    expect(css).not.toMatch(/@property|mix-blend-mode/);
  });

  // Q14-b. The visitor with a weak phone, or with no code yet, has the prices one screen down and every drawing's words.
  it('still, unless the page moves: the first screen is one screen tall, and nothing waits, hides or stands half drawn', () => {
    expect(said('.pg-moving .pg-tall', 'height')).toBe('var(--pg-pin)');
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
      expect(said('.pg-moving .pg-book', 'transform', inside), inside).toBe('none !important');
      expect(said('.pg-moving .pg-book .pg-panel', '--ink', inside), inside).toBe('1 !important');
    }
    expect(said('.pg-in [data-rise]', 'opacity', '@media print')).toBe('1');
    // Printed while it moves: no drawing cut to its pencil, no photo left in ink.
    expect(said('.pg-moving .pg-inked', 'clip-path', '@media print')).toBe('none !important');
    expect(said('.pg-moving .pg-frame img', 'filter', '@media print')).toBe('none !important');
    // A sheet of paper is as narrow as a small tablet, where these slide sideways: nobody can slide paper.
    for (const row of ['.pg-moving .pg-plans', '.pg-moving .pg-team']) {
      expect(said(row, 'overflow', '@media print'), row).toBe('visible');
      expect(said(row, 'flex-wrap', '@media print'), row).toBe('wrap');
    }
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
    const uses = rules.filter((r) => !r.on.includes("[data-motion='on']") && [...moved].some((name) => r.what.includes(`var(${name}`)));
    expect(uses.map((r) => `${r.on} · ${r.what.split(';').map((d) => d.trim()).filter((d) => [...moved].some((name) => d.includes(`var(${name}`))).join('; ')}`)).toEqual([
      // Which of its line a piece is, for its delay: it moves nothing by itself.
      '.pg-cutouts [data-rise] · transition-delay: calc(var(--i, 0) * 90ms)',
      '.pg-liquid [data-rise] · transition-delay: calc(var(--i, 0) * 80ms)',
      '.pg-liquid [data-rise]:not(.pg-frames)::after · transition-delay: calc(var(--i, 0) * 80ms)',
      '[data-rise] · transition-delay: calc(var(--i, 0) * 80ms)',
      // Whole: a panel's `--ink` is 1 but where the page moves.
      '.pg-inked · clip-path: inset(0 0 calc((1 - var(--ink)) * 100%) 0)',
      // The strip's middle.
      '.pg-comic .pg-track · transform: translateX(calc(8cqw - var(--sp, 0.5) * (100% - 84cqw)))',
      '.pg-comic [data-rise] · transition-delay: calc(var(--i, 0) * 70ms)',
      '.pg-pull [data-rise] · transition-delay: calc(var(--i, 0) * 80ms)',
      '.pg-xray [data-rise]:not(.pg-frames)::after · transition-delay: calc(var(--i, 0) * 90ms)',
    ]);
    expect(said('.pg-comic .pg-panel', '--ink')).toBe('1');
  });

  it('nothing moves by the styles alone, and what draws or runs by itself asks first whether the page moves (`useMoves`)', () => {
    expect(rules.filter((r) => /(?:^|[;\s])animation(-[a-z]+)?:/.test(r.what) && !r.on.includes("[data-motion='on']")).map((r) => r.on)).toEqual([]);
    const byItself = /<(canvas|video)\b|requestAnimationFrame|setInterval|setTimeout|\.animate\(|new Animation\(/;
    // Liquid's flow is run by `websiteLiquid.jsx` alone, which asks before it starts one (and has no canvas until then: `websiteStyles`).
    const ASKED_FOR = { 'websiteDrawn.js': null, 'websiteFlow.js': 'websiteLiquid.jsx' };
    expect(code.filter(([name, text]) => byItself.test(text) && !text.includes('useMoves(') && !(name in ASKED_FOR)).map(([name]) => name)).toEqual([]);
    expect(code.filter(([name, text]) => name !== 'websiteFlow.js' && text.includes('startFlow(')).map(([name]) => name)).toEqual([ASKED_FOR['websiteFlow.js']]);
    expect(textOf('websiteLiquid.jsx')).toMatch(/if \(!on \|\|[^\n]*return undefined;[\s\S]*startFlow\(/);
  });
});

// ── The first view, worked out twice: by the styles before the page's code has come, and by the code. ──

/** A length or a number of the styles, for a window `w` wide whose held screen is `pin` tall. */
function measure(words, names, w, pin) {
  let text = words;
  while (/var\(/.test(text)) text = text.replace(/var\((--[a-z-]+)\)/g, (_, name) => `(${name === '--pg-pin' ? String(pin) : names[name]})`);
  const bits = text.match(/[\d.]+(?:px|cqw|cqh)?|[a-z]+[\d]*|[-+*/(),]/g);
  let i = 0;
  const FNS = { calc: (a) => a, min: Math.min, max: Math.max, tan: Math.tan, atan2: Math.atan2 };
  const one = () => {
    const bit = bits[i++];
    if (bit === '-') return -one();
    if (bit === '(' || bit in FNS) {
      if (bit !== '(') i += 1;
      const list = [sum()];
      while (bits[i] === ',') {
        i += 1;
        list.push(sum());
      }
      i += 1;
      return bit === '(' ? list[0] : FNS[bit](...list);
    }
    if (bit.endsWith('cqh')) return (parseFloat(bit) * pin) / 100;
    return bit.endsWith('cqw') ? (parseFloat(bit) * w) / 100 : parseFloat(bit);
  };
  const product = () => {
    let all = one();
    while (bits[i] === '*' || bits[i] === '/') all = bits[i++] === '*' ? all * one() : all / one();
    return all;
  };
  function sum() {
    let all = product();
    while (bits[i] === '+' || bits[i] === '-') all = bits[i++] === '+' ? all + product() : all - product();
    return all;
  }
  return sum();
}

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

// ── Q13-b. X-ray's line and Liquid's dots, said twice as well. ──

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
    ['phone', '.pg-dots', '', [[360, 380], [390, 440], [700, 560]]],
    ['wide', '.pg-dots', BESIDE, [[900, 700], [1366, 640], [1920, 940], [2560, 700]]],
    ['rowphone', '.pg-flow-row .pg-dots', '', [[360, 220], [390, 220]]],
    ['row', '.pg-flow-row .pg-dots', WIDE, [[760, 260], [1366, 340]]],
    ['close', '.pg-flow-close .pg-dots', '', [[360, 300], [600, 380]]],
  ])('Liquid’s dots, %s: the still picture lies exactly where the flow draws them', (name, on, inside, boxes) => {
    for (const [w, h] of boxes) {
      const grid = GRIDS[name];
      const { cell, left, top } = gridAt(grid, w, h);
      const at = (what) => measure(said(on, what, inside), { '--cell': said(on, '--cell', inside) }, w, h);
      const where = `${name} in ${w} by ${h}`;
      expect(at('left'), where).toBeCloseTo(left, 0);
      expect(at('top'), where).toBeCloseTo(top, 0);
      expect(at('width'), where).toBeCloseTo(grid.w * cell, 0);
      expect(at('height'), where).toBeCloseTo(grid.h * cell, 0);
    }
  });
});
