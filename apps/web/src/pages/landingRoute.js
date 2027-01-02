// WHERE A PERSON LANDS AFTER SIGNING IN: the console, always.
//
// The browser is the business's (Kd, 2026-09-21 and 2026-12-07): members train in the phone app, and the
// member pages that a "Train" door on the sign-in page used to open are gone. Every step of signing in (the
// form, the page guarding it, Google's landing) asks `afterSignIn`, so none of them can send a person
// anywhere else.

import { linkedJoinCodeSchema } from '@app/shared';

export const CONSOLE_HOME = '/console';

// ── One business opens by itself (Kd, 2026-12-27; rulings/2026-12-27-screen-sweep.md) ───
// Every step of signing in hands the console's front page this mark, and only then may that page go
// straight on to the one business a person has. "Your businesses" pressed in the console carries no
// mark, so it always shows the list.

/** The router state every step of signing in goes on with. */
export const JUST_SIGNED_IN = Object.freeze({ justSignedIn: true });

export const hasJustSignedIn = (location) => location?.state?.justSignedIn === true;

/** The business to open for somebody who has just signed in, or null where the list decides something:
 *  they have more than one, or none, or a staff invitation they have not answered. `orgs`: the ones they
 *  own or work for, never one they are only a member of. */
export function businessToOpen(orgs, invitations) {
  if (orgs.length !== 1) return null;
  return invitations.every((invitation) => invitation.state === 'declined') ? orgs[0] : null;
}

/** The tab's session store, or null when the environment has none.
 *
 *  NEVER assume one exists. These helpers are unit-tested under node, which has
 *  no `sessionStorage` at all, and a browser in private mode can expose the
 *  property and then THROW on use — so the property is read inside a `try` and
 *  probed for the method it is about to be asked for. The store is also
 *  injectable at every call site below, which is what keeps the tests in node
 *  instead of dragging this whole module into jsdom (:6856's precedent went the
 *  other way and paid for it).
 */
function defaultStore() {
  try {
    const store = globalThis.sessionStorage;
    return store != null && typeof store.getItem === 'function' ? store : null;
  } catch {
    return null;
  }
}

// ── A console page opened signed out, opened again after sign-in (19b-ii) ───
// The phone's Open the website opens the console's Your account page in the phone's browser,
// which is usually signed out: without this, signing in lands on the console's front page and
// the place is lost. Only this site's own console pages are kept, for 30 minutes, in this tab.
//
// Never the page somebody signs out FROM: the page still on screen renders once with nobody
// signed in before the sign-in page opens, and keeping it then would hand it to the next person
// at a shared front-desk browser (19b-ii round one, H-1).

const RETURN_KEY = 'aihg.signInReturn';
export const RETURN_FOR_MS = 30 * 60 * 1000;

// Set when this page load signs somebody out; cleared when somebody is signed in again. A page
// opened from a link or the address bar is a new page load, so it starts unset.
let signedOutHere = false;

/** Sign-out: forget the kept page, and keep none until somebody signs in again. */
export function noteSignedOut(store = defaultStore()) {
  signedOutHere = true;
  return forgetReturn(store);
}

/** Somebody is signed in: a later sign-out is theirs to note. */
export function noteSignedIn() {
  signedOutHere = false;
}

/** A page of this site's console: "/console/iron-house/members?view=staff". Never another site. */
export function isReturnPath(path) {
  return typeof path === 'string' && /^\/console\/[A-Za-z0-9-]/.test(path) && !path.includes('\\') && !path.includes('//');
}

/** The page asked for when sign-in was needed; any other page forgets an older one. */
export function rememberReturn(path, store = defaultStore(), now = Date.now()) {
  if (store === null || signedOutHere) return false;
  try {
    if (isReturnPath(path)) {
      store.setItem(RETURN_KEY, JSON.stringify({ path, at: now }));
    } else {
      store.removeItem(RETURN_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

/** The page to open after signing in: null when there is none, or it is too old. Read by every
 *  step of signing in alike (the form, the page guarding it, Google's landing), so none of them
 *  sends the person somewhere else first; forgotten once they reach a signed-in page. */
export function readReturn(store = defaultStore(), now = Date.now()) {
  if (store === null) return null;
  let raw;
  try {
    raw = store.getItem(RETURN_KEY);
  } catch {
    return null;
  }
  try {
    const kept = JSON.parse(raw ?? 'null');
    if (kept === null || typeof kept.at !== 'number' || now - kept.at > RETURN_FOR_MS || now < kept.at) return null;
    return isReturnPath(kept.path) ? kept.path : null;
  } catch {
    return null;
  }
}

/** Forgotten on reaching a signed-in page, and on sign-out: the next person at a shared browser
 *  starts fresh. */
export function forgetReturn(store = defaultStore()) {
  if (store === null) return false;
  try {
    store.removeItem(RETURN_KEY);
    return true;
  } catch {
    return false;
  }
}

// ── A poster's code, kept through sign-in and setup (ROADMAP 4b-ii-b) ───────
//
// SWITCHED OFF with join codes (ROADMAP 3c; spec Part 3 §10.6): nothing keeps a
// code any more and sign-in no longer reads one; `/org/join` opens the
// invitations page. The store is kept, and sign-out still forgets a code an
// older visit left behind.

const JOIN_CODE_KEY = 'aihg_join_code';

/** Keep a poster link's code. Only a code the server could have made is kept
 *  (`linkedJoinCodeSchema`). The newest link is the one the person means, so
 *  its code replaces a kept one, and a link with no code (or none the server
 *  could have made, or one this browser will not store) leaves NO code kept:
 *  otherwise the sign-in page would name an older code than the link just
 *  opened, and land the person on it. Returns whether a code is now kept. */
export function rememberJoinCode(raw, store = defaultStore()) {
  const parsed = linkedJoinCodeSchema.safeParse(raw);
  if (parsed.success && store !== null) {
    try {
      store.setItem(JOIN_CODE_KEY, parsed.data);
      return true;
    } catch {
      // On to forgetting: an older code must not stand in for this link's.
    }
  }
  forgetJoinCode(store);
  return false;
}

/** The kept code, or null. A stored value is parsed again on the way out, so
 *  one edited in the browser is no code at all. */
export function readJoinCode(store = defaultStore()) {
  if (store === null) return null;
  let raw;
  try {
    raw = store.getItem(JOIN_CODE_KEY);
  } catch {
    return null;
  }
  const parsed = linkedJoinCodeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Forget the kept code: it was sent, it reached the join page, a newer link
 *  carried none, or the person signed out (the next person at a shared browser
 *  must not find it filled in). */
export function forgetJoinCode(store = defaultStore()) {
  if (store === null) return false;
  try {
    store.removeItem(JOIN_CODE_KEY);
    return true;
  } catch {
    return false;
  }
}


/** Where a signed-in person goes now: the console page they were opening when sign-in was asked for
 *  (19b-ii), or the console's front page, which offers to create a business to somebody who runs none. */
export function afterSignIn(store = defaultStore(), now = Date.now()) {
  return readReturn(store, now) ?? CONSOLE_HOME;
}
