// THE SUMMARY, THE ITEMS TO REVIEW, ONE PERSON'S PAGE AND WHO TAUGHT A CLASS, drawn (ROADMAP 32b-i). Only the network is
// mocked, and what it answers is held to the shapes the server answers with.
//
// The worst thing these screens could do: ask for somebody else's work on a trainer's own page, or send a class to somebody
// nobody picked. So every press here is checked by exactly what it sent.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PRIVILEGES, personWorkResponseSchema, staffHoursPersonResponseSchema, staffReviewResponseSchema, staffWorkResponseSchema } from '@app/shared';
import { linesOf, pickLine, pickedLine } from '../../test-pickers';

const svc = { clock: vi.fn(), mine: vi.fn(), all: vi.fn(), person: vi.fn(), personWork: vi.fn(), mineWork: vi.fn(), summary: vi.fn(), review: vi.fn(), correctClasses: vi.fn(), exportFile: vi.fn() };
const orgApi = { getMine: vi.fn(), getClassBookings: vi.fn(), markClassBooking: vi.fn(), markPt: vi.fn(), getEndingBookings: vi.fn() };
let tell = () => undefined;
vi.mock('./liveNews', async (importOriginal) => ({
  ...(await importOriginal()),
  useLiveNews: (_gym, onNews) => {
    tell = onNews;
  },
}));
vi.mock('../../api/staffHoursApi', () => ({ staffHoursService: svc }));
vi.mock('../../api/orgsApi', async (importOriginal) => ({ ...(await importOriginal()), orgService: orgApi }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-owner', displayName: 'Kd Owner' } }) }));

const StaffHours = (await import('./StaffHours')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MEERA = { userId: uid(1), name: 'Meera Shah' };
const ARJUN = { userId: uid(2), name: 'Arjun Mehta' };
const WEEK = { from: '2026-12-21', to: '2026-12-27', today: '2026-12-28', weekStart: 1 };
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
  ownWork: false,
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
  ...over,
});
const TRAINER = { staffRole: 'trainer', privileges: [...ROLE_PRIVILEGES.trainer] };

const totals = (over = {}) => ({ classes: 0, attendees: null, sessions: 0, noShows: 0, lateCancels: 0, notMarked: 0, ...over });
const klass = (n, over = {}) => ({ id: uid(100 + n), name: 'Strength', day: '2026-12-22', startMinute: 1080, minutes: 60, slot: uid(50), coach: ARJUN, coveredFor: null, state: 'counted', closed: null, attended: 0, noShows: 0, notMarked: 0, ...over });
const session = (n, over = {}) => ({
  id: uid(200 + n),
  trainerId: ARJUN.userId,
  startsAt: '2026-12-23T05:30:00.000Z',
  localDate: '2026-12-23',
  localStartMinute: 660,
  minutes: 60,
  status: 'booked',
  name: 'Rohan Gupta',
  initials: 'RG',
  entryId: null,
  membership: null,
  cancel: null,
  canMark: true,
  packCharged: false,
  usesLimit: false,
  fees: null,
  fee: null,
  trainer: ARJUN,
  markedBy: null,
  ...over,
});
const row = (who, over = {}) => ({ ...who, role: 'trainer', roleName: null, coOwner: false, onStaff: true, recordsHours: false, open: null, waiting: { entries: 0, minutes: 0, check: 0 }, own: false, ownerApproves: false, minutes: null, work: totals(), ...over });
const TEACHERS = [{ ...MEERA, onStaff: true }, { ...ARJUN, onStaff: true }];
const SUMMARY = {
  ...WEEK,
  people: [
    row(ARJUN, { recordsHours: true, minutes: 1185, waiting: { entries: 2, minutes: 1185, check: 1 }, work: totals({ classes: 12, attendees: 143, sessions: 18, noShows: 1, lateCancels: 1, notMarked: 1 }) }),
    row(MEERA, { work: totals({ classes: 3 }) }),
  ],
  review: { classes: 3, sessions: 1, people: 1 },
  forOthers: { classes: 0, sessions: 0 },
  ended: null,
  notHeld: 1,
  noCoachAnywhere: 0,
};
const NONE_BOOKED = klass(1, { coach: null, state: 'no_coach' });
const REVIEW = {
  ...WEEK,
  canCorrect: true,
  teachers: TEACHERS,
  currency: 'INR',
  classes: [NONE_BOOKED, klass(2, { day: '2026-12-24', coach: null, state: 'no_coach' }), klass(3, { day: '2026-12-25', state: 'closed_day', closed: { note: 'Christmas Day' }, slot: null }), klass(4, { name: 'Yoga', notMarked: 2, slot: null })],
  classesTotal: 4,
  sessions: [session(1, { fees: { lateCancelMinor: 0, noShowMinor: 20000 } })],
  sessionsTotal: 1,
  people: [{ ...ARJUN, open: null, waiting: { entries: 2, minutes: 1185, check: 1 }, own: false, ownerApproves: false }],
  notHeld: [klass(5, { name: 'Spin', state: 'not_held', slot: null })],
};
const WORK = {
  ...WEEK,
  canCorrect: true,
  teachers: TEACHERS,
  currency: 'INR',
  ...ARJUN,
  onStaff: true,
  totals: totals({ classes: 2, attendees: 13, sessions: 1, lateCancels: 1 }),
  classes: [klass(1, { attended: 13, coveredFor: 'Meera Shah' }), klass(2, { day: '2026-12-21' }), klass(3, { day: '2026-12-25', state: 'closed_day', closed: { note: 'Christmas Day' } })],
  sessions: [session(1, { status: 'attended', markedBy: 'Arjun Mehta' }), session(2, { status: 'late_cancelled', packCharged: true, canMark: false })],
};
const HOURS = { ...WEEK, ...ARJUN, recordsHours: false, open: null, toApprove: null, own: false, ownerApproves: false, days: [] };

/** The fixtures are what the server could answer: a shape that drifts fails here, not in a browser. */
it('the answers used here are held to the shared shapes', () => {
  expect(staffWorkResponseSchema.safeParse(SUMMARY).error?.issues).toBeUndefined();
  expect(staffReviewResponseSchema.safeParse(REVIEW).error?.issues).toBeUndefined();
  expect(personWorkResponseSchema.safeParse(WORK).error?.issues).toBeUndefined();
  expect(staffHoursPersonResponseSchema.safeParse(HOURS).error?.issues).toBeUndefined();
});

const refusal = (status, error, message, over = {}) => Object.assign(new Error('refused'), { response: { status, data: { error, message, ...over } } });
let where;
function Where() {
  where = useLocation();
  return null;
}
const open = (query = '?when=last-week', over = {}) => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [org(over)], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={[`/console/iron-house/hours${query}`]}>
      <Where />
      <Routes>
        <Route path="/console/:orgSlug/hours" element={<StaffHours />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  );
};
const openReview = async (review = REVIEW, over = {}) => {
  svc.review.mockResolvedValue(review);
  open('?when=last-week&review=1', over);
  const panel = within(await screen.findByTestId('review-panel'));
  await waitFor(() => expect(panel.queryByText('Loading the items to review…')).toBeNull());
  return panel;
};
const press = async (button) => {
  await act(async () => {
    fireEvent.click(button);
  });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T04:00:00Z'));
  for (const f of [...Object.values(svc), ...Object.values(orgApi)]) f.mockReset();
  svc.summary.mockResolvedValue(SUMMARY);
  svc.review.mockResolvedValue(REVIEW);
  svc.personWork.mockResolvedValue(WORK);
  svc.person.mockResolvedValue(HOURS);
  svc.correctClasses.mockResolvedValue({ changed: 1 });
  resetConsoleOrgs();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a trainer's own page", () => {
  it("THE WORST THING: it asks for their own work only, whatever the address says, and offers no way to change a class", async () => {
    svc.mineWork.mockResolvedValue({ ...WORK, canCorrect: false, teachers: [] });
    open(`?when=last-week&person=${MEERA.userId}&review=1&view=hours`, { ...TRAINER, ownWork: true });
    const own = within(await screen.findByTestId('own-hours'));
    expect(screen.getByRole('heading', { name: 'Your hours and classes' })).toBeTruthy();
    expect(svc.mineWork.mock.calls).toEqual([['g1', { period: 'last-week' }]]);
    for (const other of ['summary', 'review', 'personWork', 'person', 'all', 'mine']) expect(svc[other], other).not.toHaveBeenCalled();
    expect(screen.queryByRole('tab', { name: 'Summary' })).toBeNull();
    expect(own.getAllByTestId('work-class')[0].textContent).toBe('StrengthTue 22 Dec, 6:00 PM · 13 attendeesCovered for Meera Shah');
    expect(own.queryByRole('button', { name: /Change coach/ })).toBeNull();
    expect(own.getByText('Classes you taught. If one is missing or wrong, tell the owner or a manager.')).toBeTruthy();
    // One row of three, in the Summary's order, each with its figure; what was missed is said of the member.
    expect(own.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Hours–Not recorded', 'Classes213 attendees', 'Personal training1 session1 missed by the member']);
    fireEvent.click(own.getByRole('tab', { name: /^Personal training/ }));
    expect((await own.findAllByTestId('work-session')).map((s) => s.textContent)[0]).toContain('Rohan GuptaWed 23 Dec, 11:00 AM · 1 hMember attendedMarked by Arjun Mehta');
    expect(own.getByText(/Missed means the member did not come, or cancelled late\.$/)).toBeTruthy();
  });

  it('a trainer with no work on these dates is told what counts for them', async () => {
    svc.mineWork.mockResolvedValue({ ...WORK, totals: totals(), classes: [], sessions: [], canCorrect: false, teachers: [] });
    open('?when=this-week', { ...TRAINER, ownWork: true });
    const own = within(await screen.findByTestId('own-hours'));
    expect(own.getByText('Nothing recorded for you this week yet.')).toBeTruthy();
    expect(own.getByText(/^A class counts for you once it has ended and you are its coach\./)).toBeTruthy();
    // The same three, with nothing to open; and the week before is one press away.
    for (const pick of own.getAllByRole('tab')) expect(pick.disabled).toBe(true);
    svc.mineWork.mockResolvedValue({ ...WORK, canCorrect: false, teachers: [] });
    await press(own.getByRole('button', { name: 'Show last week' }));
    expect(svc.mineWork.mock.lastCall).toEqual(['g1', { period: 'last-week' }]);
    expect((await screen.findAllByTestId('work-class')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Show last week' })).toBeNull();
  });

  it('classes that could not be loaded are never said to be none', async () => {
    svc.mine.mockResolvedValue({ ...HOURS, recordsHours: true, days: [] });
    svc.mineWork.mockRejectedValue({ response: { status: 500, data: {} } });
    open('?when=this-week', { ...TRAINER, ownWork: true, ownHours: 'clocks' });
    const own = within(await screen.findByTestId('own-hours'));
    expect(own.getAllByRole('tab').map((t) => t.textContent).slice(1)).toEqual(['Classes–Could not be loaded', 'Personal training–Could not be loaded']);
    expect(own.queryByText(/^Nothing recorded/)).toBeNull();
    expect(own.queryByText('None on these dates', { selector: '[disabled] *' })).toBeNull();
    expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
  });
});

describe('the Summary', () => {
  it('says each figure by name, what is not in it yet, and the total', async () => {
    open();
    const arjun = await screen.findByTestId(`work-row-${ARJUN.userId}`);
    expect(arjun.textContent).toBe('Arjun MehtaTrainer19 h 45 min not approved1 personal training session not markedHours19 h 45 minClasses12Attendees143Personal training182 missed by members');
    // Nobody was marked in her classes: a dash, never a nought.
    expect(screen.getByTestId(`work-row-${MEERA.userId}`).textContent).toBe('Meera ShahTrainerHours–Classes3Attendees–Personal training–');
    expect(screen.getByTestId('work-total').textContent).toBe('TotalHours19 h 45 minClasses15Attendees143Personal training182 missed by members');
    expect(screen.getByTestId('work-review').textContent).toContain("5 items to review3 classes · 1 personal training session · 1 person's hours");
    expect(svc.summary.mock.calls).toEqual([['g1', { period: 'last-week' }]]);
    expect(svc.all).not.toHaveBeenCalled();
  });

  it('a line opens the person, and Review the items', async () => {
    open();
    fireEvent.click(within(await screen.findByTestId(`work-row-${ARJUN.userId}`)).getByRole('button'));
    expect(await screen.findByRole('dialog', { name: 'Arjun Mehta' })).toBeTruthy();
    expect(where.search).toBe(`?when=last-week&person=${ARJUN.userId}`);
    expect(svc.personWork.mock.calls).toEqual([['g1', ARJUN.userId, { period: 'last-week' }]]);
    cleanup();
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    expect(await screen.findByTestId('review-panel')).toBeTruthy();
    expect(where.search).toBe('?when=last-week&review=1');
  });

  it('what waits in earlier weeks opens those dates, and is not said of the dates that hold it', async () => {
    svc.summary.mockResolvedValue({ ...SUMMARY, review: { classes: 0, sessions: 0, people: 0 }, ended: { classes: 2, sessions: 0, people: 0, from: '2026-12-07', to: '2026-12-20' } });
    open();
    const earlier = within(await screen.findByTestId('work-review-earlier'));
    expect(earlier.getByText('2 items to review from Mon 7 to Sun 20 Dec')).toBeTruthy();
    fireEvent.click(earlier.getByRole('button', { name: 'Show those dates' }));
    await waitFor(() => expect(svc.summary).toHaveBeenLastCalledWith('g1', { from: '2026-12-07', to: '2026-12-20' }));
  });

  it('a business that names no coach is told once, with the way to Classes, and never item by item', async () => {
    svc.summary.mockResolvedValue({ ...SUMMARY, review: { classes: 0, sessions: 0, people: 0 }, noCoachAnywhere: 14 });
    open();
    const box = await screen.findByTestId('work-no-coaches');
    expect(box.textContent).toBe('Your classes have no coach14 classes took place on these dates and are not counted for anyone. Choose a coach for each class in Classes.Open Classes');
    expect(within(box).getByRole('link', { name: 'Open Classes' }).getAttribute('href')).toBe('/console/iron-house/classes');
  });

  it('somebody who looks after the hours and not the timetable reads that others correct the classes', async () => {
    svc.summary.mockResolvedValue({ ...SUMMARY, review: { classes: 0, sessions: 0, people: 0 }, forOthers: { classes: 3, sessions: 1 } });
    open('', { ...TRAINER, privileges: [...ROLE_PRIVILEGES.trainer, 'hours.manage'] });
    expect((await screen.findByTestId('work-others')).textContent).toContain('3 classes and 1 personal training session are not counted or not marked yet.');
    expect(screen.queryByText('Nothing to review on these dates')).toBeNull();
  });

  it('nothing here yet: what makes it count, and where it is set up', async () => {
    svc.summary.mockResolvedValue({ ...SUMMARY, people: [], review: { classes: 0, sessions: 0, people: 0 }, notHeld: 0 });
    open();
    expect((await screen.findByTestId('work-none')).textContent).toContain('No hours, classes or sessions on these dates.');
    expect(screen.getByRole('link', { name: 'Open staff list' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Classes' })).toBeTruthy();
  });

  it('a run of marks is one read, after the last of them', async () => {
    open();
    await screen.findByTestId(`work-row-${ARJUN.userId}`);
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    for (let i = 0; i < 12; i += 1) {
      act(() => tell({ what: 'staffHours', change: 'work' }));
      await act(async () => vi.advanceTimersByTime(200));
    }
    expect(svc.summary).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(1_500));
    expect(svc.summary).toHaveBeenCalledTimes(2);
  });
});

describe('the items to review', () => {
  it('names each by who, which class, when and what is wrong', async () => {
    const panel = await openReview();
    const cards = (key) => within(panel.getByTestId(`review-${key}`)).getAllByRole('article').map((c) => within(c).getByRole('heading').textContent + [...c.querySelectorAll('p')].map((p) => ` | ${p.textContent}`).join(''));
    expect(cards('no_coach')).toEqual(['Strength | Tue 22 Dec, 6:00 PM · No coach | No bookings', 'Strength | Thu 24 Dec, 6:00 PM · No coach | No bookings']);
    expect(cards('closed_day')).toEqual(['Strength | Fri 25 Dec, 6:00 PM · Coach: Arjun Mehta | No bookings | Iron House was closed on this day (Christmas Day).']);
    expect(cards('attendance')).toEqual(['Yoga | Tue 22 Dec, 6:00 PM · Coach: Arjun Mehta | 2 people booked. No one is marked Attended or No-show.']);
    expect(cards('sessions')).toEqual(['Rohan Gupta with Arjun Mehta | Wed 23 Dec, 11:00 AM · 1 h | Did Rohan Gupta attend?']);
    expect(cards('hours')).toEqual(['Arjun Mehta | 2 shifts · 19 h 45 min not approved · 1 to check first']);
    expect(cards('not_held')[0]).toContain('Spin');
  });

  it('a class is given to exactly the person picked, as it stood on the screen, and its card stays and says so', async () => {
    const panel = await openReview();
    await press(panel.getByRole('button', { name: 'Choose who taught it: Strength, Tue 22 Dec, 6:00 PM' }));
    const box = within(screen.getByTestId('taught-box'));
    expect(box.getByRole('button', { name: 'Save' }).disabled).toBe(true);
    expect(box.getByText('Choose the staff member.')).toBeTruthy();
    // Nobody is picked for them, and what asks is not drawn as one of the people.
    expect(linesOf('Staff member')).toEqual(['Meera Shah', 'Arjun Mehta']);
    expect(pickedLine('Staff member')).toBe('');
    pickLine('Staff member', 'Meera Shah');
    expect(box.getByText('Meera Shah becomes the coach of this class, here and on the calendar.')).toBeTruthy();
    svc.review.mockResolvedValue({ ...REVIEW, classes: REVIEW.classes.slice(1), classesTotal: 3 });
    const save = box.getByRole('button', { name: 'Save' });
    // Two presses in one instant, as a finger does.
    await act(async () => {
      fireEvent.click(save);
      fireEvent.click(save);
    });
    expect(svc.correctClasses.mock.calls).toEqual([['g1', [{ id: NONE_BOOKED.id, coachUserId: null, held: true }], { by: 'coach', userId: MEERA.userId }]]);
    expect(screen.queryByTestId('taught-box')).toBeNull();
    const first = panel.getAllByTestId('review-class')[0];
    expect(first.textContent).toBe('StrengthTue 22 Dec, 6:00 PM · Coach: Meera ShahNo bookingsStrength, Tue 22 Dec, 6:00 PM is now counted for Meera Shah.');
    expect(within(first).queryByRole('button')).toBeNull();
  });

  it('the same weekly class is settled with it only when that is ticked', async () => {
    const panel = await openReview();
    await press(panel.getByRole('button', { name: 'Choose who taught it: Strength, Tue 22 Dec, 6:00 PM' }));
    const box = within(screen.getByTestId('taught-box'));
    pickLine('Staff member', 'Meera Shah');
    await press(box.getByRole('checkbox'));
    expect(box.getByText('Meera Shah becomes the coach of these 2 classes, here and on the calendar.')).toBeTruthy();
    await press(box.getByRole('button', { name: 'Save' }));
    expect(svc.correctClasses.mock.calls[0][1].map((c) => c.id)).toEqual([uid(101), uid(102)]);
  });

  it('a class somebody else settled while the box was open is not saved over, and the box says so', async () => {
    const panel = await openReview();
    await press(panel.getByRole('button', { name: 'Choose who taught it: Strength, Tue 22 Dec, 6:00 PM' }));
    pickLine('Staff member', 'Meera Shah');
    svc.correctClasses.mockRejectedValue(refusal(409, 'class_changed', 'Somebody changed this class since you opened it, so nothing was saved. It is shown as it is now.'));
    svc.review.mockResolvedValue({ ...REVIEW, classes: REVIEW.classes.slice(1), classesTotal: 3 });
    await press(within(screen.getByTestId('taught-box')).getByRole('button', { name: 'Save' }));
    const box = within(screen.getByTestId('taught-box'));
    expect(await box.findByText('Somebody else has already corrected this class.')).toBeTruthy();
    expect(box.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('a class given another coach meanwhile is shown with that coach, and the next Save is sent against it', async () => {
    const panel = await openReview();
    await press(panel.getByRole('button', { name: 'Choose who taught it: Strength, Tue 22 Dec, 6:00 PM' }));
    pickLine('Staff member', 'Meera Shah');
    svc.correctClasses.mockRejectedValueOnce(refusal(409, 'class_changed', 'Somebody changed this class since you opened it, so nothing was saved. It is shown as it is now.'));
    svc.review.mockResolvedValue({ ...REVIEW, classes: [{ ...NONE_BOOKED, coach: ARJUN, state: 'counted', notMarked: 1 }, ...REVIEW.classes.slice(1)] });
    await press(within(screen.getByTestId('taught-box')).getByRole('button', { name: 'Save' }));
    const box = within(screen.getByTestId('taught-box'));
    expect(await box.findByText('Saving moves this class from Arjun Mehta to Meera Shah, here and on the calendar.')).toBeTruthy();
    expect(box.getByRole('alert').textContent).toContain('so nothing was saved');
    await press(box.getByRole('button', { name: 'Save' }));
    expect(svc.correctClasses.mock.calls[1][1]).toEqual([{ id: NONE_BOOKED.id, coachUserId: ARJUN.userId, held: true }]);
  });

  it('a class that did not take place asks about its bookings first, and sends the mark it was shown', async () => {
    const panel = await openReview();
    const ending = { classes: 1, booked: 2, waiting: 0, mark: 'f'.repeat(64), people: [1, 2].map((n) => ({ id: uid(300 + n), name: `Person ${n}`, initials: 'P', waiting: false, className: 'Strength', localDate: '2026-12-25', localStartMinute: 1080 })) };
    svc.correctClasses.mockRejectedValueOnce(refusal(409, 'class_has_bookings', 'People have booked these classes.', { ending }));
    await press(panel.getByRole('button', { name: 'It did not take place: Strength, Fri 25 Dec, 6:00 PM' }));
    expect(await screen.findByText('This class did not take place?')).toBeTruthy();
    expect(screen.getByText('Person 1')).toBeTruthy();
    await press(screen.getByRole('button', { name: 'Save and end 2 bookings' }));
    const seen = [{ id: uid(103), coachUserId: ARJUN.userId, held: true }];
    expect(svc.correctClasses.mock.calls).toEqual([
      ['g1', seen, { by: 'not_held' }],
      ['g1', seen, { by: 'not_held', confirm: 'f'.repeat(64) }],
    ]);
  });

  it('a class on a closed day that did run is counted with one press', async () => {
    const panel = await openReview();
    await press(panel.getByRole('button', { name: 'It took place: Strength, Fri 25 Dec, 6:00 PM' }));
    expect(svc.correctClasses.mock.calls).toEqual([['g1', [{ id: uid(103), coachUserId: ARJUN.userId, held: true }], { by: 'held' }]]);
    expect(panel.getByText('Strength, Fri 25 Dec, 6:00 PM is now counted for Arjun Mehta.')).toBeTruthy();
  });

  it('a press the server refused is said on its card, which keeps its buttons', async () => {
    const panel = await openReview();
    svc.correctClasses.mockRejectedValue(refusal(503, 'busy', 'Please try again in a moment.'));
    await press(panel.getByRole('button', { name: 'Leave unmarked: Yoga, Tue 22 Dec, 6:00 PM' }));
    expect(panel.getByRole('alert').textContent).toBe('Please try again in a moment.');
    expect(panel.getByRole('button', { name: 'Leave unmarked: Yoga, Tue 22 Dec, 6:00 PM' }).disabled).toBe(false);
  });

  it('the class being marked stays open when its last person is marked, until Done', async () => {
    const booking = (n, status) => ({ bookingId: uid(400 + n), name: `Person ${n}`, initials: 'P', status, membership: null, packCharged: null, entryId: null, at: '2026-12-20T10:00:00.000Z', fee: null, noShowFeeMinor: null });
    const list = (...rows) => ({ data: { sessionId: uid(104), className: 'Yoga', startsAt: '2026-12-22T12:30:00.000Z', cancelled: false, places: null, booked: rows, waitlisted: [], lateCancelled: [], lateCancelledTotal: 0, currency: null, noShowFeeMayMinor: null, canMark: true, canRemove: false, online: false, onlineLink: null } });
    orgApi.getClassBookings.mockResolvedValue(list(booking(1, 'attended'), booking(2, 'booked')));
    orgApi.markClassBooking.mockResolvedValue(list(booking(1, 'attended'), booking(2, 'no_show')));
    const panel = await openReview();
    await press(panel.getByRole('button', { name: 'Mark attendance: Yoga, Tue 22 Dec, 6:00 PM' }));
    await press(await panel.findByRole('button', { name: 'Mark Person 2 as a no-show' }));
    svc.review.mockResolvedValue({ ...REVIEW, classes: REVIEW.classes.slice(0, 3), classesTotal: 3 });
    act(() => tell({ what: 'staffHours', change: 'clocked' }));
    await waitFor(() => expect(svc.review).toHaveBeenCalledTimes(2));
    expect(panel.getByRole('button', { name: 'Change Person 2 to attended' })).toBeTruthy();
    await press(panel.getByRole('button', { name: 'Done' }));
    expect(panel.getByText('Attendance saved: 1 attendee, 1 no-show.')).toBeTruthy();
  });

  it('a session is marked where it is listed, its no-show fee said before the press', async () => {
    orgApi.markPt.mockResolvedValue({ data: {} });
    const panel = await openReview();
    const card = within(panel.getByTestId('review-session'));
    expect(card.getByText(/^No-show adds a one-time .*200.* fee$/)).toBeTruthy();
    svc.review.mockResolvedValue({ ...REVIEW, sessions: [], sessionsTotal: 0 });
    const came = card.getByRole('button', { name: 'Mark Rohan Gupta as attended' });
    await act(async () => {
      fireEvent.click(came);
      fireEvent.click(came);
    });
    expect(orgApi.markPt.mock.calls).toEqual([['g1', uid(201), 'attended']]);
    expect(panel.getByText('Rohan Gupta is marked Attended.')).toBeTruthy();
    expect(panel.queryByText('Did Rohan Gupta attend?')).toBeNull();
    expect(panel.getByRole('button', { name: 'Change Rohan Gupta to no-show' })).toBeTruthy();
  });

  it('whoever may not correct the timetable reads the list and is told who can, with no button on a class', async () => {
    const panel = await openReview({ ...REVIEW, canCorrect: false, teachers: [], people: [], sessions: [session(1, { name: null, canMark: false })] }, { ...TRAINER, privileges: [...ROLE_PRIVILEGES.trainer, 'hours.manage'] });
    expect(panel.getByText('The owner, or staff who manage the timetable, can correct these classes and sessions.')).toBeTruthy();
    for (const card of [...panel.getAllByTestId('review-class'), panel.getByTestId('review-session')]) expect(within(card).queryAllByRole('button')).toEqual([]);
    expect(panel.getByTestId('review-session').textContent).toContain('Personal training session with Arjun Mehta');
  });

  it("somebody's hours open their own page over the list, which is still there when it is closed", async () => {
    svc.person.mockResolvedValue({ ...HOURS, recordsHours: true });
    const panel = await openReview();
    await press(panel.getByRole('button', { name: 'Check and approve: Arjun Mehta' }));
    const person = await screen.findByRole('dialog', { name: 'Arjun Mehta' });
    expect((await within(person).findByRole('tab', { name: /^Hours/ })).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(within(person).getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Arjun Mehta' })).toBeNull());
    expect(screen.getByTestId('review-panel')).toBeTruthy();
  });
});

describe("one person's page", () => {
  it('opens on the first thing they did, and what there is none of cannot be pressed', async () => {
    open(`?when=last-week&person=${ARJUN.userId}`);
    const panel = within(await screen.findByRole('dialog', { name: 'Arjun Mehta' }));
    await panel.findAllByTestId('work-class');
    expect(panel.getAllByRole('tab').map((t) => [t.textContent, t.disabled, t.getAttribute('aria-selected')])).toEqual([
      ['Hours–Not recorded', true, 'false'],
      ['Classes213 attendees', false, 'true'],
      ['Personal training1 session1 missed by the member', false, 'false'],
    ]);
    expect(panel.getAllByTestId('work-class').map((c) => c.textContent)).toEqual([
      'StrengthTue 22 Dec, 6:00 PM · 13 attendeesCovered for Meera ShahChange coach',
      'StrengthMon 21 Dec, 6:00 PM · No bookingsChange coach',
      'StrengthFri 25 Dec, 6:00 PM · No bookingsNot counted: closed that day (Christmas Day)Change coach',
    ]);
  });

  it('Change coach starts on the coach it has, and sends only another answer', async () => {
    open(`?when=last-week&person=${ARJUN.userId}`);
    const panel = within(await screen.findByRole('dialog', { name: 'Arjun Mehta' }));
    await press(await panel.findByRole('button', { name: 'Change coach: Strength, Mon 21 Dec, 6:00 PM' }));
    const box = within(screen.getByTestId('taught-box'));
    expect(box.getByRole('radio', { name: /Arjun Mehta/ }).getAttribute('aria-checked')).toBe('true');
    expect(box.getByRole('button', { name: 'Save' }).disabled).toBe(true);
    await press(box.getByRole('radio', { name: /It took place without a coach/ }));
    expect(box.getByText('Saving takes this class off Arjun Mehta, here and on the calendar.')).toBeTruthy();
    await press(box.getByRole('button', { name: 'Save' }));
    expect(svc.correctClasses.mock.calls).toEqual([['g1', [{ id: uid(102), coachUserId: ARJUN.userId, held: true }], { by: 'nobody' }]]);
    expect(panel.getByText('Strength, Mon 21 Dec, 6:00 PM is saved as taken without a coach.')).toBeTruthy();
    // The list behind it is read again with the page.
    await waitFor(() => expect([svc.personWork.mock.calls.length, svc.summary.mock.calls.length]).toEqual([2, 2]));
  });

  it('a business with no plan reads it all and changes nothing', async () => {
    open(`?when=last-week&person=${ARJUN.userId}`, { consoleReadOnly: true, subscription: { status: 'canceled', trialEndsAt: null } });
    const panel = within(await screen.findByRole('dialog', { name: 'Arjun Mehta' }));
    for (const button of await panel.findAllByRole('button', { name: /^Change coach/ })) expect(button.disabled).toBe(true);
  });
});
