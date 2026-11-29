// Settings' side list (V11-a): one section at a time, every section kept on the page, each
// with its line in the list, and every link from another page opening its own section.
// The mocks and the gym are settings.render.test.jsx's own.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getMine: vi.fn(),
      updateOrg: vi.fn(),
      /** Staff left Settings for Members → Staff (23c-ii): these three are here so a
       *  test can show that Settings no longer reads them. */
      getStaff: vi.fn(),
      getStaffInvites: vi.fn(),
      getStaffRoles: vi.fn(),
      /** ADDED 2026-09-01 WHEN `Settings` GAINED THE OPENING-HOURS PANEL.
       *  Not a courtesy: that panel READS on mount, so without an entry here
       *  `orgService.getHours` is `undefined` and every test in this file dies
       *  on the call rather than on its own subject. **A fixture goes stale
       *  because the FUTURE ARRIVES** (:21157's own audit finding), and the
       *  honest default is `unset` — a gym in these fixtures has never been
       *  asked when it is open, so the panel draws its "you haven't said yet"
       *  arm and interferes with nothing. */
      getHours: vi.fn(() =>
        Promise.resolve({ data: { hours: { mode: 'unset', timezone: 'UTC', week: [], closures: [] } } }),
      ),
      setHours: vi.fn(),
      closeDay: vi.fn(),
      removeClosure: vi.fn(),
      /** Settings' follow-up emails box (20c-v) reads on mount too: a gym that never
       *  switched it on. */
      /** Settings' Refer a friend box (20e-ii-a) reads on mount too: a business that never switched it on. */
      getReferralSettings: vi.fn(() => Promise.resolve({ data: { settings: { on: false, member: null, friend: null, currency: null, memberLines: [] } } })),
      saveReferralSettings: vi.fn(),
      getLeadEmailSettings: vi.fn(() =>
        Promise.resolve({
          data: { settings: { sendForMe: false, replyTo: null, perMonth: 100, usedThisMonth: 0, hasPostalAddress: true, stopped: false, appSending: 'on' } },
        }),
      ),
      updateLeadEmailSettings: vi.fn(),
      /** Settings' class bookings box (17c-ii-a) reads on mount too: the starting values. */
      getBookingSettings: vi.fn(() =>
        Promise.resolve({ data: { settings: { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 1440, waitlistMax: 20 }, pt: { opensDays: 7, freeCancelMinutes: 120 } } }),
      ),
      updateBookingSettings: vi.fn(),
      /** Settings' automatic messages box (20b-i) reads on mount too: the starting values. */
      getMessageSettings: vi.fn(() =>
        Promise.resolve({
          data: {
            messages: ['welcome', 'birthday', 'milestone', 'miss_you'].map((kind) => ({ kind, on: true, ownLine: null })),
            missYouDays: 10,
            milestones: [50, 100],
            checkIn: true,
          },
        }),
      ),
      updateMessageSettings: vi.fn(),
      /** Settings' check-in devices box (16b-i) reads on mount too: a gym with none. */
      getCheckinDevices: vi.fn(() => Promise.resolve({ data: { devices: [] } })),
      /** Who can check in (16d) reads on mount too: a gym that never changed it. */
      // Settings' Waiver box (3e-i): a gym that has written none.
      getGymWaiver: vi.fn(() => Promise.resolve({ data: { waiver: null, inUse: false, people: 0, signed: 0 } })),

      getGymAgreement: vi.fn(() => Promise.resolve({ data: { agreement: null, inUse: false, signed: 0 } })),
      getDeletedForms: vi.fn(() => Promise.resolve({ data: { forms: [], total: 0, next: null, timezone: 'UTC' } })),
      getDeletedForm: vi.fn(),
      // Settings' Payments box (18d-i): a gym in a country Square serves, not connected.
      getGymPayments: vi.fn(() => Promise.resolve({ data: { payments: { availability: 'square', country: 'GB', canConnect: true, squareReady: true, square: null } } })),
      getCheckinRules: vi.fn(() => Promise.resolve({ data: { rules: { who: 'everyone', overdue: 'let_in', waiver: 'let_in' }, overdueAfterDays: 0 } })),
      previewCheckinRules: vi.fn(() =>
        Promise.resolve({ data: { rules: { who: 'everyone', overdue: 'let_in', waiver: 'let_in' }, listed: 0, stopped: 0, notListed: 0, people: [] } }),
      ),
      /** Memberships left Settings for a page of its own (23c-i): these two are here so a
       *  test can show that Settings no longer reads them. */
      getMembershipWords: vi.fn(() => Promise.resolve({ data: { words: [], types: [] } })),
      getMembershipTypes: vi.fn(() =>
        Promise.resolve({ data: { currency: 'USD', types: [], archived: [], archivedTotal: 0, classChoices: [] } }),
      ),
    },
  };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, logout: vi.fn() }),
}));

const { orgService } = await import('../../api/orgsApi');
// One store, shared by the shell and the screen inside it and re-read on window
// focus — so it survives `cleanup()` and must be emptied between tests.
const { resetConsoleOrgs } = await import('./consoleOrgs');
const Settings = (await import('./Settings')).default;

const ORG = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'iron-house',
  name: 'Iron House',
  city: 'Austin',
  // `country` arrived with migration `0014`; `myOrgSchema` defaults it to null,
  // so every row the console holds carries the key one way or the other.
  country: 'US',
  orgType: 'gym',
  timezone: 'America/Chicago',
  locale: 'en',
  currencyDisplay: 'USD',
  status: 'active',
  staffRole: 'owner',
  isMember: true,
  joinedAt: '2026-08-18T09:00:00.000Z',
  // `myOrgSchema` declares this with `.default(true)`, so — exactly like
  // `country` above — every row the console holds carries the key whether the
  // api sent it or not. Stated in the fixture rather than left to a coercion in
  // the panel, which would be a second spelling of one default (T3 round 1,
  // L-5).
  manualAttendanceEnabled: true,
};

const drawAt = (path = '/console/iron-house/settings') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/console/:orgSlug/settings" element={<Settings />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  resetConsoleOrgs();
  orgService.getMine.mockResolvedValue({ data: { orgs: [ORG] } });
  orgService.updateOrg.mockResolvedValue({ data: { org: ORG } });
  orgService.getHours.mockResolvedValue({ data: { hours: { mode: 'unset', timezone: 'UTC', week: [], closures: [] } } });
});

afterEach(() => {
  cleanup();
});

/** The side list's button for a section: its name starts with the section's title. */
const item = (title) => screen.getByRole('button', { name: new RegExp(`^${title}`) });
const lit = () => screen.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'true');

// THE WORST THING (V11-a's plan): an owner's change to their gym's details or hours lost when
// they look at another section, or its Save out of sight, so they leave thinking it saved.
describe('a change typed in one section is kept while staff look at another', () => {
  it("the gym's name typed, another section opened, and back: the name is still there, Not saved says so, and Save sends it", async () => {
    drawAt();
    const name = await screen.findByRole('textbox', { name: 'Gym name' });
    fireEvent.change(name, { target: { value: 'Iron House North' } });
    expect(within(item('Gym details')).getByText('Not saved')).toBeTruthy();

    fireEvent.click(item("When we're open"));
    // Out of sight while another section shows, and still on the page.
    expect(screen.queryByRole('textbox', { name: 'Gym name' })).toBeNull();
    expect(await screen.findByRole('radio', { name: 'Open 24 hours' })).toBeTruthy();
    expect(within(item('Gym details')).getByText('Not saved')).toBeTruthy();

    fireEvent.click(item('Gym details'));
    const back = screen.getByRole('textbox', { name: 'Gym name' });
    expect(back.value).toBe('Iron House North');
    expect(screen.getByText("You have changes that aren't saved.")).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(orgService.updateOrg).toHaveBeenCalledWith(ORG.id, { name: 'Iron House North' }));
  });

  it('opening times chosen, another section opened, and back: still chosen, and Save opening times sends them', async () => {
    orgService.setHours.mockResolvedValue({ data: { hours: { mode: 'open_24h', timezone: 'America/Chicago', week: [], closures: [] } } });
    drawAt('/console/iron-house/settings#opening-hours');
    fireEvent.click(await screen.findByRole('radio', { name: 'Open 24 hours' }));
    expect(within(item("When we're open")).getByText('Not saved')).toBeTruthy();

    fireEvent.click(item('How members reach you'));
    expect(screen.queryByRole('radio', { name: 'Open 24 hours' })).toBeNull();
    fireEvent.click(item("When we're open"));
    expect(screen.getByRole('radio', { name: 'Open 24 hours' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save opening times' }));
    await waitFor(() => expect(orgService.setHours).toHaveBeenCalledWith(ORG.id, { mode: 'open_24h' }));
    await waitFor(() => expect(within(item("When we're open")).queryByText('Not saved')).toBeNull());
    expect(within(item("When we're open")).getByText('Open 24 hours')).toBeTruthy();
  });

  it('a phone number typed, another section opened, and back: still there', async () => {
    drawAt('/console/iron-house/settings#member-contact');
    fireEvent.change(await screen.findByRole('textbox', { name: 'Phone number' }), { target: { value: '(512) 555-0142' } });
    fireEvent.click(item('Gym details'));
    fireEvent.click(item('How members reach you'));
    expect(screen.getByRole('textbox', { name: 'Phone number' }).value).toBe('(512) 555-0142');
    expect(within(item('How members reach you')).getByText('Not saved')).toBeTruthy();
  });
});

describe('one section at a time, beside the side list', () => {
  it('opens on the first section, lit, and the others are out of sight', async () => {
    drawAt();
    expect(await screen.findByRole('textbox', { name: 'Gym name' })).toBeTruthy();
    expect(lit().map((b) => b.textContent)).toEqual([expect.stringMatching(/^Gym details/)]);
    expect(screen.queryByRole('radio', { name: 'Open 24 hours' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Phone number' })).toBeNull();
  });

  it('pressing a section shows it, lights it, and names it in the address', async () => {
    drawAt();
    fireEvent.click(await screen.findByRole('button', { name: /^How members reach you/ }));
    expect(screen.getByRole('textbox', { name: 'Phone number' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Gym name' })).toBeNull();
    expect(lit().map((b) => b.textContent)).toEqual([expect.stringMatching(/^How members reach you/)]);
  });

  it('every section has its line in the side list', async () => {
    drawAt();
    await screen.findByRole('textbox', { name: 'Gym name' });
    await waitFor(() => expect(within(item("When we're open")).getByText('Not set yet')).toBeTruthy());
    expect(within(item('Gym details')).getByText('Austin · America/Chicago')).toBeTruthy();
    expect(within(item('How members reach you')).getByText(/^Not added yet. Your members have no phone number/)).toBeTruthy();
    // The groups, in their order.
    expect(screen.getAllByRole('list').map((l) => l.getAttribute('aria-labelledby'))).toEqual(
      expect.arrayContaining(['set-grp-gym', 'set-grp-members', 'set-grp-desk', 'set-grp-leads']),
    );
  });

  it("a section that fails to load says so in the side list while another is shown", async () => {
    orgService.getHours.mockRejectedValue(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    drawAt();
    await screen.findByRole('textbox', { name: 'Gym name' });
    await waitFor(() => expect(within(item("When we're open")).getByText("Couldn't load")).toBeTruthy());
    fireEvent.click(item("When we're open"));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

// Every link from another page keeps opening its exact section (Overview's Start here,
// Classes, a person's page, Payments' return from Square).
describe('a link to a section opens that section', () => {
  it.each([
    ['#gym-details', /^Gym details/],
    ['#postal-address', /^Gym details/],
    ['#country', /^Gym details/],
    ['#opening-hours', /^When we're open/],
    ['#member-contact', /^How members reach you/],
    ['#payments', /^Payments/],
    ['#automatic-messages', /^Automatic messages/],
    ['#refer-a-friend', /^Refer a friend/],
    ['#booking-rules', /^Booking rules/],
    ['#overdue-bookings', /^Booking rules/],
    ['#membership-agreement', /^Membership agreements/],
    ['#agreement-0a6c', /^Membership agreements/],
    ['#deleted-forms', /^Signed forms of deleted members/],
    ['#check-in-devices', /^Check-in devices/],
    ['#who-can-check-in', /^Who can check in/],
    ['#waiver', /^Waiver/],
    ['#follow-up-emails', /^Follow-up emails to leads/],
  ])('%s', async (hash, title) => {
    const { container } = drawAt(`/console/iron-house/settings${hash}`);
    await screen.findByRole('button', { name: title });
    expect(lit().map((b) => b.textContent)).toEqual([expect.stringMatching(title)]);
    // On a phone or tablet the section is the screen, not the list.
    expect(container.querySelector('.c-set').classList.contains('c-set-open')).toBe(true);
  });

  it('an address naming no section opens the list, with the first section beside it on a computer', async () => {
    const { container } = drawAt('/console/iron-house/settings#nothing-here');
    await screen.findByRole('textbox', { name: 'Gym name' });
    expect(lit().map((b) => b.textContent)).toEqual([expect.stringMatching(/^Gym details/)]);
    expect(container.querySelector('.c-set').classList.contains('c-set-open')).toBe(false);
  });

  it('Back to Settings returns a phone to the list', async () => {
    const { container } = drawAt('/console/iron-house/settings#opening-hours');
    await screen.findByRole('radio', { name: 'Open 24 hours' });
    expect(container.querySelector('.c-set').classList.contains('c-set-open')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
    await waitFor(() => expect(container.querySelector('.c-set').classList.contains('c-set-open')).toBe(false));
  });
});

// Board `Settings`: a link off the page with changes not saved asks in the middle first.
describe('leaving Settings with changes not saved', () => {
  const drawWithLinks = () =>
    render(
      <MemoryRouter initialEntries={['/console/iron-house/settings']}>
        <Link to="/console/iron-house/members">Members</Link>
        <Link to="/console/iron-house/settings#opening-hours">Opening hours</Link>
        <Routes>
          <Route path="/console/:orgSlug/settings" element={<Settings />} />
          <Route path="/console/:orgSlug/members" element={<p>The members page</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it('asks before a link to another page, and Stay here keeps what was typed', async () => {
    drawWithLinks();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Gym name' }), { target: { value: 'Iron House North' } });
    fireEvent.click(screen.getByRole('link', { name: 'Members' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Leave this page?' });
    expect(within(ask).getByText("You'll leave this page, and what you typed here won't be saved.")).toBeTruthy();
    expect(screen.queryByText('The members page')).toBeNull();
    fireEvent.click(within(ask).getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Gym name' }).value).toBe('Iron House North');
    expect(orgService.updateOrg).not.toHaveBeenCalled();
  });

  it('Leave this page goes there, and saves nothing', async () => {
    drawWithLinks();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Gym name' }), { target: { value: 'Iron House North' } });
    fireEvent.click(screen.getByRole('link', { name: 'Members' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave this page' }));
    expect(await screen.findByText('The members page')).toBeTruthy();
    expect(orgService.updateOrg).not.toHaveBeenCalled();
  });

  it('asks nothing with nothing typed, nor for another section of Settings', async () => {
    drawWithLinks();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Gym name' }), { target: { value: 'Iron House North' } });
    fireEvent.click(screen.getByRole('link', { name: 'Opening hours' }));
    expect(await screen.findByRole('radio', { name: 'Open 24 hours' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    cleanup();
    drawWithLinks();
    await screen.findByRole('textbox', { name: 'Gym name' });
    fireEvent.click(screen.getByRole('link', { name: 'Members' }));
    expect(await screen.findByText('The members page')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
