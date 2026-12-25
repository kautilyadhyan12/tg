// HOW A MOVING DESIGN MOVES, AND WHEN IT DOES NOT (ROADMAP Stage 2 item 29, Q13 and Q14-b; spec Part 3 §16.11): what every one
// of them shares. Nothing here draws or hides a word by itself: the page is whole and readable before this runs, and stays so
// where it cannot run.
//
// THE RULE (Q14-b): the page arrives as a still picture, one screen tall, with the prices right under it. It moves only once its
// code is there, and only for a visitor who is still at its top, so nothing changes under a finger. It stays a still picture
// where the device asks for less motion, on a weak phone, and once the first moments of movement stutter. The styles draw the
// still picture unless `data-motion` on the page says `on`, and every piece of movement below asks `useMoves` first: a new
// design made of these pieces keeps the rule without a line of its own.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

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

/** `on`: whether the design moves now. `frame(ms)`: told how long each frame of movement took. `rest()`: told that the design cannot
 *  move here after all. Still, unless the page says. */
const Motion = createContext({ on: false, frame: () => {}, rest: () => {} });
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

/** Where a visitor who had read past the first screen was, kept with the page's own place in the browser's history, and kept up as
 *  long as the page is open. Back and Reload bring the page as it arrives, one screen tall there: left while it moved, six
 *  screens tall, the browser's own place would be five screens too far down. */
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

/** Whether the address sends the visitor to a part of the page, where the browser may still be gliding: a press before the page's
 *  code came, or a link opened at that part. */
const sentToAPart = () => /^#pg-/.test(window.location.hash) && window.location.hash !== '#pg-top' && document.getElementById(window.location.hash.slice(1)) !== null;

/** Runs `then` each time the page has rested a moment after being scrolled or its window changed size, and, with `now`, a moment
 *  from now if it is at rest already; never while `held()`. Returns what ends it. One listener for good, since it runs at every
 *  scroll of a page that is moving. */
function atRest(then, { now = false, held = () => false } = {}) {
  let timer;
  const rested = () => {
    if (held()) timer = setTimeout(rested, 160);
    else then();
  };
  const again = () => {
    clearTimeout(timer);
    timer = setTimeout(rested, 160);
  };
  document.addEventListener('scroll', again, { capture: true, passive: true });
  window.addEventListener('resize', again);
  if (now) again();
  return () => {
    clearTimeout(timer);
    document.removeEventListener('scroll', again, { capture: true });
    window.removeEventListener('resize', again);
  };
}

const heldIn = (page) => page?.querySelector('.pg-tall') ?? null;
const topOf = (el) => el?.getBoundingClientRect().top ?? null;
const inSight = (el) => el !== null && el.getBoundingClientRect().bottom > 0;

/** The page's parts under its first screen. */
const PARTS = '.pg-main, .pg-wrap > *, .pg-footer';
/** A line just under the bar: the part it crosses is the one being read. */
const READING_PX = 100;

/** What the visitor is looking at, by the page itself and not by how far down it is: how far through the first screen, or which
 *  part and how far into it. Returns how far to scroll to be there again once the window has changed its shape: a phone turned on
 *  its side holds nothing, and the page is five screens shorter above whoever has read past them. */
function lookingAt(page, tall, pin) {
  const through = heldAt(tall, pin);
  const { top: pinTop, bottom: pinBottom } = pin.getBoundingClientRect();
  if (pinBottom > READING_PX) {
    return () => (through === 0 ? 0 : topOf(tall) - pinTop + through * (tall.offsetHeight - pin.offsetHeight));
  }
  const part = [...page.querySelectorAll(PARTS)].filter((el) => topOf(el) <= READING_PX).at(-1);
  // Between the first screen and the first part.
  if (part === undefined) return () => tall.getBoundingClientRect().bottom - pinBottom;
  const { top, height } = part.getBoundingClientRect();
  // Its top is in sight, or as good as: its heading stays where it is.
  if (top > -8) return () => topOf(part) - top;
  const into = (READING_PX - top) / Math.max(1, height);
  return () => {
    const now = part.getBoundingClientRect();
    return now.top + into * now.height - READING_PX;
  };
}

/** The rule at the top of this file, for one page. `state()` is undefined until it is known, then:
 *  `on`: it moves;
 *  `off`: the still picture, whole;
 *  `arrived`: still, and its first screen as it arrived while that is in sight. On a computer the page arrives close up on its first
 *  picture, and the whole of it takes that place only once nobody is looking at it. */
function motionRule() {
  let state;
  /** Whether it is still because its design could not be drawn, or stuttered. */
  let gaveUp = false;
  /** The look it was last decided for. */
  let decided;
  let page = null;
  let judge = null;
  /** Where the held screen stood in the window before the page became one screen tall: it is put back there. */
  let stood = null;
  let waiting = () => {};
  let fingers = 0;
  const told = new Set();
  const set = (next, gives = false) => {
    if (next === state && gives === gaveUp) return;
    state = next;
    gaveUp = gives;
    for (const tell of told) tell();
  };
  /** Still from now on. Never under a finger, moving or resting on the glass: once it is lifted and the page rests. */
  const rest = () => {
    judge = null;
    waiting();
    waiting = atRest(
      () => {
        waiting();
        if (state !== 'on') return;
        stood = topOf(heldIn(page)?.firstElementChild);
        set('off', true);
      },
      { now: true, held: () => fingers > 0 },
    );
  };
  return {
    state: () => state,
    gaveUp: () => gaveUp,
    subscribe: (tell) => {
      told.add(tell);
      return () => told.delete(tell);
    },
    decide(root, { look, moving, preview, anyway }) {
      page = root;
      judge = null;
      // Another look: the rest the last one asked for, and has not had yet, is not this one's.
      if (look !== decided) waiting();
      decided = look;
      if (!moving) return set(undefined);
      const tall = heldIn(root);
      const less = lessMotion();
      const place = preview ? null : placeKept();
      const down = scrollerOf(root).scrollTop;
      if (anyway || (!less && (preview || (!weakDevice() && place === null && !sentToAPart() && down <= TOP_PX)))) {
        if (!preview) judge = frameJudge(() => document.readyState === 'complete');
        return set('on');
      }
      if (state === 'on') stood = topOf(tall?.firstElementChild);
      // Back at a page they had read down: put where they were, unless they have begun to do something here since.
      else if (down < 1 && !sentToAPart() && navigator.userActivation?.hasBeenActive !== true) stood = place;
      const asItCame = (state === undefined || state === 'arrived') && !less && stood === null && inSight(tall);
      return set(asItCame ? 'arrived' : 'off');
    },
    /** The page has just become a still one, one screen tall: what the visitor was looking at stays where it was. */
    putBack() {
      const tall = heldIn(page);
      if (tall !== null && stood !== null) {
        const by = topOf(tall) - stood;
        if (Math.abs(by) >= 1) scrollerOf(tall).scrollBy({ top: by, behavior: 'instant' });
      }
      stood = null;
    },
    frame(ms) {
      const said = judge?.(ms) ?? null;
      if (said === 'slow') rest();
      else if (said === 'smooth') judge = null;
    },
    rest,
    /** While the page is open: where the visitor is, kept for Back and Reload each time they stop, and whether the browser may put
     *  them back by itself. It may while the page is as tall as it arrives: still, or in a window where nothing is held, or in a
     *  design that holds nothing. While it moves, a window of another shape leaves them at what they were looking at. Returns what
     *  ends it. */
    watch() {
      /** What they were looking at when the page last looked, and the page's own shape then: its width and its first screen's
       *  height. Only another shape moves anybody: a phone's browser says `resize` as well when its address bar hides or comes
       *  back, which their own scrolling does, and that changes neither. */
      let seen = null;
      let soon = 0;
      const shape = () => `${page.clientWidth} ${heldIn(page).offsetHeight}`;
      const sized = () => {
        if (seen === null || shape() === seen.shape) return;
        const by = seen.toThere();
        seen.shape = shape();
        if (Math.abs(by) >= 1) scrollerOf(page).scrollBy({ top: by, behavior: 'instant' });
      };
      const look = () => {
        // A shape the window has not told of yet: they are put back first, or they would be noted at the wrong place.
        sized();
        const tall = heldIn(page);
        seen = state === 'on' && tall !== null ? { shape: shape(), toThere: lookingAt(page, tall, tall.firstElementChild) } : null;
      };
      /** While they scroll it looks again five times a second, for whoever turns their phone before they stop. */
      const scrolled = () => {
        if (soon !== 0) return;
        soon = setTimeout(() => {
          soon = 0;
          look();
        }, 200);
      };
      const note = () => {
        look();
        const tall = heldIn(page);
        const pin = tall?.firstElementChild ?? null;
        const taller = state === 'on' && pin !== null && tall.offsetHeight - pin.offsetHeight > 1;
        window.history.scrollRestoration = taller ? 'manual' : 'auto';
        const past = taller ? heldAt(tall, pin) === 1 : pin !== null && scrollerOf(page).scrollTop > TOP_PX;
        keepPlace(past ? Math.round(topOf(pin)) : null);
        if (state === 'arrived' && !inSight(tall)) set('off');
      };
      const touched = (e) => {
        fingers = e.touches.length;
      };
      const TOUCHES = ['touchstart', 'touchend', 'touchcancel'];
      for (const type of TOUCHES) document.addEventListener(type, touched, { capture: true, passive: true });
      note();
      window.addEventListener('resize', sized);
      document.addEventListener('scroll', scrolled, { capture: true, passive: true });
      const off = atRest(note);
      return () => {
        off();
        clearTimeout(soon);
        document.removeEventListener('scroll', scrolled, { capture: true });
        window.removeEventListener('resize', sized);
        for (const type of TOUCHES) document.removeEventListener(type, touched, { capture: true });
        window.history.scrollRestoration = 'auto';
      };
    },
    stop: () => waiting(),
  };
}
const notKnown = () => undefined;
const notYet = () => false;

/** The rule for the page in `root`. `look`: its look, decided for anew when another is picked; `moving`: that look is one that moves.
 *  `preview`: Your website, where the owner sees what most visitors see, so only a device that asks for less motion stands still.
 *  `anyway`: the owner pressed to see it move all the same; `again`: how often they pressed to try once more. Returns `state`, for the
 *  page's `data-motion`, `gaveUp`, whether it is still because it could not be shown moving, and `moves`, for the pieces in it
 *  (`MotionProvider`). */
export function useMotion(root, { look, moving, preview = false, anyway = false, again = 0 }) {
  const [rule] = useState(motionRule);
  const state = useSyncExternalStore(rule.subscribe, rule.state, notKnown);
  const gaveUp = useSyncExternalStore(rule.subscribe, rule.gaveUp, notYet);
  const less = useLessMotion();
  useLayoutEffect(() => rule.decide(root.current, { look, moving, preview, anyway }), [rule, root, look, moving, preview, anyway, again, less]);
  useLayoutEffect(() => {
    if (state === 'off') rule.putBack();
  }, [rule, state]);
  useEffect(() => (state !== undefined && !preview ? rule.watch() : undefined), [rule, state, preview]);
  useEffect(() => rule.stop, [rule]);
  return { state, gaveUp, moves: useMemo(() => ({ on: state === 'on', frame: rule.frame, rest: rule.rest }), [state, rule]) };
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

/** Where `el` hears the mouse. In Your website a Change button lies over each part of the page and takes the mouse, so what follows the
 *  mouse there listens on the part, button and all; on the website itself, on `el`. */
export const hearsMouse = (el) => el.closest('[data-covered]') ?? el;

/** Moves a band with the page as it goes past, 0 as it comes in at the foot of the window, 1 as it leaves at the top: `--sp` on it,
 *  or `paint(band, sp)` where the design draws it itself (null: as the styles have it). While the design does not move, the band
 *  stands where the styles draw it. */
export function useGoingPast(ref, paint = null) {
  const { on } = useMoves();
  useEffect(() => {
    const el = ref.current;
    if (!on || el === null || typeof requestAnimationFrame === 'undefined') return undefined;
    let turn = 0;
    const past = () => {
      turn = 0;
      const box = el.getBoundingClientRect();
      const tall = window.innerHeight;
      if (box.bottom < -40 || box.top > tall + 40) return;
      const sp = clamp((tall - box.top) / Math.max(1, tall + box.height));
      if (paint === null) el.style.setProperty('--sp', sp.toFixed(4));
      else paint(el, sp);
    };
    const wake = () => {
      if (turn === 0) turn = requestAnimationFrame(past);
    };
    wake();
    document.addEventListener('scroll', wake, { capture: true, passive: true });
    window.addEventListener('resize', wake);
    return () => {
      document.removeEventListener('scroll', wake, { capture: true });
      window.removeEventListener('resize', wake);
      cancelAnimationFrame(turn);
      if (paint === null) el.style.removeProperty('--sp');
      else paint(el, null);
    };
  }, [ref, on, paint]);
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

/** The keyboard on one of the first picture's buttons while the view is on another picture: back to the start, where the
 *  button can be seen. A press by a mouse or a finger lands on one in sight, and nothing moves from under it. A visitor back
 *  from another tab or window is where they were: the browser tells the button it left again, which is no keyboard. */
export function useBackToStart(tall) {
  const leftOn = useRef(null);
  useEffect(() => {
    const leaving = () => {
      leftOn.current = document.activeElement;
    };
    window.addEventListener('blur', leaving);
    return () => window.removeEventListener('blur', leaving);
  }, []);
  return (e) => {
    const cameBack = e.target === leftOn.current;
    leftOn.current = null;
    if (cameBack || !e.target.matches(':focus-visible') || heldAt(tall.current, tall.current.firstElementChild) === 0) return;
    tall.current.scrollIntoView?.({ behavior: 'instant', block: 'start' });
  };
}
