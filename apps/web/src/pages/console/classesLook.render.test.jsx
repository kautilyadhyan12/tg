// THE CLASSES PAGE IN THE NEW LOOK (ROADMAP R2; spec Part 3 §17). A restyle changes how the
// page looks, never what it does (RULINGS 2026-09-26: "do not delete the exsiting features
// and buttons etc"). The worst thing R2 could do is take a control away from a gym that
// relies on it — no way to cancel a class that must be cancelled — so these tests list
// every control the page had before R2, for an owner, a lapsed gym and a role without the
// timetable tick, on the Classes tab and the Calendar.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const api = {
  getMine: vi.fn(),
  getClasses: vi.fn(),
  getStaff: vi.fn(),
  getClassWeek: vi.fn(),
  getClassBookings: vi.fn(),
};
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: api, errorText: (_err, fallback) => fallback };
});
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', displayName: 'Kd' }, logout: vi.fn(), loading: false }),
}));

const Classes = (await import('./Classes')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');
const { addDays, gymToday } = await import('./hoursView');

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
const LAPSED = { ...ORG, consoleReadOnly: true, subscription: null };
const NO_TICK = { ...ORG, staffRole: 'trainer', privileges: ['members.read'] };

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
const OLD = { ...YOGA, id: 't9', name: 'Old Pilates', colour: 'purple' };

const slot = (over) => ({
  id: 's1',
  classTypeId: 't1',
  weekdays: [1, 3],
  startMinute: 1110,
  startsOn: '2026-09-21',
  endsOn: null,
  minutes: 45,
  places: 12,
  coachUserId: 'u8',
  coachName: 'Dana Okafor',
  nextDates: ['2099-09-21', '2099-09-23'],
  sessionsAhead: 16,
  datesComplete: false,
  finished: false,
  startedToday: false,
  ...over,
});
const MON_WED = slot({});
const SAT = slot({ id: 's2', weekdays: [6], startMinute: 540 });

const timetable = {
  data: {
    timezone: 'Europe/London',
    clockFormat: '24h',
    horizonDays: 56,
    entries: [{ type: YOGA, schedules: [MON_WED, SAT] }],
    archived: [OLD],
    archivedTotal: 1,
  },
};

const session = (over) => ({
  id: 'x1',
  classTypeId: 't1',
  scheduleId: 's1',
  name: 'Sunrise Yoga',
  colour: 'blue',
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
const TUE = session({});
const WED_CANCELLED = session({ id: 'x2', localDate: '2026-09-23', status: 'cancelled' });
const FRI_CHANGED = session({ id: 'x3', localDate: '2026-09-25', changedAlone: true });

// A week that is not this one, so "Today" is offered.
const week = {
  data: {
    timezone: 'Europe/London',
    clockFormat: '24h',
    today: '2026-09-15',
    weekStart: '2026-09-21',
    lastWeekStart: '2026-11-09',
    sessions: [TUE, WED_CANCELLED, FRI_CHANGED],
  },
};

const useOrg = (org) => api.getMine.mockResolvedValue({ data: { orgs: [org], formerOrgs: [] } });

beforeEach(() => {
  resetConsoleOrgs();
  api.getMine.mockReset();
  useOrg(ORG);
  api.getClasses.mockReset().mockResolvedValue(timetable);
  api.getStaff.mockReset().mockResolvedValue({ data: { staff: [] } });
  api.getClassWeek.mockReset().mockResolvedValue(week);
  api.getClassBookings.mockReset().mockResolvedValue({
  data: { sessionId: '00000000-0000-4000-8000-0000000000aa', className: 'Spin', startsAt: '2026-09-22T17:00:00.000Z', cancelled: false, places: 12, booked: [], waitlisted: [], lateCancelled: [], lateCancelledTotal: 0 },
});
});
afterEach(() => {
  cleanup();
  resetConsoleOrgs();
});

const draw = (search = '?view=list') =>
  render(
    <MemoryRouter initialEntries={[`/console/iron-house/classes${search}`]}>
      <Routes>
        <Route path="/console/:orgSlug/classes" element={<Classes />} />
      </Routes>
    </MemoryRouter>,
  );

const button = (name) => screen.queryByRole('button', { name });

// Every control of a class and its time slots, as named before R2.
const CLASS_CONTROLS = [
  'Add class',
  'Edit Sunrise Yoga',
  'Bulk edit the time slots of Sunrise Yoga',
  'Archive Sunrise Yoga',
  'Add time slot',
  'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga',
  'Cancel the Mon & Wed 18:30 time slot of Sunrise Yoga',
  'Edit the Sat 09:00 time slot of Sunrise Yoga',
  'Cancel the Sat 09:00 time slot of Sunrise Yoga',
];

describe('the Classes tab keeps every control', () => {
  it('an owner has every button, the two tabs and Restore under Archived classes', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    for (const name of CLASS_CONTROLS) expect(button(name), name).not.toBeNull();
    expect(screen.getByRole('tab', { name: /^Classes/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Calendar' })).toBeTruthy();
    expect(screen.getByText('Bring a mat.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Archived classes' })).toBeTruthy();
    expect(button('Restore Old Pilates')).not.toBeNull();
  });

  it('a lapsed gym reads everything and is offered none of them', async () => {
    useOrg(LAPSED);
    draw();
    await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    expect(screen.getByText(/needs a plan before anything here can be changed/)).toBeTruthy();
    for (const name of CLASS_CONTROLS) expect(button(name), name).toBeNull();
    expect(screen.getByText('Mon & Wed ·', { exact: false })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Archived classes' })).toBeTruthy();
    expect(screen.getByText('Old Pilates')).toBeTruthy();
    expect(button('Restore Old Pilates')).toBeNull();
  });

  it('a role without the timetable tick is told so, with no tabs and no buttons', async () => {
    useOrg(NO_TICK);
    draw();
    await screen.findByText(/role doesn't allow you to set the timetable/);
    for (const name of CLASS_CONTROLS) expect(button(name), name).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
  });
});

// 33d-ii: a list of classes is a line each. The worst thing a shorter line could do is lose a button on it.
describe('several classes are a line each, and each opens for everything its card had', () => {
  const PILATES = { ...YOGA, id: 't2', name: 'Pilates', description: null, colour: 'purple' };
  const many = (n) =>
    Array.from({ length: n }, (_, i) => ({
      type: { ...YOGA, id: `m${String(i)}`, name: `Class ${String(i + 1)}`, description: i === 4 ? 'Boxing gloves needed' : null, coachName: null },
      schedules: [slot({ id: `ms${String(i)}`, classTypeId: `m${String(i)}`, coachName: i === 7 ? 'Dana Okafor' : 'Lee Park' })],
    }));
  const reads = (entries) => api.getClasses.mockResolvedValue({ data: { ...timetable.data, entries } });
  const line = (name) => screen.getByRole('button', { name });

  it('closed, a line says its time slots and its next day; opened, every control is there, and closed again it holds them', async () => {
    reads([{ type: YOGA, schedules: [MON_WED, SAT] }, { type: PILATES, schedules: [] }]);
    draw();
    await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    expect(line('Sunrise Yoga').getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText(/^2 time slots · Next: Mon\s21\sSep$/)).toBeTruthy();
    expect(screen.getByText('No time slots yet')).toBeTruthy();
    for (const name of CLASS_CONTROLS.slice(1)) expect(button(name), name).toBeNull();

    fireEvent.click(line('Sunrise Yoga'));
    expect(line('Sunrise Yoga').getAttribute('aria-expanded')).toBe('true');
    for (const name of CLASS_CONTROLS) expect(button(name), name).not.toBeNull();
    expect(screen.getByText('Bring a mat.')).toBeTruthy();
    // The other class stays a line.
    expect(line('Pilates').getAttribute('aria-expanded')).toBe('false');
    expect(button('Edit Pilates')).toBeNull();

    fireEvent.click(line('Sunrise Yoga'));
    for (const name of CLASS_CONTROLS.slice(1)) expect(button(name), name).toBeNull();
    // One with no time slots says so once: on its line, or under Time slots when open.
    fireEvent.click(line('Pilates'));
    expect(screen.queryByText('No time slots yet')).toBeNull();
    expect(screen.getByText('No time slots yet.')).toBeTruthy();
    // An archived class keeps its Restore, and Add class its place.
    expect(button('Restore Old Pilates')).not.toBeNull();
    expect(button('Add class')).not.toBeNull();
  });

  it('a question just asked stays while the line is closed, and its answer still works (33d-ii)', async () => {
    reads([{ type: YOGA, schedules: [MON_WED, SAT] }, { type: PILATES, schedules: [] }]);
    draw();
    await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    fireEvent.click(line('Sunrise Yoga'));
    fireEvent.click(button('Archive Sunrise Yoga'));
    fireEvent.click(line('Sunrise Yoga'));
    expect(line('Sunrise Yoga').getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText(/^Archive Sunrise Yoga\?/).closest('[hidden]')).toBeNull();
    fireEvent.click(button('Keep it'));
    expect(screen.queryByText(/^Archive Sunrise Yoga\?/)).toBeNull();

    // A time slot's own question is beside that time slot: closed, the line says it waits.
    fireEvent.click(line('Sunrise Yoga'));
    fireEvent.click(button('Cancel the Sat 09:00 time slot of Sunrise Yoga'));
    expect(screen.queryByText(/Cancel a time slot\? Open to answer/)).toBeNull();
    fireEvent.click(line('Sunrise Yoga'));
    expect(screen.getByText(/Cancel a time slot\? Open to answer/)).toBeTruthy();
    fireEvent.click(line('Sunrise Yoga'));
    fireEvent.click(button('Keep it'));
    fireEvent.click(line('Sunrise Yoga'));
    expect(screen.queryByText(/Cancel a time slot\? Open to answer/)).toBeNull();
  });

  it('past ten classes there is a search, by class, words about it and coach; ten have none', async () => {
    reads(many(10));
    draw();
    await screen.findByRole('heading', { name: 'Class 1' });
    expect(screen.queryByRole('searchbox')).toBeNull();
    cleanup();
    resetConsoleOrgs();
    reads(many(11));
    draw();
    await screen.findByRole('heading', { name: 'Class 1' });
    const search = screen.getByRole('searchbox', { name: 'Search your classes' });
    const names = () => screen.getAllByTestId('class-colour').map((el) => el.closest('section').getAttribute('aria-label'));
    expect(names()).toHaveLength(11);
    for (const [typed, found] of [['gloves', ['Class 5']], ['dana', ['Class 8']], ['class 11', ['Class 11']]]) {
      fireEvent.change(search, { target: { value: typed } });
      expect(names(), typed).toEqual(found);
    }
    fireEvent.change(search, { target: { value: 'swimming' } });
    expect(screen.getByText('No classes match.')).toBeTruthy();
    expect(screen.queryAllByTestId('class-colour')).toHaveLength(0);
  });

  it('a class just added is open, whatever was typed in the search, and says what is left to do', async () => {
    const before = many(11);
    reads(before);
    api.createClass = vi.fn().mockResolvedValue({ data: { ...timetable.data, entries: [...before, { type: PILATES, schedules: [] }] } });
    draw();
    await screen.findByRole('heading', { name: 'Class 1' });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'gloves' } });
    fireEvent.click(button('Add class'));
    fireEvent.change(await screen.findByPlaceholderText('Sunrise Yoga'), { target: { value: 'Pilates' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add class' }).at(-1));
    expect(await screen.findByText('Added. Now add its time slots: the days and times it runs.')).toBeTruthy();
    expect(line('Pilates').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Add time slot' })).toBeTruthy();
  });
});

describe('which tab Classes opens on, with none in the address', () => {
  const startsOn = (day) => api.getClasses.mockResolvedValue({ data: { ...timetable.data, entries: [{ type: YOGA, schedules: [slot({ startsOn: day, nextDates: [day] })] }] } });

  it('Classes while the only day is past the last week the Calendar shows, and its line says the day', async () => {
    // The last day written: 55 days on. Shown only where that is a Sunday, so one more is never.
    startsOn(addDays(gymToday('Europe/London'), 56));
    draw('');
    await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    expect(screen.getByRole('tab', { name: /^Classes/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(/^1 time slot · Next: /)).toBeTruthy();
  });

  it('the Calendar once a class has a day on it, and the tab pressed is the one shown', async () => {
    startsOn(addDays(gymToday('Europe/London'), 1));
    draw('');
    await screen.findByText('Changed');
    expect(screen.getByRole('tab', { name: 'Calendar' }).getAttribute('aria-selected')).toBe('true');
    expect(api.getClasses).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('tab', { name: /^Classes/ }));
    await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    expect(screen.getByRole('tab', { name: /^Classes/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('Classes while no class has one, and a first time slot added there does not turn the page over', async () => {
    api.getClasses.mockResolvedValue({ data: { ...timetable.data, entries: [{ type: YOGA, schedules: [] }] } });
    api.restoreClass = vi.fn().mockResolvedValue(timetable);
    draw('');
    await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    expect(screen.getByRole('tab', { name: /^Classes/ }).getAttribute('aria-selected')).toBe('true');
    // Any save that brings back a timetable with time slots on it.
    fireEvent.click(button('Restore Old Pilates'));
    await screen.findByRole('button', { name: 'Edit the Mon & Wed 18:30 time slot of Sunrise Yoga' });
    expect(screen.getByRole('tab', { name: /^Classes/ }).getAttribute('aria-selected')).toBe('true');
    expect(api.getClassWeek).not.toHaveBeenCalled();
  });

  it('a timetable that cannot be read says so with Try again, on Classes', async () => {
    api.getClasses.mockReset().mockRejectedValue(new Error('no'));
    draw('');
    expect(await screen.findByText("We couldn't load your timetable.")).toBeTruthy();
    expect(screen.getByRole('tab', { name: /^Classes/ }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('the Calendar tab keeps every control', () => {
  it('an owner can step weeks, filter, go back to today, and open, edit, cancel and un-cancel a class', async () => {
    draw('?view=week');
    await screen.findByText('Changed');
    for (const name of ['Previous week', 'Next week', 'Today']) expect(button(name), name).not.toBeNull();
    expect(screen.getByRole('combobox', { name: 'Show which class' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Show which coach' })).toBeTruthy();
    // Changed and Cancelled are words on the class, never colour alone.
    expect(screen.getByText('Cancelled')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Sunrise Yoga on Tue 22 Sep/ }));
    expect(button('Edit')).not.toBeNull();
    expect(button('Cancel class')).not.toBeNull();
    expect(button('Close this class')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Sunrise Yoga on Wed 23 Sep.*cancelled$/ }));
    expect(button('Un-cancel')).not.toBeNull();
  });

  it('a lapsed gym sees its week and can open a class, with nothing to press on it', async () => {
    useOrg(LAPSED);
    draw('?view=week');
    await screen.findByText('Changed');
    fireEvent.click(screen.getByRole('button', { name: /^Sunrise Yoga on Tue 22 Sep/ }));
    expect(button('Close this class')).not.toBeNull();
    for (const name of ['Edit', 'Cancel class', 'Un-cancel']) expect(button(name), name).toBeNull();
    // Un-cancel is only ever offered on a cancelled class, so look at one.
    fireEvent.click(screen.getByRole('button', { name: /^Sunrise Yoga on Wed 23 Sep.*cancelled$/ }));
    expect(button('Close this class')).not.toBeNull();
    expect(button('Un-cancel')).toBeNull();
    expect(button('Add class')).toBeNull();
  });

  it('Add class on the Calendar opens the Add class form on the Classes tab', async () => {
    draw('?view=week');
    await screen.findByText('Changed');
    fireEvent.click(screen.getByRole('button', { name: 'Add class' }));
    await screen.findByRole('heading', { name: 'Add class' });
    expect(screen.getByRole('tab', { name: /^Classes/ }).getAttribute('aria-selected')).toBe('true');
    expect(button('Previous week')).toBeNull();
  });

  it('a role without the timetable tick who types the Calendar address gets no Calendar', async () => {
    useOrg(NO_TICK);
    draw('?view=week');
    await screen.findByText(/role doesn't allow you to set the timetable/);
    expect(screen.queryByRole('tab')).toBeNull();
    for (const name of ['Previous week', 'Next week', 'Today', 'Add class']) expect(button(name), name).toBeNull();
  });
});

describe('the new look', () => {
  it('puts Add class at the top of the page, before the first class', async () => {
    draw();
    const heading = await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    const add = screen.getByRole('button', { name: 'Add class' });
    // DOCUMENT_POSITION_FOLLOWING: the class comes after the button.
    expect(add.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Classes' }).className).toContain('c-h1');
  });

  it('draws a class s colour by its name in the look, so it holds in dark and light', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Sunrise Yoga' });
    expect(screen.getByTestId('class-colour').style.background).toBe('var(--cl-blue)');
  });
});
