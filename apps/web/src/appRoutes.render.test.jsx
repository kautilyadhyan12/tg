// THE WORST THING this change could do: a business owner signs in and meets a broken or blank console
// page, or an old member address still opens a member page in the browser (Kd, 2026-12-07: members use
// the phone app). The real route table and the real page guard are drawn here; only the pages behind them
// are stand-ins, each saying its own name, so a console address that lost its route, or landed on another
// page, fails by name.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LEGAL_PATHS } from '@app/shared';

const authState = { user: null, loading: false };
vi.mock('./context/AuthContext', () => ({ useAuth: () => authState, AuthProvider: ({ children }) => children }));

const page = (name) => ({ default: () => `PAGE ${name}` });
vi.mock('./pages/Login', () => page('Login'));
vi.mock('./pages/GoogleAuthSuccess', () => page('GoogleAuthSuccess'));
vi.mock('./pages/RestoreAccount', () => page('RestoreAccount'));
vi.mock('./pages/UndoEmailChange', () => page('UndoEmailChange'));
vi.mock('./pages/OwnerAlert', () => page('OwnerAlert'));
vi.mock('./pages/SignInAlert', () => page('SignInAlert'));
vi.mock('./pages/InvitationLink', () => page('InvitationLink'));
vi.mock('./pages/StaffInvitationLink', () => page('StaffInvitationLink'));
vi.mock('./pages/GymPublicPage', () => page('GymPublicPage'));
vi.mock('./pages/LegalPage', () => ({ default: ({ which }) => `PAGE LegalPage ${which}` }));
vi.mock('./pages/DeleteAccountPage', () => page('DeleteAccountPage'));
vi.mock('./pages/InvitePage', () => page('InvitePage'));
vi.mock('./pages/AgreementSignPage', () => page('AgreementSignPage'));
vi.mock('./pages/checkin/CheckinDesk', () => page('CheckinDesk'));
vi.mock('./pages/admin/Admin', () => page('Admin'));
vi.mock('./dev/ConsoleKit', () => page('ConsoleKit'));
vi.mock('./components/console/ConsoleLayout', () => ({ default: ({ children }) => children }));
vi.mock('./pages/console/ConsoleHome', () => page('ConsoleHome'));
vi.mock('./pages/console/NewGym', () => page('NewGym'));
vi.mock('./pages/console/Overview', () => page('Overview'));
vi.mock('./pages/console/Members', () => page('Members'));
vi.mock('./pages/console/Memberships', () => page('Memberships'));
vi.mock('./pages/console/MembersReview', () => page('MembersReview'));
vi.mock('./pages/console/MembersDuplicates', () => page('MembersDuplicates'));
vi.mock('./pages/console/MembersSentMessages', () => page('MembersSentMessages'));
vi.mock('./pages/console/Attendance', () => page('Attendance'));
vi.mock('./pages/console/Classes', () => page('Classes'));
vi.mock('./pages/console/PersonalTraining', () => page('PersonalTraining'));
vi.mock('./pages/console/Leads', () => page('Leads'));
vi.mock('./pages/console/Leaderboard', () => page('Leaderboard'));
vi.mock('./pages/console/Updates', () => page('Updates'));
vi.mock('./pages/console/Events', () => page('Events'));
vi.mock('./pages/console/Challenges', () => page('Challenges'));
vi.mock('./pages/console/MealPlans', () => page('MealPlans'));
vi.mock('./pages/console/RunPlans', () => page('RunPlans'));
vi.mock('./pages/console/Reports', () => page('Reports'));
vi.mock('./pages/console/AtRisk', () => page('AtRisk'));
vi.mock('./pages/console/FailedPayments', () => page('FailedPayments'));
vi.mock('./pages/console/PaymentsOverview', () => page('PaymentsOverview'));
vi.mock('./pages/console/Sell', () => page('Sell'));
vi.mock('./pages/console/Settings', () => page('Settings'));
vi.mock('./pages/console/SquareReturn', () => page('SquareReturn'));
vi.mock('./pages/console/More', () => page('More'));
vi.mock('./pages/console/Account', () => page('Account'));

const { AppRoutes } = await import('./App');
const { readReturn, rememberReturn } = await import('./pages/landingRoute');

const ORG = '/console/iron-house';

// Every console address, written out here rather than read from the route table, so a route that
// goes missing is missed by name. 29, as on master before this change.
const CONSOLE = [
  ['/console', 'ConsoleHome'],
  ['/console/new', 'NewGym'],
  [ORG, 'Overview'],
  [`${ORG}/members`, 'Members'],
  [`${ORG}/members/review`, 'MembersReview'],
  [`${ORG}/members/duplicates`, 'MembersDuplicates'],
  [`${ORG}/members/sent-messages`, 'MembersSentMessages'],
  [`${ORG}/memberships`, 'Memberships'],
  [`${ORG}/leads`, 'Leads'],
  [`${ORG}/attendance`, 'Attendance'],
  [`${ORG}/classes`, 'Classes'],
  [`${ORG}/personal-training`, 'PersonalTraining'],
  [`${ORG}/leaderboard`, 'Leaderboard'],
  [`${ORG}/updates`, 'Updates'],
  [`${ORG}/events`, 'Events'],
  [`${ORG}/plans`, 'MealPlans'],
  [`${ORG}/plans/0b7e3a52-1c4d-4e8f-9a6b-2d5c8e1f3a70`, 'MealPlans'],
  [`${ORG}/plans/runs`, 'RunPlans'],
  [`${ORG}/plans/runs/0b7e3a52-1c4d-4e8f-9a6b-2d5c8e1f3a70`, 'RunPlans'],
  [`${ORG}/challenges`, 'Challenges'],
  [`${ORG}/reports`, 'Reports'],
  [`${ORG}/at-risk`, 'AtRisk'],
  [`${ORG}/payments`, 'PaymentsOverview'],
  [`${ORG}/failed-payments`, 'FailedPayments'],
  [`${ORG}/sell`, 'Sell'],
  [`${ORG}/settings`, 'Settings'],
  ['/connect/square?code=abc&state=xyz', 'SquareReturn'],
  [`${ORG}/more`, 'More'],
  [`${ORG}/account`, 'Account'],
];

// The pages that open with nobody signed in: sign-in itself, what emails link to, the legal pages,
// a business's own page, the front desk.
const PUBLIC = [
  ['/login', 'Login'],
  ['/register', 'Login'],
  ['/forgot-password', 'Login'],
  ['/restore-account#t=abc', 'RestoreAccount'],
  ['/undo-email-change#t=abc', 'UndoEmailChange'],
  ['/owner-alert#t=abc', 'OwnerAlert'],
  ['/sign-in-alert#t=abc', 'SignInAlert'],
  ['/auth/google/success', 'GoogleAuthSuccess'],
  ['/join/iron-house', 'InvitationLink'],
  ['/staff-invitation', 'StaffInvitationLink'],
  [LEGAL_PATHS.privacy, 'LegalPage privacy'],
  [LEGAL_PATHS.terms, 'LegalPage terms'],
  [LEGAL_PATHS.washington, 'LegalPage washington'],
  [LEGAL_PATHS.businessTerms, 'LegalPage businessTerms'],
  [LEGAL_PATHS.dataAgreement, 'LegalPage dataAgreement'],
  [LEGAL_PATHS.deleteAccount, 'DeleteAccountPage'],
  ['/gyms/iron-house', 'GymPublicPage'],
  ['/invite/K7QM2X', 'InvitePage'],
  ['/sign-agreement#t=abc', 'AgreementSignPage'],
  ['/check-in/setup#k=abc', 'CheckinDesk'],
  ['/check-in', 'CheckinDesk'],
  ['/admin', 'Admin'],
];

// Every address the member pages had on master before this change, and one with a search.
const OLD_MEMBER = [
  '/onboarding',
  '/workout/pre',
  '/workout/active',
  '/dashboard',
  '/exercises',
  '/exercises?exercise=squat',
  '/workout/builder',
  '/workout/summary/0b7e3a52-1c4d-4e8f-9a6b-2d5c8e1f3a70',
  '/progress',
  '/coach',
  '/nutrition',
  '/achievements',
  '/settings',
  '/my-gyms',
  '/org/join',
  '/invitations',
  '/running',
  '/running/plan',
  '/running/summary/0b7e3a52-1c4d-4e8f-9a6b-2d5c8e1f3a70',
  '/running/active',
];

const OWNER = { id: 'owner-1', email: 'owner@gmail.com' };

const draw = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

beforeEach(() => {
  authState.user = null;
  authState.loading = false;
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('every console address opens its own console page', () => {
  it('lists all 29', () => {
    expect(CONSOLE).toHaveLength(29);
  });

  it.each(CONSOLE)('signed in, %s opens %s', async (path, name) => {
    authState.user = OWNER;
    draw(path);
    expect(await screen.findByText(`PAGE ${name}`)).toBeTruthy();
  });

  it.each(CONSOLE)('signed out, %s opens sign-in', async (path) => {
    draw(path);
    expect(await screen.findByText('PAGE Login')).toBeTruthy();
  });

  it('signed out, a business page is opened again after sign-in (19b-ii)', async () => {
    draw(`${ORG}/members?view=staff`);
    await screen.findByText('PAGE Login');
    expect(readReturn()).toBe(`${ORG}/members?view=staff`);
  });
});

describe('the pages that need nobody signed in still open', () => {
  it.each(PUBLIC)('%s opens %s', async (path, name) => {
    draw(path);
    expect(await screen.findByText(`PAGE ${name}`)).toBeTruthy();
  });
});

describe('no member page opens in the browser', () => {
  it.each(OLD_MEMBER)('signed out, %s opens sign-in', async (path) => {
    draw(path);
    expect(await screen.findByText('PAGE Login')).toBeTruthy();
  });

  it.each(OLD_MEMBER)('signed in, %s opens the console', async (path) => {
    authState.user = OWNER;
    draw(path);
    expect(await screen.findByText('PAGE ConsoleHome')).toBeTruthy();
  });

  it('signed in, sign-in itself goes on to the console', async () => {
    authState.user = OWNER;
    draw('/login');
    expect(await screen.findByText('PAGE ConsoleHome')).toBeTruthy();
  });

  it('signed in, a business page kept for sign-in wins over the console front page', async () => {
    rememberReturn(`${ORG}/attendance`);
    authState.user = OWNER;
    draw('/dashboard');
    expect(await screen.findByText('PAGE Attendance')).toBeTruthy();
  });
});
