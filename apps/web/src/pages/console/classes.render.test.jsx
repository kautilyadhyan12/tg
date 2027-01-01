// THE CLASSES SCREEN, AT THE SCREEN. ROADMAP 17b-i, 17b-ii-w; Part 3 §13.3.
//
// Only the network is mocked; the nav gate reads `schedule.manage` from the
// same kept answer the screen resolves its gym from. The cases that save assert
// the BODY sent, not only that a call happened — a wrong body puts a number on
// a calendar that nobody typed.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { Link, MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { linesOf, pickLine, pickTime, pickedLine } from '../../test-pickers';

const api = {
  getMine: vi.fn(),
  getClasses: vi.fn(),
  createClass: vi.fn(),
  updateClass: vi.fn(),
  archiveClass: vi.fn(),
  addClassRepeat: vi.fn(),
  updateClassRepeat: vi.fn(),
  bulkEditClass: vi.fn(),
  stopClassRepeat: vi.fn(),
  restoreClass: vi.fn(),
  getStaff: vi.fn(),
  getBookingSettings: vi.fn(),
  setClassRepeatOnline: vi.fn(),
  getClassRepeatOnline: vi.fn(),
};
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: api, errorText: (_err, fallback) => fallback };
});
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', displayName: 'Kd' }, logout: vi.fn(), loading: false }),
}));

const Classes = (await import('./Classes')).default;
const { repeatDatesLine } = await import('./classesView');
const { addDays, closureDateLabel, gymToday } = await import('./hoursView');
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;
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

const YOGA = {
  id: 't1',
  name: 'Sunrise Yoga',
  description: 'Bring a mat.',
  minutes: 60,
  places: 20,
  coachUserId: 'u9',
  coachName: 'Priya Sharma',
  colour: 'blue',
  openGym: false,
  archivedAt: null,
};

const REPEAT = {
  id: 's1',
  classTypeId: 't1',
  weekdays: [1, 3],
  startMinute: 1110,
  startsOn: '2026-09-21',
  endsOn: null,
  // The time slot's own three, deliberately DIFFERENT from the class's
  // 60/20/Priya: a screen still reading the class would show the class's.
  minutes: 45,
  places: 12,
  coachUserId: 'u8',
  coachName: 'Dana Okafor',
  nextDates: ['2026-09-21', '2026-09-23', '2026-09-28', '2026-09-30'],
  sessionsAhead: 16,
  datesComplete: false,
  finished: false,
  startedToday: false,
};

const timetable = (over = {}) => ({
  data: {
    timezone: 'Europe/London',
    clockFormat: '24h',
    horizonDays: 56,
    entries: [{ type: YOGA, schedules: [REPEAT] }],
    archived: [],
    archivedTotal: 0,
    ...over,
  },
});

beforeEach(() => {
  resetConsoleOrgs();
  api.getMine.mockReset().mockResolvedValue({ data: { orgs: [ORG], formerOrgs: [] } });
  api.getClasses.mockReset().mockResolvedValue(timetable());
  api.createClass.mockReset().mockResolvedValue(timetable());
  api.updateClass.mockReset().mockResolvedValue(timetable());
  api.archiveClass
    .mockReset()
    .mockResolvedValue(timetable({ entries: [], archived: [YOGA], archivedTotal: 1 }));
  api.addClassRepeat.mockReset().mockResolvedValue(timetable());
  api.setClassRepeatOnline.mockReset().mockResolvedValue(timetable());
  api.getClassRepeatOnline.mockReset().mockResolvedValue({ data: { classes: 16, booked: 31 } });
  api.updateClassRepeat.mockReset().mockResolvedValue(timetable());
  api.bulkEditClass.mockReset().mockResolvedValue(timetable());
  api.stopClassRepeat.mockReset().mockResolvedValue(timetable({ entries: [{ type: YOGA, schedules: [] }] }));
  api.restoreClass.mockReset().mockResolvedValue(timetable());
  api.getStaff.mockReset().mockResolvedValue({
    data: { staff: [{ userId: 'u9', displayName: 'Priya Sharma', email: 'p@example.com', role: 'trainer' }] },
  });
});
afterEach(() => {
  cleanup();
  resetConsoleOrgs();
});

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
          { id: '00000000-0000-4000-8000-000000000001', name: 'Asha Rao', initials: 'AR', waiting: false, className: 'Sunrise Yoga', localDate: '2026-09-22', localStartMinute: 1080 },
          { id: '00000000-0000-4000-8000-000000000002', name: 'Ben Okoro', initials: 'BO', waiting: false, className: 'Sunrise Yoga', localDate: '2026-09-22', localStartMinute: 1080 },
          { id: '00000000-0000-4000-8000-000000000003', name: 'Cy Diaz', initials: 'CD', waiting: true, className: 'Sunrise Yoga', localDate: '2026-09-22', localStartMinute: 1080 },
        ],
      },
    },
  },
};

const drawScreen = () =>
  render(
    <MemoryRouter initialEntries={['/console/iron-house/classes?view=list']}>
      <Routes>
        <Route path="/console/:orgSlug/classes" element={<Classes />} />
      </Routes>
    </MemoryRouter>,
  );

const drawShell = () =>
  render(
    <MemoryRouter initialEntries={['/console/iron-house/classes']}>
      <Routes>
        <Route
          path="/console/:orgSlug/classes"
          element={<ConsoleLayout><div>screen</div></ConsoleLayout>}
        />
      </Routes>
    </MemoryRouter>,
  );

/** Pick a date the way a person does: open the calendar under the box named
 *  `label`, go forward a month at a time until the day is there, press it. */
const pickDate = (label, day) => {
  fireEvent.click(screen.getByRole('button', { name: label }));
  const dayName = closureDateLabel(day);
  for (let n = 0; n < 24 && screen.queryByRole('button', { name: dayName }) === null; n += 1) {
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
  }
  fireEvent.click(screen.getByRole('button', { name: dayName }));
};

/** The panel open from the right (V8), shut by the Cancel at its foot; a form holding changes is
 *  closed without saving when it asks. */
const closePanel = () => {
  fireEvent.click(within(screen.getByTestId('class-panel')).getByRole('button', { name: 'Cancel' }));
  const lose = screen.queryByRole('button', { name: 'Close without saving' });
  if (lose !== null) fireEvent.click(lose);
};

// A time slot's heading: its days as text, its time range in a span of its
// own that never breaks across lines.
const slotHeading = (text) =>
  screen.getByText((_, el) => el?.tagName === 'DIV' && el.textContent === text);

const withSlot = (slot) => timetable({ entries: [{ type: YOGA, schedules: [{ ...REPEAT, ...slot }] }] });

// THE WORST THING THIS SCREEN'S WORDS COULD DO (17b-ii-w): a button whose word
// does something else — classes taken off by a tap meant to shut a form, or a time
// slot's classes cleared without a question. A form's "Cancel" only shuts it, so
// what takes classes off never reads just "Cancel".
describe('closing and backing out never change the timetable', () => {
  const nothingSent = () => {
    for (const call of [
      api.createClass,
      api.updateClass,
      api.archiveClass,
      api.addClassRepeat,
      api.updateClassRepeat,
      api.stopClassRepeat,
      api.restoreClass,
    ]) {
      expect(call).not.toHaveBeenCalled();
    }
  };

  it('says the classes’ own booking rules, never personal training’s (17e-vi)', async () => {
    api.getBookingSettings.mockReset().mockResolvedValue({
      data: { settings: { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 1440, waitlistMax: 20 }, pt: { opensDays: 3, freeCancelMinutes: 1440 } },
    });
    drawScreen();
    expect(await screen.findByText('Members can book up to 7 days ahead and cancel for free until 2 hours before it starts.')).toBeTruthy();
    expect(screen.queryByText(/3 days ahead/)).toBeNull();
    api.getBookingSettings.mockReset();
  });

  it('every form closes with Cancel and sends nothing, and what takes classes off says so in full', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    // The page's own buttons, no form open: none reads just "Cancel".
    const bare = () => screen.queryAllByText('Cancel');
    expect(bare()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Cancel the Mon & Wed 18:30 time slot of Sunrise Yoga' }).textContent).toBe('Cancel time slot');

    // Each form is closed holding something it COULD save, so a Cancel wired to
    // Save would send it.
    fireEvent.click(screen.getByRole('button', { name: 'Add class' }));
    fireEvent.change(screen.getByPlaceholderText('Sunrise Yoga'), { target: { value: 'Spin' } });
    expect(screen.getByRole('button', { name: 'Add class' }).disabled).toBe(false);
    expect(bare()).toHaveLength(1);
    closePanel();
    expect(bare()).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Edit Sunrise Yoga' }));
    expect(bare()).toHaveLength(1);
    closePanel();
    expect(bare()).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Add time slot' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    expect(screen.getByRole('button', { name: 'Add time slot' }).disabled).toBe(false);
    expect(bare()).toHaveLength(1);
    closePanel();
    expect(bare()).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga' }));
    expect(bare()).toHaveLength(1);
    closePanel();
    expect(bare()).toEqual([]);

    nothingSent();
    expect(slotHeading('Mon & Wed · 18:30 – 19:15')).toBeTruthy();
  });

  it('Archive and a time slot s Cancel ask first, and Keep it sends nothing', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');

    fireEvent.click(screen.getByRole('button', { name: 'Archive Sunrise Yoga' }));
    expect(screen.getByText(/Archive Sunrise Yoga\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel the Mon & Wed 18:30 time slot of Sunrise Yoga' }));
    expect(screen.getByText(/Cancel the Mon & Wed 18:30 time slot\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));

    nothingSent();
    expect(screen.queryByText(/time slot\?/)).toBeNull();
  });
});

describe('the nav item', () => {
  it('appears in the console rail for somebody holding the privilege', async () => {
    drawShell();
    await waitFor(() => expect(screen.getAllByText('Classes').length).toBeGreaterThan(0));
  });

  // The tab asks for the POWER, not the job title (:11429).
  it('is absent for staff whose owner unticked it, even though they are staff', async () => {
    api.getMine.mockResolvedValue({
      data: {
        orgs: [{ ...ORG, staffRole: 'manager', privileges: ['members.read', 'attendance.read'] }],
        formerOrgs: [],
      },
    });
    drawShell();
    // Waited on a tab this staffer DOES hold, so the absence below is not
    // checked before the org row has arrived.
    await waitFor(() => expect(screen.getAllByText('Members').length).toBeGreaterThan(0));
    expect(screen.queryByText('Classes')).toBeNull();
  });
});

describe('reading the timetable', () => {
  it('says which clock the times are on, in gym words', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.getByRole('heading', { name: 'Classes' }).nextElementSibling.textContent).toMatch(/^Iron House · United Kingdom · GMT/);
    expect(screen.getByRole('tab', { name: /^Classes/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Calendar' })).toBeTruthy();
    // Struck by Kd on 2026-09-22 and 2026-09-23: nothing explains how dates are
    // written or what a class's numbers are for.
    expect(screen.queryByText(/weeks ahead/)).toBeNull();
    expect(screen.queryByText(/repeat/i)).toBeNull();
  });

  it('draws the class with its description, and not its defaults', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.getByText('Bring a mat.')).toBeTruthy();
    // 60 min · 20 places · Priya are what a NEW time slot starts from, not what
    // this class runs as; they live in the class's Edit form.
    expect(screen.queryByText(/20 places/)).toBeNull();
    expect(screen.queryByText(/Priya Sharma/)).toBeNull();
  });

  // Kd, at the click-through: a class and its time slots were hard to tell
  // apart. The class carries its own colour down its edge, as on the Calendar,
  // and its buttons say they are the class's.
  it('marks each class with its own colour, and names its buttons as the class s', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.getByTestId('class-colour').style.background).toBe('var(--cl-blue)');
    expect(screen.getByRole('heading', { name: 'Sunrise Yoga' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit Sunrise Yoga' }).textContent).toBe('Edit class');
    expect(screen.getByText('Time slots')).toBeTruthy();
  });

  it('draws each time slot with its own time range, places and coach', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(slotHeading('Mon & Wed · 18:30 – 19:15')).toBeTruthy();
    // On a phone the heading may wrap before the time, never inside it.
    expect(screen.getByText('18:30 – 19:15').className).toContain('whitespace-nowrap');
    expect(screen.getByText('12 places · Dana Okafor')).toBeTruthy();
  });

  it('says when the coach a time slot names is no longer this gym s staff', async () => {
    api.getClasses.mockResolvedValue(withSlot({ coachName: null }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.getByText("12 places · Coach no longer available")).toBeTruthy();
  });

  // The dates are the server's: the fixture's are not what "Mondays and
  // Wednesdays from today" would give.
  it('shows the next dates the server wrote, and never a count of them', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(
      screen.getByText('From 21 Sep 2026 · Next: Mon 21 Sep, Wed 23 Sep, Mon 28 Sep, Wed 30 Sep'),
    ).toBeTruthy();
    cleanup();

    api.getClasses.mockResolvedValue(
      withSlot({ endsOn: '2026-10-14', sessionsAhead: 7, datesComplete: true }),
    );
    drawScreen();
    await screen.findByText(
      '21 Sep – 14 Oct 2026 · Next: Mon 21 Sep, Wed 23 Sep, Mon 28 Sep, Wed 30 Sep',
    );
    cleanup();

    api.getClasses.mockResolvedValue(withSlot({ endsOn: '2027-09-20' }));
    drawScreen();
    await screen.findByText(
      '21 Sep 2026 – 20 Sep 2027 · Next: Mon 21 Sep, Wed 23 Sep, Mon 28 Sep, Wed 30 Sep',
    );
    expect(screen.queryByText(/on the calendar/)).toBeNull();
    expect(screen.queryByText(/ongoing|more to come|\+\d+ more/)).toBeNull();
  });

  it('says a time slot has ended, and lists no dates for it', async () => {
    api.getClasses.mockResolvedValue(
      withSlot({ startsOn: '2026-07-24', endsOn: '2026-08-23', nextDates: [], sessionsAhead: 0, finished: true }),
    );
    drawScreen();
    await screen.findByText('Ended 23 Aug 2026');
    expect(screen.queryByText(/Next:/)).toBeNull();
    expect(screen.queryByText(/yet/)).toBeNull();
  });

  it('shows only the start date of a time slot with nothing on the calendar yet', async () => {
    api.getClasses.mockResolvedValue(withSlot({ startsOn: '2027-01-04', nextDates: [], sessionsAhead: 0 }));
    drawScreen();
    await screen.findByText('From 4 Jan 2027');
    expect(screen.queryByText(/Next:/)).toBeNull();
  });

  // An unreadable page drawn as an empty one tells a gym with a full timetable
  // that it has none.
  it('tells a gym with no classes so, and a gym whose read failed that it failed', async () => {
    api.getClasses.mockResolvedValue(timetable({ entries: [] }));
    drawScreen();
    await screen.findByText('No classes yet.');
    // Its own button opens the same form as Add class, and sends nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Add your first class' }));
    expect(screen.getByRole('heading', { name: 'Add class' })).toBeTruthy();
    expect(api.createClass).not.toHaveBeenCalled();
    cleanup();

    api.getClasses.mockRejectedValue(new Error('down'));
    drawScreen();
    await screen.findByText("We couldn't load your timetable.");
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('No classes yet.')).toBeNull();
  });
});

describe('adding a class', () => {
  const openAddForm = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Add class' }));
    // The opener gives way to the form, whose own button has the same words.
    return screen.findByRole('button', { name: 'Add class' });
  };

  it('sends what the gym typed, as numbers, with the colour it picked', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openAddForm();
    expect(screen.getByRole('heading', { name: 'Add class' })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Sunrise Yoga'), { target: { value: 'Spin' } });
    fireEvent.change(screen.getByLabelText('Default length (minutes)'), { target: { value: '45' } });
    fireEvent.change(screen.getByLabelText('Default class size'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'red' }));
    fireEvent.click(save);

    await waitFor(() => expect(api.createClass).toHaveBeenCalledTimes(1));
    expect(api.createClass.mock.calls[0][1]).toEqual({
      name: 'Spin',
      description: '',
      minutes: 45,
      places: 12,
      coachUserId: null,
      colour: 'red',
      openGym: false,
    });
  });

  // The route REPLACES rather than merges, so "no limit" must be an explicit
  // null on the wire, never a missing key.
  it('sends no limit as an explicit null for an open-gym class', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openAddForm();

    fireEvent.change(screen.getByPlaceholderText('Sunrise Yoga'), { target: { value: 'Open Gym' } });
    fireEvent.click(screen.getByLabelText('No limit'));
    fireEvent.click(screen.getByLabelText('Open gym (not a taught class)'));
    fireEvent.click(save);

    await waitFor(() => expect(api.createClass).toHaveBeenCalledTimes(1));
    const body = api.createClass.mock.calls[0][1];
    expect(body.places).toBeNull();
    expect('places' in body).toBe(true);
    expect(body.openGym).toBe(true);
  });

  // 5f-iii: a studio's open session has the name its memberships use ("No classes, open
  // studio only"), on the tag of the list and on the tick of the form.
  it("a Pilates studio's open session is Open studio, on the list and in the form", async () => {
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, orgType: 'pilates_studio' }], formerOrgs: [] } });
    api.getClasses.mockResolvedValue(timetable({ entries: [{ type: { ...YOGA, openGym: true }, schedules: [REPEAT] }] }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.getByText('Open studio', { selector: '.c-tag' })).toBeTruthy();
    expect(screen.queryByText('Open gym')).toBeNull();
    await openAddForm();
    expect(screen.getByLabelText('Open studio (not a taught class)')).toBeTruthy();
    expect(screen.queryByLabelText('Open gym (not a taught class)')).toBeNull();
  });

  it('will not send a class the server would refuse, and says why', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openAddForm();
    expect(screen.getByText('Give the class a name.')).toBeTruthy();
    fireEvent.click(save);
    expect(api.createClass).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('Sunrise Yoga'), { target: { value: 'Spin' } });
    fireEvent.change(screen.getByLabelText('Default length (minutes)'), { target: { value: '4' } });
    expect(screen.getByText('Length must be 5 to 600 minutes.')).toBeTruthy();
    fireEvent.click(save);
    expect(api.createClass).not.toHaveBeenCalled();
  });

  it('offers this gym s own staff as the coach, and no coach as the default', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    await openAddForm();
    expect(pickedLine('Default coach (optional)')).toBe('No coach');
    expect(linesOf('Default coach (optional)')).toEqual(['No coach', 'Priya Sharma']);
  });

  // The coach list needs `staff.manage`, which somebody setting the timetable
  // need not hold; its failure is not this screen's failure.
  it('still works when the staff list is refused', async () => {
    api.getStaff.mockRejectedValue(new Error('403'));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    await openAddForm();
    expect(linesOf('Default coach (optional)')).toEqual(['No coach']);
    expect(screen.queryByText("We couldn't load your timetable.")).toBeNull();
  });
});

describe('adding a time slot', () => {
  const openSlotForm = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Add time slot' }));
    return screen.findByRole('button', { name: 'Add time slot' });
  };

  it('sends the days and the gym s clock time, leaving a blank end date off', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openSlotForm();
    expect(screen.getByRole('heading', { name: 'Add time slot' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thu' }));
    pickTime('Start time', { hour: '07', minute: '15' });
    pickDate('Start date', addDays(gymToday('Europe/London'), 8));
    fireEvent.click(save);

    await waitFor(() => expect(api.addClassRepeat).toHaveBeenCalledTimes(1));
    const [, typeId, body] = api.addClassRepeat.mock.calls[0];
    expect(typeId).toBe('t1');
    // Filled in from the class's defaults (60/20/Priya), not the other time
    // slot's 45/12/Dana, and sent outright (Kd, RULINGS 2026-09-22).
    expect(body).toEqual({
      weekdays: [2, 4],
      startMinute: 435,
      startsOn: addDays(gymToday('Europe/London'), 8),
      minutes: 60,
      places: 20,
      coachUserId: 'u9',
    });
    expect('endsOn' in body).toBe(false);
  });

  // The worst thing (33c-i): a class at another time than the one picked. Each end of the day, on both clocks.
  it.each([
    ['24h', { hour: '00', minute: '00' }, 0],
    ['24h', { hour: '12', minute: '05' }, 725],
    ['24h', { hour: '23', minute: '55' }, 1435],
    ['12h', { hour: '12', minute: '00', meridiem: 'AM' }, 0],
    ['12h', { hour: '12', minute: '30', meridiem: 'PM' }, 750],
    ['12h', { hour: '7', minute: '05', meridiem: 'AM' }, 425],
    ['12h', { hour: '7', minute: '05', meridiem: 'PM' }, 1145],
    ['12h', { hour: '11', minute: '55', meridiem: 'PM' }, 1435],
  ])('on a %s clock, %o is the minute sent', async (clockFormat, time, minute) => {
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, clockFormat }], formerOrgs: [] } });
    api.getClasses.mockResolvedValue(timetable({ clockFormat }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openSlotForm();
    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    pickTime('Start time', time);
    const said = screen.getByLabelText('Start time').textContent;
    expect(said).toBe(clockFormat === '24h' ? `${time.hour}:${time.minute}` : `${time.hour}:${time.minute} ${time.meridiem}`);
    fireEvent.click(save);
    await waitFor(() => expect(api.addClassRepeat).toHaveBeenCalledTimes(1));
    expect(api.addClassRepeat.mock.calls[0][2]).toMatchObject({ weekdays: [2], startMinute: minute });
  });

  // A class whose default coach has left: the server keeps the id and stops
  // naming them, and copying the id would be refused on the first Save.
  it('starts a new time slot with no coach when the class s coach has left', async () => {
    api.getClasses.mockResolvedValue(
      timetable({ entries: [{ type: { ...YOGA, coachName: null }, schedules: [REPEAT] }] }),
    );
    api.getStaff.mockResolvedValue({ data: { staff: [] } });
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openSlotForm();
    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    pickDate('Start date', addDays(gymToday('Europe/London'), 8));
    expect(screen.getByLabelText('Length (minutes)').value).toBe('60');
    expect(pickedLine('Coach (optional)')).toBe('No coach');
    fireEvent.click(save);

    await waitFor(() => expect(api.addClassRepeat).toHaveBeenCalledTimes(1));
    const [, , body] = api.addClassRepeat.mock.calls[0];
    expect(body).toMatchObject({ minutes: 60, places: 20, coachUserId: null });
  });

  it('lets the new time slot differ from its class, and sends what was typed', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openSlotForm();

    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    pickDate('Start date', addDays(gymToday('Europe/London'), 8));
    expect(screen.getByLabelText('Class size').value).toBe('20');
    fireEvent.change(screen.getByLabelText('Length (minutes)'), { target: { value: '90' } });
    fireEvent.click(screen.getByLabelText('No limit'));
    pickLine('Coach (optional)', 'No coach');
    fireEvent.click(save);

    await waitFor(() => expect(api.addClassRepeat).toHaveBeenCalledTimes(1));
    const [, , body] = api.addClassRepeat.mock.calls[0];
    expect(body).toMatchObject({ minutes: 90, places: null, coachUserId: null });
  });

  it('will not send a time slot that runs on no day', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openSlotForm();
    expect(screen.getByText('Pick at least one day of the week.')).toBeTruthy();
    fireEvent.click(save);
    expect(api.addClassRepeat).not.toHaveBeenCalled();
  });

  it('cancelling a time slot asks first, and the class stays', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const slotCancel = { name: 'Cancel the Mon & Wed 18:30 time slot of Sunrise Yoga' };
    fireEvent.click(screen.getByRole('button', slotCancel));

    expect(api.stopClassRepeat).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Cancel the Mon & Wed 18:30 time slot? Its upcoming classes come off the calendar.',
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(api.stopClassRepeat).not.toHaveBeenCalled();
    expect(slotHeading('Mon & Wed · 18:30 – 19:15')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', slotCancel));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel time slot' }));
    await waitFor(() => expect(api.stopClassRepeat).toHaveBeenCalledWith('g1', 's1'));
    await screen.findByText('No time slots yet.');
    expect(screen.getByText('Sunrise Yoga')).toBeTruthy();
  });
});

// The time slot is the live answer (Kd, RULINGS 2026-09-22): its form opens
// from the SLOT, never from its class.
describe('editing a time slot', () => {
  const openEdit = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga' }));

  // The fixture's next dates may be in the past by the time this runs, so the
  // date the form starts at is the gym's today, worked out the screen's way.
  const today = () => gymToday('Europe/London');

  it('opens filled in from the time slot, not its class, and sends its days, time and three fields from the date', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openEdit();

    expect((await screen.findByLabelText('Length (minutes)')).value).toBe('45');
    expect(screen.getByLabelText('Class size').value).toBe('12');
    expect(pickedLine('Coach (optional)')).toBe('Dana Okafor');
    expect(screen.getByLabelText('Start time').value).toBe('18:30');
    expect(screen.getByRole('button', { name: 'Mon' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Tue' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByLabelText('Update from').value).toBe(today());
    expect(
      screen.getByText(
        'Classes before this date stay as they are, and any marked Changed on the Calendar keep their own.',
      ),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Length (minutes)'), { target: { value: '30' } });
    pickLine('Coach (optional)', 'Priya Sharma');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.updateClassRepeat).toHaveBeenCalledTimes(1));
    const [gymId, scheduleId, body] = api.updateClassRepeat.mock.calls[0];
    expect(gymId).toBe('g1');
    expect(scheduleId).toBe('s1');
    // Every key, and no more: the route's schema is `.strict()`.
    expect(body).toEqual({
      updateFrom: today(),
      weekdays: [1, 3],
      startMinute: 1110,
      minutes: 30,
      places: 12,
      coachUserId: 'u9',
    });
    await waitFor(() => expect(screen.queryByLabelText('Update from')).toBeNull());
  });

  it('moves the time slot to new days and a new time from a later date', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openEdit();
    await screen.findByLabelText('Update from');

    fireEvent.click(screen.getByRole('button', { name: 'Fri' }));
    pickTime('Start time', { hour: '19', minute: '00' });
    const later = addDays(today(), 7);
    pickDate('Update from', later);
    // A move says only what is true of a move.
    expect(screen.getByText('Classes before this date stay as they are.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.updateClassRepeat).toHaveBeenCalledTimes(1));
    expect(api.updateClassRepeat.mock.calls[0][2]).toEqual({
      updateFrom: later,
      weekdays: [1, 3, 5],
      startMinute: 1140,
      minutes: 45,
      places: 12,
      coachUserId: 'u8',
    });
  });

  // Round one, H-2: no Edit on a time slot that has ended, and one that starts
  // past the calendar opens at its own first day and can be saved.
  it('offers no Edit on a time slot that has ended, and still offers its Cancel', async () => {
    api.getClasses.mockResolvedValue(withSlot({ endsOn: '2026-09-25', finished: true, nextDates: [] }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.queryByRole('button', { name: 'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel the Mon & Wed 18:30 time slot of Sunrise Yoga' })).toBeTruthy();
  });

  it('opens a time slot that starts past the calendar at its own first day, and saves from it', async () => {
    const first = addDays(today(), 90);
    api.getClasses.mockResolvedValue(withSlot({ startsOn: first, nextDates: [] }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openEdit();
    expect((await screen.findByLabelText('Update from')).value).toBe(first);
    fireEvent.change(screen.getByLabelText('Length (minutes)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateClassRepeat).toHaveBeenCalledTimes(1));
    expect(api.updateClassRepeat.mock.calls[0][2]).toMatchObject({ updateFrom: first, minutes: 30 });
  });

  // Round one, L-3: a refusal can mean the list is out of date.
  it('reads the list again after a refusal, and says so', async () => {
    api.updateClassRepeat.mockRejectedValueOnce({
      response: { status: 409, data: { error: 'class_update_from', message: 'Pick a date.' } },
    });
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(api.getClasses).toHaveBeenCalledTimes(1);
    openEdit();
    await screen.findByLabelText('Update from');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.getClasses).toHaveBeenCalledTimes(2));
    expect(screen.getByText("We couldn't save that.")).toBeTruthy();
  });

  it('asks before a move replaces classes changed on their own: Go back sends nothing, Move anyway sends the count', async () => {
    const asked = { response: { status: 409, data: { error: 'class_slot_replaces', replaces: 2 } } };
    api.updateClassRepeat.mockRejectedValueOnce(asked).mockRejectedValueOnce(asked);
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openEdit();
    await screen.findByLabelText('Update from');
    pickTime('Start time', { hour: '07' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    const question = await screen.findByText(/^2 classes from .+ on were changed or cancelled on their own\. Move anyway\?$/);
    expect(question).toBeTruthy();
    // The question stands where Save was, and it is not an error.
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByText("We couldn't save that.")).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText(/Move anyway\?/)).toBeNull();
    expect(api.updateClassRepeat).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/Move anyway\?/);
    // Changing the form takes the question away: it was about the old answer.
    fireEvent.change(screen.getByLabelText('Length (minutes)'), { target: { value: '50' } });
    expect(screen.queryByText(/Move anyway\?/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Length (minutes)'), { target: { value: '45' } });
    expect(api.updateClassRepeat).toHaveBeenCalledTimes(2);

    api.updateClassRepeat.mockRejectedValueOnce(asked);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/Move anyway\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Move anyway' }));
    await waitFor(() => expect(api.updateClassRepeat).toHaveBeenCalledTimes(4));
    expect(api.updateClassRepeat.mock.calls[3][2]).toMatchObject({ startMinute: 450, confirmReplace: 2 });
    expect(api.updateClassRepeat.mock.calls[2][2]).not.toHaveProperty('confirmReplace');
    await waitFor(() => expect(screen.queryByLabelText('Update from')).toBeNull());
  });

  it('sends nothing when the numbers are out of bounds', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openEdit();
    fireEvent.change(await screen.findByLabelText('Class size'), { target: { value: '0' } });
    expect(screen.getByText('Class size must be 1 to 500, or tick No limit.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(api.updateClassRepeat).not.toHaveBeenCalled();
  });
});

describe('bulk edit', () => {
  // A second time slot with values of its own, so a body that carried the
  // first one's would show.
  const MORNING = {
    ...REPEAT,
    id: 's2',
    weekdays: [2, 4],
    startMinute: 420,
    minutes: 30,
    places: 8,
    coachUserId: null,
    coachName: null,
  };
  const twoSlots = (morning = MORNING) =>
    timetable({ entries: [{ type: YOGA, schedules: [REPEAT, morning] }] });
  const openBulk = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Bulk edit the time slots of Sunrise Yoga' }));
  const today = () => gymToday('Europe/London');
  const tick = (name) => fireEvent.click(screen.getByRole('checkbox', { name }));

  it('is offered for a class with two or more time slots that can still change, and not otherwise', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.queryByRole('button', { name: /^Bulk edit/ })).toBeNull();
    cleanup();

    api.getClasses.mockResolvedValue(twoSlots({ ...MORNING, endsOn: '2026-09-25', finished: true, nextDates: [] }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.queryByRole('button', { name: /^Bulk edit/ })).toBeNull();
    cleanup();

    api.getClasses.mockResolvedValue(twoSlots());
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.getByRole('button', { name: 'Bulk edit the time slots of Sunrise Yoga' })).toBeTruthy();
  });

  it('opens with every time slot ticked and nothing to change, and sends only the ticked field for the ticked time slots', async () => {
    api.getClasses.mockResolvedValue(twoSlots());
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openBulk();

    expect((await screen.findByLabelText('Update from')).value).toBe(today());
    expect(screen.getByRole('checkbox', { name: /Mon & Wed/ }).checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: /Tue & Thu/ }).checked).toBe(true);
    // Nothing is ticked to change, so nothing can be sent.
    expect(screen.getByText('Tick what to change.')).toBeTruthy();
    expect(screen.queryByLabelText('Coach (optional)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(api.bulkEditClass).not.toHaveBeenCalled();

    tick('Change coach');
    pickLine('Coach (optional)', 'Priya Sharma');
    tick(/Tue & Thu/);
    const later = addDays(today(), 7);
    pickDate('Update from', later);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.bulkEditClass).toHaveBeenCalledTimes(1));
    const [gymId, typeId, body] = api.bulkEditClass.mock.calls[0];
    expect(gymId).toBe('g1');
    expect(typeId).toBe('t1');
    // Every key, and no more: the route's schema is `.strict()`.
    expect(body).toEqual({ scheduleIds: ['s1'], updateFrom: later, set: { coachUserId: 'u9' } });
    await waitFor(() => expect(screen.queryByLabelText('Update from')).toBeNull());
  });

  it('sends a new length and "no limit" as null, for both time slots', async () => {
    api.getClasses.mockResolvedValue(twoSlots());
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openBulk();
    await screen.findByLabelText('Update from');
    tick('Change length');
    fireEvent.change(screen.getByLabelText('Length (minutes)'), { target: { value: '50' } });
    tick('Change class size');
    tick('No limit');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.bulkEditClass).toHaveBeenCalledTimes(1));
    expect(api.bulkEditClass.mock.calls[0][2]).toEqual({
      scheduleIds: ['s1', 's2'],
      updateFrom: today(),
      set: { minutes: 50, places: null },
    });
  });

  it('sends nothing with no time slot ticked or a length out of bounds, and Close sends nothing', async () => {
    api.getClasses.mockResolvedValue(twoSlots());
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openBulk();
    await screen.findByLabelText('Update from');
    tick('Change length');
    fireEvent.change(screen.getByLabelText('Length (minutes)'), { target: { value: '2' } });
    expect(screen.getByText('Length must be 5 to 600 minutes.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Length (minutes)'), { target: { value: '50' } });
    tick(/Mon & Wed/);
    tick(/Tue & Thu/);
    expect(screen.getByText('Tick at least one time slot.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    closePanel();
    expect(screen.queryByLabelText('Update from')).toBeNull();
    expect(api.bulkEditClass).not.toHaveBeenCalled();
  });

  // Round one, L-1: the two halves of a time slot changed from a date read alike
  // but for their dates, so the form shows them.
  it('shows each time slot s dates, so the two halves of a changed one can be told apart', async () => {
    const split = addDays(today(), 10);
    const first = { ...REPEAT, endsOn: addDays(split, -1), datesComplete: true };
    const second = { ...REPEAT, id: 's3', startsOn: split, nextDates: [split] };
    api.getClasses.mockResolvedValue(timetable({ entries: [{ type: YOGA, schedules: [first, second] }] }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    openBulk();
    await screen.findByRole('button', { name: 'Update from' });
    const rows = screen.getAllByRole('checkbox', { name: /Mon & Wed/ }).map((t) => t.closest('label')?.textContent ?? '');
    expect(rows).toHaveLength(2);
    expect(repeatDatesLine(first)).not.toBe(repeatDatesLine(second));
    expect(rows[0]).toContain(repeatDatesLine(first));
    expect(rows[1]).toContain(repeatDatesLine(second));
  });

  it('reads the list again after a refusal, and says so', async () => {
    api.getClasses.mockResolvedValue(twoSlots());
    api.bulkEditClass.mockRejectedValueOnce({
      response: { status: 409, data: { error: 'class_update_from', message: 'Pick a date.' } },
    });
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(api.getClasses).toHaveBeenCalledTimes(1);
    openBulk();
    await screen.findByLabelText('Update from');
    tick('Change length');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.getClasses).toHaveBeenCalledTimes(2));
    expect(screen.getByText("We couldn't save that.")).toBeTruthy();
  });
});

describe('editing, archiving and restoring a class', () => {
  it('opens the form already filled in, with the defaults, and sends every field back', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sunrise Yoga' }));

    const name = await screen.findByPlaceholderText('Sunrise Yoga');
    expect(name.value).toBe('Sunrise Yoga');
    expect(screen.getByLabelText('Default length (minutes)').value).toBe('60');
    expect(screen.getByLabelText('Default class size').value).toBe('20');
    expect(pickedLine('Default coach (optional)')).toBe('Priya Sharma');

    fireEvent.change(name, { target: { value: 'Sunrise Yoga (Reformer)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.updateClass).toHaveBeenCalledTimes(1));
    const [, typeId, body] = api.updateClass.mock.calls[0];
    expect(typeId).toBe('t1');
    expect(body).toEqual({
      name: 'Sunrise Yoga (Reformer)',
      description: 'Bring a mat.',
      minutes: 60,
      places: 20,
      coachUserId: 'u9',
      colour: 'blue',
      openGym: false,
    });
  });

  // Kd, 2026-09-22: it asks in place, under the class it is asking about.
  it('asks before archiving a class, and Keep it sends nothing', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Archive Sunrise Yoga' }));

    expect(api.archiveClass).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Archive Sunrise Yoga? Its time slots are cancelled and its upcoming classes come off the calendar. You can restore the class later and add its time slots again.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Sunrise Yoga')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(api.archiveClass).not.toHaveBeenCalled();
    expect(screen.queryByText(/Archive Sunrise Yoga\?/)).toBeNull();
  });

  // 17c-ii-a: people booked on its coming classes are named before the class goes.
  it('archiving a class people have booked names them first; Keep it archives nothing, and its button sends their number', async () => {
    api.archiveClass.mockReset();
    api.archiveClass.mockRejectedValueOnce(BOOKED);
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Archive Sunrise Yoga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('2 people are booked and 1 is on the waitlist')).toBeTruthy();
    expect(screen.getByText('Ben Okoro')).toBeTruthy();
    expect(screen.getByText("Bookings for other classes and time slots don't change.")).toBeTruthy();
    expect(screen.queryByText("We couldn't save that.")).toBeNull();
    expect(api.archiveClass.mock.calls).toEqual([['g1', 't1']]);
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByText('2 people are booked and 1 is on the waitlist')).toBeNull();
    expect(screen.getByRole('button', { name: 'Archive Sunrise Yoga' })).toBeTruthy();
    expect(api.archiveClass).toHaveBeenCalledTimes(1);

    api.archiveClass.mockRejectedValueOnce(BOOKED).mockResolvedValue(timetable({ entries: [], archived: [YOGA], archivedTotal: 1 }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive Sunrise Yoga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Archive class and end 3 bookings' }));
    await waitFor(() => expect(api.archiveClass).toHaveBeenLastCalledWith('g1', 't1', 'b'.repeat(64)));
    expect(await screen.findByRole('heading', { name: 'Archived classes' })).toBeTruthy();
  });

  it('cancelling a time slot people have booked names them first, and its button sends their number', async () => {
    api.stopClassRepeat.mockReset();
    api.stopClassRepeat.mockRejectedValueOnce(BOOKED).mockResolvedValue(timetable({ entries: [{ type: YOGA, schedules: [] }] }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the Mon & Wed 18:30 time slot of Sunrise Yoga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel time slot' }));
    expect(await screen.findByText('2 people are booked and 1 is on the waitlist')).toBeTruthy();
    expect(api.stopClassRepeat.mock.calls).toEqual([['g1', 's1']]);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel time slot and end 3 bookings' }));
    await waitFor(() => expect(api.stopClassRepeat).toHaveBeenLastCalledWith('g1', 's1', 'b'.repeat(64)));
    await screen.findByText('No time slots yet.');
  });

  it('moving a time slot people have booked names them first, and its button sends their number with the move', async () => {
    api.updateClassRepeat.mockRejectedValueOnce(BOOKED);
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga' }));
    await screen.findByLabelText('Update from');
    pickTime('Start time', { hour: '07' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('2 people are booked and 1 is on the waitlist')).toBeTruthy();
    expect(screen.getByText(/^Bookings for classes before .+ don't change.$/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText('2 people are booked and 1 is on the waitlist')).toBeNull();
    expect(api.updateClassRepeat).toHaveBeenCalledTimes(1);

    api.updateClassRepeat.mockRejectedValueOnce(BOOKED);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move time slot and end 3 bookings' }));
    await waitFor(() => expect(api.updateClassRepeat).toHaveBeenCalledTimes(3));
    expect(api.updateClassRepeat.mock.calls[2][2]).toMatchObject({ startMinute: 450, confirmBookings: 'b'.repeat(64) });
  });

  it('archives a class and keeps it under Archived classes, by name', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Archive Sunrise Yoga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(api.archiveClass).toHaveBeenCalledWith('g1', 't1'));
    await screen.findByRole('heading', { name: 'Archived classes' });
    expect(screen.getByText('Sunrise Yoga')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Restore Sunrise Yoga' })).toBeTruthy();
    expect(screen.queryByText(/20 places/)).toBeNull();
  });

  // Round one, C/H-2 of 17b-i: the archived list is a PAGE, so the heading
  // prints the gym's real total and says when it shows only part of it.
  it('prints the real archived total, and says when it is showing a page of it', async () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ ...YOGA, id: `t${String(i)}`, name: `Old ${String(i)}` }));
    api.getClasses.mockResolvedValue(timetable({ entries: [], archived: many, archivedTotal: 341 }));
    drawScreen();
    await screen.findByText('341');
    screen.getByRole('heading', { name: 'Archived classes' });
    expect(screen.getByText("Showing the 200 most recent of 341. Older ones can't be shown here yet.")).toBeTruthy();
    cleanup();

    api.getClasses.mockResolvedValue(timetable({ entries: [], archived: [YOGA], archivedTotal: 1 }));
    drawScreen();
    await screen.findByRole('heading', { name: 'Archived classes' });
    expect(screen.queryByText(/most recent of/)).toBeNull();
  });

  // The server brings the class back with none of its time slots (they stay
  // cancelled), and the screen says so rather than showing old ones.
  it('restores an archived class with one tap, without its time slots', async () => {
    api.getClasses.mockResolvedValue(timetable({ entries: [], archived: [YOGA], archivedTotal: 1 }));
    api.restoreClass.mockResolvedValue(timetable({ entries: [{ type: YOGA, schedules: [] }] }));
    drawScreen();
    await screen.findByRole('heading', { name: 'Archived classes' });
    fireEvent.click(screen.getByRole('button', { name: 'Restore Sunrise Yoga' }));
    await waitFor(() => expect(api.restoreClass).toHaveBeenCalledWith('g1', 't1'));
    await screen.findByText('No time slots yet.');
  });

  it('prints the server s own sentence when a save is refused, and keeps the timetable', async () => {
    api.archiveClass.mockRejectedValue(new Error('nope'));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Archive Sunrise Yoga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    await screen.findByText("We couldn't save that.");
    expect(screen.getByText('Sunrise Yoga')).toBeTruthy();
  });
});

describe('who may change it', () => {
  // §4.2: staff of a lapsed gym see everything and change nothing (:23711).
  it('a lapsed gym reads its timetable and is offered no control', async () => {
    api.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, consoleReadOnly: true, subscription: null }], formerOrgs: [] },
    });
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.getByText(/needs a plan before anything here can be changed/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add class' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Sunrise Yoga' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add time slot' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archive Sunrise Yoga' })).toBeNull();
    expect(screen.queryByRole('button', { name: /time slot of Sunrise Yoga/ })).toBeNull();
  });

  it('a lapsed gym is not offered Restore either', async () => {
    api.getClasses.mockResolvedValue(timetable({ entries: [], archived: [YOGA], archivedTotal: 1 }));
    api.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, consoleReadOnly: true, subscription: null }], formerOrgs: [] },
    });
    drawScreen();
    await screen.findByRole('heading', { name: 'Archived classes' });
    expect(screen.getByText('Sunrise Yoga')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restore Sunrise Yoga' })).toBeNull();
  });

  // Hiding is not the enforcement (R3.3): somebody who types the address is
  // told why, not handed controls that would 403.
  it('somebody without the tick who types the address is told, not handed controls', async () => {
    api.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, staffRole: 'trainer', privileges: ['members.read'] }], formerOrgs: [] },
    });
    drawScreen();
    await screen.findByText(/role doesn't allow you to set the timetable/);
    expect(screen.queryByRole('button', { name: 'Add class' })).toBeNull();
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

describe("a class saved over its coach's personal training sessions", () => {
  const TITLE = 'Priya Sharma has a personal training session at this time';

  it('a new time slot names the session where Add was, Go back sends nothing, and Save anyway sends the same body with its mark', async () => {
    api.addClassRepeat.mockRejectedValueOnce(overSessions(1, [overSession(1, { name: 'Maya Lopez' })]));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Add time slot' }));
    const add = await screen.findByRole('button', { name: 'Add time slot' });
    fireEvent.click(screen.getByRole('button', { name: 'Fri' }));
    pickTime('Start time', { hour: '10', minute: '30' });
    fireEvent.click(add);

    expect(await screen.findByText(TITLE)).toBeTruthy();
    expect(screen.getByText('Maya Lopez')).toBeTruthy();
    expect(screen.getByText('Fri 9 Oct · 10:00 – 11:00')).toBeTruthy();
    expect(screen.getByText(/this session stays booked, so Priya Sharma would be in two places at once\. To move the session, cancel it/)).toBeTruthy();
    expect(screen.getByText("Saving doesn't cancel anybody's session or take anything off a pack.")).toBeTruthy();
    // The box stands where the form's own button was.
    expect(screen.queryByRole('button', { name: 'Add time slot' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(api.addClassRepeat).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Start time').value).toBe('10:30');

    api.addClassRepeat.mockRejectedValueOnce(overSessions(1, [overSession(1, { name: 'Maya Lopez' })]));
    fireEvent.click(screen.getByRole('button', { name: 'Add time slot' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(api.addClassRepeat).toHaveBeenCalledTimes(3));
    const first = api.addClassRepeat.mock.calls[0][2];
    expect(first).not.toHaveProperty('confirmTrainerSessions');
    expect(first).toMatchObject({ weekdays: [5], startMinute: 630 });
    expect(api.addClassRepeat.mock.calls[2][2]).toEqual({ ...first, confirmTrainerSessions: OVER_MARK });
    // Saved: the form has closed.
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Add time slot' })).toBeNull());
  });

  it('changing the form takes the question away: it was about what the form held then', async () => {
    api.addClassRepeat.mockRejectedValueOnce(overSessions(1, [overSession(1)]));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Add time slot' }));
    const add = await screen.findByRole('button', { name: 'Add time slot' });
    fireEvent.click(screen.getByRole('button', { name: 'Fri' }));
    fireEvent.click(add);
    await screen.findByText(TITLE);
    fireEvent.click(screen.getByRole('button', { name: 'Thu' }));
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(screen.getByRole('button', { name: 'Add time slot' })).toBeTruthy();
  });

  it('lists the first three of several, says how many more, and View all lists the rest', async () => {
    const five = [1, 2, 3, 4, 5].map((n) => overSession(n));
    api.addClassRepeat.mockRejectedValueOnce(overSessions(5, five));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Add time slot' }));
    const add = await screen.findByRole('button', { name: 'Add time slot' });
    fireEvent.click(screen.getByRole('button', { name: 'Fri' }));
    fireEvent.click(add);
    expect(await screen.findByText('Priya Sharma has 5 personal training sessions at these times')).toBeTruthy();
    // The page it sends staff to has a button (23d). It opens in this tab and leaves the
    // form being saved, so the press asks first.
    expect(screen.getByText(/cancel it on the Personal training page and book another time\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Personal training' }));
    const leave = screen.getByRole('link', { name: 'Leave this page' });
    expect(leave.getAttribute('href')).toBe('/console/iron-house/personal-training');
    expect(leave.getAttribute('target')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByRole('link', { name: 'Leave this page' })).toBeNull();
    expect(screen.getByTestId('over-sessions').children).toHaveLength(3);
    expect(screen.getByText(/and 2 more/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'View all' }));
    expect(screen.getByTestId('over-sessions').children).toHaveLength(5);
    expect(screen.queryByText(/and 2 more/)).toBeNull();
    expect(screen.getByText('Member 5')).toBeTruthy();
  });

  it('an edited time slot asks the same way, and Save anyway sends what Save sent with the mark', async () => {
    api.updateClassRepeat.mockRejectedValueOnce(overSessions(1, [overSession(1)]));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga' }));
    await screen.findByLabelText('Update from');
    pickLine('Coach (optional)', 'Priya Sharma');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(TITLE);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(api.updateClassRepeat).toHaveBeenCalledTimes(2));
    const first = api.updateClassRepeat.mock.calls[0][2];
    expect(first).toMatchObject({ coachUserId: 'u9' });
    expect(api.updateClassRepeat.mock.calls[1][2]).toEqual({ ...first, confirmTrainerSessions: OVER_MARK });
    await waitFor(() => expect(screen.queryByLabelText('Update from')).toBeNull());
  });

  it('an edited class asks the same way: an open-gym slot made a taught class', async () => {
    api.updateClass.mockRejectedValueOnce(overSessions(1, [overSession(1)]));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sunrise Yoga' }));
    const name = await screen.findByPlaceholderText('Sunrise Yoga');
    fireEvent.change(name, { target: { value: 'Sunrise Flow' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(TITLE);
    fireEvent.click(screen.getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(api.updateClass).toHaveBeenCalledTimes(2));
    expect(api.updateClass.mock.calls[1][2]).toEqual({ ...api.updateClass.mock.calls[0][2], confirmTrainerSessions: OVER_MARK });
  });

  it('a bulk edit asks the same way', async () => {
    const second = { ...REPEAT, id: 's2', weekdays: [2, 4], startMinute: 420 };
    api.getClasses.mockResolvedValue(timetable({ entries: [{ type: YOGA, schedules: [REPEAT, second] }] }));
    api.bulkEditClass.mockRejectedValueOnce(overSessions(2, [overSession(1), overSession(2, { trainerName: 'Dana Okafor' })]));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Bulk edit the time slots of Sunrise Yoga' }));
    await screen.findByLabelText('Update from');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Change length' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    // Two coaches, so the title names nobody and each line says whose session it is.
    expect(await screen.findByText('2 personal training sessions are booked at these times')).toBeTruthy();
    expect(screen.getByText('Fri 9 Oct · 10:00 – 11:00 · with Dana Okafor')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(api.bulkEditClass).toHaveBeenCalledTimes(2));
    expect(api.bulkEditClass.mock.calls[1][2]).toEqual({ ...api.bulkEditClass.mock.calls[0][2], confirmTrainerSessions: OVER_MARK });
  });
});

// ONLINE CLASSES (17g): the tick and the gym's own video link, on a new time slot and
// on one already running.
describe('an online time slot', () => {
  const LINK = 'https://us02web.zoom.us/j/81234567890?pwd=abc';
  const openSlotForm = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Add time slot' }));
    return screen.findByRole('button', { name: 'Add time slot' });
  };

  it('a new time slot ticked Online sends the tick and the link; a bad link is said and nothing is sent', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const save = await openSlotForm();
    fireEvent.click(screen.getByRole('button', { name: 'Tue' }));
    // Nothing about a link until the box is ticked.
    expect(screen.queryByLabelText('Video link')).toBeNull();
    fireEvent.click(screen.getByLabelText('Online class'));
    expect(screen.getByText('People who are booked see the link in the app from 30 minutes before the class until it ends. No other member sees it.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Video link'), { target: { value: 'zoom.us/j/81234567890' } });
    expect(screen.getByText('Paste the whole link, starting with https://')).toBeTruthy();
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(api.addClassRepeat).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Video link'), { target: { value: LINK } });
    expect(screen.queryByText('Paste the whole link, starting with https://')).toBeNull();
    fireEvent.click(save);
    await waitFor(() => expect(api.addClassRepeat).toHaveBeenCalledTimes(1));
    expect(api.addClassRepeat.mock.calls[0][2]).toMatchObject({ weekdays: [2], online: true, onlineLink: LINK });
  });

  it('ticked Online at a business in London or the United States, the form says members on an iPhone cannot buy what includes it in the app; in India, where nothing is sold in the app, it does not (41n)', async () => {
    const IPHONE_LINE = /^While this class is online, Apple's App Store rules stop members using an iPhone from buying or paying in the app/;
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, country: 'GB' }], formerOrgs: [] } });
    const london = drawScreen();
    await screen.findByText('Sunrise Yoga');
    await openSlotForm();
    expect(screen.queryByText(IPHONE_LINE)).toBeNull();
    fireEvent.click(screen.getByLabelText('Online class'));
    expect(screen.getByTestId('online-iphone').textContent).toMatch(IPHONE_LINE);
    // The box under a running time slot says it too.
    fireEvent.click(screen.getByRole('button', { name: /^Add a video link: the / }));
    const box = within(screen.getByRole('group', { name: 'Online class' }));
    fireEvent.click(box.getByLabelText('Online class'));
    expect(box.getByTestId('online-iphone').textContent).toMatch(IPHONE_LINE);
    london.unmount();

    resetConsoleOrgs();
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, country: 'US' }], formerOrgs: [] } });
    const us = drawScreen();
    await screen.findByText('Sunrise Yoga');
    await openSlotForm();
    fireEvent.click(screen.getByLabelText('Online class'));
    expect(screen.getByTestId('online-iphone').textContent).toMatch(IPHONE_LINE);
    us.unmount();

    resetConsoleOrgs();
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, country: 'IN' }], formerOrgs: [] } });
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    await openSlotForm();
    fireEvent.click(screen.getByLabelText('Online class'));
    expect(screen.getByText('People who are booked see the link in the app from 30 minutes before the class until it ends. No other member sees it.')).toBeTruthy();
    expect(screen.queryByTestId('online-iphone')).toBeNull();
  });

  it('a time slot at the gym offers Add a video link; Close sends nothing, Save sends the tick and the link', async () => {
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    expect(screen.queryByText(/Online class ·/)).toBeNull();
    const open = () => fireEvent.click(screen.getByRole('button', { name: /^Add a video link: the / }));
    open();
    const box = within(screen.getByRole('group', { name: 'Online class' }));
    expect(box.getByText('This changes every coming class of this time slot, except a class you gave a link of its own.')).toBeTruthy();
    expect(box.getByText("The app doesn't tell people who are already booked yet. Tell them yourself if this changes for them.")).toBeTruthy();
    // How many it reaches, read from the server as the box opens.
    expect((await box.findByTestId('online-affected')).textContent).toBe('31 bookings are held on the 16 coming classes this changes.');
    expect(api.getClassRepeatOnline).toHaveBeenCalledWith('g1', 's1');
    // Nothing changed yet, so there is nothing to save.
    expect(box.getByRole('button', { name: 'Save' }).disabled).toBe(true);
    fireEvent.click(box.getByLabelText('Online class'));
    fireEvent.click(box.getByRole('button', { name: 'Cancel' }));
    expect(api.setClassRepeatOnline).not.toHaveBeenCalled();

    api.setClassRepeatOnline.mockResolvedValue(withSlot({ online: true, onlineLink: LINK }));
    open();
    const again = within(screen.getByRole('group', { name: 'Online class' }));
    fireEvent.click(again.getByLabelText('Online class'));
    fireEvent.change(again.getByLabelText('Video link'), { target: { value: LINK } });
    fireEvent.click(again.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.setClassRepeatOnline).toHaveBeenCalledWith('g1', 's1', { online: true, onlineLink: LINK }));
    // The row now says so, from the server's answer, and its button changes the link.
    expect(await screen.findByText('Online class · link added')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Change link: the / })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Online class' })).toBeNull();
  });

  it('an online time slot with no link says so, and its button adds it; switching it off sends no link', async () => {
    api.getClasses.mockResolvedValue(withSlot({ online: true, onlineLink: null }));
    drawScreen();
    expect(await screen.findByText('Online class · no link yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Add the link: the / }));
    const box = within(screen.getByRole('group', { name: 'Online class' }));
    fireEvent.click(box.getByLabelText('Online class'));
    fireEvent.click(box.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.setClassRepeatOnline).toHaveBeenCalledWith('g1', 's1', { online: false, onlineLink: null }));
  });

  it('a lapsed gym reads the line and has no button', async () => {
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, consoleReadOnly: true, subscription: null }], formerOrgs: [] } });
    api.getClasses.mockResolvedValue(withSlot({ online: true, onlineLink: LINK }));
    drawScreen();
    expect(await screen.findByText('Online class · link added')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Change link/ })).toBeNull();
  });
});

// V1-c: New, in the bar across the top, opens Add class here.
describe('opened from New (`?open=add`)', () => {
  /** Where the address is now, as the page left it. */
  function Address() {
    const { search } = useLocation();
    return <output data-testid="address">{search}</output>;
  }
  const drawAt = (path) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/console/:orgSlug/classes"
            element={
              <>
                <Classes />
                <Address />
                {/* New pressed again, as the bar across the top would. */}
                <Link to="/console/iron-house/classes?open=add">New, Add class again</Link>
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

  it('opens the Add class form once the timetable is read, and the address forgets it, so a reload does not open it again', async () => {
    drawAt('/console/iron-house/classes?open=add');
    expect(await screen.findByRole('heading', { name: 'Add class' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Sunrise Yoga')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe('?view=list'));
  });

  it('pressed again while the form is being filled in, keeps what was typed', async () => {
    drawAt('/console/iron-house/classes?open=add');
    await screen.findByRole('heading', { name: 'Add class' });
    fireEvent.change(screen.getByPlaceholderText('Sunrise Yoga'), { target: { value: 'Spin' } });
    fireEvent.click(screen.getByRole('link', { name: 'New, Add class again' }));
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe('?view=list'));
    expect(screen.getByPlaceholderText('Sunrise Yoga').value).toBe('Spin');
  });

  // What these two prove is the page as a whole: the form is drawn only for staff who may
  // change the timetable of a business that may change things, whatever the address says.
  it('a lapsed gym is not given the form, whatever the address says', async () => {
    api.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, consoleReadOnly: true, subscription: null }], formerOrgs: [] },
    });
    drawAt('/console/iron-house/classes?open=add');
    await screen.findByText('Sunrise Yoga');
    expect(screen.queryByRole('heading', { name: 'Add class' })).toBeNull();
  });

  it('staff who may not change the timetable are not given the form, whatever the address says', async () => {
    api.getMine.mockResolvedValue({
      data: { orgs: [{ ...ORG, staffRole: 'manager', privileges: ['members.read', 'attendance.read'] }], formerOrgs: [] },
    });
    drawAt('/console/iron-house/classes?open=add');
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe('?view=list'));
    expect(screen.queryByRole('heading', { name: 'Add class' })).toBeNull();
    expect(screen.queryByPlaceholderText('Sunrise Yoga')).toBeNull();
  });
});

// V8, THE WORST THING (the plan's line): a box opened for one time slot or class acts on another. With two time
// slots on one class, Cancel and Edit on the second send only the second's number, from the box or panel opened
// for it; the bookings a change ends are named for that class, in the middle.
describe('a box opened for one time slot acts on that time slot only (V8)', () => {
  const SAT = { ...REPEAT, id: 's2', weekdays: [6], startMinute: 540 };
  const two = () => timetable({ entries: [{ type: YOGA, schedules: [REPEAT, SAT] }] });

  it('Cancel on the second time slot asks under it, and sends only its number', async () => {
    api.getClasses.mockResolvedValue(two());
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the Sat 09:00 time slot of Sunrise Yoga' }));
    const asked = screen.getByText('Cancel the Sat 09:00 time slot? Its upcoming classes come off the calendar.');
    // The question stands inside the Sat time slot's own box, not the other's.
    const slots = screen.getAllByTestId('class-slot');
    expect(slots[1].contains(asked)).toBe(true);
    expect(slots[0].contains(asked)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel time slot' }));
    await waitFor(() => expect(api.stopClassRepeat).toHaveBeenCalledTimes(1));
    expect(api.stopClassRepeat).toHaveBeenCalledWith('g1', 's2');
  });

  it('Edit on the second time slot, after the first was opened and closed, saves only the second', async () => {
    api.getClasses.mockResolvedValue(two());
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga' }));
    expect(within(screen.getByTestId('class-panel')).getByText('Sunrise Yoga · Mon & Wed 18:30')).toBeTruthy();
    closePanel();
    fireEvent.click(screen.getByRole('button', { name: 'Edit the Sat 09:00 time slot of Sunrise Yoga' }));
    const panel = within(screen.getByTestId('class-panel'));
    expect(panel.getByText('Sunrise Yoga · Sat 09:00')).toBeTruthy();
    pickTime('Start time', { hour: '10' }, panel);
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateClassRepeat).toHaveBeenCalledTimes(1));
    expect(api.updateClassRepeat.mock.calls[0][1]).toBe('s2');
  });

  it('archiving with people booked names them in the middle, for that class, and sends that class s number', async () => {
    api.archiveClass.mockRejectedValueOnce(BOOKED);
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Archive Sunrise Yoga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    const box = within(await screen.findByTestId('bookings-end'));
    expect(box.getByRole('heading', { name: 'Archive this class?' })).toBeTruthy();
    expect(box.getByText('Sunrise Yoga')).toBeTruthy();
    expect(box.getByText('Asha Rao')).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: /^Archive class and end 3 bookings$/ }));
    await waitFor(() => expect(api.archiveClass).toHaveBeenCalledTimes(2));
    expect(api.archiveClass.mock.calls[1]).toEqual(['g1', 't1', 'b'.repeat(64)]);
  });
});

// CLAUDE.md §4, a busy day never stretches the page: a class of many time slots, and many archived classes,
// list the first few one under the other until View all; beside another class (CSS) they scroll in their box.
describe('many time slots and archived classes (V8)', () => {
  it('a class of 6 time slots shows four until View all; 30 archived classes show ten until View all', async () => {
    const slots = Array.from({ length: 6 }, (_, i) => ({ ...REPEAT, id: `s${String(i)}`, weekdays: [i + 1] }));
    const old = Array.from({ length: 30 }, (_, i) => ({ ...YOGA, id: `o${String(i)}`, name: `Old ${String(i)}` }));
    api.getClasses.mockResolvedValue(timetable({ entries: [{ type: YOGA, schedules: slots }], archived: old, archivedTotal: 30 }));
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    const later = () => screen.getAllByTestId('class-slot').filter((s) => s.classList.contains('c-cls-later'));
    expect(later()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'View all 6 time slots' }));
    expect(later()).toHaveLength(0);
    // What opens closes again, in the same place (33f-ii).
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(later()).toHaveLength(2);
    const rows = () => [...screen.getByTestId('archived-classes').querySelectorAll('.c-cls-later')];
    expect(rows()).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'View all 30 archived classes' }));
    expect(rows()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(rows()).toHaveLength(20);
  });
});

// Round one, H-1: a refused save whose time slot or class is gone when the timetable is read again must still say it
// failed. The panel closes (there is nothing left to edit) and the page says why.
describe('a refused save for a time slot or class that is gone (V8 review, H-1)', () => {
  const GONE = { response: { status: 404, data: { error: 'not_found', message: 'That time slot is no longer on the timetable.' } } };

  it('Edit time slot: the panel closes and the page says the save failed', async () => {
    api.updateClassRepeat.mockRejectedValueOnce(GONE);
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga' }));
    const panel = within(screen.getByTestId('class-panel'));
    pickTime('Start time', { hour: '07' }, panel);
    api.getClasses.mockResolvedValue(timetable({ entries: [{ type: YOGA, schedules: [] }] }));
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/That time slot is no longer on the timetable.|We couldn't save that./)).toBeTruthy();
    expect(screen.queryByTestId('class-panel')).toBeNull();
  });

  it('Bulk edit: the class archived meanwhile, the panel closes and the page says the save failed', async () => {
    const two = timetable({ entries: [{ type: YOGA, schedules: [REPEAT, { ...REPEAT, id: 's2', weekdays: [6], startMinute: 540 }] }] });
    api.getClasses.mockResolvedValue(two);
    api.bulkEditClass.mockRejectedValueOnce({ response: { status: 404, data: { error: 'not_found', message: 'That class is no longer on the timetable.' } } });
    drawScreen();
    await screen.findByText('Sunrise Yoga');
    fireEvent.click(screen.getByRole('button', { name: 'Bulk edit the time slots of Sunrise Yoga' }));
    const panel = within(screen.getByTestId('class-panel'));
    fireEvent.click(panel.getByLabelText('Change length'));
    fireEvent.change(panel.getByLabelText('Length (minutes)'), { target: { value: '50' } });
    api.getClasses.mockResolvedValue(timetable({ entries: [], archived: [YOGA], archivedTotal: 1 }));
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/That class is no longer on the timetable.|We couldn't save that./)).toBeTruthy();
    expect(screen.queryByTestId('class-panel')).toBeNull();
  });
});
