// THE WORST THING signing in could do (33g): on a shared computer the next person signs in and the last person's
// business opens. Somebody with one business opens it straight after signing in (Kd, 2026-12-27), so where a person
// lands is now a business's name on the screen. The real sign-in page, routes, page guard, sign-in context, console
// shell and list are drawn here, with the server stood in; only the pages behind them are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

const { server } = vi.hoisted(() => ({
  server: {
    getMe: vi.fn(),
    sendCode: vi.fn(),
    verifyCode: vi.fn(),
    logout: vi.fn(),
    stillHere: vi.fn(),
    getMine: vi.fn(),
    getMyStaffInvitations: vi.fn(),
    declineStaffInvitation: vi.fn(),
    opened: [],
  },
}));
vi.mock('../api/authApi', async (importOriginal) => ({ ...(await importOriginal()), authService: server }));
vi.mock('../api/userApi', () => ({
  userService: { getProfile: vi.fn(async () => ({ data: { user: { timezone: 'UTC' } } })) },
  syncTimezone: vi.fn(async () => {}),
  resetTimezoneSync: vi.fn(),
}));
vi.mock('../api/orgsApi', async (importOriginal) => ({ ...(await importOriginal()), orgService: server }));
vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
  return { default: toast, Toaster: () => null };
});

const page = (name) => ({ default: () => `PAGE ${name}` });
vi.mock('./console/Overview', async () => {
  const { useEffect } = await import('react');
  const { useParams } = await import('react-router-dom');
  return {
    default: function Overview() {
      const { orgSlug } = useParams();
      useEffect(() => {
        server.opened.push(orgSlug);
      }, [orgSlug]);
      return <p>{`OVERVIEW OF ${orgSlug}`}</p>;
    },
  };
});
vi.mock('./console/NewGym', () => page('NewGym'));
vi.mock('./console/Members', () => page('Members'));
vi.mock('./console/Memberships', () => page('Memberships'));
vi.mock('./console/MembersReview', () => page('MembersReview'));
vi.mock('./console/MembersDuplicates', () => page('MembersDuplicates'));
vi.mock('./console/MembersSentMessages', () => page('MembersSentMessages'));
vi.mock('./console/Attendance', () => page('Attendance'));
vi.mock('./console/GymPageEditor', () => page('GymPageEditor'));
vi.mock('./console/Classes', () => page('Classes'));
vi.mock('./console/PersonalTraining', () => page('PersonalTraining'));
vi.mock('./console/Leads', () => page('Leads'));
vi.mock('./console/Leaderboard', () => page('Leaderboard'));
vi.mock('./console/Updates', () => page('Updates'));
vi.mock('./console/Events', () => page('Events'));
vi.mock('./console/Challenges', () => page('Challenges'));
vi.mock('./console/MealPlans', () => page('MealPlans'));
vi.mock('./console/RunPlans', () => page('RunPlans'));
vi.mock('./console/Reports', () => page('Reports'));
vi.mock('./console/AtRisk', () => page('AtRisk'));
vi.mock('./console/FailedPayments', () => page('FailedPayments'));
vi.mock('./console/PaymentsOverview', () => page('PaymentsOverview'));
vi.mock('./console/Sell', () => page('Sell'));
vi.mock('./console/Settings', () => page('Settings'));
vi.mock('./console/SquareReturn', () => page('SquareReturn'));
vi.mock('./console/Account', () => page('Account'));
vi.mock('./GymPublicPage', () => page('GymPublicPage'));
vi.mock('./LegalPage', () => page('LegalPage'));
vi.mock('./DeleteAccountPage', () => page('DeleteAccountPage'));
vi.mock('./InvitePage', () => page('InvitePage'));
vi.mock('./InvitationLink', () => page('InvitationLink'));
vi.mock('./RestoreAccount', () => page('RestoreAccount'));
vi.mock('./UndoEmailChange', () => page('UndoEmailChange'));
vi.mock('./OwnerAlert', () => page('OwnerAlert'));
vi.mock('./SignInAlert', () => page('SignInAlert'));
vi.mock('./AgreementSignPage', () => page('AgreementSignPage'));
vi.mock('./checkin/CheckinDesk', () => page('CheckinDesk'));
vi.mock('./admin/Admin', () => page('Admin'));
vi.mock('../dev/ConsoleKit', () => page('ConsoleKit'));

const { AppRoutes } = await import('../App');
const { AuthProvider } = await import('../context/AuthContext');
const { TransitionProvider } = await import('../context/TransitionContext');
const { resetConsoleOrgs } = await import('./console/consoleOrgs');
const { noteSignedIn } = await import('./landingRoute');
const { readSharedTick } = await import('../context/sharedComputer');

const PEOPLE = {
  'sam@gmail.com': { id: 'sam-1', email: 'sam@gmail.com', displayName: 'Sam Ortiz' },
  'priya@gmail.com': { id: 'priya-1', email: 'priya@gmail.com', displayName: 'Priya Shah' },
};

const business = (slug, name, more = {}) => ({
  id: `id-${slug}`,
  slug,
  name,
  city: 'Austin',
  orgType: 'gym',
  timezone: 'America/Chicago',
  country: 'US',
  status: 'active',
  staffRole: 'owner',
  isMember: false,
  privileges: [],
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z', seatCap: 200 },
  ...more,
});
const IRON = business('iron-house', 'Iron House');
const LOTUS = business('lotus-yoga', 'Lotus Yoga');

const invitation = (state) => ({
  id: '22222222-2222-4222-8222-222222222222',
  role: 'trainer',
  privileges: [],
  gym: { id: 'id-harbour', name: 'Harbour Gym', city: 'Austin', orgType: 'gym' },
  invitedBy: 'Dana Cole',
  expiresAt: '2099-01-01T00:00:00.000Z',
  state,
});

/** Who the server's cookies name now, and the businesses it has for each person. */
let signedIn = null;
let businesses = {};

function Where() {
  const { pathname } = useLocation();
  return <output data-testid="where">{pathname}</output>;
}
const where = () => screen.getByTestId('where').textContent;

async function open(at = '/login') {
  render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider>
        <TransitionProvider>
          <Where />
          <AppRoutes />
        </TransitionProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function signInAs(email) {
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue with email' }));
  fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
}

/** Past the sign-in page's own half second of picture, which once opened the console a second time. */
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 700));
  });

const offline = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

/** Switch person at the top of the page, and Sign out in the box it opens. */
async function switchPerson() {
  fireEvent.click(within(screen.getByTestId('console-bar')).getByRole('button', { name: 'Switch person' }));
  const box = await screen.findByRole('dialog', { name: 'Switch person' });
  // A person reads the question before they answer it; a press at once is the second of a double press.
  await settle();
  fireEvent.click(within(box).getByRole('button', { name: 'Sign out' }));
  await screen.findByLabelText('Email');
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetConsoleOrgs();
  noteSignedIn();
  signedIn = null;
  businesses = {};
  server.opened.length = 0;
  server.getMe.mockImplementation(async () => {
    if (signedIn === null) throw new Error('401');
    return { data: { user: signedIn } };
  });
  server.sendCode.mockResolvedValue({ data: { resendAfterSeconds: 60 } });
  server.verifyCode.mockImplementation(async (email) => {
    signedIn = PEOPLE[email];
    return { data: { user: signedIn, isNewAccount: false } };
  });
  server.logout.mockImplementation(async () => {
    signedIn = null;
    return {};
  });
  server.stillHere.mockResolvedValue({});
  server.getMine.mockImplementation(async () => ({ data: { orgs: businesses[signedIn.id] ?? [] } }));
  server.getMyStaffInvitations.mockResolvedValue({ data: { invitations: [] } });
});
afterEach(() => cleanup());

describe('one computer, one person after another', () => {
  it("Priya signs in after Sam: her own business opens, and Sam's is nowhere", async () => {
    businesses = { 'sam-1': [IRON], 'priya-1': [LOTUS] };
    await open();
    await signInAs('sam@gmail.com');
    expect(await screen.findByText('OVERVIEW OF iron-house')).toBeTruthy();
    await settle();

    await switchPerson();
    expect(readSharedTick()).toBe(true);
    await signInAs('priya@gmail.com');
    expect(await screen.findByText('OVERVIEW OF lotus-yoga')).toBeTruthy();
    await settle();
    expect(where()).toBe('/console/lotus-yoga');
    expect(screen.queryByText(/Iron House|iron-house|Sam Ortiz/)).toBeNull();
    expect(server.opened).toEqual(['iron-house', 'lotus-yoga']);
  });

  it("Sam's list still on its way when Priya signs in: it is never hers", async () => {
    businesses = { 'priya-1': [LOTUS] };
    let answerSam;
    server.getMine.mockImplementationOnce(() => new Promise((done) => (answerSam = done)));
    await open();
    await signInAs('sam@gmail.com');
    await waitFor(() => expect(answerSam).toBeTypeOf('function'));
    await settle();
    await switchPerson();
    await signInAs('priya@gmail.com');
    await act(async () => answerSam({ data: { orgs: [IRON] } }));
    expect(await screen.findByText('OVERVIEW OF lotus-yoga')).toBeTruthy();
    await settle();
    expect(server.opened).toEqual(['lotus-yoga']);
  });

  it('Sam signs in again on the same page, moved to another business since: the new one opens, not the kept one', async () => {
    businesses = { 'sam-1': [IRON] };
    await open();
    await signInAs('sam@gmail.com');
    expect(await screen.findByText('OVERVIEW OF iron-house')).toBeTruthy();
    await settle();
    await switchPerson();
    businesses = { 'sam-1': [LOTUS] };
    await signInAs('sam@gmail.com');
    expect(await screen.findByText('OVERVIEW OF lotus-yoga')).toBeTruthy();
    await settle();
    expect(server.opened).toEqual(['iron-house', 'lotus-yoga']);
  });
});

/** What the person meets: a business's Overview, the list, or Create a business. */
const LIST = { list: true };
const LANDS = [
  ['the owner of one business', [IRON], [], 'iron-house'],
  ['staff at one business', [business('iron-house', 'Iron House', { staffRole: 'trainer' })], [], 'iron-house'],
  ['staff at one business who is only a member at another', [{ ...LOTUS, staffRole: null, isMember: true }, IRON], [], 'iron-house'],
  ['the owner of two businesses', [IRON, LOTUS], [], LIST],
  ['staff at one business who owns another', [business('iron-house', 'Iron House', { staffRole: 'trainer' }), LOTUS], [], LIST],
  ['the owner of one open business and one KWAZO closed', [IRON, { ...LOTUS, status: 'archived' }], [], LIST],
  ['the owner of one business, a staff invitation waiting', [IRON], [invitation('pending')], LIST],
  ['the owner of one business who already said No thanks', [IRON], [invitation('declined')], 'iron-house'],
  ['nobody yet: no business at all', [], [], 'new'],
  ['only a member of a business', [{ ...LOTUS, staffRole: null, isMember: true }], [], 'new'],
  ['no business, a staff invitation waiting', [], [invitation('pending')], LIST],
];

describe('where each person lands after signing in', () => {
  it.each(LANDS)('%s', async (_who, orgs, invitations, lands) => {
    businesses = { 'sam-1': orgs };
    server.getMyStaffInvitations.mockResolvedValue({ data: { invitations } });
    await open();
    await signInAs('sam@gmail.com');
    if (lands === LIST) {
      expect(await screen.findByRole('heading', { level: 1, name: 'Your businesses' })).toBeTruthy();
      await settle();
      expect(where()).toBe('/console');
      expect(server.opened).toEqual([]);
      for (const inv of invitations) expect(screen.getByTestId(`staff-invitation-${inv.id}`)).toBeTruthy();
    } else if (lands === 'new') {
      expect(await screen.findByText('PAGE NewGym')).toBeTruthy();
      await settle();
      expect(where()).toBe('/console/new');
    } else {
      expect(await screen.findByText(`OVERVIEW OF ${lands}`)).toBeTruthy();
      await settle();
      expect(where()).toBe(`/console/${lands}`);
      // Opened once: the sign-in page's own half second never opens it again over what they are doing.
      expect(server.opened).toEqual([lands]);
    }
  });

  it('the one business KWAZO closed opens the page that says so', async () => {
    businesses = { 'sam-1': [{ ...IRON, status: 'archived' }] };
    await open();
    await signInAs('sam@gmail.com');
    expect(await screen.findByTestId('business-closed')).toBeTruthy();
    expect(where()).toBe('/console/iron-house');
  });

  it('with Google: the same', async () => {
    businesses = { 'sam-1': [IRON] };
    signedIn = PEOPLE['sam@gmail.com'];
    await open('/auth/google/success');
    expect(await screen.findByText('OVERVIEW OF iron-house')).toBeTruthy();
  });

  it('still signed in from yesterday, at the site’s own address: the same', async () => {
    businesses = { 'sam-1': [IRON] };
    signedIn = PEOPLE['sam@gmail.com'];
    await open('/');
    expect(await screen.findByText('OVERVIEW OF iron-house')).toBeTruthy();
  });

  it('a page they were opening when asked to sign in still opens, not Overview', async () => {
    businesses = { 'sam-1': [IRON] };
    await open('/console/iron-house/members');
    await signInAs('sam@gmail.com');
    expect(await screen.findByText('PAGE Members')).toBeTruthy();
    await settle();
    expect(where()).toBe('/console/iron-house/members');
    expect(server.opened).toEqual([]);
  });
});

describe('what the server could not say', () => {
  it('their businesses could not be read: it says so, and Try again opens the one they have', async () => {
    businesses = { 'sam-1': [IRON] };
    server.getMine.mockRejectedValueOnce(offline());
    await open();
    await signInAs('sam@gmail.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('OVERVIEW OF iron-house')).toBeTruthy();
  });

  it('invitations could not be read: the list, where their business is one press away', async () => {
    businesses = { 'sam-1': [IRON] };
    server.getMyStaffInvitations.mockRejectedValue(offline());
    await open();
    await signInAs('sam@gmail.com');
    expect((await screen.findByRole('link', { name: /Iron House/ })).getAttribute('href')).toBe('/console/iron-house');
    await settle();
    expect(where()).toBe('/console');
  });
});

describe('Your businesses stays a page of its own', () => {
  it('pressed under their name by somebody with one business: the list, with Create another', async () => {
    businesses = { 'sam-1': [IRON] };
    await open();
    await signInAs('sam@gmail.com');
    await screen.findByText('OVERVIEW OF iron-house');
    await settle();
    fireEvent.click(within(screen.getByTestId('console-rail')).getByRole('button', { name: /Sam Ortiz/ }));
    fireEvent.click(screen.getByRole('link', { name: 'Your businesses' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your businesses' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create another' }).getAttribute('href')).toBe('/console/new');
    await settle();
    expect(where()).toBe('/console');
  });

  it('No thanks to the only invitation waiting leaves them on the list: nothing moves by itself', async () => {
    businesses = { 'sam-1': [IRON] };
    server.getMyStaffInvitations.mockResolvedValueOnce({ data: { invitations: [invitation('pending')] } }).mockResolvedValue({ data: { invitations: [invitation('declined')] } });
    server.declineStaffInvitation.mockResolvedValue({ data: {} });
    await open();
    await signInAs('sam@gmail.com');
    fireEvent.click(await screen.findByRole('button', { name: 'No thanks' }));
    expect(await screen.findByText(/You said no thanks/)).toBeTruthy();
    await settle();
    expect(where()).toBe('/console');
    expect(server.opened).toEqual([]);
  });
});
