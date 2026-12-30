import axios from 'axios';
import { LEGAL_PATHS, googleRefusedResponseSchema } from '@app/shared';
import { leaveAtOnce } from '../components/console/signing';
import { noteIfBlocked } from '../context/blockedNotice';

// P2.8 web repoint (Card 1) — auth on the NEW /v1 API with httpOnly-cookie
// sessions (v1 §6.1: "rotating refresh tokens (httpOnly cookie on web)").
// There are NO tokens in JS: the browser holds access + refresh as httpOnly
// cookies, sent automatically by `withCredentials`. No Authorization header,
// nothing in localStorage — the old localStorage-Bearer model is gone.
const authApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// The sign-in and refresh calls must never recurse through the refresh interceptor.
function isAuthEndpoint(url) {
  return (
    typeof url === 'string' &&
    (url.includes('/v1/auth/refresh') ||
      url.includes('/v1/auth/code/'))
  );
}

// Guard against redirect loops: a 401 while already on an auth page (e.g. a
// wrong login password) must not reload /login forever. The invitation email's
// link (`/join/…`) is a page for the signed-out too: it says which address to
// sign in with. So is a gym's own page (`/gyms/…`), where anybody sends the gym a message,
// a member's invite link (`/invite/…`, 20e-ii-a), opened by a friend who has no account,
// the front desk (`/check-in`), which is a device, not a person, and the page an emailed link to
// sign a membership agreement opens (`/sign-agreement`, 18u-ii-b), for a member with no account, and the
// page the note to an old email address opens to undo the change (`/undo-email-change`, item 19's passes),
// and the page an owner alert email's button opens (`/owner-alert`, owner alerts), which needs no sign-in, and the
// page a new sign-in alert email's button opens (`/sign-in-alert`, 2026-12-06), which needs none either,
// and the admin page (`/admin`, 14a-i), which has its own sign-in, and our Privacy Policy, Terms of Use and
// Washington's page (21b-i), which anyone reads, signed in or not, and a staff invitation email's link
// (`/staff-invitation`, 4a-i), which says which address to sign in with and opens Sign in at the Manage door.
export function isSignedOutPage(p) {
  return !(
    !p.startsWith('/login') && !p.startsWith('/register') &&
    !p.startsWith('/verify-email') && !p.startsWith('/reset-password') &&
    !p.startsWith('/forgot-password') && !p.startsWith('/restore-account') &&
    !p.startsWith('/join/') && !p.startsWith('/gyms/') && !p.startsWith('/invite/') && p !== '/staff-invitation' && !p.startsWith('/staff-invitation/') &&
    !p.startsWith('/check-in') && !p.startsWith('/sign-agreement') && !p.startsWith('/undo-email-change') && !p.startsWith('/owner-alert') && !p.startsWith('/sign-in-alert') &&
    !p.startsWith('/admin') &&
    !Object.values(LEGAL_PATHS).some((l) => p === l || p.startsWith(`${l}/`))
  );
}

function redirectToLogin() {
  if (typeof window === 'undefined') return; // SSR / node tests: no-op
  if (isSignedOutPage(window.location.pathname)) return;
  leaveAtOnce();
  window.location.href = '/login';
}

// Reactive refresh: the access cookie lives ~15 min (v1 §6.1) and is httpOnly,
// so we can't read its expiry — instead, on a 401 we rotate via
// POST /v1/auth/refresh (which re-sets the cookies) and retry the original
// request ONCE. A 401 means the server rejected the request BEFORE running it,
// so retrying is safe even for a POST — this is NOT the network-failure retry
// R10.2 forbids (there the write may already have happened); it is capped at
// one 401-triggered retry and never fires on 5xx / network errors.
let refreshInFlight = null; // shared so concurrent 401s trigger a single refresh

// ONE REFRESH AT A TIME ACROSS EVERY TAB OF THE BROWSER. Tabs share the refresh cookie, and the
// server reads one refresh cookie presented twice at once as a stolen one and ends the sign-in
// (auth/service.ts `refresh`). Two console windows' live lines end together when their sign-in
// runs out (18-i's review, C1), so their refreshes would meet. Behind the browser's lock, the
// second tab's refresh starts once the first has answered, and carries the cookie it set.
const REFRESH_LOCK = 'aihg-session-refresh';
function oneTabAtATime(task) {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return typeof locks?.request === 'function' ? locks.request(REFRESH_LOCK, task) : task();
}

// Also used by the console's live line (`pages/console/liveNews.js`), which is not an axios request.
export function refreshSession() {
  if (!refreshInFlight) {
    refreshInFlight = oneTabAtATime(() => authApi.post('/v1/auth/refresh'))
      .catch((renewing) => {
        // Said once by the server, so kept here, for whichever caller asked: a page's read or the console's live line.
        noteIfBlocked(renewing?.response?.data);
        throw renewing;
      })
      .finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

/** Said by the window when the server answers that a business is closed (14b). */
export const BUSINESS_CLOSED_EVENT = 'kwazo:business-closed';

authApi.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    const status = error.response?.status;
    if (status === 401 && config && !config._retried && !isAuthEndpoint(config.url)) {
      config._retried = true;
      try {
        await refreshSession();
      } catch {
        // Refresh itself failed → the session is truly gone.
        redirectToLogin();
        return Promise.reject(error);
      }
      return authApi(config); // retry once, now carrying the rotated cookies
    }
    // KWAZO closed this business while its console was open (14b): `consoleOrgs.js` asks again what they run, and the closed page
    // takes the place of whatever was on the screen.
    if (error.response?.data?.error === 'org_archived') window.dispatchEvent(new Event(BUSINESS_CLOSED_EVENT));
    return Promise.reject(error);
  },
);

/** Sign-out is the one auth call with NOWHERE TO FALL BACK TO, so it is bounded.
 *
 *  `authApi` sets no global timeout (T3 round 1, L8 — the same gap
 *  `nutritionApi`'s TARGETS_TIMEOUT_MS was created for, and this follows that
 *  precedent rather than inventing a second mechanism). A server that ACCEPTS
 *  the request and never answers leaves `await authService.logout()` pending for
 *  ever, so `logout()`'s `finally` — which clears the user, the storage bucket,
 *  the timezone sync and the door — never runs and the caller never navigates.
 *  On the console and the onboarding wizard, Sign out is the ONLY control on the
 *  screen, so that is a person with no way out at all: exactly the dead end this
 *  packet exists to remove, arriving by a different route.
 *
 *  On timeout the request REJECTS, which is the good case: `logout()` catches it
 *  and its `finally` clears the client state regardless. The server-side cookie
 *  may survive, so this is a degraded sign-out, not a silent one — but a
 *  degraded sign-out beats a frozen screen. */
const LOGOUT_TIMEOUT_MS = 10_000;

export const authService = {
  // Sign-in by 6-digit email code — the main way in (Kd 2026-09-07). A proved
  // code signs in AND creates the account if the address is new; the server
  // sets the same httpOnly cookies as every other sign-in.
  // `robotToken`: the robot check's answer, once the server has asked for it.
  sendCode:        (email, robotToken) => authApi.post('/v1/auth/code/send', robotToken ? { email, robotToken } : { email }),
  // `sharedComputer`: the sign-in page's "Shared computer" tick (Kd, 2026-12-04).
  verifyCode:      (email, code, sharedComputer = false) =>
    authApi.post('/v1/auth/code/verify', sharedComputer ? { email, code, sharedComputer: true } : { email, code }),
  // Why Google's sign-in was refused, by the word in the address the server sent this page to (14e); answered once.
  googleRefused:   async (why) => googleRefusedResponseSchema.parse((await authApi.post('/v1/auth/google/refused', { why })).data).message,
  // Somebody is using this shared computer: its 30 minutes start again (context/sharedComputer.js).
  stillHere:       ()                 => authApi.post('/v1/auth/still-here'),
  // Confirm it's you (owner alerts, 2026-12-05): a code to the account's own address, typed by this
  // sign-in, before the business's Square account changes (components/console/FreshCode.jsx).
  sendConfirmCode: ()                 => authApi.post('/v1/auth/confirm-code'),
  checkConfirmCode: (code)            => authApi.post('/v1/auth/confirm-code/check', { code }),
  // Deleting the account is confirmed with a code emailed to the account's
  // own address (there is no password to ask for).
  requestDeleteCode: ()               => authApi.post('/v1/users/me/delete-code'),
  deleteAccount:   (code)             => authApi.delete('/v1/users/me', { data: { code } }),
  // The undo link in the deletion email lands on /restore-account with this
  // token; no session exists (the account is deleted), so it is a bare call.
  restoreAccount:  (token)            => authApi.post('/v1/users/me/restore', { token }),
  // There is no password sign-in: the server closed it (Kd, 2026-12-04).
  logout:          ()                 => authApi.post('/v1/auth/logout', null, { timeout: LOGOUT_TIMEOUT_MS }),
  getMe:           ()                 => authApi.get('/v1/auth/me'),
};

export default authApi;
