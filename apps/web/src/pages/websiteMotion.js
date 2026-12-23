// HOW A MOVING DESIGN MOVES, AND WHEN IT DOES NOT (ROADMAP Stage 2 item 29, Q13 and Q14-b; spec Part 3 §16.11): what every one
// of them shares. Nothing here draws or hides a word by itself: the page is whole and readable before this runs, and stays so
// where it cannot run.
//
// THE RULE (Q14-b): the page arrives as a still picture, one screen tall, with the prices right under it. It moves only once its
// code is there, and only for a visitor who is still at its top, so nothing changes under a finger. It stays a still picture
// where the device asks for less motion, on a weak phone, and once the first moments of movement stutter. The styles draw the
// still picture unless `data-motion` on the page says `on`, and every piece of movement below asks `useMoves` first: a new
// design made of these pieces keeps the rule without a line of its own.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';

const clamp = (x) => Math.min(1, Math.max(0, x));
export const ease = (k) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};

/** How far the visitor has scrolled through a held first screen, 0 to 1: how far the screen that is held (`pin`) has come
 *  down the tall box it is held in. Read from the two boxes alone, so it holds in the page's own window and in the website
 *  builder, where the website scrolls inside a box of its own. */
export function heldAt(tall, pin) {
  const room = tall.offsetHeight - pin.offsetHeight;
  if (room <= 1) return 0;
  const p = clamp((pin.getBoundingClientRect().top - tall.getBoundingClientRect().top) / room);
  return Number.isFinite(p) ? p : 0;
}

const LESS = '(prefers-reduced-motion: reduce)';
/** Whether the device asks for less motion, now. */
export const lessMotion = () => typeof window !== 'undefined' && window.matchMedia?.(LESS)?.matches === true;
const lessChanged = (tell) => {
  const asked = window.matchMedia?.(LESS);
  asked?.addEventListener?.('change', tell);
  return () => asked?.removeEventListener?.('change', tell);
};
/** The same, kept up as the device's setting is changed; false while the server draws the page. */
export const useLessMotion = () => useSyncExternalStore(lessChanged, lessMotion, () => false);

/** A phone with 2 GB of memory or less, where its browser says so (Chrome and Edge do; a phone whose browser does not say is
 *  told by its first frames). */
export const weakDevice = () => typeof navigator !== 'undefined' && (navigator.deviceMemory ?? 8) <= 2;

/** The first frames that are counted, and how long they may take together, in milliseconds: a phone that makes fewer than 48 a
 *  second stands still. The designs that stuttered in Q14's measuring made 27 to 41 a second, those that did not 51 to 58; a
 *  design must reach 45 over its whole page (`tools/website-speed-limits.mjs`), and a phone gets hotter, never faster. */
const FRAMES = 48;
const FRAMES_MS = 1000;
/** One pause, a photo being unpacked say, counts for this much at most. */
const PAUSE_MS = 100;
/** The frames while the movement starts are not counted. */
const STARTING = 3;

/** Reads the first frames of movement, one at a time, by how long each took: 'slow' or 'smooth' once it can tell, null until
 *  then. `loaded`: whether the page has finished loading. A stutter while it has not is forgiven once, since the phone is
 *  busy with the page itself. */
export function frameJudge(loaded = () => true) {
  let seen = 0;
  let spent = 0;
  let forgiven = false;
  return (ms) => {
    seen += 1;
    if (seen <= STARTING) return null;
    spent += Math.min(ms, PAUSE_MS);
    if (spent > FRAMES_MS) {
      if (forgiven || loaded()) return 'slow';
      forgiven = true;
      seen = 0;
      spent = 0;
      return null;
    }
    return seen - STARTING >= FRAMES ? 'smooth' : null;
  };
}

/** `on`: whether the design moves now. `frame(ms)`: told how long each frame of movement took. Still, unless the page says. */
const Motion = createContext({ on: false, frame: () => {} });
export const MotionProvider = Motion.Provider;
export const useMoves = () => useContext(Motion);

/** What the page scrolls in: its own window, or the box the website is drawn in (Your website). */
function scrollerOf(el) {
  for (let up = el.parentElement; up !== null && up !== document.body; up = up.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
  }
  return document.scrollingElement ?? document.documentElement;
}
/** How far down still counts as the top: less than the space under the first screen, so nothing that can be read has come in
 *  at the foot of the window and would be pushed out again. */
const TOP_PX = 48;

/** Where a visitor who had read past the first screen was, kept with the page's own place in the browser's history: Back and
 *  Reload bring the page as it arrives, one screen tall there and not six, and the browser's own place would be five screens
 *  too far down. */
const PLACE = 'kwazoPast';
const placeKept = () => {
  const at = window.history.state?.[PLACE];
  return typeof at === 'number' ? at : null;
};
function keepPlace(at) {
  if (placeKept() === at) return;
  const others = { ...window.history.state };
  delete others[PLACE];
  window.history.replaceState(at === null ? others : { ...others, [PLACE]: at }, '');
}

/** Runs `then` each time the page has rested a moment after being scrolled, and, with `now`, a moment from now if it is at rest
 *  already. Returns what ends it. One listener for good, since it runs at every scroll of a page that is moving. */
function atRest(then, now = false) {
  let timer;
  const scrolled = () => {
    clearTimeout(timer);
    timer = setTimeout(then, 160);
  };
  document.addEventListener('scroll', scrolled, { capture: true, passive: true });
  if (now) scrolled();
  return () => {
    clearTimeout(timer);
    document.removeEventListener('scroll', scrolled, { capture: true });
  };
}

const heldIn = (page) => page?.querySelector('.pg-tall') ?? null;
const topOf = (el) => el?.getBoundingClientRect().top ?? null;

/** The rule at the top of this file, for one page: `state()` is `on`, `off`, or undefined until it is known. */
function motionRule() {
  let state;
  let page = null;
  let judge = null;
  /** Where the held screen stood in the window before the page became one screen tall: it is put back there. */
  let stood = null;
  let waiting = () => {};
  const told = new Set();
  const set = (next) => {
    if (next === state) return;
    state = next;
    for (const tell of told) tell();
  };
  return {
    state: () => state,
    subscribe: (tell) => {
      told.add(tell);
      return () => told.delete(tell);
    },
    decide(root, { moving, preview, anyway }) {
      page = root;
      judge = null;
      if (!moving) return set(undefined);
      const place = preview ? null : placeKept();
      const atTop = scrollerOf(root).scrollTop <= TOP_PX;
      if (anyway || (!lessMotion() && (preview || (!weakDevice() && place === null && atTop)))) {
        if (!preview) judge = frameJudge(() => document.readyState === 'complete');
        return set('on');
      }
      if (state === 'on') stood = topOf(heldIn(root)?.firstElementChild);
      else if (atTop) stood = place;
      return set('off');
    },
    /** The page has just become a still one, one screen tall: what the visitor was looking at stays where it was. */
    putBack(preview) {
      const tall = heldIn(page);
      if (tall !== null && stood !== null) {
        const by = topOf(tall) - stood;
        if (Math.abs(by) >= 1) scrollerOf(tall).scrollBy({ top: by, behavior: 'instant' });
      }
      stood = null;
      if (!preview) keepPlace(null);
    },
    frame(ms) {
      const said = judge?.(ms) ?? null;
      if (said === null) return;
      judge = null;
      if (said === 'smooth') return;
      // Never under a moving finger: once the page rests.
      waiting();
      waiting = atRest(() => {
        waiting();
        if (state !== 'on') return;
        stood = topOf(heldIn(page)?.firstElementChild);
        set('off');
      }, true);
    },
    /** While it moves, where the visitor is is kept for Back and Reload, each time they stop. Returns what ends it. */
    keepingPlace() {
      window.history.scrollRestoration = 'manual';
      const off = atRest(() => {
        const tall = heldIn(page);
        const pin = tall?.firstElementChild ?? null;
        if (pin !== null) keepPlace(heldAt(tall, pin) === 1 ? Math.round(topOf(pin)) : null);
      });
      return () => {
        off();
        window.history.scrollRestoration = 'auto';
      };
    },
    stop: () => waiting(),
  };
}
const notKnown = () => undefined;

/** The rule for the page in `root`. `moving`: its look is one that moves. `preview`: Your website, where the owner sees what
 *  most visitors see, so only a device that asks for less motion stands still. `anyway`: the owner pressed to see it move all the
 *  same. Returns `state`, for the page's `data-motion`, and `moves`, for the pieces in it (`MotionProvider`). */
export function useMotion(root, { moving, preview = false, anyway = false }) {
  const [rule] = useState(motionRule);
  const state = useSyncExternalStore(rule.subscribe, rule.state, notKnown);
  const less = useLessMotion();
  useLayoutEffect(() => rule.decide(root.current, { moving, preview, anyway }), [rule, root, moving, preview, anyway, less]);
  useLayoutEffect(() => {
    if (state === 'off') rule.putBack(preview);
  }, [rule, state, preview]);
  useEffect(() => (state === 'on' && !preview ? rule.keepingPlace() : undefined), [rule, state, preview]);
  useEffect(() => rule.stop, [rule]);
  return { state, moves: useMemo(() => ({ on: state === 'on', frame: rule.frame }), [state, rule]) };
}

/** Holds the first screen while `paint(p, moving)` moves it on, 0 to 1, a little behind the scroll so it glides. It starts at 0,
 *  as the page arrived, and glides from there for a visitor who scrolled before its code came. It runs only while something
 *  moves: standing still, the page asks nothing of the visitor's device. While the design does not move, or no longer does,
 *  the screen is as the styles draw it. */
export function useHeldScreen(ref, paint) {
  const { on, frame } = useMoves();
  useLayoutEffect(() => {
    const tall = ref.current;
    const pin = tall?.firstElementChild ?? null;
    if (!on || pin === null || typeof requestAnimationFrame === 'undefined') return undefined;
    let p = 0;
    let turn = 0;
    let last = 0;
    /** What was painted last: past the held screen nothing changes, and nothing is painted again. */
    let was = '';
    const step = (now) => {
      const want = heldAt(tall, pin);
      const frames = last === 0 ? 1 : Math.min(6, (now - last) / 16.7);
      if (last !== 0) frame(now - last);
      last = now;
      p += (want - p) * (1 - 0.91 ** frames);
      if (Math.abs(want - p) < 0.0005) p = want;
      const moving = p !== want;
      if (was !== `${p} ${moving}`) paint(p, moving);
      was = `${p} ${moving}`;
      turn = moving ? requestAnimationFrame(step) : 0;
      if (!moving) last = 0;
    };
    const wake = () => {
      if (turn === 0) turn = requestAnimationFrame(step);
    };
    paint(p, false);
    wake();
    document.addEventListener('scroll', wake, { capture: true, passive: true });
    // A window or a frame of another size: drawn again where it stands, and its place, which the new size moved, worked out again.
    const sized =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            paint(p, turn !== 0);
            wake();
          });
    sized?.observe(pin);
    return () => {
      document.removeEventListener('scroll', wake, { capture: true });
      sized?.disconnect();
      cancelAnimationFrame(turn);
      paint(0, false);
    };
  }, [ref, paint, on, frame]);
}

/** Moves a band with the page as it goes past: `--sp` on it, 0 as it comes in at the foot of the window, 1 as it leaves at the
 *  top. While the design does not move, the band stands where the styles draw it. */
export function useGoingPast(ref) {
  const { on } = useMoves();
  useEffect(() => {
    const el = ref.current;
    if (!on || el === null || typeof requestAnimationFrame === 'undefined') return undefined;
    let turn = 0;
    const paint = () => {
      turn = 0;
      const box = el.getBoundingClientRect();
      const tall = window.innerHeight;
      if (box.bottom < -40 || box.top > tall + 40) return;
      el.style.setProperty('--sp', clamp((tall - box.top) / Math.max(1, tall + box.height)).toFixed(4));
    };
    const wake = () => {
      if (turn === 0) turn = requestAnimationFrame(paint);
    };
    wake();
    document.addEventListener('scroll', wake, { capture: true, passive: true });
    window.addEventListener('resize', wake);
    return () => {
      document.removeEventListener('scroll', wake, { capture: true });
      window.removeEventListener('resize', wake);
      cancelAnimationFrame(turn);
      el.style.removeProperty('--sp');
    };
  }, [ref, on]);
}

/** Each piece of the page named by `pieces` comes in once, the design's own way, as the visitor reaches it (`data-rise`, the
 *  styles'). Only a piece still under the window waits: what is on the screen already, or has been passed, is never
 *  taken away, and with no way to tell when a piece is reached nothing waits at all. `pieces` null: nothing comes in. */
export function useComingIn(ref, pieces) {
  useEffect(() => {
    const root = ref.current;
    if (root === null || pieces === null || typeof IntersectionObserver === 'undefined') return undefined;
    const watch = new IntersectionObserver(
      (seen) => {
        for (const one of seen) {
          if (!one.isIntersecting) continue;
          one.target.dataset.rise = 'in';
          watch.unobserve(one.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    );
    const waiting = [...root.querySelectorAll(pieces)].filter((el) => el.getBoundingClientRect().top > window.innerHeight);
    for (const el of waiting) {
      const place = [...(el.parentElement?.children ?? [])].indexOf(el);
      el.style.setProperty('--i', String(place % 4));
      el.dataset.rise = 'wait';
      watch.observe(el);
    }
    return () => {
      watch.disconnect();
      for (const el of waiting) delete el.dataset.rise;
    };
  }, [ref, pieces]);
}
