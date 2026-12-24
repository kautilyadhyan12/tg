// 3D gallery's ring (ROADMAP Stage 2 item 29, Q13-c): how far it is turned by a scroll and by a hand, how bright each card is,
// and whose picture each card shows.
import { describe, expect, it } from 'vitest';
import { APART, CARDS, WALL, cardFor, glide, inMiddle, litAt, onRing, turnedBy } from './websiteRing';

/** How far the ring is from having a card straight in front, in degrees. */
const off = (angle) => Math.abs(angle - Math.round(angle / APART) * APART);

describe('turned by a scroll', () => {
  it.each([1, 2, 3, 4])('past %i stops: once round over all of them, never back, and a card in front at each', (n) => {
    expect(turnedBy(0, n)).toBe(0);
    expect(turnedBy(1, n)).toBe(360);
    for (let j = 0; j <= n; j += 1) expect(off(turnedBy(j / n, n)), `stop ${String(j)}`).toBeCloseTo(0, 6);
    let was = 0;
    for (let p = 0; p <= 1.0001; p += 0.01) {
      expect(turnedBy(p, n)).toBeGreaterThanOrEqual(was);
      was = turnedBy(p, n);
    }
  });

  it('never past its ends, however far the page is pulled', () => {
    expect([turnedBy(-0.2, 4), turnedBy(1.3, 4)]).toEqual([0, 360]);
  });
});

describe('turned by a hand', () => {
  const letGo = (spin, speed) => {
    let state = { spin, speed };
    let frames = 0;
    for (; frames < 600 && !(state.speed === 0 && state.spin % APART === 0); frames += 1) state = glide(state);
    return { ...state, frames };
  };

  it.each([
    ['let go at rest between two cards', 20, 0],
    ['let go at rest, the other way', -50, 0],
    ['thrown', 5, 14],
    ['thrown back', 5, -14],
    ['thrown as hard as a hand can', 0, 60],
    ['not moved at all', 0, 0],
  ])('%s: it comes to rest with a card in front, and stops being drawn', (_, spin, speed) => {
    const end = letGo(spin, speed);
    expect(end.frames).toBeLessThan(300);
    expect(end.spin % APART === 0).toBe(true);
    // It goes on the way it was thrown.
    if (speed !== 0) expect(Math.sign(end.spin - spin)).toBe(Math.sign(speed));
  });
});

// Kd, 2026-12-24: "i think the business should have a option to upload their picture specifically for the wheel".
describe('whose picture each card shows', () => {
  const ART = Array.from({ length: CARDS }, (_, i) => `ours ${String(i)}`);
  const own = (n) => Array.from({ length: n }, (_, i) => `own ${String(i)}`);

  it.each([0, 1, 2, 3, 4])('%i photos of the business: they come first, and KWAZO’s fill the rest, none twice', (n) => {
    const cards = onRing(own(n), ART).map((card) => card.photo ?? card.art);
    expect(cards).toEqual([...own(n), ...ART.slice(n)]);
    expect(new Set(cards).size).toBe(CARDS);
  });

  it.each([5, 6, 7, 8, 9, 10, 11, 12])('%i photos of the business: only its own, every one of them, and one that comes twice straight across from itself', (n) => {
    const cards = onRing(own(n), ART);
    expect(cards).toHaveLength(CARDS);
    expect(cards.every((card) => card.photo !== undefined && card.art === undefined)).toBe(true);
    const shown = cards.map((card) => card.photo);
    expect(new Set(shown)).toEqual(new Set(own(Math.min(n, CARDS))));
    shown.forEach((photo, i) => {
      const again = shown.indexOf(photo, i + 1);
      if (again !== -1) expect(again - i, `${photo} at ${String(i)} and ${String(again)}`).toBe(CARDS / 2);
    });
  });

  it.each([
    ['a long panorama', 3],
    ['16 by 9', 16 / 9],
    ['4 by 3', 4 / 3],
    ['a square', 1],
    ['KWAZO’s own', 3 / 4],
    ['a phone held upright', 9 / 16],
    ['a very tall one', 0.3],
  ])('%s: its card is the photo’s own shape, so nothing of it is cut, and no larger than the wheel has room for', (_, shape) => {
    const { w, h } = cardFor(shape);
    expect(w / h).toBeCloseTo(shape, 6);
    expect(w).toBeLessThanOrEqual(1.2);
    expect(h).toBeLessThanOrEqual(4 / 3 + 1e-9);
    // As large as it can be: one side at its most.
    expect(Math.abs(w - 1.2) < 1e-9 || Math.abs(h - 4 / 3) < 1e-9).toBe(true);
  });
});

describe('its cards', () => {
  it('the one in front is whole, and none is ever too dark to be seen', () => {
    expect(litAt(0)).toBe(1);
    expect(litAt(360)).toBeCloseTo(1, 6);
    for (let angle = 0; angle < 360; angle += 5) expect(litAt(angle)).toBeGreaterThanOrEqual(0.499);
  });

  it('the curved wall has no end in sight: four cards or more either side of the middle one, all the way past', () => {
    expect(WALL).toBe(CARDS + 4);
    for (const sp of [0, 0.5, 1]) {
      expect(inMiddle(sp)).toBeGreaterThanOrEqual(4);
      expect(WALL - 1 - inMiddle(sp)).toBeGreaterThanOrEqual(4);
    }
  });
});
