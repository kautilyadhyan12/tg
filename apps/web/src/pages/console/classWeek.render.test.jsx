// THE CALENDAR TAB, AT THE SCREEN. ROADMAP 17b-ii-b-i, 17b-ii-w; Part 3 §13.3, §13.6.
//
// Only the network is mocked. The mutation cases assert what goes on the wire
// and what the screen draws from the server's answer — never only that a
// button was pressed.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { linesOf, pickLine, pickTime, pickedLine } from '../../test-pickers';

const api = {
  getMine: vi.fn(),
  getClasses: vi.fn(),
  getStaff: vi.fn(),
  getClassWeek: vi.fn(),
  getClassBookings: vi.fn(),
  markClassBooking: vi.fn(),
  removeClassBooking: vi.fn(),
  setClassDayOnline: vi.fn(),
  getClassDayOnline: vi.fn(),
  getMemberList: vi.fn(),
  getMemberListEntry: vi.fn(),
  getHeldMemberships: vi.fn(),
  getTerminalPayments: vi.fn(() => Promise.resolve({ data: { terminals: [], waiting: [] } })),
  changeClassDay: vi.fn(),
  cancelClassDay: vi.fn(),
  restoreClassDay: vi.fn(),
};
// Their tags and staff notes (5d) have their own tests in `memberNotes.render.test.jsx`.
vi.mock('./MemberNotes', () => ({ default: () => null }));

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  // The real `errorText`: the server's own sentence must reach the screen.
  return { ...actual, orgService: api };
});
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', displayName: 'Kd' }, logout: vi.fn(), loading: false }),
}));

const hours = { correctClasses: vi.fn() };
vi.mock('../../api/staffHoursApi', () => ({ staffHoursService: hours }));

const Classes = (await import('./Classes')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['members.read', 'schedule.manage', 'org.manage', 'staff.manage'],
  timezone: 'Europe/London',
  clockFormat: '24h',
  orgType: 'gym',
  subscription: { status: 'trialing' },
};

const day = (over) => ({
  id: 'x1',
  classTypeId: 't1',
  scheduleId: 's1',
  name: 'Spin',
  colour: 'teal',
  openGym: false,
  localDate: '2026-09-22',
  startMinute: 1080,
  startsAt: '2026-09-22T17:00:00.000Z',
  minutes: 45,
  places: 12,
  coachUserId: 'u8',
  coachName: 'Dana Okafor',
  status: 'scheduled',
  changedAlone: false,
  started: false,
  ...over,
});

const SPIN_TUE = day({});
const BOOKED = {
  response: {
    status: 409,
    data: {
      error: 'class_has_bookings',
      ending: {
        classes: 1,
        booked: 2,
        waiting: 1,
        mark: 'b'.repeat(64),
        people: [
          { id: '00000000-0000-4000-8000-000000000001', name: 'Asha Rao', initials: 'AR', waiting: false, className: 'Spin', localDate: '2026-09-22', localStartMinute: 1080 },
          { id: '00000000-0000-4000-8000-000000000002', name: 'Ben Okoro', initials: 'BO', waiting: false, className: 'Spin', localDate: '2026-09-22', localStartMinute: 1080 },
          { id: '00000000-0000-4000-8000-000000000003', name: 'Cy Diaz', initials: 'CD', waiting: true, className: 'Spin', localDate: '2026-09-22', localStartMinute: 1080 },
        ],
      },
    },
  },
};
const YOGA_WED = day({
  id: 'x2',
  classTypeId: 't2',
  scheduleId: 's2',
  name: 'Yoga',
  colour: 'blue',
  localDate: '2026-09-23',
  startMinute: 420,
  minutes: 60,
  places: null,
  coachUserId: null,
  coachName: null,
  status: 'cancelled',
});
const SPIN_FRI = day({ id: 'x3', localDate: '2026-09-25', startMinute: 1170, minutes: 90, places: 8, changedAlone: true });
const SPIN_MON = day({ id: 'x0', localDate: '2026-09-21', started: true });

const person = (n, name, over = {}) => ({
  bookingId: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
  name,
  initials: '',
  status: 'booked',
  membership: null,
  packCharged: null,
  entryId: null,
  at: '2026-09-20T09:00:00.000Z',
  ...over,
});
const bookings = (over = {}) => ({
  data: {
    sessionId: '00000000-0000-4000-8000-0000000000aa',
    className: 'Spin',
    startsAt: '2026-09-22T17:00:00.000Z',
    cancelled: false,
    places: 12,
    booked: [],
    waitlisted: [],
    lateCancelled: [],
    lateCancelledTotal: 0,
    ...over,
  },
});

const week = (over = {}) => ({
  data: {
    timezone: 'Europe/London',
    clockFormat: '24h',
    today: '2026-09-22',
    weekStart: '2026-09-21',
    lastWeekStart: '2026-11-09',
    sessions: [SPIN_MON, SPIN_TUE, YOGA_WED, SPIN_FRI],
    ...over,
  },
});

const timetable = () => ({
  data: {
    timezone: 'Europe/London',
    clockFormat: '24h',
    horizonDays: 56,
    entries: [],
    archived: [],
    archivedTotal: 0,
  },
});

beforeEach(() => {
  resetConsoleOrgs();
  api.getMine.mockReset().mockResolvedValue({ data: { orgs: [ORG], formerOrgs: [] } });
  api.getClasses.mockReset().mockResolvedValue(timetable());
  api.getStaff.mockReset().mockResolvedValue({
    data: { staff: [{ userId: 'u8', displayName: 'Dana Okafor', email: 'd@example.com', role: 'trainer' }] },
  });
  api.getClassWeek.mockReset().mockResolvedValue(week());
  api.getClassBookings.mockReset().mockResolvedValue(bookings());
  api.markClassBooking.mockReset().mockResolvedValue(bookings());
  api.removeClassBooking.mockReset().mockResolvedValue(bookings());
  api.setClassDayOnline.mockReset().mockResolvedValue(week());
  api.getClassDayOnline.mockReset().mockResolvedValue({ data: { classes: 1, booked: 7 } });
  api.changeClassDay.mockReset().mockResolvedValue(week());
  api.cancelClassDay.mockReset().mockResolvedValue(week());
  api.restoreClassDay.mockReset().mockResolvedValue(week());
});
afterEach(() => {
  cleanup();
  resetConsoleOrgs();
});

let lastSearch = '';
function Where() {
  lastSearch = useLocation().search;
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      browser back
    </button>
  );
}

const draw = (path = '/console/iron-house/classes?view=week', history = [path]) =>
  render(
    <MemoryRouter initialEntries={history} initialIndex={history.length - 1}>
      <Routes>
        <Route
          path="/console/:orgSlug/classes"
          element={
            <>
              <Classes />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

const openDay = async (label) => {
  fireEvent.click(await screen.findByRole('button', { name: label }));
};

// THE WORST THING THIS SCREEN'S WORDS COULD DO (17b-ii-w): a class cancelled
// for its members by a tap meant to shut a form, or cancelled without a question. The form's
// "Cancel" and "Cancel class" are never on the panel together.
describe('closing and backing out never change a class', () => {
  it('Cancel, the X and Keep it send nothing; only the second Cancel class cancels', async () => {
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('button', { name: 'Cancel class' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    expect(screen.getByText('Cancel Spin on Tue 22 Sep 2026 at 18:00?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));

    fireEvent.click(screen.getByRole('button', { name: 'Close this class' }));

    expect(api.changeClassDay).not.toHaveBeenCalled();
    expect(api.cancelClassDay).not.toHaveBeenCalled();
    expect(api.restoreClassDay).not.toHaveBeenCalled();

    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    expect(api.cancelClassDay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    await waitFor(() => expect(api.cancelClassDay).toHaveBeenCalledWith('g1', 'x1'));
  });
});

// WHO IS BOOKED (17c-iii). The worst this list could do: draw one class's people under
// another class, or word somebody waiting as booked.
describe('a class on the Calendar opens who is booked on it', () => {
  it('lists who is booked, the waitlist in its order and the late cancels, each under its own heading', async () => {
    api.getClassBookings.mockResolvedValue(
      bookings({
        booked: [
          person(1, 'Maya Shah', { membership: 'Gold Monthly', packCharged: false }),
          person(2, 'Leo Grant', { membership: '10 classes', packCharged: true }),
          person(3, null),
        ],
        waitlisted: [person(4, 'Tom Reed', { status: 'waitlisted' }), person(5, 'Sara Cole', { status: 'waitlisted' })],
        lateCancelled: [person(6, 'Ana Diaz', { status: 'late_cancelled' })],
        lateCancelledTotal: 1,
      }),
    );
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    expect(api.getClassBookings).toHaveBeenCalledWith('g1', 'x1');
    const groups = list.getAllByRole('list').map((ol) => within(ol).getAllByRole('listitem').map((li) => li.textContent));
    expect(list.getByText('Booked · 3 of 12 places')).toBeTruthy();
    expect(list.getByText('Waitlist · 2')).toBeTruthy();
    expect(list.getByText('Cancelled late · 1')).toBeTruthy();
    expect(groups).toEqual([
      ['Maya ShahGold Monthly', 'Leo Grant10 classes · 1 class used from this pack', 'No name'],
      ['1.Tom Reed', '2.Sara Cole'],
      ['Ana Diaz'],
    ]);
  });

  it("another class opened while the first one's list is still on its way never shows the first one's people", async () => {
    let answerSpin;
    api.getClassBookings.mockImplementation((_gym, id) =>
      id === 'x1'
        ? new Promise((resolve) => {
            answerSpin = resolve;
          })
        : Promise.resolve(bookings({ booked: [person(7, 'Friday Person')], places: 8 })),
    );
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    await waitFor(() => expect(answerSpin).toBeTypeOf('function'));
    await openDay('Spin on Fri 25 Sep 2026 at 19:30, changed');
    expect(await screen.findByText('Friday Person')).toBeTruthy();
    answerSpin(bookings({ booked: [person(1, 'Tuesday Person')] }));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Tuesday Person')).toBeNull();
    expect(screen.getByText('Booked · 1 of 8 places')).toBeTruthy();
  });

  it('says so when nobody has booked, and a class with no limit counts people without "places"', async () => {
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    expect(await screen.findByText('Nobody has booked this class yet.')).toBeTruthy();
    cleanup();
    resetConsoleOrgs();
    api.getClassBookings.mockResolvedValue(bookings({ places: null, booked: [person(1, 'Maya Shah')] }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    expect(await screen.findByText('Booked · 1')).toBeTruthy();
  });

  it('staff the server refuses are told who can see the list, and a cancelled class asks for none', async () => {
    api.getClassBookings.mockRejectedValue({ response: { status: 403, data: { error: 'forbidden', message: "Your role doesn't allow that." } } });
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    expect((await screen.findByTestId('class-bookings-refused')).textContent).toBe('Only this class’s coach and staff who can change classes see who is booked.');
    api.getClassBookings.mockClear();
    await openDay('Yoga on Wed 23 Sep 2026 at 07:00, cancelled');
    await screen.findByRole('button', { name: 'Un-cancel' });
    expect(api.getClassBookings).not.toHaveBeenCalled();
    expect(screen.queryByTestId('class-bookings')).toBeNull();
  });

  it("a name opens that person's page over the Calendar, only where the server sent their record, and closing it reads the list again", async () => {
    const MAYA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    api.getClassBookings.mockResolvedValue(bookings({ booked: [person(1, 'Maya Shah', { entryId: MAYA }), person(2, 'Leo Grant')] }));
    // The page's own reads are left pending: this test is about which person is asked for.
    const never = new Promise(() => {});
    api.getMemberList.mockReset().mockReturnValue(never);
    api.getMemberListEntry.mockReset().mockReturnValue(never);
    api.getHeldMemberships.mockReset().mockReturnValue(never);
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    // Leo is not on the gym's list: his name is words, not a button.
    expect(list.queryByRole('button', { name: 'Open Leo Grant' })).toBeNull();
    expect(list.getByText('Leo Grant')).toBeTruthy();
    expect(api.getMemberListEntry).not.toHaveBeenCalled();
    fireEvent.click(list.getByRole('button', { name: 'Open Maya Shah' }));
    await waitFor(() => expect(api.getMemberListEntry).toHaveBeenCalledWith('g1', MAYA));
    expect(api.getMemberList).toHaveBeenCalledWith('g1');
    // The page opens over the class's panel, which stays open under it.
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2));
    const page = screen.getAllByRole('dialog').find((d) => d.getAttribute('data-testid') !== 'class-day');
    expect(screen.getByTestId('class-bookings')).toBeTruthy();
    const before = api.getClassBookings.mock.calls.length;
    fireEvent.click(within(page).getAllByRole('button', { name: /close/i })[0]);
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    await waitFor(() => expect(api.getClassBookings.mock.calls.length).toBeGreaterThan(before));
    expect(api.getClassBookings).toHaveBeenLastCalledWith('g1', 'x1');
  });

  it('reads the list again after a save, since a bigger class takes people in from the waitlist', async () => {
    api.getClassBookings.mockResolvedValueOnce(bookings({ booked: [person(1, 'Maya Shah')], waitlisted: [person(4, 'Tom Reed', { status: 'waitlisted' })], places: 1 }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    expect(await screen.findByText('Waitlist · 1')).toBeTruthy();
    api.getClassBookings.mockResolvedValueOnce(bookings({ booked: [person(1, 'Maya Shah'), person(4, 'Tom Reed')], places: 12 }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Booked · 2 of 12 places')).toBeTruthy();
    expect(screen.queryByText('Waitlist · 1')).toBeNull();
    expect(api.getClassBookings).toHaveBeenCalledTimes(2);
  });
});

describe('the Calendar tab', () => {
  it('opens from the Classes list, reads the gym s current week, and keeps the tab in the address', async () => {
    draw('/console/iron-house/classes');
    fireEvent.click(await screen.findByRole('tab', { name: 'Calendar' }));
    await screen.findByText('21 – 27 Sep 2026');
    expect(api.getClassWeek).toHaveBeenCalledWith('g1', null);
    expect(lastSearch).toBe('?view=week');
  });

  it('a button on another page opens it on the week of the day it names; anything that is not a real day is this week (23d)', async () => {
    draw('/console/iron-house/classes?view=week&week=2026-10-09');
    await waitFor(() => expect(api.getClassWeek).toHaveBeenCalledWith('g1', '2026-10-09'));
    cleanup();
    api.getClassWeek.mockClear();
    draw('/console/iron-house/classes?view=week&week=2026-02-30');
    await waitFor(() => expect(api.getClassWeek).toHaveBeenCalledWith('g1', null));
    expect(api.getClassWeek).not.toHaveBeenCalledWith('g1', '2026-02-30');
  });

  it('draws each day with its classes, in the gym s own words', async () => {
    draw();
    await screen.findByText('21 – 27 Sep 2026');
    expect(screen.getByText('Tue 22 Sep · Today')).toBeTruthy();
    expect(screen.getByText('Sun 27 Sep')).toBeTruthy();
    const tuesday = screen.getByRole('button', { name: 'Spin on Tue 22 Sep 2026 at 18:00' });
    expect(within(tuesday).getByText('18:00 – 18:45')).toBeTruthy();
    expect(within(tuesday).getByText('12 places · Dana Okafor')).toBeTruthy();
    const wednesday = screen.getByRole('button', { name: 'Yoga on Wed 23 Sep 2026 at 07:00, cancelled' });
    expect(within(wednesday).getByText('Cancelled')).toBeTruthy();
    expect(within(wednesday).getByText('No limit')).toBeTruthy();
    const friday = screen.getByRole('button', {
      name: 'Spin on Fri 25 Sep 2026 at 19:30, changed',
    });
    expect(within(friday).getByText('Changed')).toBeTruthy();
  });

  it('steps between weeks, and never past the last week the server says is written', async () => {
    draw();
    await screen.findByText('21 – 27 Sep 2026');
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();

    api.getClassWeek.mockResolvedValueOnce(
      week({ weekStart: '2026-09-14', sessions: [] }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    await screen.findByText('14 – 20 Sep 2026');
    expect(api.getClassWeek).toHaveBeenLastCalledWith('g1', '2026-09-14');
    expect(screen.getByText('No classes this week.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Today' })).toBeTruthy();

    api.getClassWeek.mockResolvedValueOnce(week({ weekStart: '2026-11-09', sessions: [] }));
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await screen.findByText('9 – 15 Nov 2026');
    expect(screen.getByRole('button', { name: 'Next week' }).disabled).toBe(true);
  });

  it('on a Sunday with nothing left this week, says the next class and its button opens that week (33d-ii)', async () => {
    api.getClassWeek.mockResolvedValue(week({ today: '2026-12-27', weekStart: '2026-12-21', sessions: [], nextClassDay: '2027-01-04' }));
    draw();
    expect(await screen.findByText('No classes this week.')).toBeTruthy();
    api.getClassWeek.mockResolvedValueOnce(week({ today: '2026-12-27', weekStart: '2027-01-04' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next class: Mon 4 Jan' }));
    await screen.findByText('4 – 10 Jan 2027');
    expect(api.getClassWeek).toHaveBeenLastCalledWith('g1', '2027-01-04');
    expect(screen.queryByRole('button', { name: /^Next class/ })).toBeNull();
  });

  it('with no class to come, only says the week is empty', async () => {
    api.getClassWeek.mockResolvedValue(week({ sessions: [], nextClassDay: null }));
    draw();
    expect(await screen.findByText('No classes this week.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Next class/ })).toBeNull();
  });

  it('filters by class and by coach, including classes with nobody named', async () => {
    draw();
    await screen.findByText('21 – 27 Sep 2026');
    pickLine('Show which class', 'Yoga');
    expect(screen.queryByRole('button', { name: /^Spin on/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Yoga on/ })).toBeTruthy();

    pickLine('Show which class', 'All classes');
    pickLine('Show which coach', 'No coach');
    expect(screen.queryByRole('button', { name: /^Spin on/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Yoga on/ })).toBeTruthy();
  });
});

describe('one class on one date', () => {
  it('Cancel class asks first, sends the date, and then offers Un-cancel', async () => {
    api.cancelClassDay.mockResolvedValue(
      week({ sessions: [SPIN_MON, { ...SPIN_TUE, status: 'cancelled' }, YOGA_WED, SPIN_FRI] }),
    );
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    expect(api.cancelClassDay).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Cancel Spin on Tue 22 Sep 2026 at 18:00?',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    await waitFor(() => expect(api.cancelClassDay).toHaveBeenCalledWith('g1', 'x1'));
    expect(await screen.findByRole('button', { name: 'Un-cancel' })).toBeTruthy();
  });

  // 17c-ii-a: people booked on the class are named before it is cancelled.
  it('Cancel class with people booked: the box names them, Keep it cancels nothing, and its button sends their number', async () => {
    api.cancelClassDay.mockRejectedValueOnce(BOOKED).mockRejectedValueOnce(BOOKED);
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    expect(await screen.findByText('2 people are booked and 1 is on the waitlist')).toBeTruthy();
    expect(screen.getByText('Asha Rao')).toBeTruthy();
    expect(screen.getByText('Spin · Tue 22 Sep · 18:00 · On the waitlist')).toBeTruthy();
    expect(screen.getByText("Nobody else's bookings change.")).toBeTruthy();
    // A question, not a failure, and the first request confirmed nothing.
    expect(screen.queryByText("We couldn't save that.")).toBeNull();
    expect(api.cancelClassDay.mock.calls).toEqual([['g1', 'x1']]);
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByText('2 people are booked and 1 is on the waitlist')).toBeNull();
    expect(api.cancelClassDay).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Cancel class' })).toBeTruthy();

    api.cancelClassDay.mockResolvedValue(week({ sessions: [SPIN_MON, { ...SPIN_TUE, status: 'cancelled' }, YOGA_WED, SPIN_FRI] }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel class and end 3 bookings' }));
    await waitFor(() => expect(api.cancelClassDay).toHaveBeenLastCalledWith('g1', 'x1', 'b'.repeat(64)));
    expect(await screen.findByRole('button', { name: 'Un-cancel' })).toBeTruthy();
  });

  it('a move from this date with people booked: the box says who keeps their booking, and its button sends their number', async () => {
    api.changeClassDay.mockRejectedValueOnce(BOOKED);
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'This and future classes' }));
    pickTime('Start time', { hour: '19' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('2 people are booked and 1 is on the waitlist')).toBeTruthy();
    expect(screen.getByText("Bookings for classes before Tue 22 Sep don't change.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    // Changing the form takes the box away: it was about the old answer.
    pickTime('Start time', { hour: '20' });
    expect(screen.queryByText('2 people are booked and 1 is on the waitlist')).toBeNull();

    api.changeClassDay.mockRejectedValueOnce(BOOKED);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move time slot and end 3 bookings' }));
    await waitFor(() => expect(api.changeClassDay).toHaveBeenCalledTimes(3));
    expect(api.changeClassDay.mock.calls[2][2]).toEqual({
      scope: 'future',
      startMinute: 1200,
      minutes: 45,
      places: 12,
      coachUserId: 'u8',
      confirmBookings: 'b'.repeat(64),
    });
  });

  it('Un-cancel is one tap', async () => {
    draw();
    await openDay('Yoga on Wed 23 Sep 2026 at 07:00, cancelled');
    fireEvent.click(screen.getByRole('button', { name: 'Un-cancel' }));
    await waitFor(() => expect(api.restoreClassDay).toHaveBeenCalledWith('g1', 'x2', null));
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('Edit starts from that date s own numbers and sends all four', async () => {
    draw();
    await openDay('Spin on Fri 25 Sep 2026 at 19:30, changed');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Start time').value).toBe('19:30');
    // Kd, at the click-through: "there is no hour" — what it opens says which is which.
    fireEvent.click(screen.getByLabelText('Start time'));
    expect(screen.getByText('Hour')).toBeTruthy();
    expect(screen.getByText('Minute')).toBeTruthy();
    fireEvent.click(screen.getByText('Done'));
    expect(screen.getByLabelText('Length (minutes)').value).toBe('90');
    expect(screen.getByLabelText('Class size').value).toBe('8');
    expect(pickedLine('Coach (optional)')).toBe('Dana Okafor');

    fireEvent.change(screen.getByLabelText('Class size'), { target: { value: '15' } });
    fireEvent.click(screen.getByLabelText('No limit'));
    pickLine('Coach (optional)', 'No coach');
    // "This class only" unless the gym picks otherwise.
    expect(screen.getByRole('button', { name: 'This class only' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.changeClassDay).toHaveBeenCalled());
    expect(api.changeClassDay).toHaveBeenCalledWith('g1', 'x3', {
      scope: 'this',
      startMinute: 1170,
      minutes: 90,
      places: null,
      coachUserId: null,
    });
  });

  // 17b-ii-b-ii: the same form changes its time slot from this date.
  it('This and future classes sends the time slot s change from this date', async () => {
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'This and future classes' }));
    expect(screen.getByRole('button', { name: 'This and future classes' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    pickLine('Coach (optional)', 'No coach');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.changeClassDay).toHaveBeenCalled());
    expect(api.changeClassDay).toHaveBeenCalledWith('g1', 'x1', {
      scope: 'future',
      startMinute: 1080,
      minutes: 45,
      places: 12,
      coachUserId: null,
    });
  });

  it('asks before a move from this date replaces classes changed on their own: Go back sends nothing more, Move anyway sends the count', async () => {
    const asked = { response: { status: 409, data: { error: 'class_slot_replaces', replaces: 3 } } };
    api.changeClassDay.mockRejectedValueOnce(asked);
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'This and future classes' }));
    pickTime('Start time', { hour: '19' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText(
        /^3 classes from Tue.22.Sep on were changed or cancelled on their own\. Move anyway\?$/,
      ),
    ).toBeTruthy();
    // A question, not a failure: no error line, and the week is not re-read.
    expect(screen.queryByText("We couldn't save that.")).toBeNull();
    expect(api.getClassWeek).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText(/Move anyway\?/)).toBeNull();
    expect(api.changeClassDay).toHaveBeenCalledTimes(1);

    api.changeClassDay.mockRejectedValueOnce(asked);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/Move anyway\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Move anyway' }));
    await waitFor(() => expect(api.changeClassDay).toHaveBeenCalledTimes(3));
    expect(api.changeClassDay.mock.calls[2][2]).toEqual({
      scope: 'future',
      startMinute: 1140,
      minutes: 45,
      places: 12,
      coachUserId: 'u8',
      confirmReplace: 3,
    });
  });

  it('a date with no time slot behind it offers This class only and nothing else', async () => {
    api.getClassWeek.mockResolvedValue(week({ sessions: [{ ...SPIN_TUE, scheduleId: null }] }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('button', { name: 'This and future classes' })).toBeNull();
  });

  it('a class that has already started offers only who taught it', async () => {
    draw();
    await openDay('Spin on Mon 21 Sep 2026 at 18:00');
    expect(screen.getByText("This class has started, so its time and places can't be changed.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel class' })).toBeNull();
  });

  // ROADMAP 32b-i: a cover on the day is put right from the class itself.
  it('the coach of a class that has started is changed from the class, and the week is read again', async () => {
    hours.correctClasses.mockResolvedValue({ changed: 1 });
    api.getStaff.mockResolvedValue({
      data: { staff: [{ userId: 'u8', displayName: 'Dana Okafor', email: 'd@example.com', role: 'trainer' }, { userId: 'u9', displayName: 'Meera Shah', email: 'm@example.com', role: 'trainer' }] },
    });
    draw();
    await openDay('Spin on Mon 21 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Change coach' }));
    const box = within(screen.getByTestId('taught-box'));
    expect(box.queryByRole('radio', { name: /did not take place/ })).toBeNull();
    expect(box.getByText('Spin · Mon 21 Sep, 18:00')).toBeTruthy();
    fireEvent.click(box.getByRole('radio', { name: /Another staff member/ }));
    expect(linesOf('Staff member')).toEqual(['Choose a staff member', 'Meera Shah']);
    pickLine('Staff member', 'Meera Shah');
    const before = api.getClassWeek.mock.calls.length;
    fireEvent.click(box.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByTestId('taught-box')).toBeNull());
    expect(hours.correctClasses.mock.calls).toEqual([['g1', [{ id: 'x0', coachUserId: 'u8', held: true }], { by: 'coach', userId: 'u9' }]]);
    expect(await screen.findByText('Spin, Mon 21 Sep, 18:00 is now counted for Meera Shah.')).toBeTruthy();
    await waitFor(() => expect(api.getClassWeek.mock.calls.length).toBe(before + 1));
  });

  it('a gym with no live plan sees its week and nothing to press', async () => {
    api.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, consoleReadOnly: true }], formerOrgs: [] },
    });
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel class' })).toBeNull();
  });

  it('a refusal says the server s own sentence, and the week is read again', async () => {
    const sentence = "This class has already started, so it can't be changed now.";
    api.cancelClassDay.mockRejectedValue({
      response: { status: 409, data: { error: 'class_started', message: sentence, requestId: 'r' } },
    });
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    // The fresh week says it has started; the open day follows it.
    api.getClassWeek.mockResolvedValueOnce(
      week({ sessions: [SPIN_MON, { ...SPIN_TUE, started: true }, YOGA_WED, SPIN_FRI] }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    expect(await screen.findByText(sentence)).toBeTruthy();
    await waitFor(() => expect(api.getClassWeek).toHaveBeenLastCalledWith('g1', '2026-09-21'));
    expect(
      await screen.findByText("This class has started, so its time and places can't be changed."),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel class' })).toBeNull();
  });

  it('coming back to the list with the browser s Back reads the timetable again', async () => {
    draw('/console/iron-house/classes?view=week', [
      '/console/iron-house/classes',
      '/console/iron-house/classes?view=week',
    ]);
    await screen.findByText('21 – 27 Sep 2026');
    const before = api.getClasses.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'browser back' }));
    await waitFor(() => expect(api.getClasses.mock.calls.length).toBe(before + 1));
    expect(lastSearch).toBe('');
  });

  it('going back to the Classes list reads the timetable again', async () => {
    draw();
    await screen.findByText('21 – 27 Sep 2026');
    const before = api.getClasses.mock.calls.length;
    fireEvent.click(screen.getByRole('tab', { name: 'Classes' }));
    await waitFor(() => expect(api.getClasses.mock.calls.length).toBe(before + 1));
    expect(lastSearch).toBe('?view=list');
  });
});

const overSession = (n, over = {}) => ({
  id: `00000000-0000-4000-8000-00000000010${String(n)}`,
  trainerName: 'Priya Sharma',
  name: `Member ${String(n)}`,
  className: 'Sunrise Yoga',
  localDate: '2026-10-09',
  localStartMinute: 600,
  minutes: 60,
  ...over,
});
const OVER_MARK = 'a'.repeat(64);
const overSessions = (count, shown) => ({
  response: { status: 409, data: { error: 'class_over_pt_sessions', sessions: { count, mark: OVER_MARK, shown } } },
});

describe("a class on the Calendar saved over its coach's personal training sessions", () => {
  const TITLE = 'Priya Sharma has a personal training session at this time';

  it('Un-cancel names the session first, and Save anyway sends its mark', async () => {
    api.restoreClassDay.mockRejectedValueOnce(overSessions(1, [overSession(1, { name: 'Maya Lopez' })]));
    draw();
    await openDay('Yoga on Wed 23 Sep 2026 at 07:00, cancelled');
    fireEvent.click(screen.getByRole('button', { name: 'Un-cancel' }));
    expect(await screen.findByText(TITLE)).toBeTruthy();
    expect(screen.getByText('Maya Lopez')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Un-cancel' })).toBeNull();
    expect(api.restoreClassDay.mock.calls).toEqual([['g1', 'x2', null]]);

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(api.restoreClassDay).toHaveBeenCalledTimes(1);

    api.restoreClassDay.mockRejectedValueOnce(overSessions(1, [overSession(1, { name: 'Maya Lopez' })]));
    fireEvent.click(screen.getByRole('button', { name: 'Un-cancel' }));
    expect(await screen.findByText(/^If you un-cancel it, the class goes back on the calendar/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Un-cancel anyway' }));
    await waitFor(() => expect(api.restoreClassDay).toHaveBeenLastCalledWith('g1', 'x2', OVER_MARK));
    expect(api.restoreClassDay).toHaveBeenCalledTimes(3);
  });

  it('an edited class names the session where Save was, a change to the form takes the box away, and Save anyway sends the body with its mark', async () => {
    api.changeClassDay.mockRejectedValueOnce(overSessions(1, [overSession(1)]));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    pickTime('Start time', { hour: '19' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(TITLE);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    pickTime('Start time', { hour: '20' });
    expect(screen.queryByText(TITLE)).toBeNull();

    api.changeClassDay.mockRejectedValueOnce(overSessions(1, [overSession(1)]));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(api.changeClassDay).toHaveBeenCalledTimes(3));
    expect(api.changeClassDay.mock.calls[2][2]).toEqual({
      scope: 'this',
      startMinute: 1200,
      minutes: 45,
      places: 12,
      coachUserId: 'u8',
      confirmTrainerSessions: OVER_MARK,
    });
  });
});

// CAME OR NO-SHOW (17f). The worst this list could do: mark the wrong person, or show a
// mark the server did not make.
describe('a class that has started says who came, and staff can mark or change it', () => {
  const MAYA_ID = '00000000-0000-4000-8000-000000000101';
  const LEO_ID = '00000000-0000-4000-8000-000000000102';
  const leo = (over = {}) => person(2, 'Leo Grant', { status: 'no_show', membership: '10 classes', packCharged: true, ...over });
  const started = (over = {}) =>
    bookings({
      canMark: true,
      booked: [person(1, 'Maya Shah'), leo(), person(3, 'Ana Diaz', { status: 'attended' })],
      waitlisted: [person(4, 'Tom Reed', { status: 'waitlisted' })],
      ...over,
    });
  const markOf = (list, name) => within(list.getByRole('group', { name: `Did ${name} come?` }));

  it('before it starts there are no buttons, and somebody who checked in early reads Checked in', async () => {
    api.getClassBookings.mockResolvedValue(bookings({ canMark: false, booked: [person(1, 'Maya Shah'), person(3, 'Ana Diaz', { status: 'attended' })] }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    expect(list.queryByRole('group', { name: 'Did Maya Shah come?' })).toBeNull();
    expect(markOf(list, 'Ana Diaz').getByText('Checked in')).toBeTruthy();
    expect(list.queryAllByRole('button', { name: /came|no-show/i })).toEqual([]);
    expect(list.queryByText(/1 hour before the class/)).toBeNull();
  });

  it('each place says its mark; Attended sends that person and that mark, and the screen draws what the server answers', async () => {
    api.getClassBookings.mockResolvedValue(started());
    api.markClassBooking.mockResolvedValue(started({ booked: [person(1, 'Maya Shah', { status: 'attended' }), leo(), person(3, 'Ana Diaz', { status: 'attended' })] }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    expect(list.getByText(/Anyone who checks in from 1 hour before the class is marked Attended/)).toBeTruthy();
    expect(markOf(list, 'Maya Shah').getByText('Not marked yet')).toBeTruthy();
    expect(markOf(list, 'Leo Grant').getByText('No-show')).toBeTruthy();
    expect(list.getByText('The class stays used on their pack.')).toBeTruthy();
    expect(markOf(list, 'Ana Diaz').getByText('Attended')).toBeTruthy();
    // Nobody waiting is marked.
    expect(list.queryByRole('group', { name: 'Did Tom Reed come?' })).toBeNull();

    fireEvent.click(list.getByRole('button', { name: 'Mark Maya Shah as attended' }));
    await waitFor(() => expect(api.markClassBooking).toHaveBeenCalledWith('g1', 'x1', MAYA_ID, 'attended'));
    await waitFor(() => expect(markOf(list, 'Maya Shah').getByText('Attended')).toBeTruthy());
    expect(list.getByRole('button', { name: 'Change Maya Shah to no-show' })).toBeTruthy();
    expect(api.markClassBooking).toHaveBeenCalledTimes(1);
  });

  it('a no-show is changed to came for that person alone', async () => {
    api.getClassBookings.mockResolvedValue(started());
    api.markClassBooking.mockResolvedValue(started());
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    fireEvent.click(list.getByRole('button', { name: 'Change Leo Grant to attended' }));
    await waitFor(() => expect(api.markClassBooking).toHaveBeenCalledWith('g1', 'x1', LEO_ID, 'attended'));
    expect(api.markClassBooking).toHaveBeenCalledTimes(1);
  });

  it('a mark the server refuses says its sentence under that person, and the list is read again', async () => {
    api.getClassBookings.mockResolvedValue(started());
    api.markClassBooking.mockRejectedValue({
      response: { status: 409, data: { error: 'mark_cancelled', message: 'This class was cancelled, so nobody in it can be marked.' } },
    });
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    const reads = api.getClassBookings.mock.calls.length;
    fireEvent.click(list.getByRole('button', { name: 'Mark Maya Shah as a no-show' }));
    expect((await list.findByRole('alert')).textContent).toBe('This class was cancelled, so nobody in it can be marked.');
    await waitFor(() => expect(api.getClassBookings.mock.calls.length).toBeGreaterThan(reads));
    // Still as the server has it: not marked.
    expect(markOf(list, 'Maya Shah').getByText('Not marked yet')).toBeTruthy();
  });
});

// STAFF TAKE ONE PERSON OFF A CLASS (17g; Kd: a second confirmation, never on the first
// press). The worst this screen could do: remove somebody on one press, or the wrong person.
describe('Remove from class asks first', () => {
  const full = () =>
    bookings({
      canRemove: true,
      canMark: false,
      online: false,
      onlineLink: null,
      booked: [person(1, 'Maya Shah', { membership: '10 classes', packCharged: true }), person(2, 'Leo Grant')],
      waitlisted: [person(4, 'Tom Reed', { status: 'waitlisted' })],
    });
  const rowOf = (list, name) => within(list.getByText(name).closest('li'));

  it('the first press removes nobody and opens a box naming that person; Keep them sends nothing; Yes removes that one person', async () => {
    api.getClassBookings.mockResolvedValue(full());
    api.removeClassBooking.mockResolvedValue(bookings({ canRemove: true, canMark: false, booked: [person(2, 'Leo Grant'), person(4, 'Tom Reed')] }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));

    fireEvent.click(list.getByRole('button', { name: 'Remove Maya Shah from Spin' }));
    expect(api.removeClassBooking).not.toHaveBeenCalled();
    const box = within(list.getByRole('group', { name: 'Remove Maya Shah from Spin?' }));
    expect(box.getByText('Their place is cancelled. It is not counted as a late cancel.')).toBeTruthy();
    expect(box.getByText('The class goes back on their pack.')).toBeTruthy();
    expect(box.getByText('The free place goes to the waitlist, by your booking rules.')).toBeTruthy();
    expect(box.getByText('Nobody else in this class is changed.')).toBeTruthy();
    expect(box.getByText("The app doesn't tell them yet. Tell them yourself.")).toBeTruthy();
    // One box at a time, under its own person; nobody else's row has one.
    expect(list.getAllByTestId('class-remove-ask')).toHaveLength(1);
    expect(rowOf(list, 'Leo Grant').queryByTestId('class-remove-ask')).toBeNull();

    fireEvent.click(box.getByRole('button', { name: 'Keep them' }));
    expect(list.queryByTestId('class-remove-ask')).toBeNull();
    expect(api.removeClassBooking).not.toHaveBeenCalled();

    fireEvent.click(list.getByRole('button', { name: 'Remove Maya Shah from Spin' }));
    fireEvent.click(list.getByRole('button', { name: 'Yes, remove from class' }));
    await waitFor(() => expect(api.removeClassBooking).toHaveBeenCalledTimes(1));
    expect(api.removeClassBooking).toHaveBeenCalledWith('g1', 'x1', person(1, 'Maya Shah').bookingId);
    // The list is the server's answer: Maya gone, Tom moved in.
    await waitFor(() => expect(list.queryByText('Maya Shah')).toBeNull());
    expect(list.getByText('Booked · 2 of 12 places')).toBeTruthy();
    expect(list.queryByTestId('class-remove-ask')).toBeNull();
  });

  it('somebody waiting is removed from the waitlist, by their own box', async () => {
    api.getClassBookings.mockResolvedValue(full());
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    fireEvent.click(list.getByRole('button', { name: 'Remove Tom Reed from the waitlist' }));
    const box = within(list.getByRole('group', { name: 'Remove Tom Reed from the waitlist of Spin?' }));
    expect(box.getByText('They leave the waitlist. Nobody else moves.')).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: 'Yes, remove from waitlist' }));
    await waitFor(() => expect(api.removeClassBooking).toHaveBeenCalledWith('g1', 'x1', person(4, 'Tom Reed').bookingId));
  });

  it('no Remove button once the class has started, on a late cancel, or where the server does not say staff can', async () => {
    api.getClassBookings.mockResolvedValue(
      bookings({
        canRemove: false,
        canMark: true,
        booked: [person(1, 'Maya Shah')],
        lateCancelled: [person(6, 'Ana Diaz', { status: 'late_cancelled' })],
        lateCancelledTotal: 1,
      }),
    );
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    expect(list.getByText('Maya Shah')).toBeTruthy();
    expect(list.queryByTestId('class-remove')).toBeNull();
  });

  it('a removal the server refuses says the server’s sentence, closes the box and reads the list again', async () => {
    api.getClassBookings.mockResolvedValue(full());
    api.removeClassBooking.mockRejectedValue({
      response: { status: 409, data: { error: 'class_started', message: 'This class has already started. Mark them Attended or No-show instead.' } },
    });
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    const list = within(await screen.findByTestId('class-bookings'));
    fireEvent.click(list.getByRole('button', { name: 'Remove Leo Grant from Spin' }));
    const reads = api.getClassBookings.mock.calls.length;
    fireEvent.click(list.getByRole('button', { name: 'Yes, remove from class' }));
    expect(await list.findByText('This class has already started. Mark them Attended or No-show instead.')).toBeTruthy();
    await waitFor(() => expect(api.getClassBookings.mock.calls.length).toBe(reads + 1));
    expect(list.queryByTestId('class-remove-ask')).toBeNull();
    expect(list.getByText('Leo Grant')).toBeTruthy();
  });
});

// ONLINE CLASSES ON THE CALENDAR (17g).
describe('an online class on the Calendar', () => {
  const LINK = 'https://meet.google.com/abc-defg-hij';
  const online = (over = {}) => day({ online: true, onlineLink: LINK, onlineAlone: false, ended: false, ...over });

  it('is marked Online in the week, and opened it shows its link and a button to change it', async () => {
    api.getClassWeek.mockResolvedValue(week({ sessions: [online(), YOGA_WED] }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00, online');
    expect(screen.getByTestId('class-online').textContent).toBe('Online class · link added');
    const link = screen.getByRole('link', { name: LINK });
    expect(link.getAttribute('href')).toBe(LINK);
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');

    fireEvent.click(screen.getByRole('button', { name: 'Change link' }));
    const box = within(screen.getByRole('group', { name: 'Online class' }));
    expect(box.getByText('This changes this class only. It then keeps its own link when the time slot’s link changes.')).toBeTruthy();
    expect((await box.findByTestId('online-affected')).textContent).toBe('7 people are booked on this class.');
    expect(api.getClassDayOnline).toHaveBeenCalledWith('g1', 'x1');
    const NEW = 'https://meet.google.com/new-room-xyz';
    fireEvent.change(box.getByLabelText('Video link'), { target: { value: NEW } });
    api.setClassDayOnline.mockResolvedValue(week({ sessions: [online({ onlineLink: NEW, onlineAlone: true })] }));
    // Its Save is at the panel's foot, always in sight.
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.setClassDayOnline).toHaveBeenCalledWith('g1', 'x1', { online: true, onlineLink: NEW }));
    expect((await screen.findByRole('link', { name: NEW })).getAttribute('href')).toBe(NEW);
    expect(screen.queryByRole('group', { name: 'Online class' })).toBeNull();
  });

  it('at a business in London or the United States, the class panel says members on an iPhone cannot buy what includes it in the app; in India, where nothing is sold in the app, it does not (41l-ii, 41n)', async () => {
    const IPHONE_LINE = /^While this class is online, Apple's App Store rules stop members using an iPhone from buying or paying in the app/;
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, country: 'GB' }], formerOrgs: [] } });
    api.getClassWeek.mockResolvedValue(week({ sessions: [online(), YOGA_WED] }));
    const london = draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00, online');
    fireEvent.click(screen.getByRole('button', { name: 'Change link' }));
    const box = within(screen.getByRole('group', { name: 'Online class' }));
    expect(box.getByTestId('online-iphone').textContent).toMatch(IPHONE_LINE);
    london.unmount();

    resetConsoleOrgs();
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, country: 'US' }], formerOrgs: [] } });
    const us = draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00, online');
    fireEvent.click(screen.getByRole('button', { name: 'Change link' }));
    expect(within(screen.getByRole('group', { name: 'Online class' })).getByTestId('online-iphone').textContent).toMatch(IPHONE_LINE);
    us.unmount();

    resetConsoleOrgs();
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, country: 'IN' }], formerOrgs: [] } });
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00, online');
    fireEvent.click(screen.getByRole('button', { name: 'Change link' }));
    const inBox = within(screen.getByRole('group', { name: 'Online class' }));
    expect(inBox.getByLabelText('Video link')).toBeTruthy();
    expect(inBox.queryByTestId('online-iphone')).toBeNull();
  });

  it('with no link yet it says so and the button adds it; a class at the gym offers Add a video link', async () => {
    api.getClassWeek.mockResolvedValue(week({ sessions: [online({ onlineLink: null }), day({ id: 'x3', localDate: '2026-09-25' })] }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00, online');
    expect(screen.getByTestId('class-online').textContent).toBe('Online class · no link yet');
    expect(screen.queryByRole('link', { name: /^https:/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add the link' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close this class' }));
    await openDay('Spin on Fri 25 Sep 2026 at 18:00');
    expect(screen.queryByTestId('class-online')).toBeNull();
    // The count that cannot be read leaves the box as it is, with its other lines.
    api.getClassDayOnline.mockRejectedValue(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Add a video link' }));
    expect(screen.getByText("The app doesn't tell people who are already booked yet. Tell them yourself if this changes for them.")).toBeTruthy();
    expect(screen.queryByTestId('online-affected')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.setClassDayOnline).not.toHaveBeenCalled();
  });

  it('under way its link can still be changed; over, or cancelled, it cannot', async () => {
    api.getClassWeek.mockResolvedValue(
      week({
        sessions: [
          online({ started: true }),
          online({ id: 'x8', localDate: '2026-09-21', started: true, ended: true }),
          online({ id: 'x9', localDate: '2026-09-23', status: 'cancelled' }),
        ],
      }),
    );
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00, online');
    expect(screen.getByRole('button', { name: 'Change link' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close this class' }));
    await openDay('Spin on Mon 21 Sep 2026 at 18:00, online');
    expect(screen.queryByRole('button', { name: 'Change link' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close this class' }));
    // A cancelled class is not called online in the week, and shows no link.
    await openDay('Spin on Wed 23 Sep 2026 at 18:00, cancelled');
    expect(screen.queryByRole('button', { name: 'Change link' })).toBeNull();
    expect(screen.queryByRole('link', { name: /^https:/ })).toBeNull();
  });

  it('once it has started, the list says staff mark an online class themselves', async () => {
    api.getClassWeek.mockResolvedValue(week({ sessions: [online({ started: true })] }));
    api.getClassBookings.mockResolvedValue(bookings({ canMark: true, canRemove: false, online: true, onlineLink: LINK, booked: [person(1, 'Maya Shah')] }));
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00, online');
    const list = within(await screen.findByTestId('class-bookings'));
    expect(list.getByText('This is an online class, so the app marks nobody automatically. Mark each person Attended or No-show here.')).toBeTruthy();
    expect(list.queryByText(/Anyone who checks in from 1 hour/)).toBeNull();
  });
});

// V8, THE WORST THING (the plan's line): a class opened from the right acts on another class, another date or
// other people. Cancel class from a panel opened after another one cancels the class pressed last, on its date,
// and the box that names the bookings names that class and sends that class's number.
describe('a class opened from the right acts on that class only (V8)', () => {
  it('Cancel class, after another class was opened and closed, cancels only the class pressed', async () => {
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    expect(within(screen.getByTestId('class-day')).getByText('Tue 22 Sep · 18:00 – 18:45')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close this class' }));
    await openDay('Spin on Fri 25 Sep 2026 at 19:30, changed');
    const panel = within(screen.getByTestId('class-day'));
    expect(panel.getByText('Fri 25 Sep · 19:30 – 21:00')).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Cancel class' }));
    expect(panel.getByText('Cancel Spin on Fri 25 Sep 2026 at 19:30?')).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Cancel class' }));
    await waitFor(() => expect(api.cancelClassDay).toHaveBeenCalledTimes(1));
    expect(api.cancelClassDay).toHaveBeenCalledWith('g1', 'x3');
  });

  // While a panel is open the week behind it is covered, so a class is changed by closing one panel and pressing the next.
  it('with people booked, the box names the class pressed last, and its button sends that class s number and mark', async () => {
    api.cancelClassDay.mockRejectedValueOnce(BOOKED);
    draw();
    await openDay('Spin on Tue 22 Sep 2026 at 18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Close this class' }));
    await openDay('Spin on Fri 25 Sep 2026 at 19:30, changed');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class' }));
    fireEvent.click(within(screen.getByTestId('class-day')).getByRole('button', { name: 'Cancel class' }));
    const box = within(await screen.findByTestId('bookings-end'));
    expect(box.getByRole('heading', { name: 'Cancel this class?' })).toBeTruthy();
    expect(box.getByText('Spin · Fri 25 Sep · 19:30 – 21:00')).toBeTruthy();
    expect(box.getByText('Asha Rao')).toBeTruthy();
    expect(box.getByText('Cy Diaz')).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: 'Cancel class and end 3 bookings' }));
    await waitFor(() => expect(api.cancelClassDay).toHaveBeenCalledTimes(2));
    expect(api.cancelClassDay.mock.calls).toEqual([
      ['g1', 'x3'],
      ['g1', 'x3', 'b'.repeat(64)],
    ]);
  });
});

// CLAUDE.md §4, a busy day never stretches the page: a day of many classes lists its first five one under the
// other until View all; beside the other days (CSS, `consoleCss.test.js`) the week scrolls inside its box.
describe('a busy day on the Calendar (V8)', () => {
  it('a day of 12 classes shows five until View all, and View all shows every one', async () => {
    const many = Array.from({ length: 12 }, (_, i) => day({ id: `m${String(i)}`, localDate: '2026-09-24', startMinute: 360 + i * 60 }));
    api.getClassWeek.mockResolvedValue(week({ sessions: many }));
    draw();
    const all = await screen.findByRole('button', { name: 'View all 12 classes' });
    const cards = screen.getAllByRole('button', { name: /^Spin on Thu 24 Sep/ });
    expect(cards).toHaveLength(12);
    expect(cards.filter((c) => c.classList.contains('c-week-later'))).toHaveLength(7);
    expect(cards.slice(0, 5).some((c) => c.classList.contains('c-week-later'))).toBe(false);
    fireEvent.click(all);
    expect(screen.getAllByRole('button', { name: /^Spin on Thu 24 Sep/ }).filter((c) => c.classList.contains('c-week-later'))).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'View all 12 classes' })).toBeNull();
    // What opens closes again, in the same place (33f-ii).
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(screen.getAllByRole('button', { name: /^Spin on Thu 24 Sep/ }).filter((c) => c.classList.contains('c-week-later'))).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'View all 12 classes' })).toBeTruthy();
  });
});
