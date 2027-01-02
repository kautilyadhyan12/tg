// THE SHARED COMPUTER'S CLOCK ON THE PAGE (Kd, 2026-12-04): the real sign-in provider and its box, with the server's
// calls stood in and the clock moved by hand. The server's own 30 minutes are proved in the api's
// sharedComputer.test.ts; these prove the page asks first, signs out at the end and says why, and that real use
// keeps it open. Minutes are literal time.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';

const authService = { getMe: vi.fn(), logout: vi.fn(), stillHere: vi.fn() };
vi.mock('../api/authApi', () => ({ authService }));
vi.mock('../api/userApi', () => ({
  userService: { getProfile: vi.fn(async () => ({ data: { user: { onboardingCompleted: true, timezone: 'UTC' } } })) },
  syncTimezone: vi.fn(async () => {}),
  resetTimezoneSync: vi.fn(),
}));
vi.mock('../utils/storage', () => ({ setCurrentUserId: vi.fn() }));

const { AuthProvider, useAuth } = await import('./AuthContext');
const { readSignedOutUnused, readSignOutOwed } = await import('./sharedComputer');
const { userService } = await import('../api/userApi');

const MIN = 60_000;

/** The sign-in page as the real one reads it: from the tab, where a reload keeps it. */
function SignInPage() {
  const { signOutOwed } = useAuth();
  return <p>{`${readSignedOutUnused() ? 'SIGN IN: SIGNED OUT UNUSED' : 'SIGN IN'}${signOutOwed ? ', NOT FINISHED' : ''}`}</p>;
}

/** A page of the console, which opens the sign-in page when nobody is signed in. */
function ConsolePage() {
  return useAuth().user ? <p>THE CONSOLE</p> : <Navigate to="/login" replace />;
}

/** Signed in, on `at` (a page of the console unless said); `sharedComputer`: what the server says of this sign-in. */
async function signedIn(sharedComputer, at = '/console') {
  authService.getMe.mockResolvedValue({ data: { user: { id: 'u1', email: 'sam@example.com' }, sharedComputer } });
  draw(at);
  await screen.findByText(at === '/console' ? 'THE CONSOLE' : 'THE MEMBER APP');
  // The page settled: what it does after drawing (the box's listeners) has run, as on a computer left open.
  await pass(0);
}

function draw(at) {
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider>
        <Routes>
          <Route path="/console" element={<ConsolePage />} />
          <Route path="/dashboard" element={<p>THE MEMBER APP</p>} />
          <Route path="/login" element={<SignInPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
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

  // The server counts from the page's last report, up to a minute later than the page does: until then it still knows them.
  it('the 30 minutes ran and the server could not be told: the page says only why, and the next load opens nobody', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    authService.logout.mockRejectedValue(new Error('Network Error'));
    await signedIn(true);
    await pass(30 * MIN);
    expect(await screen.findByText('SIGN IN: SIGNED OUT UNUSED')).toBeTruthy();
    expect(readSignOutOwed()).toBe(true);

    cleanup();
    authService.getMe.mockClear();
    authService.logout.mockClear();
    authService.logout.mockResolvedValue({});
    draw('/console');
    expect(await screen.findByText('SIGN IN: SIGNED OUT UNUSED')).toBeTruthy();
    expect(authService.getMe).not.toHaveBeenCalled();
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(readSignOutOwed()).toBe(false);
    quiet.mockRestore();
  });

  // 33b: the box is drawn over every page, and takes the look chosen on this device.
  it.each([
    ['light', 't-light'],
    ['dark', 't-dark'],
    [null, 't-dark'],
  ])('the box is in the look chosen on this device (%s)', async (kept, look) => {
    if (kept !== null) window.localStorage.setItem('kwazo.console.look', kept);
    await signedIn(true);
    await pass(29 * MIN);
    expect(box().className.split(' ')).toContain(look);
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

  it('a computer woken from sleep after the 30 minutes: the first move of the mouse signs out, it does not start them again', async () => {
    await signedIn(true);
    authService.stillHere.mockClear();
    // Asleep for two hours: the clock moves on and the page's ticks never run.
    vi.setSystemTime(Date.now() + 120 * MIN);
    fireEvent.pointerMove(window);
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(readSignedOutUnused()).toBe(true);
    expect(await screen.findByText('SIGN IN: SIGNED OUT UNUSED')).toBeTruthy();
    expect(authService.stillHere).not.toHaveBeenCalled();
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
    const usedAt = Date.now();
    for (let i = 0; i < 20; i += 1) fireEvent.pointerMove(window);
    fireEvent.keyDown(window, { key: 'a' });
    // Written where every other tab of the browser reads it.
    expect(Number(window.localStorage.getItem('aihg.sharedComputer.lastUse'))).toBeGreaterThanOrEqual(usedAt);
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

// Another tab of the same browser shares its cookies: a sign-out or a sign-in there is one here too (round one's H1).
describe('another tab of this browser signs out, or signs in as somebody else', () => {
  let realLocation;
  const replace = vi.fn();
  const reload = vi.fn();
  beforeEach(() => {
    realLocation = window.location;
    replace.mockClear();
    reload.mockClear();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, pathname: '/console/iron-house', replace, reload } });
  });
  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  });
  /** What another tab writes, as the browser tells this one. */
  const otherTab = (mark) =>
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'aihg.signIn', newValue: mark === null ? null : JSON.stringify(mark) }));
    });

  it('Switch person or Sign out there: this tab opens the sign-in page at once, with no word about the 30 minutes', async () => {
    await signedIn(true);
    await otherTab({ who: null, unused: false, at: 1 });
    expect(replace).toHaveBeenCalledWith('/login');
    expect(readSignedOutUnused()).toBe(false);
    // The other tab has already signed out with the server.
    expect(authService.logout).not.toHaveBeenCalled();
  });

  it('the next person signed in there: this tab opens again where it was, as them, never as the last person', async () => {
    await signedIn(true);
    await otherTab({ who: 'u2', unused: false, at: 2 });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('the same person signed in again there: this tab stays as it is', async () => {
    await signedIn(true);
    await otherTab({ who: 'u1', unused: false, at: 3 });
    await otherTab({ who: 'u1', unused: false, at: 4 });
    expect(replace).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('tabs of one person opening together: none writes a new mark the browser already holds, none reloads another', async () => {
    window.localStorage.setItem('aihg.signIn', JSON.stringify({ who: 'u1', unused: false, at: 7 }));
    await signedIn(true);
    expect(JSON.parse(window.localStorage.getItem('aihg.signIn')).at).toBe(7);
  });

  it('a mark naming this tab’s person while its profile is still being read changes nothing', async () => {
    let profileRead;
    userService.getProfile.mockImplementationOnce(
      () => new Promise((resolve) => {
        profileRead = () => resolve({ data: { user: { onboardingCompleted: true, timezone: 'UTC' } } });
      }),
    );
    authService.getMe.mockResolvedValue({ data: { user: { id: 'u1', email: 'sam@example.com' }, sharedComputer: true } });
    render(
      <MemoryRouter initialEntries={['/console']}>
        <AuthProvider>
          <Routes>
            <Route path="/console" element={<p>THE CONSOLE</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
    await pass(0);
    expect(profileRead).toBeTypeOf('function');
    await otherTab({ who: 'u1', unused: false, at: 9 });
    expect(reload).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    // Somebody else signing in there, at that same moment, still reloads it.
    await otherTab({ who: 'u2', unused: false, at: 10 });
    expect(reload).toHaveBeenCalledTimes(1);
    await act(async () => {
      profileRead();
    });
  });

  it('the 30 minutes ran out there: this tab says why too', async () => {
    await signedIn(true);
    await otherTab({ who: null, unused: true, at: 5 });
    expect(replace).toHaveBeenCalledWith('/login');
    expect(readSignedOutUnused()).toBe(true);
  });

  it('on a computer not ticked too: a sign-out in one tab is a sign-out in every tab', async () => {
    await signedIn(false);
    await otherTab({ who: null, unused: false, at: 6 });
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('anything else written there, or a mark cleared, changes nothing', async () => {
    await signedIn(true);
    await otherTab(null);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'aihg.signIn', newValue: 'not a mark' }));
      window.dispatchEvent(new StorageEvent('storage', { key: 'something.else', newValue: JSON.stringify({ who: null }) }));
    });
    expect(replace).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('this tab tells the others: who signed in, a sign-out, and the 30 minutes running out', async () => {
    const mark = () => JSON.parse(window.localStorage.getItem('aihg.signIn'));
    await signedIn(true);
    expect(mark().who).toBe('u1');
    await pass(29 * MIN + 1_000);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByText('SIGN IN');
    expect(mark()).toMatchObject({ who: null, unused: false });
    cleanup();
    window.localStorage.removeItem('aihg.signIn');
    await signedIn(true);
    // The reason goes to the other tabs before the server is even asked.
    let marked = null;
    authService.logout.mockImplementation(async () => {
      marked = mark();
      return {};
    });
    await pass(30 * MIN);
    await screen.findByText('SIGN IN: SIGNED OUT UNUSED');
    expect(marked).toMatchObject({ who: null, unused: true });
    expect(mark()).toMatchObject({ who: null, unused: true });
  });

  it('a page that could not reach the server tells the other tabs nothing', async () => {
    window.localStorage.setItem('aihg.signIn', JSON.stringify({ who: 'u1', unused: false, at: 7 }));
    authService.getMe.mockRejectedValue(new Error('offline'));
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<SignInPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
    await screen.findByText('SIGN IN');
    expect(JSON.parse(window.localStorage.getItem('aihg.signIn')).who).toBe('u1');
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
