// Google's landing page, `/auth/google/success`, drawn: where it sends the person is the page's own doing, not only
// the rule it asks (googleAuth.test.js reads that rule). Signed in, the console page they were opening (19b-ii) or
// the console; never a member page (Kd, 2026-12-07). Signed out, back to Sign in, saying Google failed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const authState = { user: null, loading: false };
vi.mock('../context/AuthContext', () => ({ useAuth: () => authState }));

const GoogleAuthSuccess = (await import('./GoogleAuthSuccess')).default;
const { rememberReturn, forgetReturn, noteSignedIn } = await import('./landingRoute');

function Where({ name }) {
  const { pathname, search } = useLocation();
  return <p>{`${name} ${pathname}${search}`}</p>;
}

const draw = () =>
  render(
    <MemoryRouter initialEntries={['/auth/google/success']}>
      <Routes>
        <Route path="/auth/google/success" element={<GoogleAuthSuccess />} />
        <Route path="/console" element={<Where name="GYM CONSOLE" />} />
        <Route path="/console/:orgSlug/account" element={<Where name="YOUR ACCOUNT" />} />
        <Route path="/login" element={<Where name="SIGN IN" />} />
        <Route path="*" element={<Where name="ELSEWHERE" />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  authState.user = null;
  authState.loading = false;
  noteSignedIn();
  forgetReturn();
});
afterEach(() => {
  cleanup();
  forgetReturn();
});

describe("Google's landing page", () => {
  it('signed in, with no page kept: the console', async () => {
    authState.user = { id: 'owner-1', email: 'owner@gmail.com' };
    draw();
    expect(await screen.findByText('GYM CONSOLE /console')).toBeTruthy();
  });

  it('signed in, with a console page kept from before sign-in: that page', async () => {
    rememberReturn('/console/iron-house/account');
    authState.user = { id: 'owner-1', email: 'owner@gmail.com' };
    draw();
    expect(await screen.findByText('YOUR ACCOUNT /console/iron-house/account')).toBeTruthy();
  });

  it('signed out: back to Sign in, saying Google failed', async () => {
    draw();
    expect(await screen.findByText('SIGN IN /login?error=google_failed')).toBeTruthy();
  });

  it('still restoring the session: stays put, sending nobody anywhere', () => {
    authState.loading = true;
    draw();
    expect(screen.getByText('Signing you in with Google...')).toBeTruthy();
    expect(screen.queryByText(/GYM CONSOLE|SIGN IN|ELSEWHERE/)).toBeNull();
  });
});
