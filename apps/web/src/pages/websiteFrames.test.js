import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coachShape, photoRow, shapeOf } from './websiteFrames';
import { photoSide, slidesOnPhone, teamAs } from './websiteLayout';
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
/** The page on a phone, in Your website on a laptop, on a laptop and on a big monitor: its width, and how much of it its boxes and photos have. */
const PAGES = { phone: [390, 350], preview: [853, 773], laptop: [1366, 1180], monitor: [2560, 1440] };
/** What the styles say of the page itself at that width. */
const ofPage = (page, name) => (PAGES[page][0] >= 1000 ? said('.pg-in', name, WIDER) : undefined) ?? (PAGES[page][0] >= 760 ? said('.pg-in', name, WIDE) : undefined) ?? said('.pg-in', name);
/** The page's own spaces there; `--pg-edge` is Paper cutouts' white paper round a photo. */
const spaces = (page, edge = 0) => ({
  ...Object.fromEntries(['--pg-gut', '--pg-card', '--pg-tallest'].map((name) => [name, ofPage(page, name)])),
  '--pg-side': `${String((PAGES[page][0] - PAGES[page][1]) / 2)}px`,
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

describe('the pages these tests are of', () => {
  it('are as wide as the styles make them', () => {
    expect(said('.pg-in', '--pg-wide')).toBe('clamp(1180px, 68cqw, 1440px)');
    for (const [page, [wide, room]] of Object.entries(PAGES)) {
      const side = Math.max(parseFloat(ofPage(page, '--pg-pad')), (wide - Math.min(1440, Math.max(1180, wide * 0.68))) / 2);
      expect(wide - 2 * side, page).toBeCloseTo(page === 'laptop' ? 1180 : room, 3);
    }
  });
});

describe('a business’s photos are drawn whole, and those on a row at one height', () => {
  it('knows every set of one, two and three', () => expect(sets.length).toBe(9 + 81 + 729));

  it.each([
    ['phone', 0],
    ['preview', 0],
    ['laptop', 0],
    ['monitor', 0],
    ['phone', 20],
    ['laptop', 20],
  ])('on a %s, %s px of paper round each: a row’s photos are of one height and reach both its ends', (page, edge) => {
    const given = spaces(page, edge);
    const room = PAGES[page][1];
    for (const set of sets) {
      const drawn = boxes(shapesOf(set), room, flexOf('.pg-frames > *'), given);
      expect(spread(drawn.map((box) => box.h)), set.join()).toBeLessThan(0.01);
      expect(across(drawn, parseFloat(given['--pg-card'])), set.join()).toBeCloseTo(room, 3);
    }
  });

  it('on a phone a row that slides is of one height too, and shows the next photo’s edge', () => {
    for (const edge of [0, 20]) {
      const given = spaces('phone', edge);
      for (const set of sets.filter((one) => slidesOnPhone(shapesOf(one)))) {
        const drawn = boxes(shapesOf(set), 350, flexOf(".pg-frames[data-slides='yes'] > *", PHONE), given, () => ({ '--most': Math.max(...shapesOf(set)), '--tall': '9999px' }));
        // Room left over is shared by their shapes: still one height.
        expect(spread(drawn.map((box) => box.h)), set.join()).toBeLessThan(0.01);
        expect(Math.max(...drawn.map((box) => box.w)), set.join()).toBeLessThanOrEqual(350);
      }
    }
  });

  it('beside words they have a little over half the page at the most, are never taller than the window, and are large enough to see', () => {
    for (const page of ['preview', 'laptop', 'monitor']) {
      for (const edge of [0, 20]) {
        for (const set of sets.filter((one) => photoSide(shapesOf(one)) === 'beside')) {
          const given = { ...spaces(page, edge), ...photoRow([], shapesOf(set)) };
          const pics = styleSum(said('.pg-split', '--pics', WIDE), given, { w: PAGES[page][0], h: 768 });
          expect(pics, set.join()).toBeLessThanOrEqual(PAGES[page][1] * 0.54);
          const tall = (pics - (set.length - 1) * parseFloat(given['--pg-card']) - set.length * edge) / sum(shapesOf(set));
          expect(tall, set.join()).toBeLessThanOrEqual(768 - 149);
          expect(tall, set.join()).toBeGreaterThan(page === 'preview' ? 130 : 220);
        }
      }
    }
  });

  it('a little photo stays little: beside words, in a row across the page and at the top', () => {
    for (const set of sets) {
      // The smallest is 200 px tall, as a photo passed on in a chat may be.
      const photos = shapesOf(set).map((r, i) => ({ width: Math.round(200 * (i + 1) * r), height: 200 * (i + 1) }));
      const given = { ...spaces('laptop'), ...photoRow(photos, shapesOf(set)) };
      const tallIn = (width) => (width - (set.length - 1) * parseFloat(given['--pg-card'])) / sum(shapesOf(set));
      expect(tallIn(styleSum(said('.pg-in .pg-frames', 'max-width'), given)), set.join()).toBeLessThan(300.01);
      expect(tallIn(styleSum(said('.pg-split', '--pics', WIDE), given, { w: 1366, h: 768 })), set.join()).toBeLessThan(300.01);
      if (set.length > 1) continue;
      for (const top of [".pg-has-photo[data-side='beside']", ".pg-photo .pg-has-photo[data-side='beside']"]) expect(tallIn(styleSum(said(top, '--pics', WIDE), given, { w: 1366, h: 768 })), `${top} ${set.join()}`).toBeLessThan(300.01);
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
    ['preview', 3, WIDE, 0],
    ['preview', 3, WIDE, 20],
    ['laptop', 4, WIDER, 0],
    ['laptop', 4, WIDER, 20],
    ['monitor', 4, WIDER, 0],
  ])('on a %s, %s on a row (%s, %s px of paper): their photos are of one height, and the row reaches both its ends', (page, most, inside, edge) => {
    const given = spaces(page, edge);
    const room = PAGES[page][1];
    // The styles write it whole at one width, and only the basis at the next.
    const flex = inside === WIDE ? flexOf('.pg-coach', WIDE) : ['0', '0', said('.pg-coach', 'flex-basis', WIDER)];
    for (const team of [...teams(2), ...teams(3), ...teams(4)]) {
      const drawn = boxes(team, room, flex, { ...given, ...row(team) });
      expect(spread(drawn.map((box) => box.h)), team.join()).toBeLessThan(0.01);
      expect(across(drawn.slice(0, most), parseFloat(given['--pg-card'])), team.join()).toBeCloseTo(room, 3);
    }
  });

  it('two people, each photo beside its words: as tall as each other in every look, and never nothing', () => {
    const ruled = said('.pg-coach-wide .pg-coach-face', 'width', WIDE);
    expect(ruled).toBe('calc(var(--r) * var(--face))');
    // Paper cutouts gives a coach's photo a width of its own, less its paper: not where the card's own words need the rest.
    expect(said('.pg-in.pg-cutouts .pg-coach-wide > .pg-coach-face', 'width', WIDE)).toBe(ruled);
    for (const page of ['preview', 'laptop', 'monitor']) {
      for (const team of teams(2).filter((two) => teamAs(two, 2) === 'wide')) {
        const tall = styleSum(said('.pg-coach-wide', '--face', WIDE), { ...spaces(page), ...row(team) }, { w: PAGES[page][0] });
        expect(tall, team.join()).toBeGreaterThan(110);
        // The words have two fifths of the card, at the least.
        expect(Math.max(...team) * tall, team.join()).toBeLessThan(((PAGES[page][1] - 20) / 2) * 0.6);
      }
    }
  });

  it('a piece of tape is placed on what it holds', () => {
    for (const held of ['.pg-frame', '.pg-coach', '.pg-moving .pg-plan', '.pg-paper']) expect(said(held, 'position'), held).toBe('relative');
  });

  it('a look’s row counts in what its card takes from the photo at each side', () => {
    const edge = (on) => said(on, '--pg-edge');
    // Only a design's own frame takes any: the other looks' cards have no line round them (Kd, 2026-12-24).
    expect([edge('.pg-in'), edge('.pg-in .pg-team'), said('.pg-coach', 'border')]).toEqual(['0px', undefined, undefined]);
    // Comic's line is drawn 2 px wide on an ordinary screen: a browser rounds a border down to whole dots.
    expect([edge('.pg-comic .pg-team'), said('.pg-comic .pg-coach', 'border'), said('.pg-comic', '--pg-thin')]).toEqual(['4px', 'var(--pg-thin)', '2.5px solid var(--pg-ink)']);
    expect([edge('.pg-cutouts .pg-team'), said('.pg-cutouts .pg-coach:not(.pg-coach-plain) > .pg-coach-face', 'width')]).toEqual(['20px', 'calc(100% - 20px)']);
  });

  it.each([240, 304, 350, 390])('on a phone %s px wide: of one height for every photo held upright or square, no card too narrow for a name or wider than the page', (room) => {
    const given = spaces('phone');
    for (const team of [...teams(2), ...teams(3)]) {
      const drawn = boxes(team, room, flexOf('.pg-coach'), { ...given, ...row(team) });
      for (const box of drawn) {
        expect(box.w, team.join()).toBeLessThanOrEqual(room + 0.01);
        expect(box.w, team.join()).toBeGreaterThan(room === 240 ? 119 : 139.9);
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
    expect(said('.pg-in .pg-frames', 'max-width')).toContain('var(--tall)');
    expect(said('.pg-split', '--pics', WIDE)).toContain('var(--tall)');
    expect(said('.pg-moving .pg-main .pg-frame', 'width')).toContain('var(--tall)');
  });
  it('and never a height of its own', () => {
    // A piece of tape, or a cover that draws back, is no frame (`::before`, `::after`).
    const wrong = rules.filter((r) => !/::(before|after)$/.test(r.on) && /\.pg-frames?\b(?! img)|\.pg-coach-face\b(?! )/.test(r.on.split(' ').slice(-2).join(' ')) && /(?:^|[\s;])(?:height|max-height|grid-template-rows):(?!\s*(?:auto|100%))/.test(r.what));
    expect(wrong).toEqual([]);
  });
});
