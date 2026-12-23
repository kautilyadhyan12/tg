import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coachShape, photoRow, shapeOf } from './websiteFrames';
import { photoSide, slidesOnPhone } from './websiteLayout';
import { styleRules, styleSaid, styleSum } from './websiteTestPage';

// Kd, at Q13-a's click-through: "when uploading a photo it gets cuted in the website and looks bad only half pic is shown like
// some hand is cuted face cuted"; and at Q13-b's: "some pic big some small". Every shape a phone, a camera or a poster gives, alone and
// in every two and three, laid out by the styles' own sums.
const SHAPES = { story: 9 / 16, screenshot: 0.46, poster: 1414 / 2000, portrait: 3 / 4, square: 1, camera: 4 / 3, wide: 3 / 2, film: 16 / 9, panorama: 3 };
const names = Object.keys(SHAPES);
const sets = [...names.map((a) => [a]), ...names.flatMap((a) => names.map((b) => [a, b])), ...names.flatMap((a) => names.flatMap((b) => names.map((c) => [a, b, c])))];
const shapesOf = (set) => set.map((name) => SHAPES[name]);
const sum = (list) => list.reduce((all, one) => all + one, 0);
const spread = (list) => Math.max(...list) - Math.min(...list);

const HERE = new URL('.', import.meta.url);
const rules = styleRules(['gymPage.css', ...readdirSync(HERE).filter((name) => /^website.*\.css$/.test(name))].map((name) => readFileSync(new URL(name, HERE), 'utf8')).join('\n'));
const said = styleSaid(rules);
const WIDE = '@container (min-width: 760px)';
const WIDER = '@container (min-width: 1000px)';
const PHONE = '@container (max-width: 759.98px)';
/** The page's own spaces, as the styles have them on a phone or a computer; `--pg-edge` is Paper cutouts' white paper round a photo. */
const spaces = (wide, edge = 0) => ({
  ...Object.fromEntries(['--pg-gut', '--pg-card', '--pg-tallest'].map((name) => [name, (wide ? said('.pg-in', name, WIDE) : undefined) ?? said('.pg-in', name)])),
  '--pg-edge': `${String(edge)}px`,
});
/** `flex: grow shrink basis`, or `flex-basis`, of a rule. */
const flexOf = (on, inside = '') => {
  const words = said(on, 'flex', inside) ?? `0 0 ${said(on, 'flex-basis', inside)}`;
  const parts = [''];
  let deep = 0;
  for (const letter of words) {
    if (letter === '(') deep += 1;
    if (letter === ')') deep -= 1;
    if (letter === ' ' && deep === 0) parts.push('');
    else parts[parts.length - 1] += letter;
  }
  return parts;
};
/** The boxes of a row `room` wide, as a browser shares it out: each one's width, and the height of the photo in it. */
function boxes(shapes, room, [grow, , basis], given, more = () => ({})) {
  const card = parseFloat(given['--pg-card']);
  const edge = parseFloat(given['--pg-edge']);
  const each = shapes.map((r) => {
    const vars = { ...given, '--r': r, ...more(r) };
    return { r, grow: styleSum(grow, vars, { whole: room }), basis: styleSum(basis, vars, { whole: room }) };
  });
  const left = room - (shapes.length - 1) * card - sum(each.map((one) => one.basis));
  // Shares of less than one in all leave some of the row empty.
  const share = left > 0 ? left / Math.max(1, sum(each.map((one) => one.grow))) : 0;
  return each.map(({ r, grow: g, basis: b }) => ({ w: b + share * g, h: (b + share * g - edge) / r }));
}
const across = (list, gap) => sum(list.map((box) => box.w)) + (list.length - 1) * gap;

describe('a business’s photos are drawn whole, and those on a row at one height', () => {
  it('knows every set of one, two and three', () => expect(sets.length).toBe(9 + 81 + 729));

  it.each([
    [354, 'a phone', false, 0],
    [842, 'Your website on a laptop', true, 0],
    [1180, 'a computer', true, 0],
    [1180, 'Paper cutouts, each on its paper', true, 20],
  ])('%s px wide, %s: a row’s photos are of one height and reach both its ends', (room, _, wide, edge) => {
    const given = spaces(wide, edge);
    for (const set of sets) {
      const drawn = boxes(shapesOf(set), room, flexOf('.pg-frames > *'), given);
      expect(spread(drawn.map((box) => box.h)), set.join()).toBeLessThan(0.01);
      expect(across(drawn, parseFloat(given['--pg-card'])), set.join()).toBeCloseTo(room, 3);
    }
  });

  it('on a phone a row that slides is of one height too, and shows the next photo’s edge', () => {
    for (const edge of [0, 20]) {
      const given = spaces(false, edge);
      for (const set of sets.filter((one) => slidesOnPhone(shapesOf(one)))) {
        const drawn = boxes(shapesOf(set), 354, flexOf(".pg-frames[data-slides='yes'] > *", PHONE), given, () => ({ '--most': Math.max(...shapesOf(set)), '--tall': '9999px' }));
        // Room left over is shared by their shapes: still one height.
        expect(spread(drawn.map((box) => box.h)), set.join()).toBeLessThan(0.01);
        expect(Math.max(...drawn.map((box) => box.w)), set.join()).toBeLessThanOrEqual(354);
      }
    }
  });

  it('beside words they have half the page at the most, and are about as tall wherever they stand', () => {
    for (const room of [842, 1180]) {
      for (const edge of [0, 20]) {
        for (const set of sets.filter((one) => photoSide(shapesOf(one)) === 'beside')) {
          const line = sum(shapesOf(set));
          const given = { ...spaces(true, edge), ...photoRow([], shapesOf(set)) };
          const pics = styleSum(said('.pg-split', '--pics', WIDE), given, { whole: room, h: 768 });
          expect(pics, set.join()).toBeLessThanOrEqual(room / 2);
          const tall = (pics - (set.length - 1) * 16 - set.length * edge) / line;
          expect(tall, set.join()).toBeLessThanOrEqual(440.01);
          expect(tall, set.join()).toBeGreaterThan(room === 1180 ? 225 : 140);
        }
      }
    }
  });

  it('reads a photo’s size, and says when it has none', () => {
    expect(shapeOf({ width: 1414, height: 2000 })).toBeCloseTo(0.707, 3);
    expect(shapeOf({})).toBeNull();
    expect(shapeOf({ width: 0, height: 0 })).toBeNull();
    // Half as tall again as the smallest of them is, and no more: past that it is a blur.
    expect(photoRow([{ width: 1500, height: 1000 }, { width: 200, height: 400 }], [1.5, 0.5])).toEqual({ '--line': 2, '--most': 1.5, '--gaps': 1, '--tall': '600px' });
    expect(photoRow([{}], [4 / 3])['--tall']).toBe('9999px');
  });
});

describe('the coaches’ cards', () => {
  const shapes = names.map((name) => coachShape(SHAPES[name]));
  const teams = (n) => (n === 0 ? [[]] : teams(n - 1).flatMap((team) => shapes.map((r) => [...team, r])));
  /** What the page gives the row, as `Coaches` works it out. */
  const row = (team) => ({ '--in-three': Math.min(3, team.length), '--three': sum(team.slice(0, 3)), '--in-four': Math.min(4, team.length), '--four': sum(team.slice(0, 4)), '--most': Math.max(...team), '--least': Math.min(...team) });

  it('a coach’s card keeps a photo’s own shape for every camera and phone photo of a person', () => {
    for (const name of ['poster', 'portrait', 'square', 'camera', 'wide', 'film']) expect(coachShape(SHAPES[name])).toBe(SHAPES[name]);
    expect(coachShape(SHAPES.screenshot)).toBe(0.62);
    expect(coachShape(SHAPES.panorama)).toBe(1.8);
  });

  it.each([
    [842, 3, WIDE, 0],
    [842, 3, WIDE, 20],
    [1180, 4, WIDER, 0],
    [1180, 4, WIDER, 20],
  ])('%s px wide, %s on a row (%s, %s px of paper): their photos are of one height, and the row reaches both its ends', (room, most, inside, edge) => {
    const given = spaces(true, edge);
    for (const team of [...teams(2), ...teams(3), ...teams(4)]) {
      const drawn = boxes(team, room, flexOf('.pg-coach', inside), { ...given, ...row(team) });
      expect(spread(drawn.map((box) => box.h)), team.join()).toBeLessThan(0.01);
      expect(across(drawn.slice(0, most), 16), team.join()).toBeCloseTo(room, 3);
    }
  });

  it('a look’s row counts in what its card takes from the photo at each side', () => {
    const edge = (on) => said(on, '--pg-edge');
    expect([edge('.pg-in .pg-team'), said('.pg-coach', 'border')]).toEqual(['2px', '1px solid var(--pg-line)']);
    // Comic's line is drawn 2 px wide on an ordinary screen: a browser rounds a border down to whole dots.
    expect([edge('.pg-comic .pg-team'), said('.pg-comic .pg-coach', 'border'), said('.pg-comic', '--pg-thin')]).toEqual(['4px', 'var(--pg-thin)', '2.5px solid var(--pg-ink)']);
    expect([edge('.pg-cutouts .pg-team'), said('.pg-cutouts .pg-coach:not(.pg-coach-plain) > .pg-coach-face', 'width')]).toEqual(['20px', 'calc(100% - 20px)']);
  });

  it.each([196, 304, 354, 394])('on a phone %s px wide: of one height for every photo held upright or square, no card too narrow for a name or wider than the page', (room) => {
    const given = spaces(false);
    for (const team of [...teams(2), ...teams(3)]) {
      const drawn = boxes(team, room, flexOf('.pg-coach'), { ...given, ...row(team) });
      for (const box of drawn) {
        expect(box.w, team.join()).toBeLessThanOrEqual(room + 0.01);
        expect(box.w, team.join()).toBeGreaterThan(room === 196 ? 119 : 139.9);
      }
      if (Math.max(...team) <= 1 && room > 300) expect(spread(drawn.map((box) => box.h)), team.join()).toBeLessThan(0.01);
    }
  });
});

describe('the styles never give a photo’s frame a shape of its own', () => {
  const photoBox = /\.pg-frames?\b|\.pg-coach-face\b|\.pg-main\b/;
  it('reads the rules', () => expect(rules.filter((r) => photoBox.test(r.on)).length).toBeGreaterThan(20));
  it('a shape is always the photo’s', () => {
    expect(rules.filter((r) => photoBox.test(r.on) && /aspect-ratio:(?!\s*var\(--r\))/.test(r.what))).toEqual([]);
    for (const box of ['.pg-frame', '.pg-coach-face']) expect(said(box, 'aspect-ratio'), box).toBe('var(--r)');
  });
  it('and is never drawn so much bigger than the photo is that it is a blur', () => {
    for (const row of ['.pg-in .pg-frames', ".pg-in .pg-frames[data-count='1']"]) expect(said(row, 'max-width'), row).toContain('var(--tall)');
    expect(said('.pg-split', '--pics', WIDE)).toContain('var(--tall)');
    expect(said('.pg-moving .pg-main .pg-frame', 'width')).toContain('var(--tall)');
  });
  it('and never a height of its own', () => {
    // A piece of tape, or a cover that draws back, is no frame (`::before`, `::after`).
    const wrong = rules.filter((r) => !/::(before|after)$/.test(r.on) && /\.pg-frames?\b(?! img)|\.pg-coach-face\b(?! )/.test(r.on.split(' ').slice(-2).join(' ')) && /(?:^|[\s;])(?:height|max-height|grid-template-rows):(?!\s*(?:auto|100%))/.test(r.what));
    expect(wrong).toEqual([]);
  });
});
