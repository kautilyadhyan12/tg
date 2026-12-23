// The rule every moving design follows (ROADMAP Stage 2 item 29, Q14-b): the still picture first, the movement after, and the
// still picture alone on a weak phone, where less motion is asked for, or where the first moments of movement stutter.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: the still picture leaves out a price or a Join, so somebody with a
// cheap phone cannot join. So, first, every road to the still picture is walked in every moving design, and a visitor must be
// given exactly what the same website gives in Clean. A new design is in this list the day it is in MOVING_LOOKS.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { GymPageView } from './GymPublicPage';
import { MOVING_LOOKS } from './gymPageLooks';
import { GOLD, TRIAL, WHOLE, given } from './websiteTestPage';

/** What the browser says of the device, and the frames of the page run by hand, `ms` apart. */
let device;
beforeEach(() => {
  device = { less: false, tell: new Set(), frames: [], now: 0, scrolled: 0 };
  vi.stubGlobal('matchMedia', (query) => ({
    get matches() {
      return query.includes('prefers-reduced-motion') && device.less;
    },
    addEventListener: (_, tell) => device.tell.add(tell),
    removeEventListener: (_, tell) => device.tell.delete(tell),
  }));
  vi.stubGlobal('requestAnimationFrame', (go) => device.frames.push(go));
  vi.stubGlobal('cancelAnimationFrame', (n) => (n > 0 ? (device.frames[n - 1] = null) : undefined));
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  // A window 768 high; the held screen 700 of it, in a box one screen tall while still and six while moving.
  const moves = (el) => el.closest('.pg-in')?.dataset.motion === 'on';
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function height() {
    return this.className === 'pg-tall' && moves(this) ? 4200 : 700;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
    const top = 67 - device.scrolled;
    const at = (y, height) => ({ top: y, bottom: y + height, left: 0, right: 390, width: 390, height });
    if (this.className === 'pg-tall') return at(top, this.offsetHeight);
    if (this.className === 'pg-pin') return at(Math.max(top, Math.min(67, top + (moves(this) ? 3500 : 0))), 700);
    return at(5000 - device.scrolled, 100);
  });
  Object.defineProperty(document, 'scrollingElement', { configurable: true, value: { get scrollTop() { return device.scrolled; }, scrollBy: ({ top }) => (device.scrolled += top) } });
  window.history.replaceState(null, '', '/iron-house');
});
afterEach(() => {
  cleanup();
  delete document.scrollingElement;
  delete navigator.deviceMemory;
  window.history.scrollRestoration = 'auto';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const memory = (gb) => Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: gb });
const draw = (page, more = {}) => {
  const photos = page.photos.map((p) => ({ ...p, key: p.id, src: `/photos/${p.id}`, alt: `Photo ${p.id}` }));
  return render(<GymPageView page={page} photos={photos} logoSrc={null} send={() => {}} {...more} />);
};
const root = () => document.querySelector('.pg-in');
const motion = () => root().dataset.motion;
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
  'the first moments of movement stutter': (page) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    draw(page);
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
  it.each(Object.keys(ROADS))('%s: exactly what the same website gives in Clean, every price and Join there', (road) => {
    draw({ ...WHOLE, look: 'clean' });
    const clean = given();
    cleanup();
    ROADS[road]({ ...WHOLE, look });
    expect(motion()).toBe('off');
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
    expect(motion()).toBe(want);
    // Whichever it is, nothing moves under the visitor.
    expect(device.scrolled).toBe(scrolled);
  });

  it('smooth from its first frames, it goes on moving, whatever comes after', () => {
    draw(page);
    scrolling(17);
    scrolling(60);
    rests();
    expect(motion()).toBe('on');
  });

  it('stutters under a finger that keeps moving: it stays as it is until the page rests, and only then stands still', () => {
    draw(page);
    scrolling(40);
    for (let i = 0; i < 20; i += 1) {
      act(() => vi.advanceTimersByTime(100));
      scrollTo(device.scrolled + 5);
    }
    expect(motion()).toBe('on');
    rests();
    expect(motion()).toBe('off');
  });

  it('the stutter shows only once the finger has stopped, while the page still glides: it stands still all the same', () => {
    draw(page);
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
  ])('it stands still with the visitor %s: what they look at does not move', (_, scrolled, stood) => {
    draw(page);
    scrolling(40);
    scrollTo(scrolled);
    expect(top('.pg-pin')).toBe(stood);
    rests();
    expect(motion()).toBe('off');
    expect(top('.pg-pin')).toBe(stood);
    expect(top('.pg-tall')).toBe(stood);
  });

  it('gone to another page and back, or reloaded: the visitor is where they were, not five screens further down', () => {
    draw(page);
    // Something else keeps its own word there: it is left alone.
    window.history.replaceState({ usr: 'theirs' }, '');
    scrolling(17);
    scrollTo(4500);
    rests();
    expect(window.history.scrollRestoration).toBe('manual');
    expect(window.history.state).toEqual({ usr: 'theirs', kwazoPast: -933 });
    // The page comes back as it first arrives: at its top, one screen tall there.
    const { state } = window.history;
    cleanup();
    device.scrolled = 0;
    window.history.replaceState(state, '');
    draw(page);
    expect(motion()).toBe('off');
    expect(top('.pg-tall')).toBe(-933);
    expect(window.history.state).toEqual({ usr: 'theirs' });
    expect(window.history.scrollRestoration).toBe('auto');
  });

  it('back at a page left on its first screen: it starts again from its first picture; one scrolled before its code came is left there', () => {
    draw(page);
    scrolling(17, 60);
    scrollTo(1200);
    rests();
    expect(window.history.state?.kwazoPast).toBeUndefined();
    cleanup();
    window.history.replaceState({ kwazoPast: -900 }, '');
    device.scrolled = 300;
    draw(page);
    expect([motion(), device.scrolled]).toEqual(['off', 300]);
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

describe('a look that does not move', () => {
  it('says nothing of moving, and leaves the browser’s own place alone', () => {
    draw({ ...WHOLE, look: 'clean' });
    expect(root().hasAttribute('data-motion')).toBe(false);
    expect(window.history.scrollRestoration).toBe('auto');
  });
});
