// 3D gallery's ring (ROADMAP Stage 2 item 29, Q13-c): how far it is turned by a scroll and by a hand, and how bright each card is.
import { describe, expect, it } from 'vitest';
import { APART, CARDS, WALL, glide, inMiddle, litAt, turnedBy } from './websiteRing';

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
