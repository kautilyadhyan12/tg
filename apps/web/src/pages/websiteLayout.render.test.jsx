// Where things sit on a business's website, as the page draws them (ROADMAP Stage 2 item 29; spec Part 3 §16.11): the rules are
// `websiteLayout.test.js`'s, the styles' sums `websiteFrames.test.js`'s.
//
// THE WORST THING: a photo stands by another part's words in some designs, so one of a part the business hid could be shown by a part
// it did not hide. So the first test counts the photos, for every order of the parts and with each hidden in turn, in all nine looks.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { GymPageView } from './GymPublicPage';
import { LOOK_CHOICES, MOVING_LOOKS } from './gymPageLooks';
import { A, B, C, D, E, F, G, GOLD, KIDS, WHOLE, placed } from './websiteTestPage';

const LOOKS = LOOK_CHOICES.map((look) => look.key);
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
  const root = document.querySelector('.pg-in');
  // A look this file misspells is drawn as Clean, and nothing here would say so.
  expect(root.classList.contains(`pg-${look}`), String(look)).toBe(true);
  return root;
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
  // At the top a still look has the main photo on the right, and Big photo on the left; a moving one, a picture of KWAZO's across it.
  it.each(LOOKS)('%s: on one side, then the other, and so on down the page, from the side the top’s is not on', (look) => {
    const sides = beside(draw(WHOLE, look)).map(([, side]) => side);
    expect(sides.length).toBeGreaterThan(5);
    const [one, other] = look === 'photo' || MOVING_LOOKS.includes(look) ? ['right', 'left'] : ['left', 'right'];
    expect(sides).toEqual(sides.map((_, i) => (i % 2 === 0 ? one : other)));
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

/** A business that gives no way to reach it but the form. */
const UNREACHED = { reach: { address: null, phone: null, whatsapp: null, email: null }, links: { instagram: null, facebook: null, tiktok: null, youtube: null, website: null } };

describe('the week’s hours', () => {
  it.each(MOVING_LOOKS)('%s: last, they stand beside the form where nothing else does; else they are a part in their place', (look) => {
    const last = draw({ ...WHOLE, ...UNREACHED }, look);
    expect(last.querySelectorAll('#pg-hours')).toHaveLength(1);
    expect(last.querySelector('#pg-contact #pg-hours')).not.toBeNull();
    cleanup();
    for (const page of [{ ...WHOLE, ...UNREACHED, parts: turn(WHOLE.parts, 8) }, WHOLE, { ...WHOLE, ...UNREACHED, reach: { ...UNREACHED.reach, phone: '0113 496 0000' } }]) {
      const own = draw(page, look);
      expect(own.querySelectorAll('#pg-hours')).toHaveLength(1);
      expect(own.querySelector('#pg-contact #pg-hours')).toBeNull();
      cleanup();
    }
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
    ['five with none: all in sight, on two rows', 5, 0, { cards: 5, arrows: 0 }],
    ['three with photos: all in sight', 3, 3, { cards: 3, arrows: 0 }],
    ['four with photos: they slide where they are too narrow', 4, 4, { cards: 4, arrows: 2 }],
    ['twelve, some with photos', 9, 4, { cards: 9, arrows: 2 }],
  ])('%s; everybody’s name and photo is there', (_, n, pictured, want) => {
    expect(row(n, pictured)).toEqual({ ...want, photos: pictured, names: n });
  });
});

describe('the memberships', () => {
  // A new business with memberships and one photo, and no About us, had its prices cut in half the page.
  it.each(LOOKS)('%s: no photo ever stands beside the boxes, whatever the page has and in whatever order', (look) => {
    for (const about of ['', WHOLE.about]) {
      for (const parts of [WHOLE.parts, turn(WHOLE.parts, WHOLE.parts.indexOf('memberships')), ['memberships'], ['memberships', 'hours'], ['classes', 'memberships', 'faq']]) {
        for (const photos of [placed([[A, 'main']]), placed([[A, 'main'], [C, 'memberships']])]) {
          const root = draw({ ...WHOLE, about, parts, photos }, look);
          const said = `${look}: ${parts.join()}, ${String(photos.length)} photos`;
          expect(root.querySelector('.pg-split .pg-plans'), said).toBeNull();
          expect(root.querySelector('#pg-memberships .pg-plans'), said).not.toBeNull();
          expect(photosOf(root).filter((id) => id === A), said).toHaveLength(1);
          cleanup();
        }
      }
    }
  });

  it('the widest price sizes every one, and only long ones stand fewer to a row', () => {
    const row = (amounts) => {
      cleanup();
      const list = draw({ ...WHOLE, memberships: amounts.map((amount, i) => ({ ...PLANS[i], amount })) }, 'clean').querySelector('.pg-plans');
      return [list.style.getPropertyValue('--wide'), list.dataset.long];
    };
    expect(row(['Free', '$1,250.00'])).toEqual(['8.5', undefined]);
    expect(row(['£45.00', '₹1,20,000.00'])).toEqual(['11.1', 'yes']);
  });

  const PLANS = [1, 2, 3, 4, 5].map((n) => ({ ...GOLD, typeId: `${String(n).repeat(8)}-cccc-4ccc-8ccc-cccccccccccc`, name: `Plan ${String(n)}` }));
  it.each(LOOKS)('%s: a Join opens under its own row and is brought into sight, and the others stand in their order', (look) => {
    const went = [];
    Element.prototype.scrollIntoView = function goTo(how) {
      went.push([this.id, how.block]);
    };
    try {
      const root = draw({ ...WHOLE, memberships: PLANS }, look);
      const plans = () => [...root.querySelectorAll('.pg-plan')];
      expect(went).toEqual([]);
      fireEvent.click(within(plans()[1]).getByRole('button', { name: 'Join' }));
      expect(went).toEqual([[`pg-join-${PLANS[1].typeId}`, 'nearest']]);
      expect(plans().map((one) => one.classList.contains('pg-plan-open'))).toEqual([false, true, false, false, false]);
      // Five stand three to a row; a moving look shows four first, two to a row on a tablet.
      const rows = MOVING_LOOKS.includes(look) ? { '--under-mid': [1, 2, 3, 4, 5], '--under-big': [1, 3, 4, 2, 5] } : { '--under-mid': [1, 3, 2, 4, 5], '--under-big': [1, 3, 2, 4, 5] };
      for (const [under, want] of Object.entries(rows)) {
        const place = (one) => Number(one.style.getPropertyValue(one.classList.contains('pg-plan-open') ? under : '--nth'));
        const stood = plans().map((one, i) => [i + 1, place(one)]).sort((one, two) => one[1] - two[1]);
        expect(stood.map(([n]) => n), under).toEqual(want);
      }
      fireEvent.click(within(plans()[1]).getByRole('button', { name: 'Cancel' }));
      expect(plans().some((one) => one.classList.contains('pg-plan-open'))).toBe(false);
      expect(went).toHaveLength(1);
    } finally {
      delete Element.prototype.scrollIntoView;
    }
  });
});

describe('in Your website', () => {
  // A trainer waiting for a tick is drawn there and nowhere else: the photos under them stay on the sides visitors see them on.
  it.each(LOOKS)('%s: a trainer visitors do not see yet never turns the photos of the parts under them', (look) => {
    const [sam] = WHOLE.coaches;
    const waiting = { ...sam, id: '33333333-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Dana', waiting: true };
    const photos = [...WHOLE.photos, ...placed([['44444444-aaaa-4aaa-8aaa-aaaaaaaaaaaa', `coach:${waiting.id}`]])];
    const sides = (root) => [KIDS, 'faq'].map((part) => root.querySelector(`#pg-${part}`).dataset.flip ?? 'no');
    const visitors = sides(draw(WHOLE, look));
    cleanup();
    expect(sides(draw({ ...WHOLE, team: [sam, waiting], photos }, look, editor))).toEqual(visitors);
  });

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
    for (const page of [WHOLE, { ...WHOLE, ...UNREACHED }]) {
      const drawn = draw(page, look, editor);
      for (const name of ['contact', 'hours']) expect(drawn.querySelectorAll(`[data-frame="${name}"]`), name).toHaveLength(1);
      for (const frame of drawn.querySelectorAll('[data-frame]')) expect(frame.parentElement.closest('[data-frame]'), frame.dataset.frame).toBeNull();
      expect(drawn.querySelector('[data-frame="contact"] form')).not.toBeNull();
      cleanup();
    }
  });
});
