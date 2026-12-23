// HOW A MOVING DESIGN MOVES (ROADMAP Stage 2 item 29, Q13; spec Part 3 §16.11): what every one of them shares. Nothing here
// draws or hides a word by itself: the page is whole and readable before this runs, and stays so where it cannot run.
import { useEffect } from 'react';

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

/** Holds the first screen while `paint(p, moving)` moves it on, 0 to 1, a little behind the scroll so it glides. It starts at 0,
 *  as the page arrived, and glides from there for a visitor who scrolled before its code came. It runs only while something
 *  moves: standing still, the page asks nothing of the visitor's device. */
export function useHeldScreen(ref, paint) {
  useEffect(() => {
    const tall = ref.current;
    const pin = tall?.firstElementChild ?? null;
    if (pin === null || typeof requestAnimationFrame === 'undefined') return undefined;
    let p = 0;
    let turn = 0;
    let last = 0;
    const step = (now) => {
      const want = heldAt(tall, pin);
      const frames = last === 0 ? 1 : Math.min(6, (now - last) / 16.7);
      last = now;
      p += (want - p) * (1 - 0.91 ** frames);
      if (Math.abs(want - p) < 0.0005) p = want;
      const moving = p !== want;
      paint(p, moving);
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
    };
  }, [ref, paint]);
}

/** Moves a band with the page as it goes past: `--sp` on it, 0 as it comes in at the foot of the window, 1 as it leaves at the
 *  top. */
export function useGoingPast(ref) {
  useEffect(() => {
    const el = ref.current;
    if (el === null || typeof requestAnimationFrame === 'undefined') return undefined;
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
    };
  }, [ref]);
}

/** Each piece of the page named by `pieces` comes in once, the design's own way, as the visitor reaches it (`data-rise`, the
 *  styles' `--rise`). Only a piece still under the window waits: what is on the screen already, or has been passed, is never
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
