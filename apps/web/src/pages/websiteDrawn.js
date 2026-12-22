// A BUSINESS'S WEBSITE THAT ARRIVES ALREADY DRAWN (ROADMAP Stage 2 item 29, Q14-a; spec Part 3 §16.11).
//
// The server draws the page with this same component before sending it (`websiteDraw.jsx`), so a visitor reads the name,
// the prices and Join at once, while the page's code is still on its way. When the code comes it takes over what is already
// on the screen (`websiteMain.jsx`). For that its first drawing must be word for word the server's, so the visitor's own clock
// waits until the code has taken over, and days stay in the language the server wrote them in; and what the visitor did
// meanwhile (pressed Join, typed in the form) is kept.
import { useSyncExternalStore } from 'react';

const never = () => () => {};
const yes = () => true;
const no = () => false;

/** Whether the page's code is running this part of it: false while the server draws it and in the code's first drawing over
 *  the server's, true from then on; true at once on a page nobody drew beforehand (the console's, the preview's). */
export const useLive = () => useSyncExternalStore(never, yes, no);

/** How days are written on the page: the moment and year they are read against, and the language (undefined: the one the page
 *  keeps to, `writeDaysIn`). `drawn` is how the server drew the page, `{ at, locale }`; null, or once `live`, the visitor's
 *  own clock. */
export function readerOf(drawn, live) {
  if (live || drawn === null) {
    const now = new Date();
    return { now, year: now.getFullYear(), locale: undefined };
  }
  const now = new Date(drawn.at);
  // The same year on the server and in every visitor's time zone, or the two drawings would differ on New Year's Eve.
  return { now, year: now.getUTCFullYear(), locale: drawn.locale };
}

const emptyPicture = (width, height) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'/>`)}`;

/** A photo's place while it waits for the page's code: an empty picture of the photo's own size, so nothing on the page
 *  moves when the photo comes. Offered in the same widths as the photo's own copies: the browser scales the place by the copy
 *  it picks, and with other widths it drew the place at another size while the photo was on its way. */
export function placeOf(photo) {
  const src = emptyPicture(photo.width, photo.height);
  const srcSet = photo.srcSet?.replace(/\S+ (\d+)w/g, (_copy, width) => `${emptyPicture(width, Math.round((Number(width) * photo.height) / photo.width))} ${width}w`);
  return { src, srcSet };
}

/** Where a membership's Join goes: to that membership, with nothing but the browser's own link. */
export const joinPlace = (typeId) => `pg-join-${typeId}`;

/** The membership whose Join was pressed before the page's code came, from the address its link left; null for none. */
export function joinPressed(hash) {
  const m = /^#pg-join-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(hash);
  return m === null ? null : m[1];
}

/** The address without the part of the page a link pressed that early left on it, or null when there is none: once its code
 *  runs, the page scrolls there and leaves the address alone. */
export function withoutPlace(href) {
  const url = new URL(href);
  return url.hash.startsWith('#pg-') ? `${url.pathname}${url.search}` : null;
}

/** Runs `tidy`, which takes something off the page's address, once the page has finished loading; at once if it has. Edge
 *  scrolls a page that is still loading back to its top when the part it was sent to leaves the address: a visitor who had
 *  pressed Join was thrown from the prices to the headline, their form open out of sight. Returns what calls it off. */
export function onceLoaded(tidy) {
  if (document.readyState === 'complete') {
    tidy();
    return () => {};
  }
  let timer;
  const loaded = () => {
    timer = setTimeout(tidy, 0);
  };
  window.addEventListener('load', loaded, { once: true });
  return () => {
    window.removeEventListener('load', loaded);
    clearTimeout(timer);
  };
}

/** What was typed in the form before the page's code came, by the form's own keys: only the boxes that differ from `form`;
 *  null when there is nothing. `boxes`: each key's box in the page. */
export function typedEarly(form, boxes) {
  const typed = {};
  for (const [key, box] of Object.entries(boxes)) {
    if (box === null || box === undefined) continue;
    const value = typeof form[key] === 'boolean' ? box.checked : box.value;
    if (value !== form[key]) typed[key] = value;
  }
  return Object.keys(typed).length === 0 ? null : typed;
}
