// The admin page (ROADMAP Stage 2 item 14a-i), drawn: its own door (a fresh code, then Kd's
// password), never a line in a gym's menu; how each person has the app, and nothing that gives them more. The server's own refusal of everybody else, and the
// door's rules, are `apps/api/test/admin.routes.test.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../api/adminApi', () => ({
  adminService: {
    door: vi.fn(),
    makePassword: vi.fn(),
    openDoor: vi.fn(),
    lock: vi.fn(),
    people: vi.fn(),
    peopleSummary: vi.fn(),
    blockPerson: vi.fn(),
    unblockPerson: vi.fn(),
    liftKeptBlock: vi.fn(),
    changes: vi.fn(),
    personDays: vi.fn(),
    day: vi.fn(),
    websites: vi.fn(),
    takeDown: vi.fn(),
    putBack: vi.fn(),
    reports: vi.fn(),
    reportDone: vi.fn(),
    businesses: vi.fn(),
    businessesSummary: vi.fn(),
    setTrialDay: vi.fn(),
    trialCodes: vi.fn(),
    makeTrialCodes: vi.fn(),
    makeSecondTrialCode: vi.fn(),
    cancelTrialCode: vi.fn(),
  },
  isDoorShut: (err) => err?.response?.status === 403 && err?.response?.data?.error === 'admin_locked',
}));
const auth = { user: { id: 'kd', displayName: 'Kd', email: 'kd@gmail.com' }, logout: vi.fn(), sendCode: vi.fn(), verifyCode: vi.fn() };
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));

const { adminService } = await import('../../api/adminApi');
const Admin = (await import('./Admin')).default;
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;

const person = (name, over = {}) => ({
  id: `00000000-0000-4000-8000-00000000000${String(name.length)}`,
  name,
  email: `${name.toLowerCase()}@gmail.com`,
  signedUpAt: '2026-11-08T09:00:00.000Z',
  lastSeenAt: null,
  own: null,
  gyms: [],
  mealScans: { window: 'month', limit: 3 },
  routePlans: { window: 'month', limit: 2 },
  block: null,
  owns: [],
  emailProved: true,
  you: false,
  ...over,
});
const asha = person('Asha', { id: 'a1' });
const ben = person('Ben', { id: 'b1', gyms: ['Iron Gym'], mealScans: { window: 'day', limit: 15 } });
const chen = person('Chen', { id: 'c1', own: { interval: 'month', from: 'google_play', status: 'active', renews: true, periodEnd: '2027-01-14T10:00:00.000Z', test: false }, mealScans: { window: 'day', limit: 15 } });

function draw(path = '/admin') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<Admin />} />
        <Route path="/console" element={<p>Console home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const OPEN = { passwordSet: true, open: true, openUntil: '2026-11-08T21:40:00.000Z', fresh: true };

it('a sign-out the server has not heard is said over the admin sign-in', () => {
  const kept = { ...auth };
  Object.assign(auth, { user: null, signOutOwed: true });
  try {
    draw();
    expect(screen.getByText('Admin sign-in')).toBeTruthy();
    expect(screen.getByText(/couldn’t finish signing out/)).toBeTruthy();
  } finally {
    Object.assign(auth, kept, { signOutOwed: false });
  }
});

beforeEach(() => {
  auth.user = { id: 'kd', displayName: 'Kd', email: 'kd@gmail.com' };
  vi.mocked(adminService.door).mockResolvedValue(OPEN);
  vi.mocked(adminService.reports).mockResolvedValue({ reports: [], more: false });
  vi.mocked(adminService.people).mockResolvedValue({ people: [asha, ben, chen], next: null });
  vi.mocked(adminService.peopleSummary).mockResolvedValue({ everyone: 1240, paying: 12, test: 0, business: 800, free: 425, blocked: 0, aiCostMicro: 4123456 });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const { todayIn, myZone } = await import('./adminView');
const today = todayIn(myZone());
const dayBefore = (n) => {
  const [y, m, d] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
};
const NONE = { mealPhotosSaved: 0, packLabelsSaved: 0, mealsByHand: 0, runsSaved: 0, workoutsSaved: 0, bodyMeasurements: 0 };
const benDays = {
  person: { id: 'b1', name: 'Ben', email: 'ben@gmail.com' },
  zone: 'Asia/Kolkata',
  zoneFromPhone: true,
  today,
  days: [
    { day: today, minutes: 34, mealScans: 3, routePlans: 0, costMicro: 528, used: { ...NONE, mealPhotosSaved: 2, mealsByHand: 1, runsSaved: 1, bodyMeasurements: 1 } },
    { day: dayBefore(1), minutes: 0, mealScans: 0, routePlans: 1, costMicro: 0, used: NONE },
    { day: dayBefore(2), minutes: null, mealScans: 1, routePlans: 0, costMicro: 176, used: NONE },
  ],
  next: dayBefore(2),
};
// The page reads the door, then the people: on a busy machine (GitHub's, running every file) that
// can take longer than a find's own second.
const SLOW = { timeout: 5000 };
const daysButton = (name) => screen.findByRole('button', { name: `${name}'s days` }, SLOW);
const rowTexts = (table) => within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));

describe("each person's days (14a-ii)", () => {
  it("Days opens under that person's row: each day's time in the app, scans, route plans and cost; Earlier days; Close", async () => {
    vi.mocked(adminService.personDays)
      .mockResolvedValueOnce(benDays)
      .mockResolvedValueOnce({ ...benDays, days: [{ day: dayBefore(3), minutes: null, mealScans: 0, routePlans: 0, costMicro: 0, used: NONE }], next: null });
    draw();
    const button = await daysButton('Ben');
    fireEvent.click(button);
    const section = await screen.findByRole('region', { name: "Ben's days" }, SLOW);
    // Under that person's own row: the row right after Ben's holds his days.
    expect(button.closest('tr').nextElementSibling.contains(section)).toBe(true);
    expect(adminService.personDays).toHaveBeenCalledWith('b1', { zone: myZone() });
    expect(within(section).getByText("Each day is their own, in their phone's time zone (India Standard Time).")).toBeTruthy();
    const table = await within(section).findByRole('table', {}, SLOW);
    const rows = rowTexts(table);
    expect(rows.map((r) => r.slice(1))).toEqual([
      ['34 min', '3', '0', '$0.0005', 'Food, Running, Progress'],
      ['0 min', '0', '1', '$0', 'Running'],
      ['Not recorded', '1', '0', '$0.0002', 'Food'],
    ]);
    expect(rows.map((r) => r[0]).slice(0, 2)).toEqual(['Today', 'Yesterday']);
    expect(screen.queryByRole('region', { name: "Asha's days" })).toBeNull();
    fireEvent.click(within(section).getByRole('button', { name: 'Earlier days' }));
    await waitFor(() => expect(rowTexts(table)).toHaveLength(4));
    // The second page is cut in the first page's zone, the person's phone's.
    expect(adminService.personDays).toHaveBeenLastCalledWith('b1', { zone: myZone(), before: dayBefore(2), dayZone: 'Asia/Kolkata' });
    expect(within(section).getByText('They signed up on the last day shown.')).toBeTruthy();
    expect(within(section).queryByRole('button', { name: 'Earlier days' })).toBeNull();
    fireEvent.click(within(section).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: "Ben's days" })).toBeNull();
  });

  it("somebody whose phone has sent nothing yet: their days are in Kd's time zone, and it says so", async () => {
    vi.mocked(adminService.personDays).mockResolvedValue({ ...benDays, zone: myZone(), zoneFromPhone: false, next: null });
    draw();
    fireEvent.click(await daysButton('Ben'));
    expect(await screen.findByText(/^Their phone hasn't sent its time zone yet, so these days are in yours \(.+\)\.$/, {}, SLOW)).toBeTruthy();
  });


  it('By day: the day picked, its totals in one line, everyone who used the app, most time first; Show more', async () => {
    const row = (id, name, minutes) => ({ id, name, email: `${name.toLowerCase()}@gmail.com`, minutes, mealScans: 1, routePlans: 0, costMicro: 176, used: NONE });
    const totals = { people: 3, minutes: 95, mealScans: 3, routePlans: 0, costMicro: 528 };
    vi.mocked(adminService.day)
      .mockResolvedValueOnce({ day: today, totals, people: [row('a1', 'Asha', 60), row('b1', 'Ben', 35)], next: 2 })
      .mockResolvedValueOnce({ day: today, totals, people: [row('c1', 'Chen', null)], next: null });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'By day' }, SLOW));
    expect((await screen.findByTestId('day-totals', {}, SLOW)).textContent).toBe('Today: 3 people used the app · 1 h 35 min in the app · 3 meal scans · 0 route plans · cost $0.0005');
    expect(adminService.day).toHaveBeenCalledWith(today, { zone: myZone() });
    expect(screen.getByRole('button', { name: 'Day' }).textContent).not.toBe('Pick a date');
    const table = screen.getByRole('table');
    expect(rowTexts(table).map((r) => r[0])).toEqual(['Asha', 'Ben']);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(rowTexts(table)).toHaveLength(3));
    expect(rowTexts(table)[2]).toEqual(['Chen', 'chen@gmail.com', 'Not recorded', '1', '0', '$0.0002', 'Food']);
    expect(adminService.day).toHaveBeenLastCalledWith(today, { zone: myZone(), from: 2 });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'People' }));
    expect(await screen.findByText('People using the app')).toBeTruthy();
  });

  it("By day (14a-iii): a name opens what they used that day under their row, feature by feature; one at a time; Close", async () => {
    const totals = { people: 2, minutes: 41, mealScans: 3, routePlans: 1, costMicro: 0 };
    const ashaDay = { id: 'a1', name: 'Asha', email: 'asha@gmail.com', minutes: 34, mealScans: 3, routePlans: 1, costMicro: 0, used: { mealPhotosSaved: 2, packLabelsSaved: 1, mealsByHand: 4, runsSaved: 1, workoutsSaved: 0, bodyMeasurements: 3 } };
    const deeDay = { id: 'd1', name: 'Dee', email: 'dee@gmail.com', minutes: null, mealScans: 0, routePlans: 0, costMicro: 0, used: { ...NONE, workoutsSaved: 1 } };
    vi.mocked(adminService.day).mockResolvedValue({ day: today, totals, people: [ashaDay, deeDay], next: null });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'By day' }, SLOW));
    await screen.findByTestId('day-totals', {}, SLOW);
    const table = screen.getByRole('table');
    expect(rowTexts(table).map((r) => r[6])).toEqual(['Food, Running, Progress', 'Workout']);
    const name = screen.getByRole('button', { name: 'Asha, Today' });
    expect(name.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(name);
    const box = screen.getByRole('region', { name: 'Asha, Today' });
    expect(name.getAttribute('aria-expanded')).toBe('true');
    // Under her own row.
    expect(name.closest('tr').nextElementSibling.contains(box)).toBe(true);
    expect(within(box).getByText('Time in the app: 34 min')).toBeTruthy();
    const lines = within(box).getAllByRole('term').map((t) => [t.textContent, t.nextElementSibling.textContent]);
    expect(lines).toEqual([
      ['Meal scans', '3'],
      ['Meals saved from a photo', '2'],
      ['Pack labels saved', '1'],
      ['Meals added by hand', '4'],
      ['Runs saved', '1'],
      ['Route plans', '1'],
      ['Workouts saved', '0'],
      ['Body measurements saved', '3'],
    ]);
    expect(within(box).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Asha, Today', 'Food', 'Running', 'Workout', 'Progress']);
    // Another name: hers closes, his opens, with his own numbers.
    fireEvent.click(screen.getByRole('button', { name: 'Dee, Today' }));
    expect(screen.queryByRole('region', { name: 'Asha, Today' })).toBeNull();
    const deeBox = screen.getByRole('region', { name: 'Dee, Today' });
    expect(within(deeBox).getByText('Time in the app: Not recorded')).toBeTruthy();
    expect(within(deeBox).getAllByRole('term').map((t) => t.nextElementSibling.textContent)).toEqual(['0', '0', '0', '0', '0', '0', '1', '0']);
    fireEvent.click(within(deeBox).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Dee, Today' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Dee, Today' }).getAttribute('aria-expanded')).toBe('false');
  });

  it("a person's days (14a-iii): a day opens what they used on it, under that day", async () => {
    vi.mocked(adminService.personDays).mockResolvedValue(benDays);
    draw();
    fireEvent.click(await daysButton('Ben'));
    const section = await screen.findByRole('region', { name: "Ben's days" }, SLOW);
    const day = await within(section).findByRole('button', { name: 'Ben, Today' }, SLOW);
    fireEvent.click(day);
    const box = within(section).getByRole('region', { name: 'Ben, Today' });
    expect(day.closest('tr').nextElementSibling.contains(box)).toBe(true);
    expect(within(box).getByText('Time in the app: 34 min')).toBeTruthy();
    expect(within(box).getAllByRole('term').map((t) => t.nextElementSibling.textContent)).toEqual(['3', '2', '0', '1', '1', '0', '0', '1']);
    fireEvent.click(within(section).getByRole('button', { name: 'Ben, Yesterday' }));
    expect(within(section).queryByRole('region', { name: 'Ben, Today' })).toBeNull();
    expect(within(within(section).getByRole('region', { name: 'Ben, Yesterday' })).getByText('Time in the app: 0 min')).toBeTruthy();
  });

  it('a day nobody used the app says so', async () => {
    vi.mocked(adminService.day).mockResolvedValue({ day: today, totals: { people: 0, minutes: 0, mealScans: 0, routePlans: 0, costMicro: 0 }, people: [], next: null });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'By day' }, SLOW));
    expect((await screen.findByTestId('day-totals', {}, SLOW)).textContent).toBe('Today: Nobody used the app on this day.');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('the door shut while reading days: back to the door, no days shown', async () => {
    vi.mocked(adminService.personDays).mockRejectedValue({ response: { status: 403, data: { error: 'admin_locked' } } });
    draw();
    const days = await daysButton('Ben');
    vi.mocked(adminService.door).mockResolvedValue({ passwordSet: true, open: false, openUntil: null, fresh: true });
    fireEvent.click(days);
    expect(await screen.findByText('Admin password', {}, SLOW)).toBeTruthy();
    expect(screen.queryByRole('region', { name: "Ben's days" })).toBeNull();
  });

  it('coming back to the window reads the open days again; earlier days opened stay unless the first page now ends elsewhere', async () => {
    const earlierPage = { ...benDays, days: [{ day: dayBefore(3), minutes: null, mealScans: 0, routePlans: 0, costMicro: 0, used: NONE }], next: null };
    vi.mocked(adminService.personDays).mockImplementation(async (_id, { before = null }) => (before === null ? benDays : earlierPage));
    draw();
    fireEvent.click(await daysButton('Ben'));
    const section = await screen.findByRole('region', { name: "Ben's days" }, SLOW);
    const table = await within(section).findByRole('table', {}, SLOW);
    fireEvent.click(within(section).getByRole('button', { name: 'Earlier days' }));
    await waitFor(() => expect(rowTexts(table)).toHaveLength(4));
    const calls = vi.mocked(adminService.personDays).mock.calls.length;
    const spy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5000);
    fireEvent.focus(window);
    await waitFor(() => expect(adminService.personDays).toHaveBeenCalledTimes(calls + 1));
    // The same first page: the earlier day stays.
    await waitFor(() => expect(rowTexts(table)).toHaveLength(4));
    // Their midnight passed: the first page ends a day later, and the earlier days start again from it.
    vi.mocked(adminService.personDays).mockImplementation(async (_id, { before = null }) => (before === null ? { ...benDays, next: dayBefore(1) } : earlierPage));
    spy.mockReturnValue(Date.now() + 10000);
    fireEvent.focus(window);
    await waitFor(() => expect(rowTexts(table)).toHaveLength(3));
    expect(within(section).getByRole('button', { name: 'Earlier days' })).toBeTruthy();
    // Earlier days again, then their phone sends from another zone: the first page ends on the same
    // day, but the earlier days were cut in the old zone, so they start again too.
    fireEvent.click(within(section).getByRole('button', { name: 'Earlier days' }));
    await waitFor(() => expect(rowTexts(table)).toHaveLength(4));
    vi.mocked(adminService.personDays).mockImplementation(async (_id, { before = null }) => (before === null ? { ...benDays, zone: 'UTC', next: dayBefore(1) } : earlierPage));
    spy.mockReturnValue(Date.now() + 15000);
    fireEvent.focus(window);
    await waitFor(() => expect(rowTexts(table)).toHaveLength(3));
    expect(within(section).getByRole('button', { name: 'Earlier days' })).toBeTruthy();
    spy.mockRestore();
  });

  it('By day: somebody who moved up between two pages is not lost: the page says the list changed, and Read again', async () => {
    const row = (id, name, minutes) => ({ id, name, email: `${name.toLowerCase()}@gmail.com`, minutes, mealScans: 0, routePlans: 0, costMicro: 0, used: NONE });
    const totals = { people: 3, minutes: 100, mealScans: 0, routePlans: 0, costMicro: 0 };
    vi.mocked(adminService.day)
      .mockResolvedValueOnce({ day: today, totals, people: [row('a1', 'Asha', 60), row('b1', 'Ben', 30)], next: 2 })
      // Chen's minutes lifted her above Ben meanwhile: the second page now holds Ben, already shown.
      .mockResolvedValueOnce({ day: today, totals, people: [row('b1', 'Ben', 30)], next: null })
      .mockResolvedValue({ day: today, totals, people: [row('a1', 'Asha', 60), row('c1', 'Chen', 40), row('b1', 'Ben', 30)], next: null });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'By day' }, SLOW));
    await screen.findByTestId('day-totals', {}, SLOW);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect((await screen.findByText('The list changed while you were reading it.')).textContent).toBeTruthy();
    expect(rowTexts(screen.getByRole('table')).map((r) => r[0])).toEqual(['Asha', 'Ben']);
    fireEvent.click(screen.getByRole('button', { name: 'Read again' }));
    await waitFor(() => expect(rowTexts(screen.getByRole('table')).map((r) => r[0])).toEqual(['Asha', 'Chen', 'Ben']));
    expect(screen.queryByText('The list changed while you were reading it.')).toBeNull();
  });

});

describe('the admin page', () => {
  it('is not there for anybody else: it says so, offers Sign out, and nobody is read', async () => {
    vi.mocked(adminService.door).mockResolvedValue(null);
    draw();
    expect(await screen.findByText("This page isn't available")).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Sign out' }).length).toBeGreaterThan(0);
    expect(adminService.people).not.toHaveBeenCalled();
  });

  it('signed out: its own sign-in, the email then the code', async () => {
    auth.user = null;
    draw();
    expect(await screen.findByText('Admin sign-in')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'kd@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await waitFor(() => expect(auth.sendCode).toHaveBeenCalledWith('kd@gmail.com', undefined));
    fireEvent.change(await screen.findByLabelText('The code we emailed to kd@gmail.com'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(auth.verifyCode).toHaveBeenCalledWith('kd@gmail.com', '123456'));
    expect(adminService.people).not.toHaveBeenCalled();
  });

  it('signed in a while ago: a new code first, to the same email; then the door is read again', async () => {
    vi.mocked(adminService.door).mockResolvedValueOnce({ passwordSet: true, open: false, openUntil: null, fresh: false }).mockResolvedValue({ passwordSet: true, open: false, openUntil: null, fresh: true });
    draw();
    expect(await screen.findByText('Sign in again')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toHaveProperty('value', 'kd@gmail.com');
    expect(screen.getByLabelText('Email')).toHaveProperty('readOnly', true);
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('The code we emailed to kd@gmail.com'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Admin password')).toBeTruthy();
    expect(adminService.people).not.toHaveBeenCalled();
  });

  it('the first time: make the password (long enough, typed twice the same), and the page opens', async () => {
    vi.mocked(adminService.door).mockResolvedValue({ passwordSet: false, open: false, openUntil: null, fresh: true });
    vi.mocked(adminService.makePassword).mockResolvedValue(OPEN);
    draw();
    expect(await screen.findByText('Make your admin password')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make password and open' }));
    expect(screen.getByRole('alert').textContent).toBe('Your admin password needs at least 12 characters.');
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-long-admin-pw-1' } });
    fireEvent.change(screen.getByLabelText('Type it again'), { target: { value: 'a-long-admin-pw-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make password and open' }));
    expect(screen.getByRole('alert').textContent).toBe('The two passwords are not the same.');
    expect(adminService.makePassword).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Type it again'), { target: { value: 'a-long-admin-pw-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make password and open' }));
    expect(await screen.findByRole('table')).toBeTruthy();
    expect(adminService.makePassword).toHaveBeenCalledWith('a-long-admin-pw-1');
    expect(screen.getByTestId('open-until').textContent).toMatch(/^Open until /);
  });

  it('a wrong password says so and opens nothing; the right one opens the page; Lock shuts it', async () => {
    vi.mocked(adminService.door).mockResolvedValue({ passwordSet: true, open: false, openUntil: null, fresh: true });
    vi.mocked(adminService.openDoor).mockRejectedValueOnce({ response: { status: 403, data: { error: 'wrong_password', message: 'That password is not right.' } } }).mockResolvedValue(OPEN);
    draw();
    fireEvent.change(await screen.findByLabelText('Password'), { target: { value: 'not-the-right-one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That password is not right.');
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'the-right-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByRole('table')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lock' }));
    await waitFor(() => expect(adminService.lock).toHaveBeenCalled());
    expect(await screen.findByText('Admin password')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('when the 12 hours end mid-use, the page goes back to the door', async () => {
    vi.mocked(adminService.people).mockRejectedValue({ response: { status: 403, data: { error: 'admin_locked', message: 'Open the admin page with your password first.' } } });
    vi.mocked(adminService.door).mockResolvedValueOnce(OPEN).mockResolvedValue({ passwordSet: true, open: false, openUntil: null, fresh: false });
    draw();
    expect(await screen.findByText('Sign in again')).toBeTruthy();
  });

  it('lists the people with their plan and what they get', async () => {
    draw();
    const table = await screen.findByRole('table');
    await within(table).findByText('Asha');
    const rows = within(table).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual([
      'NameEmailSigned upLast seenPlanMeal scansRoute plansDays and Block',
      'Ashaasha@gmail.com8 Nov 2026Not recordedFree3 a month2 a monthDaysBlock',
      'Benben@gmail.com8 Nov 2026Not recordedCovered by Iron Gym15 a day2 a monthDaysBlock',
      'Chenchen@gmail.com8 Nov 2026Not recordedPro, paid monthly on Google Play, renews 14 Jan 202715 a day2 a monthDaysBlock',
    ]);
  });

  it('searches by name or email, and Show more adds the next page', async () => {
    vi.mocked(adminService.people).mockImplementation(async ({ search, after } = {}) => {
      if (after === 'next-1') return { people: [chen], next: null };
      if (search === 'asha') return { people: [asha], next: null };
      return { people: [asha, ben], next: 'next-1' };
    });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Chen')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Search by name or email'), { target: { value: ' asha ' } });
    await waitFor(() => expect(adminService.people).toHaveBeenCalledWith({ search: 'asha' }));
    await waitFor(() => expect(screen.queryByText('Ben')).toBeNull());
    vi.mocked(adminService.people).mockResolvedValue({ people: [], next: null });
    fireEvent.change(screen.getByPlaceholderText('Search by name or email'), { target: { value: 'zzz' } });
    expect(await screen.findByText('Nobody matches “zzz”.')).toBeTruthy();
  });
});

describe('how each person has the app (14c)', () => {
  it('above the list: how many have the app each way, and the AI cost; pressing one shows only those people', async () => {
    draw();
    const group = await screen.findByRole('group', { name: 'Show people' }, SLOW);
    await within(group).findByTestId('count-everyone');
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Everyone1,240', 'Paying12', 'Covered by a business800', 'Free425', 'Blocked0']);
    expect(screen.getByText('AI cost this month:').textContent).toBe('AI cost this month: $4.12');
    expect(adminService.peopleSummary).toHaveBeenCalledWith({ zone: myZone() });
    vi.mocked(adminService.people).mockResolvedValue({ people: [chen], next: null });
    fireEvent.click(within(group).getByRole('button', { name: /^Paying/ }));
    await waitFor(() => expect(adminService.people).toHaveBeenLastCalledWith({ search: '', show: 'paying' }));
    await waitFor(() => expect(screen.queryByText('Asha')).toBeNull());
    expect(within(group).getByRole('button', { name: /^Paying/ }).getAttribute('aria-pressed')).toBe('true');
    // Nobody of a kind says so.
    vi.mocked(adminService.people).mockResolvedValue({ people: [], next: null });
    fireEvent.click(within(group).getByRole('button', { name: /^Covered/ }));
    expect(await screen.findByText('Nobody is covered by a business yet.')).toBeTruthy();
  });

  it('Test purchases is there once somebody has one, and lists them', async () => {
    vi.mocked(adminService.peopleSummary).mockResolvedValue({ everyone: 1240, paying: 12, test: 2, business: 800, free: 423, blocked: 0, aiCostMicro: 0 });
    draw();
    const chip = await screen.findByRole('button', { name: /^Test purchases/ }, SLOW);
    expect(chip.textContent).toBe('Test purchases2');
    vi.mocked(adminService.people).mockResolvedValue({ people: [{ ...chen, own: { ...chen.own, test: true } }], next: null });
    // The last one goes while he is looking at them: the button he pressed stays.
    vi.mocked(adminService.peopleSummary).mockResolvedValue({ everyone: 1240, paying: 12, test: 0, business: 800, free: 425, blocked: 0, aiCostMicro: 0 });
    fireEvent.click(chip);
    expect(await screen.findByText('Pro, a test purchase on Google Play')).toBeTruthy();
    expect(adminService.people).toHaveBeenLastCalledWith({ search: '', show: 'test' });
    expect(screen.getByRole('button', { name: /^Test purchases/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it.each([
    ['before', ['late', 'paying']],
    ['after', ['paying', 'late']],
  ])("a filter pressed while Show more is on its way: the late page is dropped, though it comes %s the filter's own answer", async (_when, order) => {
    const page = (names, next) => ({ people: names.map((name) => person(name, { id: name })), next });
    let late;
    let paying;
    vi.mocked(adminService.people).mockImplementation(({ show = null, after = null } = {}) => {
      if (after === 'everyone-2') return new Promise((r) => (late = r));
      if (after === 'paying-2') return Promise.resolve(page(['PayerTwo'], null));
      if (show === 'paying') return new Promise((r) => (paying = r));
      return Promise.resolve(page(['FreeNew'], 'everyone-2'));
    });
    draw();
    await screen.findByText('FreeNew', {}, SLOW);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(late).toBeTypeOf('function'));
    fireEvent.click(screen.getByRole('button', { name: /^Paying/ }));
    await waitFor(() => expect(paying).toBeTypeOf('function'));
    // Before Paying's own answer nobody is shown under it.
    expect(rowTexts(screen.getByRole('table'))).toEqual([]);
    const answers = { late: () => late(page(['FreeOld'], 'everyone-3')), paying: () => paying(page(['PayerOne'], 'paying-2')) };
    for (const which of order) {
      await act(async () => answers[which]());
      expect(screen.queryByText('FreeOld')).toBeNull();
    }
    expect(rowTexts(screen.getByRole('table')).map((r) => r[0])).toEqual(['PayerOne']);
    // And the next page asked for is Paying's own.
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await screen.findByText('PayerTwo');
    expect(rowTexts(screen.getByRole('table')).map((r) => r[0])).toEqual(['PayerOne', 'PayerTwo']);
    expect(adminService.people).toHaveBeenLastCalledWith({ search: '', show: 'paying', after: 'paying-2' });
  });

  it('nothing on the page gives a person anything: no tick, no number, no Pro (Kd, 2026-12-29)', async () => {
    draw();
    await screen.findByText('Asha', {}, SLOW);
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryAllByRole('combobox')).toEqual([]);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent).filter((w) => /give|set|take back|tick/i.test(w))).toEqual([]);
  });

  it("back at the window the list and the counts are read again, but not under somebody's open days", async () => {
    draw();
    await screen.findByText('Asha');
    await screen.findByTestId('count-everyone');
    const spy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5000);
    fireEvent.focus(window);
    await waitFor(() => expect(adminService.people).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(adminService.peopleSummary).toHaveBeenCalledTimes(2));
    vi.mocked(adminService.personDays).mockResolvedValue(benDays);
    fireEvent.click(await daysButton('Ben'));
    await screen.findByRole('region', { name: "Ben's days" }, SLOW);
    spy.mockReturnValue(Date.now() + 10000);
    fireEvent.focus(window);
    await waitFor(() => expect(adminService.peopleSummary).toHaveBeenCalledTimes(3));
    expect(adminService.people).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('What you did: each change with when and whose email, newest first; Show more; nothing yet says so', async () => {
    vi.mocked(adminService.changes)
      .mockResolvedValueOnce({ changes: [{ id: '9', at: '2026-12-29T09:40:00.000Z', kind: 'website_put_back', business: 'Iron House' }, { id: '8', at: '2026-12-29T09:30:00.000Z', kind: 'website_taken_down', business: 'Iron House' }], next: '8' })
      .mockResolvedValueOnce({ changes: [{ id: '7', at: '2026-12-28T09:30:00.000Z', kind: 'limit', person: { name: 'Leo', email: 'leo@gmail.com' }, feature: 'meal_scan', perDay: 15 }], next: null });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'What you did' }, SLOW));
    const table = await screen.findByRole('table', {}, SLOW);
    const shown = () => rowTexts(table).map((r) => r.slice(1));
    expect(shown()).toEqual([
      ['Put the website of Iron House back online', ''],
      ['Took down the website of Iron House', ''],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(shown()).toHaveLength(3));
    expect(shown()[2]).toEqual(['Set meal scans to 15 a day for Leo', 'leo@gmail.com']);
    expect(adminService.changes).toHaveBeenLastCalledWith({ before: '8' });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    vi.mocked(adminService.changes).mockResolvedValue({ changes: [], next: null });
    fireEvent.click(screen.getByRole('button', { name: 'People' }));
    fireEvent.click(await screen.findByRole('button', { name: 'What you did' }));
    expect(await screen.findByText("You haven't changed anything here yet.")).toBeTruthy();
  });
});

describe("the gym console", () => {
  it('has no Admin line, and never asks about the admin page', async () => {
    render(
      <MemoryRouter initialEntries={['/console']}>
        <Routes>
          <Route path="/console" element={<ConsoleLayout><p>Your businesses</p></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Your businesses')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
    expect(screen.queryByText('Admin')).toBeNull();
    expect(adminService.door).not.toHaveBeenCalled();
  });
});

describe('Business websites (Q6; Kd, 2026-12-12)', () => {
  const live = { gymId: 'g1', name: 'Iron House', city: 'Guwahati', address: 'https://kwazo.fyi/iron-house', status: 'live', takenDownAt: null };
  const down = { ...live, status: 'taken_down', takenDownAt: '2026-12-12T10:00:00.000Z' };

  it('finds a website by the address pasted from a complaint, asks first under it, takes it down and says its owners were emailed', async () => {
    vi.mocked(adminService.websites).mockResolvedValue({ pages: [live], more: false });
    vi.mocked(adminService.takeDown).mockResolvedValue({ page: down, took: true, owners: 2, emailed: 2 });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'Business websites' }));
    fireEvent.change(screen.getByLabelText('Find a business website'), { target: { value: 'https://kwazo.fyi/iron-house' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('Iron House')).toBeTruthy();
    expect(adminService.websites).toHaveBeenCalledWith('https://kwazo.fyi/iron-house');
    expect(screen.getByText('Live')).toBeTruthy();
    // Nothing happens on the first press: a box under it names the business and what will happen.
    fireEvent.click(screen.getByRole('button', { name: 'Take this website down' }));
    expect(adminService.takeDown).not.toHaveBeenCalled();
    const ask = screen.getByRole('group', { name: "Take Iron House's website offline?" });
    expect(ask.textContent).toContain("Visitors will read that the page isn't available, and Google will drop it. Its owners are emailed. Only you can put it back.");
    fireEvent.click(within(ask).getByRole('button', { name: 'Take this website down' }));
    expect(await screen.findByText("Iron House's website is offline. Its owners have been emailed.")).toBeTruthy();
    expect(adminService.takeDown).toHaveBeenCalledWith('g1');
    expect(screen.getByText(/^Taken down · /)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Put back online' })).toBeTruthy();
  });

  it('opened, it lists the websites changed most recently, so a complaint is acted on without knowing the address', async () => {
    vi.mocked(adminService.websites).mockResolvedValue({ pages: [live], more: true });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'Business websites' }));
    expect(await screen.findByText('Iron House')).toBeTruthy();
    expect(adminService.websites).toHaveBeenCalledWith('');
    expect(screen.getByText('Websites changed most recently. Type a name above to find any other.')).toBeTruthy();
    expect(screen.queryByText(/More businesses match/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Take this website down' })).toBeTruthy();
  });

  it('an email that did not go is said, with what to do; a website already down says so; nothing found says so', async () => {
    // The list when the tab opens, then the search.
    vi.mocked(adminService.websites).mockResolvedValueOnce({ pages: [], more: false });
    vi.mocked(adminService.websites).mockResolvedValueOnce({ pages: [live], more: false });
    vi.mocked(adminService.takeDown).mockResolvedValueOnce({ page: down, took: true, owners: 2, emailed: 1 });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'Business websites' }));
    expect(await screen.findByText('No business has saved a website yet.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Find a business website'), { target: { value: 'iron' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Take this website down' }));
    fireEvent.click(within(screen.getByRole('group', { name: "Take Iron House's website offline?" })).getByRole('button', { name: 'Take this website down' }));
    expect(await screen.findByText("Iron House's website is offline. The email to 1 of its owners didn't go: write to them from support@getkwazo.com.")).toBeTruthy();

    vi.mocked(adminService.websites).mockResolvedValueOnce({ pages: [], more: false });
    fireEvent.change(screen.getByLabelText('Find a business website'), { target: { value: 'nobody' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('No business website found for “nobody”.')).toBeTruthy();
  });

  it("Reports to look at: each visitor's reason and words, its website with Take this website down, and Mark as done", async () => {
    const report = { id: 'r1', page: live, reason: 'scam', details: 'Asks for UPI before the trial.', at: '2026-12-12T09:30:00.000Z' };
    vi.mocked(adminService.reports).mockResolvedValue({ reports: [report], more: false });
    vi.mocked(adminService.websites).mockResolvedValue({ pages: [], more: false });
    vi.mocked(adminService.reportDone).mockResolvedValue(undefined);
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'Business websites' }));
    expect(await screen.findByText('Reports to look at')).toBeTruthy();
    expect(await screen.findByText("It's a scam or asks for payment details")).toBeTruthy();
    expect(screen.getByText('“Asks for UPI before the trial.”')).toBeTruthy();
    expect(screen.getByText('Iron House')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Take this website down' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));
    expect(await screen.findByText('Marked as done.')).toBeTruthy();
    expect(adminService.reportDone).toHaveBeenCalledWith('r1');
    expect(screen.queryByText('“Asks for UPI before the trial.”')).toBeNull();
    expect(screen.getByText('No reports to look at.')).toBeTruthy();
  });
});
