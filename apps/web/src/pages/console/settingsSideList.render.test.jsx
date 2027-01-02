// Settings' side list (V11-a): one section at a time, every section kept on the page, each
// with its line in the list, and every link from another page opening its own section.
// The mocks and the gym are settings.render.test.jsx's own.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { pickDay } from '../../test-pickers';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      // Settings says beside the phone, email and address when the website shows them (Q9-a); here it shows none.
      getGymPage: vi.fn(() => Promise.resolve({ data: { page: { shown: false } } })),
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
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;
const { leaveOr } = await import('../../components/console/leaveGuard');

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

    fireEvent.click(item("Opening hours"));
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
    // The server answers with the new name, as the real route does, and the console's quiet re-read
    // of the gym fails, so the page's copy of the gym stays the old one (round one, H1).
    orgService.updateOrg.mockResolvedValue({ data: { org: { ...ORG, name: 'Iron House North' }, postalAddress: null } });
    orgService.getMine.mockRejectedValue(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    fireEvent.click(save);
    await waitFor(() => expect(orgService.updateOrg).toHaveBeenCalledWith(ORG.id, { name: 'Iron House North' }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Gym name' }).value).toBe('Iron House North');
    await waitFor(() => expect(within(item('Gym details')).queryByText('Not saved')).toBeNull());
    expect(screen.queryByText("You have changes that aren't saved.")).toBeNull();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  // Round one, H2: the sections not redrawn yet are hidden the same way, so they are marked too.
  it('a change in an older section (Follow-up emails to leads) is marked Not saved, and leaving names it', async () => {
    render(
      <MemoryRouter initialEntries={['/console/iron-house/settings#follow-up-emails']}>
        <Link to="/console/iron-house/members">Members</Link>
        <Routes>
          <Route path="/console/:orgSlug/settings" element={<Settings />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(await screen.findByRole('textbox', { name: 'Replies go to' }), { target: { value: 'desk@ironhouse.com' } });
    await waitFor(() => expect(within(item('Follow-up emails to leads')).getByText('Not saved')).toBeTruthy());
    fireEvent.click(item('Gym details'));
    expect(within(item('Follow-up emails to leads')).getByText('Not saved')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Members' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Leave this page?' });
    expect(within(ask).getByText("You'll leave Settings, and your changes to Follow-up emails to leads won't be saved.")).toBeTruthy();
  });

  // Round one, L4: a closed date picked and not marked closed yet is a change too.
  it('a closed date picked and not marked closed is marked Not saved', async () => {
    drawAt('/console/iron-house/settings#opening-hours');
    await screen.findByLabelText('Date to close');
    pickDay('Date to close', '2027-01-25');
    await waitFor(() => expect(within(item("Opening hours")).getByText('Not saved')).toBeTruthy());
  });

  it('opening times chosen, another section opened, and back: still chosen, and Save opening hours sends them', async () => {
    orgService.setHours.mockResolvedValue({ data: { hours: { mode: 'open_24h', timezone: 'America/Chicago', week: [], closures: [] } } });
    drawAt('/console/iron-house/settings#opening-hours');
    fireEvent.click(await screen.findByRole('radio', { name: 'Open 24 hours' }));
    expect(within(item("Opening hours")).getByText('Not saved')).toBeTruthy();

    fireEvent.click(item('Contact details'));
    expect(screen.queryByRole('radio', { name: 'Open 24 hours' })).toBeNull();
    fireEvent.click(item("Opening hours"));
    expect(screen.getByRole('radio', { name: 'Open 24 hours' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save opening hours' }));
    await waitFor(() => expect(orgService.setHours).toHaveBeenCalledWith(ORG.id, { mode: 'open_24h' }));
    await waitFor(() => expect(within(item("Opening hours")).queryByText('Not saved')).toBeNull());
    expect(within(item("Opening hours")).getByText('Open 24 hours')).toBeTruthy();
  });

  it('a phone number typed, another section opened, and back: still there', async () => {
    drawAt('/console/iron-house/settings#member-contact');
    fireEvent.change(await screen.findByRole('textbox', { name: 'Phone number' }), { target: { value: '(512) 555-0142' } });
    fireEvent.click(item('Gym details'));
    fireEvent.click(item('Contact details'));
    expect(screen.getByRole('textbox', { name: 'Phone number' }).value).toBe('(512) 555-0142');
    expect(within(item('Contact details')).getByText('Not saved')).toBeTruthy();
  });
});

describe("Settings in the business's own word (33f-ii)", () => {
  /** Settings inside the console's own shell, which knows the business. Every section is on the page, shown or not. */
  const wholePage = async (orgType) => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, orgType }] } });
    render(
      <MemoryRouter initialEntries={['/console/iron-house/settings']}>
        <Routes>
          <Route path="/console/:orgSlug/settings" element={<ConsoleLayout><Settings /></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole('navigation', { name: 'Settings sections' });
    await waitFor(() => expect(screen.queryAllByText(/^Loading/)).toHaveLength(0));
    const named = [...document.body.querySelectorAll('[aria-label], [placeholder], [title]')].flatMap((el) => ['aria-label', 'placeholder', 'title'].map((a) => el.getAttribute(a) ?? ''));
    return [document.body.textContent, ...named].join('\n');
  };
  const PEOPLE = /(?<!staff |team )\b(member|client)s?\b(?! of staff)/gi;
  const said = (text) => [...new Set([...text.matchAll(PEOPLE)].map((m) => m[0].toLowerCase().replace(/s$/, '')))];

  it.each([['studio', 'client'], ['pilates_studio', 'client'], ['personal_trainer', 'client'], ['clinic', 'client'], ['gym', 'member'], ['yoga_studio', 'member']])('%s: only "%s", in every section', async (orgType, word) => {
    const text = await wholePage(orgType);
    expect(text.match(PEOPLE).length).toBeGreaterThan(10);
    expect(said(text)).toEqual([word]);
  });

  it('a gym opened after a studio reads members again', async () => {
    await wholePage('studio');
    cleanup();
    resetConsoleOrgs();
    expect(said(await wholePage('gym'))).toEqual(['member']);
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

  it('the side list is as tall as the window below it, and is measured again when the window changes', async () => {
    const was = window.innerHeight;
    drawAt();
    const list = await screen.findByRole('navigation', { name: 'Settings sections' });
    try {
      window.innerHeight = 700;
      fireEvent(window, new Event('resize'));
      expect(list.style.getPropertyValue('--fit')).toBe('676px');
      window.innerHeight = 500;
      fireEvent(window, new Event('resize'));
      expect(list.style.getPropertyValue('--fit')).toBe('476px');
    } finally {
      window.innerHeight = was;
    }
  });

  it('pressing a section shows it, lights it, and names it in the address', async () => {
    drawAt();
    fireEvent.click(await screen.findByRole('button', { name: /^Contact details/ }));
    expect(screen.getByRole('textbox', { name: 'Phone number' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Gym name' })).toBeNull();
    expect(lit().map((b) => b.textContent)).toEqual([expect.stringMatching(/^Contact details/)]);
  });

  it('every section has its line in the side list', async () => {
    drawAt();
    await screen.findByRole('textbox', { name: 'Gym name' });
    await waitFor(() => expect(within(item("Opening hours")).getByText('Not set yet')).toBeTruthy());
    expect(within(item('Gym details')).getByText(/^Austin · Chicago, United States · GMT-[56]$/)).toBeTruthy();
    expect(within(item('Contact details')).getByText(/^Not added yet. Your members have no phone number/)).toBeTruthy();
    // The groups, in their order.
    expect(screen.getAllByRole('list').map((l) => l.getAttribute('aria-labelledby'))).toEqual(
      expect.arrayContaining(['set-grp-gym', 'set-grp-members', 'set-grp-desk', 'set-grp-leads']),
    );
  });

  it("a section that fails to load says so in the side list while another is shown", async () => {
    orgService.getHours.mockRejectedValue(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    drawAt();
    await screen.findByRole('textbox', { name: 'Gym name' });
    await waitFor(() => expect(within(item("Opening hours")).getByText("Couldn't load")).toBeTruthy());
    fireEvent.click(item("Opening hours"));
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
    ['#opening-hours', /^Opening hours/],
    ['#member-contact', /^Contact details/],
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
    // The element the address names is drawn and on screen (Search's own check reads this list).
    // An agreement that does not exist is named by none, and Overdue payments is drawn once its rule
    // loads (not in these mocks); their section is shown all the same.
    if (!hash.startsWith('#agreement-') && hash !== '#overdue-bookings') {
      const named = document.getElementById(hash.slice(1));
      expect(named).not.toBeNull();
      expect(named.closest('.c-set-sec').hidden).toBe(false);
    }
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
    expect(within(ask).getByText("You'll leave Settings, and your changes to Gym details won't be saved.")).toBeTruthy();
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

// Round one, L1: what leaves the page by itself (a search result opened with Enter, Sign out) asks too.
describe('leaving by Search or Sign out with changes not saved', () => {
  it('asks first, and leaves only on Leave this page', async () => {
    drawAt();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Gym name' }), { target: { value: 'Iron House North' } });
    await waitFor(() => expect(within(item('Gym details')).getByText('Not saved')).toBeTruthy());
    const go = vi.fn();
    act(() => leaveOr(go));
    const ask = await screen.findByRole('alertdialog', { name: 'Leave this page?' });
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Stay here' }));
    expect(go).not.toHaveBeenCalled();
    act(() => leaveOr(go));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave this page' }));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('with nothing typed, leaves straight away', async () => {
    drawAt();
    await screen.findByRole('textbox', { name: 'Gym name' });
    const go = vi.fn();
    leaveOr(go);
    expect(go).toHaveBeenCalledTimes(1);
  });
});

// Round one, L3: Back to Settings goes back, so a phone's own Back then leaves Settings, never
// opening the section again.
describe('Back to Settings', () => {
  function GoBack() {
    const navigate = useNavigate();
    return (
      <button type="button" onClick={() => navigate(-1)}>
        Phone back
      </button>
    );
  }

  it('after a section pressed in the list, goes back to the list, and Back from there leaves', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/console/iron-house/members', '/console/iron-house/settings']} initialIndex={1}>
        <GoBack />
        <Routes>
          <Route path="/console/:orgSlug/settings" element={<Settings />} />
          <Route path="/console/:orgSlug/members" element={<p>The members page</p>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Opening hours/ }));
    await waitFor(() => expect(container.querySelector('.c-set').classList.contains('c-set-open')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
    await waitFor(() => expect(container.querySelector('.c-set').classList.contains('c-set-open')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Phone back' }));
    expect(await screen.findByText('The members page')).toBeTruthy();
  });
});
