import { useLayoutEffect } from 'react';

/** How tall a list beside a form may be: from where its top is now to the window's bottom, so its last line can always be
 *  scrolled to without moving the page; never less than `least`. */
export function roomBelow(top, windowHeight, gap = 24, least = 200) {
  return Math.max(least, Math.round(windowHeight - Math.max(top, 0) - gap));
}

/** Keeps `--fit` on `el` (a list, from a state it sets as its `ref`) as that room: when it opens, when the page scrolls,
 *  when the window or what is above it changes. The stylesheet uses it only where the list stands beside its form. */
export function useFitWindow(el) {
  useLayoutEffect(() => {
    if (el === null) return undefined;
    const fit = () => {
      el.style.setProperty('--fit', `${String(roomBelow(el.getBoundingClientRect().top, window.innerHeight))}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, { passive: true });
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    sizes?.observe(document.body);
    return () => {
      window.removeEventListener('resize', fit);
      window.removeEventListener('scroll', fit);
      sizes?.disconnect();
    };
  }, [el]);
}
