// "Before you start" (RULINGS 2026-09-07; ROADMAP 4d and Stage 5 14e-i): the date of birth, the fitness notice
// and "I agree", straight after signing in, once per account and again for new words. The worst thing it could do:
// let somebody under the app's age in, or keep anything of a person it turned away.
//
// The REAL provider and the REAL guard, with only the network stood in: the
// sign-in calls, the profile read whose flag the guard reads, and the tap's
// own request. So these prove the wiring end to end — a flag the provider
// forgot to carry, or a guard that stopped reading it, turns them red — not
// just that the screen draws.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, configure } from '@testing-library/react';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CURRENT_DISCLAIMER_VERSION, CURRENT_PARENT_VERSION, DISCLAIMER_WORDINGS, PRIVACY_VERSION, START_WORDS, TERMS_VERSION } from '@app/shared';

configure({ asyncUtilTimeout: 3000 });

const authService = { getMe: vi.fn(), sendCode: vi.fn(), verifyCode: vi.fn(), logout: vi.fn() };
const http = { post: vi.fn() };
vi.mock('../api/authApi', () => ({ default: http, authService }));
const profile = { read: vi.fn() };
vi.mock('../api/userApi', () => ({
  userService: { getProfile: () => profile.read() },
  syncTimezone: vi.fn(async () => {}),
  resetTimezoneSync: vi.fn(),
}));
vi.mock('../utils/storage', () => ({ setCurrentUserId: vi.fn() }));
vi.mock('../sync/syncClient', () => ({ flushSyncQueue: vi.fn(async () => {}) }));
vi.mock('../context/TransitionContext', () => ({
  useTransition: () => ({ triggerTransition: (cb) => cb() }),
}));
vi.mock('react-hot-toast', () => {
  const plain = vi.fn();
  plain.error = vi.fn();
  plain.success = vi.fn();
  return { default: plain };
});

await import('react-hot-toast');
const { AuthProvider } = await import('../context/AuthContext');
const { ProtectedRoute, PublicRoute } = await import('../components/common/ProtectedRoute');
const Login = (await import('./Login')).default;
const GoogleAuthSuccess = (await import('./GoogleAuthSuccess')).default;
const { APP_VERSION } = await import('../api/healthApi');
const { GYM_DOOR, readJoinCode, rememberDoor } = await import('./landingRoute');

const WORDS = DISCLAIMER_WORDINGS.sign_up[CURRENT_DISCLAIMER_VERSION.sign_up];

/** The routes as App.jsx draws them, each page behind its own guard. */
const draw = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/auth/google/success" element={<GoogleAuthSuccess />} />
          <Route path="/onboarding" element={<ProtectedRoute requireOnboarding={false}><p>SET UP YOUR PROFILE</p></ProtectedRoute>} />
          <Route path="/dashboard" element={<ProtectedRoute><p>MEMBER APP</p></ProtectedRoute>} />
          <Route path="/console" element={<ProtectedRoute requireOnboarding={false} requireSignUpNote={false}><p>GYM CONSOLE</p></ProtectedRoute>} />
          {/* An old poster's address, as App.jsx draws it since join codes were switched off (3c). */}
          <Route path="/org/join" element={<Navigate to="/invitations" replace />} />
          <Route path="/invitations" element={<ProtectedRoute requireInvitations={false}><p>INVITATIONS PAGE</p></ProtectedRoute>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

const USER = { id: '3f0c1a52-6a3b-4a53-9a55-2d6f3f6b9b10', email: 'new@example.com', displayName: 'new' };

/** The profile the server answers with: the two gates, as this account stands. */
const profileSays = (facts) =>
  profile.read.mockResolvedValue({ data: { user: { ...USER, timezone: 'UTC', ...facts } } });

const signedIn = () => authService.getMe.mockResolvedValue({ data: { user: USER } });

/** Signs in by email code, the way a person does on "Get started". */
const signInByCode = async () => {
  authService.verifyCode.mockResolvedValue({ data: { user: USER, isNewAccount: true } });
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'new@example.com' } });
  fireEvent.click(screen.getByText('Continue with email'));
  fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
};

const note = () => screen.findByRole('heading', { name: 'Before you start' });
const continueButton = () => screen.getByRole('button', { name: START_WORDS.agreeButton });
/** The words a person reads, without the numbers inside the date's lists. */
const shownWords = () => {
  const copy = document.body.cloneNode(true);
  copy.querySelectorAll('select').forEach((list) => list.remove());
  return copy.textContent;
};

/** The date of birth, picked from the three lists; `year` decides the age. */
const typeDate = (day, month, year) => {
  fireEvent.change(screen.getByLabelText('Day'), { target: { value: day } });
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: month } });
  fireEvent.change(screen.getByLabelText('Year'), { target: { value: year } });
};
/** An adult's date, then Agree and continue: the one request goes. */
const giveItAll = async () => {
  typeDate('21', '4', '1994');
  fireEvent.click(continueButton());
};
const THIS_YEAR = new Date().getFullYear();

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  authService.getMe.mockRejectedValue(Object.assign(new Error('unauthorized'), { response: { status: 401 } }));
  authService.sendCode.mockResolvedValue({ data: { resendAfterSeconds: 60, expiresInSeconds: 600 } });
  authService.logout.mockResolvedValue({});
  window.localStorage.clear();
  http.post.mockImplementation(async () => ({ data: { result: 'started' } }));
});

afterEach(() => cleanup());

describe('the sign-up note', () => {
  it('comes straight after the email code, before setup, with no tick to make, and nothing shows until the date is picked and Agree and continue pressed', async () => {
    profileSays({ onboardingCompleted: false, signUpDisclaimerAgreed: false });
    draw('/login');
    await signInByCode();

    await note();
    expect(screen.getByText(WORDS)).toBeTruthy();
    expect(screen.queryByText('SET UP YOUR PROFILE')).toBeNull();
    // No age is named before the date is given.
    expect(shownWords()).not.toMatch(/\b1[3-9]\b|\b2[01]\b/);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

    expect(screen.getByText(START_WORDS.stillToDo)).toBeTruthy();
    expect(continueButton().disabled).toBe(true);
    typeDate('21', '4', '1994');
    expect(screen.queryByText(START_WORDS.stillToDo)).toBeNull();
    expect(screen.queryByText(START_WORDS.parentTitle)).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
    fireEvent.click(continueButton());

    expect(await screen.findByText('SET UP YOUR PROFILE')).toBeTruthy();
    expect(http.post).toHaveBeenCalledTimes(1);
    const [url, body] = http.post.mock.calls[0];
    expect(url).toBe('/v1/users/me/start');
    expect(body).toMatchObject({
      dateOfBirth: '1994-04-21',
      agreed: { note: CURRENT_DISCLAIMER_VERSION.sign_up, terms: TERMS_VERSION, privacy: PRIVACY_VERSION },
      appVersion: APP_VERSION,
    });
    expect(body.agreed).not.toHaveProperty('parent');
    expect(screen.queryByRole('heading', { name: 'Before you start' })).toBeNull();
  });

  it('a day past the month\'s end moves back to its last day, and a list starts on its own name', async () => {
    signedIn();
    profileSays({ onboardingCompleted: false, signUpDisclaimerAgreed: false });
    draw('/dashboard');

    await note();
    expect(screen.getByLabelText('Day').value).toBe('');
    expect(continueButton().disabled).toBe(true);
    typeDate('31', '2', '1994');
    expect(screen.getByLabelText('Day').value).toBe('28');
    expect(continueButton().disabled).toBe(false);
  });

  it('THE WORST THING: somebody the server turns away is signed out, and this browser shows only the sorry', async () => {
    signedIn();
    profileSays({ onboardingCompleted: false, signUpDisclaimerAgreed: false });
    http.post.mockResolvedValue({ data: { result: 'turned_away' } });
    draw('/dashboard');

    await note();
    typeDate('1', '1', String(THIS_YEAR - 14));
    // Under 18 on this computer's day: the parent's box first.
    expect(screen.getByText(START_WORDS.parentTitle)).toBeTruthy();
    expect(continueButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: START_WORDS.parentTick }));
    fireEvent.click(continueButton());

    expect(await screen.findByRole('heading', { name: START_WORDS.turnedAwayTitle })).toBeTruthy();
    expect(screen.getByText(START_WORDS.turnedAwayText)).toBeTruthy();
    expect(screen.queryByText('MEMBER APP')).toBeNull();
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(http.post.mock.calls[0][1].agreed.parent).toBe(CURRENT_PARENT_VERSION);
    // No email box for the member door.
    expect(screen.queryByLabelText('Email')).toBeNull();
  });

  // Kd, 2026-09-14, from the click-through: *"it should show to someone who
  // trains not to someone who create organisation"*.
  it('is not shown on the console: someone who pressed the Manage door goes straight there', async () => {
    rememberDoor(GYM_DOOR);
    profileSays({ onboardingCompleted: false, signUpDisclaimerAgreed: false });
    draw('/login');
    await signInByCode();

    expect(await screen.findByText('GYM CONSOLE')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Before you start' })).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
  });

  it('is shown when someone who runs an organisation comes to train', async () => {
    signedIn();
    profileSays({ onboardingCompleted: false, signUpDisclaimerAgreed: false });
    draw('/console');
    expect(await screen.findByText('GYM CONSOLE')).toBeTruthy();
    cleanup();

    // The Train door lands an account not yet set up in setup: the note first.
    draw('/onboarding');
    await note();
    expect(screen.queryByText('SET UP YOUR PROFILE')).toBeNull();
    await giveItAll();
    expect(await screen.findByText('SET UP YOUR PROFILE')).toBeTruthy();
  });

  it('comes after a Google sign-in, which leaves the site and comes back signed in', async () => {
    signedIn();
    profileSays({ onboardingCompleted: true, signUpDisclaimerAgreed: false });
    draw('/auth/google/success');

    await note();
    expect(screen.queryByText('MEMBER APP')).toBeNull();
    await giveItAll();
    expect(await screen.findByText('MEMBER APP')).toBeTruthy();
  });

  it("takes an old poster link to the invitations page after the note, with no code kept (3c)", async () => {
    signedIn();
    profileSays({ onboardingCompleted: true, signUpDisclaimerAgreed: false });
    draw('/org/join?code=K7QM2X');

    await note();
    await giveItAll();
    expect(await screen.findByText('INVITATIONS PAGE')).toBeTruthy();
    expect(readJoinCode()).toBeNull();
  });

  it('sends somebody not set up from an old poster link into setup, with no code kept (3c)', async () => {
    signedIn();
    profileSays({ onboardingCompleted: false, signUpDisclaimerAgreed: false });
    draw('/org/join?code=k7qm2x');

    await note();
    await giveItAll();
    expect(await screen.findByText('SET UP YOUR PROFILE')).toBeTruthy();
    expect(readJoinCode()).toBeNull();
  });

  it('never shows to an account that has ticked it', async () => {
    signedIn();
    profileSays({ onboardingCompleted: true, signUpDisclaimerAgreed: true });
    draw('/dashboard');

    expect(await screen.findByText('MEMBER APP')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Before you start' })).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
  });

  it('never shows after the email code to an account that has ticked it', async () => {
    profileSays({ onboardingCompleted: true, signUpDisclaimerAgreed: true });
    draw('/login');
    await signInByCode();

    expect(await screen.findByText('MEMBER APP')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Before you start' })).toBeNull();
  });

  it('shows when the profile cannot be read, rather than letting someone in with no record of the tap', async () => {
    signedIn();
    profile.read.mockRejectedValue(new Error('Network Error'));
    draw('/dashboard');

    await note();
    expect(screen.queryByText('MEMBER APP')).toBeNull();
  });

  it('says so when the server cannot be reached, and stays on the screen', async () => {
    signedIn();
    profileSays({ onboardingCompleted: true, signUpDisclaimerAgreed: false });
    http.post.mockRejectedValue(new Error('Network Error'));
    draw('/dashboard');

    await note();
    await giveItAll();
    expect(await screen.findByText("Couldn't reach the server. Check your connection and try again.")).toBeTruthy();
    expect(screen.queryByText('MEMBER APP')).toBeNull();

    // It can be tried again, and then it goes on.
    http.post.mockReset();
    http.post.mockResolvedValue({ data: { result: 'started' } });
    fireEvent.click(continueButton());
    expect(await screen.findByText('MEMBER APP')).toBeTruthy();
  });

  it('offers Sign out, which ends the session and returns to Get started', async () => {
    signedIn();
    profileSays({ onboardingCompleted: true, signUpDisclaimerAgreed: false });
    draw('/dashboard');

    await note();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Get started.' })).toBeTruthy();
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(http.post).not.toHaveBeenCalled();
  });
});
