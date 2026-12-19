// WHERE A VISIT CAME FROM (ROADMAP Stage 2 item 29, Q4 with Q5): the word a card's QR or the copied link put in the website's
// address (`?from=print`), read once when the page opens and kept in that browser tab only, so a page opened again in the
// tab is not counted twice and a Join sent later still says where the visit came from. No identifier is kept.
import { WEBSITE_OWN_LOOK } from '@app/shared';

/** The longest word sent; the server counts any word it does not know as "other". */
const FROM_MAX = 40;

const keyOf = (slug) => `kwazo.visit.${slug}`;

/** This tab's visit to the website at `slug`: `from`, the word it came with or null; `counted`, whether it was sent already;
 *  `own`, the business itself, from Your website's Open: kept in the tab, never sent as a visit, and sent with a Join so the
 *  server counts none of it. */
export function visitOf(slug, href, storage) {
  let kept = null;
  try {
    kept = storage?.getItem(keyOf(slug)) ?? null;
  } catch {
    // Storage refused (a private window): counted from the address alone.
  }
  if (kept !== null) return { from: kept === '' ? null : kept, counted: true, own: kept === WEBSITE_OWN_LOOK };
  const word = new URL(href).searchParams.get('from');
  if (word === WEBSITE_OWN_LOOK) return { from: WEBSITE_OWN_LOOK, counted: false, own: true };
  return { from: word === null || word === '' ? null : word.slice(0, FROM_MAX), counted: false, own: false };
}

/** Kept in this tab once the visit is sent. */
export function keepVisit(slug, from, storage) {
  try {
    storage?.setItem(keyOf(slug), from ?? '');
  } catch {
    // Not kept: a page opened again in the tab is counted again.
  }
}

/** The address without its `from`, or null when it has none: a link copied from the address bar is not the card's. */
export function withoutFrom(href) {
  const url = new URL(href);
  if (!url.searchParams.has('from')) return null;
  url.searchParams.delete('from');
  return `${url.pathname}${url.search}${url.hash}`;
}

/** A form's body with where the visit came from, when it came with a word. */
export const withFrom = (body, from) => (from === null ? body : { ...body, from });
