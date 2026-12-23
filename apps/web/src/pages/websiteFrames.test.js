import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { coachShape, photoLines, photoPlaces, photoRow, shapeOf } from './websiteFrames';

// Kd, at Q13-a's click-through: "when uploading a photo it gets cuted in the website and looks bad only half pic is shown like
// some hand is cuted face cuted". Every shape a phone, a camera or a poster gives, alone and in every two and three.
const SHAPES = { story: 9 / 16, screenshot: 0.46, poster: 1414 / 2000, portrait: 3 / 4, square: 1, camera: 4 / 3, wide: 3 / 2, film: 16 / 9, panorama: 3 };
const names = Object.keys(SHAPES);
const sets = [...names.map((a) => [a]), ...names.flatMap((a) => names.map((b) => [a, b])), ...names.flatMap((a) => names.flatMap((b) => names.map((c) => [a, b, c])))];

/** The boxes the styles draw, in a column `width` wide with 16 px between photos: `li` and `.pg-frame` in websiteMoving.css. */
const boxes = (shapes, width) =>
  photoPlaces(shapes).map((p) => {
    const w = ((width - p['--gaps'] * 16) * p['--r']) / p['--line'];
    return { w, h: w / p['--r'], line: p['--line'] };
  });

describe('a business’s photos are drawn whole', () => {
  it('knows every set of one, two and three', () => expect(sets.length).toBe(9 + 81 + 729));

  it.each([[354, 'a phone'], [562, 'beside words on a computer']])('%s px wide, %s: each box has its photo’s own shape, and a line’s photos one height', (width) => {
    for (const set of sets) {
      const shapes = set.map((name) => SHAPES[name]);
      const drawn = boxes(shapes, width);
      expect(photoLines(shapes).flat(), set.join()).toEqual(shapes);
      drawn.forEach((box, i) => expect(box.w / box.h, set.join()).toBeCloseTo(shapes[i], 6));
      let at = 0;
      for (const line of photoLines(shapes)) {
        const mine = drawn.slice(at, at + line.length);
        at += line.length;
        expect(Math.max(...mine.map((b) => b.h)) - Math.min(...mine.map((b) => b.h)), set.join()).toBeLessThan(0.001);
        expect(mine.reduce((all, b) => all + b.w, 0) + (line.length - 1) * 16, set.join()).toBeCloseTo(width, 6);
      }
    }
  });

  it.each([
    [['poster', 'square'], 1, 'Kd’s two in Memberships: side by side'],
    [['portrait', 'portrait'], 1, 'two portraits: side by side'],
    [['wide', 'wide'], 2, 'two wide ones: one under the other, not two strips'],
    [['camera', 'camera'], 2, 'two camera photos: one under the other'],
    [['portrait', 'portrait', 'portrait'], 1, 'three portraits: side by side'],
    [['wide', 'wide', 'wide'], 2, 'three wide ones: one, then two'],
    [['square', 'square', 'square'], 2, 'three squares: one, then two'],
  ])('%s', (set, lines) => expect(photoLines(set.map((name) => SHAPES[name]))).toHaveLength(lines));

  it('puts the one on its own where the three are lower', () => {
    const { wide, portrait } = SHAPES;
    expect(photoLines([wide, portrait, portrait])).toEqual([[wide], [portrait, portrait]]);
    expect(photoLines([portrait, wide, wide])).toEqual([[portrait, wide], [wide]]);
  });

  it('reads a photo’s size, and says when it has none', () => {
    expect(shapeOf({ width: 1414, height: 2000 })).toBeCloseTo(0.707, 3);
    expect(shapeOf({})).toBeNull();
    expect(shapeOf({ width: 0, height: 0 })).toBeNull();
    expect(photoRow([1.5, 0.5])).toEqual({ '--line': 2, '--gaps': 1 });
  });

  it('a coach’s card keeps a photo’s own shape for every camera and phone photo of a person', () => {
    for (const name of ['poster', 'portrait', 'square', 'camera', 'wide', 'film']) expect(coachShape(SHAPES[name])).toBe(SHAPES[name]);
    expect(coachShape(SHAPES.screenshot)).toBe(0.62);
    expect(coachShape(SHAPES.panorama)).toBe(1.8);
  });
});

describe('the styles never give a photo’s frame a shape of its own', () => {
  const css = readFileSync(new URL('./websiteMoving.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, on, what]) => ({ on: on.trim(), what }));
  const photoBox = /\.pg-frames?\b|\.pg-coach-face\b|\.pg-main\b/;
  it('reads the rules', () => expect(rules.filter((r) => photoBox.test(r.on)).length).toBeGreaterThan(6));
  it('a shape is always the photo’s, but for initials, which are no photo', () => {
    const wrong = rules.filter((r) => photoBox.test(r.on) && !r.on.includes(':not(:has(button') && /aspect-ratio:(?!\s*var\(--r)/.test(r.what));
    expect(wrong).toEqual([]);
  });
  it('and is never wider than the photo is', () => {
    const widths = rules.filter((r) => /\.pg-frame$/.test(r.on)).flatMap((r) => r.what.match(/(?:^|[\s;])width:[^;]*/g) ?? []);
    expect(widths.length).toBeGreaterThan(0);
    for (const width of widths) expect(width).toContain('var(--own, 100%)');
  });
  it('and never a height of its own', () => {
    const wrong = rules.filter((r) => /\.pg-frames?\b(?! img)|\.pg-coach-face\b(?! )/.test(r.on.split(' ').slice(-2).join(' ')) && /(?:^|[\s;])(?:height|max-height|grid-template-rows):(?!\s*(?:auto|100%))/.test(r.what));
    expect(wrong).toEqual([]);
  });
});
