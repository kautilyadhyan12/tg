import { useCallback, useEffect, useState } from 'react';

// THE MENU'S TWO WIDTHS (spec Part 3 §17.13): wide, or slim with a picture over each page's name. A tablet held
// upright opens slim and anything wider opens wide, until the person presses the top of the menu. This device keeps
// which of the two they changed, each by itself, so a choice made on a laptop's whole window is not a tablet's too.
// A browser that keeps nothing (a private window) still changes until the page is opened again.
const TABLET = '(min-width: 768px) and (max-width: 1023px) and (min-height: 600px)';
export const WIDTH_KEY = 'kwazo.console.menuWidth';
const WINDOWS = ['computer', 'tablet'];

export function readChanged(storage) {
  try {
    const kept = JSON.parse(storage?.getItem(WIDTH_KEY) ?? '[]');
    return Array.isArray(kept) ? WINDOWS.filter((w) => kept.includes(w)) : [];
  } catch {
    return [];
  }
}

const isTablet = () => typeof window.matchMedia === 'function' && window.matchMedia(TABLET).matches;

/** Whether the menu is slim now, and what turns it. */
export function useSlimMenu(storage) {
  const [tablet, setTablet] = useState(isTablet);
  const [changed, setChanged] = useState(() => readChanged(storage));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const list = window.matchMedia(TABLET);
    const on = () => setTablet(list.matches);
    on();
    list.addEventListener('change', on);
    return () => list.removeEventListener('change', on);
  }, []);
  const here = tablet ? 'tablet' : 'computer';
  const turn = useCallback(() => {
    const next = changed.includes(here) ? changed.filter((w) => w !== here) : [...changed, here];
    setChanged(next);
    try {
      storage?.setItem(WIDTH_KEY, JSON.stringify(next));
    } catch {
      // Not kept on this device.
    }
  }, [changed, here, storage]);
  return [changed.includes(here) ? !tablet : tablet, turn];
}
