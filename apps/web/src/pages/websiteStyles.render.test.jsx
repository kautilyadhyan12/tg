// X-ray, Paper cutouts, Liquid and Pull-back (ROADMAP Stage 2 item 29, Q13-b), Flyover, 3D gallery and Dots (Q13-c), Showroom and Drive (Q13-d) on a business's
// website: the moving designs Kd approved on 2026-12-18 with Comic.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a style hides a price or a Join, so nobody can join, or shows a visitor
// something the business chose to hide. So the first tests draw one website in Clean and in each style, moving and still, whole
// and with each part hidden in turn, and ask that a visitor is given exactly the same: every word, photo, link and button. What a
// style adds is marked (`data-story`), taken out for that comparison, and held to the words visitors see anyway. That a price and
// a Join are on the screen and pressable is measured in the browser (`tools/website-speed.mjs`): this file cannot lay out a page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { GYM_PAGE_LOOKS, showsWheel } from '@app/shared';
import { GymPageView } from './GymPublicPage';
import { LiveDots } from './websiteCanvas';
import { MotionProvider } from './websiteMotion';
import { MOVING_LOOKS } from './gymPageLooks';
import { stageStops, stopsAt } from './websiteStops';
import { A, B, C, D, E, F, G, GOLD, KIDS, SAM, TRIAL, WEEK, WHOLE, given } from './websiteTestPage';

const STYLES = ['xray', 'cutouts', 'liquid', 'pull', 'flyover', 'gallery', 'dots', 'showroom', 'drive'];
// No 3D place comes: the still picture stays, and the page moves (`websiteWorld.render.test.jsx` has one that comes).
vi.mock('./websiteWorldRun', async (real) => ({ ...(await real()), runWorld: () => () => {} }));

let less;
beforeEach(() => {
  less = false;
  vi.stubGlobal('matchMedia', (query) => ({ matches: query.includes('prefers-reduced-motion') && less, addEventListener: () => {}, removeEventListener: () => {} }));
  // A browser that draws no canvas: the picture Liquid arrives with stays.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // The tests run one straight after another: without a pause for the test runner it takes a long file for one that has hung.
  await new Promise((done) => setTimeout(done));
});

const draw = (page, look) => {
  const photos = page.photos.map((p) => ({ ...p, key: p.id, src: `/photos/${p.id}`, alt: `Photo ${p.id}` }));
  render(<GymPageView page={{ ...page, look }} photos={photos} logoSrc={null} send={() => {}} />);
  return document.querySelector('.pg-in');
};
/** The page in Clean and in `look`; `moving` or still. */
const both = (page, look, moving) => {
  draw(page, 'clean');
  const clean = given();
  cleanup();
  less = !moving;
  const root = draw(page, look);
  // It is this style that is looked at, and it moves or stands still as asked.
  expect(root.className).toContain(`pg-${look} pg-moving`);
  expect(root.dataset.motion).toBe(moving ? 'on' : 'off');
  return { clean, styled: given() };
};
const without = (part) => ({ ...WHOLE, parts: WHOLE.parts.filter((one) => one !== part) });

/** Words found in one part of WHOLE and nowhere else, and the photo of it. */
const ONLY_IN = {
  about: ['Friendly gym by the canal.', B],
  highlights: ['Open late', 'Until 11 every night'],
  memberships: ['Gold Monthly', '£45.00', C],
  classes: ['Forty-five minutes on the bike.'],
  facilities: ['Boxing ring', D],
  coaches: ['Sam O.', 'Head coach', F],
  [KIDS]: ['Saturday mornings.', E],
  faq: ['Can I visit first?', 'Yes, ask at the desk.', G],
};
const WAYS = STYLES.flatMap((look) => [
  [look, 'moving', true],
  [look, 'still', false],
]);

describe('the worst thing: a style gives a visitor exactly what the same website gives in Clean', () => {
  it('they are the designs that move, with Comic', () => {
    expect(MOVING_LOOKS).toEqual(['comic', ...STYLES]);
  });

  describe.each(WAYS)('%s, %s', (look, _, moving) => {
    it('the whole website: every word, part, photo, link and button, no more and no less', () => {
      const { clean, styled } = both(WHOLE, look, moving);
      expect(styled).toEqual(clean);
      expect(styled.words).toEqual(expect.arrayContaining(['£45.00', 'Sam O.', 'No joining fee in January', 'Opening hours']));
      expect(styled.buttons).toEqual(expect.arrayContaining(['Send']));
      expect(styled.parts).toHaveLength(11);
      expect([...document.querySelectorAll('[data-testid="page-membership"]')].map((li) => [li.id, li.querySelector('.pg-amount').textContent])).toEqual([
        [`pg-join-${GOLD.typeId}`, '£45.00'],
        [`pg-join-${TRIAL.typeId}`, 'Free'],
      ]);
    });

    it.each(Object.keys(ONLY_IN))('with %s hidden: the same as Clean, and nothing of that part anywhere on the page', (part) => {
      const { clean, styled } = both(without(part), look, moving);
      expect(styled).toEqual(clean);
      const html = document.body.innerHTML;
      for (const words of ONLY_IN[part]) expect(html, words).not.toContain(words);
    });

    // The top says today's hours in every look; the words that come over the pictures may say them only while Opening hours is on the page.
    it('with Opening hours hidden: the same as Clean, and what comes over the pictures does not say the hours', () => {
      const { clean, styled } = both(without('hours'), look, moving);
      expect(styled).toEqual(clean);
      for (const el of document.querySelectorAll('[data-story]')) expect(el.textContent).not.toMatch(/06:00|22:00|Open today/);
    });

    it('with every part hidden, and a coach’s photo sent for a coach who is not shown: the name, the offer and the form alone', () => {
      const { clean, styled } = both({ ...WHOLE, coaches: [], parts: [] }, look, moving);
      expect(styled).toEqual(clean);
      expect(styled.parts).toEqual(['pg-contact', 'pg-offer']);
      expect(document.body.innerHTML).not.toContain(F);
      for (const list of Object.values(ONLY_IN)) for (const words of list) expect(document.body.innerHTML, words).not.toContain(words);
    });

    it.each([
      ['a new business with its name and nothing more', { headline: null, about: '', city: null, facilities: [], ownFacilities: [], memberships: [], highlights: [], questions: [], offer: null, sections: [], coaches: [], timetable: null, photos: [], hours: null, reach: null, links: {} }],
      ['no memberships', { memberships: [] }],
      ['FAQ with a photo and no question', { questions: [] }],
      ['About us with no photo', { photos: WHOLE.photos.filter((p) => p.place !== 'about') }],
      ['About us a photo and no words', { about: '' }],
      ['the hours not last', { parts: ['hours', ...WHOLE.parts.filter((p) => p !== 'hours')] }],
      ['the parts the other way round', { parts: [...WHOLE.parts].reverse() }],
      ['no address given', { reach: { ...WHOLE.reach, address: null } }],
      ['seven memberships', { memberships: Array.from({ length: 7 }, (_n, i) => ({ ...GOLD, typeId: `3333333${String(i)}-cccc-4ccc-8ccc-cccccccccccc`, name: `Plan ${String(i)}`, price: `£${String(i)}5.00`, amount: `£${String(i)}5.00` })) }],
      ['open 24 hours', { hours: { ...WEEK, mode: 'open_24h', week: [] } }],
      ['a clinic', { orgType: 'clinic' }],
      ['a kind this web does not know', { orgType: 'climbing_wall' }],
    ])('%s: the same as Clean', (_name, change) => {
      const { clean, styled } = both({ ...WHOLE, ...change }, look, moving);
      expect(styled).toEqual(clean);
    });
  });

  it.each(STYLES)('%s: what comes over the pictures is words visitors see on the page anyway, and each price with its own membership', (look) => {
    draw(WHOLE, 'clean');
    const page = document.querySelector('.pg').textContent;
    cleanup();
    draw(WHOLE, look);
    const stops = [...document.querySelectorAll('.pg-stop')];
    expect(stops.map((el) => el.querySelector('.pg-stop-h').textContent)).toEqual(['About us', 'Memberships', 'Facilities', 'Visit us']);
    for (const el of document.querySelectorAll('.pg-stop [data-own]')) expect(page, el.textContent).toContain(el.textContent);
    expect([...stops[1].querySelectorAll('li')].map((li) => [...li.children].map((one) => one.textContent))).toEqual([
      ['Gold Monthly', '£45.00 every month'],
      ['Free week', 'Free'],
    ]);
    // The stops are for the eye: read aloud, the page says each thing once, and the keyboard never lands on one that is out of sight.
    for (const el of stops) expect(el.closest('[aria-hidden="true"]')).not.toBeNull();
    for (const link of document.querySelectorAll('.pg-stop a')) expect(link.getAttribute('tabindex')).toBe('-1');
  });

  it.each(STYLES)('%s: still, there are no stops at all, and its first screen has the name, the headline and the way to join', (look) => {
    less = true;
    draw(WHOLE, look);
    expect(document.querySelectorAll('.pg-stop, .pg-scroll-hint')).toHaveLength(0);
    const first = document.querySelector('.pg-pin');
    expect(within(first).getByRole('heading', { level: 1 }).textContent).toBe('Strong starts here');
    expect(within(first.querySelector('.pg-opening')).getByText('Canal Street Gym')).toBeTruthy();
    expect(within(first).getByRole('link', { name: 'See memberships' }).getAttribute('href')).toBe('#pg-memberships');
    expect(within(first).getByRole('link', { name: 'Get in touch' }).getAttribute('href')).toBe('#pg-contact');
  });
});

describe('the stops over the pictures', () => {
  const page = (over) => stageStops({ name: 'Canal Street Gym', about: 'We are open late. Come in.', memberships: [GOLD, TRIAL], facilities: ['Showers'], address: '1 Canal St', today: 'Open today 06:00 – 22:00', ...over });
  const keys = (over) => page(over).map((stop) => stop.key);

  it.each([
    ['everything there', {}, ['about', 'memberships', 'facilities', 'visit']],
    ['About us hidden or empty', { about: '' }, ['memberships', 'facilities', 'visit']],
    ['no memberships', { memberships: [] }, ['about', 'facilities', 'visit']],
    ['no facilities', { facilities: [] }, ['about', 'memberships', 'visit']],
    ['no address, but the hours', { address: null }, ['about', 'memberships', 'facilities', 'visit']],
    ['an address and no hours', { today: null }, ['about', 'memberships', 'facilities', 'visit']],
    // The form is on every page: there is always the way to reach the business.
    ['neither', { address: null, today: null }, ['about', 'memberships', 'facilities', 'touch']],
    ['nothing at all', { about: '', memberships: [], facilities: [], address: null, today: null }, ['touch']],
  ])('%s', (_, over, want) => expect(keys(over)).toEqual(want));

  it.each([
    ['one sentence', 'We are a gym.', 'We are a gym.'],
    ['two: the first', 'We are open late. Come in.', 'We are open late.'],
    ['a line of its own with no stop', 'Strength for all\nCome in.', 'Strength for all'],
    ['a price in it, no sentence ends there', 'From £4.50 a class. Come in.', 'From £4.50 a class.'],
    ['a question', 'New here? Come in.', 'New here?'],
    ['with a shortening', 'St. John’s gym is open late. Come in.', 'St. John’s gym is open late.'],
  ])('About us says its first sentence: %s', (_, about, want) => expect(page({ about })[0].words).toBe(want));

  it('three memberships at most, in the business’s order, and how many there are; six facilities, and how many more', () => {
    const memberships = Array.from({ length: 5 }, (_, i) => ({ ...GOLD, name: `Plan ${String(i)}` }));
    const [, plans, facs] = page({ memberships, facilities: Array.from({ length: 9 }, (_, i) => `F${String(i)}`) });
    expect(plans.plans.map((m) => m.name)).toEqual(['Plan 0', 'Plan 1', 'Plan 2']);
    expect(plans.button).toEqual({ words: 'See all 5 memberships', to: 'pg-memberships' });
    expect(facs.chips).toEqual(['F0', 'F1', 'F2', 'F3', 'F4', 'F5']);
    expect(facs.more).toBe(3);
    expect(page({ memberships: memberships.slice(0, 3) })[1].button.words).toBe('See memberships');
    expect(page({ facilities: ['A'] })[2].more).toBe(0);
  });

  it.each([
    ['six usual ones', ['Free weights', 'Showers', 'Lockers', 'Sauna', 'Parking', 'Café'], 6],
    ['ten of forty letters: two', Array.from({ length: 10 }, (_, i) => `${'a'.repeat(39)}${String(i)}`), 2],
    ['a long one last', ['Showers', 'Lockers', 'a'.repeat(40), 'b'.repeat(40), 'Sauna'], 3],
    ['one longer than all the room', ['a'.repeat(200), 'Showers'], 1],
  ])('facilities as they fit, in the business’s order, and the count of the rest is true: %s', (_, facilities, shown) => {
    const { chips, more } = page({ facilities })[2];
    expect(chips).toEqual(facilities.slice(0, shown));
    expect(chips.length + more).toBe(facilities.length);
  });

  it.each([
    ['usual words', {}, false],
    ['a long name', { name: 'a'.repeat(31) }, true],
    ['a long price', { amount: 'Rs 1,250,000.00', per: 'for 100 classes over 24 months' }, true],
  ])('memberships of long words are said to be, for a low window: %s', (_, over, long) => expect(page({ memberships: [TRIAL, { ...GOLD, ...over }] })[1].long).toBe(long));

  it.each([
    ['four', WHOLE, ['1 of 4', '2 of 4', '3 of 4', '4 of 4']],
    ['one alone', { ...WHOLE, about: '', parts: [] }, []],
  ])('which stop of how many is said only where there are more than one: %s', (_, website, want) => {
    draw(website, 'pull');
    expect([...document.querySelectorAll('.pg-stop')].length).toBe(Math.max(1, want.length));
    expect([...document.querySelectorAll('.pg-stop-n')].map((n) => n.textContent)).toEqual(want);
  });

  it('one at a time as the visitor scrolls: the name first, each stop whole at its own place, the last at the end', () => {
    for (const n of [1, 2, 3, 4]) {
      expect(stopsAt(0, n)).toEqual({ opening: 1, stops: Array(n).fill(0) });
      for (let k = 1; k <= n; k += 1) {
        const at = stopsAt(k / n, n);
        expect(at.opening, `${String(k)} of ${String(n)}`).toBe(0);
        expect(at.stops, `${String(k)} of ${String(n)}`).toEqual(Array.from({ length: n }, (_, j) => (j === k - 1 ? 1 : 0)));
      }
      // Never two over each other: at most one of them is ever to be seen.
      for (let p = 0; p <= 1; p += 0.005) {
        const { opening, stops } = stopsAt(p, n);
        expect([opening, ...stops].filter((o) => o > 0).length, `${String(n)} stops at ${p.toFixed(3)}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

// The page is scrolled to a place and left there: jsdom lays nothing out, so the held screen's own measures are given.
describe('a visitor stops part of the way through the first screen', () => {
  const SCREEN = 700;
  let at = 0;
  let frames = [];
  const run = () => {
    for (let i = 0; i < 400 && frames.length > 0; i += 1) {
      const now = frames;
      frames = [];
      for (const one of now) one((run.now = (run.now ?? 0) + 16));
    }
  };
  beforeEach(() => {
    at = 0;
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (one) => frames.push(one));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const tallOf = (el) => Number(el.style.getPropertyValue('--pg-screens')) * SCREEN;
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
      return this.matches('.pg-tall') ? tallOf(this) : SCREEN;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      // The held screen stays at the top of the window while its tall box goes by.
      const top = this.matches('.pg-tall') ? -at * (tallOf(this) - SCREEN) : this.matches('.pg-pin') ? 0 : 5000;
      return { top, bottom: top + this.offsetHeight, left: 0, right: 1366, width: 1366, height: this.offsetHeight };
    });
  });
  const scrollTo = (share) => {
    at = share;
    document.dispatchEvent(new Event('scroll'));
    run();
  };
  /** Everything the page's code has written on the first screen. */
  const written = () => [...document.querySelectorAll('.pg-stage *')].map((el) => [el.style.transform, el.style.opacity, el.style.visibility, el.style.pointerEvents]).filter((one) => one.some(Boolean));

  it.each(STYLES)('%s: what they stopped at stays, the picture with it, and back at the top it is as it came', (look) => {
    draw(WHOLE, look);
    run();
    expect(written()).toEqual([]);
    scrollTo(0.5);
    // Four stops: half way is the second, whole and alone, and the opening words can no longer be pressed.
    const stops = [...document.querySelectorAll('.pg-stop')];
    expect(stops.map((el) => el.style.visibility)).toEqual(['', 'visible', '', '']);
    expect(Number(stops[1].style.opacity)).toBe(1);
    expect(document.querySelector('.pg-opening').style.opacity).toBe('0');
    expect(document.querySelector('.pg-opening').style.pointerEvents).toBe('none');
    const moved = { xray: '.pg-scan-line', cutouts: '.pg-laid-late', pull: '.pg-step', flyover: '.pg-place', gallery: '.pg-ring' }[look];
    if (moved !== undefined) expect(document.querySelector(`.pg-stage ${moved}`).style.transform, 'the picture went back to its start').not.toBe('');
    scrollTo(1);
    expect(stops.map((el) => el.style.visibility)).toEqual(['', '', '', 'visible']);
    scrollTo(0);
    expect(written()).toEqual([]);
  });

  it('Pull-back ends on the whole room, and starts close up on one thing', () => {
    draw(WHOLE, 'pull');
    run();
    const steps = [...document.querySelectorAll('.pg-stage .pg-step')];
    expect(steps.map((el) => el.style.zIndex)).toEqual(['3', '2', '1']);
    scrollTo(1);
    expect(steps.map((el) => el.style.visibility)).toEqual(['hidden', 'hidden', 'visible']);
    expect(steps[2].style.transform).toMatch(/^scale\(1(\.0+)?\)$/);
    expect(Number(steps[2].style.opacity)).toBe(1);
  });

  it('Paper cutouts lays its other four one after another, and all six are there at the end', () => {
    draw(WHOLE, 'cutouts');
    run();
    const laid = () => [...document.querySelectorAll('.pg-laid')].map((el) => el.style.opacity);
    scrollTo(0.3);
    expect(laid().slice(0, 3)).toEqual(['', '', '1']);
    expect(laid()[5]).toBe('0');
    scrollTo(1);
    expect(laid()).toEqual(['', '', '1', '1', '1', '1']);
  });
});

// Q13-c: what a hand does in 3D gallery.
describe('3D gallery under a hand', () => {
  let frames = [];
  const run = (n = 600) => {
    for (let i = 0; i < n && frames.length > 0; i += 1) {
      const now = frames;
      frames = [];
      for (const one of now) one(i * 16);
    }
  };
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (one) => frames.push(one));
    vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  });
  // As a browser tells it: held down while it is moved, unless `more` says otherwise, `at` the time in milliseconds.
  const press = (el, type, clientX, more = {}) => {
    const e = new MouseEvent(type, { bubbles: true, clientX, clientY: 40, button: 0, buttons: ['pointerdown', 'pointermove'].includes(type) ? 1 : 0, ...more });
    for (const [name, value] of Object.entries({ pointerType: more.pointerType ?? 'mouse', isPrimary: more.isPrimary ?? true, timeStamp: more.at ?? 0 })) Object.defineProperty(e, name, { value });
    fireEvent(el, e);
  };
  const turned = () => Number(/rotateY\((-?[\d.]+)deg\)/.exec(document.querySelector('.pg-ring').style.transform)?.[1] ?? 0);

  it('it turns as it is dragged, goes on a little when it is let go, and rests with a card in front; then nothing runs', () => {
    draw(WHOLE, 'gallery');
    run();
    const art = document.querySelector('.pg-stage-art');
    press(art, 'pointerdown', 300);
    press(art, 'pointermove', 380);
    expect(turned()).toBeCloseTo(17.6, 1);
    press(art, 'pointerup', 380);
    run();
    expect(turned()).toBeGreaterThan(17.6);
    expect(turned() % 36).toBeCloseTo(0, 5);
    expect(frames).toEqual([]);
    // Let go, it follows the mouse no more.
    const rests = turned();
    press(art, 'pointermove', 700);
    expect(turned()).toBe(rests);
  });

  it.each([
    ['over the menu bar', () => press(document.querySelector('.pg-nav'), 'pointerup', 320)],
    ['outside the window, and the mouse comes back with no button down', () => press(document.querySelector('.pg-stage-art'), 'pointermove', 330, { buttons: 0 })],
    ['because the browser took the finger to scroll with', () => press(document.querySelector('.pg-stage-art'), 'pointercancel', 320)],
  ])('let go %s, it is let go: it follows nothing after', (_, letGo) => {
    draw(WHOLE, 'gallery');
    run();
    const art = document.querySelector('.pg-stage-art');
    press(art, 'pointerdown', 300);
    press(art, 'pointermove', 304);
    letGo();
    run();
    expect(art.dataset.held).toBeUndefined();
    const rests = turned();
    expect(rests % 36).toBeCloseTo(0, 5);
    press(art, 'pointermove', 700, { buttons: 0 });
    press(art, 'pointermove', 900);
    run();
    expect(turned()).toBe(rests);
    expect(frames).toEqual([]);
  });

  it('thrown it goes on; held still first, it stays with the nearest card in front', () => {
    const letGoAfter = (ms) => {
      draw(WHOLE, 'gallery');
      run();
      const art = document.querySelector('.pg-stage-art');
      press(art, 'pointerdown', 300, { at: 0 });
      press(art, 'pointermove', 380, { at: 20 });
      press(art, 'pointermove', 460, { at: 40 });
      press(art, 'pointerup', 460, { at: 40 + ms });
      run();
      const rests = turned();
      cleanup();
      return rests;
    };
    expect(letGoAfter(5)).toBeGreaterThan(72);
    expect(letGoAfter(1200)).toBeCloseTo(36, 5);
  });

  it('a second finger is a zoom, the browser’s own: the wheel is let go and turns no more', () => {
    draw(WHOLE, 'gallery');
    run();
    const art = document.querySelector('.pg-stage-art');
    press(art, 'pointerdown', 300, { pointerType: 'touch' });
    press(art, 'pointermove', 310, { pointerType: 'touch' });
    press(art, 'pointerdown', 100, { pointerType: 'touch', isPrimary: false });
    run();
    const rests = turned();
    press(art, 'pointermove', 20, { pointerType: 'touch', isPrimary: false });
    press(art, 'pointermove', 390, { pointerType: 'touch' });
    run();
    expect(turned()).toBe(rests);
    expect(rests).toBeCloseTo(0, 5);
  });

  it('dragged past a press, the pointer is the wheel’s until it is let go; a press alone never is', () => {
    draw(WHOLE, 'gallery');
    run();
    const art = document.querySelector('.pg-stage-art');
    art.setPointerCapture = vi.fn();
    press(art, 'pointerdown', 300);
    press(art, 'pointermove', 305);
    expect(art.setPointerCapture).not.toHaveBeenCalled();
    press(art, 'pointermove', 320);
    expect(art.setPointerCapture).toHaveBeenCalled();
  });

  it('a card scrolled from under the mouse lies flat', () => {
    draw(WHOLE, 'gallery');
    run();
    const card = screen.getAllByText('Gold Monthly').map((el) => el.closest('.pg-plan')).find((el) => el !== null);
    delete card.dataset.rise;
    press(card, 'pointermove', 30, { buttons: 0 });
    run();
    expect(card.style.transform).toMatch(/^perspective/);
    fireEvent.scroll(document);
    run();
    expect(card.style.transform).toBe('');
  });

  it('still, a hand turns nothing', () => {
    less = true;
    draw(WHOLE, 'gallery');
    const art = document.querySelector('.pg-stage-art');
    press(art, 'pointerdown', 300);
    press(art, 'pointermove', 380);
    expect(document.querySelector('.pg-ring').style.transform).toBe('');
  });

  it('a card leans to the mouse and lies back, never for a finger, and never one whose Join is open: it is being filled in', () => {
    draw(WHOLE, 'gallery');
    run();
    const card = () => screen.getAllByText('Gold Monthly').map((el) => el.closest('.pg-plan')).find((el) => el !== null);
    delete card().dataset.rise;
    press(card(), 'pointermove', 30, { pointerType: 'touch' });
    run();
    expect(card().style.transform).toBe('');
    press(card(), 'pointermove', 30);
    run();
    expect(card().style.transform).toMatch(/^perspective\(1000px\) rotateY\(/);
    press(document.querySelector('.pg-footer'), 'pointermove', 30);
    run();
    expect(card().style.transform).toBe('');
    fireEvent.click(within(card()).getByRole('button', { name: /Join/ }));
    expect(card().className).toContain('pg-plan-open');
    press(card(), 'pointermove', 30);
    run();
    expect(card().style.transform).toBe('');
  });
});

// Kd, 2026-12-24: a business's own photos on the wheel.
describe('the wheel’s own photos', () => {
  const id = (n) => `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`;
  const SHAPES = [[1600, 900], [900, 1600], [1200, 1200], [2000, 1500], [3000, 1000]];
  const withWheel = (n) => ({ ...WHOLE, photos: [...WHOLE.photos, ...Array.from({ length: n }, (_, i) => ({ id: id(i), place: 'wheel', width: SHAPES[i % 5][0], height: SHAPES[i % 5][1] }))] });
  const cards = () => [...document.querySelectorAll('.pg-ring .pg-card')];

  it.each([1, 3, 7, 10])('%i of them: on the wheel and on the wall, each whole on a card of its own shape', (n) => {
    draw(withWheel(n), 'gallery');
    expect(new Set(cards().map((el) => el.dataset.photo).filter(Boolean)).size).toBe(n);
    for (const el of [...cards(), ...document.querySelectorAll('.pg-wall .pg-card')]) {
      const img = el.querySelector('img');
      if (el.dataset.photo === undefined) {
        expect(img.getAttribute('src')).toMatch(/\/gallery\/gym\//);
        continue;
      }
      expect(img.getAttribute('src')).toBe(`/photos/${el.dataset.photo}`);
      const [width, height] = SHAPES[Number(el.dataset.photo.slice(-12)) % 5];
      expect(Number(el.style.getPropertyValue('--w')) / Number(el.style.getPropertyValue('--h'))).toBeCloseTo(width / height, 2);
    }
    // From five on, the wheel is the business's alone.
    expect(cards().filter((el) => el.dataset.photo === undefined)).toHaveLength(n >= 5 ? 0 : 10 - n);
  });

  it('a card pressed opens its photo full size; KWAZO’s opens nothing; and the keyboard has a button for them', () => {
    draw(withWheel(3), 'gallery');
    fireEvent.click(cards()[7].querySelector('img'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(cards()[1].querySelector('img'));
    expect(within(screen.getByRole('dialog')).getByRole('img', { name: `Photo ${id(1)}` }).getAttribute('src')).toContain(id(1));
    cleanup();
    draw(withWheel(3), 'gallery');
    fireEvent.click(screen.getByRole('button', { name: 'See our photos' }));
    expect(within(screen.getByRole('dialog')).getByRole('img', { name: `Photo ${id(0)}` })).toBeTruthy();
    cleanup();
    draw(WHOLE, 'gallery');
    expect(screen.queryByRole('button', { name: 'See our photos' })).toBeNull();
  });

  it.each(GYM_PAGE_LOOKS.filter((look) => !showsWheel(look)))('%s has no wheel: none of them is drawn, or met in the full-size view', (look) => {
    draw(withWheel(7), look);
    expect(document.body.innerHTML).not.toContain('77777777-7777');
    fireEvent.click(screen.getAllByRole('button', { name: /^Open Photo .* full size$/ })[0]);
    expect(within(screen.getByRole('dialog')).getByText(/^\d+ of 7$/)).toBeTruthy();
  });
});

// Kd, 2026-12-24, of Dots in Your website: "dot are not moving when moving over fo rthe header part". A Change button lies over each part
// there and takes the mouse.
describe('the dots under a button that takes the mouse', () => {
  it.each([
    ['on the website itself', false],
    ['in Your website, under its Change button', true],
  ])('%s they are told where the mouse is, and when it has gone', (_, covered) => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    const point = vi.fn();
    const start = () => ({ point, stop: () => {} });
    const none = [];
    render(
      <MotionProvider value={{ on: true, frame: () => {} }}>
        <div data-covered={covered ? '' : undefined}>
          <div className="pg-pin">
            <LiveDots art={{ phone: {}, wide: {} }} phone="phone" wide="wide" data="light" start={start} className="pg-field" name="spots" layers={none} colour="orange" />
          </div>
          {covered ? <button type="button">Change</button> : null}
        </div>
      </MotionProvider>,
    );
    const over = covered ? screen.getByRole('button') : document.querySelector('.pg-field');
    const e = new MouseEvent('pointermove', { bubbles: true, clientX: 30, clientY: 40 });
    Object.defineProperty(e, 'pointerType', { value: 'mouse' });
    fireEvent(over, e);
    expect(point).toHaveBeenLastCalledWith([30, 40]);
    fireEvent(covered ? document.querySelector('[data-covered]') : document.querySelector('.pg-pin'), new MouseEvent('pointerleave'));
    expect(point).toHaveBeenLastCalledWith(null);
  });
});

describe('Dots without its graphics', () => {
  it('still, there is no canvas; where a browser has no graphics, the still dots stay, in the first screen, the band and the last picture', () => {
    less = true;
    draw(WHOLE, 'dots');
    expect(document.querySelector('canvas')).toBeNull();
    cleanup();
    less = false;
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    draw(WHOLE, 'dots');
    expect(document.querySelectorAll('canvas').length).toBe(3);
    const fields = [...document.querySelectorAll('.pg-field')];
    expect(fields.length).toBe(3);
    for (const field of fields) {
      expect(field.dataset.flows).toBeUndefined();
      expect([...field.querySelectorAll('.pg-spots')].map((el) => el.className)).toEqual(['pg-spots pg-spots-sun', 'pg-spots pg-spots-figure']);
      expect(field.getAttribute('style')).toMatch(/--phone-sun:.*--wide-sun:.*--phone-figure:.*--wide-figure:/);
    }
  });
});

describe('Flyover', () => {
  it('each stop has the drawing of its own moment, asked for only when it is near; and its facilities are marked as places on a map', () => {
    draw(WHOLE, 'flyover');
    expect([...document.querySelectorAll('.pg-stop')].map((el) => el.querySelector('.pg-stop-pic').getAttribute('src').split('/').at(-1))).toEqual(['about.webp', 'memberships.webp', 'facilities.webp', 'visit.webp']);
    for (const img of document.querySelectorAll('.pg-stop-pic')) expect([img.getAttribute('loading'), img.getAttribute('alt')]).toEqual(['lazy', '']);
    expect(document.querySelectorAll('#pg-facilities .lucide-map-pin').length).toBe(3);
    cleanup();
    draw(WHOLE, 'gallery');
    expect(document.querySelectorAll('.pg-stop-pic, #pg-facilities .lucide-map-pin').length).toBe(0);
  });
});

describe('Liquid without its flow', () => {
  it('still, there is no canvas to draw on; where a browser has no graphics, the still dots stay', () => {
    less = true;
    draw(WHOLE, 'liquid');
    expect(document.querySelector('canvas')).toBeNull();
    expect(document.querySelectorAll('.pg-flow').length).toBe(3);
    cleanup();
    less = false;
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    draw(WHOLE, 'liquid');
    expect(document.querySelectorAll('canvas').length).toBe(3);
    for (const flow of document.querySelectorAll('.pg-flow')) {
      expect(flow.dataset.flows).toBeUndefined();
      expect(flow.querySelectorAll('.pg-drops').length).toBe(2);
    }
  });
});

describe('the pictures', () => {
  it.each(STYLES)('%s: they are KWAZO’s, never the business’s place: nobody is told of them, and none opens full size', (look) => {
    draw(WHOLE, look);
    const drawn = [...document.querySelectorAll('.pg-stage img, .pg-band img, .pg-close img')];
    for (const img of drawn) {
      expect(img.getAttribute('alt')).toBe('');
      expect(img.closest('button')).toBeNull();
      expect(img.getAttribute('src')).toBeTruthy();
    }
    // Liquid's, Dots', Showroom's and Drive's are in their styles.
    if (!['liquid', 'dots', 'showroom', 'drive'].includes(look)) expect(drawn.length).toBeGreaterThan(2);
    for (const art of document.querySelectorAll('.pg-stage-art, .pg-band')) expect(art.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  // Q13-c: the demo's ring held the business's own photos cut to its cards' shape. A photo is whole, in the parts below, or not there.
  it.each(STYLES)('%s: none of them is ever a photo of the business, whose own are whole in the parts below', (look) => {
    draw(WHOLE, look);
    const art = [...document.querySelectorAll('.pg-stage-art, .pg-band, .pg-close-pic')];
    expect(art.length).toBe(3);
    for (const el of art) expect(el.outerHTML).not.toMatch(/\/photos\//);
    for (const id of [A, B, C, D, E, F, G]) expect(document.querySelectorAll(`img[src="/photos/${id}"]`).length, id).toBeGreaterThan(0);
  });

  it.each(STYLES)('%s: the last picture offers the way to begin: a free first visit only where the business has one', (look) => {
    draw(WHOLE, look);
    const close = () => document.querySelector('.pg-close');
    expect(within(close()).getByRole('heading', { level: 2 }).textContent).toBe('Your first visit is on us.');
    expect(within(close()).getByRole('link', { name: 'Book a free trial' }).getAttribute('href')).toBe('#pg-memberships');
    cleanup();
    draw({ ...WHOLE, memberships: [GOLD] }, look);
    expect(within(close()).getByRole('heading', { level: 2 }).textContent).toBe('Ready to start?');
  });

  it.each(STYLES)('%s: a business’s own photo is whole, in a frame of its own shape', (look) => {
    const sizes = { [A]: [1400, 1050], [B]: [1080, 1920], [D]: [1600, 680] };
    draw({ ...WHOLE, photos: WHOLE.photos.map((p) => (sizes[p.id] === undefined ? p : { ...p, width: sizes[p.id][0], height: sizes[p.id][1] })) }, look);
    for (const [id, [width, height]] of Object.entries(sizes)) {
      const framed = screen.getByAltText(`Photo ${id}`).closest('[style*="--r"]');
      expect(Number(framed.style.getPropertyValue('--r')), id).toBeCloseTo(width / height, 6);
    }
    fireEvent.click(screen.getByRole('button', { name: `Open Photo ${A} full size` }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(SAM).toBeTruthy();
  });
});
