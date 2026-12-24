import { describe, expect, it } from 'vitest';
import { ACROSS, cardsAcross, columnsFor, longPrice, longWords, mainPhotoPlan, orderOpen, photoSide, priceWidth, slidesOnPhone, teamAs, wordsToRead } from './websiteLayout';

// Kd, 2026-12-24, at Q13-b's click-through: "some boxes big some small , some pic big some small , uneveb layout , some thing are a
// long list". Every number of things a business may show, and every shape a phone, a camera or a poster gives.
const SHAPES = { story: 9 / 16, screenshot: 0.46, poster: 1414 / 2000, portrait: 3 / 4, square: 1, camera: 4 / 3, wide: 3 / 2, film: 16 / 9, panorama: 3 };
const names = Object.keys(SHAPES);
const sets = [...names.map((a) => [a]), ...names.flatMap((a) => names.map((b) => [a, b])), ...names.flatMap((a) => names.flatMap((b) => names.map((c) => [a, b, c])))];
const shapesOf = (set) => set.map((name) => SHAPES[name]);
const total = (set) => shapesOf(set).reduce((all, one) => all + one, 0);

describe('photos beside the words, or across the page', () => {
  it('every one, two and three photos: a row across is never taller than the window, and one beside is never low', () => {
    expect(sets).toHaveLength(9 + 81 + 729);
    for (const set of sets) {
      const across = photoSide(shapesOf(set)) === 'across';
      expect(across, set.join()).toBe(total(set) >= ACROSS);
      // The page's words are 1,180 px wide on a laptop and 1,440 on a big monitor; photos beside words have a little over half of that.
      const tall = (room) => (room - (set.length - 1) * 20) / total(set);
      if (across) expect([tall(1180) < 540, tall(1440) < 655], set.join()).toEqual([true, true]);
      else expect(tall((1180 - 72) * 0.54), set.join()).toBeGreaterThan(250);
    }
  });
  it.each([
    [[], null],
    [['camera'], 'beside'],
    [['film'], 'beside'],
    [['portrait', 'portrait'], 'beside'],
    [['poster', 'square'], 'beside'],
    [['square', 'square'], 'beside'],
    [['camera', 'portrait'], 'beside'],
    [['wide', 'portrait'], 'across'],
    [['camera', 'camera'], 'across'],
    [['wide', 'square'], 'across'],
    [['portrait', 'portrait', 'portrait'], 'across'],
    [['story', 'story', 'story'], 'beside'],
  ])('%s: %s', (set, side) => expect(photoSide(shapesOf(set))).toBe(side));
  it('on a phone 390 wide, a row that does not slide is worth seeing, and one that slides would be lower than that', () => {
    for (const set of sets) {
      const tall = (390 - 40 - (set.length - 1) * 14) / total(set);
      if (slidesOnPhone(shapesOf(set))) expect(tall, set.join()).toBeLessThan(200);
      else if (set.length > 1) expect(tall, set.join()).toBeGreaterThan(180);
    }
  });
  it('words of 900 letters or fewer are never taller than the photo beside them; longer ones start level with it', () => {
    expect([longWords(''), longWords('x'.repeat(900)), longWords('x'.repeat(901))]).toEqual([false, false, true]);
  });
  it('up to four lines of words may stand in the middle; more are read at the left', () => {
    expect([wordsToRead(''), wordsToRead('x'.repeat(240)), wordsToRead('x'.repeat(241))]).toEqual([false, false, true]);
  });
});

describe('boxes on rows', () => {
  /** What the page asks for: the memberships and the coaches with no photos on a computer and on a tablet, and the facilities. */
  const ROWS = [[4, 3], [6, 5, 4], [3, 2]];
  const last = (n, across) => n % across || across;
  it('one row for as many as fit on it; for more, none of the other numbers leaves fewer places empty on the last row', () => {
    for (const rows of ROWS) {
      for (let n = 1; n <= 30; n += 1) {
        const across = columnsFor(n, rows);
        if (n <= rows[0]) expect(across, `${n} of ${rows}`).toBe(n);
        else {
          expect(rows, `${n} of ${rows}`).toContain(across);
          for (const other of rows) expect(across - last(n, across), `${n} of ${rows}`).toBeLessThanOrEqual(other - last(n, other));
        }
      }
    }
  });
  it.each([[1, 1], [2, 2], [3, 3], [4, 4], [5, 3], [6, 3], [7, 4], [8, 4], [9, 3], [11, 4], [12, 4]])('%d things, up to four on a row: %d', (n, across) => expect(columnsFor(n, [4, 3])).toBe(across));
  it('nothing at all is one', () => expect(columnsFor(0, [4, 3])).toBe(1));
});

describe('memberships', () => {
  it.each([
    [1, 1, 1],
    [2, 2, 2],
    [3, 3, 3],
    [4, 2, 4],
    [5, 3, 3],
    [6, 3, 3],
    [8, 2, 4],
    [9, 3, 3],
    [10, 2, 4],
    [60, 3, 4],
  ])('%d of them: %d on a row on a tablet, %d on a computer', (count, mid, big) => expect(cardsAcross(count)).toEqual({ mid, big }));

  it('the box a Join opens is under its own row, and the others keep their order', () => {
    for (const across of [1, 2, 3, 4]) {
      for (let count = 1; count <= 12; count += 1) {
        for (let at = 0; at < count; at += 1) {
          const others = Array.from({ length: count }, (_, i) => ({ i, order: i === at ? orderOpen(at, across) : i * 10 })).sort((one, two) => one.order - two.order).map((one) => one.i);
          const row = Math.floor(at / across);
          const before = Array.from({ length: Math.min(count, (row + 1) * across) }, (_, i) => i).filter((i) => i !== at);
          const after = Array.from({ length: count }, (_, i) => i).slice((row + 1) * across);
          expect(others, `${at} of ${count}, ${across} on a row`).toEqual([...before, at, ...after]);
        }
      }
    }
  });
});

describe('the coaches', () => {
  const { portrait, wide, square } = SHAPES;
  it.each([
    ['one with a photo', [portrait], 1, 'one'],
    ['one with none', [], 1, 'alone'],
    ['two held upright', [portrait, portrait], 2, 'wide'],
    ['two, one of them with a photo', [portrait], 2, 'wide'],
    ['two wide ones', [wide, wide], 2, 'cards'],
    ['three', [portrait, portrait, square], 3, 'cards'],
    ['four, one with a photo', [portrait], 4, 'cards'],
    ['two with none', [], 2, 'plain'],
    ['twelve with none', [], 12, 'plain'],
    ['twelve', Array(12).fill(portrait), 12, 'cards'],
  ])('%s: %s', (_, shapes, count, as) => expect(teamAs(shapes, count)).toBe(as));
});

describe('the main photo of a design whose first screen is KWAZO’s picture, and About us’s own', () => {
  const { portrait, camera, wide } = SHAPES;
  const at = (parts, photos = {}, words = true) => mainPhotoPlan({ parts, words, shapesOf: (part) => photos[part] ?? [] });
  const with_ = (beside, own = 'inside') => ({ beside, together: false, own });
  const TOGETHER = { beside: null, together: true, own: 'inside' };
  it.each([
    ['About us first', ['about', 'highlights', 'memberships'], {}, with_('about')],
    ['About us lower down', ['memberships', 'about'], {}, with_('about')],
    ['About us with a photo, the reasons next', ['about', 'highlights'], { about: [camera] }, with_('about', 'highlights')],
    ['two held upright, the reasons next', ['about', 'highlights'], { about: [portrait, portrait] }, with_('about', 'highlights')],
    ['two wide ones: a row under About us, the reasons next or not', ['about', 'highlights'], { about: [wide, camera] }, with_('about', 'under')],
    ['the same with no reasons', ['about', 'faq'], { about: [wide, camera] }, with_('about', 'under')],
    ['a photo of its own and something else next: one row with it', ['about', 'memberships', 'highlights'], { about: [camera] }, TOGETHER],
    ['About us last', ['faq', 'about'], { about: [portrait] }, TOGETHER],
    ['no About us: the first part', ['highlights', 'memberships'], {}, with_('highlights')],
    // Half the page is too little for a row of prices: the main photo is by the next part, or on its own.
    ['no About us, memberships first', ['memberships', 'facilities'], {}, with_('facilities')],
    ['no About us, memberships alone', ['memberships', 'hours'], {}, with_(null)],
    ['the first part has photos of its own', ['facilities', 'faq'], { facilities: [camera] }, with_('faq')],
    ['the first part cannot stand beside one', ['classes', 'coaches', 'faq'], {}, with_('faq')],
    ['a section of the business’s own first', ['kids'], {}, with_('kids')],
    ['no part that can', ['classes', 'hours'], {}, with_(null)],
    ['no part at all', [], {}, with_(null)],
  ])('%s', (_, parts, photos, want) => expect(at(parts, photos)).toEqual(want));
  it('About us of photos alone, with no words: all of them in one row', () => {
    expect(at(['about', 'highlights'], { about: [camera] }, false)).toEqual(TOGETHER);
  });
});

describe('a price as wide as it is', () => {
  it('counts its digits, its commas and points as a little over half of one, and its letters and signs as more', () => {
    expect(priceWidth(['5'])).toBe(1);
    expect(priceWidth(['$1,250.00'])).toBe(8.5);
    expect(priceWidth(['Free'])).toBe(5.2);
    expect(priceWidth([])).toBe(0);
  });
  it('the widest on the page sizes them all, so no two on a row differ', () => {
    expect(priceWidth(['Free', '₹1,20,000.00', '₹900.00'])).toBe(priceWidth(['₹1,20,000.00']));
  });
  it.each([['£45.00', false], ['£450.00', false], ['$1,250.00', false], ['₹45,000.00', true], ['₹120,000.00', true], ['CA$999,999.99', true]])('%s: fewer on a row on a small computer: %s', (price, long) =>
    expect(longPrice(priceWidth([price]))).toBe(long),
  );
});
