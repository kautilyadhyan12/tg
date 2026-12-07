// The two invitation emails' links. A member's (`/join/{slug}`) says to join in the phone app, signed in
// or not (Kd, 2026-12-07: the browser has no member pages); a staff member's (`/staff-invitation`) opens
// sign-in, and the console once signed in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const authState = { user: null, loading: false };
vi.mock('../context/AuthContext', () => ({ useAuth: () => authState }));

const InvitationLink = (await import('./InvitationLink')).default;
const StaffInvitationLink = (await import('./StaffInvitationLink')).default;
const { isSignedOutPage } = await import('../api/authApi');

const draw = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/join/:slug" element={<InvitationLink />} />
        <Route path="/staff-invitation" element={<StaffInvitationLink />} />
        <Route path="/login" element={<p>SIGN IN PAGE</p>} />
        <Route path="/console" element={<p>GYM CONSOLE</p>} />
        <Route path="/invitations" element={<p>MEMBER INVITATIONS</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  authState.user = null;
  authState.loading = false;
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe("a member's invitation email link", () => {
  const LINE =
    'Open the KWAZO app on your phone and sign in with the email address this invitation was sent to. Your invitation will be waiting.';

  it('is a page a signed-out person stays on', () => {
    expect(isSignedOutPage('/join/iron-house')).toBe(true);
  });

  it('signed out: says to open the app and sign in there, and offers no way into the browser', () => {
    draw('/join/iron-house');
    expect(screen.getByRole('heading', { name: "You're invited" })).toBeTruthy();
    expect(screen.getByText(LINE)).toBeTruthy();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  // The page reads no sign-in today, so this holds by construction; it is here for the day somebody makes the
  // page read one and sends a signed-in member on to a page the browser no longer has.
  it('signed in: the same page, never a member page in the browser', () => {
    authState.user = { id: 'u1' };
    draw('/join/iron-house');
    expect(screen.getByText(LINE)).toBeTruthy();
    expect(screen.queryByText('MEMBER INVITATIONS')).toBeNull();
  });
});

describe("a staff invitation email's link (4a-i)", () => {
  // A refused sign-in check sends every page not on this list to /login (V5-d's walk).
  it('is a page a signed-out person stays on', () => {
    expect(isSignedOutPage('/staff-invitation')).toBe(true);
    expect(isSignedOutPage('/staff-invitation/')).toBe(true);
    expect(isSignedOutPage('/staff-invitations')).toBe(false);
  });

  it('signed out: Sign in opens the sign-in page', async () => {
    draw('/staff-invitation');
    expect(screen.getByRole('heading', { name: "You're invited to help run a gym or studio" })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Sign in/ }));
    expect(await screen.findByText('SIGN IN PAGE')).toBeTruthy();
  });

  it('signed in: goes to the console, where the invitation waits', async () => {
    authState.user = { id: 'u1' };
    draw('/staff-invitation');
    expect(await screen.findByText('GYM CONSOLE')).toBeTruthy();
  });
});
