import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { authService } from '../api/authApi';
import { resetTimezoneSync, syncTimezone, userService } from '../api/userApi';
import { leaveAtOnce } from '../components/console/signing';
import { forgetJoinCode, noteSignedOut } from '../pages/landingRoute';
import { setCurrentUserId } from '../utils/storage';
import SharedComputerLock from './SharedComputerLock';
import { forgetSignOutOwed, forgetUse, heardFromAnotherTab, markOpenedAs, markSignedIn, markSignedOut, noteSignOutOwed, noteSignedOutUnused, readSignOutOwed } from './sharedComputer';

const AuthContext = createContext(null);

/** Publish the session's user id to the per-user storage layer BEFORE the app
 *  renders with it: localStorage buckets are keyed by it, and it is no longer
 *  derivable from a token (httpOnly cookies, v1 §6.1). */
const adoptSession = (user) => {
  setCurrentUserId(user?.id ?? null);
};

/** The timezone the server keeps for this person, from their profile: written the first time for a new
 *  account (`syncTimezone`). UNDEFINED, not null, on a failed read (T3 F3): a failed read is not the same
 *  as "the server has none", and conflating them makes a transient blip write. */
const fetchTimezone = async () => {
  try {
    const res = await userService.getProfile();
    return res.data.user?.timezone ?? null;
  } catch {
    return undefined;
  }
};

/** Asks the server to end this browser's sign-in, once at a time (`ending`: the asking under way); whether it did. */
function endOnServer(ending) {
  const ask = async () => {
    try {
      await authService.logout(); // server clears the httpOnly cookies
    } catch (err) {
      console.error('Logout error:', err);
      return false;
    }
    forgetSignOutOwed();
    return true;
  };
  ending.current ??= ask().finally(() => {
    ending.current = null;
  });
  return ending.current;
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

export function AuthProvider({ children }) {
  const [user,    setUser]    = useState(null);
  const [loading, setLoading] = useState(true);
  // Signed in with "Shared computer" ticked: the page signs out by itself when nobody uses it (Kd, 2026-12-04).
  const [sharedComputer, setSharedComputer] = useState(false);
  // Who this tab is signed in as, for the mark another tab writes when it signs in or out (sharedComputer.js). Kept at
  // the moment the server says, never a render later, so a mark arriving in between is read against the right person.
  const shownId = useRef(null);
  const showUser = (next) => {
    shownId.current = next?.id ?? null;
    setUser(next);
  };
  // The server has not heard the last sign-out (sharedComputer.js): nobody is opened here until it has, or until
  // somebody signs in.
  const [signOutOwed, setSignOutOwed] = useState(false);
  const ending = useRef(null);
  const signingIn = useRef(false);
  /** The sign-out still owed, asked for again; whether it is finished. Never while somebody is signing in: the
   *  server's answer would clear their cookies. */
  const finishSignOut = async () => {
    if (signingIn.current) return false;
    const ended = await endOnServer(ending);
    setSignOutOwed(!ended);
    return ended;
  };
  useEffect(() => {
    const onStorage = (event) => {
      const heard = heardFromAnotherTab(event.key, event.newValue, shownId.current);
      if (heard === null) return;
      if (heard.unused) noteSignedOutUnused();
      // A new page: nothing of the last person's stays in this tab, and it opens as the browser now is.
      leaveAtOnce();
      if (heard.signedOut) window.location.replace('/login');
      else window.location.reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // ── Restore session on mount ──────────────────────────────────────────────
  // Cookies are httpOnly (v1 §6.1) — JS can't inspect them, so we always ask
  // the server who we are. /v1/auth/me carries the access cookie; if it is
  // expired the authApi interceptor rotates via /v1/auth/refresh and retries.
  // A genuine 401 (no valid session) → logged out, no localStorage to clear.
  // A sign-out still owed is finished first, and restores nobody whether or not the server hears it this time.
  useEffect(() => {
    if (readSignOutOwed()) {
      adoptSession(null);
      markSignedOut(false);
      void finishSignOut().finally(() => setLoading(false));
      return;
    }
    authService.getMe()
      .then(async (res) => {
        const authUser = res.data.user;
        adoptSession(authUser);                     // flush timing UNCHANGED (bound to getMe)
        // Known from here: another tab's mark naming this person, while the profile is read, changes nothing.
        shownId.current = authUser.id;
        markOpenedAs(authUser.id);
        setSharedComputer(res.data.sharedComputer === true);
        const timezone = await fetchTimezone();
        showUser(authUser);
        // Fire-and-forget: a best-effort write must never delay rendering or hold the loading spinner open.
        void syncTimezone(timezone);
      })
      .catch(() => {
        adoptSession(null);
        showUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // ── Sign-in by email code (Kd 2026-09-07) ─────────────────────────────────
  // Step 1 sends the code; the server's reply carries the countdown the screen
  // shows (resendAfterSeconds), so the screen never invents a number.
  const sendCode = async (email, robotToken) => {
    const res = await authService.sendCode(email, robotToken);
    return res.data;
  };

  // Step 2: a proved code is a session: adoptSession, and the timezone, captured here the first time for a
  // new account.
  const verifyCode = async (email, code, onSharedComputer = false) => {
    // A sign-out still being asked for goes first: its answer clears the browser's cookies, this person's by then.
    await ending.current;
    signingIn.current = true;
    let res;
    try {
      res = await authService.verifyCode(email, code, onSharedComputer);
    } finally {
      signingIn.current = false;
    }
    const authUser = res.data.user;
    forgetSignOutOwed();
    setSignOutOwed(false);
    adoptSession(authUser);
    markSignedIn(authUser.id);
    // The last person's times on this computer are not this one's.
    forgetUse();
    setSharedComputer(res.data.sharedComputer === true);
    const timezone = await fetchTimezone();
    showUser(authUser);
    void syncTimezone(timezone);
    return { ...res.data, user: authUser };
  };

  // ── Logout ────────────────────────────────────────────────────────────────
  // `options.unused`: the shared computer's 30 minutes ran, and the other tabs say so too.
  const logout = async (options) => {
    const unused = options?.unused === true;
    // The 30 minutes: the server already refuses this sign-in, so every other tab leaves at once, saying why, and
    // never first meets a refused read that would open the sign-in page without the reason.
    // Owed all the same until it answers: it counts from this page's last report, so it can end up to a minute later.
    noteSignOutOwed();
    if (unused) markSignedOut(true);
    const ended = await endOnServer(ending);
    // After the 30 minutes the sign-in page says why, and only that.
    setSignOutOwed(!ended && !unused);
    // Per-user app data is kept: stored under user_${userId}_${key}, it won't
    // interfere with other users. Dropping the id back to 'guest' is what
    // stops the next account on this browser from reading it.
    adoptSession(null);
    showUser(null);
    setSharedComputer(false);
    forgetUse();
    // Every other tab of this browser shares the cookies just cleared: they open the sign-in page too.
    markSignedOut(unused);
    // The next account on this browser must get its OWN timezone written
    // (T3 F1): without this the second user of a shared laptop stays
    // UTC-bucketed for the rest of the page load.
    resetTimezoneSync();
    // The kept console page too, and none is kept from the page being signed out of.
    noteSignedOut();
    // A poster's code an older visit kept goes too, or the next person
    // finds it filled in, one tap from asking to join a gym they never chose.
    forgetJoinCode();
  };

  // ── Update user ───────────────────────────────────────────────────────────
  const updateUser = (data) => {
    setUser((prev) => ({ ...prev, ...data }));
  };

  const value = {
    user,
    // setUser is deliberately NOT exported: a raw setUser bypasses adoptSession
    // (the shared-browser queue hazard Card 2 closed). Change the user only via
    // verifyCode / updateUser, which route through adoptSession. (web-repoint Google half.)
    loading,
    sendCode,
    verifyCode,
    logout,
    signOutOwed,
    finishSignOut,
    updateUser,
    isAuthenticated: !!user,
    sharedComputer,
  };

  // ── Loading screen ────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: '#0A0908' }}
      >
        <div className="flex flex-col items-center gap-4">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, #FF8A1F, #FFB347)',
              boxShadow:  '0 0 30px rgba(255,138,31,0.4)',
              animation:  'pulse 2s ease-in-out infinite',
            }}
          >
            <svg
              width="24" height="24" viewBox="0 0 24 24"
              fill="none" stroke="white"
              strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
            >
              <path d="M6 4v16M18 4v16M6 12h12M3 8h3M18 8h3M3 16h3M18 16h3" />
            </svg>
          </div>
          <div
            className="w-6 h-6 border-2 rounded-full animate-spin"
            style={{
              borderColor:    'rgba(255,138,31,0.2)',
              borderTopColor: '#FF8A1F',
            }}
          />
          <p
            className="text-sm font-medium"
            style={{ color: 'rgba(255,255,255,0.35)' }}
          >
            Loading...
          </p>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
      <SharedComputerLock active={!!user && sharedComputer} logout={logout} />
    </AuthContext.Provider>
  );
}