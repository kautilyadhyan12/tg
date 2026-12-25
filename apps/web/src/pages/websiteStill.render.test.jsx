// The rule every moving design follows (ROADMAP Stage 2 item 29, Q14-b): the still picture first, the movement after, and the
// still picture alone on a weak phone, where less motion is asked for, or where the first moments of movement stutter.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: the still picture leaves out a price or a Join, so somebody with a
// cheap phone cannot join. So, first, every road to the still picture is walked in every moving design, and a visitor must be
// given exactly what the same website gives in Clean. A new design is in this list the day it is in MOVING_LOOKS.
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { GymPageView } from './GymPublicPage';
import { MOVING_LOOKS } from './gymPageLooks';
import { GOLD, TRIAL, WHOLE, given, placed } from './websiteTestPage';

/** Showroom and Drive are judged by their 3D place's own frames: all of it is here but its drawing, which this browser cannot do. */
vi.mock('./websiteWorldDraw', () => ({ startWorld: async (_, { bytes }) => ({ head: bytes.head, draw: () => {}, photoAt: () => null, stop: () => {} }) }));
const heads = new Map();
const headOf = (src) => {
  if (!heads.has(src)) {
    const file = gunzipSync(readFileSync(`.${src}`));
    heads.set(src, JSON.parse(file.subarray(4, 4 + file.readUInt32LE(0)).toString()));
  }
  return heads.get(src);
};
/** The place is on the page, in a design that has one. The page's timers are run by hand here, never this one. */
const comes = async (look) => {
  if (!['showroom', 'drive'].includes(look)) return;
  for (let i = 0; i < 200 && document.querySelector('.pg-stage [data-live]') === null; i += 1) await act(() => new Promise((done) => setImmediate(done)));
  expect(document.querySelector('.pg-stage [data-live]')).not.toBeNull();
};

/** What the browser says of the device, and the frames of the page run by hand, `ms` apart. */
let device;
beforeEach(() => {
  device = { less: false, tell: new Set(), frames: [], now: 0, scrolled: 0, low: false };
  vi.stubGlobal('matchMedia', (query) => ({
    get matches() {
      return query.includes('prefers-reduced-motion') && device.less;
    },
    addEventListener: (_, tell) => device.tell.add(tell),
    removeEventListener: (_, tell) => device.tell.delete(tell),
  }));
  vi.stubGlobal('requestAnimationFrame', (go) => device.frames.push(go));
  vi.stubGlobal('cancelAnimationFrame', (n) => (n > 0 ? (device.frames[n - 1] = null) : undefined));
  vi.stubGlobal('fetch', (src) => Promise.resolve({ ok: true, arrayBuffer: () => ({ head: headOf(src) }) }));
  vi.stubGlobal('DecompressionStream', class {});
  HTMLImageElement.prototype.decode = () => Promise.resolve();
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  // A window 768 high; the held screen 700 of it, in a box one screen tall while still and six while moving. `low`: a phone on its
  // side, where the styles hold nothing.
  const moves = (el) => !device.low && el.closest('.pg-in')?.dataset.motion === 'on';
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function height() {
    return this.className === 'pg-tall' && moves(this) ? 4200 : 700;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
    const top = 67 - device.scrolled;
    const at = (y, height) => ({ top: y, bottom: y + height, left: 0, right: 390, width: 390, height });
    if (this.className === 'pg-tall') return at(top, this.offsetHeight);
    // The pin, and a 3D place's box, which fills it.
    if (this.classList.contains('pg-pin') || this.closest('.pg-stage .pg-world') !== null) return at(Math.max(top, Math.min(67, top + (moves(this) ? 3500 : 0))), 700);
    // The parts under the first screen, one after the other: 600 high each, and 400 in a phone on its side.
    const parts = [...document.querySelectorAll('.pg-main, .pg-wrap > *, .pg-footer')];
    const n = parts.indexOf(this);
    const each = device.low ? 400 : 600;
    if (n >= 0) return at(top + document.querySelector('.pg-tall').offsetHeight + n * each, each);
    return at(5000 - device.scrolled, 100);
  });
  Object.defineProperty(document, 'scrollingElement', { configurable: true, value: { get scrollTop() { return device.scrolled; }, scrollBy: ({ top }) => (device.scrolled += top) } });
  window.history.replaceState(null, '', '/iron-house');
});
afterEach(async () => {
  cleanup();
  delete document.scrollingElement;
  delete HTMLImageElement.prototype.decode;
  delete navigator.deviceMemory;
  delete navigator.userActivation;
  delete document.readyState;
  window.history.scrollRestoration = 'auto';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // The tests run one straight after another: without a pause for the test runner it takes a long file for one that has hung.
  await new Promise((done) => setTimeout(done));
});

const memory = (gb) => Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: gb });
const draw = (page, more = {}) => {
  const photos = page.photos.map((p) => ({ ...p, key: p.id, src: `/photos/${p.id}`, alt: `Photo ${p.id}` }));
  return render(<GymPageView page={page} photos={photos} logoSrc={null} send={() => {}} {...more} />);
};
const root = () => document.querySelector('.pg-in');
const motion = () => root().dataset.motion;
/** Still: as it arrived while its first screen is in sight, or the whole picture (`off`). */
const still = () => ['arrived', 'off'].includes(motion());
const scrollTo = (y) => {
  device.scrolled = y;
  document.dispatchEvent(new Event('scroll'));
};
/** The visitor scrolls on, each frame `ms` after the last. */
const scrolling = (ms, frames = 60, from = 0) => {
  for (let i = 1; i <= frames; i += 1) {
    scrollTo(from + i * 40);
    device.now += ms;
    const due = device.frames.splice(0).filter(Boolean);
    act(() => due.forEach((go) => go(device.now)));
  }
};

/** Every road to the still picture. */
const ROADS = {
  'less motion is asked for': (page) => {
    device.less = true;
    draw(page);
  },
  'a weak phone': (page) => {
    memory(2);
    draw(page);
  },
  'the visitor had scrolled down before the code came': (page) => {
    device.scrolled = 900;
    draw(page);
  },
  'the first moments of movement stutter': async (page) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    draw(page);
    await comes(page.look);
    expect(motion()).toBe('on');
    scrolling(40);
    act(() => vi.advanceTimersByTime(1000));
  },
  'less motion is asked for while the page is open': (page) => {
    draw(page);
    expect(motion()).toBe('on');
    device.less = true;
    act(() => device.tell.forEach((tell) => tell()));
  },
};

describe.each(MOVING_LOOKS)('the worst thing, in %s: the still picture leaves out a price or a Join', (look) => {
  it.each(Object.keys(ROADS))('%s: exactly what the same website gives in Clean, every price and Join there', async (road) => {
    draw({ ...WHOLE, look: 'clean' });
    const clean = given();
    cleanup();
    await ROADS[road]({ ...WHOLE, look });
    expect(still()).toBe(true);
    expect(given()).toEqual(clean);
    expect(given().words).toEqual(expect.arrayContaining(['£45.00', 'Free']));
    expect(given().buttons).toEqual(expect.arrayContaining(['Send']));
    expect([...document.querySelectorAll('[data-testid="page-membership"]')].map((li) => li.id)).toEqual([`pg-join-${GOLD.typeId}`, `pg-join-${TRIAL.typeId}`]);
    // Nothing waits to come in, nothing is half inked, and the page asks the phone for nothing more.
    expect(document.querySelectorAll('[data-rise]')).toHaveLength(0);
    expect([...document.querySelectorAll('[style*="--ink"], [style*="--sp"]')]).toEqual([]);
    device.frames.length = 0;
    scrollTo(device.scrolled + 300);
    expect(device.frames).toEqual([]);
  });

  it('as it arrives, before any code: still, with nothing said of moving', async () => {
    const { renderToString } = await import('react-dom/server');
    const html = renderToString(<GymPageView page={{ ...WHOLE, look }} photos={[]} logoSrc={null} send={() => {}} />);
    expect(html).not.toContain('data-motion');
    expect(html).toContain('£45.00');
  });
});

describe.each(MOVING_LOOKS)('when %s moves', (look) => {
  const page = { ...WHOLE, look };
  const rests = () => act(() => vi.advanceTimersByTime(1000));
  const top = (name) => document.querySelector(name).getBoundingClientRect().top;
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));

  it.each([
    ['a phone that says it has 3 GB or more', 4, 0, 'on'],
    ['a strong one', 8, 0, 'on'],
    ['one whose browser does not say (an iPhone)', undefined, 0, 'on'],
    ['2 GB', 2, 0, 'off'],
    ['1 GB', 1, 0, 'off'],
    ['half of one', 0.5, 0, 'off'],
    ['a strong one, a finger’s width down: only the space under the first screen has come in', 8, 48, 'on'],
    ['a strong one, further down: the prices are coming in, and nothing pushes them away', 8, 49, 'off'],
  ])('%s: %s GB, scrolled %i px when its code comes: %s', (_, gb, scrolled, want) => {
    if (gb !== undefined) memory(gb);
    device.scrolled = scrolled;
    draw(page);
    expect(still() ? 'off' : motion()).toBe(want);
    // Whichever it is, nothing moves under the visitor.
    expect(device.scrolled).toBe(scrolled);
  });

  it('smooth from its first frames, it goes on moving, whatever comes after', async () => {
    draw(page);
    await comes(look);
    scrolling(17);
    scrolling(60);
    rests();
    expect(motion()).toBe('on');
  });

  it('stutters under a finger that keeps moving: it stays as it is until the page rests, and only then stands still', async () => {
    draw(page);
    await comes(look);
    scrolling(40);
    for (let i = 0; i < 20; i += 1) {
      act(() => vi.advanceTimersByTime(100));
      scrollTo(device.scrolled + 5);
    }
    expect(motion()).toBe('on');
    rests();
    expect(motion()).toBe('off');
  });

  it('the stutter shows only once the finger has stopped, while the page still glides: it stands still all the same', async () => {
    draw(page);
    await comes(look);
    scrollTo(1500);
    // No scroll any more, only the frames of the glide.
    for (let i = 0; i < 60; i += 1) {
      device.now += 60;
      const due = device.frames.splice(0).filter(Boolean);
      act(() => due.forEach((go) => go(device.now)));
    }
    rests();
    expect(motion()).toBe('off');
  });

  it.each([
    ['part way through the held screen', 2000, 67],
    ['at its end', 3500, 67],
    ['past it, reading the prices', 4200, -633],
  ])('it stands still with the visitor %s: what they look at does not move', async (_, scrolled, stood) => {
    draw(page);
    await comes(look);
    scrolling(40);
    scrollTo(scrolled);
    expect(top('.pg-pin')).toBe(stood);
    rests();
    expect(motion()).toBe('off');
    expect(top('.pg-pin')).toBe(stood);
    expect(top('.pg-tall')).toBe(stood);
  });

  /** The page comes back as it first arrives, at its top and one screen tall there, with what the browser kept of it: its place in
   *  the history, and whether the browser puts the visitor back by itself, which it then does. Nothing of the page that was left
   *  is tidied by a browser that leaves it. */
  const comesBack = () => {
    const { state, scrollRestoration } = window.history;
    const y = device.scrolled;
    cleanup();
    window.history.replaceState(state, '');
    window.history.scrollRestoration = scrollRestoration;
    device.scrolled = scrollRestoration === 'auto' ? y : 0;
    draw(page);
    rests();
  };

  it('gone to another page and back, or reloaded, as often as they like: the visitor is where they were every time', () => {
    draw(page);
    // Something else keeps its own word there: it is left alone.
    window.history.replaceState({ usr: 'theirs' }, '');
    scrolling(17);
    scrollTo(4500);
    rests();
    expect(window.history.scrollRestoration).toBe('manual');
    expect(window.history.state).toEqual({ usr: 'theirs', kwazoPast: -933 });
    for (let i = 0; i < 4; i += 1) {
      comesBack();
      expect([i, motion(), top('.pg-tall')]).toEqual([i, 'off', -933]);
      // Kept on, for a return where the page's code is there before the browser has put them back.
      expect(window.history.state).toEqual({ usr: 'theirs', kwazoPast: -933 });
      // Still, it is as tall as it arrives: next time the browser puts them back by itself, before any of the page's code.
      expect(window.history.scrollRestoration).toBe('auto');
    }
    // And from a new place they have read on to since.
    scrollTo(device.scrolled + 400);
    rests();
    comesBack();
    comesBack();
    expect(top('.pg-tall')).toBe(-1333);
  });

  it('back before the browser has put the visitor back by itself: the page does, and does not begin to move', () => {
    window.history.replaceState({ kwazoPast: -500 }, '');
    draw(page);
    expect([motion(), top('.pg-tall')]).toEqual(['off', -500]);
  });

  it('a phone on its side, where nothing is held: back and reloaded, the visitor is where they were', () => {
    device.low = true;
    draw(page);
    scrollTo(1500);
    rests();
    expect(window.history.scrollRestoration).toBe('auto');
    comesBack();
    comesBack();
    expect(top('.pg-tall')).toBe(67 - 1500);
    // Turned upright on the first screen, it holds again and so keeps the place itself.
    cleanup();
    window.history.replaceState(null, '');
    device.scrolled = 0;
    draw(page);
    expect(window.history.scrollRestoration).toBe('auto');
    device.low = false;
    window.dispatchEvent(new Event('resize'));
    rests();
    expect(window.history.scrollRestoration).toBe('manual');
  });

  it('back at a page left on its first screen: it starts again from its first picture', () => {
    draw(page);
    scrolling(17, 60);
    scrollTo(1200);
    rests();
    expect(window.history.state?.kwazoPast).toBeUndefined();
    comesBack();
    expect([motion(), device.scrolled]).toEqual(['on', 0]);
  });

  it.each([
    ['scrolled', () => (device.scrolled = 40), 40],
    ['pressed or typed', () => Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { hasBeenActive: true } }), 0],
    ['pressed a link to a part', () => window.history.replaceState({ kwazoPast: -900 }, '', '/iron-house#pg-memberships'), 0],
  ])('back, and the visitor has %s before the code came: they are left where they are', (_, does, y) => {
    window.history.replaceState({ kwazoPast: -900 }, '');
    does();
    draw(page);
    expect([still(), device.scrolled]).toEqual([true, y]);
  });

  it.each([
    ['#pg-memberships', false],
    [`#pg-join-${GOLD.typeId}`, false],
    ['#pg-contact', false],
    ['#pg-top', true],
    ['#pg-nothing', true],
    ['', true],
  ])('opened at %s, the browser still on its way there: moves is %s, so the part does not go from under them', (hash, moves) => {
    window.history.replaceState(null, '', `/iron-house${hash}`);
    draw(page);
    expect(motion() === 'on').toBe(moves);
  });

  /** The phone turned on its side, or back. */
  const turned = (low) => {
    device.low = low;
    act(() => window.dispatchEvent(new Event('resize')));
  };
  const part = (n) => [...document.querySelectorAll('.pg-main, .pg-wrap > *, .pg-footer')][n].getBoundingClientRect();

  // The review's R1: turned on its side the page holds nothing, and is five screens shorter above them.
  it.each([
    ['its top just under the bar', 84],
    ['its top a little down the window', 30],
  ])('a phone turned on its side while it moves, the visitor at a part, %s: they are at that part still, and when it is turned back', (_, at) => {
    draw(page);
    scrollTo(67 + 4200 + 3 * 600 - at);
    rests();
    expect(part(3).top).toBe(at);
    turned(true);
    expect(part(3).top).toBe(at);
    rests();
    turned(false);
    expect(part(3).top).toBe(at);
  });

  it('turned while they read the middle of a part: they are in the middle of it still, both ways, and that place is the one kept', () => {
    draw(page);
    // A line just under the bar is half way down the sixth part.
    scrollTo(67 + 4200 + 5 * 600 + 300 - 100);
    rests();
    turned(true);
    expect(part(5).top + part(5).height / 2).toBeCloseTo(100, 0);
    rests();
    expect(window.history.state.kwazoPast).toBe(Math.round(top('.pg-pin')));
    turned(false);
    expect(part(5).top + part(5).height / 2).toBeCloseTo(100, 0);
  });

  // The review's R3: a phone's browser says `resize` when its address bar hides or comes back, which scrolling itself does.
  it.each([
    ['at the prices, scrolled on', 6000, 285],
    ['at the prices, scrolled back up until the bar came back', 6000, -225],
    ['further down, back up', 7500, -385],
    ['in the middle of the comic, scrolled on', 1500, 493],
  ])('the address bar hides or comes back under the finger, %s: nobody is pulled back to where they last stopped', (_, from, on) => {
    draw(page);
    scrollTo(from);
    rests();
    scrollTo(from + on);
    act(() => window.dispatchEvent(new Event('resize')));
    expect(device.scrolled).toBe(from + on);
    rests();
    act(() => window.dispatchEvent(new Event('resize')));
    expect(device.scrolled).toBe(from + on);
  });

  it('turned while they still scroll, with no rest since: they are at the part they had come to, not the one they last stopped at', () => {
    draw(page);
    scrollTo(67 + 4200 + 600);
    rests();
    // On and on, a moment at a time, never still for long.
    for (let y = 0; y <= 3000; y += 100) {
      scrollTo(67 + 4200 + 600 + y - 84);
      act(() => vi.advanceTimersByTime(40));
    }
    turned(true);
    const reading = [...document.querySelectorAll('.pg-main, .pg-wrap > *, .pg-footer')].filter((el) => el.getBoundingClientRect().top <= 100).length - 1;
    // The part they had come to is the sixth; the last quarter of a second of scrolling may still count as the one before.
    expect([5, 6]).toContain(reading);
  });

  it('the page told of its new shape by a scroll, before the window says so: they are at what they were looking at', () => {
    draw(page);
    scrollTo(67 + 4200 + 3 * 600 - 84);
    rests();
    device.low = true;
    document.dispatchEvent(new Event('scroll'));
    rests();
    expect(part(3).top).toBe(84);
  });

  it('turned in the middle of the first screen: they are at it still, not thrown past it', () => {
    draw(page);
    scrollTo(1750);
    rests();
    turned(true);
    expect(top('.pg-tall')).toBe(67);
    cleanup();
    device.low = false;
    device.scrolled = 0;
    window.history.replaceState(null, '');
    draw(page);
    turned(true);
    // At the very top, nothing to put back.
    expect(device.scrolled).toBe(0);
  });

  it('a weak computer: the first picture stays as it arrived while it is in sight, and is the whole page once it is not', () => {
    memory(2);
    draw(page);
    expect(motion()).toBe('arrived');
    scrollTo(300);
    rests();
    expect(motion()).toBe('arrived');
    scrollTo(900);
    rests();
    expect(motion()).toBe('off');
    // Up again, it stays the whole page.
    scrollTo(0);
    rests();
    expect(motion()).toBe('off');
  });

  it('a finger that rests on the glass is still a finger: it stands still only once that is lifted', async () => {
    draw(page);
    await comes(look);
    const finger = (type, touches) => document.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches }));
    finger('touchstart', [{}]);
    scrolling(40);
    rests();
    rests();
    expect(motion()).toBe('on');
    finger('touchend', []);
    rests();
    expect(motion()).toBe('off');
  });

  it('a stutter while the page itself is still loading is forgiven once, and not once it has loaded', async () => {
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'interactive' });
    draw(page);
    await comes(look);
    scrolling(50, 26);
    scrolling(17, 60);
    rests();
    expect(motion()).toBe('on');
    cleanup();
    device.scrolled = 0;
    window.history.replaceState(null, '');
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'complete' });
    draw(page);
    await comes(look);
    scrolling(50, 26);
    scrolling(17, 60);
    rests();
    expect(motion()).toBe('off');
  });

  it('Your website shows the owner what most visitors see: only a device set to less motion stands still, until they press to see it move', () => {
    memory(1);
    device.scrolled = 900;
    const { rerender } = draw(page, { preview: true });
    expect(motion()).toBe('on');
    scrolling(60);
    rests();
    expect(motion()).toBe('on');
    device.less = true;
    act(() => device.tell.forEach((tell) => tell()));
    expect(motion()).toBe('off');
    rerender(<GymPageView page={page} photos={[]} logoSrc={null} send={() => {}} preview moveAnyway />);
    expect(motion()).toBe('on');
    // The website's own address in the browser's history is no business of the console's.
    expect(window.history.scrollRestoration).toBe('auto');
  });
});

// A link glides to its part, but not for somebody who asked for less motion: in every look, and in the row of coaches too.
describe('a press that takes the visitor somewhere', () => {
  // Past four with photos the row of coaches slides, and has its arrows.
  const COACHES = [1, 2, 3, 4, 5].map((n) => ({ ...WHOLE.coaches[0], id: `22222222-bbbb-4bbb-8bbb-bbbbbbbbbbb${String(n)}`, name: `Coach ${String(n)}` }));
  it.each([
    [false, 'smooth'],
    [true, 'instant'],
  ])('less motion asked for: %s; it goes there: %s', (less, behavior) => {
    device.less = less;
    const went = [];
    Element.prototype.scrollIntoView = (how) => went.push(how.behavior);
    Element.prototype.scrollBy = (how) => went.push(how.behavior);
    try {
      draw({ ...WHOLE, look: MOVING_LOOKS[0], coaches: COACHES, photos: placed(COACHES.map((one) => [one.id, `coach:${one.id}`])) });
      fireEvent.click(document.querySelector('.pg-nav a[href="#pg-memberships"]'));
      fireEvent.click(document.querySelector('.pg-arrows button'));
      expect(went).toEqual([behavior, behavior]);
    } finally {
      delete Element.prototype.scrollIntoView;
      delete Element.prototype.scrollBy;
    }
  });
});

describe('a look that does not move', () => {
  it('says nothing of moving, and leaves the browser’s own place alone', () => {
    draw({ ...WHOLE, look: 'clean' });
    expect(root().hasAttribute('data-motion')).toBe(false);
    expect(window.history.scrollRestoration).toBe('auto');
  });
});
