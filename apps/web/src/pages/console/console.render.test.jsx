// The console's screens — what a gym owner actually SEES.
//
// The pure helpers next door prove the arithmetic; these prove the screens draw
// it, and — the part that matters most here — that the three arms of every
// screen are DISTINGUISHABLE. A failed read drawn as an empty one is this
// project's most repeated defect, and on this surface it reads "nobody has
// joined your gym" at an owner whose connection dropped.
//
// The other load-bearing test in this file is the §2.4 boundary: a member row
// is rendered from a fixture carrying fields the server never sends, and the
// assertion is that none of them reach the screen. It fails the moment somebody
// spreads the member object onto the row.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { BUSINESS_TERMS_CHANGED_MESSAGE, businessAgreedNow, memberListEntryDetailSchema } from '@app/shared';
import { WEEK_STARTS, attendanceDay, attendee, overview } from './__fixtures__/overview';
import { pickZone } from '../../test-pickers';

/** Create: the city when a test has not typed one (4d), the one tick for KWAZO's documents (15c), then Create. */
const pressCreate = () => {
  const city = screen.getByLabelText('City');
  if (city.value === '') fireEvent.change(city, { target: { value: 'Pune' } });
  const tick = within(screen.getByTestId('terms-tick')).getByRole('checkbox');
  if (!tick.checked) fireEvent.click(tick);
  fireEvent.click(screen.getByText('Create'));
};

// The person's Memberships box (17a-ii) has its own tests in `memberMemberships.render.test.jsx`.
vi.mock('./MemberMemberships', () => ({ default: () => null }));
// Their tags and staff notes (5d) have their own tests in `memberNotes.render.test.jsx`.
vi.mock('./MemberNotes', () => ({ default: () => null }));
// Who pays (18i) has its own tests in `memberPayer.render.test.jsx`.
vi.mock('./MemberPayer', () => ({ default: () => null }));
vi.mock('./MemberCard', () => ({ default: () => null }));

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      createOrg: vi.fn(),
      getMine: vi.fn(),
      getMembers: vi.fn(),
      getCodes: vi.fn(),
      createCode: vi.fn(),
      updateCode: vi.fn(),
      rotateCode: vi.fn(),
      removeCode: vi.fn(),
      getApplications: vi.fn(),
      getOverview: vi.fn(),
      // Overview's Start here list (23b) has its own tests in `startHere.render.test.jsx`;
      // here it answers nothing, so the page is the one these tests were written against.
      getStartHere: vi.fn(),
      getMyCoOwnerRequest: vi.fn(() => Promise.resolve({ data: { request: null } })),
      getMyOwnerRequest: vi.fn(() => Promise.resolve({ data: { request: null } })),
      getAttendanceDay: vi.fn(),
      confirmApplication: vi.fn(),
      rejectApplication: vi.fn(),
      removeMember: vi.fn(),
      getStaff: vi.fn(),
      // The Staff tab reads its invitations and the gym's own roles too (23c-ii): none.
      getStaffInvites: vi.fn(() => Promise.resolve({ data: { invites: [] } })),
      getStaffRoles: vi.fn(() => Promise.resolve({ data: { roles: [] } })),
      removeStaff: vi.fn(),
      getNotMe: vi.fn(),
      putMemberOnList: vi.fn(),
      getMemberList: vi.fn(),
      getMemberListEntries: vi.fn(),
      getMemberListEntry: vi.fn(),
      // The console's front page asks for staff invitations (4a-i): none, unless a test says.
      getMyStaffInvitations: vi.fn(() => Promise.resolve({ data: { address: 'a@example.com', addressProved: true, invitations: [] } })),
      acceptStaffInvitation: vi.fn(),
      declineStaffInvitation: vi.fn(),
    },
  };
});

// The Overview asks who is reading, since round 2's Low-3: "(you)" is a claim
// about the viewer and must not be inferred from the seat. `u1` is `ownerSeat`'s
// own id, so the default here IS the owner.
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, logout: vi.fn() }),
}));

const { orgService } = await import('../../api/orgsApi');
// The console's answer to "what may I do here?" is kept in ONE store shared by
// every screen and re-read on window focus, so it outlives a `cleanup()` the way
// it outlives a navigation. Emptied between tests, or each test would be reading
// the previous one's gym.
const { resetConsoleOrgs } = await import('./consoleOrgs');
const ConsoleHome = (await import('./ConsoleHome')).default;
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;
const NewGym = (await import('./NewGym')).default;
const Overview = (await import('./Overview')).default;
const Members = (await import('./Members')).default;

// ── Fixtures ────────────────────────────────────────────────────────────────

const ORG = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'iron-house',
  name: 'Iron House',
  city: 'Austin',
  orgType: 'gym',
  timezone: 'America/Chicago',
  locale: 'en',
  currencyDisplay: 'USD',
  status: 'active',
  staffRole: 'owner',
  isMember: true,
  joinedAt: '2026-08-18T09:00:00.000Z',
};

const MEMBER_ONLY_ORG = { ...ORG, id: 'other', slug: 'their-gym', name: 'Their Gym', staffRole: null };

const LIVE_CODE = {
  code: 'K7QM2X',
  label: 'Front Desk',
  paused: false,
  expiresAt: null,
  maxUses: null,
  joined: 0,
};

const ownerSeat = {
  userId: 'u1',
  displayName: 'Kd Owner',
  joinedAt: '2026-08-18T09:00:00.000Z',
  groupLabel: 'Front Desk',
  complimentary: false,
  takesSeat: true,
  staff: { role: 'owner', roleName: null },
};

/** A TRAINER who joined the gym like anybody else and was later handed the
 *  keys. Their place in the app takes one of the gym's places, as everyone's does
 *  since §10.4; the row says who they are. */
const staffMemberSeat = {
  userId: 'u4',
  displayName: 'Bhaskar Das',
  joinedAt: '2026-08-16T09:00:00.000Z',
  groupLabel: 'Front Desk',
  complimentary: false,
  takesSeat: true,
  staff: { role: 'trainer', roleName: null },
};

/** A joined member carrying FOUR fields the server does not send and Part 3
 *  §2.4 forbids a gym from ever seeing. Their values are distinctive so a
 *  whole-document text search cannot match them by accident. */
const joinedMemberWithForbiddenExtras = {
  userId: 'u2',
  displayName: 'Rita Sen',
  joinedAt: '2026-08-17T09:00:00.000Z',
  groupLabel: 'Morning Batch',
  complimentary: false,
  takesSeat: true,
  email: 'rita-private@example.com',
  weightKg: 61.5,
  workouts30d: 9137,
  avgFormScore: 87.3,
};

/** Somebody waiting at the door, carrying the same four fields the roster does
 *  and nothing more — §2.4 governs an applicant exactly as it governs a member.
 *  The extras here are values a gym must never see, spelled distinctively so a
 *  whole-document search cannot match them by accident. */
const waitingApplicant = {
  id: 'app-1',
  userId: 'u3',
  displayName: 'Anil Bora',
  appliedAt: '2026-08-19T09:00:00.000Z',
  expiresAt: '2026-09-02T09:00:00.000Z',
  groupLabel: 'Front Desk',
  // The waiting room's clock (:11385). Both null here, i.e. a fresh applicant
  // nobody has been chased about and who has not asked again — the ordinary
  // row. The tests that need either state set it explicitly.
  gymNotifiedAt: null,
  nudgedAt: null,
  email: 'anil-private@example.com',
  weightKg: 74.25,
};

const page = (items, nextCursor = null) => ({ data: { items, nextCursor } });
const queue = (items, pendingCount = items.length, nextCursor = null) => ({
  data: { items, nextCursor, pendingCount },
});
const apiError = (status, error, message) => ({
  response: { status, data: { error, message, requestId: 'r' } },
});
const offline = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

const drawHome = () =>
  render(
    <MemoryRouter initialEntries={['/console']}>
      <Routes>
        <Route path="/console" element={<ConsoleHome />} />
      </Routes>
    </MemoryRouter>,
  );

const drawNew = () =>
  render(
    <MemoryRouter initialEntries={['/console/new']}>
      <Routes>
        <Route path="/console/new" element={<NewGym />} />
        <Route path="/console/:orgSlug" element={<p>The console of the new gym</p>} />
      </Routes>
    </MemoryRouter>,
  );

const drawAt = (path, element, pattern) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={pattern} element={element} />
      </Routes>
    </MemoryRouter>,
  );

/** Pick a country on the New business form: an option of its list, since the box itself already
 *  shows the one it starts on (4d). */
const chooseCountry = async (name) => {
  fireEvent.click(screen.getByLabelText('Country'));
  fireEvent.click(await screen.findByRole('option', { name }));
};
/** The United States, and its zone: a computer in India says none of its several, so the owner picks one. */
const chooseUnitedStates = async () => {
  await chooseCountry('United States');
  if (screen.getByLabelText('Time zone').value === '') pickZone('Time zone', 'New York, United States');
};

/** The device's own time zone, as the browser says it: the suite's is India's. Put back after each test. */
let zoneSpy = null;
afterEach(() => {
  zoneSpy?.mockRestore();
  zoneSpy = null;
});
const onDeviceZone = (zone) => {
  const own = Intl.DateTimeFormat.prototype.resolvedOptions;
  const here = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  zoneSpy = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function read() {
    const said = own.call(this);
    return said.timeZone === here ? { ...said, timeZone: zone } : said;
  });
};

/** Opens the end date's calendar and picks its last day that can be chosen; answers the day picked. */
function pickLastOpenDay() {
  const field = screen.getByLabelText(/Stop working after/i);
  fireEvent.click(field);
  const open = within(field.parentElement)
    .getAllByRole('button')
    .filter((b) => b.hasAttribute('aria-pressed') && !b.disabled);
  fireEvent.click(open[open.length - 1]);
  return screen.getByLabelText(/Stop working after/i).getAttribute('value');
}
const drawOverview = () => drawAt('/console/iron-house', <Overview />, '/console/:orgSlug');
const drawMembers = () => drawAt('/console/iron-house/members?view=app', <Members />, '/console/:orgSlug/members');
/** Open one person in the app: their row opens their panel, as a lead's does (One Remove). */
const openInApp = async (name) => {
  fireEvent.click(await screen.findByText(name));
  return within(await screen.findByRole('dialog', { name }));
};
const removeButton = () => screen.queryByRole('button', { name: 'Remove' });
/** The Members screen's first tab, the gym's own list (5b-i). */
const drawListTab = () => drawAt('/console/iron-house/members', <Members />, '/console/:orgSlug/members');

beforeEach(() => {
  vi.clearAllMocks();
  resetConsoleOrgs();
  orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
  orgService.getMyStaffInvitations.mockResolvedValue({ data: { address: 'a@example.com', addressProved: true, invitations: [] } });
  orgService.getCodes.mockResolvedValue({ data: { codes: [LIVE_CODE] } });
  orgService.getMembers.mockResolvedValue(page([ownerSeat]));
  // Nobody waiting, by default: every test that is not about the queue should
  // see the screen it saw before the queue existed.
  orgService.getApplications.mockResolvedValue(queue([]));
  // Nothing came back "Not me", by default.
  orgService.getNotMe.mockResolvedValue({ data: { items: [] } });
  // The gym's own list is empty, by default (5b-i's tab).
  orgService.getMemberList.mockResolvedValue({
    data: { list: { hasList: false, version: 0, lastConfirmedAt: null, counts: { entries: 0, inApp: 0, canBeInvited: 0, noEmail: 0, former: 0 }, statuses: [], membershipTypes: [], paymentStatuses: [], fields: [], appWords: [] } },
  });
  orgService.getMemberListEntries.mockResolvedValue({ data: { page: { total: 0, entries: [], cursor: null } } });
  // THE NUMBERS ARE QUIET BY DEFAULT, AND THAT IS THE TRUTHFUL DEFAULT FOR
  // THESE FIXTURES rather than a convenience. `ORG`'s only seat is `ownerSeat`,
  // which is `complimentary` — and `month.members` counts current
  // NON-complimentary members, so 0 is what the server would answer for this
  // gym — with no attendance anywhere. The zone therefore draws nothing at all
  // (§4.1's "0 members ever" edge), which is the screen every test in this file
  // was written against. The numbers' own tests set their own payloads.
  orgService.getOverview.mockResolvedValue(overview());
  // The names under the numbers read this. EMPTY is the truthful default here
  // for the same reason the overview above is quiet: these fixtures have no
  // attendance, so the preview draws nothing.
  orgService.getAttendanceDay.mockResolvedValue(attendanceDay());
  // The three code-management calls resolve by default so a test about the
  // SCREEN does not fail on a mock that returns undefined. Each one that is
  // genuinely about a mutation sets its own.
  orgService.createCode.mockResolvedValue({ data: { code: LIVE_CODE } });
  orgService.updateCode.mockResolvedValue({ data: { code: LIVE_CODE } });
  orgService.rotateCode.mockResolvedValue({ data: { code: LIVE_CODE, replaced: LIVE_CODE } });
  orgService.removeCode.mockResolvedValue({ data: { removed: true } });
});

afterEach(() => {
  cleanup();
  // **RESTORED HERE AND NOT AT THE END OF EACH TEST BODY — T3 round 3, Low-4.**
  // Three tests in this file pin a clock, and each called `vi.useRealTimers()`
  // as its LAST statement — which a failing assertion never reaches. One red
  // test would then leave every later test in the file frozen at 2026-08-22: a
  // flake generator inside the fix for a flake. Unconditional teardown is the
  // only placement that survives a failure.
  //
  // **WHAT ROUND 4 CORRECTED, because the round-3 note overclaimed twice.** It
  // said "not at the end of each test body" while the three in-body calls were
  // still there — added, not moved; they are deleted now. And it cited
  // `1 failed | 52 passed` as proof, which the reviewer reproduced and then
  // reproduced AGAIN with this teardown removed: identical, because no later
  // test in this file is date-sensitive today. **The measurement was real and
  // proved nothing** (V1). This teardown is kept on its own merits — it is
  // insurance against the day a date-sensitive test is added below — and the
  // honest statement of its evidence is that there is none yet.
  vi.useRealTimers();
});

// ── Your businesses ───────────────────────────────────────────────────────────────

describe('Your businesses', () => {
  it('lists the gyms the caller staffs and hides the ones they only belong to', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [ORG, MEMBER_ONLY_ORG] } });
    drawHome();
    expect(await screen.findByText('Iron House')).toBeTruthy();
    // Every console read 404s for a plain member, so a row here would open onto
    // an error.
    expect(screen.queryByText('Their Gym')).toBeNull();
  });

  it('sends a person who runs nothing straight to "Create your business" — only when the server said so', async () => {
    // Kd 2026-09-07: a new owner from the "Manage" door lands on the create
    // screen, not on an empty list.
    orgService.getMine.mockResolvedValue({ data: { orgs: [] } });
    drawConsoleFrom('/console');
    // The second test of a long file draws past the default second on GitHub's slower machines.
    expect(await screen.findByText('Create your business', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByText('Your businesses')).toBeNull();
  });

  it('offers Cancel on the create screen only to somebody who already runs something', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
    drawConsoleFrom('/console/new');
    expect(await screen.findByText('Cancel')).toBeTruthy();
    // AND NOT to somebody with nothing to go back to — the half of "only" that
    // a hard-coded `runsSomething = true` would fail. Drawn from `/console` so
    // that the create screen appearing PROVES the list was read and found empty
    // (the redirect fires only after the read); a `/console/new` draw would pass
    // vacuously while still loading.
    cleanup();
    resetConsoleOrgs();
    orgService.getMine.mockResolvedValue({ data: { orgs: [] } });
    drawConsoleFrom('/console');
    expect(await screen.findByText('Create your business')).toBeTruthy();
    expect(screen.queryByText('Cancel')).toBeNull();
  });

  it('NEVER redirects when the read failed — it says what went wrong, with a way out', async () => {
    orgService.getMine.mockRejectedValue(offline());
    drawConsoleFrom('/console');
    expect(await screen.findByText(/Couldn't reach the server/i)).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
    // THE ASSERTION THIS TEST EXISTS FOR: "you run nothing" is a claim about the
    // caller's organisations, and a failed read knows nothing about them.
    expect(screen.queryByText('Create your business')).toBeNull();
  });

  it('retries the read when asked', async () => {
    orgService.getMine.mockRejectedValueOnce(offline()).mockResolvedValue({ data: { orgs: [ORG] } });
    drawHome();
    fireEvent.click(await screen.findByText('Try again'));
    expect(await screen.findByText('Iron House')).toBeTruthy();
  });
});

// ── A staff invitation waiting (4a-i) ───────────────────────────────────────

const STAFF_INVITATION = {
  id: '22222222-2222-4222-8222-222222222222',
  role: 'trainer',
  privileges: ['attendance.read', 'codes.invite', 'members.read'],
  gym: { id: ORG.id, name: 'Iron House', city: 'Austin', orgType: 'gym' },
  invitedBy: 'Kd Owner',
  expiresAt: '2026-10-08T09:00:00.000Z',
  state: 'pending',
};
const invitationsAre = (invitations) =>
  orgService.getMyStaffInvitations.mockResolvedValue({ data: { address: 'anil@example.com', addressProved: true, invitations } });

// ── The worst thing (V5-d): a press reaching another business than the one it sits beside ──

const SECOND_INVITATION = {
  ...STAFF_INVITATION,
  id: '33333333-3333-4333-8333-333333333333',
  role: 'manager',
  gym: { id: '44444444-4444-4444-8444-444444444444', name: 'Lotus Family Gym', city: 'Pune', orgType: 'gym' },
  invitedBy: 'Priya Shah',
};

const drawHomeWithLandings = () =>
  render(
    <MemoryRouter initialEntries={['/console']}>
      <Routes>
        <Route path="/console" element={<ConsoleHome />} />
        <Route path="/console/iron-house" element={<p>Opened Iron House</p>} />
        <Route path="/console/lotus-family" element={<p>Opened Lotus Family Gym</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe('each answer goes to the business it sits beside (V5-d)', () => {
  it('Accept in the second box accepts the second invitation and opens that business, never the first', async () => {
    invitationsAre([STAFF_INVITATION, SECOND_INVITATION]);
    orgService.acceptStaffInvitation.mockImplementation(async (id) => ({
      data: {
        outcome: 'accepted',
        role: 'manager',
        gym: id === SECOND_INVITATION.id ? { slug: 'lotus-family', name: 'Lotus Family Gym' } : { slug: 'iron-house', name: 'Iron House' },
      },
    }));
    drawHomeWithLandings();
    const second = await screen.findByTestId(`staff-invitation-${SECOND_INVITATION.id}`);
    expect(within(second).getByRole('heading').textContent).toContain('Lotus Family Gym');
    fireEvent.click(within(second).getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('Opened Lotus Family Gym')).toBeTruthy();
    expect(orgService.acceptStaffInvitation).toHaveBeenCalledTimes(1);
    expect(orgService.acceptStaffInvitation).toHaveBeenCalledWith(SECOND_INVITATION.id);
  });

  it('Accept in the first box accepts the first invitation and opens that business, never the second', async () => {
    invitationsAre([STAFF_INVITATION, SECOND_INVITATION]);
    orgService.acceptStaffInvitation.mockImplementation(async (id) => ({
      data: {
        outcome: 'accepted',
        role: 'trainer',
        gym: id === STAFF_INVITATION.id ? { slug: 'iron-house', name: 'Iron House' } : { slug: 'lotus-family', name: 'Lotus Family Gym' },
      },
    }));
    drawHomeWithLandings();
    const first = await screen.findByTestId(`staff-invitation-${STAFF_INVITATION.id}`);
    fireEvent.click(within(first).getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('Opened Iron House')).toBeTruthy();
    expect(orgService.acceptStaffInvitation).toHaveBeenCalledTimes(1);
    expect(orgService.acceptStaffInvitation).toHaveBeenCalledWith(STAFF_INVITATION.id);
  });

  it('No thanks in the first box answers only the first invitation', async () => {
    invitationsAre([STAFF_INVITATION, SECOND_INVITATION]);
    orgService.declineStaffInvitation.mockResolvedValue({ data: { state: 'declined' } });
    drawHome();
    const first = await screen.findByTestId(`staff-invitation-${STAFF_INVITATION.id}`);
    fireEvent.click(within(first).getByRole('button', { name: 'No thanks' }));
    await waitFor(() => expect(orgService.declineStaffInvitation).toHaveBeenCalledTimes(1));
    expect(orgService.declineStaffInvitation).toHaveBeenCalledWith(STAFF_INVITATION.id);
    expect(orgService.acceptStaffInvitation).not.toHaveBeenCalled();
  });

  it('each business box opens its own console, with its kind, city and the role', async () => {
    orgService.getMine.mockResolvedValue({
      data: { orgs: [ORG, { ...ORG, id: SECOND_INVITATION.gym.id, slug: 'lotus-family', name: 'Lotus Family Gym', city: 'Pune', staffRole: 'manager' }] },
    });
    drawHomeWithLandings();
    const list = await screen.findByRole('list', { name: 'Your businesses' });
    expect(within(list).getByText(ORG.name).closest('a').getAttribute('href')).toBe(`/console/${ORG.slug}`);
    const lotus = within(list).getByText('Lotus Family Gym').closest('a');
    expect(lotus.getAttribute('href')).toBe('/console/lotus-family');
    expect(lotus.textContent).toContain('Pune');
    fireEvent.click(lotus);
    expect(await screen.findByText('Opened Lotus Family Gym')).toBeTruthy();
  });

  it('Create sends the kind, country and answer that are picked on screen, and only those', async () => {
    drawNew();
    fireEvent.click(screen.getByText('Pilates studio'));
    fireEvent.click(screen.getByText('Gym'));
    fireEvent.click(screen.getByText('Pilates studio'));
    const pressed = [...screen.getByRole('group', { name: 'Type of business' }).querySelectorAll('button[aria-pressed="true"]')];
    expect(pressed.map((b) => b.textContent)).toEqual([expect.stringContaining('Pilates studio')]);
    fireEvent.change(screen.getByLabelText('Studio name'), { target: { value: 'Core Pilates' } });
    await chooseCountry('India');
    await chooseCountry('Canada');
    expect(screen.queryByLabelText('Mobile number')).toBeNull();
    pickZone('Time zone', 'Toronto, Canada');
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    fireEvent.click(screen.getByRole('radio', { name: /^No, I only manage it/ }));
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG, name: 'Core Pilates', orgType: 'pilates_studio' }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } } });
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0]).toMatchObject({ name: 'Core Pilates', orgType: 'pilates_studio', country: 'CA', timezone: 'America/Toronto', trainsHere: false });
    expect(orgService.createOrg.mock.calls[0][0].billingMobile).toBeUndefined();
  });
});

describe('a person invited to help run a gym', () => {
  it('lands on the invitation, never on "Create your business"', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [] } });
    invitationsAre([STAFF_INVITATION]);
    drawConsoleFrom('/console');
    const card = await screen.findByTestId(`staff-invitation-${STAFF_INVITATION.id}`);
    expect(within(card).getByText('Kd Owner invited you to help run Iron House as a trainer.')).toBeTruthy();
    expect(within(card).getByText(/View who's in the app · View who came in/)).toBeTruthy();
    expect(within(card).getByText(/It doesn't make you a member of the gym/)).toBeTruthy();
    expect(screen.queryByText('Create your business')).toBeNull();
  });

  it("Accept opens that gym's console", async () => {
    orgService.getMine.mockResolvedValueOnce({ data: { orgs: [] } }).mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer', isMember: false }] } });
    invitationsAre([STAFF_INVITATION]);
    orgService.acceptStaffInvitation.mockResolvedValue({
      data: { outcome: 'accepted', role: 'trainer', gym: { id: ORG.id, slug: ORG.slug, name: ORG.name, orgType: 'gym' } },
    });
    drawConsoleFrom('/console');
    fireEvent.click(await screen.findByText('Accept'));
    await waitFor(() => expect(orgService.acceptStaffInvitation).toHaveBeenCalledWith(STAFF_INVITATION.id));
    await waitFor(() => expect(screen.queryByTestId(`staff-invitation-${STAFF_INVITATION.id}`)).toBeNull());
    expect(orgService.getMine.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('No thanks answers it and reads the invitations again', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
    invitationsAre([STAFF_INVITATION]);
    orgService.declineStaffInvitation.mockResolvedValue({ data: { state: 'declined' } });
    drawHome();
    fireEvent.click(await screen.findByText('No thanks'));
    await waitFor(() => expect(orgService.declineStaffInvitation).toHaveBeenCalledWith(STAFF_INVITATION.id));
    await waitFor(() => expect(orgService.getMyStaffInvitations).toHaveBeenCalledTimes(2));
  });

  it("the card lists the permissions the owner chose, not the role's usual ones", async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
    invitationsAre([{ ...STAFF_INVITATION, privileges: ['attendance.read'] }]);
    drawHome();
    const card = await screen.findByTestId(`staff-invitation-${STAFF_INVITATION.id}`);
    expect(within(card).getByText(/View who came in\./)).toBeTruthy();
    expect(within(card).queryByText(/View who's in the app/)).toBeNull();
  });

  it("a card for one of the gym's own roles names it", async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
    invitationsAre([{ ...STAFF_INVITATION, roleName: 'Front desk' }]);
    drawHome();
    const card = await screen.findByTestId(`staff-invitation-${STAFF_INVITATION.id}`);
    expect(within(card).getByText('Kd Owner invited you to help run Iron House as a Front desk.')).toBeTruthy();
  });

  it('a card with nothing ticked says so plainly', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
    invitationsAre([{ ...STAFF_INVITATION, privileges: [] }]);
    drawHome();
    const card = await screen.findByTestId(`staff-invitation-${STAFF_INVITATION.id}`);
    expect(within(card).getByText(/hasn't given you anything else to do yet/)).toBeTruthy();
  });

  it('a declined one can still be accepted, and says so', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
    invitationsAre([{ ...STAFF_INVITATION, state: 'declined' }]);
    drawHome();
    const card = await screen.findByTestId(`staff-invitation-${STAFF_INVITATION.id}`);
    expect(within(card).getByText(/You said no thanks. You can still accept until/)).toBeTruthy();
    expect(within(card).getByText('Accept')).toBeTruthy();
    expect(within(card).queryByText('No thanks')).toBeNull();
  });

  it('a failed check for invitations is said, with Try again, and never sends anybody to create a business', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [] } });
    orgService.getMyStaffInvitations.mockRejectedValueOnce(offline());
    drawConsoleFrom('/console');
    fireEvent.click(await screen.findByText('Try again'));
    await waitFor(() => expect(orgService.getMyStaffInvitations).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Create your business')).toBeTruthy();
  });

  it('for somebody who runs a gym, a failed check for invitations does not sit over their list', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
    orgService.getMyStaffInvitations.mockRejectedValue(apiError(429, 'rate_limited', 'Too many requests.'));
    drawHome();
    expect(await screen.findByText('Iron House')).toBeTruthy();
    await waitFor(() => expect(orgService.getMyStaffInvitations).toHaveBeenCalled());
    expect(screen.queryByText('Too many requests.')).toBeNull();
    expect(screen.queryByText('Try again')).toBeNull();
  });

  it('a refusal to Accept is shown on the card', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [] } });
    invitationsAre([STAFF_INVITATION]);
    orgService.acceptStaffInvitation.mockRejectedValue(
      apiError(409, 'invitation_ended', 'This invitation from Iron House has ended. Ask them to send you a new one.'),
    );
    drawConsoleFrom('/console');
    fireEvent.click(await screen.findByText('Accept'));
    expect(await screen.findByText('This invitation from Iron House has ended. Ask them to send you a new one.')).toBeTruthy();
  });
});

// ── Create a gym ────────────────────────────────────────────────────────────

describe('Create a gym', () => {
  it('offers only countries the server is open in', async () => {
    drawNew();
    fireEvent.click(screen.getByLabelText('Country'));
    // Read the OPTIONS, not the document: the trigger button also carries the
    // selected country's name, so a whole-page text search matches it twice and
    // would say nothing about what the list contains.
    const listbox = await screen.findByRole('listbox');
    const labels = [...listbox.querySelectorAll('[role="option"]')].map((o) => o.textContent);

    expect(labels).toContain('United States');
    expect(labels).toContain('India');
    expect(labels).toContain('Japan');
    expect(labels).toContain('United Kingdom');
    expect(labels).toContain('Australia');
    // A gym owner must never be able to pick a country and then be refused.
    expect(labels).not.toContain('Germany');
    expect(labels).not.toContain('Poland');
    expect(labels).not.toContain('Switzerland');
    // The whole supported set and nothing beyond it.
    expect(labels).toHaveLength(9);
  });

  it('offers the five kinds of business, and neither a clinic nor a personal trainer', () => {
    drawNew();
    for (const label of ['Gym', 'Boutique studio', 'CrossFit', 'Yoga studio', 'Pilates studio']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.queryByText('Personal trainer')).toBeNull();
    expect(screen.queryByText('Clinic')).toBeNull();
  });

  it("uses a Pilates studio's words once Pilates studio is picked, and sends that type up", async () => {
    // A Pilates studio's people are clients: the screen must not ask for a "gym
    // name" or promise "members".
    drawNew();
    expect(screen.getByText(/then you can add your members/i)).toBeTruthy();
    fireEvent.click(screen.getByText('Pilates studio'));
    expect(screen.getByText(/then you can add your clients/i)).toBeTruthy();
    expect(screen.queryByLabelText('Gym name')).toBeNull();
    fireEvent.change(screen.getByLabelText('Studio name'), { target: { value: 'Core Pilates' } });
    await chooseCountry('India');
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98765 43210' } });
    orgService.createOrg.mockResolvedValue({
      data: {
        org: { ...ORG, name: 'Core Pilates', orgType: 'pilates_studio', currencyDisplay: 'INR' },
        joinCode: { code: 'K7QM2X', label: 'Front Desk' },
      },
    });
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0].orgType).toBe('pilates_studio');
  });

  it('prefills the timezone with the device’s own zone', async () => {
    const { detectTimezone } = await import('./consoleView');
    drawNew();
    // T3 rule-4: this asserted only `/^Asia\//`, which `timezoneOptions` puts at
    // index 0 anyway — so a prefill that took `zones[0]` instead of the detected
    // zone would have passed. Pinned to the detected value EXACTLY.
    expect(screen.getByLabelText('Time zone').value).toBe(detectTimezone());
  });

  it("starts on the country of the device's time zone, and sends what the owner sees", async () => {
    // The suite's zone is India's (4d; Kd, 2026-12-17).
    drawNew();
    expect(screen.getByLabelText('Country').textContent).toBe('India');
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Pune Fitness' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98765 43210' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: null } });
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0]).toMatchObject({ country: 'IN', billingMobile: '98765 43210' });
  });

  it('asks for the city, and Create waits for one (Kd, 2026-12-17)', async () => {
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Pune Fitness' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98765 43210' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    fireEvent.click(within(screen.getByTestId('terms-tick')).getByRole('checkbox'));
    const create = screen.getByRole('button', { name: 'Create' });
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('City'), { target: { value: '   ' } });
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('City'), { target: { value: ' Pune ' } });
    expect(create.disabled).toBe(false);
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: null } });
    fireEvent.click(create);
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0].city).toBe('Pune');
  });

  it('no box holds an example, and no line explains the country or the time zone (Kd, 2026-12-17)', () => {
    drawNew();
    for (const name of ['Gym name', 'City', 'Mobile number']) expect(screen.getByLabelText(name).getAttribute('placeholder'), name).toBeNull();
    expect(screen.queryByText('Optional')).toBeNull();
    expect(screen.queryByText(/decides the currency/i)).toBeNull();
    expect(screen.queryByText(/daily figures use this/i)).toBeNull();
  });

  it.each([
    ['Japan', 'Asia/Tokyo'],
    ['United Kingdom', 'Europe/London'],
    ['France', 'Europe/Paris'],
  ])('%s has one main time zone, so picking it fills the zone in, and that one is sent', async (name, zone) => {
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    await chooseCountry(name);
    expect(screen.getByLabelText('Time zone').value).toBe(zone);
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: null } });
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0].timezone).toBe(zone);
  });

  it.each(['United States', 'Canada', 'Australia'])('%s has several, so on a computer in India it is asked for, never filled in', async (name) => {
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Perth' } });
    await chooseCountry(name);
    expect(screen.getByLabelText('Time zone').value).toBe('');
    expect(screen.getByText('Choose your time zone.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create' }).disabled).toBe(true);
  });

  it('a zone the owner picked stays when they change the country after it', async () => {
    drawNew();
    pickZone('Time zone', 'Chicago, United States');
    await chooseCountry('Japan');
    expect(screen.getByLabelText('Time zone').value).toBe('America/Chicago');
  });

  it('changing the Timezone box leaves the filled-in country as it is', async () => {
    drawNew();
    pickZone('Time zone', 'Chicago, United States');
    expect(screen.getByLabelText('Country').textContent).toBe('India');
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Pune Fitness' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98765 43210' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: null } });
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0]).toMatchObject({ country: 'IN', timezone: 'America/Chicago' });
  });

  it('says beside Create the first thing still missing, and nothing once it can be pressed', async () => {
    drawNew();
    const create = screen.getByRole('button', { name: 'Create' });
    const says = () => {
      const line = document.getElementById('create-missing');
      // The sentence and the button never disagree.
      expect(create.disabled).toBe(line !== null);
      return line?.textContent ?? null;
    };
    expect(says()).toBe("Type your gym's name.");
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Pune Fitness' } });
    expect(says()).toBe('Type the city your gym is in.');
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Pune' } });
    expect(says()).toBe('Type your mobile number.');
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '020 2612 3456' } });
    expect(says()).toBe('Check your mobile number.');
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98765 43210' } });
    expect(says()).toBe('Choose whether you train here too.');
    fireEvent.click(screen.getByRole('radio', { name: /^No/ }));
    expect(says()).toBe('Tick the box above to agree.');
    fireEvent.click(within(screen.getByTestId('terms-tick')).getByRole('checkbox'));
    expect(says()).toBeNull();
    // In the business's own word.
    fireEvent.click(screen.getByText('Pilates studio'));
    fireEvent.change(screen.getByLabelText('City'), { target: { value: '' } });
    expect(says()).toBe('Type the city your Pilates studio is in.');
    expect(create.getAttribute('aria-describedby')).toBe('create-missing');
  });

  it('asks for the country, then the timezone, on a device that gives neither', async () => {
    onDeviceZone(undefined);
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Austin' } });
    expect(screen.getByText('Choose the country your gym is in.')).toBeTruthy();
    await chooseCountry('United States');
    expect(screen.getByText('Choose your time zone.')).toBeTruthy();
  });

  it('a browser with no list of time zones is told how one is written', () => {
    const list = vi.spyOn(Intl, 'supportedValuesOf').mockReturnValue([]);
    onDeviceZone(undefined);
    try {
      drawNew();
      expect(screen.getByLabelText('Time zone').getAttribute('placeholder')).toBeNull();
      fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
      fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Austin' } });
      fireEvent.click(screen.getByLabelText('Country'));
      fireEvent.click(screen.getByRole('option', { name: 'United States' }));
      expect(screen.getByText('Type your time zone, for example America/Chicago.')).toBeTruthy();
    } finally {
      list.mockRestore();
    }
  });

  it('the owner can choose another country, and that one is sent', async () => {
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Austin Barbell' } });
    // Typed while the box said India: not sent once it says somewhere else, where the server refuses one.
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98765 43210' } });
    await chooseCountry('United States');
    expect(screen.getByLabelText('Country').textContent).toBe('United States');
    // What they chose stays when the time zone is changed after it.
    pickZone('Time zone', 'Japan');
    expect(screen.getByLabelText('Country').textContent).toBe('United States');
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: null } });
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0]).toMatchObject({ country: 'US', timezone: 'Asia/Tokyo' });
    expect(orgService.createOrg.mock.calls[0][0]).not.toHaveProperty('billingMobile');
  });

  it.each([
    ['America/Chicago', 'United States'],
    ['Europe/Dublin', 'Ireland'],
    ['Asia/Tokyo', 'Japan'],
    ['Australia/Perth', 'Australia'],
  ])('on a device in %s it starts on %s, with no mobile number asked', (zone, name) => {
    onDeviceZone(zone);
    drawNew();
    expect(screen.getByLabelText('Country').textContent).toBe(name);
    expect(screen.queryByLabelText('Mobile number')).toBeNull();
  });

  it.each([['UTC'], ['Asia/Colombo'], ['Europe/Berlin'], [undefined]])('on a device that says %s it starts on none, and Create waits for one', async (zone) => {
    // A browser that hides its zone, or one in a country no business may be in: never a guess, since the country decides
    // the money the business pays in.
    onDeviceZone(zone);
    drawNew();
    expect(screen.getByLabelText('Country').textContent).toBe('Choose a country');
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    if (zone === undefined) {
      expect(screen.getByLabelText('Time zone').textContent).toBe('Choose a time zone');
      pickZone('Time zone', 'New York, United States');
    }
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).not.toHaveBeenCalled());
    await chooseUnitedStates();
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: null } });
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0].country).toBe('US');
  });

  it('asks a gym in India for the owner’s mobile, for payments only, and nobody else', async () => {
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Pune Fitness' } });
    await chooseCountry('United States');
    expect(screen.queryByLabelText('Mobile number')).toBeNull();

    await chooseCountry('India');
    // Its name is enough: no line under it (Kd, 2026-12-17).
    expect(screen.getByLabelText('Mobile number')).toBeTruthy();
    expect(screen.queryByText(/Razorpay uses it for messages/)).toBeNull();
    // Create waits for a real Indian mobile, and says what is wrong with one that is not.
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '020 2612 3456' } });
    expect(screen.getByTestId('mobile-check').textContent).toBe("This isn't a mobile number. Type your 10-digit mobile number, for example 98765 43210.");
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).not.toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '+91 98765-43210' } });
    expect(screen.queryByTestId('mobile-check')).toBeNull();
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } } });
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0]).toMatchObject({ country: 'IN', billingMobile: '+91 98765-43210' });
  });

  /** Kd, 2026-10-16 (ROADMAP 5f): Create opens the new gym's console; its Overview
   *  holds the plan prompt, the code and Start here that the old "is ready" screen showed. */
  it('opens the new gym’s console as soon as it is made', async () => {
    orgService.createOrg.mockResolvedValue({
      data: { org: { ...ORG }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } },
    });
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    await chooseUnitedStates();
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();

    // The new gym's whole console draws after Create: on GitHub's machines that has taken from
    // 1.7 s to past the 1 s wait's end, so it waits up to 5 s.
    expect(await screen.findByText('The console of the new gym', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByText(/is ready/)).toBeNull();
    expect(screen.queryByText('Go to your console')).toBeNull();
  });

  it("shows the server's own refusal rather than a rewrite of it", async () => {
    orgService.createOrg.mockRejectedValue(
      apiError(
        400,
        'country_unsupported',
        "We don't take businesses in that country. A business can be in India, the United States, Canada, the United Kingdom, Ireland, France, Spain, Australia or Japan.",
      ),
    );
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Sydney Iron' } });
    await chooseCountry('India');
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98765 43210' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
    expect(await screen.findByText(/take businesses in that country/i)).toBeTruthy();
  });

  it('sends one key with every press of Create, so a press sent again after a lost answer makes no second gym', async () => {
    orgService.createOrg.mockRejectedValueOnce(new Error('Network Error'));
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: null } });
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    await chooseUnitedStates();
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('Create').closest('button').disabled).toBe(false));
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(2));
    // Each press says which it is, so what the last one holds is what is kept, whichever arrives last (4c).
    expect(orgService.createOrg.mock.calls.map((c) => c[0].press)).toEqual([1, 2]);
    const [first, second] = orgService.createOrg.mock.calls.map((c) => c[0].createKey);
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(second).toBe(first);
  });

  it("Create waits for the tick, never ticked for them; a document's name opens it to read and never ticks; the business is made with the versions shown", async () => {
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: null } });
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Austin' } });
    await chooseUnitedStates();
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    const tick = screen.getByTestId('terms-tick');
    expect(tick.textContent).toBe("I agree to KWAZO's Business Terms and Data Processing Agreement for Iron House.");
    expect(within(tick).getByRole('checkbox').checked).toBe(false);
    expect(screen.getByText('Create').closest('button').disabled).toBe(true);
    fireEvent.click(screen.getByText('Create'));
    expect(orgService.createOrg).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();

    // Each name opens its document to read, over the form, which keeps what was typed.
    fireEvent.click(within(tick).getByRole('button', { name: 'Business Terms' }));
    const reading = screen.getByTestId('terms-tick-read');
    expect(within(screen.getByTestId('terms-text-businessTerms')).getByText("1. KWAZO's Commitments")).toBeTruthy();
    fireEvent.click(within(reading).getAllByRole('button', { name: 'Close' }).at(-1));
    fireEvent.click(within(tick).getByRole('button', { name: 'Data Processing Agreement' }));
    expect(within(screen.getByTestId('terms-text-dataAgreement')).getByText((text) => text.startsWith('This Data Processing Agreement ("DPA") forms part of the Business Terms'))).toBeTruthy();
    fireEvent.click(within(screen.getByTestId('terms-tick-read')).getAllByRole('button', { name: 'Close' }).at(-1));
    expect(within(tick).getByRole('checkbox').checked).toBe(false);
    expect(screen.getByLabelText('Gym name').value).toBe('Iron House');
    expect(screen.getByText('Create').closest('button').disabled).toBe(true);

    fireEvent.click(within(tick).getByRole('checkbox'));
    fireEvent.click(screen.getByText('Create'));
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0].agreed).toEqual(businessAgreedNow());
  });

  it('the tick names the business once it is typed, and the page’s own word before', async () => {
    drawNew();
    expect(screen.getByTestId('terms-tick').textContent).toBe("I agree to KWAZO's Business Terms and Data Processing Agreement for your gym.");
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: '  Iron House  ' } });
    expect(screen.getByTestId('terms-tick').textContent).toBe("I agree to KWAZO's Business Terms and Data Processing Agreement for Iron House.");
  });

  it("says so beside Create, with Reload the page, when KWAZO's documents changed while the page was open", async () => {
    orgService.createOrg.mockRejectedValue({ response: { status: 409, data: { error: 'business_terms_changed', message: BUSINESS_TERMS_CHANGED_MESSAGE } } });
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    await chooseUnitedStates();
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
    expect(await screen.findByText(BUSINESS_TERMS_CHANGED_MESSAGE)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy();
  });

  it('does not submit without a name', async () => {
    // T3 rule-4: this only ever exercised the button's `disabled` attribute —
    // deleting the `if (!canSubmit) return` guard left it GREEN (measured by the
    // reviewer). The guard is what holds when the form is submitted by any route
    // that is not a click on that button (Enter in a text field), so it is
    // submitted DIRECTLY here as well as clicked.
    drawNew();
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
    expect(orgService.createOrg).not.toHaveBeenCalled();

    const form = screen.getByText('Create').closest('form');
    fireEvent.submit(form);
    await waitFor(() => expect(orgService.createOrg).not.toHaveBeenCalled());
  });

  it('asks "Do you train here too?", picks nothing, and sends the answer (§10.4)', async () => {
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } } });
    drawNew();
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    await chooseUnitedStates();
    const group = screen.getByRole('radiogroup', { name: 'Do you train here too?' });
    const yes = within(group).getByRole('radio', { name: /^Yes, I train here too/ });
    const no = within(group).getByRole('radio', { name: /^No, I only manage it/ });
    expect(yes.getAttribute('aria-checked')).toBe('false');
    expect(no.getAttribute('aria-checked')).toBe('false');
    expect(yes.textContent).toContain("You get the member app on your phone. You count towards your plan's member limit.");
    expect(no.textContent).toContain('You get the console only. You can add yourself later from Members.');

    // Unanswered, Create sends nothing, by the button or by Enter.
    pressCreate();
    fireEvent.submit(screen.getByText('Create').closest('form'));
    await waitFor(() => expect(orgService.createOrg).not.toHaveBeenCalled());

    fireEvent.click(no);
    expect(no.getAttribute('aria-checked')).toBe('true');
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0].trainsHere).toBe(false);
  });

  it('sends a yes, and asks a CrossFit in its own words', async () => {
    orgService.createOrg.mockResolvedValue({ data: { org: { ...ORG }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } } });
    drawNew();
    fireEvent.click(screen.getByText('CrossFit'));
    const group = screen.getByRole('radiogroup', { name: 'Do you train here too?' });
    expect(within(group).getByRole('radio', { name: /^Yes, I train here too/ }).textContent).toContain("You count towards your plan's member limit.");
    expect(within(group).getByRole('radio', { name: /^No, I only manage it/ }).textContent).toContain('add yourself later from Members');
    fireEvent.click(screen.getByText('Gym'));
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    await chooseUnitedStates();
    fireEvent.click(screen.getByRole('radio', { name: /^Yes, I train here too/ }));
    pressCreate();
    await waitFor(() => expect(orgService.createOrg).toHaveBeenCalledTimes(1));
    expect(orgService.createOrg.mock.calls[0][0].trainsHere).toBe(true);
  });
});

// ── The gym ─────────────────────────────────────────────────────────────────

describe('The gym', () => {
  it("Details names the currency this business's own prices are in, never the one KWAZO is paid in (Kd, 2026-12-26)", async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, country: 'CA', currencyDisplay: 'USD' }], formerOrgs: [] } });
    drawOverview();
    const details = within(await screen.findByRole('region', { name: 'Details' }));
    expect(details.getByText('Currency').nextSibling.textContent).toBe('Canadian dollars ($)');
    // The place and its hours, never the code; Chicago's hours follow the season.
    expect(details.getByText('Time zone').nextSibling.textContent).toMatch(/^Chicago, United States · GMT-[56]$/);
  });

  it('shows the join code read back from the server, not remembered from creation', async () => {
    drawOverview();
    // Scoped to the HERO card: since the management panel landed the code also
    // appears in the list below, and an unscoped query would pass on either.
    // The whole console draws after Create: on GitHub's machines it has run past the 1 s wait.
    expect(within(await screen.findByTestId('join-code-card', {}, { timeout: 5000 })).getByText('K7QM2X')).toBeTruthy();
    expect(orgService.getCodes).toHaveBeenCalledWith(ORG.id);
    expect(screen.getByText(/Give this code to your members/i)).toBeTruthy();
  });

  it('says nobody has joined when only the owner’s own seat exists', async () => {
    drawOverview();
    // "1 member in the app (you)" since T3 L-5 — the count and the "nobody has joined"
    // line were both true and read as a contradiction, so the count says whose
    // the one membership is rather than either number changing.
    expect(await screen.findByText('1 member in the app (you)')).toBeTruthy();
    expect(screen.getByText(/Nobody has joined yet/i)).toBeTruthy();
  });

  it('drops that line the moment somebody has joined', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawOverview();
    expect(await screen.findByText('2 members in the app')).toBeTruthy();
    expect(screen.queryByText(/Nobody has joined yet/i)).toBeNull();
  });

  it('refuses to invite anyone with a code the server will turn away', async () => {
    orgService.getCodes.mockResolvedValue({
      data: { codes: [{ ...LIVE_CODE, paused: true }] },
    });
    drawOverview();
    expect(await screen.findByText(/This code is paused/i)).toBeTruthy();
    // The invitation is WITHHELD, not reworded — telling an owner to share a
    // code the join path refuses is a promise that is not true.
    expect(screen.queryByText(/Give this code to your members/i)).toBeNull();
  });

  it('shows an error with a retry instead of a gym with no code', async () => {
    orgService.getCodes.mockRejectedValue(offline());
    drawOverview();
    expect(await screen.findByText(/Couldn't reach the server/i)).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
    expect(screen.queryByText(/has no join code/i)).toBeNull();
  });

  it('says so plainly when the address is not a gym you run', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [MEMBER_ONLY_ORG] } });
    drawOverview();
    expect(await screen.findByText(/couldn't find a business you own or work for/i)).toBeTruthy();
  });

  it('offers no retry on a refusal that retrying can never fix (round 2 Low-4)', async () => {
    // The L-3 fix stopped one refused read taking the whole screen but left the
    // refused pane promising a retry. A role without the tick is a 403 until the
    // owner ticks it; a button saying otherwise is a small false thing on screen.
    orgService.getMembers.mockRejectedValue(
      apiError(403, 'forbidden', "Your role doesn't allow that."),
    );
    drawOverview();
    expect(await screen.findByText(/Your role doesn't allow that/i)).toBeTruthy();
    expect(screen.queryAllByText('Try again')).toHaveLength(0);
    // The half that works is still there — this must not become "hide it all".
    expect(within(screen.getByTestId('join-code-card')).getByText('K7QM2X')).toBeTruthy();
  });

  it('shows ONE error, not two, when both reads fail the same way (round 2 Low-4)', async () => {
    // The ordinary offline case. Splitting the reads turned one error card into
    // two identical ones with two Try again buttons — both true, still a worse
    // screen than the one it replaced.
    orgService.getCodes.mockRejectedValue(offline());
    orgService.getMembers.mockRejectedValue(offline());
    drawOverview();
    await screen.findByText(/Couldn't reach the server/i);
    expect(screen.getAllByText(/Couldn't reach the server/i)).toHaveLength(1);
    expect(screen.getAllByText('Try again')).toHaveLength(1);
  });

  it('does not tell a manager that the owner’s seat is theirs (round 2 Low-3)', async () => {
    // Reachable the day a staff-invite route lands. Verified through the SCREEN
    // rather than only the helper, because the screen is what passes the viewer.
    vi.resetModules();
    vi.doMock('../../context/AuthContext', () => ({
      useAuth: () => ({ user: { id: 'a-manager-not-the-owner' } }),
    }));
    const AsManager = (await import('./Overview')).default;
    drawAt('/console/iron-house', <AsManager />, '/console/:orgSlug');

    expect(await screen.findByText('1 member in the app')).toBeTruthy();
    expect(screen.queryByText('1 member in the app (you)')).toBeNull();
    vi.doUnmock('../../context/AuthContext');
    vi.resetModules();
  });

  it('keeps the half that works when only ONE of the two reads is refused (L-3)', async () => {
    // A role may hold Invite without the list (200 on codes, 403 on members).
    // Collapsed into one Promise.all, that trainer lost the whole screen.
    orgService.getMembers.mockRejectedValue(
      apiError(403, 'forbidden', "Your role doesn't allow that."),
    );
    drawOverview();

    expect(within(await screen.findByTestId('join-code-card')).getByText('K7QM2X')).toBeTruthy();
    expect(screen.getByText(/Give this code to your members/i)).toBeTruthy();
    expect(screen.getByText(/Your role doesn't allow that/i)).toBeTruthy();
  });

  it('shows the first LIVE code, not merely the oldest one (L-4)', async () => {
    // Oldest-first ordering makes `codes[0]` right today and wrong the moment
    // rotate lands — a rotated gym would keep handing out the retired code.
    orgService.getCodes.mockResolvedValue({
      data: {
        codes: [
          { ...LIVE_CODE, code: 'OLDPAU', paused: true },
          { ...LIVE_CODE, code: 'NEWLIV' },
        ],
      },
    });
    drawOverview();
    // THE CLAIM IS ABOUT THE HERO CARD, and it had to be re-scoped rather than
    // weakened when the management panel landed: the panel lists EVERY code, so
    // the old "OLDPAU is nowhere on screen" is no longer true and no longer the
    // point. What still matters — and is what a rotated gym depends on — is
    // that the code offered under "give this to your members" is the LIVE one.
    const hero = within(await screen.findByTestId('join-code-card'));
    expect(hero.getByText('NEWLIV')).toBeTruthy();
    expect(hero.queryByText('OLDPAU')).toBeNull();
    // The retired code is still VISIBLE to its owner, in the list below, with
    // its state on it — hiding a code an owner turned off would be its own
    // defect.
    expect(screen.getByText('OLDPAU')).toBeTruthy();
  });

  it('still shows a gym its ONLY code when that code is dead (L-4 fallback)', async () => {
    orgService.getCodes.mockResolvedValue({
      data: { codes: [{ ...LIVE_CODE, code: 'DEADXX', paused: true }] },
    });
    drawOverview();
    // Shown, with its state — "this gym has no join code" would be false.
    expect(within(await screen.findByTestId('join-code-card')).getByText('DEADXX')).toBeTruthy();
    expect(screen.getByText(/This code is paused/i)).toBeTruthy();
    expect(screen.queryByText(/has no join code/i)).toBeNull();
  });

  it('says whose the one membership is, so two true lines stop contradicting (L-5)', async () => {
    drawOverview();
    expect(await screen.findByText('1 member in the app (you)')).toBeTruthy();
    expect(screen.getByText(/Nobody has joined yet/i)).toBeTruthy();
  });

  it('prints proper words, not the database’s own (L-6)', async () => {
    drawOverview();
    expect(await screen.findByText(/Austin · Gym/)).toBeTruthy();
    expect(screen.getByText('Owner')).toBeTruthy();
    expect(screen.queryByText('owner')).toBeNull();
  });

  it('puts the number waiting where an owner cannot miss it', async () => {
    // :11385 — "the gym is reminded… a count the owner cannot miss". This is
    // the screen they land on; a queue only visible after you go looking is not
    // a reminder. The figure is the server's exact count over the whole queue.
    orgService.getApplications.mockResolvedValue(queue([waitingApplicant], 4, 'app-1'));
    drawOverview();
    expect(await screen.findByText(/4 people waiting/i)).toBeTruthy();
    // …and it OUTRANKS the empty-roster nudge: telling a gym with four people
    // waiting to go and share its code again is the wrong next step by a mile.
    expect(screen.queryByText(/Nobody has joined yet/i)).toBeNull();
  });

  it('says nothing about waiting when the count cannot be read', async () => {
    // A trainer (403) or a blipped request. Absent is honest; "nobody is
    // waiting" would be a claim nothing supports, and the Members screen makes
    // its own case when they open it.
    orgService.getApplications.mockRejectedValue(
      apiError(403, 'forbidden', "Your role doesn't allow that."),
    );
    drawOverview();
    expect(await screen.findByText('1 member in the app (you)')).toBeTruthy();
    expect(screen.queryByText(/people waiting/i)).toBeNull();
    expect(screen.queryByText(/person waiting/i)).toBeNull();
  });

  it('a reply this screen cannot read is a FAILURE, never "not your gym" (L-7)', async () => {
    // A 200 whose body is missing `orgs` used to become an empty list, then
    // `notFound`, then "we couldn't find a gym you run at this address" — a
    // confident false statement built out of a malformed success.
    const contract = Object.assign(new Error('bad shape'), { isContractError: true });
    orgService.getMine.mockRejectedValue(contract);
    drawOverview();
    expect(await screen.findByText(/couldn't read/i)).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
    expect(screen.queryByText(/couldn't find a business you own or work for/i)).toBeNull();
    // And it must not be reported as a network problem — the server answered.
    expect(screen.queryByText(/Check your connection/i)).toBeNull();
  });

  // ── MANAGING CODES ────────────────────────────────────────────────────────
  //
  // THESE ARE REACHABILITY TESTS FIRST. Round 1 of the join-door review found
  // that nothing asserted any of that card's components was reachable at all —
  // deleting the route left 857 tests green while the feature vanished. So each
  // of the three controls is driven THROUGH the Overview screen, not by
  // rendering the panel directly, and each asserts the call the server would
  // actually receive.

  it('offers the code controls on the screen an owner lands on', async () => {
    drawOverview();
    // `findAllByText` on purpose: the code is deliberately in TWO places — the
    // hero card to hand out, and the row below it to manage.
    expect(await screen.findAllByText('K7QM2X')).toHaveLength(2);
    expect(screen.getByText('Join codes')).toBeTruthy();
    expect(screen.getByText('Switch off')).toBeTruthy();
    expect(screen.getByText('New code')).toBeTruthy();
    expect(screen.getByText('Replace')).toBeTruthy();
  });

  it('switches a code off, sending ONLY the pause — not the limits it never showed', async () => {
    drawOverview();
    fireEvent.click(await screen.findByText('Switch off'));
    await waitFor(() => {
      expect(orgService.updateCode).toHaveBeenCalledWith(ORG.id, 'K7QM2X', { paused: true });
    });
    // THE ASSERTION WITH TEETH is the exact body: a patch carrying
    // `expiresAt: null` here would silently clear an end date the owner set on
    // another screen and was never shown on this control.
    expect(orgService.updateCode.mock.calls[0][2]).toEqual({ paused: true });
  });

  it('switches a paused code back ON — the control says what it will do', async () => {
    orgService.getCodes.mockResolvedValue({
      data: { codes: [{ ...LIVE_CODE, paused: true }] },
    });
    drawOverview();
    // The button is "Switch on" and NOT "Switch off": a paused code offering
    // "Switch off" is the screen describing the opposite of what it does.
    fireEvent.click(await screen.findByText('Switch on'));
    await waitFor(() => {
      expect(orgService.updateCode).toHaveBeenCalledWith(ORG.id, 'K7QM2X', { paused: false });
    });
  });

  it('asks before replacing a code, and says who is affected', async () => {
    drawOverview();
    fireEvent.click(await screen.findByText('Replace'));
    // Nothing has happened yet — the first tap opens a question.
    expect(orgService.rotateCode).not.toHaveBeenCalled();
    // And the question states BOTH halves, because the second is the one an
    // owner is afraid of.
    expect(screen.getByText(/this one stops working/i)).toBeTruthy();
    expect(screen.getByText(/already joined stay members/i)).toBeTruthy();

    fireEvent.click(screen.getByText('Keep it'));
    expect(orgService.rotateCode).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Replace'));
    fireEvent.click(screen.getByText('Replace it'));
    await waitFor(() => {
      expect(orgService.rotateCode).toHaveBeenCalledWith(ORG.id, 'K7QM2X');
    });
  });

  // ── THE LIMITS EDITOR (T3 L-1: this control was reached by NO test, which a
  //    reviewer proved by deleting `expiresAt` from its save and watching 101
  //    tests stay green — C26's data-loss class on the other control) ────────

  it('sends BOTH fields from the Limits editor, so clearing the date clears it', async () => {
    orgService.getCodes.mockResolvedValue({
      data: {
        codes: [{ ...LIVE_CODE, expiresAt: '2099-12-31T18:29:59.000Z', maxUses: 5, joined: 1 }],
      },
    });
    drawOverview();
    fireEvent.click(await screen.findByText('Limits'));

    // Seeded from the row, not blank — a blank form would read as "no limits"
    // and become that on save.
    expect(screen.getByLabelText(/Maximum people/i).value).toBe('5');
    expect(screen.getByLabelText(/Stop working after/i).value).not.toBe('');

    fireEvent.click(screen.getByText('Clear the end date'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => {
      expect(orgService.updateCode).toHaveBeenCalled();
    });
    // BOTH keys. Dropping either one silently discards a restriction this
    // editor displayed — the exact defect the reviewer measured.
    expect(orgService.updateCode.mock.calls[0][2]).toEqual({ expiresAt: null, maxUses: 5 });
  });

  it('keeps the editor open and the typing when the server refuses (T3 L-7)', async () => {
    orgService.getCodes.mockResolvedValue({
      data: { codes: [{ ...LIVE_CODE, maxUses: 5, joined: 3 }] },
    });
    orgService.updateCode.mockRejectedValue(
      apiError(409, 'max_uses_below_uses', '3 people are in through this code, so the limit can’t be lower than that.'),
    );
    drawOverview();
    fireEvent.click(await screen.findByText('Limits'));
    fireEvent.click(screen.getByLabelText('One fewer'));
    fireEvent.click(screen.getByText('Save'));

    expect(await screen.findByText(/3 people are in through this code/i)).toBeTruthy();
    // Still open, still holding what the owner set — closing on a refusal threw
    // the edit away and made them re-open the form to see what it had been.
    expect(screen.getByLabelText(/Maximum people/i).value).toBe('4');
    expect(screen.getByText('Save')).toBeTruthy();
  });

  it('does not resend an expired code’s old date the owner never touched (T3 L-10)', async () => {
    orgService.getCodes.mockResolvedValue({
      data: {
        codes: [{ ...LIVE_CODE, expiresAt: '2020-01-01T00:00:00.000Z', maxUses: null, joined: 0 }],
      },
    });
    drawOverview();
    fireEvent.click(await screen.findByText('Limits'));
    fireEvent.click(screen.getByLabelText('One more'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => {
      expect(orgService.updateCode).toHaveBeenCalled();
    });
    // The server refuses a past expiry, correctly. Sending one back untouched
    // would refuse the owner's LIMIT change over a date they never went near.
    expect(orgService.updateCode.mock.calls[0][2]).toEqual({ maxUses: 1 });
  });

  it('sends a new date the owner picked for a code that has ended', async () => {
    orgService.getCodes.mockResolvedValue({
      data: {
        codes: [{ ...LIVE_CODE, expiresAt: '2020-01-01T00:00:00.000Z', maxUses: null, joined: 0 }],
      },
    });
    drawOverview();
    fireEvent.click(await screen.findByText('Limits'));
    // The calendar opens on a month where a day can be picked, not on January 2020.
    const chosen = pickLastOpenDay();
    expect(chosen >= new Date().toISOString().slice(0, 7)).toBe(true);
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => {
      expect(orgService.updateCode).toHaveBeenCalled();
    });
    expect(new Date(orgService.updateCode.mock.calls[0][2].expiresAt).getDate()).toBe(Number(chosen.slice(8, 10)));
  });

  it('sends an untouched end date that has not passed: only a PAST untouched date is left out (T3 L-10)', async () => {
    orgService.getCodes.mockResolvedValue({
      data: {
        codes: [{ ...LIVE_CODE, expiresAt: '2099-06-15T12:00:00.000Z', maxUses: null, joined: 0 }],
      },
    });
    drawOverview();
    fireEvent.click(await screen.findByText('Limits'));
    fireEvent.click(screen.getByLabelText('One more'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => {
      expect(orgService.updateCode).toHaveBeenCalled();
    });
    // Widening the exemption to "any untouched date" would drop it here.
    const sent = orgService.updateCode.mock.calls[0][2];
    expect(Object.keys(sent).sort()).toEqual(['expiresAt', 'maxUses']);
    expect(new Date(sent.expiresAt).getFullYear()).toBe(2099);
  });

  it('offers Remove only on a code that cannot let anybody in', async () => {
    drawOverview();
    // A WORKING code has no Remove button — the server refuses that with a 409
    // and the console must not draw a control it knows will be refused (R3.3).
    await screen.findByText('Switch off');
    expect(screen.queryByText('Remove')).toBeNull();
  });

  it('asks before removing a code, and says what survives', async () => {
    orgService.getCodes.mockResolvedValue({
      data: { codes: [{ ...LIVE_CODE, paused: true }] },
    });
    drawOverview();
    fireEvent.click(await screen.findByText('Remove'));
    // The first tap opens a question, like Replace — the row vanishing is not
    // undone by tapping again.
    expect(orgService.removeCode).not.toHaveBeenCalled();
    // And the question answers the fear: an owner tidying a list must not
    // wonder whether they have just deleted their members.
    expect(screen.getByText(/stays a member/i)).toBeTruthy();

    fireEvent.click(screen.getByText('Keep it'));
    expect(orgService.removeCode).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Remove'));
    fireEvent.click(screen.getByText('Remove it'));
    await waitFor(() => {
      expect(orgService.removeCode).toHaveBeenCalledWith(ORG.id, 'K7QM2X');
    });
    // The list is re-read rather than patched locally — same rule as every
    // other change in this panel.
    await waitFor(() => {
      expect(orgService.getCodes).toHaveBeenCalledTimes(2);
    });
  });

  it('shows the server’s own words when a removal is refused', async () => {
    orgService.getCodes.mockResolvedValue({
      data: { codes: [{ ...LIVE_CODE, paused: true }] },
    });
    orgService.removeCode.mockRejectedValue(
      apiError(
        409,
        'code_still_usable',
        'This code still works, so it can’t be taken off the list. Switch it off first.',
      ),
    );
    drawOverview();
    fireEvent.click(await screen.findByText('Remove'));
    fireEvent.click(screen.getByText('Remove it'));
    expect(await screen.findByText(/still works, so it can’t be taken off/i)).toBeTruthy();
  });

  it('makes a new code with no restrictions when neither box is filled', async () => {
    drawOverview();
    fireEvent.click(await screen.findByText('New code'));
    fireEvent.click(screen.getByText('Make the code'));
    await waitFor(() => {
      expect(orgService.createCode).toHaveBeenCalledWith(ORG.id, {
        expiresAt: null,
        maxUses: null,
      });
    });
  });

  it('sends the END of the chosen day, so a code works THROUGH that date', async () => {
    drawOverview();
    fireEvent.click(await screen.findByText('New code'));
    const chosen = pickLastOpenDay();
    fireEvent.click(screen.getByText('Make the code'));
    await waitFor(() => {
      expect(orgService.createCode).toHaveBeenCalled();
    });
    const sent = orgService.createCode.mock.calls[0][1].expiresAt;
    const at = new Date(sent);
    // Local parts, because that is the promise: the owner's own day, late in
    // the evening. A UTC-midnight implementation would kill it a day early.
    expect(at.getFullYear()).toBe(Number(chosen.slice(0, 4)));
    expect(at.getMonth() + 1).toBe(Number(chosen.slice(5, 7)));
    expect(at.getDate()).toBe(Number(chosen.slice(8, 10)));
    expect(at.getHours()).toBe(23);
  });

  it('sets the limit with taps only — no hand typing (Kd, 2026-08-21)', async () => {
    drawOverview();
    fireEvent.click(await screen.findByText('New code'));
    const box = screen.getByLabelText(/Maximum people/i);
    // It starts at "no limit" and cannot be typed into: the browser will not
    // send keystrokes to a readonly field, which is what makes a fat-fingered
    // 500 impossible rather than merely unlikely.
    expect(box.value).toBe('');
    expect(box.readOnly).toBe(true);

    fireEvent.click(screen.getByLabelText('One more'));
    expect(box.value).toBe('1');
    fireEvent.click(screen.getByLabelText('One more'));
    expect(box.value).toBe('2');
    fireEvent.click(screen.getByLabelText('One fewer'));
    expect(box.value).toBe('1');
    // …and stepping below 1 is how the limit comes OFF again.
    fireEvent.click(screen.getByLabelText('One fewer'));
    expect(box.value).toBe('');

    fireEvent.click(screen.getByLabelText('One more'));
    fireEvent.click(screen.getByText('Make the code'));
    await waitFor(() => {
      expect(orgService.createCode).toHaveBeenCalled();
    });
    expect(orgService.createCode.mock.calls[0][1].maxUses).toBe(1);
  });

  it('takes no typing in the date box, which is how 19-07 became 19-09 (Kd, 2026-08-21)', async () => {
    drawOverview();
    fireEvent.click(await screen.findByText('New code'));
    // A typed date can land digits in the wrong part and leave a valid date
    // nobody chose. The end date is a button that opens the console's own
    // calendar, so every value is one the owner saw before choosing it, and no
    // day before today can be chosen.
    const field = screen.getByLabelText(/Stop working after/i);
    expect(field.tagName).toBe('BUTTON');
    expect(screen.queryByRole('textbox', { name: /Stop working after/i })).toBeNull();
    fireEvent.click(field);
    const days = within(field.parentElement)
      .getAllByRole('button')
      .filter((b) => b.hasAttribute('aria-pressed'));
    const today = new Date().getDate();
    if (today > 1) expect(days.find((b) => b.textContent === String(today - 1)).disabled).toBe(true);
    expect(days.find((b) => b.textContent === String(today)).disabled).toBe(false);
    // Every day of an earlier month is out of reach, on the 1st too: the calendar cannot go back.
    expect(within(field.parentElement).getByRole('button', { name: 'Previous month' }).disabled).toBe(true);
  });

  it('shows the server’s own words when a change is refused', async () => {
    orgService.updateCode.mockRejectedValue(
      apiError(
        409,
        'max_uses_below_uses',
        '2 people have already joined with this code, so the limit can’t be lower than that.',
      ),
    );
    drawOverview();
    fireEvent.click(await screen.findByText('Switch off'));
    // The SERVER's sentence, not a re-worded guess — the two drifting apart is
    // how a screen ends up explaining a refusal that did not happen.
    expect(await screen.findByText(/2 people have already joined/i)).toBeTruthy();
  });

  it('re-reads the codes after a change instead of editing its own copy', async () => {
    drawOverview();
    await screen.findAllByText('K7QM2X');
    expect(orgService.getCodes).toHaveBeenCalledTimes(1);
    // The server answers with a DIFFERENT state than the screen would have
    // guessed, which is the whole point: the list is the server's answer.
    orgService.getCodes.mockResolvedValue({
      data: { codes: [{ ...LIVE_CODE, paused: true }] },
    });
    fireEvent.click(screen.getByText('Switch off'));
    expect(await screen.findByText('Switch on')).toBeTruthy();
    expect(orgService.getCodes).toHaveBeenCalledTimes(2);
    // …and the re-read does NOT drag the rest of the screen through a reload.
    expect(orgService.getMembers).toHaveBeenCalledTimes(1);
    expect(orgService.getApplications).toHaveBeenCalledTimes(1);
  });

  it('gives a TRAINER the code but none of the controls (§2.2’s two rows)', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer' }] } });
    drawOverview();
    // Invite is granted to all three roles, so the code itself stays.
    expect(await screen.findByText('K7QM2X')).toBeTruthy();
    // Management is owner+manager, and the server refuses a trainer with a 403.
    // Drawing these would offer a person a control they will be told off for.
    expect(screen.queryByText('Join codes')).toBeNull();
    expect(screen.queryByText('Switch off')).toBeNull();
    expect(screen.queryByText('New code')).toBeNull();
    expect(screen.queryByText('Replace')).toBeNull();
  });

  /** T3 ROUND 1 C/H-1, THE WIDENING HALF. The test above pins the DEFAULT
   *  trainer — no tick, no controls — and it stayed green while this was broken,
   *  because it asks what a trainer WITHOUT the power sees. Since the ticks card
   *  an owner can GIVE a trainer `codes.manage`; the server then allows every
   *  code route (`service.ts` gates them on the privilege, not the role), and
   *  this screen drew nothing, so the tick bought a power with no way to use it.
   *
   *  The pair is the point: same role, same screen, the TICK is the only
   *  difference. Without the pair, "show the controls" passes by showing them to
   *  everybody, which is the defect in the opposite direction (:11429 rule 4). */
  it('WIDENING: a TRAINER given `codes.manage` gets the code controls', async () => {
    orgService.getMine.mockResolvedValue({
      data: {
        orgs: [
          {
            ...ORG,
            staffRole: 'trainer',
            privileges: ['members.read', 'codes.invite', 'codes.manage'],
          },
        ],
      },
    });
    drawOverview();

    // SCOPED to the hero card, not relaxed to `getAllByText`. Once the panel
    // draws, the code is on screen TWICE by design (:13920 — one to hand out,
    // one to manage), and `getAllByText` would let the hero's own claim quietly
    // disappear. The duplication IS the fix working.
    expect(within(await screen.findByTestId('join-code-card')).getByText('K7QM2X')).toBeTruthy();
    expect(screen.getByText('New code')).toBeTruthy();
    expect(screen.getByText('Switch off')).toBeTruthy();
    expect(screen.getByText('Replace')).toBeTruthy();
  });

  it('NEGATIVE CONTROL: a TRAINER without `codes.manage` still gets none of them', async () => {
    orgService.getMine.mockResolvedValue({
      data: {
        orgs: [{ ...ORG, staffRole: 'trainer', privileges: ['members.read', 'codes.invite'] }],
      },
    });
    drawOverview();

    expect(await screen.findByText('K7QM2X')).toBeTruthy();
    expect(screen.queryByText('New code')).toBeNull();
    expect(screen.queryByText('Switch off')).toBeNull();
    expect(screen.queryByText('Replace')).toBeNull();
  });

  /** THE DEPLOY WINDOW (:12660's reason, and why `privileges` is optional here).
   *  An API too old to send the field must leave this screen exactly as it was
   *  before the ticks existed — the ROLE's own defaults — never "no powers",
   *  which would strip a real manager's controls the moment the web deployed
   *  first. */
  it('an org carrying NO privileges field falls back to the role, not to nothing', async () => {
    // Built by omission rather than by deleting a key, so the fixture cannot
    // drift into carrying `privileges: undefined`, which is a different input.
    const noField = { ...ORG, staffRole: 'manager' };
    expect('privileges' in noField).toBe(false);
    orgService.getMine.mockResolvedValue({ data: { orgs: [noField] } });
    drawOverview();

    expect(await screen.findByText('New code')).toBeTruthy();
  });

  it('says a code is switched off in words, not just with a chip', async () => {
    orgService.getCodes.mockResolvedValue({
      data: { codes: [{ ...LIVE_CODE, paused: true }] },
    });
    drawOverview();
    expect(await screen.findByText(/until you switch it back on/i)).toBeTruthy();
  });

  it('draws no code controls over a list it could not read', async () => {
    orgService.getCodes.mockRejectedValue(offline());
    drawOverview();
    expect(await screen.findByText(/Check your connection/i)).toBeTruthy();
    // A "New code" button over an unread list would offer a second code to a
    // gym that may already be at its limit — and there is no code on screen for
    // the other controls to act on.
    expect(screen.queryByText('New code')).toBeNull();
    expect(screen.queryByText('Join codes')).toBeNull();
  });
});

// ── Members ─────────────────────────────────────────────────────────────────

describe('Members', () => {
  it('shows a member’s four facts AND NOTHING ELSE (Part 3 §2.4)', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();

    expect(await screen.findByText('Rita Sen')).toBeTruthy();
    expect(screen.getByText('Owner')).toBeTruthy(); // the owner's seat, tagged as the owner (4a-ii)
    // Opened, her panel says how she came in, and nothing more about her.
    const panel = await openInApp('Rita Sen');
    expect(panel.getByText(/Morning Batch/)).toBeTruthy();

    // The boundary itself, with the row AND the panel on screen. The fixture carries an email address, a body weight,
    // a workout count and a form score — none of which the endpoint returns and
    // none of which a gym may ever see. If a later edit renders the member
    // object rather than its four allowed fields, these appear.
    const text = document.body.textContent;
    expect(text).not.toContain('rita-private@example.com');
    expect(text).not.toContain('61.5');
    expect(text).not.toContain('9137');
    expect(text).not.toContain('87.3');
  });

  it('says nobody has joined only when the roster really is empty', async () => {
    orgService.getMembers.mockResolvedValue(page([]));
    drawMembers();
    expect(await screen.findByText(/Nobody has joined yet/i)).toBeTruthy();
  });

  it('NEVER says the roster is empty when the read failed', async () => {
    orgService.getMembers.mockRejectedValue(offline());
    drawMembers();
    expect(await screen.findByText(/Couldn't reach the server/i)).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
    expect(screen.queryByText(/Nobody has joined yet/i)).toBeNull();
  });

  it("tells somebody without the tick what the server told them, not that the gym is empty", async () => {
    orgService.getMembers.mockRejectedValue(
      apiError(403, 'forbidden', "Your role doesn't allow that."),
    );
    drawMembers();
    expect(await screen.findByText(/Your role doesn't allow that/i)).toBeTruthy();
    expect(screen.queryByText(/Nobody has joined yet/i)).toBeNull();
  });

  it('walks the next page and APPENDS it', async () => {
    orgService.getMembers
      .mockResolvedValueOnce(page([ownerSeat], '2026-08-18T09:00:00.000Z|u1'))
      .mockResolvedValueOnce(page([joinedMemberWithForbiddenExtras]));
    drawMembers();

    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    // Truncated, so the count is a bound rather than a number.
    expect(screen.getByText(/1\+ members/)).toBeTruthy();

    fireEvent.click(screen.getByText('Load more'));
    expect(await screen.findByText('Rita Sen')).toBeTruthy();
    // The first page is still on screen — a second page replacing the first is
    // a cursor walk that loses rows.
    expect(screen.getByText('Kd Owner')).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/2 members/)).toBeTruthy());
    expect(screen.queryByText('Load more')).toBeNull();
  });

  it('keeps the rows already on screen when the NEXT page fails', async () => {
    orgService.getMembers
      .mockResolvedValueOnce(page([ownerSeat], '2026-08-18T09:00:00.000Z|u1'))
      .mockRejectedValueOnce(offline());
    drawMembers();

    fireEvent.click(await screen.findByText('Load more'));
    expect(await screen.findByText(/Couldn't reach the server/i)).toBeTruthy();
    expect(screen.getByText('Kd Owner')).toBeTruthy();
  });

  // **NO CHEER CONTROL ON THE ROSTER, EVER, AND IT IS A BUILD CONSTRAINT THE
  // SERVER HALF'S REVIEW WROTE FOR THIS SCREEN** (`:34666` §4).
  //
  // The cheer's write door and the "on a roll" panel agree on their population:
  // both exclude COMPLIMENTARY members. **The roster does not** — it draws a
  // comped member with an orange *Complimentary* badge (`:15093`), which is
  // exactly what `ownerSeat` is. So a Cheer button here would answer *"That
  // person isn't a member of this gym."* about somebody the owner is looking
  // at, badge and all — :5807 on a screen.
  //
  // The one-sentence 404 is `:34240` §6's deliberate choice ("never a sentence
  // naming whether the person exists"), so **a control here needs that refusal
  // RE-RULED first**. This test is what makes that a decision rather than an
  // omission somebody quietly fills in.
  it('offers no way to cheer from the roster, where a comped member would be refused', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();

    // POSITIVE CONTROL, and it is the whole reason the absence below means
    // anything (:28976): the roster IS drawn, and the row that would produce
    // the false refusal — the complimentary seat with its badge — is on screen.
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    expect(screen.getByText('Owner')).toBeTruthy();

    expect(screen.queryByText(/cheer/i)).toBeNull();
    expect(screen.queryByLabelText(/cheer/i)).toBeNull();
    expect(screen.queryByTitle(/keep it going/i)).toBeNull();
  });

  // The name on the gym's list sits beside the name somebody gave the app; the email is the
  // link, and names are never compared (RULINGS 2026-09-28; before, 3b-ii-b asked "Check
  // this is them" where they differed).
  it("shows the name on the gym's list beside the one somebody gave the app, and marks nothing for a different name", async () => {
    const daniel = { ...joinedMemberWithForbiddenExtras, userId: 'u5', displayName: 'du', onList: { name: 'Daniel Wu' } };
    const jose = { ...joinedMemberWithForbiddenExtras, userId: 'u6', displayName: 'Jose Alvarez', onList: { name: 'José Álvarez' } };
    orgService.getMembers.mockResolvedValue(page([ownerSeat, daniel, jose]));
    drawMembers();

    expect(await screen.findByText('du')).toBeTruthy();
    expect(screen.queryByText(/Check this is them/)).toBeNull();
    let panel = await openInApp('du');
    expect(panel.getByText('On your list as Daniel Wu')).toBeTruthy();
    expect(panel.queryByText(/Check this is them/)).toBeNull();
    fireEvent.click(panel.getByRole('button', { name: 'Close' }));
    panel = await openInApp('Jose Alvarez');
    expect(panel.getByText('On your list as José Álvarez')).toBeTruthy();
  });

  // ROADMAP 3a-vi-b: an app member the gym's list does not hold looks different, says
  // why, and can be put back; somebody on it looks as before.
  it("marks a member who is not on the list, says why and who else holds the address, and puts them back", async () => {
    const priya = {
      ...joinedMemberWithForbiddenExtras,
      userId: 'u7',
      displayName: 'Priya Shah',
      offList: { reason: 'taken_off', at: '2026-09-25T09:00:00.000Z', sameEmailName: 'Arjun Shah' },
    };
    const newcomer = { ...joinedMemberWithForbiddenExtras, userId: 'u8', displayName: 'Nia Cole', offList: { reason: 'never_listed', at: null, sameEmailName: null } };
    const emma = { ...joinedMemberWithForbiddenExtras, userId: 'u9', displayName: 'Emma Clarke', onList: { name: 'Emma Clarke' } };
    orgService.getMembers.mockResolvedValue(page([ownerSeat, priya, newcomer, emma]));
    orgService.putMemberOnList.mockResolvedValue({ data: {} });
    drawMembers();

    expect(await screen.findByText('Priya Shah')).toBeTruthy();
    const marked = screen.getAllByTestId('member-off-list');
    expect(marked).toHaveLength(2);
    // Emma is on the list: no mark on her row.
    expect(marked.some((row) => within(row).queryByText('Emma Clarke') !== null)).toBe(false);
    // Nia's panel: why, and Add to your list.
    let panel = await openInApp('Nia Cole');
    expect(panel.getByText('Not on your list · not on any list you have imported')).toBeTruthy();
    expect(panel.queryByText(/taken off/)).toBeNull();
    expect(panel.getByRole('button', { name: 'Add to your list' })).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Close' }));
    // Priya's panel: why, who else holds the address, and Put back on your list.
    panel = await openInApp('Priya Shah');
    expect(panel.getByText(/^Not on your list · taken off /)).toBeTruthy();
    expect(panel.getByText('Arjun Shah on your list has the same email')).toBeTruthy();

    fireEvent.click(panel.getByRole('button', { name: 'Put back on your list' }));
    await waitFor(() => expect(orgService.putMemberOnList).toHaveBeenCalledWith(ORG.id, 'u7'));
    await waitFor(() => expect(orgService.getMembers.mock.calls.length).toBeGreaterThan(1));
  });

  it("says 'Check these' when somebody needs checking, from the list's own App counts", async () => {
    orgService.getMemberList.mockResolvedValue({
      data: {
        list: {
          hasList: true,
          version: 1,
          lastConfirmedAt: null,
          counts: { entries: 3, inApp: 0, canBeInvited: 3, noEmail: 0, former: 0 },
          statuses: [],
          membershipTypes: [],
          paymentStatuses: [],
          fields: [],
          appWords: [
            { word: 'invited', count: 2 },
            { word: 'needs_check', count: 1 },
          ],
        },
      },
    });
    drawListTab();
    const box = await screen.findByTestId('check-these');
    expect(box.textContent).toBe('1 needs attention');
    // The old box read its own endpoint; the list's counts say it now.
    expect(orgService.getNotMe).not.toHaveBeenCalled();
  });

  it("draws no 'Check these' when nothing needs checking, and a trainer, who may not see the list, never asks for it", async () => {
    drawListTab();
    expect(await screen.findByTestId('member-list-panel')).toBeTruthy();
    await waitFor(() => expect(orgService.getMemberList).toHaveBeenCalled());
    expect(screen.queryByTestId('check-these')).toBeNull();

    cleanup();
    resetConsoleOrgs();
    vi.clearAllMocks();
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer' }] } });
    orgService.getMembers.mockResolvedValue(page([ownerSeat]));
    orgService.getApplications.mockResolvedValue(queue([]));
    drawMembers();
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    expect(orgService.getMemberList).not.toHaveBeenCalled();
    expect(screen.queryByTestId('check-these')).toBeNull();
  });
});

// ── Waiting to join ─────────────────────────────────────────────────────────

describe('Members: the two tabs (5b-i)', () => {
  const listPage = { data: { page: { total: 1, entries: [{ entryId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', fullName: 'Lena List', email: 'lena@members.example', phone: null, memberNumber: null, status: 'Active', membershipType: null, joinedOn: null, endsOn: null, endsOnKind: null, paymentStatus: null, dateOfBirth: null, formerAt: null, source: 'upload', inApp: false, invitation: null, app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Not invited yet', lineTone: 'plain' } }], cursor: null } } };
  const listView = { data: { list: { hasList: true, version: 1, lastConfirmedAt: null, counts: { entries: 1, inApp: 0, canBeInvited: 1, noEmail: 0, former: 0 }, statuses: [], membershipTypes: [], paymentStatuses: [], fields: [], appWords: [] } } };

  it("opens on the gym's own list for staff who may see it, and the roster is one tap away", async () => {
    orgService.getMemberList.mockResolvedValue(listView);
    orgService.getMemberListEntries.mockResolvedValue(listPage);
    orgService.getNotMe.mockResolvedValue({ data: { items: [] } });
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawAt('/console/iron-house/members', <Members />, '/console/:orgSlug/members');

    expect(await screen.findByText('Lena List')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Your list' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByText('Rita Sen')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'In the app' }));
    expect(await screen.findByText('Rita Sen')).toBeTruthy();
    expect(screen.queryByText('Lena List')).toBeNull();
  });

  it("puts Import and Add member in the page's header, and from the roster tab each opens its box on the list", async () => {
    orgService.getMemberList.mockResolvedValue(listView);
    orgService.getMemberListEntries.mockResolvedValue(listPage);
    drawAt('/console/iron-house/members?view=app', <Members />, '/console/:orgSlug/members');
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByTestId('member-import')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Your list' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));
    expect(await screen.findByRole('dialog', { name: 'Add member' })).toBeTruthy();
  });

  it('Import and the tabs change only the tab in the address: the light look a click-through opened stays light (5b-v-d-ii)', async () => {
    orgService.getMemberList.mockResolvedValue(listView);
    orgService.getMemberListEntries.mockResolvedValue(listPage);
    orgService.getNotMe.mockResolvedValue({ data: { items: [] } });
    orgService.getMembers.mockResolvedValue(page([ownerSeat]));
    const { container } = drawShellAround(<Members />, '/console/iron-house/members?view=app&look=light', '/console/:orgSlug/members');
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    const look = () => container.querySelector('.c-console').className;
    expect(look()).toContain('t-light');
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByTestId('member-import')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Your list' }).getAttribute('aria-selected')).toBe('true');
    expect(look()).toContain('t-light');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('tab', { name: 'In the app' }));
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    expect(look()).toContain('t-light');
  });

  it("greys the header's Import and Add member on a gym whose plan has lapsed, and a trainer gets neither", async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, consoleReadOnly: true }] } });
    drawAt('/console/iron-house/members', <Members />, '/console/:orgSlug/members');
    expect((await screen.findByRole('button', { name: 'Import' })).disabled).toBe(true);
    // The header's, and the empty list's own.
    const adds = await screen.findAllByRole('button', { name: 'Add member' });
    expect(adds).toHaveLength(2);
    for (const add of adds) expect(add.disabled).toBe(true);

    cleanup();
    resetConsoleOrgs();
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer', privileges: ['members.read'] }] } });
    drawAt('/console/iron-house/members', <Members />, '/console/:orgSlug/members');
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add member' })).toBeNull();
  });

  it('L2: shows the people waiting to join above both tabs, so the list tab opening first never hides them', async () => {
    orgService.getApplications.mockResolvedValue(queue([waitingApplicant]));
    drawAt('/console/iron-house/members', <Members />, '/console/:orgSlug/members');
    expect(await screen.findByText('Anil Bora')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Your list' }).getAttribute('aria-selected')).toBe('true');
  });
  it('shows a trainer, who may not see the list, the roster and no tabs', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer', privileges: ['members.read'] }] } });
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawAt('/console/iron-house/members', <Members />, '/console/:orgSlug/members');

    expect(await screen.findByText('Rita Sen')).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(orgService.getMemberList).not.toHaveBeenCalled();
    expect(orgService.getMemberListEntries).not.toHaveBeenCalled();
  });
});

describe('Waiting to join', () => {
  it("shows an applicant's four facts AND NOTHING ELSE (Part 3 §2.4)", async () => {
    orgService.getApplications.mockResolvedValue(queue([waitingApplicant]));
    orgService.getMembers.mockResolvedValue(page([]));
    drawMembers();

    expect(await screen.findByText('Anil Bora')).toBeTruthy();
    // **THE CODE'S LABEL IS GONE FROM THIS ROW BY KD'S RULING (2026-08-21)** —
    // he asked during the clock smoke why every row said "Front Desk", and then
    // ruled names off join codes entirely, which settles it: every code now
    // carries the same default label, so the field cannot distinguish anything.
    // The assertion is INVERTED rather than deleted, because "§2.4's four facts
    // and nothing else" is still this test's subject and the allowed set just
    // got smaller by one.
    expect(screen.queryByText(/Front Desk/)).toBeNull();

    // §2.4 governs an applicant exactly as it governs a member — and a person
    // who is only WAITING is even less the gym's business. The fixture carries
    // an email and a body weight; rendering the object rather than its allowed
    // fields is what would put them here.
    const text = document.body.textContent;
    expect(text).not.toContain('anil-private@example.com');
    expect(text).not.toContain('74.25');
  });

  it('prints the SERVER’S exact count, never this page’s length', async () => {
    // A page of 3 out of 90 saying "3 people waiting" is a wrong number in
    // front of a gym owner. `pendingCount` counts the whole queue.
    orgService.getApplications.mockResolvedValue(
      queue([waitingApplicant], 90, 'app-1'),
    );
    drawMembers();
    expect(await screen.findByText(/90 people waiting/i)).toBeTruthy();
    expect(screen.queryByText(/1 person waiting/i)).toBeNull();
  });

  it('confirms somebody: the row goes, the count drops, and the ROSTER re-reads', async () => {
    orgService.getApplications
      .mockResolvedValueOnce(queue([waitingApplicant], 1))
      .mockResolvedValue(queue([]));
    orgService.confirmApplication.mockResolvedValue({
      data: { status: 'confirmed', membership: { id: 'm', joinedAt: '2026-08-19T10:00:00.000Z', groupLabel: 'Front Desk' } },
    });
    orgService.getMembers
      .mockResolvedValueOnce(page([ownerSeat]))
      .mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();

    fireEvent.click(await screen.findByText('Confirm'));
    await waitFor(() =>
      expect(orgService.confirmApplication).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111', 'app-1'),
    );
    // THE HALF THAT MATTERS: the person is now a member, so they appear in the
    // list below rather than the owner having to reload to believe it.
    expect(await screen.findByText('Rita Sen')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Anil Bora')).toBeNull());
  });

  it('refuses somebody with one tap, and does not confirm them by accident', async () => {
    orgService.getApplications
      .mockResolvedValueOnce(queue([waitingApplicant], 1))
      .mockResolvedValue(queue([]));
    orgService.rejectApplication.mockResolvedValue({ data: { status: 'rejected' } });
    drawMembers();

    fireEvent.click(await screen.findByText('Not this person'));
    await waitFor(() => expect(orgService.rejectApplication).toHaveBeenCalled());
    expect(orgService.confirmApplication).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText('Anil Bora')).toBeNull());
    // …and the member list is NOT re-read: refusing somebody adds nobody to it,
    // so a reload would flash a loading state under a tap that changed nothing
    // there.
    expect(orgService.getMembers).toHaveBeenCalledTimes(1);
  });

  it('shows the server’s own words when a full gym refuses the confirm', async () => {
    // The message names the cap — a number this screen has no way to know,
    // since no route serves a seat count. Rewording it here would throw the
    // useful half away.
    orgService.getApplications.mockResolvedValue(queue([waitingApplicant], 1));
    orgService.confirmApplication.mockRejectedValue(
      apiError(
        409,
        'seat_cap_reached',
        'Your plan covers 3 members and they are all taken. Add a seat, then confirm again — this person is still waiting.',
      ),
    );
    drawMembers();

    fireEvent.click(await screen.findByText('Confirm'));
    expect(await screen.findByText(/Your plan covers 3 members/i)).toBeTruthy();
  });

  it('DRAWS NO SECTION for a trainer, who the server would refuse anyway', async () => {
    // §2.2 gives a trainer the roster and not the confirm. A console must not
    // offer a control the server will refuse — and the roster below is
    // untouched by that refusal.
    orgService.getApplications.mockRejectedValue(
      apiError(403, 'forbidden', "Your role doesn't allow that."),
    );
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();

    expect(await screen.findByText('Rita Sen')).toBeTruthy();
    expect(screen.queryByText(/waiting to join/i)).toBeNull();
    expect(screen.queryByText(/Your role doesn't allow that/i)).toBeNull();
  });

  it('NEVER draws an empty queue over a failed read', async () => {
    // The shape this project ships most often, on the surface that decides
    // whether real members get in: "nobody is waiting" over a request that
    // never answered.
    orgService.getApplications.mockRejectedValue(offline());
    drawMembers();
    // Offline carries no status and no body, so the sentence is the one about
    // the CONNECTION rather than this screen's fallback — the point is that
    // SOMETHING is said and the section is not silently drawn as empty.
    expect(await screen.findByText(/couldn't reach the server/i)).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
    // …and it does not take the member list down with it.
    expect(screen.getByText('Kd Owner')).toBeTruthy();
  });

  it('says nothing at all when nobody is waiting', async () => {
    orgService.getApplications.mockResolvedValue(queue([]));
    drawMembers();
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    expect(screen.queryByText(/waiting to join/i)).toBeNull();
  });

  // ── the clock on the queue (:11385, step 3) ──────────────────────────────
  //
  // The clock is PINNED in these: a countdown asserted against the real
  // calendar changes its own expected value every day.

  it('says how long each person has waited and when their request runs out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // **PINNED AT 09:30, NOT 09:00 — T3 round 2, Low-3.** The WAITING figure is
    // a floored count of elapsed days, so a clock sitting EXACTLY on its
    // boundary flips as soon as it moves: `shouldAdvanceTime` lets real
    // milliseconds tick between `setSystemTime` and the render, and one
    // millisecond took "11 days" to "10 days". Measured — the full suite failed
    // 905/906 on one run of three and passed alone every time, which is the
    // shape of a boundary flake. Half an hour of slack changes nothing the test
    // is about.
    // **Only the waiting figure still needs that slack — round 5, Low-9.** Since
    // round 4 the countdown counts LOCAL CALENDAR days, whose boundary is local
    // midnight (18:30Z here), and 09:30Z is nowhere near it; the round-2 note
    // said "both figures" and that stopped being true when the countdown moved
    // to the calendar.
    vi.setSystemTime(new Date('2026-08-22T09:30:00.000Z'));
    orgService.getApplications.mockResolvedValue(queue([waitingApplicant]));
    orgService.getMembers.mockResolvedValue(page([]));
    drawMembers();

    // Asked 19 Aug 09:00Z, standing at 22 Aug 09:30Z, expiring 2 Sep 09:00Z.
    // **THE COUNTDOWN IS 11, NOT 10, AND THE CHANGE IS THE ROUND-4 FIX.** The
    // old reading floored elapsed milliseconds (10.98 days → "10"); the screen
    // now counts LOCAL CALENDAR days, and 22 Aug → 2 Sep is eleven of them. The
    // waiting figure stays 3 because it is a DURATION and duration still counts
    // elapsed time — the two halves of the same rule, visible in one row.
    expect(await screen.findByText(/waiting 3 days/i)).toBeTruthy();
    expect(screen.getByText(/expires in 11 days/i)).toBeTruthy();
  });

  it('marks a row NEEDS A DECISION off the server column, not off the dates', async () => {
    // `gymNotifiedAt` is the same fact the expiry statement consults before it
    // may delete anything. A mark computed here from the dates instead would be
    // a second opinion about whether the gym was warned — and the two would
    // disagree on exactly the rows where it matters.
    orgService.getApplications.mockResolvedValue(
      queue([{ ...waitingApplicant, gymNotifiedAt: '2026-08-21T03:30:00.000Z' }]),
    );
    orgService.getMembers.mockResolvedValue(page([]));
    drawMembers();
    expect(await screen.findByText(/needs a decision/i)).toBeTruthy();
  });

  it('does NOT mark a row the sweep has not flagged, however old it looks', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // Far past every threshold, and still unflagged — which is precisely the
    // state a stopped worker produces. The screen must report the column, not
    // guess from the age.
    vi.setSystemTime(new Date('2026-09-10T09:00:00.000Z'));
    orgService.getApplications.mockResolvedValue(queue([waitingApplicant]));
    orgService.getMembers.mockResolvedValue(page([]));
    drawMembers();

    expect(await screen.findByText('Anil Bora')).toBeTruthy();
    expect(screen.queryByText(/needs a decision/i)).toBeNull();
    // And past its date it reads "due to expire" rather than "expired": the
    // sweep runs nightly, so this row is still pending and still confirmable.
    expect(screen.getByText(/due to expire/i)).toBeTruthy();
  });

  it('shows that a member asked again — the only place a nudge ARRIVES', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-08-22T09:00:00.000Z'));
    orgService.getApplications.mockResolvedValue(
      queue([{ ...waitingApplicant, nudgedAt: '2026-08-22T07:00:00.000Z' }]),
    );
    orgService.getMembers.mockResolvedValue(page([]));
    drawMembers();

    expect(await screen.findByText(/they asked again 2 hours ago/i)).toBeTruthy();
    // Worded as what the PERSON did. There is no email and no push, so any
    // claim that a message was delivered would be false.
    expect(document.body.textContent).not.toMatch(/email|notification/i);
  });

  it('says nothing about a nudge nobody sent', async () => {
    orgService.getApplications.mockResolvedValue(queue([waitingApplicant]));
    orgService.getMembers.mockResolvedValue(page([]));
    drawMembers();
    expect(await screen.findByText('Anil Bora')).toBeTruthy();
    expect(screen.queryByText(/asked again/i)).toBeNull();
  });
});

// ── Removing a member ───────────────────────────────────────────────────────

describe('Removing a member', () => {
  it("Remove here ends the app and moves nobody to past members: someone on the list the server names no record for (a family's shared email), someone on no list, and a gym with no list (round one of 5b-v-a-i, High-6)", async () => {
    // A mother on the email she shares with her son: on the list, whose record is not known.
    const listed = { ...joinedMemberWithForbiddenExtras, onList: { name: 'Rita Sen or Ravi Sen' } };
    const nia = { ...joinedMemberWithForbiddenExtras, userId: 'u8', displayName: 'Nia Cole', offList: { reason: 'never_listed', at: null, sameEmailName: null } };
    // A gym that never imported a list: the server sends neither `offList` nor `recordId`.
    const tom = { ...joinedMemberWithForbiddenExtras, userId: 'u9', displayName: 'Tom Reed' };
    orgService.getMembers.mockResolvedValue(page([ownerSeat, listed, nia, tom]));
    drawMembers();
    for (const [name, asked] of [
      ['Rita Sen', /Remove Rita Sen's app access\? They'll lose access to your gym in the app\./],
      ['Nia Cole', /Remove Nia Cole's app access\? They'll lose access to your gym in the app\./],
      ['Tom Reed', /Remove Tom Reed's app access\? They'll lose access to your gym in the app\./],
    ]) {
      const panel = await openInApp(name);
      fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
      expect(panel.getByText(asked)).toBeTruthy();
      expect(panel.queryByText(/past members/)).toBeNull();
      expect(panel.queryByText(/put them back/)).toBeNull();
      fireEvent.click(panel.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(panel.getByRole('button', { name: 'Close' }));
    }
  });

  it("someone with a record of their own opens the same page as on 'Your list' (Kd, 2026-09-27: one card in both places)", async () => {
    const RECORD = '99999999-9999-4999-8999-999999999999';
    const grace = {
      ...joinedMemberWithForbiddenExtras,
      userId: 'u9',
      displayName: 'Grace Hall',
      recordId: RECORD,
      offList: { reason: 'taken_off', at: '2026-09-25T09:00:00.000Z', sameEmailName: null },
    };
    orgService.getMembers.mockResolvedValue(page([ownerSeat, grace]));
    orgService.getMemberListEntry.mockResolvedValue({
      data: {
        entry: memberListEntryDetailSchema.parse({
          entryId: RECORD,
          fullName: 'Grace Hall',
          email: 'grace@members.example',
          phone: null,
          memberNumber: null,
          status: 'Active',
          membershipType: null,
          joinedOn: null,
          endsOn: null,
          endsOnKind: null,
          paymentStatus: null,
          dateOfBirth: null,
          formerAt: '2026-09-25T09:00:00.000Z',
          source: 'upload',
          inApp: true,
          invitation: null,
          app: { word: 'in_app', tone: 'amber', at: null, line: "Grace still uses the app through your gym. Remove them from the app if they've left.", lineTone: 'amber' },
          extra: [],
          handEdited: [],
          members: [],
          removeEndsApp: true,
        }),
      },
    });
    drawMembers();
    fireEvent.click(await screen.findByText('Grace Hall'));
    await waitFor(() => expect(orgService.getMemberListEntry).toHaveBeenCalledWith(ORG.id, RECORD));
    expect(await screen.findByText(/Grace still uses the app through your gym/)).toBeTruthy();
    expect(screen.getByText(/Past member since/)).toBeTruthy();
    // Not the panel of somebody with no record.
    expect(screen.queryByText('Add to your list')).toBeNull();
  });

  it("round one of 5b-v-c, L1: a person's page offers Remove from app only to staff who hold members.remove", async () => {
    const RECORD = '99999999-9999-4999-8999-999999999999';
    const grace = { ...joinedMemberWithForbiddenExtras, userId: 'u9', displayName: 'Grace Hall', recordId: RECORD };
    const page9 = {
      data: {
        entry: memberListEntryDetailSchema.parse({
          entryId: RECORD,
          fullName: 'Grace Hall',
          email: 'grace@members.example',
          phone: null,
          memberNumber: null,
          status: 'Active',
          membershipType: null,
          joinedOn: null,
          endsOn: null,
          endsOnKind: null,
          paymentStatus: null,
          dateOfBirth: null,
          formerAt: '2026-09-25T09:00:00.000Z',
          source: 'upload',
          inApp: true,
          invitation: null,
          app: { word: 'in_app', tone: 'amber', at: null, line: 'Grace still uses the app through your gym.', lineTone: 'amber' },
          extra: [],
          handEdited: [],
          members: [],
          removeEndsApp: true,
        }),
      },
    };
    orgService.getMembers.mockResolvedValue(page([ownerSeat, grace]));
    orgService.getMemberListEntry.mockResolvedValue(page9);
    drawMembers();
    fireEvent.click(await screen.findByText('Grace Hall'));
    let line = within(await screen.findByTestId('past-in-app'));
    expect(line.getByRole('button', { name: 'Remove from app' })).toBeTruthy();
    cleanup();
    resetConsoleOrgs();

    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'manager', privileges: ['members.read', 'members.confirm'] }] } });
    drawMembers();
    fireEvent.click(await screen.findByText('Grace Hall'));
    line = within(await screen.findByTestId('past-in-app'));
    expect(line.queryByRole('button', { name: 'Remove from app' })).toBeNull();
  });

  it("Open their details (5b-v-c): someone not on your list opens the member who has their email, and only that member", async () => {
    const ARJUN = '88888888-8888-4888-8888-888888888888';
    const priya = {
      ...joinedMemberWithForbiddenExtras,
      userId: 'u7',
      displayName: 'Priya Shah',
      offList: { reason: 'taken_off', at: '2026-09-25T09:00:00.000Z', sameEmailName: 'Arjun Shah', sameEmailEntryId: ARJUN },
    };
    const nia = { ...joinedMemberWithForbiddenExtras, userId: 'u8', displayName: 'Nia Cole', offList: { reason: 'never_listed', at: null, sameEmailName: null, sameEmailEntryId: null } };
    orgService.getMembers.mockResolvedValue(page([ownerSeat, priya, nia]));
    orgService.getMemberListEntry.mockResolvedValue({
      data: {
        entry: memberListEntryDetailSchema.parse({
          entryId: ARJUN,
          fullName: 'Arjun Shah',
          email: 'shah@members.example',
          phone: null,
          memberNumber: null,
          status: 'Active',
          membershipType: null,
          joinedOn: null,
          endsOn: null,
          endsOnKind: null,
          paymentStatus: null,
          dateOfBirth: null,
          formerAt: null,
          source: 'upload',
          inApp: false,
          invitation: null,
          app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Priya Shah uses the app with this email address.', lineTone: 'plain' },
          extra: [],
          handEdited: [],
          members: [],
        }),
      },
    });
    drawMembers();
    // Nobody else holds Nia's address: nothing to open.
    let panel = await openInApp('Nia Cole');
    expect(panel.queryByRole('button', { name: 'Open their details' })).toBeNull();
    fireEvent.click(panel.getByRole('button', { name: 'Close' }));

    panel = await openInApp('Priya Shah');
    fireEvent.click(panel.getByRole('button', { name: 'Open their details' }));
    await waitFor(() => expect(orgService.getMemberListEntry).toHaveBeenCalledWith(ORG.id, ARJUN));
    const page2 = within(screen.getByTestId('member-person'));
    expect(await page2.findByRole('heading', { name: 'Arjun Shah' })).toBeTruthy();
    // Priya's panel is closed, so one person is on screen.
    expect(screen.queryByRole('dialog', { name: 'Priya Shah' })).toBeNull();
    expect(orgService.getMemberListEntry).toHaveBeenCalledTimes(1);
  });

  it('searches the people in the app by name once typing pauses, and says when nobody matches', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();
    expect(await screen.findByText('Rita Sen')).toBeTruthy();
    orgService.getMembers.mockResolvedValue(page([]));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the members in the app by name' }), { target: { value: '  zed ' } });
    await waitFor(() => expect(orgService.getMembers).toHaveBeenLastCalledWith(ORG.id, { limit: 50, query: 'zed' }));
    expect(await screen.findByText('No members in the app match your search.')).toBeTruthy();
    expect(screen.queryByText(/Nobody has joined yet/)).toBeNull();
  });

  it('asks before it removes, and Cancel really keeps', async () => {
    // Part 3 §4.3 specifies a confirm sheet; it is on the person's own panel now, as a
    // lead's actions are.
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();

    const panel = await openInApp('Rita Sen');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    // The server names no record of hers, so Remove here ends her app and nothing else.
    expect(panel.getByText(/Remove Rita Sen's app access\?/i)).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Cancel' }));
    expect(orgService.removeMember).not.toHaveBeenCalled();
    expect(screen.getAllByText('Rita Sen').length).toBeGreaterThan(0);
  });

  it('removes on the second tap and re-reads the roster', async () => {
    orgService.getMembers
      .mockResolvedValueOnce(page([ownerSeat, joinedMemberWithForbiddenExtras]))
      .mockResolvedValue(page([ownerSeat]));
    orgService.removeMember.mockResolvedValue({ data: { status: 'removed' } });
    drawMembers();

    const panel = await openInApp('Rita Sen');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    // Asked, the only Remove left is the one inside the question.
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(orgService.removeMember).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111', 'u2', { alsoStaff: false }),
    );
    await waitFor(() => expect(screen.queryByText('Rita Sen')).toBeNull());
    // `find`, not `get`: the roster re-read passes through its loading state,
    // so the row is legitimately off screen for a tick.
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
  });

  it('the owner’s own place: Remove says they stay the owner, offers no staff tick, and sends no tick (4a-ii)', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat]));
    drawMembers();
    const panel = await openInApp('Kd Owner');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    expect(panel.getByText('Kd Owner owns this gym. They stay the owner and keep the console.')).toBeTruthy();
    expect(panel.queryByRole('checkbox')).toBeNull();
    fireEvent.click(panel.getByRole('button', { name: 'Remove from app' }));
    await waitFor(() => expect(orgService.removeMember).toHaveBeenCalledWith(ORG.id, 'u1', { alsoStaff: false }));
  });

  /** KD'S FINDING AT THE STAFF RE-SMOKE (:14953): *"when a member is added as a
   *  staff there badge should also show complimentary"*. He was right, and only
   *  about the SCREEN — the gym has been charged nothing for a staff member
   *  since :14401, but the badge read `complimentary`, which is deliberately
   *  never written for them, so a trainer looked exactly like somebody paying.
   *
   *  BOTH HALVES ARE ASSERTED. The badge alone would pass on a screen that
   *  badges everybody; the paying member in the same roster is the control. */
  it('tags the owner and staff by who they are, and says their place counts in the plan (§10.4)', async () => {
    orgService.getMembers.mockResolvedValue(
      page([ownerSeat, staffMemberSeat, joinedMemberWithForbiddenExtras]),
    );
    drawMembers();

    expect(await screen.findByText('Bhaskar Das')).toBeTruthy();
    // Two free places — the owner's and the trainer's — each tagged with who they are
    // (Kd's 4a-ii click-through: staff looked like members), and NOT the third row.
    expect(screen.getByText('Owner')).toBeTruthy();
    expect(screen.getByText('Staff · Trainer')).toBeTruthy();
    expect(screen.queryByText('Complimentary')).toBeNull();
    // Their place counts like anyone's, and the panel says so (no "free" any more).
    await openInApp('Bhaskar Das');
    expect(screen.getByText(/Also works here\. They count towards your plan's member limit\. Their role and what they can do are on the Staff tab\./)).toBeTruthy();
    // Nobody is sent to Settings for staff (23c-ii).
    expect(document.body.textContent).not.toMatch(/in Settings/);
    expect(screen.getByRole('button', { name: 'Open the Staff tab' })).toBeTruthy();
    expect(screen.queryByText(/isn't counted in your plan/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    // The control: Rita pays, so her panel offers Remove and her row no badge.
    await openInApp('Rita Sen');
    expect(removeButton()).toBeTruthy();
  });

  it('"Open the Staff tab" on the panel of somebody on staff closes it and shows the Staff tab; a manager, who has no such tab, is not offered it', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, staffMemberSeat]));
    orgService.getStaff.mockResolvedValue({ data: { staff: [] } });
    drawMembers();
    await openInApp('Bhaskar Das');
    fireEvent.click(screen.getByRole('button', { name: 'Open the Staff tab' }));
    expect(screen.getByRole('tab', { name: 'Staff' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();

    cleanup();
    resetConsoleOrgs();
    orgService.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, staffRole: 'manager', privileges: ['members.read', 'members.confirm', 'members.remove'] }] },
    });
    drawMembers();
    await openInApp('Bhaskar Das');
    expect(screen.getByText(/Also works here\. They count towards your plan's member limit\.$/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open the Staff tab' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/Staff tab|in Settings/);
  });

  /** 4a-ii, THE WORST THING on this screen: the owner removes somebody who is also staff
   *  and thinks they are gone. The box names that they are staff and says, under the tick,
   *  whether they keep the console; the tick is what is sent. */
  it('a staff member: the box says they are staff, and the tick decides whether they keep the console (4a-ii)', async () => {
    orgService.getMembers.mockResolvedValue(page([staffMemberSeat]));
    drawMembers();
    const panel = await openInApp('Bhaskar Das');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    expect(panel.getByText('Bhaskar Das is also staff here (trainer).')).toBeTruthy();
    const tick = panel.getByRole('checkbox', { name: 'Also remove Bhaskar Das from staff' });
    expect(tick.getAttribute('aria-checked')).toBe('false');
    expect(panel.getByText(/They keep their staff access and can still open the console\./)).toBeTruthy();
    fireEvent.click(tick);
    expect(tick.getAttribute('aria-checked')).toBe('true');
    expect(panel.getByText("They lose their staff access too and can't open the console any more.")).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Remove from app and staff' }));
    await waitFor(() => expect(orgService.removeMember).toHaveBeenCalledWith(ORG.id, 'u4', { alsoStaff: true }));
  });

  /** Kd's 4a-ii click-through: with no list imported, "Your list" shows the people in the
   *  app under "Already in the app", and their names did nothing when pressed. */
  it('a name under "Already in the app" opens that person, with Remove, on "In the app"', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, staffMemberSeat]));
    drawListTab();
    fireEvent.click(await screen.findByRole('button', { name: /Bhaskar Das/ }));
    const panel = within(await screen.findByRole('dialog', { name: 'Bhaskar Das' }));
    expect(screen.getByRole('tab', { name: 'In the app' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    // The words beside the tick tick it too.
    fireEvent.click(panel.getByText('Also remove Bhaskar Das from staff'));
    expect(panel.getByRole('checkbox', { name: 'Also remove Bhaskar Das from staff' }).getAttribute('aria-checked')).toBe('true');
    expect(panel.getByRole('button', { name: 'Remove from app and staff' })).toBeTruthy();
  });

  /** Kd's 4a-ii click-through: "make another staff [tab] beside Your list and In the app
   *  and put the staffs there", with "uses the app" for staff who also train here. */
  it('the owner has a Staff tab: everyone who runs the gym, each with their role, and Uses the app for those who do', async () => {
    orgService.getStaff.mockResolvedValue({
      data: {
        staff: [
          { userId: 'u1', displayName: 'Kd Owner', email: 'kd@example.com', role: 'owner', since: '2026-08-01T00:00:00.000Z', isYou: true, isMember: true, roleName: null },
          { userId: 'u4', displayName: 'Bhaskar Das', email: 'b@example.com', role: 'trainer', since: '2026-08-01T00:00:00.000Z', isYou: false, isMember: true, roleName: 'Front desk' },
          { userId: 'u9', displayName: 'Ana Ruiz', email: 'ana@example.com', role: 'manager', since: '2026-08-01T00:00:00.000Z', isYou: false, isMember: false, roleName: null },
        ],
      },
    });
    drawMembers();
    fireEvent.click(await screen.findByRole('tab', { name: 'Staff' }));
    const tab = within(await screen.findByTestId('staff-tab'));
    expect(tab.getByText('3 people run your gym')).toBeTruthy();
    const row = (id) => within(screen.getByTestId(`staff-tab-${id}`));
    expect([row('u1').getByText('Owner'), row('u1').getByText('Uses the app'), row('u1').getByText('(you)')].length).toBe(3);
    expect(row('u4').getByText('Front desk')).toBeTruthy();
    expect(row('u4').getByText('Uses the app')).toBeTruthy();
    expect(row('u9').getByText('Manager')).toBeTruthy();
    expect(row('u9').queryByText('Uses the app')).toBeNull();
    // Inviting and managing are here now, not behind a link to Settings (23c-ii).
    expect(screen.queryByRole('link', { name: /Settings/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Invite staff' })).toBeTruthy();
  });

  const STAFF_LIST = {
    data: {
      staff: [
        { userId: 'u1', displayName: 'Kd Owner', email: 'kd@example.com', role: 'owner', since: '2026-08-01T00:00:00.000Z', isYou: true, isMember: true, roleName: null },
        { userId: 'u4', displayName: 'Bhaskar Das', email: 'b@example.com', role: 'trainer', since: '2026-08-01T00:00:00.000Z', isYou: false, isMember: true, roleName: 'Front desk', movesRecord: true },
        { userId: 'u9', displayName: 'Ana Ruiz', email: 'ana@example.com', role: 'manager', since: '2026-08-01T00:00:00.000Z', isYou: false, isMember: false, roleName: null },
      ],
    },
  };
  const openStaff = async (id, name) => {
    fireEvent.click(await screen.findByRole('tab', { name: 'Staff' }));
    fireEvent.click(await screen.findByTestId(`staff-tab-${id}`));
    return within(await screen.findByRole('dialog', { name }));
  };

  it('Staff tab: a person says whether they take a place — the app does, the console alone does not (§10.4)', async () => {
    orgService.getStaff.mockResolvedValue(STAFF_LIST);
    drawMembers();
    let panel = await openStaff('u4', 'Bhaskar Das');
    expect(panel.getByTestId('staff-place-line').textContent).toBe("Also uses the member app here, so they count towards your plan's member limit.");
    fireEvent.click(panel.getByRole('button', { name: 'Close' }));
    panel = await openStaff('u9', 'Ana Ruiz');
    expect(panel.getByTestId('staff-place-line').textContent).toBe('Uses the console only, which is free. Not in the member app here.');
  });

  it('Staff tab: Remove from staff, unticked, takes only their staff access', async () => {
    orgService.getStaff.mockResolvedValue(STAFF_LIST);
    orgService.removeStaff.mockResolvedValue({ data: { status: 'removed' } });
    drawMembers();
    const panel = await openStaff('u4', 'Bhaskar Das');
    fireEvent.click(panel.getByRole('button', { name: 'Remove from staff' }));
    expect(panel.getByText("Remove Bhaskar Das from staff? They can't open the console any more.")).toBeTruthy();
    expect(panel.getByText('They keep using the app as a member.')).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Remove from staff' }));
    await waitFor(() => expect(orgService.removeStaff).toHaveBeenCalledWith(ORG.id, 'u4'));
    expect(orgService.removeMember).not.toHaveBeenCalled();
  });

  it('Staff tab: ticked, one step takes them off staff and out of the app', async () => {
    orgService.getStaff.mockResolvedValue(STAFF_LIST);
    orgService.removeMember.mockResolvedValue({ data: { status: 'removed' } });
    drawMembers();
    const panel = await openStaff('u4', 'Bhaskar Das');
    fireEvent.click(panel.getByRole('button', { name: 'Remove from staff' }));
    fireEvent.click(panel.getByText('Also remove Bhaskar Das from the app'));
    // Their list record moves too, and the box says so (round one, L5).
    expect(panel.getByText(/They'll be moved to past members and lose access to your gym in the app too\./)).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Remove from staff and app' }));
    await waitFor(() => expect(orgService.removeMember).toHaveBeenCalledWith(ORG.id, 'u4', { alsoStaff: true }));
    expect(orgService.removeStaff).not.toHaveBeenCalled();
  });

  it('Staff tab: the owner cannot be removed from staff, and staff who do not use the app get no app tick', async () => {
    orgService.getStaff.mockResolvedValue(STAFF_LIST);
    drawMembers();
    const owner = await openStaff('u1', 'Kd Owner');
    expect(owner.queryByRole('button', { name: 'Remove from staff' })).toBeNull();
    expect(owner.getByText("The owner runs the gym and can't be removed from staff.")).toBeTruthy();
    fireEvent.click(owner.getByRole('button', { name: 'Close' }));
    const ana = within(await (async () => {
      fireEvent.click(await screen.findByTestId('staff-tab-u9'));
      return screen.findByRole('dialog', { name: 'Ana Ruiz' });
    })());
    fireEvent.click(ana.getByRole('button', { name: 'Remove from staff' }));
    // The panel's other tick boxes are what they can do; the removal offers none.
    expect(within(ana.getByTestId('staff-remove')).queryByRole('checkbox')).toBeNull();
  });

  it('a manager has no Staff tab: the staff list is the owner\'s', async () => {
    orgService.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, staffRole: 'manager', privileges: ['members.read', 'members.confirm', 'members.remove'] }] },
    });
    drawMembers();
    expect(await screen.findByRole('tab', { name: 'In the app' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Staff' })).toBeNull();
    expect(orgService.getStaff).not.toHaveBeenCalled();
  });

  it('a staff member left unticked is removed from the app only', async () => {
    orgService.getMembers.mockResolvedValue(page([staffMemberSeat]));
    drawMembers();
    const panel = await openInApp('Bhaskar Das');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    fireEvent.click(panel.getByRole('button', { name: 'Remove from app' }));
    await waitFor(() => expect(orgService.removeMember).toHaveBeenCalledWith(ORG.id, 'u4', { alsoStaff: false }));
  });

  it('a manager who may remove members is offered no Remove beside staff or the owner, only beside members', async () => {
    orgService.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, staffRole: 'manager', privileges: ['members.read', 'members.confirm', 'members.remove'] }] },
    });
    orgService.getMembers.mockResolvedValue(page([ownerSeat, staffMemberSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();
    await openInApp('Bhaskar Das');
    expect(removeButton()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await openInApp('Kd Owner');
    expect(removeButton()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await openInApp('Rita Sen');
    expect(removeButton()).toBeTruthy();
  });

  it('offers NO Remove beside a staff member when the server does not say who is staff', async () => {
    // An API older than this web build: no `staff` on the row, and it refuses staff.
    const legacyStaff = { ...staffMemberSeat, takesSeat: false };
    delete legacyStaff.staff;
    orgService.getMembers.mockResolvedValue(page([legacyStaff]));
    drawMembers();
    await openInApp('Bhaskar Das');
    expect(removeButton()).toBeNull();
  });

  /** THE EXPAND-THEN-CONTRACT WINDOW, and it is why the field is optional
   *  (:12660). An API older than this web build sends no `takesSeat` at all.
   *  `orgsApi` treats a contract mismatch as a hard failure, so a REQUIRED key
   *  would blank the whole roster to add one badge — and defaulting to "takes a
   *  seat" would strip the OWNER's badge and offer a Remove the server refuses.
   *  The fallback is the behaviour that shipped before this card, exactly. */
  it('falls back to the old flag when the server is too old to send the new one', async () => {
    const legacyOwner = { ...ownerSeat, complimentary: true };
    delete legacyOwner.takesSeat;
    delete legacyOwner.staff;
    const legacyMember = { ...joinedMemberWithForbiddenExtras };
    delete legacyMember.takesSeat;
    orgService.getMembers.mockResolvedValue(page([legacyOwner, legacyMember]));
    drawMembers();

    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    expect(screen.getAllByText('Complimentary')).toHaveLength(1);
    await openInApp('Rita Sen');
    expect(removeButton()).toBeTruthy();
  });

  it('hides Remove from a TRAINER, who may read the roster and may not remove (T3 r1 C/H-2)', async () => {
    // Part 3 §4.3's member table ends: "Trainer role: pre-filtered to their
    // group(s), Remove hidden." The screen consulted no role at all, so a
    // trainer got a working-looking button over a live 403 — the exact shape
    // J11 was rewritten to prevent one component above, on this same screen.
    //
    // The roster itself STAYS: a trainer of a gym is served the full member
    // list on purpose (:10010), so this must remove the control and nothing
    // else. Both halves are asserted, or "hide it" could pass by hiding the
    // screen.
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer' }] } });
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();

    const panel = await openInApp('Rita Sen');
    expect(panel.getByText(/Morning Batch/)).toBeTruthy();
    expect(removeButton()).toBeNull();
  });

  /** T3 ROUND 1 C/H-1, the roster half. `removeOrgMember` gates on
   *  `members.remove`, which an owner can now tick onto a trainer — and this
   *  screen asked the ROLE, so the tick reached no button anywhere. */
  it('WIDENING: a TRAINER given `members.remove` gets the Remove control', async () => {
    orgService.getMine.mockResolvedValue({
      data: {
        orgs: [
          {
            ...ORG,
            staffRole: 'trainer',
            privileges: ['members.read', 'codes.invite', 'members.remove'],
          },
        ],
      },
    });
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();

    await openInApp('Rita Sen');
    expect(removeButton()).toBeTruthy();
  });

  it('still offers Remove to a MANAGER (the gate must not shut on the people §2.2 allows)', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'manager' }] } });
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();
    await openInApp('Rita Sen');
    expect(removeButton()).toBeTruthy();
  });

  it('keeps the person on screen when the server refuses, and says why', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    orgService.removeMember.mockRejectedValue(
      apiError(
        409,
        'member_is_staff',
        "A staff member can't be removed from the member list. Staff membership is managed with staff.",
      ),
    );
    drawMembers();

    const panel = await openInApp('Rita Sen');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText(/A staff member can't be removed/i)).toBeTruthy();
    // Nothing changed, so nothing on the list may look as though it did.
    expect(screen.getByText('Rita Sen')).toBeTruthy();
  });
});

// ── Asking once, and asking again when the window comes back ────────────────
//
// The console's answer to "what may I do here?" used to be fetched by every
// screen as it opened and never again. Two things a person felt: an owner
// changing somebody's powers reached that person only after they pressed F5,
// and every screen asked the same question twice (the shell, then the screen).
//
// These are the SCREEN's half of that change. The store's own rules are next
// door in `consoleOrgs.test.js`; what is here is the part a person can see —
// and it is here because the layer above the screen could not see it: the
// retry loop this card shipped and fixed survived every store test and was
// caught by the first of these.

const drawShellAround = (element, path, pattern) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={pattern} element={<ConsoleLayout>{element}</ConsoleLayout>} />
      </Routes>
    </MemoryRouter>,
  );

/** The window came back to the front. Fired on `window` exactly as a browser
 *  fires it — no test-only entry point, so a mutant that unhooks the listener
 *  is caught here rather than reported as a passing guard. */
const clickBackIn = () => fireEvent(window, new Event('focus'));

describe('what may I do here', () => {
  it('is asked ONCE for the shell and the screen inside it', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawShellAround(<Members />, '/console/iron-house/members?view=app', '/console/:orgSlug/members');

    expect(await screen.findByText('Rita Sen')).toBeTruthy();
    // Both read the same answer. Before this card the shell asked for the nav
    // and the screen asked for the roster's Remove control — the same question,
    // twice, on every console page.
    expect(orgService.getMine).toHaveBeenCalledTimes(1);
  });

  it('is not asked again when the next screen opens', async () => {
    drawOverview();
    await screen.findAllByText('K7QM2X');
    cleanup();

    orgService.getMembers.mockResolvedValue(page([ownerSeat]));
    drawMembers();
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    expect(orgService.getMine).toHaveBeenCalledTimes(1);
  });

  it('NARROWING: a power taken away reaches a screen that is already open', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();
    await openInApp('Rita Sen');
    expect(removeButton()).toBeTruthy();

    // Somebody at the next desk moves this person off manager. Before this card
    // the button stayed until they pressed F5 — the server refused the click,
    // so nothing was ever reachable, but the screen was telling them something
    // untrue.
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer' }] } });
    clickBackIn();

    await waitFor(() => expect(removeButton()).toBeNull());
    // The roster itself is NOT dragged through a reload: only the answer about
    // what this person may do was re-read.
    expect(screen.getAllByText('Rita Sen').length).toBeGreaterThan(0);
    expect(orgService.getMembers).toHaveBeenCalledTimes(1);
  });

  it('WIDENING: a power given reaches it too — the direction a smoke can only see with a reload', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer' }] } });
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();
    await openInApp('Rita Sen');
    expect(removeButton()).toBeNull();

    orgService.getMine.mockResolvedValue({
      data: {
        orgs: [
          { ...ORG, staffRole: 'trainer', privileges: ['members.read', 'members.remove'] },
        ],
      },
    });
    clickBackIn();

    expect(await screen.findByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('counts the TAB coming back to the front, which is a different event', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();
    await openInApp('Rita Sen');
    expect(removeButton()).toBeTruthy();

    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer' }] } });
    fireEvent(document, new Event('visibilitychange'));

    await waitFor(() => expect(removeButton()).toBeNull());
  });

  it('leaves a working screen ALONE when the re-check fails', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    drawMembers();
    await openInApp('Rita Sen');
    expect(removeButton()).toBeTruthy();

    orgService.getMine.mockRejectedValue(offline());
    clickBackIn();
    await waitFor(() => expect(orgService.getMine).toHaveBeenCalledTimes(2));

    // A check WE started, dropping ITS connection, must not take away what the
    // person is looking at — that would be this project's empty-vs-failed
    // defect, self-inflicted.
    expect(screen.getAllByText('Rita Sen').length).toBeGreaterThan(0);
    expect(removeButton()).toBeTruthy();
    expect(screen.queryByText(/Couldn't reach the server/i)).toBeNull();
  });

  it('says so when the gym has left your list, rather than drawing a console for it', async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat]));
    drawMembers();
    expect(await screen.findByText('Kd Owner')).toBeTruthy();

    // Taken off this gym's staff entirely while the tab sat open.
    orgService.getMine.mockResolvedValue({ data: { orgs: [] } });
    clickBackIn();

    expect(await screen.findByText(/couldn't find a business you own or work for/i)).toBeTruthy();
  });
});

// ── A gym you have just made ────────────────────────────────────────────────
//
// T3 C/H-1, and the seam it came through is the reason these two tests exist at
// all. The kept answer is re-checked when the window comes back — so the card
// above reasoned that the only way INTO the console is the login page, and every
// entry is therefore a fresh page session. It never considered the console
// changing its OWN list from the inside, which is exactly what creating a gym
// does. Every other helper in this file mounts ONE route, so nothing had ever
// left the wizard for the gym it created: 1144 tests, a 72-mutant sweep and a
// 4/4 human smoke all passed over an owner being told their brand-new gym is not
// theirs.

const drawConsoleFrom = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/console" element={<ConsoleHome />} />
        <Route path="/console/new" element={<NewGym />} />
        <Route path="/console/:orgSlug" element={<Overview />} />
      </Routes>
    </MemoryRouter>,
  );

describe('a gym you have just made', () => {
  /** The wizard, from the front door to the code reveal. Started from
   *  `ConsoleHome` on purpose: the kept answer has to be READY, and know of no
   *  gyms, BEFORE the gym exists — a store that had never been read would simply
   *  read on the way in and hide the whole defect. */
  const createIronHouse = async () => {
    orgService.createOrg.mockResolvedValue({
      data: { org: { ...ORG }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } },
    });
    // A person who runs nothing is already ON the create screen (the front
    // door sends them there).
    fireEvent.change(await screen.findByLabelText('Gym name'), { target: { value: 'Iron House' } });
    await chooseUnitedStates();
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
  };

  it('opens straight after Create, instead of saying it is not theirs', async () => {
    orgService.getMine.mockResolvedValueOnce({ data: { orgs: [] } });
    drawConsoleFrom('/console');
    expect(await screen.findByText('Create your business')).toBeTruthy();

    await createIronHouse();

    // Scoped to the hero card: the code also appears in the panel below, and an
    // unscoped query would pass on either.
    expect(within(await screen.findByTestId('join-code-card', {}, { timeout: 5000 })).getByText('K7QM2X')).toBeTruthy();
    expect(screen.queryByText(/couldn't find a business you own or work for/i)).toBeNull();
  }, 15_000);

  it('is listed under "Your businesses" without a reload', async () => {
    orgService.getMine.mockResolvedValueOnce({ data: { orgs: [] } });
    drawConsoleFrom('/console');
    expect(await screen.findByText('Create your business')).toBeTruthy();

    await createIronHouse();
    // Back to the front door — `ConsoleLayout`'s "Your businesses" link,
    // expressed the way this file already expresses a navigation between
    // console screens.
    cleanup();
    drawConsoleFrom('/console');

    expect(await screen.findByText('Iron House')).toBeTruthy();
    // A FIRST-TIME owner, seconds after making their first gym, must not be
    // bounced back to the create screen as if they still ran nothing.
    expect(screen.queryByText('Create your business')).toBeNull();
  });
});

// ── The gym's numbers ───────────────────────────────────────────────────────
//
// Part 3 §4.1's KPI row and 8-week chart, and Kd's :29961 ruling 1: they count
// VISITS and not workouts. The pure rules are proved in `overviewView.test.js`;
// these prove the SCREEN — that its four states are four different sentences,
// that a refusal costs the numbers and not the screen, and that every figure on
// it came off the wire.
describe("the gym's numbers", () => {
  // A gym with people in it, whose figures deliberately DISAGREE with anything a
  // screen could work out for itself — see the "computes nothing" case below.
  const busy = () =>
    overview({
      today: { visits: 9, visitors: 7 },
      week: { visits: 40, visitors: 22, prevVisits: 38, prevVisitors: 20 },
      month: { visitors: 12, members: 28, adoptionPct: 77 },
      weeks: [
        { weekStart: '2026-07-13', visits: 10, visitors: 6 },
        { weekStart: '2026-07-20', visits: 20, visitors: 11 },
        { weekStart: '2026-07-27', visits: 0, visitors: 0 },
        { weekStart: '2026-08-03', visits: 40, visitors: 18 },
        { weekStart: '2026-08-10', visits: 30, visitors: 15 },
        { weekStart: '2026-08-17', visits: 25, visitors: 14 },
        { weekStart: '2026-08-24', visits: 35, visitors: 17 },
        { weekStart: '2026-08-31', visits: 8, visitors: 7 },
      ],
    });

  it('draws the figures the server sent, and works none of them out itself', async () => {
    // THE FIXTURE IS DELIBERATELY ONE NO HONEST GYM PRODUCES — 12 of 28 is 43%,
    // and the server says 77%. :29250 §3's shape (a day whose totals say 300
    // while its page carries two): a screen that divided would print 43, and
    // the only way to pass is to render what arrived. Ruling 14's one
    // load-bearing requirement (:27992 §3), which the card names as the
    // difference between being right on six rows and wrong on four hundred.
    orgService.getOverview.mockResolvedValue(busy());
    drawOverview();

    expect(await screen.findByText('77%')).toBeTruthy();
    expect(screen.queryByText('43%')).toBeNull();
    expect(screen.getByText('12 of 28 members came in the last 30 days')).toBeTruthy();
    // A TILE IS A NUMBER AND A CAPTION, not a sentence — Kd's 2026-09-03 design
    // finding. The headline is PEOPLE (his own wording, "many people came") and
    // the visits count is the caption under it, still drawn ONLY when the two
    // differ. Neither is derivable from the other.
    // A TILE IS A NUMBER AND A CAPTION, AND THE DASHBOARD SAYS NOTHING ABOUT
    // VISITS — Kd, 2026-09-03: *"no of visit need not to show in main dashboard,
    // only besides people say A visited 2 times like that in attendance page"*.
    // So the headline is PEOPLE and the visit counts are deliberately ABSENT
    // here; `visited 2 times` lives beside a person on the Attendance screen,
    // which is where a repeat visit is a fact about somebody rather than a
    // second number on a dashboard.
    expect(screen.getAllByText('7').length).toBeGreaterThan(0);
    expect(screen.getAllByText('22').length).toBeGreaterThan(0);
    expect(screen.queryByText('9 visits')).toBeNull();
    expect(screen.queryByText('40 visits')).toBeNull();
  });

  it('explains itself when somebody came and the members share did not move', async () => {
    // THE SCREEN KD SAW ON 2026-09-03, reproduced exactly: "Today · 1 person"
    // beside "Last 30 days · 0% — 0 of 2 members came". Both numbers are the
    // server's and both are correct — the visitor held a complimentary owner's
    // seat, which the share's numerator AND denominator exclude — and the pair
    // reads as a screen disagreeing with itself. `packages/shared/src/orgs.ts`
    // predicted this exact pairing before the screen existed.
    orgService.getOverview.mockResolvedValue(
      overview({
        today: { visits: 1, visitors: 1 },
        week: { visits: 1, visitors: 1, prevVisits: 0, prevVisitors: 0 },
        month: { visitors: 0, members: 2, adoptionPct: 0 },
        weeks: [
          ...WEEK_STARTS.slice(0, 7).map((weekStart) => ({ weekStart, visits: 0, visitors: 0 })),
          { weekStart: '2026-08-31', visits: 1, visitors: 1 },
        ],
      }),
    );
    drawOverview();

    // Both true figures are still drawn — nothing is hidden to tidy up the
    // contradiction, which would be the no-removal rule broken to fix a
    // wording problem.
    expect(await screen.findByText('0%')).toBeTruthy();
    expect(screen.getByText('0 of 2 members came in the last 30 days')).toBeTruthy();
    // The visitor is still on screen — one person, singular — which is what
    // makes the pair read as a contradiction without the sentence below it.
    expect(screen.getAllByText('person').length).toBeGreaterThan(0);
    expect(screen.getByText(/have since left the gym, or whose app access is complimentary/)).toBeTruthy();
  });

  it('does not explain a gap that is not there', async () => {
    // The same shape with a COUNTED member as the visitor: the two figures
    // agree, so the sentence would be noise about nothing.
    orgService.getOverview.mockResolvedValue(
      overview({
        today: { visits: 1, visitors: 1 },
        week: { visits: 1, visitors: 1, prevVisits: 0, prevVisitors: 0 },
        month: { visitors: 1, members: 2, adoptionPct: 50 },
      }),
    );
    drawOverview();

    expect(await screen.findByText('50%')).toBeTruthy();
    expect(screen.queryByText(/have since left the gym, or whose app access is complimentary/)).toBeNull();
  });

  it('says what the up arrow is comparing, because the two weeks are not the same length', async () => {
    // :5807 on its face if it did not: `week.visits` is this gym-week SO FAR and
    // `prevVisits` is the WHOLE of last week, so on a Tuesday a bare arrow
    // compares two days against seven and tells a healthy gym it is collapsing.
    orgService.getOverview.mockResolvedValue(busy());
    drawOverview();

    expect(await screen.findByText(/so far, against 20 people in the whole of last week/)).toBeTruthy();
  });

  it('draws a bar for every week including the empty ones, and says which one is unfinished', async () => {
    orgService.getOverview.mockResolvedValue(busy());
    drawOverview();

    // The `<title>` is what a hover and a screen reader get, and it carries the
    // whole bar — so it is also what pins the figures to their week.
    expect(await screen.findByText('Week of 13 Jul: 10 visits, 6 people')).toBeTruthy();
    // The quiet week draws a zero bar rather than vanishing and shifting every
    // other bar left.
    expect(screen.getByText('Week of 27 Jul: 0 visits, 0 people')).toBeTruthy();
    // THE LAST COLUMN IS SHORT BECAUSE THE WEEK IS NOT OVER. A chart whose final
    // bar is always the runt teaches an owner to read a collapse that is not
    // there — the same defect as the bare arrow, one panel down.
    expect(screen.getByText('This week so far: 8 visits, 7 people')).toBeTruthy();
    expect(screen.queryByText(/Week of 31 Aug/)).toBeNull();
  });

  it('says it is still collecting while there is nothing to compare this week against', async () => {
    orgService.getOverview.mockResolvedValue(
      overview({
        today: { visits: 4, visitors: 4 },
        week: { visits: 14, visitors: 9, prevVisits: 0, prevVisitors: 0 },
        month: { visitors: 9, members: 20, adoptionPct: 45 },
        weeks: [
          ...WEEK_STARTS.slice(0, 7).map((weekStart) => ({ weekStart, visits: 0, visitors: 0 })),
          { weekStart: '2026-08-31', visits: 14, visitors: 9 },
        ],
      }),
    );
    drawOverview();

    expect(await screen.findByText(/Your first week/)).toBeTruthy();
    // And no arrow over a week there is nothing to compare against.
    expect(screen.getByText(/Nothing was recorded last week\./)).toBeTruthy();
    // **AND THE CHART IS STILL DRAWN.** A previous version of this card REMOVED
    // it in this state and Kd corrected that: *"did not asked the chart to be
    // removed but just asked to be correct accurate and beautiful"*. The flat
    // columns are true and this week's bar is real; the sentence explains them
    // rather than replacing them.
    expect(screen.getByRole('img', { name: /Visits a week/ })).toBeTruthy();
  });

  it('tells a gym with members and no visits that nobody has come — not that they had none', async () => {
    // :8267/:8343's class. "We have no data" and "the answer is zero" are
    // different sentences, and the window is NAMED because this payload cannot
    // answer "has anybody ever come".
    orgService.getOverview.mockResolvedValue(
      overview({ month: { visitors: 0, members: 12, adoptionPct: 0 } }),
    );
    drawOverview();

    expect(await screen.findByText('Nobody has checked in in the last 8 weeks.')).toBeTruthy();
    expect(screen.queryByText('0%')).toBeNull();
    expect(screen.queryByText('0 people')).toBeNull();
  });

  // The tap's switch has left Settings (ROADMAP 16c): a gym that once turned it off
  // reads the same sentence, not a pointer at a switch that is no longer there.
  it('says the same to a gym that once switched the app button off', async () => {
    orgService.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, manualAttendanceEnabled: false }] },
    });
    orgService.getOverview.mockResolvedValue(
      overview({ month: { visitors: 0, members: 12, adoptionPct: 0 } }),
    );
    drawOverview();

    expect(await screen.findByText('Nobody has checked in in the last 8 weeks.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/switch is off|in Settings/);
  });

  it('draws no numbers at all for a gym nobody has joined — the join code is the screen', async () => {
    // §4.1's own edge: "org with 0 members ever → Overview IS the checklist +
    // poster CTA (no sad empty charts)".
    drawOverview(); // the default payload: no members, nothing recorded

    expect(within(await screen.findByTestId('join-code-card')).getByText('K7QM2X')).toBeTruthy();
    expect(screen.queryByText(/turning up/i)).toBeNull();
    expect(screen.queryByText(/Nobody has checked in/)).toBeNull();
  });

  it('offers a Try again when the numbers fail on their own, and never draws zeros over a failed read', async () => {
    orgService.getOverview.mockRejectedValue(apiError(500, 'server_error', 'Something went wrong.'));
    drawOverview();

    expect(await screen.findByText('Something went wrong.')).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
    // The rest of the screen is untouched — the numbers are one pane, not the
    // page.
    expect(within(screen.getByTestId('join-code-card')).getByText('K7QM2X')).toBeTruthy();
    expect(screen.queryByText(/turning up/i)).toBeNull();
  });

  it('takes the numbers away from a trainer their gym refused, and leaves them the screen', async () => {
    // The read is gated on `attendance.read` — default-on for all three roles
    // and one an owner may UNTICK (:28107 §2), so this 403 is reachable by a
    // real person. `isRetryable` says a 403 is permanent, so no Try again is
    // offered for a button that cannot work; §4b: they lose the NUMBERS, not
    // the screen.
    orgService.getOverview.mockRejectedValue(
      apiError(403, 'forbidden', "You can't see this gym's attendance."),
    );
    drawOverview();

    expect(within(await screen.findByTestId('join-code-card')).getByText('K7QM2X')).toBeTruthy();
    expect(screen.queryByText(/turning up/i)).toBeNull();
    expect(screen.queryByText("You can't see this gym's attendance.")).toBeNull();
    expect(screen.queryByText('Try again')).toBeNull();
  });

  it('names who came, with the times, and shows somebody who came twice as twice', async () => {
    // *"it should be like this many people came and then if wants to see details
    // can see this person with name … and if marked again then show came two
    // times again at this time"*.
    orgService.getOverview.mockResolvedValue(busy());
    orgService.getAttendanceDay.mockResolvedValue(
      attendanceDay({
        timezone: 'Asia/Kolkata',
        totals: { visits: 3, people: 2 },
        people: [
          attendee('u-owner', 'Kd Owner', [
            ['2026-09-02T04:02:00.000Z'],
            ['2026-09-02T11:31:00.000Z', 'outside_hours'],
          ]),
          attendee('u-test', 'Rita Sen', [['2026-09-02T11:37:00.000Z', 'outside_hours']]),
        ],
      }),
    );
    drawOverview();

    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    expect(screen.getByText('Rita Sen')).toBeTruthy();
    // Two chips for the person who came twice — "came again at this time",
    // which is what a chip per visit says without a sentence. The times are the
    // GYM's, on the gym's clock: 04:02 UTC is 09:32 in Kolkata.
    expect(screen.getByText('09:32')).toBeTruthy();
    expect(screen.getAllByText(/17:01/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/17:07/).length).toBeGreaterThan(0);
  });

  it('lets an owner fold the names away, and unfold them again', async () => {
    // KD, 2026-09-03: *"the drop down is not working i clcik here bu it does not
    // open close"* — found on the Attendance screen, and this list shipped with
    // the SAME wrong prop. `forceOpen` PINS a section open; `defaultOpen` seeds
    // it. **The assertion is the CLOSING**, because a case that only checks it
    // arrives open passes under the defect.
    orgService.getOverview.mockResolvedValue(busy());
    orgService.getAttendanceDay.mockResolvedValue(
      attendanceDay({
        totals: { visits: 1, people: 1 },
        people: [attendee('u-1', 'Kd Owner', [['2026-09-02T04:02:00.000Z']])],
      }),
    );
    drawOverview();

    const heading = await screen.findByRole('button', { name: /^Today's check-ins/ });
    expect(await screen.findByText('Kd Owner')).toBeTruthy();

    fireEvent.click(heading);
    expect(heading.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Kd Owner')).toBeNull();

    fireEvent.click(heading);
    expect(screen.getByText('Kd Owner')).toBeTruthy();
  });

  it('keeps the count the server sent above a preview that shows only a few', async () => {
    // THE BREAKAGE RULING 14 NAMES (:27992 §3): a screen right on six rows and
    // wrong on four hundred. The totals say 40 people while the page carries
    // six, which is an answer no honest day produces — so a screen that counted
    // its own rows prints 6, and the only way to pass is to draw what arrived.
    orgService.getOverview.mockResolvedValue(busy());
    orgService.getAttendanceDay.mockResolvedValue(
      attendanceDay({
        totals: { visits: 52, people: 40 },
        people: Array.from({ length: 6 }, (_, i) =>
          attendee(`u-${i}`, `Member ${i}`, [['2026-09-02T04:02:00.000Z']]),
        ),
        nextCursor: 'more',
      }),
    );
    drawOverview();

    // Five of the six are previewed, and the link carries the rest — 40 minus
    // the five on screen, off the server's own total.
    expect(await screen.findByText('Member 0')).toBeTruthy();
    expect(screen.queryByText('Member 5')).toBeNull();
    expect(screen.getByText(/View all \(35 more\)/)).toBeTruthy();
  });

  it('is a way in to the full day, not a dead end', async () => {
    // *"how can gym even get a correct information from it"* — a number an
    // owner cannot open is useless. The panel's header reaches the Attendance
    // screen, which has held the whole day since :29250.
    orgService.getOverview.mockResolvedValue(busy());
    drawOverview();

    const links = await screen.findAllByRole('link', { name: /attendance/i });
    expect(links.some((a) => a.getAttribute('href') === '/console/iron-house/attendance')).toBe(true);
  });

  it('loses the names and keeps every number when only the day read fails', async () => {
    // The names are a PREVIEW of a screen one click away, so their failure is
    // silent — a second error card for a list the owner can open themselves
    // would be noise beside the numbers' own failure, which IS reported.
    orgService.getOverview.mockResolvedValue(busy());
    orgService.getAttendanceDay.mockRejectedValue(offline());
    drawOverview();

    expect(await screen.findByText('77%')).toBeTruthy();
    expect(screen.queryByText('Who came today')).toBeNull();
    expect(screen.queryByText(/Couldn't reach the server/i)).toBeNull();
  });

  it('does not stack a second identical error card when the connection drops', async () => {
    // ROUND 2's Low-4, one pane later: when everything fails the same way, the
    // fix for two identical error cards was never to give the third and fourth
    // one each.
    orgService.getCodes.mockRejectedValue(offline());
    orgService.getMembers.mockRejectedValue(offline());
    orgService.getOverview.mockRejectedValue(offline());
    drawOverview();

    // The sentence offline actually produces — `errorText`'s own branch for a
    // request that never reached the server, which is the whole point: all
    // three panes fail with the SAME words, so a screen that drew one card each
    // would say it three times.
    const cards = await screen.findAllByText(/Couldn't reach the server/i);
    expect(cards).toHaveLength(1);
    expect(screen.getAllByText('Try again')).toHaveLength(1);
  });
});

// ── Join codes switched off (ROADMAP 3c; spec Part 3 §10.6) ──────────────────
// The server answers 410 `join_codes_retired` on the code and waiting-room routes.
// The console then draws "Bring your members in" where the code was, and no queue.
describe('join codes switched off', () => {
  const retired = () => apiError(410, 'join_codes_retired', 'Join codes have been switched off. People are now invited by email.');

  beforeEach(() => {
    orgService.getCodes.mockRejectedValue(retired());
    orgService.getApplications.mockRejectedValue(retired());
  });

  it('Overview shows "Add your members" with Import and Add, and no code, no code controls and no error', async () => {
    drawOverview();
    const card = await screen.findByTestId('bring-members-in');
    expect(within(card).getByRole('link', { name: 'Import members' }).getAttribute('href')).toBe('/console/iron-house/members?open=import');
    expect(within(card).getByRole('link', { name: 'Add member' }).getAttribute('href')).toBe('/console/iron-house/members?open=add');
    expect(screen.queryByTestId('join-code-card')).toBeNull();
    expect(screen.queryByText('New code')).toBeNull();
    expect(screen.queryByText(/join code/i)).toBeNull();
    expect(screen.queryByText(/Try again/)).toBeNull();
    expect(await screen.findByText(/Nobody has joined yet — invite your members\./)).toBeTruthy();
    expect(screen.queryByText(/share your code/i)).toBeNull();
  });

  it('Overview names no join code when the codes read fails for another reason', async () => {
    orgService.getCodes.mockRejectedValue({ response: { status: 500, data: {} } });
    drawOverview();
    expect(await screen.findByText("We couldn't load this part of your gym's page.")).toBeTruthy();
    expect(screen.queryByText(/join code/i)).toBeNull();
  });

  it('Overview draws the card for nobody who cannot keep the list', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer' }] } });
    drawOverview();
    expect(await screen.findByText('1 member in the app (you)')).toBeTruthy();
    expect(screen.queryByTestId('bring-members-in')).toBeNull();
  });

  it('Overview greys the card on a read-only gym', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, consoleReadOnly: true }] } });
    drawOverview();
    const card = await screen.findByTestId('bring-members-in');
    expect(within(card).queryAllByRole('link')).toHaveLength(0);
    expect(within(card).getByRole('button', { name: 'Import members' }).disabled).toBe(true);
  });

  it('Members tells a trainer only that people appear once they join: a trainer has no Your list to invite from', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer' }] } });
    orgService.getMembers.mockResolvedValue({ data: { items: [], nextCursor: null } });
    drawMembers();
    expect(await screen.findByText('No members use the app yet.')).toBeTruthy();
    expect(screen.getByText('They appear here once they join the app.')).toBeTruthy();
    expect(screen.queryByText(/from Your list/)).toBeNull();
  });

  it('Members draws no "Waiting to join" and no error over the retired queue', async () => {
    drawMembers();
    expect(await screen.findByText('Kd Owner')).toBeTruthy();
    await waitFor(() => expect(orgService.getApplications).toHaveBeenCalled());
    expect(screen.queryByText('Waiting to join')).toBeNull();
    expect(screen.queryByText(/couldn't check who's waiting/i)).toBeNull();
  });

  it('Members opens Import, or Add, when the card sent the person there', async () => {
    const listView = { data: { list: { hasList: true, version: 1, lastConfirmedAt: null, counts: { entries: 1, inApp: 0, canBeInvited: 1, noEmail: 0, former: 0 }, statuses: [], membershipTypes: [], paymentStatuses: [], fields: [], appWords: [] } } };
    const listPage = { data: { page: { total: 1, entries: [{ entryId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', fullName: 'Lena List', email: 'lena@members.example', phone: null, memberNumber: null, status: 'Active', membershipType: null, joinedOn: null, endsOn: null, endsOnKind: null, paymentStatus: null, dateOfBirth: null, formerAt: null, source: 'upload', inApp: false, invitation: null, app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Not invited yet', lineTone: 'plain' } }], cursor: null } } };
    orgService.getMemberList.mockResolvedValue(listView);
    orgService.getMemberListEntries.mockResolvedValue(listPage);
    drawAt('/console/iron-house/members?open=import', <Members />, '/console/:orgSlug/members');
    expect(await screen.findByTestId('member-import')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Your list' }).getAttribute('aria-selected')).toBe('true');
    cleanup();

    drawAt('/console/iron-house/members?open=add', <Members />, '/console/:orgSlug/members');
    expect(await screen.findByRole('dialog', { name: 'Add member' })).toBeTruthy();
  });
});

// REMOVE ONE PERSON IN THE APP, WITH PERSONAL TRAINING BOOKED FOR THEM (17e-iv-a).
describe('In the app: Remove names the personal training sessions it cancels', () => {
  const MARK = 'c'.repeat(64);
  const sessions = {
    count: 2,
    packSessions: 0,
    mark: MARK,
    sessions: [
      { id: '66666666-6666-4666-8666-000000000001', personName: 'Rita Sen', trainerName: 'Sam Trainer', localDate: '2026-10-09', localStartMinute: 600, minutes: 60, packSession: false },
      { id: '66666666-6666-4666-8666-000000000002', personName: 'Rita Sen', trainerName: null, localDate: '2026-10-12', localStartMinute: 540, minutes: 60, packSession: false },
    ],
  };
  const asks = () => Object.assign(new Error('refused'), { response: { status: 409, data: { error: 'pt_sessions_ending', message: 'This person has personal training sessions booked.', sessions } } });

  it('the press removes nobody and opens the box that names them; its own button sends their mark back', async () => {
    orgService.getMembers.mockResolvedValueOnce(page([ownerSeat, joinedMemberWithForbiddenExtras])).mockResolvedValue(page([ownerSeat]));
    orgService.removeMember.mockRejectedValueOnce(asks()).mockResolvedValueOnce({ data: { status: 'removed' } });
    drawMembers();
    const panel = await openInApp('Rita Sen');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    const box = within(await screen.findByTestId('pt-sessions-end-box'));
    expect(orgService.removeMember).toHaveBeenLastCalledWith('11111111-1111-4111-8111-111111111111', 'u2', { alsoStaff: false });
    expect(box.getByRole('heading', { name: '2 personal training sessions will be cancelled' })).toBeTruthy();
    expect(within(box.getByTestId('pt-sessions-ending')).getAllByRole('listitem')).toHaveLength(2);
    // No error sentence: it is a question, and she is still in the list behind.
    expect(screen.queryByText('This person has personal training sessions booked.')).toBeNull();
    expect(screen.getAllByText('Rita Sen').length).toBeGreaterThan(0);

    fireEvent.click(box.getByRole('button', { name: 'Remove and cancel 2 sessions' }));
    await waitFor(() => expect(orgService.removeMember).toHaveBeenCalledTimes(2));
    expect(orgService.removeMember).toHaveBeenLastCalledWith('11111111-1111-4111-8111-111111111111', 'u2', { alsoStaff: false, confirmPtSessions: MARK });
    await waitFor(() => expect(screen.queryByTestId('pt-sessions-end-box')).toBeNull());
    await waitFor(() => expect(screen.queryByText('Rita Sen')).toBeNull());
  });

  it("Don't remove keeps them, with nothing more sent", async () => {
    orgService.getMembers.mockResolvedValue(page([ownerSeat, joinedMemberWithForbiddenExtras]));
    orgService.removeMember.mockRejectedValue(asks());
    drawMembers();
    const panel = await openInApp('Rita Sen');
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    fireEvent.click(panel.getByRole('button', { name: 'Remove' }));
    const box = within(await screen.findByTestId('pt-sessions-end-box'));
    fireEvent.click(box.getByRole('button', { name: "Don't remove" }));
    expect(screen.queryByTestId('pt-sessions-end-box')).toBeNull();
    expect(orgService.removeMember).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('Rita Sen').length).toBeGreaterThan(0);
  });
});
