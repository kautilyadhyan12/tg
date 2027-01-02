// CLOCK IN, CLOCK OUT, AND STAFF HOURS, drawn (ROADMAP 32a-i; spec Part 3 §19). Only the network is mocked.
//
// The worst thing these screens could do: show one member of staff another's hours, or close a
// shift nobody finished as of now. So what each person's page ASKS the server is checked, and a
// missed clock-out is never sent without the time somebody typed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ROLE_PRIVILEGES } from '@app/shared';
import { linesOf, pickLine, pickTime, pickedLine } from '../../test-pickers';

const svc = {
  clock: vi.fn(),
  clockIn: vi.fn(),
  clockOut: vi.fn(),
  mine: vi.fn(),
  all: vi.fn(),
  person: vi.fn(),
  personWork: vi.fn(),
  mineWork: vi.fn(),
  summary: vi.fn(),
  review: vi.fn(),
  setRecords: vi.fn(),
  setWeekStart: vi.fn(),
  approve: vi.fn(),
  addHours: vi.fn(),
  changeHours: vi.fn(),
  removeHours: vi.fn(),
  exportFile: vi.fn(),
};
const orgApi = { getMine: vi.fn() };
const live = vi.hoisted(() => ({ listeners: new Set() }));
vi.mock('./liveNews', async (importOriginal) => {
  const actual = await importOriginal();
  const { useEffect, useRef } = await import('react');
  return {
    ...actual,
    useLiveNews: (gymId, onMessage, active = true) => {
      const latest = useRef(onMessage);
      latest.current = onMessage;
      useEffect(() => {
        if (!active || !gymId) return undefined;
        const listener = { fn: (message) => latest.current(message) };
        live.listeners.add(listener);
        return () => live.listeners.delete(listener);
      }, [gymId, active]);
    },
  };
});
const tell = (message) =>
  act(() => {
    for (const listener of live.listeners) listener.fn(message);
  });
vi.mock('../../api/staffHoursApi', () => ({ staffHoursService: svc }));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: orgApi };
});
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-owner', displayName: 'Kd Owner' } }) }));

const StaffHours = (await import('./StaffHours')).default;
const StaffClock = (await import('../../components/console/StaffClock')).default;
const { StaffPersonPanel } = await import('./MembersStaffPanels');
const { resetConsoleOrgs } = await import('./consoleOrgs');
const { orgWords } = await import('./consoleView');

const org = (over = {}) => ({
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: [...ROLE_PRIVILEGES.owner],
  timezone: 'Asia/Kolkata',
  clockFormat: '12h',
  orgType: 'gym',
  ownHours: null,
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
  ...over,
});
const TRAINER = { staffRole: 'trainer', privileges: [...ROLE_PRIVILEGES.trainer] };
const person = (userId, name, minutes, over = {}) => ({ userId, name, role: 'trainer', roleName: null, coOwner: false, onStaff: true, recordsHours: true, open: null, minutes, waiting: { entries: 0, minutes: 0, check: 0 }, ownerApproves: false, ...over });
const WEEK = { from: '2026-12-21', to: '2026-12-27', today: '2026-12-23', weekStart: 1 };
const ALL = {
  ...WEEK,
  toApprove: null,
  people: [
    person('u-arjun', 'Arjun Das', [480, 0, 507, 0, 0, 0, 0]),
    person('u-maya', 'Maya Roy', [0, 0, 0, 0, 0, 0, 0], { role: 'manager', open: { clockedInAt: '2026-12-22T03:32:00.000Z', workDay: '2026-12-22', missed: true } }),
  ],
};
const ARJUN = {
  ...WEEK,
  userId: 'u-arjun',
  name: 'Arjun Das',
  recordsHours: true,
  open: null,
  toApprove: null,
  own: true,
  ownerApproves: false,
  days: [
    { day: '2026-12-21', minutes: 480, removed: [], entries: [{ id: 'e1', clockedInAt: '2026-12-21T03:30:00.000Z', clockedOutAt: '2026-12-21T11:30:00.000Z', addedLater: false, minutes: 480, approved: true, changes: [] }] },
    { day: '2026-12-23', minutes: 507, removed: [], entries: [{ id: 'e2', clockedInAt: '2026-12-23T03:32:00.000Z', clockedOutAt: '2026-12-23T11:59:00.000Z', addedLater: true, minutes: 507, approved: false, changes: [] }] },
  ],
};
const NO_WORK = { from: '2026-12-21', to: '2026-12-27', today: '2026-12-23', weekStart: 1, canCorrect: true, teachers: [], currency: 'INR', userId: 'u-arjun', name: 'Arjun Das', onStaff: true, totals: { classes: 0, attendees: null, sessions: 0, noShows: 0, lateCancels: 0, notMarked: 0 }, classes: [], sessions: [] };
const refusal = (status, error, message) => Object.assign(new Error('refused'), { response: { status, data: { error, message } } });

let where;
const Where = () => {
  where = useLocation();
  return null;
};
const openPage = (row = org(), at = '/console/iron-house/hours?view=hours') => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [row], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={[at]}>
      <Where />
      <Routes>
        <Route path="/console/:orgSlug/hours" element={<StaffHours />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  );
};
const openClock = (row = org({ ...TRAINER, ownHours: 'clocks' }), props = {}) =>
  render(
    <MemoryRouter>
      <StaffClock org={row} {...props} />
    </MemoryRouter>,
  );

const IDLE = { recordsHours: true, open: null, today: '2026-12-23' };
const running = (clockedInAt = '2026-12-23T03:32:00.000Z', workDay = '2026-12-23') => ({ recordsHours: true, open: { entryId: 'e9', clockedInAt, workDay, state: 'running' }, today: '2026-12-23' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-23T06:00:00Z')); // 11:30 am in Kolkata
  for (const f of Object.values(svc)) f.mockReset();
  svc.personWork.mockResolvedValue(NO_WORK);
  svc.mineWork.mockResolvedValue(NO_WORK);
  orgApi.getMine.mockReset();
  resetConsoleOrgs();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const dayOn = (label) => screen.getByRole('button', { name: label }).value;
const pickDate = (label, day) => {
  fireEvent.click(screen.getByRole('button', { name: label }));
  fireEvent.click(within(screen.getByRole('dialog', { name: `${label}: pick a date` })).getByRole('button', { name: day }));
};

describe('the hours on Staff hours', () => {
  it("a member of staff's page asks for their own hours and never for anybody else's", async () => {
    svc.mine.mockResolvedValue(ARJUN);
    openPage(org({ ...TRAINER, ownHours: 'clocks' }), '/console/iron-house/hours?person=u-maya');
    expect(await screen.findByTestId('own-hours')).toBeTruthy();
    expect(svc.mine).toHaveBeenCalledWith('g1', { period: 'this-week' });
    expect(svc.all).not.toHaveBeenCalled();
    expect(svc.person).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Week starts on')).toBeNull();
    const day = screen.getAllByTestId('hours-day')[1];
    expect(day.textContent).toBe('Wed 23 Dec9:02 AM to 5:29 PMAdded laterNot approved yet8 h 27 min');
    // The days shown are in the two calendars, and said nowhere a second time; the total is over the hours.
    expect([dayOn('First day'), dayOn('Last day')]).toEqual(['2026-12-21', '2026-12-27']);
    expect(screen.queryByText('Mon 21 to Sun 27 Dec')).toBeNull();
    expect(screen.getByTestId('own-hours').textContent).toContain('Total: 16 h 27 min');
  });

  it('two weeks each say their own total, and a day with no finish says no hours', async () => {
    const missed = { id: 'e8', clockedInAt: '2026-12-15T03:32:00.000Z', clockedOutAt: null, minutes: 0, addedLater: false, approved: false, changes: [] };
    svc.mine.mockResolvedValue({
      ...ARJUN,
      from: '2026-12-14',
      open: { entryId: 'e8', clockedInAt: missed.clockedInAt, workDay: '2026-12-15', missed: true },
      days: [{ day: '2026-12-15', minutes: 0, removed: [], entries: [missed] }, ...ARJUN.days],
    });
    openPage(org({ ...TRAINER, ownHours: 'clocks' }), '/console/iron-house/hours?when=dates&from=2026-12-14&to=2026-12-27');
    const weeks = await screen.findAllByTestId('hours-week');
    expect(weeks.map((week) => within(week).getByRole('heading').textContent)).toEqual(['Mon 14 to Sun 20 Dec0 min', 'Mon 21 to Sun 27 Dec16 h 27 min']);
    expect(within(weeks[0]).getByTestId('hours-day').textContent).toBe('Tue 15 Dec9:02 AMNo clock-out–');
  });

  it('somebody with no hours here is told who can switch them on, and nothing is asked', async () => {
    openPage(org({ ...TRAINER }));
    expect(await screen.findByText('You have no hours, classes or sessions here. The owner can switch on Records hours for you.')).toBeTruthy();
    expect(svc.mine).not.toHaveBeenCalled();
    expect(svc.all).not.toHaveBeenCalled();
  });

  it("the owner reads everybody's total and days, and opens one person's entries", async () => {
    svc.all.mockResolvedValue(ALL);
    svc.person.mockResolvedValue(ARJUN);
    openPage();
    const row = await screen.findByTestId('hours-row-u-arjun');
    expect(row.textContent).toBe('Arjun DasTrainerApprovedMon 21 Dec: 8 hTue 22 Dec: –Wed 23 Dec: 8 h 27 minThu 24 Dec: –Fri 25 Dec: –Sat 26 Dec: –Sun 27 Dec: –Total: 16 h 27 min');
    expect(screen.getByTestId('hours-row-u-maya').textContent).toContain('No clock-out on Tue 22 Dec');
    expect(screen.getByText('All staff:').textContent).toBe('All staff: 16 h 27 min');
    fireEvent.click(within(row).getByRole('button'));
    const panel = within(await screen.findByRole('dialog', { name: 'Arjun Das' }));
    expect(svc.person).toHaveBeenCalledWith('g1', 'u-arjun', { period: 'this-week' });
    expect((await panel.findAllByTestId('hours-day')).length).toBe(2);
    expect(where.search).toBe('?view=hours&person=u-arjun&show=hours');
    fireEvent.click(panel.getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('nobody recording hours yet: the button opens the staff list', async () => {
    svc.all.mockResolvedValue({ ...ALL, people: [] });
    openPage();
    fireEvent.click(await screen.findByRole('link', { name: 'Open staff list' }));
    expect(where.pathname + where.search).toBe('/console/iron-house/members?view=staff');
  });

  it('a chosen period is asked for once both days are in, and kept in the address', async () => {
    svc.all.mockResolvedValue(ALL);
    openPage();
    await screen.findByTestId('hours-row-u-arjun');
    expect(linesOf('Period')).toEqual(['This week', 'Last week', 'This month', 'Last month', 'Choose dates']);
    pickLine('Period', 'Last month');
    await waitFor(() => expect(svc.all).toHaveBeenLastCalledWith('g1', { period: 'last-month' }));
    expect(where.search).toBe('?view=hours&when=last-month');
  });

  it('the first and the last day are always there, each on its own calendar, and a day picked is asked for at once', async () => {
    svc.all.mockResolvedValue(ALL);
    openPage();
    await screen.findByTestId('hours-row-u-arjun');
    expect([dayOn('First day'), dayOn('Last day')]).toEqual(['2026-12-21', '2026-12-27']);
    pickDate('First day', 'Tue 15 Dec 2026');
    // The week on the screen ends after today, and no day to come can be picked.
    await waitFor(() => expect(svc.all).toHaveBeenLastCalledWith('g1', { from: '2026-12-15', to: '2026-12-23' }));
    expect(where.search).toBe('?view=hours&when=dates&from=2026-12-15&to=2026-12-23');
    expect(pickedLine('Period')).toBe('Choose dates');
    expect([dayOn('First day'), dayOn('Last day')]).toEqual(['2026-12-15', '2026-12-23']);
  });

  it('"Choose dates" opens the first calendar on the days that were on the screen', async () => {
    svc.all.mockResolvedValue(ALL);
    openPage();
    await screen.findByTestId('hours-row-u-arjun');
    expect(screen.queryByRole('dialog', { name: 'First day: pick a date' })).toBeNull();
    pickLine('Period', 'Choose dates');
    const calendar = within(await screen.findByRole('dialog', { name: 'First day: pick a date' }));
    expect(calendar.getByRole('button', { name: 'Mon 21 Dec 2026' }).getAttribute('aria-pressed')).toBe('true');
    expect(where.search).toBe('?view=hours&when=dates&from=2026-12-21&to=2026-12-23');
  });

  it("somebody's own page has the same two calendars", async () => {
    svc.mine.mockResolvedValue(ARJUN);
    openPage(org({ ...TRAINER, ownHours: 'clocks' }), '/console/iron-house/hours');
    await screen.findByTestId('own-hours');
    expect([dayOn('First day'), dayOn('Last day')]).toEqual(['2026-12-21', '2026-12-27']);
    pickDate('Last day', 'Tue 22 Dec 2026');
    await waitFor(() => expect(svc.mine).toHaveBeenLastCalledWith('g1', { from: '2026-12-21', to: '2026-12-22' }));
  });

  it('an answer for the last period arriving late never replaces the one asked for', async () => {
    let late;
    svc.all.mockReturnValueOnce(new Promise((resolve) => { late = resolve; }));
    svc.all.mockResolvedValue({ ...ALL, from: '2026-12-14', to: '2026-12-20', people: [person('u-arjun', 'Arjun Das', [60, 0, 0, 0, 0, 0, 0])] });
    openPage();
    await screen.findByLabelText('Period');
    pickLine('Period', 'Last week');
    expect(await screen.findByText('Mon 14 to Sun 20 Dec')).toBeTruthy();
    await act(async () => late(ALL));
    expect(screen.getByText('All staff:').textContent).toBe('All staff: 1 h');
  });

  it('the week starts on the day the owner picks, saved at once, and the hours are read again', async () => {
    svc.all.mockResolvedValue(ALL);
    svc.setWeekStart.mockResolvedValue({ weekStart: 7 });
    openPage();
    await screen.findByLabelText('Week starts on');
    expect(pickedLine('Week starts on')).toBe('Monday');
    svc.all.mockResolvedValue({ ...ALL, weekStart: 7 });
    pickLine('Week starts on', 'Sunday');
    // It stays on the day picked while that is saved and the hours are read again.
    expect(pickedLine('Week starts on')).toBe('Sunday');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(svc.setWeekStart).toHaveBeenCalledWith('g1', 7);
    await waitFor(() => expect(svc.all.mock.calls.length).toBe(2));
    expect(pickedLine('Week starts on')).toBe('Sunday');
  });

  it('a week start that is refused goes back to the day it was, and says why', async () => {
    svc.all.mockResolvedValue(ALL);
    svc.setWeekStart.mockRejectedValue(refusal(409, 'gym_not_on_plan', 'Choose a plan to make changes.'));
    openPage();
    await screen.findByLabelText('Week starts on');
    pickLine('Week starts on', 'Sunday');
    expect(await screen.findByText('Choose a plan to make changes.')).toBeTruthy();
    expect(pickedLine('Week starts on')).toBe('Monday');
  });

  it('is read again when somebody clocks, the open person with it', async () => {
    svc.all.mockResolvedValue(ALL);
    svc.person.mockResolvedValue(ARJUN);
    openPage(org(), '/console/iron-house/hours?view=hours&person=u-arjun');
    await screen.findByRole('dialog', { name: 'Arjun Das' });
    const [all, one] = [svc.all.mock.calls.length, svc.person.mock.calls.length];
    tell({ what: 'staffHours', change: 'clocked' });
    await waitFor(() => expect([svc.all.mock.calls.length, svc.person.mock.calls.length]).toEqual([all + 1, one + 1]));
    tell({ what: 'people' });
    expect(svc.all.mock.calls.length).toBe(all + 1);
  });

  it('a read that fails says so with Try again', async () => {
    svc.all.mockRejectedValueOnce(refusal(500, 'internal', undefined));
    openPage();
    svc.all.mockResolvedValue(ALL);
    fireEvent.click(await screen.findByRole('button', { name: /Try again/ }));
    expect(await screen.findByTestId('hours-row-u-arjun')).toBeTruthy();
  });

  it('a long list shows ten people and a View all button on a phone, and View fewer after it', async () => {
    svc.all.mockResolvedValue({ ...ALL, people: Array.from({ length: 14 }, (_, i) => person(`u-${i}`, `Person ${i}`, [0, 0, 0, 0, 0, 0, 0])) });
    openPage();
    const later = () => screen.getAllByTestId(/^hours-row-/).filter((r) => r.className.includes('c-hours-later')).length;
    fireEvent.click(await screen.findByRole('button', { name: 'View all 14' }));
    expect(later()).toBe(0);
    expect(screen.queryByRole('button', { name: 'View all 14' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(later()).toBe(4);
  });
});

describe('the clock', () => {
  it('nothing is drawn or asked for somebody whose hours are not recorded', () => {
    for (const ownHours of [null, 'kept', undefined]) openClock(org({ ownHours }));
    expect(screen.queryByTestId('staff-clock')).toBeNull();
    expect(svc.clock).not.toHaveBeenCalled();
  });

  it('Clock in, then since when, then Clock out', async () => {
    svc.clock.mockResolvedValue(IDLE);
    svc.clockIn.mockResolvedValue(running());
    svc.clockOut.mockResolvedValue(IDLE);
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Clock in' }));
    expect(await screen.findByText('Clocked in since 9:02 AM')).toBeTruthy();
    expect(svc.clockIn).toHaveBeenCalledWith('g1', expect.stringMatching(/^[0-9a-f-]{36}$/));
    fireEvent.click(screen.getByRole('button', { name: 'Clock out' }));
    expect(await screen.findByText("You're clocked out")).toBeTruthy();
    expect(svc.clockOut).toHaveBeenCalledWith('g1', 'e9', null);
    expect(screen.getByRole('link', { name: 'Your hours' }).getAttribute('href')).toBe('/console/iron-house/hours?show=hours');
  });

  it('a long shift is asked about first: now, or the time they finished', async () => {
    vi.setSystemTime(new Date('2026-12-23T14:00:00Z')); // 10 h 28 min after they clocked in
    svc.clock.mockResolvedValue(running());
    svc.clockOut.mockResolvedValue(IDLE);
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Clock out' }));
    const box = within(await screen.findByRole('dialog', { name: 'Clock out' }));
    expect(box.getByText('You clocked in at 9:02 AM on Wed 23 Dec.')).toBeTruthy();
    expect(svc.clockOut).not.toHaveBeenCalled();
    fireEvent.click(box.getByRole('button', { name: 'Yes, clock out now' }));
    await waitFor(() => expect(svc.clockOut).toHaveBeenCalledWith('g1', 'e9', null));
  });

  it('a missed clock-out is asked for by its day, and sent only with the time they typed', async () => {
    vi.setSystemTime(new Date('2026-12-24T03:30:00Z'));
    svc.clock.mockResolvedValue({ ...running(), today: '2026-12-24' });
    svc.clockOut.mockRejectedValueOnce(refusal(409, 'finish_in_future', 'That time has not come yet.'));
    svc.clockOut.mockResolvedValue({ ...IDLE, today: '2026-12-24' });
    openClock();
    expect(await screen.findByText('You did not clock out on Wed 23 Dec. When did you finish?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Clock (in|out)/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add finish time' }));
    const box = within(await screen.findByRole('dialog', { name: 'When did you finish?' }));
    expect(box.getByRole('button', { name: 'Save finish time' }).disabled).toBe(true);
    expect(linesOf('Day', box)).toEqual(['Wed 23 Dec', 'Thu 24 Dec']);
    expect(pickedLine('Day', box)).toBe('Wed 23 Dec');
    pickTime('Time you finished', { hour: '5', minute: '30', meridiem: 'PM' }, box);
    fireEvent.click(box.getByRole('button', { name: 'Save finish time' }));
    expect(await box.findByText('That time has not come yet.')).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: 'Save finish time' }));
    expect(await screen.findByText('Finish time saved')).toBeTruthy();
    for (const call of svc.clockOut.mock.calls) expect(call).toEqual(['g1', 'e9', { day: '2026-12-23', time: '17:30' }]);
    expect(screen.getByRole('button', { name: 'Clock in' })).toBeTruthy();
  });

  it('a finish that was not saved, because the entry has another, is said so and never called saved', async () => {
    const WHY = 'That time was not saved. You already have a finish time: 5:00 PM on 23 December.';
    for (const after of [{ ...IDLE, today: '2026-12-24' }, { ...running('2026-12-24T03:00:00.000Z', '2026-12-24'), open: { entryId: 'e10', clockedInAt: '2026-12-24T03:00:00.000Z', workDay: '2026-12-24', state: 'running' } }]) {
      vi.setSystemTime(new Date('2026-12-24T03:30:00Z'));
      svc.clock.mockResolvedValue({ ...running(), today: '2026-12-24' });
      svc.clockOut.mockRejectedValueOnce(refusal(409, 'already_finished', WHY));
      openClock();
      fireEvent.click(await screen.findByRole('button', { name: 'Add finish time' }));
      const box = within(await screen.findByRole('dialog', { name: 'When did you finish?' }));
      pickTime('Time you finished', { hour: '7', minute: '00', meridiem: 'PM' }, box);
      svc.clock.mockResolvedValue(after);
      fireEvent.click(box.getByRole('button', { name: 'Save finish time' }));
      expect(await screen.findByText(WHY)).toBeTruthy();
      expect(await screen.findByText(after.open === null ? "You're not clocked in" : 'Clocked in since 8:30 AM')).toBeTruthy();
      expect(screen.queryByText('Finish time saved')).toBeNull();
      expect(screen.queryByRole('dialog')).toBeNull();
      // Said until the next press.
      if (after.open === null) svc.clockIn.mockResolvedValueOnce(running('2026-12-24T03:30:00.000Z', '2026-12-24'));
      else svc.clockOut.mockResolvedValueOnce(IDLE);
      fireEvent.click(screen.getByRole('button', { name: /^Clock (in|out)$/ }));
      await waitFor(() => expect(screen.queryByText(WHY)).toBeNull());
      cleanup();
    }
  });

  it.each([
    ['Did you finish just now?', '2026-12-23T14:00:00Z', 'Clock out', 'Clock out'],
    ['When did you finish?', '2026-12-24T03:30:00Z', 'Add finish time', 'When did you finish?'],
  ])('a box left open (%s) goes with its entry, and never comes back on the next one', async (_, now, button, name) => {
    vi.setSystemTime(new Date(now));
    svc.clock.mockResolvedValue(running());
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: button }));
    expect(await screen.findByRole('dialog', { name })).toBeTruthy();
    // Clocked out on their phone.
    svc.clock.mockResolvedValue(IDLE);
    tell({ what: 'staffHours', change: 'yours' });
    expect(await screen.findByText("You're clocked out. Check your finish time in your hours.")).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    svc.clockIn.mockResolvedValue({ ...running(new Date(now).toISOString(), now.slice(0, 10)), open: { entryId: 'e10', clockedInAt: new Date(now).toISOString(), workDay: now.slice(0, 10), state: 'running' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clock in' }));
    expect(await screen.findByText(/^Clocked in since/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a clock-out that was saved but whose answer was lost says they are clocked out, never that it failed', async () => {
    svc.clock.mockResolvedValue(running());
    svc.clockOut.mockRejectedValue(new Error('Network Error'));
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Clock out' }));
    expect(await screen.findByRole('alert')).toBeTruthy(); // the entry is still open: it did fail
    svc.clock.mockResolvedValue(IDLE);
    fireEvent.click(screen.getByRole('button', { name: 'Clock out' }));
    expect(await screen.findByText("You're clocked out. Check your finish time in your hours.")).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    // The same with a time typed.
    vi.setSystemTime(new Date('2026-12-24T03:30:00Z'));
    svc.clock.mockResolvedValue(running());
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Add finish time' }));
    const box = within(await screen.findByRole('dialog', { name: 'When did you finish?' }));
    pickTime('Time you finished', { hour: '5', minute: '30', meridiem: 'PM' }, box);
    svc.clock.mockResolvedValue(IDLE);
    fireEvent.click(box.getByRole('button', { name: 'Save finish time' }));
    expect(await screen.findByText("You're clocked out. Check your finish time in your hours.")).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a clock-in that was saved but whose answer was lost is not called failed', async () => {
    svc.clock.mockResolvedValueOnce(IDLE);
    svc.clock.mockResolvedValue(running());
    svc.clockIn.mockRejectedValueOnce(new Error('Network Error'));
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Clock in' }));
    expect(await screen.findByText('Clocked in since 9:02 AM')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('what was said about an earlier press never comes back once another shift has come and gone', async () => {
    const phone = (clock) => {
      svc.clock.mockResolvedValue(clock);
      tell({ what: 'staffHours', change: 'yours' });
    };
    // A Clock in that was saved, its answer lost; then clocked out on their phone.
    svc.clock.mockResolvedValueOnce(IDLE);
    svc.clock.mockResolvedValue(running());
    svc.clockIn.mockRejectedValueOnce(new Error('Network Error'));
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Clock in' }));
    expect(await screen.findByText('Clocked in since 9:02 AM')).toBeTruthy();
    phone(IDLE);
    expect(await screen.findByText("You're not clocked in")).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    // A finish saved here; then a whole shift on their phone.
    vi.setSystemTime(new Date('2026-12-24T03:30:00Z'));
    svc.clock.mockResolvedValue(running());
    svc.clockOut.mockResolvedValueOnce(IDLE);
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Add finish time' }));
    const box = within(await screen.findByRole('dialog', { name: 'When did you finish?' }));
    pickTime('Time you finished', { hour: '5', minute: '30', meridiem: 'PM' }, box);
    fireEvent.click(box.getByRole('button', { name: 'Save finish time' }));
    expect(await screen.findByText('Finish time saved')).toBeTruthy();
    phone({ ...running(), open: { entryId: 'e10', clockedInAt: '2026-12-24T03:00:00.000Z', workDay: '2026-12-24', state: 'running' } });
    expect(await screen.findByText('Clocked in since 8:30 AM')).toBeTruthy();
    phone(IDLE);
    expect(await screen.findByText("You're not clocked in")).toBeTruthy();
    expect(screen.queryByText('Finish time saved')).toBeNull();
  });

  it("the answer to their own press counts, even where a read begun after it fails or saw the clock as it was", async () => {
    const held = () => {
      let settle;
      const promise = new Promise((resolve, reject) => {
        settle = { resolve, reject };
      });
      return { promise, ...settle };
    };
    for (const late of ['fails', 'is old']) {
      svc.clock.mockResolvedValue(running());
      const press = held();
      const overtook = held();
      svc.clockOut.mockReturnValueOnce(press.promise);
      openClock();
      fireEvent.click(await screen.findByRole('button', { name: 'Clock out' }));
      // The live line is told first, and its read is still out when the press is answered.
      svc.clock.mockReturnValueOnce(overtook.promise);
      svc.clock.mockRejectedValue(new Error('Network Error'));
      tell({ what: 'staffHours', change: 'yours' });
      await act(async () => press.resolve(IDLE));
      expect(await screen.findByText("You're clocked out")).toBeTruthy();
      await act(async () => (late === 'fails' ? overtook.reject(new Error('Network Error')) : overtook.resolve(running())));
      expect(screen.getByText("You're clocked out")).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Clock in' })).toBeTruthy();
      cleanup();
    }
  });

  it('a read their press overtook is asked again, so a change made since is not missed', async () => {
    svc.clock.mockResolvedValue(running());
    let answer;
    svc.clockOut.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Clock out' }));
    svc.clock.mockReturnValueOnce(new Promise(() => {}));
    svc.clock.mockResolvedValue({ ...running('2026-12-23T05:55:00.000Z'), open: { entryId: 'e10', clockedInAt: '2026-12-23T05:55:00.000Z', workDay: '2026-12-23', state: 'running' } });
    tell({ what: 'staffHours', change: 'yours' });
    await act(async () => answer(IDLE));
    expect(await screen.findByText('Clocked in since 11:25 AM')).toBeTruthy();
  });

  it('a shift that ended after midnight is sent with the day they picked', async () => {
    vi.setSystemTime(new Date('2026-12-24T03:30:00Z'));
    svc.clock.mockResolvedValue({ ...running(), today: '2026-12-24' });
    svc.clockOut.mockResolvedValue({ ...IDLE, today: '2026-12-24' });
    openClock();
    fireEvent.click(await screen.findByRole('button', { name: 'Add finish time' }));
    const box = within(await screen.findByRole('dialog', { name: 'When did you finish?' }));
    pickLine('Day', 'Thu 24 Dec', box);
    pickTime('Time you finished', { hour: '12', minute: '15', meridiem: 'AM' }, box);
    fireEvent.click(box.getByRole('button', { name: 'Save finish time' }));
    expect(await screen.findByText('Finish time saved')).toBeTruthy();
    expect(svc.clockOut.mock.calls).toEqual([['g1', 'e9', { day: '2026-12-24', time: '00:15' }]]);
  });

  it('a press whose answer was lost keeps its key; a new press after it was used up gets another', async () => {
    svc.clock.mockResolvedValue(IDLE);
    svc.clockIn.mockRejectedValueOnce(new Error('Network Error'));
    openClock();
    const press = async () => {
      const button = await screen.findByRole('button', { name: 'Clock in' });
      await waitFor(() => expect(button.disabled).toBe(false));
      fireEvent.click(button);
    };
    await press();
    expect(await screen.findByRole('alert')).toBeTruthy();
    // That press did reach the server, and they clocked out on their phone since: its key starts nothing.
    svc.clockIn.mockResolvedValueOnce(IDLE).mockResolvedValueOnce(running());
    await press();
    expect(await screen.findByText('Clocked in since 9:02 AM')).toBeTruthy();
    const keys = svc.clockIn.mock.calls.map((c) => c[1]);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("the owner switching Records hours on or off is heard at once: the person's businesses are read again", async () => {
    orgApi.getMine.mockResolvedValue({ data: { orgs: [org({ ...TRAINER })], formerOrgs: [] } });
    openClock(org({ ...TRAINER }));
    const before = orgApi.getMine.mock.calls.length;
    tell({ what: 'staffHours', change: 'clocked' });
    expect(orgApi.getMine.mock.calls.length).toBe(before);
    tell({ what: 'staffHours', change: 'setup' });
    await waitFor(() => expect(orgApi.getMine.mock.calls.length).toBe(before + 1));
  });

  it("their own press on another screen is read; somebody else's is not", async () => {
    svc.clock.mockResolvedValue(running());
    openClock();
    expect(await screen.findByText('Clocked in since 9:02 AM')).toBeTruthy();
    const before = svc.clock.mock.calls.length;
    tell({ what: 'staffHours', change: 'clocked' });
    expect(svc.clock.mock.calls.length).toBe(before);
    svc.clock.mockResolvedValue(IDLE);
    tell({ what: 'staffHours', change: 'yours' });
    expect(await screen.findByRole('button', { name: 'Clock in' })).toBeTruthy();
  });

  it("their own press is on Staff hours at once, taken or refused, with no live line to tell it", async () => {
    vi.setSystemTime(new Date('2026-12-24T03:30:00Z'));
    const row = org({ ...TRAINER, ownHours: 'clocks' });
    const missed = { ...ARJUN, open: { clockedInAt: '2026-12-23T03:32:00.000Z', workDay: '2026-12-23', missed: true }, days: [] };
    svc.clock.mockResolvedValue({ ...running(), today: '2026-12-24' });
    svc.mine.mockResolvedValue(missed);
    openPage(row);
    openClock(row);
    expect(await screen.findByText('Nothing recorded for you this week yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add finish time' }));
    const box = within(await screen.findByRole('dialog', { name: 'When did you finish?' }));
    pickTime('Time you finished', { hour: '7', minute: '00', meridiem: 'PM' }, box);
    svc.clockOut.mockRejectedValueOnce(refusal(409, 'already_finished', 'That time was not saved.'));
    svc.clock.mockResolvedValue({ ...IDLE, today: '2026-12-24' });
    svc.mine.mockResolvedValue(ARJUN);
    fireEvent.click(box.getByRole('button', { name: 'Save finish time' }));
    expect(await screen.findByText('That time was not saved.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Nothing recorded for you this week yet.')).toBeNull());
    const before = svc.mine.mock.calls.length;
    svc.clockIn.mockResolvedValue(running('2026-12-24T03:30:00.000Z', '2026-12-24'));
    fireEvent.click(screen.getByRole('button', { name: 'Clock in' }));
    await waitFor(() => expect(svc.mine.mock.calls.length).toBe(before + 1));
  });

  it('a business that can change nothing shows the clock and presses nothing', async () => {
    svc.clock.mockResolvedValue(running());
    openClock(undefined, { readOnly: true });
    expect((await screen.findByRole('button', { name: 'Clock out' })).disabled).toBe(true);
  });
});

describe("Records hours on a person's page", () => {
  const draw = (over = {}, props = {}) => {
    const onRecordsHours = vi.fn();
    const onSeeHours = vi.fn();
    render(
      <MemoryRouter>
        <StaffPersonPanel
          person={{ userId: 'u-arjun', displayName: 'Arjun Das', email: 'a@gmail.com', role: 'trainer', privileges: [], since: '2026-12-01T00:00:00.000Z', isMember: false, recordsHours: false, ...over }}
          roles={[]}
          orgType="gym"
          words={orgWords('gym')}
          viewerIsOwner
          busy={false}
          error={null}
          onClose={vi.fn()}
          onRecordsHours={onRecordsHours}
          onSeeHours={onSeeHours}
          {...props}
        />
      </MemoryRouter>,
    );
    return { part: within(screen.getByTestId('staff-hours')), onRecordsHours, onSeeHours };
  };

  it('off: one button switches it on', () => {
    const { part, onRecordsHours } = draw();
    expect(part.getByText('Switch it on so they can clock in and out at the top of the console.')).toBeTruthy();
    expect(part.queryByRole('button', { name: 'See hours' })).toBeNull();
    fireEvent.click(part.getByRole('button', { name: 'Switch on Records hours' }));
    expect(onRecordsHours).toHaveBeenCalledWith(true);
  });

  it('on: what it does, See hours, and the way off; a refusal is said there', () => {
    const { part, onRecordsHours, onSeeHours } = draw({ recordsHours: true }, { error: { at: 'hours', message: 'Something went wrong.' } });
    expect(part.getByText('They clock in and out at the top of the console, and their hours are in Staff hours.')).toBeTruthy();
    expect(part.getByText('Something went wrong.')).toBeTruthy();
    fireEvent.click(part.getByRole('button', { name: 'See hours' }));
    expect(onSeeHours).toHaveBeenCalled();
    fireEvent.click(part.getByRole('button', { name: 'Switch off Records hours' }));
    expect(onRecordsHours).toHaveBeenCalledWith(false);
  });
});
