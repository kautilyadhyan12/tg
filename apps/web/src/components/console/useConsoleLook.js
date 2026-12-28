import { useLayoutEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { deviceStore } from '../../context/sharedComputer';
import { LOOK_KEY, consoleLook, readLook, writeLook } from '../../pages/console/consoleLook';

const LIGHT = '(prefers-color-scheme: light)';
const listeners = new Set();
/** The choice in a browser that keeps nothing (a private window): held until the page is opened again. */
let held = null;

const deviceIsLight = () => globalThis.matchMedia?.(LIGHT)?.matches === true;
const choiceNow = () => readLook(deviceStore()) ?? held ?? 'dark';

function subscribe(changed) {
  // Another tab of this browser chose, or the device went from day to night.
  const onStorage = (event) => {
    if (event.key === LOOK_KEY || event.key === null) changed();
  };
  const device = globalThis.matchMedia?.(LIGHT);
  listeners.add(changed);
  window.addEventListener('storage', onStorage);
  device?.addEventListener?.('change', changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener('storage', onStorage);
    device?.removeEventListener?.('change', changed);
  };
}

function chooseLook(choice) {
  held = choice;
  writeLook(deviceStore(), choice);
  for (const changed of listeners) changed();
}

/** What this person chose on this device (`light`, `dark` or `auto`), and how they choose another. */
export function useLookChoice() {
  return [useSyncExternalStore(subscribe, choiceNow), chooseLook];
}

/** The look the console is drawn in on this device now, `light` or `dark`. */
export function useLook() {
  const { search } = useLocation();
  const [choice] = useLookChoice();
  const light = useSyncExternalStore(subscribe, deviceIsLight);
  return consoleLook(choice, light, search, import.meta.env.DEV);
}

/** The same, for a whole page drawn in it: while it is on screen the browser's own page takes the look too, for what
 *  shows past the page's end, its scroll bar, and the controls the browser draws. */
export function useConsoleLook() {
  const look = useLook();
  useLayoutEffect(() => {
    const page = document.documentElement;
    page.dataset.consoleLook = look;
    return () => {
      delete page.dataset.consoleLook;
    };
  }, [look]);
  return look;
}
