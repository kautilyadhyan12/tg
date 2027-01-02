// THE WORST THING THE NEW MENU COULD DO (R1): somebody loses a page they use today —
// a trainer who cannot find Attendance on a phone, or nobody finding Sign out.
//
// The pages each person may open are written out HERE, from the menu as it was before
// R1 (ConsoleLayout at fa8e38a): Overview and Members always, Leads with
// `members.confirm`, Attendance with `attendance.read`, Classes with `schedule.manage`,
// Settings with `staff.manage` or `org.manage`, and Updates with `posts.manage` (19b-i).
// `staff.manage` brought Settings until 23c-ii, while staff were a box there; they are on
// Members → Staff now, a tab of a page everybody has, so that tick brings no page of its own.
// `memberships.manage` brought Settings from 17a-i to 23c-i, while the price list was a box
// there; it now brings Memberships, a page of its own, and Settings holds nothing for it. Every mix of them is drawn, and the computer menu and
// the phone's tabs plus More must each hold exactly those pages.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, within, cleanup, fireEvent } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ROLE_PRIVILEGES } from '@app/shared';
import { usePageOver } from '../../components/console/pageOver';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: { getMine: vi.fn() } };
});

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', displayName: 'Jordan Hayes', email: 'jordan@example.com' }, logout }),
}));

const { orgService } = await import('../../api/orgsApi');
const { resetConsoleOrgs } = await import('./consoleOrgs');
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;
const More = (await import('./More')).default;
const Overview = (await import('./Overview')).default;
const { readSharedTick } = await import('../../context/sharedComputer');
const { holdLeaving } = await import('../../components/console/leaveGuard');

const GATES = ['members.confirm', 'attendance.read', 'schedule.manage', 'hours.manage', 'org.manage', 'leaderboard.manage', 'memberships.manage', 'posts.manage', 'reports.read'];
const BASE = '/console/iron-house';

/** What the menu offered this person before R1, and Settings for whoever sets the timetable. */
function openableToday(privileges) {
  const has = (p) => privileges.includes(p);
  return [
    BASE,
    `${BASE}/members`,
    // Memberships (23c-i): its own page, for whoever may change the price list.
    ...(has('memberships.manage') ? [`${BASE}/memberships`] : []),
    // Sell (18b-i): its own page, for whoever may record a sale or change products.
    ...(has('billing.members') || has('memberships.manage') ? [`${BASE}/sell`] : []),
    // Failed payments (18d-iii-ii-b): its own page, for whoever reads people and records payments.
    ...(has('members.read') && has('billing.members') ? [`${BASE}/failed-payments`] : []),
    // Payments overview (V1-f): for whoever may open one of its lines: Sell, the payment lists
    // and Reports' money (`billing.members`), the price list, Settings' Payments, or the plan.
    ...(has('billing.members') || has('memberships.manage') || has('org.manage') || has('billing.manage') ? [`${BASE}/payments`] : []),
    ...(has('members.confirm') ? [`${BASE}/leads`, `${BASE}/page`] : []),
    ...(has('attendance.read') ? [`${BASE}/attendance`] : []),
    // At risk (20d-i): its own page, for whoever may see the gym's people.
    ...(has('members.read') ? [`${BASE}/at-risk`] : []),
    ...(has('schedule.manage') ? [`${BASE}/classes`] : []),
    // Personal training (17e-i) is every member of staff's: their own hours and sessions.
    `${BASE}/personal-training`,
    ...(has('posts.manage') ? [`${BASE}/updates`, `${BASE}/events`] : []),
    // Plans (24a-i): the gym's meal plans, for whoever holds the tick.
    ...(has('plans.manage') ? [`${BASE}/plans`] : []),
    ...(has('leaderboard.manage') ? [`${BASE}/leaderboard`, `${BASE}/challenges`] : []),
    // Reports (21a-i): its own page, for whoever may read the gym's figures.
    ...(has('reports.read') ? [`${BASE}/reports`] : []),
    // Hours and pay (32a-i): everybody's hours, for whoever holds "Manage staff hours" (32a-ii; `staff.manage` until then).
    ...(has('hours.manage') ? [`${BASE}/hours`] : []),
    // Settings also holds Booking rules since 17c-ii-a, on `schedule.manage`.
    ...(has('org.manage') || has('schedule.manage') ? [`${BASE}/settings`] : []),
  ].sort();
}

const gym = (staffRole, privileges) => ({
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'iron-house',
  name: 'Iron House',
  city: 'Austin',
  orgType: 'gym',
  timezone: 'America/Chicago',
  country: 'US',
  status: 'active',
  staffRole,
  isMember: false,
  privileges,
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z', seatCap: 200 },
});

/** The More page, inside the shell, as a phone opens it. Waits for the gym's name in the
 *  menu, which is drawn only once the person's permissions have arrived. */
async function openMore(staffRole, privileges) {
  orgService.getMine.mockResolvedValue({ data: { orgs: [gym(staffRole, privileges)] } });
  render(
    <MemoryRouter initialEntries={[`${BASE}/more`]}>
      <Routes>
        <Route path="/console/:orgSlug/more" element={<ConsoleLayout><More /></ConsoleLayout>} />
      </Routes>
    </MemoryRouter>,
  );
  await within(screen.getByTestId('console-rail')).findByText('Iron House');
}

const hrefs = (el) => [...el.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));

/** Presses your name at the foot of the computer's menu, and gives back the box it opens. */
function openYou() {
  fireEvent.click(within(screen.getByTestId('console-rail')).getByRole('button', { name: /Jordan Hayes/ }));
  return screen.getByRole('dialog', { name: 'Jordan Hayes' });
}

function menus() {
  const rail = hrefs(within(screen.getByTestId('console-rail')).getByRole('navigation', { name: 'Console' }));
  const tabs = hrefs(screen.getByTestId('console-tabbar')).filter((h) => h !== `${BASE}/more`);
  // Your businesses and Your account are the person's own, not the gym's pages (checked below).
  const more = hrefs(screen.getByTestId('console-more')).filter((h) => h !== '/console' && h !== `${BASE}/account`);
  return { rail, tabs, more };
}

/** Every mix of the permissions that decide a page. */
const EVERY_MIX = Array.from({ length: 2 ** GATES.length }, (_, bits) =>
  ['members.read', ...GATES.filter((_, i) => bits & (1 << i))],
);

beforeEach(() => {
  vi.clearAllMocks();
  resetConsoleOrgs();
  window.localStorage.clear();
});
afterEach(() => cleanup());

describe('nobody loses a page they can open today', () => {
  it.each([
    ['owner', ROLE_PRIVILEGES.owner],
    ['manager', ROLE_PRIVILEGES.manager],
    ['trainer', ROLE_PRIVILEGES.trainer],
  ])('a %s with the usual permissions', async (role, privileges) => {
    await openMore(role, [...privileges]);
    const { rail, tabs, more } = menus();
    expect([...rail].sort()).toEqual(openableToday(privileges));
    expect([...tabs, ...more].sort()).toEqual(openableToday(privileges));
  });

  it.each(EVERY_MIX.map((p) => [p.slice(1).join(' + ') || 'none of them', p]))(
    'permissions: %s',
    async (_label, privileges) => {
      await openMore('manager', privileges);
      const { rail, tabs, more } = menus();
      expect([...rail].sort()).toEqual(openableToday(privileges));
      // Each page once on a phone: in the tabs or in More, never both, never neither.
      expect([...tabs, ...more].sort()).toEqual(openableToday(privileges));
    },
  );

  it('staff.manage alone brings no page of its own', async () => {
    await openMore('manager', ['members.read', 'staff.manage']);
    const { rail, tabs, more } = menus();
    expect([...rail].sort()).toEqual(openableToday(['members.read']));
    expect([...tabs, ...more].sort()).toEqual(openableToday(['members.read']));
  });

  it.each([['owner'], ['manager'], ['trainer']])('a %s reaches Your account, with Delete account, from their name in the menu and from More (19b-ii)', async (role) => {
    await openMore(role, [...ROLE_PRIVILEGES[role]]);
    expect(within(openYou()).getByRole('link', { name: 'Your account' }).getAttribute('href')).toBe(`${BASE}/account`);
    expect(within(screen.getByTestId('console-more')).getByRole('link', { name: 'Your account' }).getAttribute('href')).toBe(`${BASE}/account`);
  });

  it('a trainer on a phone has Attendance as a tab', async () => {
    await openMore('trainer', [...ROLE_PRIVILEGES.trainer]);
    const tabbar = screen.getByTestId('console-tabbar');
    expect(within(tabbar).getByRole('link', { name: 'Attendance' }).getAttribute('href')).toBe(`${BASE}/attendance`);
  });
});

describe('the gym box at the top of the menu', () => {
  // Another gym's address, or a made-up one: there is no gym to name, and the box still
  // says whose console this is, as it did before R1.
  it('says "Business console" when the address is not one of the person’s gyms', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [gym('owner', [...ROLE_PRIVILEGES.owner])] } });
    render(
      <MemoryRouter initialEntries={['/console/somebody-elses-gym']}>
        <Routes>
          <Route path="/console/:orgSlug" element={<ConsoleLayout><Overview /></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    // The page's own answer comes only once the person's gyms have been read.
    expect(await screen.findByText(/couldn't find a business you own or work for/i)).toBeTruthy();
    expect(within(screen.getByTestId('menu-top')).getByText('Business console')).toBeTruthy();
    expect(within(screen.getByTestId('console-topbar')).getByText('Business console')).toBeTruthy();
    expect(screen.queryByText('Iron House')).toBeNull();
  });
});

// On a person's page the menu's "Members & staff" did nothing: its address is the page's own (33f-ii).
describe("the menu's line of the page a person's page is open over", () => {
  const closed = vi.fn();
  function Person() {
    const { open } = usePageOver();
    const opened = useRef(open);
    useEffect(() => opened.current(closed), []);
    return <p>A person&apos;s page</p>;
  }
  const At = () => <p data-testid="at">{useLocation().pathname}</p>;
  const draw = async () => {
    closed.mockClear();
    orgService.getMine.mockResolvedValue({ data: { orgs: [gym('owner', [...ROLE_PRIVILEGES.owner])] } });
    render(
      <MemoryRouter initialEntries={[`${BASE}/members?view=app`]}>
        <Routes>
          <Route path="/console/:orgSlug/*" element={<ConsoleLayout><Person /><At /></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    await within(screen.getByTestId('console-rail')).findByText('Iron House');
  };

  it.each(['console-rail', 'console-tabbar'])('%s: it closes the person’s page; another line goes to its own page', async (menu) => {
    await draw();
    const line = (to) => [...screen.getByTestId(menu).querySelectorAll('a[href]')].find((a) => a.getAttribute('href') === `${BASE}${to}`);
    fireEvent.click(line('/members'), { ctrlKey: true });
    expect(closed).not.toHaveBeenCalled();
    fireEvent.click(line('/members'));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('at').textContent).toBe(`${BASE}/members`);
    fireEvent.click(line('/attendance'));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('at').textContent).toBe(`${BASE}/attendance`);
  });
});

describe('the banner above every page', () => {
  it('takes its colours from the look, by name', async () => {
    // The gym is on a free trial, so the trial's "info" banner is up.
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    expect(screen.getByRole('status').className).toContain('c-banner-info');
  });
});

describe('the menu in five groups (spec Part 3 §17.10 rule 7)', () => {
  const railGroups = () =>
    within(screen.getByTestId('console-rail'))
      .getAllByRole('group')
      .map((g) => [g.getAttribute('aria-labelledby') && document.getElementById(g.getAttribute('aria-labelledby')).textContent, within(g).getAllByRole('link').map((a) => a.textContent)]);
  const moreGroups = () =>
    within(screen.getByTestId('console-more'))
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);

  it('an owner: Overview, then Today, People, Money, Community and Manage, the same headings on a phone', async () => {
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    expect(railGroups()).toEqual([
      ['Today', ['Attendance', 'Classes', 'Personal training']],
      ['People', ['Members & staff', 'Leads', 'Your website', 'At risk']],
      ['Money', ['Payments overview', 'Sell', 'Memberships', 'Failed payments']],
      ['Community', ['Updates', 'Events', 'Fitness plans', 'Challenges', 'Leaderboard']],
      ['Manage', ['Reports', 'Hours and pay']],
    ]);
    expect(moreGroups()).toEqual(['Today', 'People', 'Money', 'Community', 'Manage']);
  });

  it('Settings is at the menu’s foot, above your name, out of the list that scrolls; on a phone it is under Manage as before', async () => {
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    const rail = screen.getByTestId('console-rail');
    const link = within(rail).getByRole('link', { name: 'Settings' });
    expect(link.closest('.c-rail-nav')).toBeNull();
    expect(link.closest('.c-rail-foot').contains(rail.querySelector('.c-rail-me'))).toBe(true);
    expect(link.compareDocumentPosition(rail.querySelector('.c-rail-me')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(within(screen.getByTestId('console-more')).getByRole('region', { name: 'Manage' })).getByRole('link', { name: /^Settings/ })).toBeTruthy();
  });

  it('somebody with Settings and no Reports has Settings at the foot and no empty Manage heading', async () => {
    await openMore('manager', ['members.read', 'schedule.manage']);
    expect(railGroups().map(([name]) => name)).not.toContain('Manage');
    expect(within(screen.getByTestId('console-rail')).getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe(`${BASE}/settings`);
  });

  it('on a phone the business’s name points on to Your businesses, never up and down as a list does', async () => {
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    const name = within(screen.getByTestId('console-topbar')).getByRole('link', { name: /Switch to another business/ });
    expect(name.getAttribute('href')).toBe('/console');
    expect(name.querySelector('.lucide-chevron-right')).not.toBeNull();
    expect(name.querySelector('.lucide-chevrons-up-down')).toBeNull();
  });

  it('a trainer: only the headings that hold a page of theirs, and Manage on a phone for their organisations and account', async () => {
    await openMore('trainer', [...ROLE_PRIVILEGES.trainer]);
    expect(railGroups()).toEqual([
      ['Today', ['Attendance', 'Personal training']],
      ['People', ['Members', 'At risk']],
    ]);
    expect(moreGroups()).toEqual(['Today', 'People', 'Manage']);
    const manage = within(screen.getByTestId('console-more')).getByRole('region', { name: 'Manage' });
    expect(within(manage).getAllByRole('link').map((a) => a.textContent)).toEqual(['Your businesses', 'Your account']);
  });

  it('you are named at the foot of the menu and at the top of More, with your initials', async () => {
    await openMore('trainer', [...ROLE_PRIVILEGES.trainer]);
    const foot = screen.getByTestId('console-rail').querySelector('.c-rail-me');
    expect(foot.textContent).toBe('JHJordan HayesTrainer');
    expect(foot.tagName).toBe('BUTTON');
    expect(foot.getAttribute('aria-expanded')).toBe('false');
    expect(within(openYou()).getByRole('button', { name: 'Sign out' })).toBeTruthy();
    expect(foot.getAttribute('aria-expanded')).toBe('true');
    const me = screen.getByTestId('console-more-me');
    expect(me.textContent).toBe('JHJordan HayesTrainer · Iron House');
    expect(within(screen.getByTestId('console-topbar')).getByRole('link', { name: /^Jordan Hayes: your account and Sign out/ }).getAttribute('href')).toBe(`${BASE}/more`);
  });
});

describe('the way out is always there', () => {
  it('on a computer: Sign out and Your businesses under your name in the menu', async () => {
    await openMore('trainer', [...ROLE_PRIVILEGES.trainer]);
    const you = openYou();
    expect(within(you).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Your account', `${BASE}/account`],
      ['Your businesses', '/console'],
    ]);
    expect(within(you).getByRole('button', { name: 'Sign out' })).toBeTruthy();
    // Escape closes it, and your name has the keys back.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Jordan Hayes' })).toBeNull();
  });

  it('on a phone: More holds Sign out and Your businesses, and the gym name goes to your businesses', async () => {
    await openMore('trainer', [...ROLE_PRIVILEGES.trainer]);
    const more = screen.getByTestId('console-more');
    expect(within(more).getByRole('link', { name: 'Your businesses' }).getAttribute('href')).toBe('/console');
    expect(within(screen.getByTestId('console-more-you')).getByRole('button', { name: 'Sign out' })).toBeTruthy();
    expect(within(screen.getByTestId('console-tabbar')).getByRole('link', { name: 'More' }).getAttribute('href')).toBe(
      `${BASE}/more`,
    );
    expect(within(screen.getByTestId('console-topbar')).getByRole('link', { name: /Iron House/ }).getAttribute('href')).toBe(
      '/console',
    );
  });
});

// Switch person (Kd, 2026-12-04): a business's computer is shared, and the next person signs in as themselves.
describe('Switch person', () => {
  /** More inside the shell, with the sign-in page beside it. */
  async function openWithSignIn() {
    orgService.getMine.mockResolvedValue({ data: { orgs: [gym('trainer', [...ROLE_PRIVILEGES.trainer])] } });
    render(
      <MemoryRouter initialEntries={[`${BASE}/more`]}>
        <Routes>
          <Route path="/console/:orgSlug/more" element={<ConsoleLayout><More /></ConsoleLayout>} />
          <Route path="/login" element={<p>THE SIGN-IN PAGE</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await within(screen.getByTestId('console-rail')).findByText('Iron House');
  }

  it('on a computer: at the top, beside your name and role, and under your name in the menu', async () => {
    await openMore('trainer', [...ROLE_PRIVILEGES.trainer]);
    const bar = screen.getByTestId('console-bar');
    expect(within(bar).getByTestId('signed-in-as').textContent).toBe('Signed in as JHJordan HayesTrainer');
    const button = within(bar).getByRole('button', { name: 'Switch person' });
    expect(within(bar).getByTestId('signed-in-as').compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(openYou()).getByRole('button', { name: 'Switch person' })).toBeTruthy();
  });

  it('on Your businesses, before a business is chosen: the name and Switch person at the top too', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [gym('trainer', [...ROLE_PRIVILEGES.trainer])] } });
    render(
      <MemoryRouter initialEntries={['/console']}>
        <Routes>
          <Route path="/console" element={<ConsoleLayout><p>YOUR BUSINESSES</p></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText('YOUR BUSINESSES');
    const bar = screen.getByTestId('console-bar');
    expect(within(bar).getByTestId('signed-in-as').textContent).toBe('Signed in as JHJordan Hayes');
    expect(within(bar).getAllByRole('button').map((b) => b.textContent)).toEqual(['Switch person']);
  });

  it('on a phone: in More, above Sign out', async () => {
    await openMore('trainer', [...ROLE_PRIVILEGES.trainer]);
    const you = screen.getByTestId('console-more-you');
    expect(within(you).getAllByRole('button').map((b) => b.textContent)).toEqual(['Switch person', 'Sign out']);
  });

  // It asks first (Kd, 2026-12-27: "yes it should ask"), wherever it is pressed.
  const question = () => screen.queryByRole('dialog', { name: 'Switch person' });
  const press = (name) => fireEvent.click(within(question()).getByRole('button', { name }));
  /** A person reads the question before they answer it. */
  const answer = (name) => {
    vi.advanceTimersByTime(700);
    press(name);
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const pressIn = (box) => fireEvent.click(within(box).getByRole('button', { name: 'Switch person' }));
  /** Your businesses, where no business is chosen yet and a phone's top bar holds the button. */
  async function openYourBusinesses() {
    orgService.getMine.mockResolvedValue({ data: { orgs: [gym('trainer', [...ROLE_PRIVILEGES.trainer])] } });
    render(
      <MemoryRouter initialEntries={['/console']}>
        <Routes>
          <Route path="/console" element={<ConsoleLayout><p>YOUR BUSINESSES</p></ConsoleLayout>} />
          <Route path="/login" element={<p>THE SIGN-IN PAGE</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText('YOUR BUSINESSES');
  }
  const PLACES = [
    ['at the top of the page', openWithSignIn, () => pressIn(screen.getByTestId('console-bar'))],
    ['under your name in the menu', openWithSignIn, () => pressIn(openYou())],
    ['in More, on a phone', openWithSignIn, () => pressIn(screen.getByTestId('console-more-you'))],
    ['in a phone’s top bar, before a business is chosen', openYourBusinesses, () => pressIn(screen.getByTestId('console-topbar'))],
  ];

  it.each(PLACES)('%s: one press signs nobody out, it asks; Stay signed in changes nothing', async (_place, draw, pressThere) => {
    await draw();
    pressThere();
    expect(within(question()).getByText('Sign out so somebody else can sign in on this device?')).toBeTruthy();
    expect(within(question()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Sign out', 'Stay signed in']);
    expect(document.activeElement.textContent).toBe('Stay signed in');
    answer('Stay signed in');
    expect(question()).toBeNull();
    expect(screen.queryByText('THE SIGN-IN PAGE')).toBeNull();
    expect(logout).not.toHaveBeenCalled();
    expect(readSharedTick()).toBe(false);
  });

  it.each(PLACES)('%s: Sign out signs out of this computer and opens the sign-in page, Shared computer ticked', async (_place, draw, pressThere) => {
    await draw();
    pressThere();
    answer('Sign out');
    expect(await screen.findByText('THE SIGN-IN PAGE')).toBeTruthy();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(readSharedTick()).toBe(true);
  });

  it('Escape closes the question, and the keys go back to the button', async () => {
    await openWithSignIn();
    const button = within(screen.getByTestId('console-bar')).getByRole('button', { name: 'Switch person' });
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(question()).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(logout).not.toHaveBeenCalled();
  });

  // On a phone the box rises over the button, so a double tap's second tap can land on Sign out.
  it.each(PLACES)('%s: a double press only asks; its second press, on the box or beside it, answers nothing', async (_place, draw, pressThere) => {
    await draw();
    pressThere();
    vi.advanceTimersByTime(300);
    press('Sign out');
    press('Stay signed in');
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(question()).not.toBeNull();
    expect(logout).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(question()).toBeNull();
  });

  it('while it signs out the box says so, and is pressed once', async () => {
    let done;
    logout.mockImplementationOnce(() => new Promise((resolve) => (done = resolve)));
    await openWithSignIn();
    pressIn(screen.getByTestId('console-bar'));
    answer('Sign out');
    const busy = within(question()).getByRole('button', { name: 'Signing out…' });
    expect(busy.disabled).toBe(true);
    expect(within(question()).getByRole('button', { name: 'Stay signed in' }).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(question()).not.toBeNull();
    await act(async () => done());
    expect(await screen.findByText('THE SIGN-IN PAGE')).toBeTruthy();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('on a page holding changes not saved, that page asks about them next, and nobody is signed out until they leave', async () => {
    await openWithSignIn();
    const pageAsks = vi.fn();
    const letGo = holdLeaving(pageAsks);
    pressIn(screen.getByTestId('console-bar'));
    expect(pageAsks).not.toHaveBeenCalled();
    answer('Sign out');
    expect(question()).toBeNull();
    expect(pageAsks).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
    await act(async () => pageAsks.mock.calls[0][0]());
    letGo();
    expect(await screen.findByText('THE SIGN-IN PAGE')).toBeTruthy();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('Sign out leaves the tick as it was', async () => {
    await openWithSignIn();
    fireEvent.click(within(screen.getByTestId('console-more-you')).getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('THE SIGN-IN PAGE')).toBeTruthy();
    expect(readSharedTick()).toBe(false);
  });
});

// V1-c: the bar across the top, with New, and groups that fold.
describe('New, in the bar across the top (spec Part 3 §17.11)', () => {
  it("an owner: New lists what they may add, each opening that page's own box", async () => {
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    const bar = screen.getByTestId('console-bar');
    // The business's notice (here the trial's) is at the very top, above the bar (Kd, V1-c).
    expect(screen.getByRole('status').compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const button = within(bar).getByRole('button', { name: 'New' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    const box = screen.getByRole('dialog', { name: 'New' });
    expect(within(box).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Add member', `${BASE}/members?open=add`],
      ['Add lead', `${BASE}/leads?open=add`],
      ['New sale', `${BASE}/sell`],
      ['Add class', `${BASE}/classes?open=add`],
      ['Check in', `${BASE}/attendance#check-in`],
      ['New post', `${BASE}/updates#write`],
    ]);
    // A line pressed closes the box.
    fireEvent.click(within(box).getByRole('link', { name: 'Add class' }));
    expect(screen.queryByRole('dialog', { name: 'New' })).toBeNull();
  });

  it('a trainer, who may add nothing, has no New at all', async () => {
    await openMore('trainer', [...ROLE_PRIVILEGES.trainer]);
    // The bar holds Search for everybody (V1-e-i), and no New for them.
    expect(within(screen.getByTestId('console-bar')).getByTestId('console-search')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull();
  });

  it('a business that needs a plan says why instead of offering anything', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...gym('owner', [...ROLE_PRIVILEGES.owner]), consoleReadOnly: true }] } });
    render(
      <MemoryRouter initialEntries={[`${BASE}/more`]}>
        <Routes>
          <Route path="/console/:orgSlug/more" element={<ConsoleLayout><More /></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    await within(screen.getByTestId('console-rail')).findByText('Iron House');
    fireEvent.click(within(screen.getByTestId('console-bar')).getByRole('button', { name: 'New' }));
    const box = screen.getByRole('dialog', { name: 'New' });
    expect(within(box).queryAllByRole('link')).toEqual([]);
    expect(box.textContent).toContain('This gym needs a plan before anything here can be changed.');
  });
});

describe('pressing the business’s name at the top of the menu collapses it, and opens it again (Kd, 2026-12-29)', () => {
  const top = () => screen.getByTestId('menu-top');
  const slim = () => document.querySelector('.c-console').classList.contains('c-slim');
  const pages = () => hrefs(screen.getByTestId('console-rail')).sort();
  /** A window whose size the browser can tell: a tablet held upright, or not. */
  const windowIs = (tablet) =>
    vi.stubGlobal('matchMedia', (query) => ({ matches: tablet && query.includes('max-width: 1023px'), addEventListener() {}, removeEventListener() {} }));
  afterEach(() => vi.unstubAllGlobals());
  const again = async () => {
    cleanup();
    resetConsoleOrgs();
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
  };

  it('stays on the page, loses no page, says which way it goes, and is kept on this device', async () => {
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    const all = pages();
    expect([slim(), top().getAttribute('aria-label'), top().getAttribute('aria-expanded')]).toEqual([false, 'Iron House. Collapse menu', 'true']);
    fireEvent.click(top());
    expect([slim(), top().getAttribute('aria-label'), top().getAttribute('aria-expanded')]).toEqual([true, 'Iron House. Expand menu', 'false']);
    expect(pages()).toEqual(all);
    expect(screen.getByTestId('console-more')).toBeTruthy();
    expect(within(openYou()).getByRole('link', { name: 'Your businesses' }).getAttribute('href')).toBe('/console');
    await again();
    expect(slim()).toBe(true);
    fireEvent.click(top());
    expect(slim()).toBe(false);
    await again();
    expect(slim()).toBe(false);
  });

  it('collapsed, a folded group’s pages show too: its heading is not there to open it, and it is folded again after', async () => {
    window.localStorage.setItem('kwazo.console.folded', JSON.stringify(['money']));
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    const sell = () => within(screen.getByTestId('console-rail')).queryByRole('link', { name: 'Sell' });
    expect(sell()).toBeNull();
    fireEvent.click(top());
    expect(sell()).not.toBeNull();
    fireEvent.click(top());
    expect(sell()).toBeNull();
  });

  it('every page says what it is for when it is pointed at, in the words search uses', async () => {
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    const rail = within(screen.getByTestId('console-rail'));
    const said = (name) => rail.getByRole('link', { name }).getAttribute('title');
    expect([said('Overview'), said('Sell'), said('Settings')]).toEqual(['Today at a glance', 'Point of sale', 'Opening hours, payments, messages and more']);
    // Every line has one, but the ways out of this business's console.
    for (const el of rail.getAllByRole('link').filter((one) => one.getAttribute('href').startsWith('/console/iron-house'))) expect(el.getAttribute('title'), el.textContent).toBeTruthy();
  });

  it('collapsed on a computer, what the pointer is on is named beside it, and nothing once it leaves', async () => {
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    const rail = screen.getByTestId('console-rail');
    const over = (el) => fireEvent(el, new Event('pointerover', { bubbles: true }));
    over(within(rail).getByRole('link', { name: 'Leads' }));
    expect(screen.queryByTestId('rail-tip')).toBeNull();
    fireEvent.click(top());
    // Every line, the way back, Settings and you: whatever is only a picture has its name.
    for (const el of within(rail).getAllByRole('link')) {
      over(el.querySelector('svg'));
      const about = el.getAttribute('aria-description');
      expect(screen.getByTestId('rail-tip').textContent, el.textContent).toBe(`${el.querySelector('.c-ell').textContent}${about === null ? '' : ` · ${about}`}`);
    }
    over(top());
    expect(screen.getByTestId('rail-tip').textContent).toBe('Iron House · Expand menu');
    over(rail.querySelector('.c-rail-av'));
    expect(screen.getByTestId('rail-tip').textContent).toBe('Jordan Hayes · Owner');
    fireEvent(rail, new Event('pointerleave'));
    expect(screen.queryByTestId('rail-tip')).toBeNull();
    over(top());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('rail-tip')).toBeNull();
  });

  it('collapsed, the keys name their line too, also when it scrolls into sight, and a scroll never leaves an old name', async () => {
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    fireEvent.click(top());
    const rail = screen.getByTestId('console-rail');
    const line = (name) => within(rail).getByRole('link', { name });
    const tip = () => screen.queryByTestId('rail-tip')?.textContent ?? null;
    const scroll = () => fireEvent.scroll(rail.querySelector('.c-rail-nav'));
    // jsdom lays nothing out: what is in sight at the point asked is said here.
    let there = null;
    document.elementFromPoint = () => there;
    // Nor does it know whether the keys or a press put the focus on a line.
    const focus = (name, keys) => {
      const el = line(name);
      el.matches = (query) => (query === ':focus-visible' ? keys : Element.prototype.matches.call(el, query));
      act(() => el.focus());
    };
    try {
      focus('Classes', false);
      expect(tip()).toBeNull();
      focus('Sell', true);
      expect(tip()).toBe('Sell · Point of sale');
      there = line('Sell').querySelector('svg');
      scroll();
      expect(tip()).toBe('Sell · Point of sale');
      // A pointer resting on the menu hears of the line that came under it; the keys keep their name.
      fireEvent(line('Leads'), new MouseEvent('pointerover', { bubbles: true }));
      expect(tip()).toBe('Sell · Point of sale');
      // The wheel takes that line out of sight: no name beside another page's picture.
      there = line('Leads');
      scroll();
      expect(tip()).toBeNull();
      act(() => line('Sell').blur());
      // The wheel under a still pointer: the name is the line now there.
      fireEvent(line('Leads'), new MouseEvent('pointerover', { bubbles: true, clientX: 30, clientY: 200 }));
      there = line('Classes');
      scroll();
      expect(tip()).toBe('Classes · Timetable and bookings');
      // After a press nothing comes back by itself.
      fireEvent(line('Classes'), new Event('pointerdown', { bubbles: true }));
      scroll();
      expect(tip()).toBeNull();
    } finally {
      delete document.elementFromPoint;
    }
  });

  it('collapsed on a wide touch screen, each name is under its picture: nothing can point at it', async () => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(hover: none)', addEventListener() {}, removeEventListener() {} }));
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    expect(slim()).toBe(false);
    fireEvent.click(top());
    expect(document.querySelector('.c-console').classList.contains('c-slim-named')).toBe(true);
  });

  it('a tablet held upright opens slim with its names, and what is chosen there is not the computer’s choice', async () => {
    windowIs(true);
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    expect(slim()).toBe(true);
    expect(document.querySelector('.c-console').classList.contains('c-slim-named')).toBe(true);
    fireEvent.click(top());
    expect(slim()).toBe(false);
    await again();
    expect(slim()).toBe(false);
    windowIs(false);
    await again();
    expect(slim()).toBe(false);
    fireEvent.click(top());
    windowIs(true);
    await again();
    expect(slim()).toBe(false);
  });

  it.each([['{"not":"a list"'], ['"computer"'], ['["sofa"]'], ['null']])('whatever else the browser kept (%s) is ignored', async (kept) => {
    window.localStorage.setItem('kwazo.console.menuWidth', kept);
    await openMore('owner', [...ROLE_PRIVILEGES.owner]);
    expect(slim()).toBe(false);
    fireEvent.click(top());
    expect(slim()).toBe(true);
  });
});

describe("the menu's groups fold, and stay as you left them on this device", () => {
  const heading = (name) => within(screen.getByTestId('console-rail')).getByRole('button', { name });
  const railLink = (name) => within(screen.getByTestId('console-rail')).queryByRole('link', { name });

  /** The console at `path`, inside the shell, as a computer opens it. */
  async function openAt(path, extra = {}) {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...gym('owner', [...ROLE_PRIVILEGES.owner]), ...extra }] } });
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/console/:orgSlug/*" element={<ConsoleLayout><p>The page</p></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    await within(screen.getByTestId('console-rail')).findByText('Iron House');
  }

  it('nothing is folded until you fold it; its heading folds it and opens it again', async () => {
    await openAt(`${BASE}/more`);
    for (const name of ['Today', 'People', 'Money', 'Community', 'Manage']) expect(heading(name).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(heading('Money'));
    expect(heading('Money').getAttribute('aria-expanded')).toBe('false');
    expect(railLink('Sell')).toBeNull();
    // Only that group: the others keep their pages.
    expect(railLink('Attendance')).not.toBeNull();
    fireEvent.click(heading('Money'));
    expect(railLink('Sell')).not.toBeNull();
  });

  it('a folded group is still folded the next time the console opens on this device', async () => {
    await openAt(`${BASE}/more`);
    fireEvent.click(heading('Community'));
    cleanup();
    resetConsoleOrgs();
    await openAt(`${BASE}/more`);
    expect(heading('Community').getAttribute('aria-expanded')).toBe('false');
    expect(railLink('Updates')).toBeNull();
  });

  it('the page you are on is never folded away: its group shows open for this visit, and the device keeps your choice', async () => {
    window.localStorage.setItem('kwazo.console.folded', JSON.stringify(['money', 'today']));
    await openAt(`${BASE}/sell`);
    expect(heading('Money').getAttribute('aria-expanded')).toBe('true');
    expect(railLink('Sell').className).toContain('c-nav-on');
    expect(heading('Today').getAttribute('aria-expanded')).toBe('false');
    expect(JSON.parse(window.localStorage.getItem('kwazo.console.folded'))).toEqual(['money', 'today']);
    // Pressed, it folds again at once, and stays folded as kept.
    fireEvent.click(heading('Money'));
    expect(heading('Money').getAttribute('aria-expanded')).toBe('false');
    expect(JSON.parse(window.localStorage.getItem('kwazo.console.folded'))).toEqual(['money', 'today']);
  });

  it('on Settings, its line at the foot is lit and a folded Manage stays folded', async () => {
    window.localStorage.setItem('kwazo.console.folded', JSON.stringify(['manage']));
    await openAt(`${BASE}/settings`);
    expect(railLink('Settings').className).toContain('c-nav-on');
    expect(railLink('Settings').className).toContain('c-part-manage');
    expect(heading('Manage').getAttribute('aria-expanded')).toBe('false');
  });

  it('a group open for the page you are on, folded by you there, is kept folded', async () => {
    await openAt(`${BASE}/sell`);
    fireEvent.click(heading('Money'));
    expect(heading('Money').getAttribute('aria-expanded')).toBe('false');
    expect(JSON.parse(window.localStorage.getItem('kwazo.console.folded'))).toEqual(['money']);
  });

  it('nothing waiting is folded out of sight: Review needed moves to the heading of its folded group', async () => {
    await openAt(`${BASE}/more`, { membersNeedReview: 2 });
    const people = within(screen.getByTestId('console-rail')).getByRole('group', { name: /^People/ });
    expect(within(people).getAllByTestId('review-dot')).toHaveLength(1);
    fireEvent.click(heading(/^People/));
    expect(railLink(/^Members & staff/)).toBeNull();
    const dots = within(screen.getByTestId('console-rail')).getAllByTestId('review-dot').filter((d) => d.closest('[hidden]') === null);
    expect(dots).toHaveLength(1);
    expect(heading(/^People/).contains(dots[0])).toBe(true);
    expect(heading(/^People/).textContent).toContain('2 members need review');
  });

  it('on Your account, your name is the lit line of the menu', async () => {
    await openAt(`${BASE}/account`);
    const me = screen.getByTestId('console-rail').querySelector('.c-rail-me');
    expect(me.getAttribute('aria-current')).toBe('page');
    expect(me.className).toContain('c-rail-me-on');
    cleanup();
    resetConsoleOrgs();
    await openAt(`${BASE}/more`);
    expect(screen.getByTestId('console-rail').querySelector('.c-rail-me').getAttribute('aria-current')).toBeNull();
  });

  it('a browser that keeps nothing (a private window) shows the whole menu and still folds', async () => {
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      await openAt(`${BASE}/more`);
      expect(heading('Money').getAttribute('aria-expanded')).toBe('true');
      fireEvent.click(heading('Money'));
      expect(heading('Money').getAttribute('aria-expanded')).toBe('false');
    } finally {
      read.mockRestore();
      write.mockRestore();
    }
  });

  it('whatever the browser kept that is not a group is ignored', async () => {
    window.localStorage.setItem('kwazo.console.folded', '{"not":"a list"');
    await openAt(`${BASE}/more`);
    expect(heading('Money').getAttribute('aria-expanded')).toBe('true');
  });
});
