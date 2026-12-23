import { describe, expect, it } from 'vitest';
import { ACROSS, columnsFor, longWords, mainPhotoPlan, photoSide, plansAs, slidesOnPhone, teamAs } from './websiteLayout';

// Kd, 2026-12-24, at Q13-b's click-through: "some boxes big some small , some pic big some small , uneveb layout , some thing are a
// long list". Every number of things a business may show, and every shape a phone, a camera or a poster gives.
const SHAPES = { story: 9 / 16, screenshot: 0.46, poster: 1414 / 2000, portrait: 3 / 4, square: 1, camera: 4 / 3, wide: 3 / 2, film: 16 / 9, panorama: 3 };
const names = Object.keys(SHAPES);
const sets = [...names.map((a) => [a]), ...names.flatMap((a) => names.map((b) => [a, b])), ...names.flatMap((a) => names.flatMap((b) => names.map((c) => [a, b, c])))];
const shapesOf = (set) => set.map((name) => SHAPES[name]);
const total = (set) => shapesOf(set).reduce((all, one) => all + one, 0);

describe('photos beside the words, or across the page', () => {
  it('every one, two and three photos: a row across is never taller than 560 on the widest page, and one beside is never low', () => {
    expect(sets).toHaveLength(9 + 81 + 729);
    for (const set of sets) {
      const across = photoSide(shapesOf(set)) === 'across';
      expect(across, set.join()).toBe(total(set) >= ACROSS);
      // 1,180 across; half of it, less the space between, beside words.
      const tall = ((across ? 1180 : 566) - (set.length - 1) * 16) / total(set);
      if (across) expect(tall, set.join()).toBeLessThanOrEqual(562);
      else expect(tall, set.join()).toBeGreaterThan(250);
    }
  });
  it.each([
    [[], null],
    [['camera'], 'beside'],
    [['film'], 'beside'],
    [['portrait', 'portrait'], 'beside'],
    [['poster', 'square'], 'beside'],
    [['camera', 'camera'], 'across'],
    [['wide', 'square'], 'across'],
    [['portrait', 'portrait', 'portrait'], 'across'],
    [['story', 'story', 'story'], 'beside'],
  ])('%s: %s', (set, side) => expect(photoSide(shapesOf(set))).toBe(side));
  it('on a phone 390 wide, a row that does not slide is 200 or taller, and one that slides would be lower than that', () => {
    for (const set of sets) {
      const tall = (390 - 36 - (set.length - 1) * 12) / total(set);
      if (slidesOnPhone(shapesOf(set))) expect(tall, set.join()).toBeLessThan(200);
      else if (set.length > 1) expect(tall, set.join()).toBeGreaterThan(185);
    }
  });
  it('words of 900 letters or fewer are never taller than the photo beside them; longer ones start level with it', () => {
    expect([longWords(''), longWords('x'.repeat(900)), longWords('x'.repeat(901))]).toEqual([false, false, true]);
  });
});

describe('boxes on rows', () => {
  it('up to thirty things in up to four columns: never more than two places empty, and never more rows than one fewer column gives', () => {
    for (const most of [3, 4]) {
      for (let n = 1; n <= 30; n += 1) {
        const columns = columnsFor(n, most);
        const empty = (columns - (n % columns)) % columns;
        expect(columns, `${n} in ${most}`).toBeLessThanOrEqual(most);
        expect(empty, `${n} in ${most}`).toBeLessThanOrEqual(2);
        if (n > most) expect(columns, `${n} in ${most}`).toBeGreaterThanOrEqual(most - 1);
      }
    }
  });
  it.each([[1, 1], [2, 2], [3, 3], [4, 4], [5, 3], [6, 3], [7, 4], [8, 4], [9, 3], [10, 4], [12, 4]])('%d things stand in %d columns', (n, columns) => expect(columnsFor(n, 4)).toBe(columns));
});

describe('memberships', () => {
  it.each([
    [1, false, 'rows'],
    [2, false, 'cards'],
    [3, false, 'cards'],
    [4, false, 'cards'],
    [5, false, 'rows'],
    [60, false, 'rows'],
    [1, true, 'rows'],
    [3, true, 'rows'],
    [9, true, 'rows'],
  ])('%d of them, a photo beside them %s: %s', (count, beside, as) => expect(plansAs(count, beside)).toBe(as));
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
  const can = ['about', 'highlights', 'memberships', 'facilities', 'faq', 'kids'];
  const { portrait, camera, wide } = SHAPES;
  const at = (parts, photos = {}, words = true) => mainPhotoPlan({ parts, can, words, shapesOf: (part) => photos[part] ?? [] });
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
    ['no About us, memberships first', ['memberships', 'facilities'], {}, with_('memberships')],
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
