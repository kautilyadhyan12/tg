// THE SHARED COMPUTER'S CLOCK ON THE PAGE (Kd, 2026-12-04): the real sign-in provider and its box, with the server's
// calls stood in and the clock moved by hand. The server's own 30 minutes are proved in the api's
// sharedComputer.test.ts; these prove the page asks first, signs out at the end and says why, and that real use
// keeps it open. Minutes are literal time.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const authService = { getMe: vi.fn(), logout: vi.fn(), stillHere: vi.fn() };
vi.mock('../api/authApi', () => ({ authService }));
vi.mock('../api/userApi', () => ({
  userService: { getProfile: vi.fn(async () => ({ data: { user: { onboardingCompleted: true, timezone: 'UTC' } } })) },
  syncTimezone: vi.fn(async () => {}),
  resetTimezoneSync: vi.fn(),
}));
vi.mock('../utils/storage', () => ({ setCurrentUserId: vi.fn() }));
vi.mock('../sync/syncClient', () => ({ flushSyncQueue: vi.fn(async () => {}) }));

const { AuthProvider } = await import('./AuthContext');

const MIN = 60_000;

function SignInPage() {
  const { state } = useLocation();
  return <p>{state?.signedOutUnused ? 'SIGN IN: SIGNED OUT UNUSED' : 'SIGN IN'}</p>;
}

/** Signed in, on a page of the console; `sharedComputer`: what the server says of this sign-in. */
async function signedIn(sharedComputer) {
  authService.getMe.mockResolvedValue({ data: { user: { id: 'u1', email: 'sam@example.com' }, sharedComputer } });
  render(
    <MemoryRouter initialEntries={['/console']}>
      <AuthProvider>
        <Routes>
          <Route path="/console" element={<p>THE CONSOLE</p>} />
          <Route path="/login" element={<SignInPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  await screen.findByText('THE CONSOLE');
}

const pass = async (ms) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const box = () => screen.queryByTestId('shared-computer-lock');

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  authService.logout.mockResolvedValue({});
  authService.stillHere.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a shared computer nobody uses', () => {
  it('asks "Still there?" with a minute left, then signs out at 30 minutes and the sign-in page says why', async () => {
    await signedIn(true);
    await pass(29 * MIN - 2_000);
    expect(box()).toBeNull();
    await pass(2_000);
    expect(screen.getByRole('alertdialog', { name: 'Still there?' })).toBeTruthy();
    expect(box().textContent).toContain('KWAZO signs you out in');
    await pass(58_000);
    expect(authService.logout).not.toHaveBeenCalled();
    await pass(2_000);
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('SIGN IN: SIGNED OUT UNUSED')).toBeTruthy();
    expect(box()).toBeNull();
  });

  it('Stay signed in keeps the person signed in, and tells the server', async () => {
    await signedIn(true);
    await pass(29 * MIN + 10_000);
    authService.stillHere.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(box()).toBeNull();
    expect(authService.stillHere).toHaveBeenCalledTimes(1);
    await pass(28 * MIN);
    expect(box()).toBeNull();
    expect(authService.logout).not.toHaveBeenCalled();
  });

  it('the box’s Sign out signs out at once, with no word about the 30 minutes', async () => {
    await signedIn(true);
    await pass(29 * MIN + 1_000);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('SIGN IN')).toBeTruthy();
    expect(authService.logout).toHaveBeenCalledTimes(1);
  });

  it('while the box is open, a mouse knocked in passing does not keep it open', async () => {
    await signedIn(true);
    await pass(29 * MIN + 1_000);
    fireEvent.pointerMove(window);
    fireEvent.pointerDown(document.body);
    await pass(1_000);
    expect(box()).not.toBeNull();
    await pass(60_000);
    expect(authService.logout).toHaveBeenCalledTimes(1);
  });
});

describe('somebody using it', () => {
  it('keeps it open, the minutes counted from their last use, and tells the server at most once a minute', async () => {
    await signedIn(true);
    await pass(10 * MIN);
    authService.stillHere.mockClear();
    for (let i = 0; i < 20; i += 1) fireEvent.pointerMove(window);
    fireEvent.keyDown(window, { key: 'a' });
    await pass(2_000);
    expect(authService.stillHere).toHaveBeenCalledTimes(1);
    await pass(5_000);
    fireEvent.pointerMove(window);
    await pass(5_000);
    expect(authService.stillHere).toHaveBeenCalledTimes(1);
    // 29 minutes after the start: no box, as it was used 10 minutes in.
    await pass(29 * MIN - 10 * MIN - 12_000);
    expect(box()).toBeNull();
    // 29 minutes after the last use, the box.
    await pass(10 * MIN + 12_000);
    expect(box()).not.toBeNull();
  });

  it('in another tab of this browser keeps this tab open too', async () => {
    await signedIn(true);
    await pass(29 * MIN + 1_000);
    expect(box()).not.toBeNull();
    // The other tab's use, as it keeps it in the browser.
    window.localStorage.setItem('aihg.sharedComputer.lastUse', String(Date.now()));
    await pass(1_000);
    expect(box()).toBeNull();
    await pass(10 * MIN);
    expect(authService.logout).not.toHaveBeenCalled();
  });
});

describe('a computer not ticked', () => {
  it('never asks and never signs out by itself, and never tells the server', async () => {
    await signedIn(false);
    await pass(31 * MIN);
    expect(box()).toBeNull();
    expect(authService.logout).not.toHaveBeenCalled();
    expect(authService.stillHere).not.toHaveBeenCalled();
  });
});
