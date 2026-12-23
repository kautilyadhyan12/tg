// Where things sit on a business's website, as the page draws them (ROADMAP Stage 2 item 29; spec Part 3 §16.11): the rules are
// `websiteLayout.test.js`'s, the styles' sums `websiteFrames.test.js`'s.
//
// THE WORST THING: a photo stands by another part's words in some designs, so one of a part the business hid could be shown by a part
// it did not hide. So the first test counts the photos, for every order of the parts and with each hidden in turn, in all nine looks.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { GymPageView } from './GymPublicPage';
import { LOOK_CHOICES, MOVING_LOOKS } from './gymPageLooks';
import { A, B, C, D, E, F, G, KIDS, WHOLE, placed } from './websiteTestPage';

const LOOKS = LOOK_CHOICES.map((look) => look.value);
const STILL_LOOKS = LOOKS.filter((look) => !MOVING_LOOKS.includes(look));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await new Promise((done) => setTimeout(done));
});

const draw = (page, look, editor = null) => {
  const photos = page.photos.map((p) => ({ ...p, key: p.id, src: `/photos/${p.id}`, alt: `Photo ${p.id}` }));
  render(<GymPageView page={{ ...page, look }} photos={photos} logoSrc={null} send={() => {}} editor={editor} />);
  return document.querySelector('.pg-in');
};
/** The business's photos on the page, by their ids. */
const photosOf = (root) => [...root.querySelectorAll('img[src^="/photos/"]')].map((img) => img.getAttribute('src').slice('/photos/'.length));
const OF_PART = { about: B, memberships: C, facilities: D, [KIDS]: E, coaches: F, faq: G };
const turn = (list, by) => [...list.slice(by), ...list.slice(0, by)];
/** Every part first in turn, each hidden in turn, each alone, and none. */
const ORDERS = [
  ...WHOLE.parts.map((_, i) => turn(WHOLE.parts, i)),
  ...WHOLE.parts.map((part) => WHOLE.parts.filter((one) => one !== part)),
  ...WHOLE.parts.map((part) => [part]),
  [...WHOLE.parts].reverse(),
  [],
];

describe('the worst thing: a photo of a part the business hid, or one lost', () => {
  it.each(LOOKS)('%s: each photo of a part that is shown is there once, in every order, and none of one that is hidden', (look) => {
    for (const parts of ORDERS) {
      const seen = photosOf(draw({ ...WHOLE, parts }, look));
      const want = [A, ...parts.map((part) => OF_PART[part]).filter(Boolean)];
      expect([...seen].sort(), `${look}: ${parts.join()}`).toEqual([...want].sort());
      cleanup();
    }
  });

  it.each(MOVING_LOOKS)('%s: with two or three photos in About us too, wherever they go', (look) => {
    const three = placed([[E, 'about'], [G, 'about']]);
    for (const [more, wide] of [[1, false], [1, true], [2, false], [2, true]]) {
      const about = [...placed([[B, 'about']]), ...three.slice(0, more)].map((p) => (wide ? p : { ...p, width: 1500, height: 2000 }));
      for (const parts of [['about', 'highlights', 'faq'], ['about', 'faq'], ['faq', 'about'], ['highlights', 'faq'], ['highlights']]) {
        const seen = photosOf(draw({ ...WHOLE, parts, photos: [...placed([[A, 'main']]), ...about] }, look));
        expect([...seen].sort(), `${look} ${String(more)} ${String(wide)}: ${parts.join()}`).toEqual([A, ...(parts.includes('about') ? about.map((p) => p.id) : [])].sort());
        cleanup();
      }
    }
  });
});

describe('photos beside words', () => {
  const beside = (root) => [...root.querySelectorAll('.pg-wrap .pg-split')].map((row) => [photosOf(row).join(), row.dataset.flip === 'yes' ? 'left' : 'right']);
  it.each(LOOKS)('%s: on the right, then the left, and so on down the page', (look) => {
    const sides = beside(draw(WHOLE, look)).map(([, side]) => side);
    expect(sides.length).toBeGreaterThan(5);
    expect(sides).toEqual(sides.map((_, i) => (i % 2 === 0 ? 'right' : 'left')));
  });

  it.each(MOVING_LOOKS)('%s, whose first screen is KWAZO’s picture: the main photo is by About us, and About us’s own by the reasons', (look) => {
    const root = draw(WHOLE, look);
    expect(beside(root).slice(0, 3)).toEqual([[A, 'right'], [B, 'left'], [C, 'right']]);
    expect(root.querySelector(`img[src="/photos/${A}"]`).closest('.pg-split').querySelector('section').id).toBe('pg-about');
    expect(root.querySelector(`img[src="/photos/${B}"]`).closest('.pg-split').querySelector('section').id).toBe('pg-highlights');
  });

  it('photos too wide together to stand beside words are in a row across, one row for all of them', () => {
    const photos = [...placed([[A, 'main'], [C, 'facilities'], [D, 'facilities'], [E, 'facilities']])];
    const root = draw({ ...WHOLE, photos }, 'clean');
    const facilities = root.querySelector('#pg-facilities');
    expect(facilities.classList.contains('pg-split')).toBe(false);
    expect([...facilities.querySelectorAll('.pg-frames')].map((row) => row.children.length)).toEqual([3]);
  });
});

describe('the week’s hours', () => {
  it.each(MOVING_LOOKS)('%s: last, they stand beside the form; anywhere else, they are a part in their place', (look) => {
    const last = draw(WHOLE, look);
    expect(last.querySelectorAll('#pg-hours')).toHaveLength(1);
    expect(last.querySelector('#pg-contact #pg-hours')).not.toBeNull();
    cleanup();
    const first = draw({ ...WHOLE, parts: turn(WHOLE.parts, 8) }, look);
    expect(first.querySelectorAll('#pg-hours')).toHaveLength(1);
    expect(first.querySelector('#pg-contact #pg-hours')).toBeNull();
  });
  it.each(STILL_LOOKS)('%s: a part of their own right above Get in touch (Kd, 2026-12-11)', (look) => {
    const root = draw(WHOLE, look);
    expect(root.querySelector('#pg-contact #pg-hours')).toBeNull();
    expect([...root.querySelectorAll('.pg-wrap > section')].map((part) => part.id).slice(-2)).toEqual(['pg-hours', 'pg-contact']);
  });
});

describe('the coaches', () => {
  const team = (n) => Array.from({ length: n }, (_, i) => ({ id: `${String(i + 1).repeat(8)}-bbbb-4bbb-8bbb-bbbbbbbbbbbb`, name: `Coach ${String(i + 1)}`, role: 'Coach', words: 'Since 2015.' }));
  const row = (n, pictured) => {
    const coaches = team(n);
    const photos = placed(coaches.slice(0, pictured).map((one) => [one.id, `coach:${one.id}`]));
    const part = draw({ ...WHOLE, coaches, photos, parts: ['coaches'] }, 'clean').querySelector('#pg-coaches');
    const said = { cards: part.querySelectorAll('.pg-team > li').length, arrows: part.querySelectorAll('.pg-arrows button').length, photos: part.querySelectorAll('img').length, names: coaches.filter((one) => within(part).queryByText(one.name) !== null).length };
    cleanup();
    return said;
  };
  it.each([
    ['one with a photo: a part like any other, no card', 1, 1, { cards: 0, arrows: 0 }],
    ['one with none', 1, 0, { cards: 1, arrows: 0 }],
    ['four with none: all in sight', 4, 0, { cards: 4, arrows: 0 }],
    ['five with none: the row slides', 5, 0, { cards: 5, arrows: 2 }],
    ['three with photos: all in sight', 3, 3, { cards: 3, arrows: 0 }],
    ['four with photos: they slide where they are too narrow', 4, 4, { cards: 4, arrows: 2 }],
    ['twelve, some with photos', 9, 4, { cards: 9, arrows: 2 }],
  ])('%s; everybody’s name and photo is there', (_, n, pictured, want) => {
    expect(row(n, pictured)).toEqual({ ...want, photos: pictured, names: n });
  });
});

describe('in Your website', () => {
  /** The editor's frames, by the part each opens. */
  const framed = (name, node) => (
    <div data-frame={name} key={name}>
      {node}
    </div>
  );
  const editor = { top: (node) => framed('top', node), offer: (node) => framed('offer', node), part: (name, node) => framed(name, node), contact: (node) => framed('contact', node) };
  it.each(LOOKS)('%s: each photo is in the frame of the part it is changed in, wherever it stands', (look) => {
    const root = draw(WHOLE, look, editor);
    const frameOf = (id) => root.querySelector(`img[src="/photos/${id}"]`).closest('[data-frame]').dataset.frame;
    expect(frameOf(A)).toBe('top');
    for (const [part, id] of Object.entries(OF_PART)) expect(frameOf(id), part).toBe(part);
    // No frame in a frame: a press on the one inside would open the other.
    for (const frame of root.querySelectorAll('[data-frame]')) expect(frame.parentElement.closest('[data-frame]'), frame.dataset.frame).toBeNull();
    expect(screen.getAllByRole('heading', { name: 'Get in touch' })).toHaveLength(1);
    cleanup();
    expect(draw(WHOLE, look, editor).querySelectorAll('[data-frame="contact"]')).toHaveLength(MOVING_LOOKS.includes(look) ? 2 : 1);
  });
});
