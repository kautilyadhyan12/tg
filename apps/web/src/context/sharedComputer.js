import { SHARED_COMPUTER_RULES } from '@app/shared';

// SHARED COMPUTER (Kd, 2026-12-04; rulings/2026-12-05-shared-computer.md). A sign-in made with "Shared computer"
// ticked signs out once nobody has used KWAZO on this computer for 30 minutes. The server refuses such a sign-in by
// itself (auth/repo.ts), so a page closed or a computer asleep is still locked; this page's own clock asks "Still
// there?" a minute before and signs out at the end, and tells the server, at most once a minute, that somebody is
// using it. Nothing else tells the server so: a page reading in the background never keeps a computer open.
//
// Every tab of the browser shares the last use, kept in the browser, so a person working in one tab is never
// signed out by another tab left open behind it.

const IDLE_MS = SHARED_COMPUTER_RULES.idleMinutes * 60_000;
const WARN_MS = SHARED_COMPUTER_RULES.warnSeconds * 1000;
const REPORT_MS = SHARED_COMPUTER_RULES.reportEverySeconds * 1000;

/** The tick on the sign-in page, kept on this computer: the next person here finds it as the last one left it. */
const TICK_KEY = 'aihg.sharedComputer';
/** When somebody last used KWAZO in any tab of this browser, and when the server was last told. */
const LAST_USE_KEY = 'aihg.sharedComputer.lastUse';
const LAST_REPORT_KEY = 'aihg.sharedComputer.lastReport';
/** In this tab only: the 30 minutes ran and signed the person out, for the sign-in page to say so. Kept in the tab, not
 *  in the page, because a read refused on its way back reloads the sign-in page; a closed browser forgets it. */
const UNUSED_NOTICE_KEY = 'aihg.sharedComputer.signedOutUnused';

/** The browser's own store, or null where it has none or refuses it (a private window, node tests). */
export function deviceStore() {
  try {
    const store = globalThis.localStorage;
    return store != null && typeof store.getItem === 'function' ? store : null;
  } catch {
    return null;
  }
}

/** This tab's own store, or null where there is none. */
export function tabStore() {
  try {
    const store = globalThis.sessionStorage;
    return store != null && typeof store.getItem === 'function' ? store : null;
  } catch {
    return null;
  }
}

function read(store, key) {
  if (store === null) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function write(store, key, value) {
  if (store === null) return;
  try {
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch {
    // A browser that keeps nothing: each tab keeps its own clock (below).
  }
}

/** Whether the sign-in page starts with Shared computer ticked on this computer. */
export function readSharedTick(store = deviceStore()) {
  return read(store, TICK_KEY) === '1';
}

/** The tick as the person left it when they signed in, or as Switch person leaves it (ticked). */
export function rememberSharedTick(on, store = deviceStore()) {
  write(store, TICK_KEY, on ? '1' : null);
}

const asTime = (raw) => {
  const n = Number(raw);
  return raw !== null && Number.isFinite(n) && n > 0 ? n : null;
};

/** The later of this tab's own last use and the one every tab shares. */
export function lastUse(own, store = deviceStore()) {
  const shared = asTime(read(store, LAST_USE_KEY));
  return shared === null ? own : Math.max(own, shared);
}

/** Somebody used KWAZO in this tab now. */
export function noteUse(now, store = deviceStore()) {
  write(store, LAST_USE_KEY, String(now));
}

export function lastReport(own, store = deviceStore()) {
  const shared = asTime(read(store, LAST_REPORT_KEY));
  return shared === null ? own : Math.max(own, shared);
}

export function noteReport(now, store = deviceStore()) {
  write(store, LAST_REPORT_KEY, String(now));
}

/** A new sign-in or sign-out: the last person's times are not the next one's. */
export function forgetUse(store = deviceStore()) {
  write(store, LAST_USE_KEY, null);
  write(store, LAST_REPORT_KEY, null);
}

/** Where this computer's 30 minutes stand: 'in_use'; 'warn' in the last minute, with the seconds left;
 *  'out' once they have run. A clock set back (a last use in the future) counts as used now. */
export function lockPhase(now, used) {
  const unused = Math.max(0, now - used);
  if (unused >= IDLE_MS) return { phase: 'out', secondsLeft: 0 };
  if (unused >= IDLE_MS - WARN_MS) return { phase: 'warn', secondsLeft: Math.ceil((IDLE_MS - unused) / 1000) };
  return { phase: 'in_use', secondsLeft: null };
}

/** Whether to tell the server now that somebody is using it: they used it since it was last told, and it was told
 *  at least a minute ago. */
export function reportDue(now, used, reported) {
  return used > reported && now - reported >= REPORT_MS;
}

/** The box's line, from the seconds left. */
export function lockLine(secondsLeft) {
  const s = Math.max(1, secondsLeft);
  return `This is a shared computer. KWAZO signs you out in ${String(s)} ${s === 1 ? 'second' : 'seconds'}.`;
}

/** The 30 minutes have run: the sign-in page this tab opens next says why. */
export function noteSignedOutUnused(store = tabStore()) {
  write(store, UNUSED_NOTICE_KEY, '1');
}

/** Whether the sign-in page should say why, and once it has: forget it. */
export function readSignedOutUnused(store = tabStore()) {
  return read(store, UNUSED_NOTICE_KEY) === '1';
}

export function forgetSignedOutUnused(store = tabStore()) {
  write(store, UNUSED_NOTICE_KEY, null);
}

// SIGNED IN OR OUT IN EVERY TAB. A browser's tabs share its cookies, so a sign-out or a sign-in in one is one in all:
// each writes this mark, and every other tab hears it where the mark no longer names who that tab shows. Signed out
// there: this tab opens the sign-in page. Somebody else signed in there: this tab opens again where it was, as them.
// Without it a tab left behind Switch person kept the last person's pages and name on screen.
const SIGN_IN_MARK_KEY = 'aihg.signIn';

/** Somebody signed in, in this tab. `now` makes every mark new, so the other tabs always hear it. */
export function markSignedIn(userId, store = deviceStore(), now = Date.now()) {
  write(store, SIGN_IN_MARK_KEY, JSON.stringify({ who: userId, unused: false, at: now }));
}

/** A page opened as `userId`, the sign-in its cookies already hold: the other tabs hear of it only when the browser's
 *  mark names somebody else, so tabs opening together never reload each other. */
export function markOpenedAs(userId, store = deviceStore(), now = Date.now()) {
  if (parseMark(read(store, SIGN_IN_MARK_KEY))?.who === userId) return;
  markSignedIn(userId, store, now);
}

/** This tab signed out; `unused`: because the 30 minutes ran. */
export function markSignedOut(unused, store = deviceStore(), now = Date.now()) {
  write(store, SIGN_IN_MARK_KEY, JSON.stringify({ who: null, unused: unused === true, at: now }));
}

// A SIGN-OUT THE SERVER HAS NOT HEARD. The cookies are the browser's and only the server can take them away, so after a
// failed sign-out the next page load would open as the person who left. Kept from the press until the server answers, in
// the browser's store, so a page closed meanwhile and every other tab know it too; a new sign-in replaces the cookies.
const SIGN_OUT_OWED_KEY = 'aihg.signOutOwed';

export function noteSignOutOwed(store = deviceStore()) {
  write(store, SIGN_OUT_OWED_KEY, '1');
}

export function readSignOutOwed(store = deviceStore()) {
  return read(store, SIGN_OUT_OWED_KEY) === '1';
}

export function forgetSignOutOwed(store = deviceStore()) {
  write(store, SIGN_OUT_OWED_KEY, null);
}

/** What a change another tab made to the browser's store asks of this tab, which shows `shownId` (null: nobody):
 *  null, nothing; `signedOut`, open the sign-in page, saying why if `unused`; otherwise open again as the new person. */
export function heardFromAnotherTab(key, raw, shownId) {
  if (key !== SIGN_IN_MARK_KEY) return null;
  const mark = parseMark(raw);
  if (mark === null || mark.who === shownId) return null;
  return { signedOut: mark.who === null, unused: mark.who === null && mark.unused };
}

/** The mark as written above, or null for anything else. */
function parseMark(raw) {
  if (typeof raw !== 'string') return null;
  let mark;
  try {
    mark = JSON.parse(raw);
  } catch {
    return null;
  }
  if (mark === null || typeof mark !== 'object') return null;
  const who = mark.who;
  if (who !== null && typeof who !== 'string') return null;
  return { who, unused: mark.unused === true };
}

/** The sign-in page's tick, worded as Microsoft's and 1Password's own sign-in pages word theirs, with the time said. */
export const SHARED_TICK_LABEL = 'This is a shared computer';
export const SHARED_TICK_LINE = `Tick this if other people use this computer, such as the front desk. KWAZO signs you out after ${String(SHARED_COMPUTER_RULES.idleMinutes)} minutes without use.`;

/** What the sign-in page says to whoever finds this computer signed out by its 30 minutes. */
export const SIGNED_OUT_UNUSED = `You were signed out because nobody used KWAZO for ${String(SHARED_COMPUTER_RULES.idleMinutes)} minutes.`;
