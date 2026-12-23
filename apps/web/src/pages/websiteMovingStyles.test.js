// The styles of a moving design (ROADMAP Stage 2 item 29, Q13), read as text: no other test can see a price that the styles
// hide, a part that never comes in, or a first picture that jumps when the page's code arrives.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { paintBook } from './websiteComicBook';

const css = readFileSync(new URL('./websiteMoving.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Every rule: what it is on, what it says, and the @media, @container or @supports it is in ('' for none). */
const rules = [];
for (let at = 0, inside = '', start = 0; at < css.length; at += 1) {
  if (css[at] === '}') {
    inside = '';
    start = at + 1;
  } else if (css[at] === '{') {
    const on = css.slice(start, at).trim().replace(/\s+/g, ' ');
    if (/^@(media|container|supports)/.test(on)) inside = on;
    else {
      const end = css.indexOf('}', at);
      rules.push({ inside, on, what: css.slice(at + 1, end).trim().replace(/\s+/g, ' ') });
      at = end;
    }
    start = at + 1;
  }
}
const WIDE = '@container (min-width: 760px)';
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
    ]);
  });

  it('a part that has been reached is there: only one that waits is unseen, turned or in ink, and what moves it costs a weak phone little', () => {
    const waits = rules.filter((r) => r.on.includes("[data-rise='wait']"));
    expect(waits.map((r) => [r.on, r.what, r.inside])).toEqual([
      ["[data-rise='wait']", 'opacity: 0; translate: 0 28px;', ''],
      [".pg-close[data-rise='wait'] .pg-inked", 'clip-path: inset(0 0 100% 0);', ''],
      [".pg-comic [data-rise='wait']", 'translate: none; scale: 1.16; rotate: -2.5deg;', ''],
      // On a computer alone: on a phone it cost a frame in seven.
      [".pg-comic .pg-frames[data-rise='wait'] .pg-frame img", 'filter: grayscale(1) contrast(1.5);', WIDE],
    ]);
    // Come in, a piece is drawn as if it had never waited: its other rules say how it gets there, and nothing else.
    const comes = rules.filter((r) => r.on.includes('[data-rise]') && r.inside === '');
    expect(comes.length).toBeGreaterThan(2);
    for (const r of comes) for (const d of r.what.split(';').map((one) => one.trim()).filter(Boolean)) expect(d, r.on).toMatch(/^transition(-delay)?:/);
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
    expect(said("[data-motion='on'] .pg-tall", 'height')).toBe('calc(var(--pg-pin) * 6)');
    // The keyboard sent back to its start stops with the bar over it, as a wheel does.
    expect(said('.pg-moving .pg-tall', 'scroll-margin-top')).toBe('var(--pg-bar)');
  });

  it('printed, or in a very low window, nothing is held: the whole page of pictures is there, inked in', () => {
    for (const inside of ['@media print', '@media (max-height: 479px)']) {
      expect(said('.pg-moving .pg-tall', 'height', inside), inside).toBe('auto');
      expect(said('.pg-pin', 'position', inside), inside).toBe('relative');
      expect(said('.pg-moving .pg-book', 'transform', inside), inside).toBe('none !important');
      expect(said('.pg-moving .pg-book .pg-panel', '--ink', inside), inside).toBe('1 !important');
    }
    expect(said('.pg-in [data-rise]', 'opacity', '@media print')).toBe('1');
    // A sheet of paper is as narrow as a small tablet, where these slide sideways: nobody can slide paper.
    for (const row of ['.pg-moving .pg-plans', '.pg-moving .pg-team']) {
      expect(said(row, 'overflow', '@media print'), row).toBe('visible');
      expect(said(row, 'flex-wrap', '@media print'), row).toBe('wrap');
    }
  });
});

// ── The first view, worked out twice: by the styles before the page's code has come, and by the code. ──

/** A length or a number of the styles, for a window `w` wide whose held screen is `pin` tall. */
function measure(words, names, w, pin) {
  let text = words;
  while (/var\(/.test(text)) text = text.replace(/var\((--[a-z-]+)\)/g, (_, name) => `(${name === '--pg-pin' ? String(pin) : names[name]})`);
  const bits = text.match(/[\d.]+(?:px|cqw)?|[a-z]+[\d]*|[-+*/(),]/g);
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
