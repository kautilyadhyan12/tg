// APPROVING AND CORRECTING STAFF HOURS, drawn (ROADMAP 32a-ii; spec Part 3 §19). Only the network is mocked.
//
// The worst thing this page could do: approve hours nobody looked at, or offer a manager their own. So what each press
// SENDS is checked against what the screen showed, and everybody's page is checked for what it never offers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ROLE_PRIVILEGES } from '@app/shared';
import { linesOf, pickLine, pickTime, pickedLine } from '../../test-pickers';

const svc = vi.hoisted(() => ({ mine: vi.fn(), all: vi.fn(), person: vi.fn(), personWork: vi.fn(), mineWork: vi.fn(), summary: vi.fn(), review: vi.fn(), setWeekStart: vi.fn(), approve: vi.fn(), addHours: vi.fn(), changeHours: vi.fn(), removeHours: vi.fn(), exportFile: vi.fn() }));
const orgApi = { getMine: vi.fn() };
const saved = vi.hoisted(() => ({ saveFile: vi.fn() }));
vi.mock('./liveNews', async (importOriginal) => ({ ...(await importOriginal()), useLiveNews: () => undefined }));
vi.mock('./saveFile', () => saved);
vi.mock('../../api/staffHoursApi', () => ({ staffHoursService: svc }));
vi.mock('../../api/orgsApi', async (importOriginal) => ({ ...(await importOriginal()), orgService: orgApi }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-owner', displayName: 'Kd Owner' } }) }));

const StaffHours = (await import('./StaffHours')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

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
const MANAGER = { staffRole: 'manager', privileges: [...ROLE_PRIVILEGES.manager, 'hours.manage'], ownHours: 'clocks' };
const MARK = 'a'.repeat(32);
const NEXT_MARK = 'b'.repeat(32);
const UUID = /^[0-9a-f-]{36}$/;
const wait = (entries, minutes, check = 0) => ({ entries, minutes, check });
const person = (userId, name, minutes, over = {}) => ({ userId, name, role: 'trainer', roleName: null, coOwner: false, onStaff: true, recordsHours: true, open: null, minutes, waiting: wait(0, 0), own: false, ownerApproves: false, ...over });
const WEEK = { from: '2026-12-21', to: '2026-12-27', today: '2026-12-28', weekStart: 1 };
const PRIYA_ROW = person('u-priya', 'Priya Sharma', [548, 675, 0, 510, 0, 0, 0], { waiting: wait(2, 1185, 2) });
const RAVI_ROW = person('u-ravi', 'Ravi Nath', [480, 0, 0, 0, 0, 0, 0], { waiting: wait(1, 480), open: { clockedInAt: '2026-12-25T03:30:00.000Z', workDay: '2026-12-25', missed: true } });
const ARJUN_ROW = person('u-arjun', 'Arjun Das', [480, 0, 0, 0, 0, 0, 0], { role: 'manager', waiting: wait(1, 480), own: true, ownerApproves: true });
const PAGE = { ...WEEK, toApprove: { mark: MARK, people: 2, entries: 3, minutes: 1665 }, people: [PRIYA_ROW, RAVI_ROW] };
const MANAGERS_PAGE = { ...PAGE, people: [ARJUN_ROW, PRIYA_ROW, RAVI_ROW] };
const entry = (id, day, from, to, minutes, over = {}) => ({ id, clockedInAt: `${day}T${from}:00.000Z`, clockedOutAt: to === null ? null : `${day}T${to}:00.000Z`, addedLater: false, minutes, approved: false, changes: [], ...over });
const day = (d, entries, removed = []) => ({ day: d, minutes: entries.reduce((n, e) => n + e.minutes, 0), entries, removed });
const PRIYA = {
  ...WEEK,
  userId: 'u-priya',
  name: 'Priya Sharma',
  recordsHours: true,
  open: null,
  toApprove: { mark: MARK, entries: 2, minutes: 1185 },
  own: false,
  ownerApproves: false,
  days: [
    day('2026-12-21', [entry('e1', '2026-12-21', '03:32', '12:40', 548, { approved: true })]),
    day('2026-12-22', [entry('e2', '2026-12-22', '03:30', '14:45', 675)]),
    day('2026-12-24', [
      entry('e3', '2026-12-24', '03:30', '12:00', 510, {
        changes: [{ by: 'Arjun Das', at: '2026-12-28T04:00:00.000Z', reason: 'Forgot to clock out', was: { clockedInAt: '2026-12-24T03:30:00.000Z', clockedOutAt: null } }],
      }),
    ]),
  ],
};
const RAVI = { ...PRIYA, userId: 'u-ravi', name: 'Ravi Nath', open: { clockedInAt: '2026-12-25T03:30:00.000Z', workDay: '2026-12-25', missed: true }, toApprove: null, days: [day('2026-12-25', [entry('e9', '2026-12-25', '03:30', null, 0)])] };
const NO_WORK = { from: '2026-12-21', to: '2026-12-27', today: '2026-12-23', weekStart: 1, canCorrect: true, teachers: [], currency: 'INR', userId: 'u-arjun', name: 'Arjun Das', onStaff: true, totals: { classes: 0, attendees: null, sessions: 0, noShows: 0, lateCancels: 0, notMarked: 0 }, classes: [], sessions: [] };
const refusal = (status, error, message) => Object.assign(new Error('refused'), { response: { status, data: { error, message } } });

const openPage = (row = org(), at = '/console/iron-house/hours?view=hours&when=last-week') => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [row], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/console/:orgSlug/hours" element={<StaffHours />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  );
};
const openPerson = async (data, row = org()) => {
  svc.all.mockResolvedValue(PAGE);
  svc.person.mockResolvedValue(data);
  openPage(row, `/console/iron-house/hours?view=hours&when=last-week&person=${data.userId}`);
  const panel = within(await screen.findByRole('dialog', { name: data.name }));
  await panel.findAllByTestId('hours-day');
  return panel;
};
/** Sent once, and with exactly this. */
const onceWith = (sent, ...args) => expect(sent.mock.calls).toEqual([args]);
const shiftOf = (panel, n) => within(panel.getAllByTestId('hours-entry')[n]);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T04:00:00Z')); // Monday, 9:30 am in Kolkata
  for (const f of Object.values(svc)) f.mockReset();
  svc.personWork.mockResolvedValue(NO_WORK);
  svc.mineWork.mockResolvedValue(NO_WORK);
  saved.saveFile.mockReset();
  orgApi.getMine.mockReset();
  resetConsoleOrgs();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("everybody's hours", () => {
  it('says what waits, names who is approved and who is not and why, and sends exactly what it showed', async () => {
    svc.all.mockResolvedValue(PAGE);
    svc.approve.mockResolvedValue({ people: 2, entries: 3, minutes: 1665 });
    openPage();
    const strip = within(await screen.findByTestId('hours-approve'));
    expect(screen.getByTestId('hours-approve').textContent).toBe("2 people's hours to approve3 shifts · 27 h 45 min · 2 to check firstApprove hours");
    fireEvent.click(strip.getByRole('button', { name: 'Approve hours' }));
    const box = within(screen.getByRole('dialog', { name: 'Approve hours' }));
    expect(box.getByTestId('hours-approve-in').textContent).toBe('Priya Sharma2 shifts · 19 h 45 min · 2 to check firstRavi Nath1 shift · 8 h');
    expect(box.getByTestId('hours-approve-out').textContent).toBe('Ravi NathNo clock-out on Fri 25 Dec');
    expect(svc.approve).not.toHaveBeenCalled();
    svc.all.mockResolvedValue({ ...PAGE, toApprove: null, people: [person('u-priya', 'Priya Sharma', PRIYA_ROW.minutes)] });
    fireEvent.click(box.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText("Approved 2 people's hours: 3 shifts, 27 h 45 min.")).toBeTruthy();
    onceWith(svc.approve, 'g1', { key: expect.stringMatching(UUID), mark: MARK, from: '2026-12-21', to: '2026-12-27' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve hours' })).toBeNull());
  });

  it('hours that changed while the box was open are refused, shown again, and approved only with another press', async () => {
    svc.all.mockResolvedValue(PAGE);
    svc.approve.mockRejectedValueOnce(refusal(409, 'hours_changed', 'These hours have changed since you opened them, so nothing was approved. Check them and approve again.'));
    svc.approve.mockResolvedValue({ people: 2, entries: 3, minutes: 1725 });
    openPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Approve hours' }));
    svc.all.mockResolvedValue({ ...PAGE, toApprove: { ...PAGE.toApprove, mark: NEXT_MARK, minutes: 1725 }, people: [{ ...PRIYA_ROW, waiting: wait(2, 1245, 2) }, RAVI_ROW] });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/^These hours have changed since you opened them/)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('hours-approve-in').textContent).toContain('2 shifts · 20 h 45 min'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve' }));
    await screen.findByText("Approved 2 people's hours: 3 shifts, 28 h 45 min.");
    const [first, second] = svc.approve.mock.calls.map(([, ask]) => ask);
    expect([first.mark, second.mark]).toEqual([MARK, NEXT_MARK]);
    expect(first.key).not.toBe(second.key);
  });

  it('a press whose answer was lost is sent again as the same press', async () => {
    svc.all.mockResolvedValue(PAGE);
    svc.approve.mockRejectedValueOnce(new Error('network'));
    svc.approve.mockResolvedValue({ people: 2, entries: 3, minutes: 1665 });
    openPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Approve hours' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Couldn't reach the server/);
    // It was approved all the same, and the page read that meanwhile: the box still holds the press that was made.
    svc.all.mockResolvedValue({ ...PAGE, toApprove: null, people: [person('u-priya', 'Priya Sharma', PRIYA_ROW.minutes)] });
    await act(async () => void window.dispatchEvent(new Event('focus')));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve' }));
    await screen.findByText(/^Approved 2 people's hours/);
    expect(new Set(svc.approve.mock.calls.map(([, ask]) => `${ask.key} ${ask.mark}`)).size).toBe(1);
  });

  it('hours approved, changed and changed back are approved by a new press, never by the one already answered', async () => {
    svc.all.mockResolvedValue(PAGE);
    svc.approve.mockResolvedValue({ people: 2, entries: 3, minutes: 1665 });
    openPage();
    const press = async (times) => {
      fireEvent.click(await screen.findByRole('button', { name: 'Approve hours' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve' }));
      await waitFor(() => expect(svc.approve.mock.calls.length).toBe(times));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };
    await press(1);
    await press(2);
    const [first, second] = svc.approve.mock.calls.map(([, ask]) => ask);
    expect([first.mark === second.mark, first.key === second.key]).toEqual([true, false]);
  });

  it("one person's approval whose answer was lost: the same press again, and never a refusal beside hours that are approved", async () => {
    const panel = await openPerson(PRIYA);
    svc.approve.mockRejectedValue(new Error('network'));
    fireEvent.click(panel.getByRole('button', { name: 'Approve' }));
    expect((await panel.findByRole('alert')).textContent).toMatch(/^Couldn't reach the server/);
    fireEvent.click(panel.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(svc.approve.mock.calls.length).toBe(2));
    expect(svc.approve.mock.calls[0][1].key).toBe(svc.approve.mock.calls[1][1].key);
    svc.person.mockResolvedValue({ ...PRIYA, toApprove: null, days: PRIYA.days.map((d) => ({ ...d, entries: d.entries.map((e) => ({ ...e, approved: true })) })) });
    await act(async () => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(panel.queryByRole('button', { name: 'Approve' })).toBeNull());
    expect(panel.queryByRole('alert')).toBeNull();
  });

  it("a manager's own hours are left out by name, and their own page offers no Approve", async () => {
    svc.all.mockResolvedValue(MANAGERS_PAGE);
    openPage(org(MANAGER));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve hours' }));
    const box = within(screen.getByRole('dialog'));
    expect(box.getByTestId('hours-approve-in').textContent).not.toContain('Arjun');
    expect(box.getByTestId('hours-approve-out').textContent).toContain('Arjun DasAn owner approves your own hours');
    // The week's first day is the owner's alone.
    expect(screen.queryByLabelText('Week starts on')).toBeNull();
    cleanup();
    const panel = await openPerson({ ...PRIYA, userId: 'u-arjun', name: 'Arjun Das', toApprove: null, own: true, ownerApproves: true }, org(MANAGER));
    expect(panel.getByTestId('hours-approve-person').textContent).toBe('An owner approves your own hours.');
    expect(panel.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('the hours of a colleague with the same permission are left for an owner, by name, and have no Approve', async () => {
    const colleague = person('u-uma', 'Uma Rao', [480, 0, 0, 0, 0, 0, 0], { waiting: wait(1, 480), ownerApproves: true });
    svc.all.mockResolvedValue({ ...PAGE, people: [PRIYA_ROW, colleague] });
    openPage(org(MANAGER));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve hours' }));
    const box = within(screen.getByRole('dialog'));
    expect(box.getByTestId('hours-approve-in').textContent).not.toContain('Uma');
    expect(box.getByTestId('hours-approve-out').textContent).toBe('Uma RaoAn owner approves their hours');
    cleanup();
    const panel = await openPerson({ ...PRIYA, userId: 'u-uma', name: 'Uma Rao', toApprove: null, ownerApproves: true }, org(MANAGER));
    expect(panel.getByTestId('hours-approve-person').textContent).toBe("An owner approves Uma Rao's hours.");
    expect(panel.queryByRole('button', { name: 'Approve' })).toBeNull();
    cleanup();
    // Once the rest are approved, the page never says that everything is.
    for (const [people, says] of [
      [[colleague], 'The rest are for an owner to approveUma Rao: An owner approves their hours.'],
      [[ARJUN_ROW], 'Your own hours are not approved yetAn owner approves your own hours.'],
      [[{ ...PRIYA_ROW, waiting: wait(0, 0) }], 'All finished shifts approved'],
    ]) {
      svc.all.mockResolvedValue({ ...PAGE, toApprove: null, people });
      openPage(org(MANAGER));
      expect((await screen.findByTestId('hours-approve')).textContent).toBe(says);
      cleanup();
    }
  });

  it('each row says whether it is approved and what to look at first', async () => {
    svc.all.mockResolvedValue({ ...PAGE, people: [...PAGE.people, person('u-tara', 'Tara Sen', [480, 0, 0, 0, 0, 0, 0]), person('u-uma', 'Uma Rao', [0, 0, 0, 0, 0, 0, 0])] });
    openPage();
    const tags = (id) => [...screen.getByTestId(`hours-row-${id}`).querySelectorAll('.c-tag')].map((t) => t.textContent);
    await screen.findByTestId('hours-row-u-priya');
    expect([tags('u-priya'), tags('u-ravi'), tags('u-tara'), tags('u-uma')]).toEqual([['Not approved yet', '2 to check first'], ['No clock-out on Fri 25 Dec', 'Not approved yet'], ['Approved'], []]);
  });

  it('a manager where nobody records hours is told who switches it on, with no button they may not press', async () => {
    svc.all.mockResolvedValue({ ...PAGE, toApprove: null, people: [] });
    openPage(org(MANAGER));
    expect((await screen.findByTestId('hours-none')).textContent).toContain('The owner can switch on Records hours');
    expect(screen.queryByRole('link', { name: 'Open staff list' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Export hours' })).toBeNull();
  });

  it('exports the days on the screen, and says what the file is called', async () => {
    svc.all.mockResolvedValue(PAGE);
    const blob = new Blob(['x']);
    svc.exportFile.mockResolvedValue({ blob, filename: 'Staff hours 21 Dec 2026 – 27 Dec 2026.xlsx' });
    openPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Export hours' }));
    expect(await screen.findByText('Exported Staff hours 21 Dec 2026 – 27 Dec 2026.xlsx. Open it in Excel or Google Sheets.')).toBeTruthy();
    expect(svc.exportFile).toHaveBeenCalledWith('g1', { from: '2026-12-21', to: '2026-12-27' });
    expect(saved.saveFile).toHaveBeenCalledWith(blob, 'Staff hours 21 Dec 2026 – 27 Dec 2026.xlsx');
  });

  it('a business with no plan reads and exports, and nothing can be approved or changed', async () => {
    const lapsed = org({ consoleReadOnly: true, subscription: { status: 'canceled', trialEndsAt: null } });
    const panel = await openPerson(PRIYA, lapsed);
    expect(panel.getByRole('button', { name: 'Approve' }).disabled).toBe(true);
    expect(panel.getByRole('button', { name: 'Add hours' }).disabled).toBe(true);
    for (const b of panel.getAllByRole('button', { name: /^Change/ })) expect(b.disabled).toBe(true);
  });
});

describe("one person's hours", () => {
  it('shows each shift with what is worth a look, who changed it and why', async () => {
    const panel = await openPerson(PRIYA);
    const shifts = panel.getAllByTestId('hours-entry').map((e) => e.textContent);
    expect(shifts).toEqual([
      '9:02 AM to 6:10 PMChangeApproved',
      '9:00 AM to 8:15 PMChangeLong shiftNot approved yet',
      '9:00 AM to 5:30 PMChangeNot approved yetChanged by Arjun Das: “Forgot to clock out”Before: 9:00 AM with no clock-out',
    ]);
  });

  it('a shift changed more than once shows every change, the times that were clocked first', async () => {
    const was = (to) => ({ clockedInAt: '2026-12-22T03:30:00.000Z', clockedOutAt: `2026-12-22T${to}:00.000Z` });
    const change = (reason, to) => ({ by: 'Arjun Das', at: '2026-12-28T04:00:00.000Z', reason, was: was(to) });
    const both = [change('Left early', '11:30'), change('Wrong time', '06:30')];
    const five = [...both, change('Third', '06:31'), change('Fourth', '06:32'), change('Fifth', '06:33')];
    const gone = { id: 'c9', ...was('06:31'), by: 'Arjun Das', at: '2026-12-28T04:02:00.000Z', reason: "Didn't work this shift", changes: both };
    const panel = await openPerson({ ...PRIYA, days: [day('2026-12-22', [entry('e2', '2026-12-22', '03:30', '06:31', 181, { changes: both })], [gone]), day('2026-12-23', [entry('e7', '2026-12-23', '03:30', '06:31', 181, { changes: five })])] });
    const lines = (at) => within(at).getAllByTestId('hours-change').map((e) => e.textContent);
    const TWO = ['Changed by Arjun Das: “Left early”Before: 9:00 AM to 5:00 PM', 'Changed by Arjun Das: “Wrong time”Before: 9:00 AM to 12:00 PM'];
    expect(lines(panel.getAllByTestId('hours-entry')[0])).toEqual(TWO);
    expect(lines(panel.getByTestId('hours-removed'))).toEqual(TWO);
    expect(panel.getByTestId('hours-removed').textContent).toMatch(/Removed by Arjun Das: “Didn't work this shift”$/);
    const long = panel.getAllByTestId('hours-entry')[1];
    expect(lines(long).map((l) => /“(.+)”/.exec(l)[1])).toEqual(['Left early', 'Fifth']);
    fireEvent.click(within(long).getByRole('button', { name: 'View all 5 changes' }));
    expect(lines(long).map((l) => /“(.+)”/.exec(l)[1])).toEqual(['Left early', 'Wrong time', 'Third', 'Fourth', 'Fifth']);
    fireEvent.click(within(long).getByRole('button', { name: 'View fewer' }));
    expect(lines(long)).toHaveLength(2);
  });

  it('an answer that says these hours are gone, or no longer theirs to see, takes the old ones off the screen; a lost connection does not', async () => {
    const panel = await openPerson(PRIYA);
    // A minute apart: two returns within half a second are read once.
    const again = () =>
      act(async () => {
        vi.setSystemTime(Date.now() + 60_000);
        window.dispatchEvent(new Event('focus'));
      });
    svc.person.mockRejectedValue(new Error('network'));
    const reads = svc.person.mock.calls.length;
    await again();
    expect(svc.person.mock.calls.length).toBeGreaterThan(reads);
    expect(panel.getAllByTestId('hours-day').length).toBe(3);
    svc.person.mockRejectedValue(refusal(404, 'person_not_found', 'No hours are kept for that person.'));
    await again();
    expect(await panel.findByText('No hours are kept for that person.')).toBeTruthy();
    expect([panel.queryAllByTestId('hours-day').length, panel.queryByRole('button', { name: 'Approve' })]).toEqual([0, null]);
    svc.all.mockRejectedValue(refusal(403, 'forbidden', "Your role doesn't allow that."));
    await again();
    expect(await screen.findByText("Your role doesn't allow that.")).toBeTruthy();
    expect(screen.queryByTestId('hours-row-u-priya')).toBeNull();
  });

  it('approves that person alone, with what was on the screen', async () => {
    const panel = await openPerson(PRIYA);
    svc.approve.mockResolvedValue({ people: 1, entries: 2, minutes: 1185 });
    expect(panel.getByTestId('hours-approve-person').textContent).toBe('2 shifts to approve19 h 45 minApprove');
    svc.person.mockResolvedValue({ ...PRIYA, toApprove: null, days: PRIYA.days.map((d) => ({ ...d, entries: d.entries.map((e) => ({ ...e, approved: true })) })) });
    fireEvent.click(panel.getByRole('button', { name: 'Approve' }));
    expect(await panel.findByText('Approved 2 shifts, 19 h 45 min.')).toBeTruthy();
    onceWith(svc.approve, 'g1', { key: expect.stringMatching(UUID), mark: MARK, from: '2026-12-21', to: '2026-12-27', userId: 'u-priya' });
    await waitFor(() => expect(panel.queryByRole('button', { name: 'Approve' })).toBeNull());
  });

  it('changes a shift where it is shown: its own times first, Save only with a change and a reason', async () => {
    const panel = await openPerson(PRIYA);
    svc.changeHours.mockResolvedValue({ workDay: '2026-12-22' });
    fireEvent.click(shiftOf(panel, 1).getByRole('button', { name: 'Change: Tue 22 Dec, 9:00 AM to 8:15 PM' }));
    const form = within(panel.getByRole('form', { name: 'Change this shift' }));
    const save = panel.getByRole('button', { name: 'Save' });
    expect([form.getByLabelText('Started').textContent, form.getByLabelText('Finished').textContent]).toEqual(['9:00 AM', '8:15 PM']);
    expect(save.disabled).toBe(true);
    // One form at a time, and its buttons are the panel's: no Close beside them but the X.
    expect(panel.getAllByRole('button', { name: 'Close' }).length).toBe(1);
    for (const b of panel.getAllByRole('button', { name: /^Change:/ })) expect(b.disabled).toBe(true);
    expect(linesOf('Reason', form)).toEqual(['Forgot to clock in', 'Forgot to clock out', 'Wrong time', 'Other reason']);
    pickLine('Reason', 'Forgot to clock out', form);
    expect(save.disabled).toBe(true);
    pickTime('Finished', { hour: '6' }, form);
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() =>
      onceWith(svc.changeHours, 'g1', 'u-priya', 'e2', {
        key: expect.stringMatching(UUID),
        seen: { clockedInAt: '2026-12-22T03:30:00.000Z', clockedOutAt: '2026-12-22T14:45:00.000Z' },
        start: { day: '2026-12-22', time: '09:00' },
        finish: { day: '2026-12-22', time: '18:15' },
        reason: 'Forgot to clock out',
      }),
    );
    expect(await panel.findByText('Saved.')).toBeTruthy();
    expect(panel.queryByRole('form')).toBeNull();
    expect(svc.all.mock.calls.length).toBe(2);
  });

  it('changing an approved shift says it will need approving again; one that waits says nothing of it', async () => {
    const panel = await openPerson(PRIYA);
    for (const [n, says] of [[0, true], [1, false]]) {
      fireEvent.click(shiftOf(panel, n).getByRole('button', { name: /^Change/ }));
      const form = within(panel.getByRole('form'));
      expect(form.queryByText(/needs approving again/) !== null, String(n)).toBe(says);
      fireEvent.click(panel.getByRole('button', { name: 'Cancel' }));
    }
  });

  // Kd's click-through, 2027-01-02: "many time wiped out".
  it('a time half picked is never lost unasked: closing the panel asks first, and the page reading itself again keeps it', async () => {
    const panel = await openPerson(RAVI);
    fireEvent.click(shiftOf(panel, 0).getByRole('button', { name: /^Add finish time/ }));
    const form = within(panel.getByRole('form', { name: 'Add finish time' }));
    pickTime('Finished', { hour: '5', minute: '30' }, form);
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect(form.getByLabelText('Finished').textContent).toBe('5:30 --');
    fireEvent.click(panel.getAllByRole('button', { name: 'Close' })[0]);
    expect(panel.getByText(/aren't saved/)).toBeTruthy();
  });

  it('while Save cannot be pressed, the form says what is still to be picked', async () => {
    const panel = await openPerson(RAVI);
    fireEvent.click(shiftOf(panel, 0).getByRole('button', { name: /^Add finish time/ }));
    const form = within(panel.getByRole('form', { name: 'Add finish time' }));
    pickTime('Finished', { hour: '5', minute: '30' }, form);
    expect(panel.getByRole('button', { name: 'Save' }).disabled).toBe(true);
    expect(panel.getByText('Pick AM or PM for the finish time.')).toBeTruthy();
  });

  it('a shift with no clock-out is given its finish, the reason already picked', async () => {
    const panel = await openPerson(RAVI);
    svc.changeHours.mockResolvedValue({ workDay: '2026-12-25' });
    fireEvent.click(shiftOf(panel, 0).getByRole('button', { name: /^Add finish time/ }));
    const form = within(panel.getByRole('form', { name: 'Add finish time' }));
    expect(pickedLine('Reason', form)).toBe('Forgot to clock out');
    pickTime('Finished', { hour: '1', minute: '00', meridiem: 'AM' }, form);
    expect(form.getByText('This shift finishes the next day, Sat 26 Dec.')).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.changeHours.mock.calls[0]?.[3]).toMatchObject({ seen: { clockedOutAt: null }, start: { day: '2026-12-25', time: '09:00' }, finish: { day: '2026-12-26', time: '01:00' } }));
  });

  it('a refusal is said in the form, which keeps what was typed; the same press again has the same key and a changed one another', async () => {
    const panel = await openPerson(PRIYA);
    svc.changeHours.mockRejectedValue(refusal(409, 'hours_overlap', 'These times overlap other hours of theirs: 9:00 AM to 5:30 PM (24 December).'));
    fireEvent.click(shiftOf(panel, 1).getByRole('button', { name: /^Change/ }));
    const form = within(panel.getByRole('form'));
    pickLine('Reason', 'Other reason', form);
    fireEvent.change(form.getByLabelText('Tell them why'), { target: { value: '  Left early  ' } });
    pickTime('Finished', { hour: '6' }, form);
    const press = async (times) => {
      fireEvent.click(panel.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(svc.changeHours.mock.calls.length).toBe(times));
      expect(await form.findByText(/^These times overlap other hours of theirs/)).toBeTruthy();
      await waitFor(() => expect(panel.getByRole('button', { name: 'Save' }).disabled).toBe(false));
    };
    await press(1);
    await press(2);
    pickTime('Finished', { hour: '5' }, form);
    expect(form.queryByRole('alert')).toBeNull();
    await press(3);
    const keys = svc.changeHours.mock.calls.map((c) => c[3].key);
    expect([keys[0] === keys[1], keys[1] === keys[2]]).toEqual([true, false]);
    expect(svc.changeHours.mock.calls[0][3].reason).toBe('Left early');
    expect(form.getByLabelText('Finished').textContent).toBe('5:15 PM');
  });

  it('adds hours with a day, two times and a reason, and says where they went when that is not on the screen', async () => {
    const panel = await openPerson(PRIYA);
    svc.addHours.mockResolvedValue({ workDay: '2026-12-28' });
    fireEvent.click(panel.getByRole('button', { name: 'Add hours' }));
    const form = within(panel.getByRole('form', { name: 'Add hours' }));
    expect(panel.queryByRole('button', { name: 'Remove shift' })).toBeNull();
    // The week on the screen has gone by: its day is asked for, never filled in with today.
    expect(form.getByLabelText('Day').textContent).toBe('Choose a day');
    fireEvent.click(form.getByLabelText('Day'));
    // And its calendar opens on that week's month.
    fireEvent.click(screen.getByRole('button', { name: /28 Dec/ }));
    pickTime('Started', { hour: '6', minute: '00', meridiem: 'AM' }, form);
    pickTime('Finished', { hour: '9', minute: '00', meridiem: 'AM' }, form);
    expect(panel.getByRole('button', { name: 'Save' }).disabled).toBe(true);
    pickLine('Reason', 'Forgot to clock in', form);
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
    await waitFor(() => onceWith(svc.addHours, 'g1', 'u-priya', { key: expect.stringMatching(UUID), start: { day: '2026-12-28', time: '06:00' }, finish: { day: '2026-12-28', time: '09:00' }, reason: 'Forgot to clock in' }));
    expect(await panel.findByText('Hours added. They are on Mon 28 Dec, which is not in the days shown.')).toBeTruthy();
  });

  it('removing a shift asks first, with a reason, and the day keeps what was there', async () => {
    const panel = await openPerson(PRIYA);
    svc.removeHours.mockResolvedValue({ workDay: '2026-12-22' });
    fireEvent.click(shiftOf(panel, 1).getByRole('button', { name: /^Change/ }));
    fireEvent.click(panel.getByRole('button', { name: 'Remove shift' }));
    expect(svc.removeHours).not.toHaveBeenCalled();
    const ask = within(panel.getByRole('form', { name: 'Remove this shift' }));
    expect(panel.getByRole('button', { name: 'Remove shift' }).disabled).toBe(true);
    pickLine('Reason', 'Clocked in by mistake', ask);
    const gone = { id: 'c1', clockedInAt: '2026-12-22T03:30:00.000Z', clockedOutAt: '2026-12-22T14:45:00.000Z', by: 'Kd Owner', at: '2026-12-28T04:00:00.000Z', reason: 'Clocked in by mistake', changes: [] };
    svc.person.mockResolvedValue({ ...PRIYA, days: [PRIYA.days[0], day('2026-12-22', [], [gone]), PRIYA.days[2]] });
    fireEvent.click(panel.getByRole('button', { name: 'Remove shift' }));
    await waitFor(() => onceWith(svc.removeHours, 'g1', 'u-priya', 'e2', { key: expect.stringMatching(UUID), seen: { clockedInAt: '2026-12-22T03:30:00.000Z', clockedOutAt: '2026-12-22T14:45:00.000Z' }, reason: 'Clocked in by mistake' }));
    expect(await panel.findByText('Shift removed.')).toBeTruthy();
    expect((await panel.findByTestId('hours-removed')).textContent).toBe('9:00 AM to 8:15 PMRemovedRemoved by Kd Owner: “Clocked in by mistake”');
  });

  it('closing with a change not saved asks first, and a shift removed by somebody else shuts its form', async () => {
    const panel = await openPerson(PRIYA);
    fireEvent.click(shiftOf(panel, 1).getByRole('button', { name: /^Change/ }));
    pickTime('Finished', { hour: '6' }, within(panel.getByRole('form')));
    fireEvent.click(panel.getAllByRole('button', { name: 'Close' })[0]);
    expect(panel.getByText("Your changes aren't saved. Close and lose them?")).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Keep editing' }));
    svc.person.mockResolvedValue({ ...PRIYA, days: [PRIYA.days[0], PRIYA.days[2]] });
    await act(async () => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(panel.queryByRole('form')).toBeNull());
    for (const b of panel.getAllByRole('button', { name: /^Change:/ })) expect(b.disabled).toBe(false);
    fireEvent.click(panel.getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('their own page shows the approval, the change and the reason, and offers nothing to press', async () => {
    svc.mine.mockResolvedValue({ ...PRIYA, toApprove: null });
    openPage(org({ staffRole: 'trainer', privileges: [...ROLE_PRIVILEGES.trainer], ownHours: 'clocks' }));
    const own = within(await screen.findByTestId('own-hours'));
    expect(own.getAllByTestId('hours-entry')[2].textContent).toBe('9:00 AM to 5:30 PMNot approved yetChanged by Arjun Das: “Forgot to clock out”Before: 9:00 AM with no clock-out');
    expect(own.queryAllByRole('button')).toEqual([]);
    expect(screen.queryByRole('button', { name: /Approve|Export|Add hours|Change/ })).toBeNull();
    expect(own.getByText('The owner, or a manager they choose, approves your hours. If a time is wrong, tell them.')).toBeTruthy();
  });
});
