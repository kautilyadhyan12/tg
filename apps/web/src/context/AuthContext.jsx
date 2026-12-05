import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { authService } from '../api/authApi';
import { resetTimezoneSync, syncTimezone, userService } from '../api/userApi';
import { GYM_DOOR, forgetDoor, forgetJoinCode, noteSignedOut, rememberDoor } from '../pages/landingRoute';
import { forgetUnsavedScan } from '../components/nutrition/unsavedScan';
import { resetInvitations } from '../components/gym/invitationsStore';
import { setCurrentUserId } from '../utils/storage';
import { flushSyncQueue } from '../sync/syncClient';
import SharedComputerLock from './SharedComputerLock';
import { forgetUse, heardFromAnotherTab, markOpenedAs, markSignedIn, markSignedOut, noteSignedOutUnused } from './sharedComputer';

const AuthContext = createContext(null);

/** Publish the session's user id to the per-user storage layer BEFORE the app
 *  renders with it: localStorage buckets (and the offline sync queue) are keyed
 *  by it, and it is no longer derivable from a token (httpOnly cookies, v1
 *  §6.1). Then kick the app-load flush — syncClient can no longer do that at
 *  import time, because the id arrives asynchronously (see syncClient.js). */
const adoptSession = (user) => {
  setCurrentUserId(user?.id ?? null);
  if (user) flushSyncQueue().catch(() => {});
};

// Card 6: the onboarding gate flag lives on the users module, not the auth view
// (authUserSchema omits it by design — v1 §6.1:442), so /v1/auth/me and a
// sign-in never carry it. Fetch it from /v1/users/me so ProtectedRoute/PublicRoute/Login
// can enforce onboarding again (a Card-1 regression: with the field absent the
// `=== false` gates saw undefined and enforced it for nobody). Fails OPEN
// (undefined) on any error — a profile-read blip must never trap a logged-in
// user; the gate stays exactly as permissive as it is today on failure.
/** One profile read, three facts — the onboarding gate flag, the sign-up
 *  note's gate flag (ROADMAP 4d) and the stored timezone. Kept as ONE request
 *  because all three are needed on every session adoption and the profile
 *  already carries them. The note's flag is left UNDEFINED on a failed read
 *  too, and `ProtectedRoute` reads that as "not ticked" (it fails closed; the
 *  guard says why). */
const fetchProfileFacts = async () => {
  try {
    const res = await userService.getProfile();
    return {
      onboardingCompleted: res.data.user?.onboardingCompleted,
      signUpDisclaimerAgreed: res.data.user?.signUpDisclaimerAgreed,
      timezone: res.data.user?.timezone ?? null,
    };
  } catch {
    // timezone UNDEFINED, not null (T3 F3): a failed read is not the same as
    // "the server has none", and conflating them makes a transient blip write.
    return { onboardingCompleted: undefined, signUpDisclaimerAgreed: undefined, timezone: undefined };
  }
};


export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

// ── Per-user localStorage helpers ─────────────────────────────────────────────
export const getUserKey = (userId, key) => `user_${userId}_${key}`;

export const getUserData = (userId, key, fallback = null) => {
  try {
    const raw = localStorage.getItem(getUserKey(userId, key));
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

export const setUserData = (userId, key, value) => {
  try {
    localStorage.setItem(getUserKey(userId, key), JSON.stringify(value));
  } catch (err) {
    console.error('localStorage error:', err);
  }
};

export const removeUserData = (userId, key) => {
  localStorage.removeItem(getUserKey(userId, key));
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
  useEffect(() => {
    const onStorage = (event) => {
      const heard = heardFromAnotherTab(event.key, event.newValue, shownId.current);
      if (heard === null) return;
      if (heard.unused) noteSignedOutUnused();
      // A new page: nothing of the last person's stays in this tab, and it opens as the browser now is. Signed out
      // from a page of the console, it opens at the business's door, as Switch person does, so the next person's
      // sign-in brings it back to the console.
      if (heard.signedOut) {
        if (window.location.pathname.startsWith('/console')) rememberDoor(GYM_DOOR);
        window.location.replace('/login');
      } else window.location.reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // ── Restore session on mount ──────────────────────────────────────────────
  // Cookies are httpOnly (v1 §6.1) — JS can't inspect them, so we always ask
  // the server who we are. /v1/auth/me carries the access cookie; if it is
  // expired the authApi interceptor rotates via /v1/auth/refresh and retries.
  // A genuine 401 (no valid session) → logged out, no localStorage to clear.
  useEffect(() => {
    authService.getMe()
      .then(async (res) => {
        const authUser = res.data.user;
        adoptSession(authUser);                     // flush timing UNCHANGED (bound to getMe)
        // Known from here: another tab's mark naming this person, while the profile is read, changes nothing.
        shownId.current = authUser.id;
        markOpenedAs(authUser.id);
        setSharedComputer(res.data.sharedComputer === true);
        // Enrich with the gate flag BEFORE loading clears, so ProtectedRoute
        // never renders once with onboardingCompleted===undefined (gate open)
        // and then redirects — the `finally` below awaits this.
        const { onboardingCompleted, signUpDisclaimerAgreed, timezone } = await fetchProfileFacts();
        showUser({ ...authUser, onboardingCompleted, signUpDisclaimerAgreed });
        // Fire-and-forget AFTER the gate flag has landed: a best-effort write
        // must never delay rendering or hold the loading spinner open.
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

  // Step 2: a proved code is a session: adoptSession, the profile read for the
  // onboarding gate (the sign-in's reply omits it, as session restore above
  // says), and the timezone, captured here the first time for a new account.
  // A brand-new account has no profile row, so the gate reads false and the
  // wizard is where it lands.
  const verifyCode = async (email, code, onSharedComputer = false) => {
    const res = await authService.verifyCode(email, code, onSharedComputer);
    const authUser = res.data.user;
    adoptSession(authUser);
    markSignedIn(authUser.id);
    // The last person's times on this computer are not this one's.
    forgetUse();
    setSharedComputer(res.data.sharedComputer === true);
    const { onboardingCompleted, signUpDisclaimerAgreed, timezone } = await fetchProfileFacts();
    const user = { ...authUser, onboardingCompleted, signUpDisclaimerAgreed };
    showUser(user);
    void syncTimezone(timezone);
    return { ...res.data, user };
  };

  // ── Logout ────────────────────────────────────────────────────────────────
  // `options.unused`: the shared computer's 30 minutes ran, and the other tabs say so too.
  const logout = async (options) => {
    const unused = options?.unused === true;
    // The 30 minutes: the server already refuses this sign-in, so every other tab leaves at once, saying why, and
    // never first meets a refused read that would open the sign-in page without the reason.
    if (unused) markSignedOut(true);
    try {
      await authService.logout(); // server clears the httpOnly cookies
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      // Per-user app data (workout_builder etc) is kept — stored under
      // user_${userId}_${key}, it won't interfere with other users. Dropping
      // the id back to 'guest' is what stops the next account on this browser
      // from reading it (or flushing this user's queued workouts).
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
      // Same shape, same reason: the door is a choice about ONE sign-in. Left
      // behind, it would send the next person at a gym's front-desk browser to
      // whichever screen the last person picked.
      forgetDoor();
      // The kept console page too, and none is kept from the page being signed out of.
      noteSignedOut();
      // A poster's code kept for this sign-in goes too, or the next person
      // finds it filled in, one tap from asking to join a gym they never chose.
      forgetJoinCode();
      // And an unsaved meal scan: its photo and foods are this person's alone.
      forgetUnsavedScan();
      // And what this sign-in read and answered about invitations ("Not now" too).
      resetInvitations();
    }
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