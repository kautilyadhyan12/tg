import { useCallback, useEffect, useState } from 'react';

// THE COLLAPSED MENU (spec Part 3 §17.13). A tablet held upright opens with it and anything wider opens with the whole
// menu, until the person presses the top of the menu. This device keeps which of the two they changed, each by itself,
// so a choice made on a laptop's whole window is not a tablet's too. A browser that keeps nothing (a private window)
// still changes until the page is opened again.
// On a computer it is pictures, with a page's name beside the pointer; where nothing can point (touch) or on a tablet's
// width each name is under its picture (`named`).
const TABLET = '(min-width: 768px) and (max-width: 1023px) and (min-height: 600px)';
const NO_POINTER = '(hover: none)';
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

const matches = (query) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches;

function useMatches(query) {
  const [is, setIs] = useState(() => matches(query));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const list = window.matchMedia(query);
    const on = () => setIs(list.matches);
    on();
    list.addEventListener('change', on);
    return () => list.removeEventListener('change', on);
  }, [query]);
  return is;
}

/** Whether the menu is collapsed now, whether its names show, and what turns it. */
export function useSlimMenu(storage) {
  const tablet = useMatches(TABLET);
  const touch = useMatches(NO_POINTER);
  const [changed, setChanged] = useState(() => readChanged(storage));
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
  return { slim: changed.includes(here) ? !tablet : tablet, named: tablet || touch, turn };
}
