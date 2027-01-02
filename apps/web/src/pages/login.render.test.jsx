// The Get started screen, in a browser-shaped test (Kd 2026-09-07: sign-in
// by 6-digit email code is the main way in; Google second; no password).
//
// The pure helpers next door prove the landing decision; these prove the
// SCREEN offers one way in, to the console (Kd, 2026-12-07: members use the
// phone app), walks a person from address to code to the right place, shows the server's words when a code is refused, and never
// draws a password box. Both are needed: a source assertion can be spelled
// around, and the decision being right is worth nothing if the button is not
// wired to it.
//
// `PublicRoute` is exercised here too — it is the second place a signed-in
// person gets sent somewhere, and it used to spell the destination itself.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

// One mutable auth state serves both subjects: `Login` reads `sendCode` and
// `verifyCode`; `ProtectedRoute` (same module) reads `user`/`loading`.
const authState = { user: null, loading: false, sendCode: vi.fn(), verifyCode: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useAuth: () => authState }));

// The overlay's real 500 ms timer would make every assertion race a clock; the
// navigation it wraps is the subject, so it runs straight through.
vi.mock('../context/TransitionContext', () => ({
  useTransition: () => ({ triggerTransition: (cb) => cb() }),
}));

// `toast(...)` itself is the neutral notice (a "too soon" is neither a success
// nor an error), so the mock is callable as well as carrying the two flavours.
vi.mock('react-hot-toast', () => {
  const plain = vi.fn();
  plain.error = vi.fn();
  plain.success = vi.fn();
  return { default: plain };
});

const toast = (await import('react-hot-toast')).default;
const Login = (await import('./Login')).default;
const { PublicRoute } = await import('../components/common/ProtectedRoute');
const { rememberReturn } = await import('./landingRoute');
const { authService } = await import('../api/authApi');
const { NOTICE_LASTS_MS, noteIfBlocked } = await import('../context/blockedNotice');
const { accountBlockedWords } = await import('@app/shared');
const { noteSignedOutUnused, readSharedTick, rememberSharedTick } = await import('../context/sharedComputer');

/** A refusal shaped the way axios hands it back — the server's words are the
 *  thing the screen must show. */
const refusal = (status, error, message, extra = {}) =>
  Object.assign(new Error(message), { response: { status, data: { error, message, ...extra } } });

// Landing markers. Asserting on these rather than on a spied `useNavigate` means
// the real router resolves the real path — a destination that does not exist as
// a route would fail here rather than pass as a string comparison.
const drawLogin = (path = '/login') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<p>MEMBER APP</p>} />
        <Route path="/console" element={<p>GYM CONSOLE</p>} />
        <Route path="/console/:orgSlug/members" element={<p>THE MEMBERS PAGE</p>} />
        <Route path="/onboarding" element={<p>SET UP YOUR PROFILE</p>} />
      </Routes>
    </MemoryRouter>,
  );

const drawPublicRoute = () =>
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicRoute>
              <p>THE LOGIN FORM</p>
            </PublicRoute>
          }
        />
        <Route path="/dashboard" element={<p>MEMBER APP</p>} />
        <Route path="/console" element={<p>GYM CONSOLE</p>} />
        <Route path="/console/:orgSlug/members" element={<p>THE MEMBERS PAGE</p>} />
        <Route path="/onboarding" element={<p>SET UP YOUR PROFILE</p>} />
      </Routes>
    </MemoryRouter>,
  );

const typeEmail = (value = 'kd@example.com') =>
  fireEvent.change(document.querySelector('input[autocomplete="email"]'), { target: { value } });

const askForCode = async (email) => {
  typeEmail(email);
  fireEvent.click(screen.getByText('Continue with email'));
  await screen.findByText('6-digit code');
};

const typeCode = (value) =>
  fireEvent.change(document.querySelector('input[autocomplete="one-time-code"]'), { target: { value } });

const signIn = async () => {
  await askForCode();
  typeCode('123456');
  fireEvent.click(screen.getByText('Continue'));
};

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  authState.user = null;
  authState.loading = false;
  authState.sendCode = vi.fn().mockResolvedValue({ resendAfterSeconds: 60, expiresInSeconds: 600 });
  authState.verifyCode = vi.fn().mockResolvedValue({ user: { id: 'u1', onboardingCompleted: true }, isNewAccount: false });
});

afterEach(() => cleanup());

// ── The worst thing (V5-d): a code checked for an address the screen no longer shows ──

describe('the code is always for the address on screen (V5-d)', () => {
  it('after Use a different email, the new address is shown, sent and checked, and the first one is gone', async () => {
    drawLogin();
    await askForCode('first@example.com');
    expect(screen.getByText('first@example.com')).toBeTruthy();
    fireEvent.click(screen.getByText('Use a different email'));
    await askForCode('second@example.com');
    expect(screen.getByText('second@example.com')).toBeTruthy();
    expect(screen.queryByText('first@example.com')).toBeNull();
    expect(authState.sendCode).toHaveBeenLastCalledWith('second@example.com', undefined);
    typeCode('482913');
    fireEvent.click(screen.getByText('Continue'));
    await waitFor(() => expect(authState.verifyCode).toHaveBeenCalledTimes(1));
    expect(authState.verifyCode).toHaveBeenCalledWith('second@example.com', '482913', false);
  });

  it('the six boxes show exactly the digits typed, in order, and nothing else', async () => {
    drawLogin();
    await askForCode();
    typeCode('4a8 1');
    const cells = [...document.querySelectorAll('.c-otp-cell')].map((c) => c.textContent);
    expect(cells).toEqual(['4', '8', '1', '', '', '']);
    typeCode('');
    expect([...document.querySelectorAll('.c-otp-cell')].map((c) => c.textContent)).toEqual(['', '', '', '', '', '']);
  });

  it('a press on any box keeps the hidden caret at the end, on the lit box; select all is left alone', async () => {
    drawLogin();
    await askForCode();
    typeCode('123456');
    const field = screen.getByLabelText('6-digit code');
    field.setSelectionRange(2, 2);
    fireEvent.select(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([6, 6]);
    field.setSelectionRange(1, 3);
    fireEvent.select(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([6, 6]);
    field.setSelectionRange(0, 6);
    fireEvent.select(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);
  });

  it('the code field is the one the phone fills in, labelled "6-digit code"', async () => {
    drawLogin();
    await askForCode();
    expect(screen.getByLabelText('6-digit code').getAttribute('autocomplete')).toBe('one-time-code');
  });
});

describe('the Get started screen opens the console, and nothing else', () => {
  it('offers no Train door and no member app: one way in, for a business', () => {
    drawLogin();
    expect(screen.queryByText('Train')).toBeNull();
    expect(screen.queryByText(/member app/i)).toBeNull();
    expect(screen.queryByRole('group', { name: /what are you here for/i })).toBeNull();
    expect(document.querySelectorAll('button[aria-pressed]').length).toBe(0);
    expect(screen.getByText('Manage your gym, studio or fitness business.')).toBeTruthy();
  });

  it('keeps ONE email box, and NO password box at all', () => {
    // The password is gone from this screen entirely (Kd 2026-09-07).
    drawLogin();
    expect(document.querySelectorAll('input[autocomplete="email"]').length).toBe(1);
    expect(document.querySelectorAll('input[type="password"]').length).toBe(0);
    expect(screen.queryByText(/forgot password/i)).toBeNull();
    // One door for both, said in the heading: no second button or link to make an account with.
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in or create an account' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /create an account/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /create an account/i })).toBeNull();
  });

  it('still offers Google as the second way in', () => {
    drawLogin();
    expect(screen.getByText('Continue with Google')).toBeTruthy();
  });
});

// ── Address, then code ──────────────────────────────────────────────────────

describe('from the address to the code', () => {
  it('asks the server for a code for the typed address and moves to the code step', async () => {
    drawLogin();
    await askForCode('  Kd@Example.com ');
    expect(authState.sendCode).toHaveBeenCalledWith('Kd@Example.com', undefined);
    expect(screen.getByText(/we sent a 6-digit code to/i)).toBeTruthy();
    expect(screen.getByText('Kd@Example.com')).toBeTruthy();
    // The screen never invents the countdown — it shows the server's number.
    expect(screen.getByText('Resend code in 60s')).toBeTruthy();
    expect(screen.getByText('Resend code in 60s').hasAttribute('disabled')).toBe(true);
  });

  it('refuses to ask with an empty address', () => {
    drawLogin();
    fireEvent.click(screen.getByText('Continue with email'));
    expect(authState.sendCode).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/type your email/i);
  });

  it("shows the server's own words when a code cannot be sent, and stays on the address", async () => {
    authState.sendCode = vi.fn().mockRejectedValue(
      refusal(429, 'code_limit', 'You have asked for too many codes today. Try again in about 23 hours.'),
    );
    drawLogin();
    typeEmail();
    fireEvent.click(screen.getByText('Continue with email'));
    expect((await screen.findByRole('alert')).textContent).toContain('too many codes today');
    expect(screen.queryByText('6-digit code')).toBeNull();
  });

  it('"too soon" goes to the code box with the SERVER\'s countdown, and claims only the wait — never that a code was sent', async () => {
    // "Use a different email" then the same address inside the gap must not
    // strand the person on the address step: usually a live code is in their
    // inbox, and waiting the gap out would spend a code they never needed.
    // But the server refuses the same way when the last code has ALREADY
    // signed someone in (laptop, then phone inside the minute), and it cannot
    // say which without revealing that the address has an account. So the
    // header may say a code was asked for, and nothing more.
    authState.sendCode = vi.fn().mockRejectedValue(
      refusal(429, 'code_too_soon', 'Please wait 37 seconds before asking for a new code.', { retryAfterSeconds: 37 }),
    );
    drawLogin();
    typeEmail();
    fireEvent.click(screen.getByText('Continue with email'));
    expect(await screen.findByText('6-digit code')).toBeTruthy();
    expect(screen.getByText('Resend code in 37s')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/less than a minute ago/i)).toBeTruthy();
    expect(screen.getByText('kd@example.com')).toBeTruthy();
    expect(screen.queryByText(/we sent/i)).toBeNull();
    expect(screen.queryByText(/still valid/i)).toBeNull();
  });

  it('after a "too soon" arrival the header stops saying "a minute ago" once the countdown ends, and a Resend that really sends flips it to "we sent"', async () => {
    // The smallest wait the server can hand out is one second (it never says
    // zero), so the countdown is left to tick out for real: "less than a
    // minute ago" must go with it, or the line is false for as long as the
    // person leaves the tab open.
    authState.sendCode = vi
      .fn()
      .mockRejectedValueOnce(
        refusal(429, 'code_too_soon', 'Please wait 1 second before asking for a new code.', { retryAfterSeconds: 1 }),
      )
      .mockResolvedValueOnce({ resendAfterSeconds: 60, expiresInSeconds: 600 });
    drawLogin();
    typeEmail();
    fireEvent.click(screen.getByText('Continue with email'));
    expect(await screen.findByText(/less than a minute ago/i)).toBeTruthy();
    expect(screen.getByText('Resend code in 1s').hasAttribute('disabled')).toBe(true);

    const resend = await screen.findByText('Resend code', {}, { timeout: 4000 });
    expect(resend.hasAttribute('disabled')).toBe(false);
    expect(screen.queryByText(/less than a minute ago/i)).toBeNull();
    expect(screen.getByText(/type the 6-digit code for/i)).toBeTruthy();
    expect(screen.getByText('kd@example.com')).toBeTruthy();

    fireEvent.click(resend);
    expect(await screen.findByText(/we sent a 6-digit code to/i)).toBeTruthy();
    expect(screen.queryByText(/type the 6-digit code for/i)).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('New code sent.');
  }, 10_000);

  it('offers Resend at once when the server says so, asks again on press, and says a new code was sent', async () => {
    authState.sendCode = vi.fn().mockResolvedValue({ resendAfterSeconds: 0, expiresInSeconds: 600 });
    drawLogin();
    await askForCode();
    const resend = screen.getByText('Resend code');
    expect(resend.hasAttribute('disabled')).toBe(false);
    fireEvent.click(resend);
    await waitFor(() => expect(authState.sendCode).toHaveBeenCalledTimes(2));
    expect(toast.success).toHaveBeenCalledWith('New code sent.');
  });

  it('Resend refused as "too soon" says only that a code was asked for inside the minute — not "sent", not "still valid"', async () => {
    // Two tabs on the same address: this tab's countdown has ended, the other
    // tab asked inside the gap, the server refuses, so no new code was sent.
    // The other tab's code may be unused or may have signed them in already;
    // the notice must not claim either.
    authState.sendCode = vi
      .fn()
      .mockResolvedValueOnce({ resendAfterSeconds: 0, expiresInSeconds: 600 })
      .mockRejectedValueOnce(
        refusal(429, 'code_too_soon', 'Please wait 41 seconds before asking for a new code.', { retryAfterSeconds: 41 }),
      );
    drawLogin();
    await askForCode();
    fireEvent.click(screen.getByText('Resend code'));
    expect(await screen.findByText('Resend code in 41s')).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledTimes(1);
    const [notice] = toast.mock.calls[0];
    expect(notice).toMatch(/less than a minute ago/i);
    expect(notice).not.toMatch(/still valid|sent/i);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('6-digit code')).toBeTruthy();
    // The header flips from "we sent" to the same claim as the toast, and no
    // more than that.
    expect(screen.getByText(/you asked for a code for/i)).toBeTruthy();
    expect(screen.getByText(/less than a minute ago/i)).toBeTruthy();
    expect(screen.queryByText(/we sent/i)).toBeNull();
    expect(screen.queryByText(/still valid/i)).toBeNull();
  });

  it('"Use a different email" goes back to the address step', async () => {
    drawLogin();
    await askForCode();
    fireEvent.click(screen.getByText('Use a different email'));
    expect(document.querySelector('input[autocomplete="email"]')).toBeTruthy();
    expect(screen.queryByText('6-digit code')).toBeNull();
  });

  it('keeps only digits in the code box, six at most', async () => {
    drawLogin();
    await askForCode();
    typeCode('12ab34-5678');
    expect(document.querySelector('input[autocomplete="one-time-code"]').value).toBe('123456');
  });

  it("a refused code shows the server's words (the tries left) and stays on the code step", async () => {
    authState.verifyCode = vi.fn().mockRejectedValue(
      refusal(400, 'invalid_code', 'That code is not right. You have 4 tries left.'),
    );
    drawLogin();
    await signIn();
    expect((await screen.findByRole('alert')).textContent).toContain('4 tries left');
    expect(screen.getByText('6-digit code')).toBeTruthy();
    expect(screen.queryByText('MEMBER APP')).toBeNull();
  });
});

// ── Where a proved code ends up ─────────────────────────────────────────────

describe('a proved code goes to the console', () => {
  it('sends the typed address and code to the server', async () => {
    drawLogin();
    await signIn();
    await waitFor(() => expect(authState.verifyCode).toHaveBeenCalledWith('kd@example.com', '123456', false));
  });

  it('takes a returning sign-in to the console, never the member app', async () => {
    drawLogin();
    await signIn();
    expect(await screen.findByText('GYM CONSOLE')).toBeTruthy();
    expect(screen.queryByText('MEMBER APP')).toBeNull();
  });

  it('takes a brand-new account to the console too, never setup, and says the account is ready', async () => {
    authState.verifyCode = vi.fn().mockResolvedValue({ user: { id: 'u1' }, isNewAccount: true });
    drawLogin();
    await signIn();
    expect(await screen.findByText('GYM CONSOLE')).toBeTruthy();
    expect(screen.queryByText('SET UP YOUR PROFILE')).toBeNull();
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/account is ready/i));
  });

  it('a returning sign-in is NOT greeted as a new account', async () => {
    drawLogin();
    await signIn();
    expect(await screen.findByText('GYM CONSOLE')).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('opens the business page that was being opened when sign-in was asked for (19b-ii)', async () => {
    rememberReturn('/console/iron-house/members');
    drawLogin();
    await signIn();
    expect(await screen.findByText('THE MEMBERS PAGE')).toBeTruthy();
  });

  it('a "member" door left in this browser by an older visit changes nothing', async () => {
    window.sessionStorage.setItem('aihg_login_door', 'member');
    drawLogin();
    expect(screen.queryByText('Train')).toBeNull();
    await signIn();
    expect(await screen.findByText('GYM CONSOLE')).toBeTruthy();
  });
});

// ── Coming back already signed in ───────────────────────────────────────────

describe('landing on the Get started page while already signed in', () => {
  it('goes on to the console, whatever an older visit left in this browser', async () => {
    authState.user = { id: 'u1' };
    window.sessionStorage.setItem('aihg_login_door', 'member');
    drawPublicRoute();
    expect(await screen.findByText('GYM CONSOLE')).toBeTruthy();
  });

  it('goes on to the business page kept for sign-in', async () => {
    authState.user = { id: 'u1' };
    rememberReturn('/console/iron-house/members');
    drawPublicRoute();
    expect(await screen.findByText('THE MEMBERS PAGE')).toBeTruthy();
  });

  it('still shows the form to somebody with no session', () => {
    drawPublicRoute();
    expect(screen.getByText('THE LOGIN FORM')).toBeTruthy();
  });
});

// ── The robot check (ROADMAP Stage 4 item 10) ───────────────────────────────

describe('the robot check, once the server asks for it', () => {
  // Cloudflare's box, as the page sees it: `pass()` hands the page a token.
  let drawn = null;
  const turnstile = {
    render: vi.fn((_el, options) => {
      drawn = options;
      return 'widget-1';
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  };
  const pass = (token) => act(() => drawn.callback(token));
  const askedFor = () =>
    refusal(403, 'robot_check', "One quick check that you're not a robot, then we'll send your code.", { robotCheckKey: 'site-key' });

  beforeEach(() => {
    drawn = null;
    window.turnstile = turnstile;
    for (const fn of Object.values(turnstile)) fn.mockClear();
  });
  afterEach(() => {
    delete window.turnstile;
  });

  it('draws no box until the server asks', async () => {
    drawLogin();
    await askForCode();
    expect(turnstile.render).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="robot-check"]')).toBeNull();
  });

  it('asked for: the box appears with its words, and once it passes the code is sent by itself', async () => {
    authState.sendCode = vi
      .fn()
      .mockRejectedValueOnce(askedFor())
      .mockResolvedValueOnce({ resendAfterSeconds: 60, expiresInSeconds: 600 });
    drawLogin();
    typeEmail('kd@example.com');
    fireEvent.click(screen.getByText('Continue with email'));
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    expect(turnstile.render.mock.calls[0][1]).toMatchObject({ sitekey: 'site-key', action: 'sign_in' });
    expect(screen.getByRole('status').textContent).toMatch(/not a robot, then we'll send your code/);
    // Still on the address step: nothing was sent.
    expect(screen.queryByText('6-digit code')).toBeNull();

    pass('tok-1');
    await screen.findByText('6-digit code');
    expect(authState.sendCode).toHaveBeenLastCalledWith('kd@example.com', 'tok-1');
    expect(authState.sendCode).toHaveBeenCalledTimes(2);
    // The answer is spent: the box is reset for the next send.
    expect(turnstile.reset).toHaveBeenCalledWith('widget-1');
  });

  it('a failed answer waits for the person to press again, so it can never loop', async () => {
    authState.sendCode = vi
      .fn()
      .mockRejectedValueOnce(askedFor())
      .mockRejectedValueOnce(refusal(403, 'robot_failed', "We couldn't check that you're not a robot. Please try again.", { robotCheckKey: 'site-key' }))
      .mockResolvedValueOnce({ resendAfterSeconds: 60, expiresInSeconds: 600 });
    drawLogin();
    typeEmail('kd@example.com');
    fireEvent.click(screen.getByText('Continue with email'));
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    pass('tok-1');
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/couldn't check/));
    pass('tok-2');
    expect(authState.sendCode).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByText('Continue with email'));
    await screen.findByText('6-digit code');
    expect(authState.sendCode).toHaveBeenLastCalledWith('kd@example.com', 'tok-2');
  });

  it('asked for on Resend: once the box passes, the new code is sent by itself', async () => {
    authState.sendCode = vi
      .fn()
      .mockResolvedValueOnce({ resendAfterSeconds: 0, expiresInSeconds: 600 })
      .mockRejectedValueOnce(askedFor())
      .mockResolvedValueOnce({ resendAfterSeconds: 60, expiresInSeconds: 600 });
    drawLogin();
    await askForCode('kd@example.com');
    fireEvent.click(screen.getByText('Resend code'));
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    pass('tok-9');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('New code sent.'));
    expect(authState.sendCode).toHaveBeenLastCalledWith('kd@example.com', 'tok-9');
  });
});

// ── Shared computer (Kd, 2026-12-04) ────────────────────────────────────────

describe('Shared computer, on the sign-in page', () => {
  const tick = () => screen.getByRole('checkbox', { name: 'This is a shared computer' });

  it('starts unticked on a computer where nobody ticked it, with its line, and an unticked sign-in sends no tick', async () => {
    drawLogin();
    expect(tick().checked).toBe(false);
    expect(screen.getByText('Tick this if other people use this computer, such as the front desk. KWAZO signs you out after 30 minutes without use.')).toBeTruthy();
    await signIn();
    await waitFor(() => expect(authState.verifyCode).toHaveBeenCalledWith('kd@example.com', '123456', false));
  });

  it('ticked, the code sign-in carries it, and this computer keeps it for the next person', async () => {
    drawLogin();
    fireEvent.click(tick());
    expect(readSharedTick()).toBe(true);
    await signIn();
    await waitFor(() => expect(authState.verifyCode).toHaveBeenCalledWith('kd@example.com', '123456', true));
  });

  it('starts ticked where the last person left it ticked, and unticking it is kept too', () => {
    rememberSharedTick(true);
    drawLogin();
    expect(tick().checked).toBe(true);
    fireEvent.click(tick());
    expect(readSharedTick()).toBe(false);
  });

  it('Continue with Google carries the tick to the server', () => {
    const real = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { href: '' } });
    try {
      drawLogin();
      fireEvent.click(screen.getByText('Continue with Google'));
      expect(window.location.href.endsWith('/v1/auth/google')).toBe(true);
      fireEvent.click(tick());
      fireEvent.click(screen.getByText('Continue with Google'));
      expect(window.location.href.endsWith('/v1/auth/google?sharedComputer=1')).toBe(true);
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: real });
    }
  });

  it('opened by the 30 minutes running out, it says why the person was signed out, once, even if the page reloaded', () => {
    // Kept in the tab: a console read refused on its way back reloads the sign-in page from scratch.
    noteSignedOutUnused();
    drawLogin();
    expect(screen.getByTestId('signed-out-unused').textContent).toBe('You were signed out because nobody used KWAZO for 30 minutes.');
    cleanup();
    drawLogin();
    expect(screen.queryByTestId('signed-out-unused')).toBeNull();
  });

  it("a person KWAZO has blocked reads why, whether their sign-in was ended or Google's was refused, and not on the next visit (14e)", async () => {
    const words = accountBlockedWords('abuse');
    noteIfBlocked({ error: 'account_blocked', message: words });
    const clock = vi.spyOn(Date, 'now');
    try {
      drawLogin();
      expect(screen.getByTestId('account-blocked').textContent).toBe(words);
      // The page that was open draws this one, then the browser loads it afresh: it still says why.
      cleanup();
      drawLogin();
      expect(screen.getByTestId('account-blocked').textContent).toBe(words);
      cleanup();
      // Half a minute on, whoever opens it is not told it of themselves.
      clock.mockReturnValue(Date.now() + NOTICE_LASTS_MS);
      drawLogin();
      expect(screen.queryByTestId('account-blocked')).toBeNull();
    } finally {
      clock.mockRestore();
      window.sessionStorage.clear();
    }
    cleanup();
    // Google's: the page asks the server, by the word the server put in the address.
    const why = 'a'.repeat(64);
    const asked = vi.spyOn(authService, 'googleRefused').mockResolvedValueOnce(accountBlockedWords('spam'));
    drawLogin(`/login?error=account_blocked&why=${why}`);
    expect((await screen.findByTestId('account-blocked')).textContent).toBe(accountBlockedWords('spam'));
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith(why);
    // It stays on the page: never the passing word as well.
    expect(toast.error).not.toHaveBeenCalled();
    asked.mockRestore();
  });

  it('a link somebody else made never says an account is blocked (14e)', async () => {
    const asked = vi.spyOn(authService, 'googleRefused').mockRejectedValue(refusal(404, 'not_found', 'Sign-in failed. Please try again.'));
    for (const [address, asks] of [['reason=illegal', 0], [`why=${'b'.repeat(64)}`, 1]]) {
      vi.mocked(toast.error).mockClear();
      asked.mockClear();
      drawLogin(`/login?error=account_blocked&${address}`);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sign-in failed. Please try again.'));
      expect(asked).toHaveBeenCalledTimes(asks);
      expect(screen.queryByTestId('account-blocked')).toBeNull();
      cleanup();
    }
    asked.mockRestore();
  });

  it('a sign-in that ended for anything else keeps nothing of the kind', () => {
    noteIfBlocked({ error: 'invalid_refresh', message: 'Invalid refresh token' });
    noteIfBlocked(undefined);
    drawLogin();
    expect(screen.queryByTestId('account-blocked')).toBeNull();
  });

  it('says nothing of the kind on an ordinary visit', () => {
    drawLogin();
    expect(screen.queryByTestId('signed-out-unused')).toBeNull();
    expect(screen.queryByTestId('account-blocked')).toBeNull();
  });
});
