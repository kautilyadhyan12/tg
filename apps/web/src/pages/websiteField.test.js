// Dots (ROADMAP Stage 2 item 29, Q13-c): where each dot stands, how they fly apart and that they come back.
import { describe, expect, it } from 'vitest';
import { FIELDS, REST, coverOf, figureDots, sunOf } from './websiteDotGrids';
import { apart, dotsOfField, thrown } from './websiteField';

/** A poster with a figure in the middle of it, six dots wide, from its top to the floor: four numbers a point, as a canvas reads a picture. */
function poster({ w, h, foot }) {
  const points = new Uint8ClampedArray(w * h * 4);
  for (let y = 10; y < foot; y += 1) for (let x = Math.round(w / 2) - 3; x < Math.round(w / 2) + 3; x += 1) points.fill(200, (y * w + x) * 4, (y * w + x) * 4 + 4);
  return points;
}
const EACH = 8;
const read = (dots) => Array.from({ length: dots.length / EACH }, (_, i) => [...dots.slice(i * EACH, i * EACH + EACH)]);

describe('the dots of a box', () => {
  it.each([
    ['wide', 1366, 640],
    ['phone', 390, 440],
    ['row', 1366, 340],
    ['rowphone', 390, 220],
    ['close', 600, 380],
  ])('%s: the figure in front of everything, the field to the sides of the box, and few enough for a weak phone', (name, W, H) => {
    const grid = FIELDS[name];
    const points = poster(grid);
    const dots = read(dotsOfField(name, points, false, W, H));
    expect(dots.flat().every(Number.isFinite)).toBe(true);
    expect(dots.length).toBeLessThan(6000);
    const kinds = dots.map((d) => d[4]);
    const figure = figureDots(grid, (p) => points[p * 4] / 255).length;
    expect(figure).toBeGreaterThan(50);
    // Drawn last, so nothing lies over it.
    expect(kinds.slice(-figure).every((kind) => kind === 0)).toBe(true);
    expect(kinds.slice(0, -figure).includes(0)).toBe(false);
    // The field reaches the box's sides: no edge of it is ever seen.
    const cell = Math.min(W * grid.byWidth, H * grid.byHeight);
    const across = dots.filter((d) => d[4] === 2).map((d) => grid.across * W + (d[0] - grid.w / 2) * cell);
    expect(Math.min(...across)).toBeLessThan(grid.gap * cell);
    expect(Math.max(...across)).toBeGreaterThan(W - grid.gap * cell);
    for (const d of dots) if (d[4] === 2) expect(d.slice(2, 4)).toEqual([Math.fround(REST.size * grid.gap), Math.fround(REST.field)]);
  });

  it('a dot of the sun behind the figure is hidden, and only such a one: never seen through it', () => {
    const grid = FIELDS.wide;
    const points = poster(grid);
    const covered = coverOf(grid, (p) => points[p * 4] / 255);
    const behind = read(dotsOfField('wide', points, false, 1366, 640)).filter((d) => d[4] === 1 && d[1] < grid.foot);
    expect(behind.filter((d) => d[5] === 1).length).toBeGreaterThan(3);
    for (const d of behind) expect(d[5] === 1, `${String(d[0])}, ${String(d[1])}`).toBe(covered(d[0], d[1]));
  });

  it('a figure that lies down has a lower, smaller sun, and a row of things has none', () => {
    const [stands, lies] = [sunOf('wide', false), sunOf('wide', true)];
    expect(lies.y).toBeGreaterThan(stands.y);
    expect(lies.r).toBeLessThan(stands.r);
    expect([sunOf('row', false), sunOf('rowphone', true)]).toEqual([null, null]);
  });
});

describe('the figure flies apart and comes back', () => {
  const steps = (figure, n) => {
    const seen = [];
    for (let i = 0; i < n; i += 1) {
      figure.step();
      seen.push(figure.at);
    }
    return seen;
  };

  it('a page that comes to a place already scrolled throws nothing', () => {
    const figure = thrown();
    figure.flung(0.6);
    expect(Math.max(...steps(figure, 60))).toBe(0);
    expect(figure.resting()).toBe(true);
  });

  it('a scroll throws it, a quick one further, and it is whole again within three seconds of the scroll’s end', () => {
    const far = (by) => {
      const figure = thrown();
      figure.flung(0);
      let most = 0;
      for (let i = 1; i <= 20; i += 1) {
        figure.flung(i * by);
        most = Math.max(most, ...steps(figure, 1));
      }
      most = Math.max(most, ...steps(figure, 180));
      expect(figure.resting(), String(by)).toBe(true);
      return most;
    };
    const [slow, quick, wild] = [far(0.001), far(0.004), far(0.05)];
    expect(slow).toBeGreaterThan(0.02);
    expect(quick).toBeGreaterThan(slow);
    // However hard: never further than its own size.
    expect(wild).toBeLessThan(1.5);
  });

  it('on its way past it is whole in the middle of the window; the last picture stays whole to the page’s end', () => {
    for (const leaves of [true, false]) {
      expect(apart(0, leaves)).toBe(1);
      for (const sp of [0.4, 0.5, 0.6, 0.8]) expect(apart(sp, leaves), String(sp)).toBe(0);
    }
    expect([apart(1, true), apart(1, false)]).toEqual([1, 0]);
  });
});
