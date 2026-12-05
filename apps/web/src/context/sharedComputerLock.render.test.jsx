// THE SHARED COMPUTER'S CLOCK ON THE PAGE (Kd, 2026-12-04): the real sign-in provider and its box, with the server's
// calls stood in and the clock moved by hand. The server's own 30 minutes are proved in the api's
// sharedComputer.test.ts; these prove the page asks first, signs out at the end and says why, and that real use
// keeps it open. Minutes are literal time.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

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
const { readSignedOutUnused } = await import('./sharedComputer');
const { GYM_DOOR, MEMBER_DOOR, readDoor, rememberDoor } = await import('../pages/landingRoute');

const MIN = 60_000;

/** The sign-in page as the real one reads it: from the tab, where a reload keeps it. */
function SignInPage() {
  return <p>{readSignedOutUnused() ? 'SIGN IN: SIGNED OUT UNUSED' : 'SIGN IN'}</p>;
}

/** Signed in, on `at` (a page of the console unless said); `sharedComputer`: what the server says of this sign-in. */
async function signedIn(sharedComputer, at = '/console') {
  authService.getMe.mockResolvedValue({ data: { user: { id: 'u1', email: 'sam@example.com' }, sharedComputer } });
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider>
        <Routes>
          <Route path="/console" element={<p>THE CONSOLE</p>} />
          <Route path="/dashboard" element={<p>THE MEMBER APP</p>} />
          <Route path="/login" element={<SignInPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  await screen.findByText(at === '/console' ? 'THE CONSOLE' : 'THE MEMBER APP');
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
    // The next person at this business's computer finds its door chosen.
    expect(readDoor()).toBe(GYM_DOOR);
  });

  it('the reason is kept before the sign-out starts, so a page reloaded on the way still says it', async () => {
    let signingOut;
    authService.logout.mockReturnValue(new Promise((resolve) => (signingOut = resolve)));
    await signedIn(true);
    await pass(30 * MIN);
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(readSignedOutUnused()).toBe(true);
    signingOut({});
  });

  it('from the member app, the door is left to the next person', async () => {
    rememberDoor(MEMBER_DOOR);
    await signedIn(true, '/dashboard');
    await pass(30 * MIN);
    expect(await screen.findByText('SIGN IN: SIGNED OUT UNUSED')).toBeTruthy();
    expect(readDoor()).toBeNull();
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
    expect(readSignedOutUnused()).toBe(false);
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
