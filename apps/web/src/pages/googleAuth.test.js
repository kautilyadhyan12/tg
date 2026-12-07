// web-repoint (Google half) — tests.
//  · Source assertions (the web project has no jsdom yet, per coachApi.test.js):
//    the buttons point at the NEW API and the success page carries none of the
//    old #token/localStorage/raw-setUser flow (R3.7/R3.10).
//  · Behavioral: the OAuth landing's routing decision is a pure function
//    (googleSuccessRoute), so every branch is exercised — an inverted or dropped
//    branch fails here, not only in a browser smoke (T3 finding).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { googleSuccessRoute } from './googleSuccessRoute';
import { rememberReturn } from './landingRoute';

const read = (name) => readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8');

describe('Google login buttons point at the new API', () => {
  // The one Get started screen is the only sign-in page (2026-09-07).
  for (const page of ['./Login.jsx']) {
    it(`${page}: navigates to /v1/auth/google, not the old backend, ungated`, () => {
      const src = read(page);
      expect(src).toMatch(/\/v1\/auth\/google/);
      expect(src).not.toMatch(/localhost:3001/);
      expect(src).not.toMatch(/GOOGLE_LOGIN_ENABLED/); // the disable gate is gone
    });
  }
});

describe('GoogleAuthSuccess uses the cookie session, not the old token flow', () => {
  const src = read('./GoogleAuthSuccess.jsx');
  it('carries no localStorage, no raw setUser, no URL-fragment token', () => {
    // Usage patterns, not prose — the header comment legitimately names the
    // removed path while documenting why it is gone (coachApi.test.js precedent).
    expect(src).not.toMatch(/localStorage\s*[.[]/);
    expect(src).not.toMatch(/setUser\s*\(/);
    expect(src).not.toMatch(/window\.location\.hash/);
    expect(src).not.toMatch(/accessToken/);
  });
});

/** A stand-in for `sessionStorage`. */
const fakeStore = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
};

describe('googleSuccessRoute (OAuth landing routing)', () => {
  const NOW = 1_800_000_000_000;

  it('still restoring the session → null (stay on the spinner)', () => {
    expect(googleSuccessRoute(null, true)).toBeNull();
    expect(googleSuccessRoute({ id: 'u-1' }, true)).toBeNull();
  });

  it('no session (restore failed) → login with the google error', () => {
    expect(googleSuccessRoute(null, false)).toBe('/login?error=google_failed');
  });

  // Signing in with Google leaves the site and comes back, so the page that reads the answer is not the
  // page that asked: it must still land where the sign-in form would (Kd, 2026-12-07: the console).
  it('signed in → the console, a brand-new account too', () => {
    expect(googleSuccessRoute({ id: 'u-1' }, false, fakeStore(), NOW)).toBe('/console');
    expect(googleSuccessRoute({ id: 'u-1', onboardingCompleted: false }, false, fakeStore(), NOW)).toBe('/console');
  });

  it('signed in → the business page that was being opened when sign-in was asked for (19b-ii)', () => {
    const store = fakeStore();
    rememberReturn('/console/iron-house/account', store, NOW);
    expect(googleSuccessRoute({ id: 'u-1' }, false, store, NOW + 1000)).toBe('/console/iron-house/account');
  });
});
