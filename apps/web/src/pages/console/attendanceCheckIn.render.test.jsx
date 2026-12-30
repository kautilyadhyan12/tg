// STAFF CHECK-IN AND THE LIVE LOG, AT THE SCREEN (Attendance; ROADMAP 16b-ii).
//
// The worst thing the screen could do: say somebody was checked in who was not, or show
// a name the staff member did not pick — so the green line names the person the SERVER
// checked in, and a slow answer to an older search never replaces a newer one.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, act, within } from '@testing-library/react';
import { Link, MemoryRouter, Routes, Route } from 'react-router-dom';
import { pickDay } from '../../test-pickers';

const api = {
  getMine: vi.fn(),
  getAttendanceDay: vi.fn(),
  getAttendanceHistory: vi.fn(),
  getCheckinLog: vi.fn(),
  findCheckinPeople: vi.fn(),
  staffCheckIn: vi.fn(),
  addVisit: vi.fn(),
  removeVisit: vi.fn(),
};
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: api };
});
// The gym's open line (Stage 4 item 18) has its own tests in `liveNews.render.test.jsx`; here the test
// says what the server would tell the page.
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
        if (!active) return undefined;
        const listener = { gymId, fn: (message) => latest.current(message) };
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
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', displayName: 'Kd' }, logout: vi.fn(), loading: false }),
}));

const Attendance = (await import('./Attendance')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');
const { addDays, gymToday } = await import('./hoursView');
const { dayLabel } = await import('../../components/gym/leaderboardView');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['attendance.read', 'attendance.mark', 'org.manage', 'staff.manage'],
  timezone: 'Europe/London',
  clockFormat: '24h',
  manualAttendanceEnabled: true,
  orgType: 'gym',
  subscription: { status: 'trialing' },
};

const logAnswer = (visits, day = '2026-10-03') => ({ data: { log: { day, timezone: 'Europe/London', clockFormat: '24h', visits } } });
const lv = (id, markedAt, name, over = {}) => ({ id, markedAt, name, method: 'pass', by: 'Front desk', status: null, payment: null, ...over });

const ANIL = { pick: { entryId: 'e-anil' }, name: 'Anil Kumar', memberNumber: '7102', email: null, notice: { status: null, payment: null, onList: true } };
const ANITA = {
  pick: { entryId: 'e-anita' },
  name: 'Anita Kumar',
  memberNumber: '7103',
  email: 'anita@example.com',
  notice: { status: 'Expired', payment: 'Overdue', onList: true },
};

const emptyDay = () => ({
  data: {
    attendance: {
      day: '2026-10-03',
      timezone: 'Europe/London',
      clockFormat: '24h',
      totals: { visits: 0, people: 0 },
      summary: [],
      people: [],
      nextCursor: null,
    },
  },
});

beforeEach(() => {
  resetConsoleOrgs();
  api.getMine.mockReset().mockResolvedValue({ data: { orgs: [ORG], formerOrgs: [] } });
  api.getAttendanceDay.mockReset().mockResolvedValue(emptyDay());
  api.getAttendanceHistory.mockReset();
  api.getCheckinLog.mockReset().mockResolvedValue(logAnswer([]));
  api.findCheckinPeople.mockReset();
  api.staffCheckIn.mockReset();
  api.addVisit.mockReset();
  api.removeVisit.mockReset();
});
afterEach(() => {
  cleanup();
  resetConsoleOrgs();
  vi.useRealTimers();
});

const drawScreen = () =>
  render(
    <MemoryRouter initialEntries={['/console/iron-house/attendance']}>
      <Routes>
        <Route path="/console/:orgSlug/attendance" element={<Attendance />} />
      </Routes>
    </MemoryRouter>,
  );

const typeSearch = async (text) => fireEvent.change(await screen.findByLabelText('Find someone to check in'), { target: { value: text } });

describe('check someone in', () => {
  it('says why the front desk would stop somebody, and still checks them in', async () => {
    // The gym lets in only people with a current membership (16d); Anita's has ended.
    api.findCheckinPeople.mockResolvedValue({ data: { people: [{ ...ANIL, stopped: null }, { ...ANITA, stopped: 'ended' }] } });
    api.staffCheckIn.mockResolvedValue({ data: { result: 'checked_in', person: { name: 'Anita Kumar' }, notice: { status: 'Ended', payment: null, onList: true } } });
    drawScreen();
    await typeSearch('Kumar');
    await screen.findByText('Anita Kumar');
    const line = 'Your front desk sends them to staff: membership ended. You can still check them in here.';
    expect(screen.getAllByText(line)).toHaveLength(1);
    expect(screen.getByText(line).closest('li').textContent).toContain('Anita Kumar');
    fireEvent.click(screen.getByRole('button', { name: 'Check in Anita Kumar' }));
    await waitFor(() => expect(api.staffCheckIn).toHaveBeenCalledWith('g1', ANITA.pick));
    expect(await screen.findByText('Anita Kumar — Checked in')).toBeTruthy();
  });

  it('names the person the server checked in, with their gym words in orange, and empties the search for the next', async () => {
    api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL, ANITA] } });
    api.staffCheckIn.mockResolvedValue({
      data: { result: 'checked_in', person: { name: 'Anita Kumar' }, notice: { status: 'Expired', payment: 'Overdue', onList: true } },
    });
    drawScreen();
    await typeSearch('Kumar');
    await screen.findByText('Anita Kumar');
    expect(api.findCheckinPeople).toHaveBeenCalledWith('g1', 'Kumar');
    expect(screen.getByText('No. 7102')).toBeTruthy();
    expect(screen.getByText('No. 7103 · anita@example.com')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Check in Anita Kumar' }));
    const said = await screen.findByRole('status');
    expect(said.textContent).toContain('Anita Kumar — Checked in');
    expect(said.textContent).toContain('Status: Expired · Payment: Overdue');
    expect(api.staffCheckIn).toHaveBeenCalledTimes(1);
    expect(api.staffCheckIn).toHaveBeenCalledWith('g1', { entryId: 'e-anita' });
    expect(screen.getByLabelText('Find someone to check in').value).toBe('');
    expect(screen.queryByRole('button', { name: 'Check in Anil Kumar' })).toBeNull();
  });

  it('says when somebody was already in, and shows a refusal in the server\'s words', async () => {
    api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL] } });
    api.staffCheckIn.mockResolvedValueOnce({
      data: {
        result: 'already',
        person: { name: 'Anil Kumar' },
        notice: { status: null, payment: null, onList: true },
        firstAt: '2026-10-03T06:02:00.000Z',
        timezone: 'Europe/London',
        clockFormat: '24h',
      },
    });
    drawScreen();
    await typeSearch('Anil');
    fireEvent.click(await screen.findByRole('button', { name: 'Check in Anil Kumar' }));
    expect((await screen.findByRole('status')).textContent).toContain('Anil Kumar — Already checked in at 07:02');

    api.staffCheckIn.mockRejectedValueOnce({ response: { status: 404, data: { error: 'person_not_found', message: "That person isn't on your list any more." } } });
    await typeSearch('Anil');
    fireEvent.click(await screen.findByRole('button', { name: 'Check in Anil Kumar' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain("That person isn't on your list any more."));
    expect(screen.getByRole('status').textContent).not.toContain('Checked in');
  });

  it('never shows an older search\'s late answer over a newer one', async () => {
    let lateAnswer;
    api.findCheckinPeople.mockImplementation((_gym, query) =>
      query === 'An'
        ? new Promise((resolve) => {
            lateAnswer = resolve;
          })
        : Promise.resolve({ data: { people: [ANITA] } }),
    );
    drawScreen();
    await typeSearch('An');
    await waitFor(() => expect(api.findCheckinPeople).toHaveBeenCalledWith('g1', 'An'));
    await typeSearch('Anita');
    await screen.findByText('Anita Kumar');
    await act(async () => lateAnswer({ data: { people: [ANIL, ANITA] } }));
    expect(screen.queryByText('Anil Kumar')).toBeNull();
    expect(screen.getByText('Anita Kumar')).toBeTruthy();
  });

  it("takes the last search's people off the screen the moment the box changes, and after a check-in", async () => {
    let ravi;
    api.findCheckinPeople.mockImplementation((_gym, query) =>
      query === 'Kumar'
        ? Promise.resolve({ data: { people: [ANIL, ANITA] } })
        : new Promise((resolve) => {
            ravi = resolve;
          }),
    );
    api.staffCheckIn.mockResolvedValue({ data: { result: 'checked_in', person: { name: 'Anita Kumar' }, notice: { status: null, payment: null, onList: true } } });
    drawScreen();
    await typeSearch('Kumar');
    await screen.findByRole('button', { name: 'Check in Anil Kumar' });

    // Another name typed over it: nobody from the old search can be pressed while the new one is on its way.
    await typeSearch('Ravi');
    expect(screen.queryByRole('button', { name: /^Check in / })).toBeNull();
    await waitFor(() => expect(api.findCheckinPeople).toHaveBeenCalledWith('g1', 'Ravi'));
    expect(screen.queryByRole('button', { name: /^Check in / })).toBeNull();
    expect(screen.queryByText(/Nobody on your list matches/)).toBeNull();
    await act(async () => ravi({ data: { people: [] } }));
    expect(await screen.findByText(/Nobody on your list matches “Ravi”/)).toBeTruthy();

    // After a check-in the box is empty; the first letter of the next name brings nobody back.
    await typeSearch('Kumar');
    fireEvent.click(await screen.findByRole('button', { name: 'Check in Anita Kumar' }));
    await screen.findByRole('status');
    await typeSearch('K');
    expect(screen.queryByRole('button', { name: /^Check in / })).toBeNull();
  });

  it('says so when nobody matches, and the box is not there without the tick', async () => {
    api.findCheckinPeople.mockResolvedValue({ data: { people: [] } });
    drawScreen();
    await typeSearch('Zed');
    expect(await screen.findByText(/Nobody on your list matches/)).toBeTruthy();
    cleanup();
    resetConsoleOrgs();
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'trainer', privileges: ['members.read', 'attendance.read'] }], formerOrgs: [] } });
    drawScreen();
    await screen.findByRole('heading', { name: "Today's check-ins" });
    expect(screen.queryByRole('heading', { name: 'Check someone in' })).toBeNull();
    expect(screen.queryByLabelText('Find someone to check in')).toBeNull();
    // The page's first line promises only what this person can do.
    expect(screen.getByText(/^Who came in, by day\./)).toBeTruthy();
    expect(screen.queryByText(/Check people in/)).toBeNull();
  });
});

describe('what the search box promises', () => {
  it('names the email only for staff who keep the list', async () => {
    drawScreen();
    expect((await screen.findByLabelText('Find someone to check in')).placeholder).toBe('Name or member number');
    cleanup();
    resetConsoleOrgs();
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, privileges: [...ORG.privileges, 'members.confirm'] }], formerOrgs: [] } });
    drawScreen();
    expect((await screen.findByLabelText('Find someone to check in')).placeholder).toBe('Name, member number or email');
  });
});

// The worst thing the screen could do: add or remove a visit for somebody staff did not
// pick, or without the box that names them and the day.
describe('fixing a visit on Attendance', () => {
  const today = gymToday('Europe/London');
  const yesterday = addDays(today, -1);

  it('an earlier day turns Check in into Add visit, behind a box naming the person and the day', async () => {
    api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL, ANITA] } });
    api.addVisit.mockResolvedValue({ data: { result: 'added', person: { name: 'Anita Kumar' }, day: yesterday } });
    drawScreen();
    const dayBox = await screen.findByLabelText('Day they came');
    expect(dayBox.value).toBe(today);
    // A press on the box opens the calendar: up to today, and 62 days back.
    fireEvent.click(dayBox);
    const dayName = (day) => new RegExp(`^[A-Z][a-z]{2} ${String(Number(day.slice(8)))} `);
    const sheet = within(screen.getByLabelText('Day they came: pick a date'));
    const tomorrow = addDays(today, 1);
    if (tomorrow.slice(0, 7) === today.slice(0, 7)) expect(sheet.getByLabelText(dayName(tomorrow)).disabled).toBe(true);
    else expect(sheet.getByLabelText('Next month').disabled).toBe(true);
    const first = addDays(today, -62);
    const months = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - (Number(first.slice(0, 4)) * 12 + Number(first.slice(5, 7)));
    for (let turns = 0; turns < months; turns += 1) fireEvent.click(sheet.getByLabelText('Previous month'));
    expect(sheet.getByLabelText(dayName(first)).disabled).toBe(false);
    if (first.slice(8) !== '01') expect(sheet.getByLabelText(dayName(addDays(first, -1))).disabled).toBe(true);
    fireEvent.click(dayBox);
    pickDay('Day they came', yesterday);
    expect(dayBox.value).toBe(yesterday);
    await typeSearch('Kumar');
    await screen.findByText('Anita Kumar');
    expect(screen.queryByRole('button', { name: 'Check in Anita Kumar' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add a visit for Anita Kumar' }));
    const box = screen.getByRole('group', { name: 'Add a visit for Anita Kumar' });
    expect(box.textContent).toContain(`Add a visit for Anita Kumar on ${dayLabel(yesterday)}?`);
    expect(box.textContent).toContain('It counts on the leaderboard, unless they already have a visit that day.');
    expect(box.textContent).toContain("In their app, they see who added it and today's date.");
    // Nothing yet, and nobody else can be pressed while the box is open.
    expect(api.addVisit).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Add a visit for Anil Kumar' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add visit' }));
    const said = await screen.findByRole('status');
    expect(said.textContent).toBe(`Anita Kumar — Visit added for ${dayLabel(yesterday)}`);
    expect(api.addVisit).toHaveBeenCalledTimes(1);
    expect(api.addVisit).toHaveBeenCalledWith('g1', { entryId: 'e-anita' }, yesterday);
    expect(api.staffCheckIn).not.toHaveBeenCalled();
  });

  it('Cancel adds nothing; a day that already counts says nothing was added; a refusal is in the server\'s words', async () => {
    api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL] } });
    drawScreen();
    await screen.findByLabelText('Day they came');
    pickDay('Day they came', yesterday);
    await typeSearch('Anil');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a visit for Anil Kumar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.addVisit).not.toHaveBeenCalled();

    api.addVisit.mockResolvedValueOnce({ data: { result: 'already', person: { name: 'Anil Kumar' }, day: yesterday } });
    fireEvent.click(screen.getByRole('button', { name: 'Add a visit for Anil Kumar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add visit' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      `Anil Kumar — Already has a visit that counts on ${dayLabel(yesterday)}. Nothing was added.`,
    );

    api.addVisit.mockRejectedValueOnce({ response: { status: 404, data: { message: "That person isn't on your list any more." } } });
    await typeSearch('Anil');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a visit for Anil Kumar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add visit' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain("That person isn't on your list any more."));
  });

  it('today picked again is back to today, where the button checks in', async () => {
    api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL] } });
    drawScreen();
    const dayBox = await screen.findByLabelText('Day they came');
    pickDay('Day they came', yesterday);
    expect(dayBox.value).toBe(yesterday);
    pickDay('Day they came', today);
    expect(dayBox.value).toBe(today);
    await typeSearch('Anil');
    expect(await screen.findByRole('button', { name: 'Check in Anil Kumar' })).toBeTruthy();
  });

  // V7's worst thing: the box now opens under a row that stays on screen, among other rows. It must be
  // under the row pressed, name only that person, and send only that visit or that person.
  it('Remove opens under the row pressed, the rows around it stay, and only that visit is sent', async () => {
    api.getCheckinLog.mockResolvedValue(
      logAnswer([
        lv('v3', '2026-10-03T06:09:00.000Z', 'Maya Patel'),
        lv('v2', '2026-10-03T06:05:00.000Z', 'Ravi Noapp', { method: 'staff', by: 'Iron Owner' }),
        lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App'),
      ]),
    );
    api.removeVisit.mockResolvedValue({ data: { removed: true, day: '2026-10-03' } });
    drawScreen();
    await screen.findByText('Ravi Noapp');
    fireEvent.click(screen.getByRole('button', { name: "Remove Ravi Noapp's 07:05 check-in" }));
    const box = screen.getByRole('group', { name: "Remove Ravi Noapp's check-in" });
    // Under Ravi's row, in Ravi's place in the list, and about nobody else.
    const ravi = screen.getByText('Ravi Noapp').closest('li');
    expect(ravi.contains(box)).toBe(true);
    expect(ravi.previousElementSibling.textContent).toContain('Maya Patel');
    expect(ravi.nextElementSibling.textContent).toContain('Asha App');
    expect(box.textContent).not.toMatch(/Maya|Asha/);
    expect(screen.getByRole('button', { name: "Remove Maya Patel's 07:09 check-in" })).toBeTruthy();
    expect(screen.getByRole('button', { name: "Remove Asha App's 07:02 check-in" })).toBeTruthy();

    fireEvent.click(within(box).getByRole('button', { name: 'Remove visit' }));
    await waitFor(() => expect(screen.queryByText('Ravi Noapp')).toBeNull());
    expect(api.removeVisit.mock.calls).toEqual([['g1', 'v2']]);
    expect(screen.getByText('Maya Patel')).toBeTruthy();
    expect(screen.getByText('Asha App')).toBeTruthy();
  });

  it('Add visit opens under the person pressed, only they are listed while it is open, and only they are sent', async () => {
    const yesterday = addDays(gymToday('Europe/London'), -1);
    api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL, ANITA] } });
    api.addVisit.mockResolvedValue({ data: { result: 'added', person: { name: 'Anil Kumar' }, day: yesterday } });
    drawScreen();
    await screen.findByLabelText('Day they came');
    pickDay('Day they came', yesterday);
    await typeSearch('Kumar');
    fireEvent.click(await screen.findByRole('button', { name: 'Add a visit for Anil Kumar' }));
    const box = screen.getByRole('group', { name: 'Add a visit for Anil Kumar' });
    expect(screen.getByText('Anil Kumar', { selector: 'span' }).closest('li').contains(box)).toBe(true);
    expect(box.textContent).not.toContain('Anita');
    expect(screen.queryByText('Anita Kumar')).toBeNull();

    fireEvent.click(within(box).getByRole('button', { name: 'Add visit' }));
    await screen.findByRole('status');
    expect(api.addVisit.mock.calls).toEqual([['g1', { entryId: 'e-anil' }, yesterday]]);
    expect(api.staffCheckIn).not.toHaveBeenCalled();
  });

  it('Remove on a visit today: a box names the person and the time; the press is for THAT visit, and it leaves the list', async () => {
    api.getCheckinLog.mockResolvedValue(
      logAnswer([lv('v2', '2026-10-03T06:05:00.000Z', 'Ravi Noapp', { method: 'staff', by: 'Iron Owner' }), lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]),
    );
    api.removeVisit.mockResolvedValue({ data: { removed: true, day: '2026-10-03' } });
    api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL] } });
    api.staffCheckIn.mockResolvedValue({ data: { result: 'checked_in', person: { name: 'Anil Kumar' }, notice: { status: null, payment: null, onList: true } } });
    drawScreen();
    await screen.findByText('Ravi Noapp');
    // A check-in's green line is on screen when the visit is removed.
    await typeSearch('Anil');
    fireEvent.click(await screen.findByRole('button', { name: 'Check in Anil Kumar' }));
    expect((await screen.findByRole('status')).textContent).toContain('Checked in');
    fireEvent.click(screen.getByRole('button', { name: "Remove Ravi Noapp's 07:05 check-in" }));
    const box = screen.getByRole('group', { name: "Remove Ravi Noapp's check-in" });
    expect(box.textContent).toContain("Remove Ravi Noapp's 07:05 check-in?");
    expect(box.textContent).toContain('It no longer counts today, on the leaderboard');
    expect(api.removeVisit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Remove visit' }));
    await waitFor(() => expect(screen.queryByText('Ravi Noapp')).toBeNull());
    expect(api.removeVisit).toHaveBeenCalledTimes(1);
    expect(api.removeVisit).toHaveBeenCalledWith('g1', 'v2');
    expect(screen.getByText('Asha App')).toBeTruthy();
    // "Checked in" may be about the visit just removed: it is not left on screen.
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('Cancel removes nothing; a failed removal says so and keeps the visit; staff without the tick see no Remove', async () => {
    api.getCheckinLog.mockResolvedValue(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
    api.removeVisit.mockRejectedValue({ response: { status: 409, data: { message: 'Your gym has no plan.' } } });
    drawScreen();
    await screen.findByText('Asha App');
    fireEvent.click(screen.getByRole('button', { name: "Remove Asha App's 07:02 check-in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.removeVisit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: "Remove Asha App's 07:02 check-in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove visit' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Your gym has no plan.');
    expect(screen.getByRole('group', { name: "Remove Asha App's check-in" })).toBeTruthy();

    cleanup();
    resetConsoleOrgs();
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, privileges: ['attendance.read'] }], formerOrgs: [] } });
    drawScreen();
    await screen.findByText('Asha App');
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
    expect(screen.queryByLabelText('Day they came')).toBeNull();
  });

  it('a gym with no plan is offered no Remove: the press could only be refused', async () => {
    api.getCheckinLog.mockResolvedValue(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
    api.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, subscription: null, consoleReadOnly: true }], formerOrgs: [] } });
    drawScreen();
    await screen.findByText('Asha App');
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
  });

  it('a page left open past the gym’s midnight still checks in for today, never adds for yesterday by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-10-03T20:00:00.000Z') });
    api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL] } });
    drawScreen();
    const dayBox = await screen.findByLabelText('Day they came');
    expect(dayBox.value).toBe('2026-10-03');
    // Four hours on it is 4 October in London, and nobody touched the box.
    vi.setSystemTime(new Date('2026-10-04T00:30:00.000Z'));
    await typeSearch('Anil');
    expect(await screen.findByRole('button', { name: 'Check in Anil Kumar' })).toBeTruthy();
    expect(screen.getByLabelText('Day they came').value).toBe('2026-10-04');
    expect(screen.queryByRole('button', { name: 'Add a visit for Anil Kumar' })).toBeNull();
  });
});

describe('checked in today', () => {
  it('shows each visit with how and by whom, and on news of a visit added asks from the newest it has', async () => {
    api.getCheckinLog.mockResolvedValueOnce(
      logAnswer([lv('v2', '2026-10-03T06:05:00.000Z', 'Ravi Noapp', { method: 'staff', by: 'Iron Owner' }), lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]),
    );
    drawScreen();
    await screen.findByText('Ravi Noapp');
    expect(screen.getByText('Checked in by Iron Owner')).toBeTruthy();
    expect(screen.getByText('Pass · Front desk')).toBeTruthy();
    expect(screen.getByText('Updates as people check in')).toBeTruthy();
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);

    api.getCheckinLog.mockResolvedValueOnce(
      logAnswer([lv('v3', '2026-10-03T06:09:00.000Z', 'New Person', { method: 'key_tag', by: 'Side door' }), lv('v2', '2026-10-03T06:05:00.000Z', 'Ravi Noapp', { method: 'staff', by: 'Iron Owner' })]),
    );
    tell({ what: 'visits', change: 'added' });
    await screen.findByText('New Person');
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', '2026-10-03T06:05:00.000Z');
    const names = screen.getAllByText(/^(New Person|Ravi Noapp|Asha App)$/).map((el) => el.textContent);
    expect(names).toEqual(['New Person', 'Ravi Noapp', 'Asha App']);
  });

  it('reads nothing on a timer: a minute without news asks nothing, and news of a leaderboard asks nothing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-10-03T10:00:00.000Z'));
    drawScreen();
    await screen.findByText(/Nobody has checked in yet today/);
    const asked = api.getCheckinLog.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    tell({ what: 'leaderboard', change: 'switched' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked);
  });

  // 23a-ii: a row's words are what the person holds, which staff change during the day.
  it('news of a membership changed reads the whole of today, so a row follows a payment marked on another screen', async () => {
    const row = (payment) => logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Maya Patel', { method: 'key_tag', status: 'Active', payment })]);
    api.getCheckinLog.mockResolvedValueOnce(row('Payment due'));
    drawScreen();
    // Money owed is a tag of its own beside the status.
    expect((await screen.findByText('Payment due')).className).toContain('c-tag-warn');
    expect(screen.getByText('Active')).toBeTruthy();
    api.getCheckinLog.mockResolvedValueOnce(row('Paid'));
    tell({ what: 'memberships', entryId: '00000000-0000-4000-8000-000000000001' });
    expect(await screen.findByText('Active · Paid')).toBeTruthy();
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);
    expect(screen.queryByText('Payment due')).toBeNull();
  });

  it('news of a visit removed in another window reads the whole of today, and the row goes', async () => {
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v2', '2026-10-03T06:05:00.000Z', 'Ravi Noapp'), lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
    drawScreen();
    await screen.findByText('Ravi Noapp');
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
    tell({ what: 'visits', change: 'removed' });
    await waitFor(() => expect(screen.queryByText('Ravi Noapp')).toBeNull());
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);
    expect(screen.getByText('Asha App')).toBeTruthy();
  });

  it('news that comes while a read is on its way is read once that one ends: once, and whole if any of it asked for the whole day', async () => {
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Maya Patel', { status: 'Active', payment: 'Payment due' })]));
    drawScreen();
    await screen.findByText('Maya Patel');
    let finish;
    api.getCheckinLog.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    tell({ what: 'visits', change: 'added' });
    await waitFor(() => expect(api.getCheckinLog).toHaveBeenCalledTimes(2));
    // Three more while it is on its way, one of them a visit removed elsewhere.
    tell({ what: 'visits', change: 'added' });
    tell({ what: 'visits', change: 'removed' });
    tell({ what: 'visits', change: 'added' });
    expect(api.getCheckinLog).toHaveBeenCalledTimes(2);
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Maya Patel', { status: 'Active', payment: 'Paid' })]));
    await act(async () => {
      finish(logAnswer([]));
    });
    expect(await screen.findByText('Active · Paid')).toBeTruthy();
    expect(api.getCheckinLog).toHaveBeenCalledTimes(3);
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);
  });

  it("a failure that may clear is tried again shortly; one that will not stops with the server's words, and news asks nothing more", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-10-03T10:00:00.000Z'));
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
    drawScreen();
    await screen.findByText('Asha App');

    api.getCheckinLog.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    tell({ what: 'visits', change: 'added' });
    expect(await screen.findByText("Couldn't refresh — trying again")).toBeTruthy();
    expect(screen.getByText('Asha App')).toBeTruthy();

    api.getCheckinLog.mockRejectedValueOnce({ response: { status: 403, data: { error: 'forbidden', message: "Your role doesn't allow that." } } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(await screen.findByText("Your role doesn't allow that.")).toBeTruthy();
    expect(screen.queryByText('Asha App')).toBeNull();
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
    const asked = api.getCheckinLog.mock.calls.length;
    tell({ what: 'visits', change: 'added' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked);
  });

  it("reads the whole day once at the gym's midnight, so today is the new day with nobody checked in", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // 23:59:30 in London (summer time).
    vi.setSystemTime(new Date('2026-10-03T22:59:30.000Z'));
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
    drawScreen();
    await screen.findByText('Asha App');
    const asked = api.getCheckinLog.mock.calls.length;
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([], '2026-10-04'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked + 1);
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);
    expect(await screen.findByText(/Nobody has checked in yet today/)).toBeTruthy();
  });

  it('news of a person changed (a name, a record merged or deleted) reads the whole of today again', async () => {
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Rita Record')]));
    drawScreen();
    await screen.findByText('Rita Record');
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Rita Renamed')]));
    tell({ what: 'people' });
    expect(await screen.findByText('Rita Renamed')).toBeTruthy();
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);
  });

  it('while the live line cannot open, the log checks for itself every 30 seconds, and stops when the line is back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-10-03T10:00:00.000Z'));
    drawScreen();
    await screen.findByText(/Nobody has checked in yet today/);
    tell({ what: 'refused', message: "Live updates can't connect right now. The page keeps checking for changes until they're back." });
    expect(await screen.findByText("Live updates can't connect right now. The page keeps checking for changes until they're back.")).toBeTruthy();
    const asked = api.getCheckinLog.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked + 2);
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);
    tell({ what: 'ready' });
    const back = api.getCheckinLog.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(back);
  });

  it("a midnight read that comes back on the old day (the browser's clock ahead) is tried again 30 seconds later, not tomorrow", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-10-03T22:59:30.000Z'));
    api.getCheckinLog.mockResolvedValue(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
    drawScreen();
    await screen.findByText('Asha App');
    const asked = api.getCheckinLog.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(32_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked + 1);
    // Still the 3rd: tried again in 30 seconds, and the new day is drawn.
    api.getCheckinLog.mockResolvedValue(logAnswer([], '2026-10-04'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked + 2);
    expect(await screen.findByText(/Nobody has checked in yet today/)).toBeTruthy();
  });

  it('news of people or memberships in a stream (a member saving their profile over and over) is one whole read in 15 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-10-03T10:00:00.000Z'));
    drawScreen();
    await screen.findByText(/Nobody has checked in yet today/);
    const asked = api.getCheckinLog.mock.calls.length;
    // The first after a quiet spell reads at once.
    tell({ what: 'people' });
    await waitFor(() => expect(api.getCheckinLog.mock.calls.length).toBe(asked + 1));
    for (let n = 0; n < 50; n++) {
      tell({ what: n % 2 === 0 ? 'people' : 'memberships', ...(n % 2 === 0 ? {} : { entryId: '00000000-0000-4000-8000-000000000001' }) });
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked + 1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    expect(api.getCheckinLog.mock.calls.length).toBe(asked + 2);
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);
    // A check-in in the meantime is never held back.
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v9', '2026-10-03T09:59:00.000Z', 'Desk Arrival')]));
    tell({ what: 'people' });
    tell({ what: 'visits', change: 'added' });
    expect(await screen.findByText('Desk Arrival')).toBeTruthy();
    expect(api.getCheckinLog.mock.calls.length).toBe(asked + 3);
  });

  it('says why live updates are off beside the heading, until the line opens and the day is read again', async () => {
    drawScreen();
    await screen.findByText(/Nobody has checked in yet today/);
    tell({ what: 'refused', message: 'Live updates are busy right now. The page will try again shortly.' });
    expect(await screen.findByText('Live updates are busy right now. The page will try again shortly.')).toBeTruthy();
    api.getCheckinLog.mockResolvedValueOnce(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
    tell({ what: 'ready' });
    expect(await screen.findByText('Asha App')).toBeTruthy();
    expect(api.getCheckinLog).toHaveBeenLastCalledWith('g1', null);
    expect(screen.getByText('Updates as people check in')).toBeTruthy();
  });

  // At the server's page (50) the list is not the whole day: no count, no "all", and the line says where the rest are.
  it('a day at the server’s page of 50 shows no count and never calls the 50 "all"', async () => {
    const visits = Array.from({ length: 50 }, (_, i) =>
      lv(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, new Date(Date.UTC(2026, 9, 3, 9, 0) - i * 60_000).toISOString(), `Person ${String(i + 1)}`),
    );
    api.getCheckinLog.mockResolvedValueOnce(logAnswer(visits));
    drawScreen();
    await screen.findByText('Person 1');
    const box = screen.getByRole('region', { name: "Today's check-ins" });
    expect(box.querySelector('.c-tag-plain')).toBeNull();
    expect(within(box).queryByRole('button', { name: /^View all/ })).toBeNull();
    expect(within(box).getByRole('button', { name: 'View the latest 50' })).toBeTruthy();
    expect(within(box).getByText('Showing the latest 50. Everyone who came today is in Check-in history for today.')).toBeTruthy();
  });

  // Kd at go: a button a person must press is never out of sight. A box that asks scrolls itself into the
  // window when it opens (the walk measures where it lands; this proves it is asked to).
  it('Remove and Add visit each bring their box into sight when it opens', async () => {
    const asked = vi.fn();
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function into(how) {
      asked(this.getAttribute('aria-label'), how);
    };
    try {
      const yesterday = addDays(gymToday('Europe/London'), -1);
      api.getCheckinLog.mockResolvedValue(logAnswer([lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App')]));
      api.findCheckinPeople.mockResolvedValue({ data: { people: [ANIL] } });
      drawScreen();
      fireEvent.click(await screen.findByRole('button', { name: "Remove Asha App's 07:02 check-in" }));
      expect(asked).toHaveBeenCalledWith("Remove Asha App's check-in", { block: 'nearest' });
      pickDay('Day they came', yesterday);
      await typeSearch('Anil');
      fireEvent.click(await screen.findByRole('button', { name: 'Add a visit for Anil Kumar' }));
      expect(asked).toHaveBeenCalledWith('Add a visit for Anil Kumar', { block: 'nearest' });
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  // Kd at V7's click-through: a busy day must not stretch the page. One under the other, the latest 10
  // show and View all shows the rest (beside Check in, console.css scrolls the list inside the box).
  it('a busy day lists the latest 10 until View all, and View fewer folds them again', async () => {
    const visits = Array.from({ length: 12 }, (_, i) => lv(`v${String(i + 10)}`, `2026-10-03T${String(8 - Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '30' : '10'}:00.000Z`, `Person ${String(i + 1)}`));
    api.getCheckinLog.mockResolvedValueOnce(logAnswer(visits));
    drawScreen();
    await screen.findByText('Person 1');
    const later = () => [...document.querySelectorAll('.c-attend-later')].map((li) => li.querySelector('.c-w6').textContent);
    expect(later()).toEqual(['Person 11', 'Person 12']);
    const button = screen.getByRole('button', { name: 'View all 12' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(later()).toEqual([]);
    expect(screen.getByRole('button', { name: 'View fewer' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(later()).toEqual(['Person 11', 'Person 12']);
  });

  it("shows the gym's status and payment words under a person who has them, and nothing under one who has none", async () => {
    api.getCheckinLog.mockResolvedValueOnce(
      logAnswer([
        lv('v2', '2026-10-03T06:05:00.000Z', 'Maya Patel', { method: 'key_tag', status: 'Active', payment: 'Overdue' }),
        lv('v1', '2026-10-03T06:02:00.000Z', 'Asha App'),
      ]),
    );
    drawScreen();
    const maya = (await screen.findByText('Maya Patel')).closest('li');
    expect(maya.textContent).toContain('Key tag · Front desk');
    expect(maya.textContent).toContain('ActiveOverdue');
    expect([...maya.querySelectorAll('.c-tag-warn')].map((tag) => tag.textContent)).toEqual(['Overdue']);
    const asha = screen.getByText('Asha App').closest('li');
    // Nothing under her but how she came in, then the row's Remove.
    expect(asha.textContent).toBe('07:02Asha AppPass · Front deskRemove');
  });
});

describe('who came, on live news', () => {
  const someone = (name, email) => ({
    userId: null,
    entryId: `e-${name}`,
    displayName: name,
    email,
    visits: [{ day: '2026-10-03', markedAt: '2026-10-03T06:05:00.000Z', method: 'staff', hoursStatus: 'hours_unset', session: null }],
  });
  const dayWith = (people) => ({ data: { attendance: { ...emptyDay().data.attendance, totals: { visits: people.length, people: people.length }, people } } });

  it('reads the day again when a visit changes anywhere, keeping its people on screen until the answer lands; at most once in 15 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getAttendanceDay.mockResolvedValueOnce(dayWith([someone('Ravi Noapp', 'ravi@example.com')]));
    drawScreen();
    await screen.findByText('ravi@example.com');
    let finish;
    api.getAttendanceDay.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    tell({ what: 'visits', change: 'added' });
    await waitFor(() => expect(api.getAttendanceDay).toHaveBeenCalledTimes(2));
    // Still Ravi, never a blank or a spinner, while the read is on its way.
    expect(screen.getByText('ravi@example.com')).toBeTruthy();
    await act(async () => {
      finish(dayWith([someone('Asha App', 'asha@example.com'), someone('Ravi Noapp', 'ravi@example.com')]));
    });
    expect(await screen.findByText('asha@example.com')).toBeTruthy();
    // News within 15 seconds of that read waits for them, and two pieces are one read.
    api.getAttendanceDay.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    tell({ what: 'visits', change: 'removed' });
    tell({ what: 'visits', change: 'added' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(api.getAttendanceDay).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    await waitFor(() => expect(api.getAttendanceDay).toHaveBeenCalledTimes(3));
    // A read again that fails leaves the day as it was, says it could not refresh, and tries again.
    expect(screen.getByText('asha@example.com')).toBeTruthy();
    expect(await screen.findByText("Couldn't refresh — trying again")).toBeTruthy();
    api.getAttendanceDay.mockResolvedValueOnce(dayWith([someone('Asha App', 'asha@example.com')]));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000);
    });
    await waitFor(() => expect(api.getAttendanceDay).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(screen.queryByText("Couldn't refresh — trying again")).toBeNull());
    // News of a leaderboard or a membership is not about who came.
    tell({ what: 'leaderboard', change: 'switched' });
    tell({ what: 'memberships', entryId: '00000000-0000-4000-8000-000000000001' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(api.getAttendanceDay).toHaveBeenCalledTimes(4);
  });

  const paged = (people, nextCursor, visitors = 3) => ({
    data: { attendance: { ...dayWith(people).data.attendance, totals: { visits: visitors, people: visitors }, nextCursor } },
  });

  it('a busy day paged with Show more keeps its pages when news reads it again', async () => {
    const asha = someone('Asha App', 'asha@example.com');
    const ben = someone('Ben Desk', 'ben@example.com');
    const cara = someone('Cara Card', 'cara@example.com');
    const dev = someone('Dev New', 'dev@example.com');
    api.getAttendanceDay.mockResolvedValueOnce(paged([asha, ben], 'page-2'));
    drawScreen();
    await screen.findByText('ben@example.com');
    api.getAttendanceDay.mockResolvedValueOnce(paged([cara], null));
    fireEvent.click(screen.getByRole('button', { name: 'Show more people' }));
    await screen.findByText('cara@example.com');
    // Dev checks in: the day is read again, both pages of it, and nobody is folded away.
    api.getAttendanceDay.mockResolvedValueOnce(paged([dev, asha], 'page-2b', 4)).mockResolvedValueOnce(paged([ben, cara], null, 4));
    tell({ what: 'visits', change: 'added' });
    await screen.findByText('dev@example.com');
    expect(api.getAttendanceDay).toHaveBeenCalledTimes(4);
    expect(api.getAttendanceDay.mock.calls[3][1]).toMatchObject({ cursor: 'page-2b' });
    for (const email of ['asha@example.com', 'ben@example.com', 'cara@example.com']) expect(screen.getByText(email)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more people' })).toBeNull();
  });

  it('a Show more still on its way when news reads the day again is dropped: it went on from a list that was read again', async () => {
    const asha = someone('Asha App', 'asha@example.com');
    const ben = someone('Ben Desk', 'ben@example.com');
    const cara = someone('Cara Card', 'cara@example.com');
    const dev = someone('Dev New', 'dev@example.com');
    api.getAttendanceDay.mockResolvedValueOnce(paged([asha, ben], 'page-2'));
    drawScreen();
    await screen.findByText('ben@example.com');
    let finishShow;
    api.getAttendanceDay.mockReturnValueOnce(new Promise((resolve) => (finishShow = resolve)));
    fireEvent.click(screen.getByRole('button', { name: 'Show more people' }));
    api.getAttendanceDay.mockResolvedValueOnce(paged([dev, asha], 'page-2b', 4));
    tell({ what: 'visits', change: 'added' });
    await screen.findByText('dev@example.com');
    await act(async () => {
      finishShow(paged([cara], null));
    });
    expect(screen.queryByText('cara@example.com')).toBeNull();
    expect(screen.queryByText('ben@example.com')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show more people' })).toBeTruthy();
  });
});

describe('who came, without news', () => {
  it('a person changed reads the day again; while the live line cannot open it checks every 30 seconds until the line is back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    drawScreen();
    await waitFor(() => expect(api.getAttendanceDay).toHaveBeenCalledTimes(1));
    tell({ what: 'people' });
    await waitFor(() => expect(api.getAttendanceDay).toHaveBeenCalledTimes(2));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000);
    });
    tell({ what: 'refused', message: 'Live updates are busy right now. The page will try again shortly.' });
    // Two checks in about a minute.
    for (const step of [35_000, 35_000]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(step);
      });
    }
    expect(api.getAttendanceDay).toHaveBeenCalledTimes(4);
    tell({ what: 'ready' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    const back = api.getAttendanceDay.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(api.getAttendanceDay.mock.calls.length).toBe(back);
  });
});

describe('the day list counts somebody without the app', () => {
  it('draws them by their record and reads their visits by it', async () => {
    api.getAttendanceDay.mockResolvedValue({
      data: {
        attendance: {
          ...emptyDay().data.attendance,
          totals: { visits: 1, people: 1 },
          people: [
            {
              userId: null,
              entryId: 'e-ravi',
              displayName: 'Ravi Noapp',
              email: 'ravi@example.com',
              visits: [{ day: '2026-10-03', markedAt: '2026-10-03T06:05:00.000Z', method: 'staff', hoursStatus: 'hours_unset', session: null }],
            },
          ],
        },
      },
    });
    api.getAttendanceHistory.mockResolvedValue({ data: { attendance: { timezone: 'Europe/London', clockFormat: '24h', visits: [], nextCursor: null } } });
    drawScreen();
    const row = await screen.findByText('ravi@example.com');
    fireEvent.click(row.closest('button'));
    await waitFor(() => expect(api.getAttendanceHistory).toHaveBeenCalledWith('g1', { entryId: 'e-ravi' }));
  });

  it("lists a person's days newest first, wherever a visit added later arrives, and gives it no time", async () => {
    api.getAttendanceDay.mockResolvedValue({
      data: {
        attendance: {
          ...emptyDay().data.attendance,
          totals: { visits: 1, people: 1 },
          people: [
            {
              userId: 'u-asha',
              entryId: null,
              displayName: 'Asha App',
              email: 'asha@example.com',
              visits: [{ day: '2026-10-03', markedAt: '2026-10-03T06:05:00.000Z', method: 'pass', hoursStatus: 'hours_unset', session: null }],
            },
          ],
        },
      },
    });
    // The server sends by the instant: the visit added today for 25 Sep comes first.
    api.getAttendanceHistory.mockResolvedValue({
      data: {
        attendance: {
          timezone: 'Europe/London',
          clockFormat: '24h',
          visits: [
            { day: '2026-09-25', markedAt: '2026-10-04T05:54:45.994Z', method: 'staff', hoursStatus: 'added_later', session: null },
            { day: '2026-10-01', markedAt: '2026-10-01T06:05:00.000Z', method: 'pass', hoursStatus: 'hours_unset', session: null },
          ],
          nextCursor: null,
        },
      },
    });
    drawScreen();
    fireEvent.click((await screen.findByText('asha@example.com')).closest('button'));
    const added = await screen.findByText('Added later by staff');
    const text = added.closest('div').parentElement.textContent;
    expect(text.indexOf('1 Oct')).toBeGreaterThan(-1);
    expect(text.indexOf('1 Oct')).toBeLessThan(text.indexOf('25 Sep'));
    expect(text).not.toContain('06:54');
  });
});

// V1-c: New, in the bar across the top, opens Attendance on this box, ready to type.
describe('opened from New (`#check-in`)', () => {
  it('puts the keys in the search box, and again when New is pressed again on the same address', async () => {
    render(
      <MemoryRouter initialEntries={['/console/iron-house/attendance#check-in']}>
        <Routes>
          <Route
            path="/console/:orgSlug/attendance"
            element={
              <>
                <Attendance />
                <Link to="/console/iron-house/attendance#check-in">New, Check in again</Link>
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    const box = await screen.findByLabelText('Find someone to check in');
    await waitFor(() => expect(document.activeElement).toBe(box));
    box.blur();
    expect(document.activeElement).not.toBe(box);
    fireEvent.click(screen.getByRole('link', { name: 'New, Check in again' }));
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it('opened from the menu, the keys stay where the page puts them', async () => {
    drawScreen();
    const box = await screen.findByLabelText('Find someone to check in');
    expect(document.activeElement).not.toBe(box);
  });
});
