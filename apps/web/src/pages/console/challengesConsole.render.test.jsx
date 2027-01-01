// THE GYM'S CHALLENGES IN THE CONSOLE, drawn (ROADMAP 19d-i; spec Part 3 §15.6). Only the
// network is mocked: what staff see is read off the real page.
//
// The worst thing the screen could do: cancel a challenge staff did not pick, or without
// the box that says what members will see — so the press is checked against the challenge
// it was made on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { GYM_CHALLENGE_WORDS, offeredSubjects } from '@app/shared';
import { closureDateLabel } from './hoursView';
import { sentChallenge } from '../../components/gym/__fixtures__/sentChallenge';
import { linesOf, pickLine, pickedLine } from '../../test-pickers';

const svc = { list: vi.fn(), subjects: vi.fn(), board: vi.fn(), add: vi.fn(), change: vi.fn(), setCancelled: vi.fn(), setScores: vi.fn() };
/** What the server offers the form: its own list, and three of the library. */
const OFFERED = {
  subjects: offeredSubjects('member'),
  exercises: [
    { slug: 'chair_squat', name: 'Chair Squats', word: 'chair squats', held: false, appCounts: false },
    { slug: 'plank', name: 'Plank', word: 'seconds', held: true, appCounts: false },
    { slug: 'squat', name: 'Squats', word: 'squats', held: false, appCounts: false },
  ],
};
/** The form's first question, there once what the gym can pick has come. */
const ABOUT = 'What is the challenge about';
const aboutAsked = () => screen.findByRole('radiogroup', { name: ABOUT });
const orgApi = { getMine: vi.fn() };
vi.mock('../../api/challengesApi', () => ({ staffChallengesService: svc }));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: orgApi };
});

const Challenges = (await import('./Challenges')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['members.read', 'leaderboard.manage'],
  timezone: 'Asia/Kolkata',
  clockFormat: '24h',
  orgType: 'gym',
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
};
const challenge = (id, name, over = {}) => sentChallenge({
  id,
  name,
  details: '',
  prize: '',
  counts: 'gym_days',
  startsOn: '2026-10-05',
  endsOn: '2026-10-11',
  target: null,
  who: 'everyone',
  unit: '',
  lowestWins: false,
  cancelled: false,
  state: 'running',
  joinedCount: null,
  ...over,
});
const listOf = (current = [], over = {}) => ({ gymId: 'g1', gymName: 'Iron House', timezone: 'Asia/Kolkata', today: '2026-10-07', checkingIn: true, inApp: 143, current, past: [], pastTotal: 0, ...over });
const row = (id, name, place, value, over = {}) => ({ userId: id, name, initials: name === null ? '?' : name.slice(0, 1), place, value, hidden: null, reached: false, ...over });
const boardOf = (rows, over = {}) => ({ challengeId: 'a', memberStatus: 'shown', ranked: rows.filter((r) => r.place !== null).length, total: rows.length, hidden: rows.filter((r) => r.hidden !== null).length, reached: null, page: 1, pages: 1, rows, asOf: '2026-10-07T06:30:00.000Z', ...over });

const open = (org = ORG) => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [org], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={['/console/iron-house/challenges']}>
      <Routes>
        <Route path="/console/:orgSlug/challenges" element={<Challenges />} />
      </Routes>
    </MemoryRouter>,
  );
};
const cards = () => screen.queryAllByTestId('challenge');
/** A challenge's own page: opened from its row on the list (going back to the list first
 *  when another one is open). */
const cardOf = (name) => {
  const detail = screen.queryByTestId('challenge-detail');
  if (detail !== null && within(detail).queryByRole('heading', { name }) !== null) return detail;
  if (detail !== null) fireEvent.click(within(detail).getByRole('button', { name: 'All challenges' }));
  fireEvent.click(screen.getByRole('button', { name: `View ${name}` }));
  return screen.getByTestId('challenge-detail');
};
/** A board opened to type numbers or pick teams: read with the whole page, at whose end its buttons stay at the
 *  foot of the window. */
const openedBoard = async () => {
  await screen.findByTestId('challenge-board');
  return within(screen.getByTestId('challenge-detail').closest('.c-page'));
};
const backToList = () => fireEvent.click(within(screen.getByTestId('challenge-detail')).getByRole('button', { name: 'All challenges' }));
/** The form, with its Save and Close at the end of the page. */
const form = () => within(screen.getByTestId('challenge-form').closest('.c-page'));
const refusal = (status, message) => Object.assign(new Error(message), { response: { status, data: { error: 'x', message } } });

/** Pick a date the way a person does: open the calendar under the box named `label`, go
 *  forward a month at a time until the day is there, press it. */
const pickDate = (label, day) => {
  fireEvent.click(form().getByRole('button', { name: label }));
  const dayName = closureDateLabel(day);
  for (let n = 0; n < 24 && screen.queryByRole('button', { name: dayName }) === null; n += 1) {
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
  }
  fireEvent.click(screen.getByRole('button', { name: dayName }));
};
const type = (label, text) => fireEvent.change(form().getByLabelText(label), { target: { value: text } });
const pick = (group, title) => fireEvent.click(within(form().getByRole('radiogroup', { name: group })).getByRole('radio', { name: new RegExp(`^${title}`) }));
const picked = (group) => within(form().getByRole('radiogroup', { name: group })).getAllByRole('radio').find((r) => r.getAttribute('aria-checked') === 'true')?.textContent;
const openAdd = async () => {
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add challenge' }));
  await aboutAsked();
};

beforeEach(() => {
  for (const fn of Object.values(svc)) fn.mockReset();
  orgApi.getMine.mockReset();
  resetConsoleOrgs();
  svc.list.mockResolvedValue(listOf());
  svc.subjects.mockResolvedValue(OFFERED);
});
afterEach(() => cleanup());

describe("the console's Challenges page", () => {
  it('with none, says what a challenge is and where to press', async () => {
    open();
    expect(await screen.findByText('No challenge is running or coming up.')).toBeTruthy();
    expect(screen.getByText(/A challenge is a contest with a start and an end/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add challenge' })).toBeTruthy();
    expect(svc.list).toHaveBeenCalledWith('g1');
    fireEvent.click(screen.getByRole('button', { name: 'Add a challenge' }));
    await aboutAsked();
    expect(form().getByLabelText('Challenge name').value).toBe('');
    expect(svc.add).not.toHaveBeenCalled();
  });

  it('draws each challenge: its tag, days, how it is won, who is in it and its prize', async () => {
    svc.list.mockResolvedValue(
      listOf([
        challenge('a', 'October Week', {
          target: 5,
          prize: 'A shaker',
          details: 'Any five days.',
          withNumber: 12,
          top: [
            { userId: 'u1', name: 'Priya Sharma', initials: 'PS', place: 1, value: 3 },
            { userId: 'u2', name: 'Neha Kapoor', initials: 'NK', place: 2, value: 2 },
            { userId: 'u3', name: 'Arjun Mehta', initials: 'AM', place: 2, value: 2 },
          ],
        }),
        challenge('b', 'Next Week', { state: 'coming', startsOn: '2026-10-12', endsOn: '2026-10-18', who: 'joined', joinedCount: 24, counts: 'workout_days' }),
      ]),
    );
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    const a = within(cardOf('October Week'));
    expect(a.getByText('Running · 5 days left')).toBeTruthy();
    expect(a.getByText('Mon 5 Oct – Sun 11 Oct · 7 days')).toBeTruthy();
    expect(within(a.getByTestId('challenge-facts')).getAllByRole('term').map((t) => t.textContent)).toEqual(['About', 'How it is won', 'Who is in it']);
    expect(within(a.getByTestId('challenge-facts')).getAllByRole('definition').map((d) => d.textContent)).toEqual(['Visits', 'Checked in at the front desk', 'Reach 5 visits', 'Everyone who gets there wins', 'Everyone in the app', '143 people']);
    expect(a.getByText('Prize: A shaker')).toBeTruthy();
    expect(a.getByText('Any five days.')).toBeTruthy();
    // How far through it is, how many have a number, and the first three with their places.
    const days = within(a.getByTestId('challenge-days'));
    expect(days.getByText('Day 3 of 7')).toBeTruthy();
    expect(days.getByText('12 people have a visit')).toBeTruthy();
    expect(days.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('43');
    expect(within(a.getByRole('list', { name: 'In the lead: October Week' })).getAllByRole('listitem').map((li) => li.textContent.replace(/\s+/g, ' ').trim())).toEqual(['1stPriya Sharma3 visits', '2ndNeha Kapoor2 visits', '2ndArjun Mehta2 visits']);
    const b = within(cardOf('Next Week'));
    // Not started: no bar and nobody in the lead.
    expect(b.queryByTestId('challenge-days')).toBeNull();
    expect(b.queryByRole('list', { name: /In the lead/ })).toBeNull();
    expect(b.getByText('Starts in 5 days')).toBeTruthy();
    expect(within(b.getByTestId('challenge-facts')).getAllByRole('definition').map((d) => d.textContent)).toEqual(['Workouts in the app', 'Counted by the app', 'Most workout days wins', 'Equal numbers share a place', 'Members who join', '24 people have joined']);
    expect(b.getByRole('button', { name: 'View who has joined: Next Week' })).toBeTruthy();
    // Back on the list: a line a challenge, each with who is leading and its way in.
    backToList();
    expect(screen.getByText('Running and coming up (2)')).toBeTruthy();
    expect(cards().map((li) => li.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'October WeekRunning · 5 days leftMon 5 Oct – Sun 11 Oct · 7 daysReach 5 visits · Everyone in the app · 143 peoplePriya Sharma · 3 visitsIn the leadPriya Sharma · 3 visitsView',
      'Next WeekStarts in 5 daysMon 12 Oct – Sun 18 Oct · 7 daysMost workout days wins · Members who join · 24 people have joinedView',
    ]);
  });

  it('adds a challenge from the form: every choice says what it means, and what is sent is what was picked', async () => {
    svc.add.mockImplementation(async (_gym, _key, fields) => challenge('new', fields.name, { ...fields, state: 'coming', joinedCount: 0 }));
    await openAdd();
    // It opens on the commonest challenge.
    expect(picked(ABOUT)).toBe('VisitsDays a member is checked in, at your front desk or by your staff.');
    expect(within(form().getByRole('radiogroup', { name: ABOUT })).getAllByRole('radio').map((r) => r.textContent.split('Days')[0].split('One')[0].split('Anything')[0])).toEqual(['Visits', 'Workouts in the app', 'An exercise', 'Something else']);
    expect(picked('Who counts it')).toBe("The appIt counts visits automatically. Your staff don't enter any numbers.");
    expect(svc.subjects).toHaveBeenCalledWith('g1');
    expect(picked('How it is won')).toBe('Most visits winsThe member with the most visits when it ends comes 1st.');
    expect(picked('Who is in it')).toContain('Everyone in the app');
    expect(form().getByText('Everybody using the app is in it: 143 people. Nobody has to do anything.')).toBeTruthy();
    expect(form().queryByLabelText(/^Target/)).toBeNull();

    type('Challenge name', '  Autumn Twelve ');
    pick(ABOUT, 'Workouts in the app');
    // The choices follow what is counted.
    expect(picked('How it is won')).toBe('Most workout days winsThe member with the most workout days when it ends comes 1st.');
    pickDate('First day', '2026-10-12');
    pickDate('Last day', '2026-11-08');
    pick('How it is won', 'Reach a target');
    expect(form().getByText('You set the target, such as 12 workout days. Everyone who reaches it wins.')).toBeTruthy();
    expect(form().getByText('One workout day a day is the most anybody can get, and this challenge is 28 days long: 28 is the highest number that can be reached.')).toBeTruthy();
    // The box's number is a number of something, said beside it.
    expect(form().getByTestId('target-unit').textContent).toBe('workout days');
    type('Target, in workout days', '12');
    pick('Who is in it', 'Only people who join');
    type('Prize (optional)', 'A free month');
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));

    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(1));
    const [gymId, key, fields] = svc.add.mock.calls[0];
    expect(gymId).toBe('g1');
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(fields).toEqual({ name: 'Autumn Twelve', details: '', prize: 'A free month', unit: '', subject: 'workouts', measure: 'days', countedBy: 'app', exercises: [], startsOn: '2026-10-12', endsOn: '2026-11-08', target: 12, who: 'joined', lowestWins: false, teams: 'none', teamList: [] });
    expect((await screen.findByRole('status')).textContent).toBe('Challenge added. Your members can see it now.');
    expect(screen.queryByTestId('challenge-form')).toBeNull();
    expect(svc.change).not.toHaveBeenCalled();
  });

  it('says what is wrong before anything is sent, and the server\'s own words when it refuses', async () => {
    await openAdd();
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    expect(form().getByRole('alert').textContent).toBe('Give the challenge a name.');
    type('Challenge name', 'October');
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    expect(form().getByRole('alert').textContent).toBe('Pick its first day.');
    pickDate('First day', '2026-10-08');
    pickDate('Last day', '2026-10-14');
    pick('How it is won', 'Reach a target');
    type('Target, in visits', '8');
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    expect(form().getByRole('alert').textContent).toBe('One a day is counted and this challenge is 7 days long, so the most anyone can reach is 7. Type 7 or less, or make it longer.');
    expect(svc.add).not.toHaveBeenCalled();

    type('Target, in visits', '7');
    svc.add.mockRejectedValueOnce(refusal(409, GYM_CHALLENGE_WORDS.full));
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    await waitFor(() => expect(form().getByRole('alert').textContent).toBe(GYM_CHALLENGE_WORDS.full));
    // The form is still there with what was typed.
    expect(form().getByLabelText('Challenge name').value).toBe('October');
  });

  it('a save whose reply was lost and whose form then changed is sent again as a change to the one kept', async () => {
    await openAdd();
    type('Challenge name', 'October');
    pickDate('First day', '2026-10-08');
    pickDate('Last day', '2026-10-14');
    svc.add.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    await waitFor(() => expect(form().getByRole('alert').textContent).toMatch(/^Couldn't reach the server/));
    type('Challenge name', 'October Week');
    // The first press was kept: the server answers the same key with "October".
    svc.add.mockResolvedValueOnce(challenge('kept', 'October', { startsOn: '2026-10-08', endsOn: '2026-10-14', state: 'coming' }));
    svc.change.mockResolvedValueOnce(challenge('kept', 'October Week', { startsOn: '2026-10-08', endsOn: '2026-10-14', state: 'coming' }));
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    await waitFor(() => expect(svc.change).toHaveBeenCalledTimes(1));
    expect(svc.add.mock.calls[0][1]).toBe(svc.add.mock.calls[1][1]);
    expect(svc.change.mock.calls[0].slice(0, 2)).toEqual(['g1', 'kept']);
    expect(svc.change.mock.calls[0][2].name).toBe('October Week');
  });

  it('a gym that checks nobody in is warned under Visits, and not under Workout days', async () => {
    svc.list.mockResolvedValue(listOf([], { checkingIn: false }));
    await openAdd();
    expect(form().getByRole('note').textContent).toMatch(/^Nobody has been checked in at your front desk in the last 30 days\./);
    pick(ABOUT, 'Workouts in the app');
    expect(form().queryByRole('note')).toBeNull();
    // Nor where the staff count: no visit is needed.
    pick(ABOUT, 'Visits');
    expect(form().getByRole('note')).toBeTruthy();
    pick('Who counts it', 'Your staff');
    expect(form().queryByRole('note')).toBeNull();
  });

  it('editing one that has started: the four things that cannot change are switched off and said, the rest saves', async () => {
    const running = challenge('a', 'October Week', { target: 5, who: 'joined', joinedCount: 3 });
    svc.list.mockResolvedValue(listOf([running]));
    svc.change.mockImplementation(async (_gym, id, fields) => ({ ...running, ...fields, id }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    fireEvent.click(within(cardOf('October Week')).getByRole('button', { name: 'Edit October Week' }));
    await aboutAsked();
    expect(form().getByTestId('locked-note').textContent).toMatch(/^This challenge has started/);
    for (const group of [ABOUT, 'Who counts it', 'How it is won', 'Who is in it']) {
      for (const radio of within(form().getByRole('radiogroup', { name: group })).getAllByRole('radio')) expect(radio.disabled).toBe(true);
    }
    expect(form().getByLabelText('Target, in visits').disabled).toBe(true);
    expect(form().getByRole('button', { name: 'First day' }).disabled).toBe(true);
    expect(form().getByRole('button', { name: 'Last day' }).disabled).toBe(false);

    type('Challenge name', 'October Fortnight');
    type('Prize (optional)', 'A towel');
    pickDate('Last day', '2026-10-18');
    fireEvent.click(form().getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(svc.change).toHaveBeenCalledTimes(1));
    expect(svc.change.mock.calls[0]).toEqual(['g1', 'a', { name: 'October Fortnight', details: '', prize: 'A towel', unit: '', subject: 'gym_visits', measure: 'days', countedBy: 'app', exercises: [], startsOn: '2026-10-05', endsOn: '2026-10-18', target: 5, who: 'joined', lowestWins: false, teams: 'none', teamList: [] }]);
    expect((await screen.findByRole('status')).textContent).toBe('Changes saved. Your members see them now.');
  });

  it('Cancel asks first, in a box that names who has joined; Keep it changes nothing; the press cancels the one it was made on', async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'October Week'), challenge('b', 'Joiners', { who: 'joined', joinedCount: 24 })]));
    svc.setCancelled.mockResolvedValue(challenge('b', 'Joiners', { cancelled: true }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cardOf('Joiners')).getByRole('button', { name: 'Cancel Joiners' }));
    const box = within(within(cardOf('Joiners')).getByRole('group', { name: 'Cancel Joiners?' }));
    expect(box.getByText('Your members see it marked Cancelled for 7 days, then it leaves their list. Its board stops showing right away.')).toBeTruthy();
    expect(box.getByText(/^24 people have joined\. The app doesn't tell them yet/)).toBeTruthy();
    expect(box.getByText(/You can un-cancel it until Sun 11 Oct\.$/)).toBeTruthy();
    // The other challenge has no box and still has its own buttons.
    expect(within(cardOf('October Week')).queryByRole('group')).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Keep it' }));
    expect(svc.setCancelled).not.toHaveBeenCalled();

    fireEvent.click(within(cardOf('Joiners')).getByRole('button', { name: 'Cancel Joiners' }));
    fireEvent.click(within(cardOf('Joiners')).getByRole('button', { name: 'Cancel challenge' }));
    await waitFor(() => expect(svc.setCancelled).toHaveBeenCalledWith('g1', 'b', true));
    expect(svc.setCancelled).toHaveBeenCalledTimes(1);
    expect((await screen.findByRole('status')).textContent).toBe('Challenge cancelled. Your members see it marked Cancelled.');
  });

  it('a cancelled one is marked and can be brought back with one press; it shows no board', async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'Called off', { cancelled: true })]));
    svc.setCancelled.mockResolvedValue(challenge('a', 'Called off'));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    const card = within(cardOf('Called off'));
    expect(card.getByText('Cancelled')).toBeTruthy();
    expect(card.queryByRole('button', { name: /board/ })).toBeNull();
    fireEvent.click(card.getByRole('button', { name: 'Un-cancel Called off' }));
    await waitFor(() => expect(svc.setCancelled).toHaveBeenCalledWith('g1', 'a', false));
    expect((await screen.findByRole('status')).textContent).toBe('Challenge un-cancelled. Your members see it as on again.');
  });

  it("its board: everybody's full name, the place members see, why some are hidden, who reached the target and who has nothing yet", async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'October Week', { target: 3, who: 'joined', joinedCount: 6 })]));
    svc.board.mockResolvedValue(
      boardOf(
        [
          row('h', 'Hema Hidden', null, 7, { hidden: 'hide_me', reached: true }),
          row('1', 'Asha Rao', 1, 3, { reached: true }),
          row('2', 'Bilal Khan', 2, 2),
          row('3', 'Chen Wu', 2, 2),
          row('n', null, null, 2, { hidden: 'no_name' }),
          row('z', 'Zed Zero', null, 0),
        ],
        { reached: 2 },
      ),
    );
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    fireEvent.click(within(cardOf('October Week')).getByRole('button', { name: 'View the board: October Week' }));
    const board = within(await screen.findByTestId('challenge-board'));
    await waitFor(() => expect(svc.board).toHaveBeenCalledWith('g1', 'a', 1));
    expect(board.getByText('Members see 3 people on its board; 2 more are listed here and hidden from them.')).toBeTruthy();
    expect(board.getByText('2 people have reached 3 visits.')).toBeTruthy();
    expect(board.getAllByTestId('challenge-row').map((li) => li.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      '—Hema HiddenChose Hide meReached7 visits',
      '1stAsha RaoReached3 visits',
      '2ndBilal Khan2 visits',
      '2ndChen Wu2 visits',
      '—No name yetHidden until they add a name2 visits',
      '—Zed ZeroNothing counted yet0 visits',
    ]);
    expect(board.getByText('Updated 12:00')).toBeTruthy();
    fireEvent.click(within(cardOf('October Week')).getByRole('button', { name: 'Hide the board: October Week' }));
    expect(screen.queryByTestId('challenge-board')).toBeNull();
  });

  it("the gym's own count: Something else is counted by the staff, who say what they count; lowest wins is offered, and both are sent", async () => {
    svc.add.mockImplementation(async (_gym, _key, fields) => challenge('new', fields.name, { ...fields, state: 'running', joinedCount: null }));
    await openAdd();
    expect(form().queryByLabelText('What your staff count')).toBeNull();
    const wins = () => within(form().getByRole('radiogroup', { name: 'How it is won' })).getAllByRole('radio').map((r) => r.textContent);
    expect(wins()).toHaveLength(2);
    pick(ABOUT, 'Something else');
    // Only the staff can count it: said in one line, not asked.
    expect(form().queryByRole('radiogroup', { name: 'Who counts it' })).toBeNull();
    expect(form().getByTestId('counted-by-line').textContent).toBe('Counted by your staff.');
    expect(form().getByText("As you would say it after a number: push-ups, kilometres, seconds. From the challenge's first day, open it and press Enter numbers to add each member's number.")).toBeTruthy();
    // Until their word is typed the three ways to win read in general words; then in theirs.
    expect(wins()).toEqual([
      'Highest number winsThe member with the highest number when it ends comes 1st.',
      'Reach a targetYou set the target, such as 100. Everyone who reaches it wins.',
      "Fastest time winsFor a time, such as a 500 m row. Your staff enter each member's time in seconds, and the lowest comes 1st.",
    ]);
    type('Challenge name', 'Row 500 m');
    pickDate('First day', '2026-10-07');
    pickDate('Last day', '2026-10-14');
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    expect(form().getByRole('alert').textContent).toBe('Say what your staff count, for example push-ups.');
    // The fastest time: the word becomes seconds, in front of them.
    pick('How it is won', 'Fastest time wins');
    expect(form().getByLabelText('What your staff count').value).toBe('seconds');
    expect(wins()).toEqual([
      'Most seconds winsThe member with the most seconds when it ends comes 1st.',
      'Reach a targetYou set the target, such as 100 seconds. Everyone who reaches it wins.',
      "Fastest time winsFor a time, such as a 500 m row. Your staff enter each member's time in seconds, and the lowest comes 1st.",
    ]);
    expect(picked('How it is won')).toContain('Fastest time wins');
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(1));
    expect(svc.add.mock.calls[0][2]).toEqual({ name: 'Row 500 m', details: '', prize: '', unit: 'seconds', subject: 'own', measure: null, countedBy: 'staff', exercises: [], startsOn: '2026-10-07', endsOn: '2026-10-14', target: null, who: 'everyone', lowestWins: true, teams: 'none', teamList: [] });
    // Back on gym visits, the app counts them: lowest wins is gone and is not sent.
    fireEvent.click(await screen.findByRole('button', { name: 'Add challenge' }));
    await aboutAsked();
    pick(ABOUT, 'Something else');
    type('What your staff count', 'push-ups');
    pick('How it is won', 'Fastest time wins');
    expect(form().getByLabelText('What your staff count').value).toBe('push-ups');
    pick(ABOUT, 'Visits');
    expect(picked('Who counts it')).toContain('The app');
    expect(picked('How it is won')).toContain('Most visits wins');
    // What was typed for something of their own is there again when they come back to it.
    pick(ABOUT, 'Something else');
    expect(form().getByLabelText('What your staff count').value).toBe('push-ups');
  });

  it('a challenge about an exercise: picked from the library, never counted by the app, and the one picked is the one sent', async () => {
    svc.add.mockImplementation(async (_gym, _key, fields) => challenge('new', fields.name, { counts: undefined, ...fields, state: 'coming', joinedCount: null, words: { about: 'Squats', one: 'squat', many: 'squats', print: 'whole', how: 'staff', howLine: 'Counted by the staff at Iron House', explain: 'x', perDay: false } }));
    await openAdd();
    pick(ABOUT, 'An exercise');
    // A list to pick from, never a box to type in; nothing picked yet.
    expect(pickedLine('Which exercise', form())).toBe('');
    expect(linesOf('Which exercise', form())).toEqual(['Chair Squats', 'Plank', 'Squats']);
    // The app is shown switched off, with its reason; the staff count it.
    const app = within(form().getByRole('radiogroup', { name: 'Who counts it' })).getByRole('radio', { name: /^The app/ });
    expect(app.disabled).toBe(true);
    expect(app.textContent).toBe("The appThe camera can't count exercises for challenges yet, so your staff count them.");
    expect(picked('Who counts it')).toBe("Your staffYour staff enter each member's number.");
    fireEvent.click(app);
    expect(picked('Who counts it')).toContain('Your staff');
    type('Challenge name', 'Squat October');
    pickDate('First day', '2026-10-12');
    pickDate('Last day', '2026-10-31');
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    expect(form().getByRole('alert').textContent).toBe('Pick the exercise.');
    expect(svc.add).not.toHaveBeenCalled();
    pickLine('Which exercise', 'Squats', form());
    expect(form().getByLabelText('What your staff count').value).toBe('squats');
    expect(app.textContent).toBe("The appThe camera can't count Squats yet, so your staff count it.");
    expect(within(screen.getByTestId('challenge-summary')).getAllByRole('definition')[2].textContent).toBe('Squats · counted by your staff');
    fireEvent.click(form().getByRole('button', { name: 'Add challenge' }));
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(1));
    expect(svc.add.mock.calls[0][2]).toEqual({ name: 'Squat October', details: '', prize: '', unit: 'squats', subject: 'exercise', measure: null, countedBy: 'staff', exercises: ['squat'], startsOn: '2026-10-12', endsOn: '2026-10-31', target: null, who: 'everyone', lowestWins: false, teams: 'none', teamList: [] });
  });

  it('what a challenge can be about is asked of the server each time the form opens; if it cannot be read, Try again reads it again', async () => {
    svc.subjects.mockRejectedValueOnce(new Error('offline'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Add challenge' }));
    expect((await form().findByRole('alert')).textContent).toBe("We couldn't load what a challenge can be about. Try again");
    expect(form().queryByRole('radiogroup', { name: 'Who counts it' })).toBeNull();
    fireEvent.click(form().getByRole('button', { name: 'Try again' }));
    await aboutAsked();
    expect(picked(ABOUT)).toContain('Visits');
    expect(svc.subjects).toHaveBeenCalledTimes(2);
  });

  it("the gym's own count: staff type each person's number on its board, and only the changed ones are saved", async () => {
    const own = challenge('a', 'Push-up Day', { counts: 'own', unit: 'push-ups', target: 50 });
    svc.list.mockResolvedValue(listOf([own]));
    const rows = [row('1', 'Asha Rao', 1, 60, { reached: true }), row('2', 'Bilal Khan', 2, 40), row('3', 'Chen Wu', null, 0), row('h', 'Hema Hidden', null, 0, { hidden: 'hide_me' })];
    svc.board.mockResolvedValue(boardOf(rows, { reached: 1, memberStatus: 'too_few' }));
    svc.setScores.mockResolvedValue(2);
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    // The board is there to read, with no boxes; Enter numbers is its own button.
    fireEvent.click(within(cardOf('Push-up Day')).getByRole('button', { name: 'View the board: Push-up Day' }));
    const reading = within(await screen.findByTestId('challenge-board'));
    await reading.findByText('Asha Rao');
    expect(reading.queryByRole('textbox')).toBeNull();
    fireEvent.click(within(cardOf('Push-up Day')).getByRole('button', { name: 'Enter numbers: Push-up Day' }));
    const board = await openedBoard();
    expect(board.getByText("Type each person's push-ups and press Save numbers. An empty box is no number. Your members see a saved number right away.")).toBeTruthy();
    const box = (name) => board.getByLabelText(`${name}: number`);
    expect([box('Asha Rao').value, box('Bilal Khan').value, box('Chen Wu').value, box('Hema Hidden').value]).toEqual(['60', '40', '', '']);

    // Nothing changed: nothing is sent, and the page says so.
    fireEvent.click(board.getByRole('button', { name: 'Save numbers' }));
    expect(board.getByRole('status').textContent).toBe('Nothing has changed yet.');
    // Something that is no number stops the whole save.
    fireEvent.change(box('Chen Wu'), { target: { value: 'lots' } });
    fireEvent.click(board.getByRole('button', { name: 'Save numbers' }));
    expect(board.getByRole('alert').textContent).toBe("Chen Wu's box isn't a number. Type a whole number up to 1,000,000, or leave it empty.");
    expect(svc.setScores).not.toHaveBeenCalled();

    fireEvent.change(box('Chen Wu'), { target: { value: '55' } });
    fireEvent.change(box('Bilal Khan'), { target: { value: '' } });
    svc.board.mockResolvedValue(boardOf([rows[0], row('3', 'Chen Wu', 2, 55, { reached: true }), row('2', 'Bilal Khan', null, 0), rows[3]], { reached: 2, memberStatus: 'too_few' }));
    fireEvent.click(board.getByRole('button', { name: 'Save numbers' }));
    await waitFor(() => expect(svc.setScores).toHaveBeenCalledTimes(1));
    expect(svc.setScores.mock.calls[0]).toEqual(['g1', 'a', [{ userId: '2', value: null }, { userId: '3', value: 55 }]]);
    expect((await board.findByRole('status')).textContent).toBe('Saved. 2 numbers changed.');
    expect([box('Chen Wu').value, box('Bilal Khan').value]).toEqual(['55', '']);
  });

  it('numbers typed on page 1 are still saved after staff go to page 2 and save there', async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'Push-up Day', { counts: 'own', unit: 'push-ups' })]));
    const hundred = (from) => Array.from({ length: 100 }, (_, i) => row(`u${from + i}`, `Person ${from + i}`, null, 0));
    svc.board.mockImplementation(async (_gym, _id, page) => boardOf(hundred((page - 1) * 100 + 1), { page, pages: 2, total: 200, ranked: 0, memberStatus: 'too_few' }));
    svc.setScores.mockResolvedValue(2);
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    fireEvent.click(within(cardOf('Push-up Day')).getByRole('button', { name: 'Enter numbers: Push-up Day' }));
    const board = await openedBoard();
    fireEvent.change(await board.findByLabelText('Person 1: number'), { target: { value: '11' } });
    expect(board.getByRole('note').textContent).toMatch(/^1 number is typed and not saved yet\./);
    fireEvent.click(board.getByRole('button', { name: 'Next' }));
    // A box on page 1 that is no number is named from page 2.
    await board.findByLabelText('Person 101: number');
    fireEvent.click(board.getByRole('button', { name: 'Previous' }));
    fireEvent.change(await board.findByLabelText('Person 2: number'), { target: { value: 'lots' } });
    fireEvent.click(board.getByRole('button', { name: 'Next' }));
    fireEvent.change(await board.findByLabelText('Person 101: number'), { target: { value: '22' } });
    fireEvent.click(board.getByRole('button', { name: 'Save numbers' }));
    expect(board.getByRole('alert').textContent).toMatch(/^Person 2's box isn't a number\./);
    expect(svc.setScores).not.toHaveBeenCalled();
    fireEvent.click(board.getByRole('button', { name: 'Previous' }));
    fireEvent.change(await board.findByLabelText('Person 2: number'), { target: { value: '' } });
    fireEvent.click(board.getByRole('button', { name: 'Next' }));
    await board.findByLabelText('Person 101: number');
    fireEvent.click(board.getByRole('button', { name: 'Save numbers' }));
    await waitFor(() => expect(svc.setScores).toHaveBeenCalledTimes(1));
    expect(svc.setScores.mock.calls[0][2]).toEqual([{ userId: 'u1', value: 11 }, { userId: 'u101', value: 22 }]);
    expect((await board.findByRole('status')).textContent).toBe('Saved. 2 numbers changed.');
    expect(board.queryByRole('note')).toBeNull();
    // Back on page 1 the box it typed in is still what it typed until the page is read again.
    fireEvent.click(board.getByRole('button', { name: 'Previous' }));
    await board.findByLabelText('Person 1: number');
    // Seven pages of a hundred rows drawn: 5.2 s on GitHub, past the default 5 s.
  }, 30_000);

  it("the app's own counts and a gym on no plan have no boxes to type in", async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'Gym Week'), challenge('b', 'Push-up Day', { counts: 'own', unit: 'push-ups' })]));
    svc.board.mockResolvedValue(boardOf([row('1', 'Asha Rao', 1, 3)]));
    open({ ...ORG, consoleReadOnly: true });
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(within(cardOf('Push-up Day')).queryByRole('button', { name: 'Enter numbers: Push-up Day' })).toBeNull();
    fireEvent.click(within(cardOf('Push-up Day')).getByRole('button', { name: 'View the board: Push-up Day' }));
    const board = within(await screen.findByTestId('challenge-board'));
    await board.findByText('Asha Rao');
    expect(board.queryByRole('textbox')).toBeNull();
    expect(board.queryByRole('button', { name: 'Save numbers' })).toBeNull();
  });

  it('a long board is read a hundred at a time', async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'October Week')]));
    const hundred = (from) => Array.from({ length: 100 }, (_, i) => row(`u${from + i}`, `Person ${from + i}`, from + i, 300 - from - i));
    svc.board.mockImplementation(async (_gym, _id, page) => boardOf(hundred((page - 1) * 100 + 1), { page, pages: 3, total: 240, ranked: 240 }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    fireEvent.click(within(cardOf('October Week')).getByRole('button', { name: 'View the board: October Week' }));
    const board = within(await screen.findByTestId('challenge-board'));
    // Folded to its first 10, the line says the page; with every row shown, which hundred.
    expect(board.getByText('Page 1 of 3 · 240 people')).toBeTruthy();
    fireEvent.click(board.getByRole('button', { name: 'View all 100 on this page' }));
    expect(board.getByText('Showing 1–100 of 240')).toBeTruthy();
    expect(board.getByRole('button', { name: 'Previous' }).disabled).toBe(true);
    fireEvent.click(board.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(svc.board).toHaveBeenLastCalledWith('g1', 'a', 2));
    expect(await board.findByText('Page 2 of 3 · 240 people')).toBeTruthy();
    fireEvent.click(board.getByRole('button', { name: 'View all 100 on this page' }));
    expect(board.getByText('Showing 101–200 of 240')).toBeTruthy();
  });

  it('past challenges sit behind their own button, with their board and nothing to change', async () => {
    svc.list.mockResolvedValue(listOf([], { past: [challenge('p', 'September', { state: 'ended', startsOn: '2026-09-01', endsOn: '2026-09-30' })], pastTotal: 1 }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Past challenges (1)' }));
    const card = within(cardOf('September'));
    expect(card.getByText('Ended Wed 30 Sep')).toBeTruthy();
    expect(card.getByRole('button', { name: 'View the board: September' })).toBeTruthy();
    expect(card.queryByRole('button', { name: /Edit|Cancel/ })).toBeNull();
    // Back on the list, the past ones are still open under their button.
    backToList();
    expect(screen.getByText("Challenges that have ended. Your members see each one's result for 14 days. They can't be changed.")).toBeTruthy();
  });

  it('a gym on no plan reads its challenges and is offered nothing that changes them', async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'October Week')]));
    open({ ...ORG, consoleReadOnly: true });
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'Add challenge' })).toBeNull();
    const card = within(cardOf('October Week'));
    expect(card.queryByRole('button', { name: /Edit|Cancel/ })).toBeNull();
    expect(card.getByRole('button', { name: 'View the board: October Week' })).toBeTruthy();
    expect(screen.getByText(/Your members can't see these challenges until then\.$/)).toBeTruthy();
  });

  it('staff without the tick are told so in the server\'s words, with nothing to press', async () => {
    svc.list.mockRejectedValue(refusal(403, "Your role doesn't allow that."));
    open();
    expect(await screen.findByText("Your role doesn't allow that.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add challenge' })).toBeNull();
  });
});

describe('the page is a list, one challenge, or the form: never all at once', () => {
  const two = () =>
    listOf([
      challenge('a', 'October Week', { prize: 'A shaker', withNumber: 3, top: [{ userId: 'u1', name: 'Priya Sharma', initials: 'PS', place: 1, value: 3 }] }),
      challenge('b', 'Next Week', { state: 'coming', startsOn: '2026-10-12', endsOn: '2026-10-18' }),
    ]);

  it('View shows one challenge on its own with a way back, and the list is as it was', async () => {
    svc.list.mockResolvedValue(two());
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    // The list holds no board, no Edit and no Cancel: only each challenge's way in.
    expect(screen.queryByRole('button', { name: /^(Edit|Cancel|View the board)/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^View / }).map((b) => b.getAttribute('aria-label'))).toEqual(['View October Week', 'View Next Week']);

    fireEvent.click(screen.getByRole('button', { name: 'View October Week' }));
    const page = within(screen.getByTestId('challenge-detail'));
    expect(page.getByRole('heading', { name: 'October Week' })).toBeTruthy();
    // The other challenge and Add challenge are not on this page.
    expect(cards()).toHaveLength(0);
    expect(screen.queryByText('Next Week')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add challenge' })).toBeNull();
    expect(page.getByRole('button', { name: 'Edit October Week' })).toBeTruthy();
    expect(page.getByRole('button', { name: 'Cancel October Week' })).toBeTruthy();
    expect(within(page.getByRole('region', { name: 'Prize and details' })).getByText('Prize: A shaker')).toBeTruthy();
    expect(within(page.getByRole('region', { name: 'Board' })).getByRole('button', { name: 'View the board: October Week' })).toBeTruthy();

    fireEvent.click(page.getByRole('button', { name: 'All challenges' }));
    expect(screen.queryByTestId('challenge-detail')).toBeNull();
    expect(cards()).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Add challenge' })).toBeTruthy();
  });

  it('Edit opens the form in place of the challenge, and its back button returns to the challenge with nothing sent', async () => {
    svc.list.mockResolvedValue(two());
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cardOf('Next Week')).getByRole('button', { name: 'Edit Next Week' }));
    expect(screen.queryByTestId('challenge-detail')).toBeNull();
    expect(form().getByRole('heading', { name: 'Edit Next Week' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to all challenges' }));
    expect(screen.queryByTestId('challenge-form')).toBeNull();
    expect(within(screen.getByTestId('challenge-detail')).getByRole('heading', { name: 'Next Week' })).toBeTruthy();
    expect(svc.change).not.toHaveBeenCalled();
  });

  it('the form is three numbered parts, and says the challenge back as it is filled in', async () => {
    await openAdd();
    expect(form().getAllByRole('group', { name: /^Part \d: / }).map((g) => g.getAttribute('aria-label'))).toEqual([
      'Part 1: What it is, and when',
      'Part 2: How it is won, and who is in it',
      'Part 3: Teams, prize and details',
    ]);
    // Each question sits in its own part.
    expect(within(form().getByRole('group', { name: 'Part 1: What it is, and when' })).getByRole('radiogroup', { name: 'Who counts it' })).toBeTruthy();
    expect(within(form().getByRole('group', { name: 'Part 1: What it is, and when' })).getByRole('radiogroup', { name: ABOUT })).toBeTruthy();
    expect(within(form().getByRole('group', { name: 'Part 2: How it is won, and who is in it' })).getByRole('radiogroup', { name: 'Who is in it' })).toBeTruthy();
    expect(within(form().getByRole('group', { name: 'Part 3: Teams, prize and details' })).getByRole('radiogroup', { name: 'Individual or teams' })).toBeTruthy();

    const summary = () => within(screen.getByTestId('challenge-summary')).getAllByRole('definition').map((d) => d.textContent);
    expect(within(screen.getByTestId('challenge-summary')).getAllByRole('term').map((t) => t.textContent)).toEqual(['Name', 'When', 'About', 'How it is won', 'Who is in it', 'Teams', 'Prize']);
    expect(summary()).toEqual(['Not named yet', 'Days not picked yet', 'Visits · checked in at the front desk', 'Most visits wins', 'Everyone in the app · 143 people', 'Individual, no teams', 'None']);

    type('Challenge name', '  Autumn Twelve ');
    pickDate('First day', '2026-10-12');
    pickDate('Last day', '2026-10-18');
    pick(ABOUT, 'Workouts in the app');
    pick('How it is won', 'Reach a target');
    type('Target, in workout days', '5');
    pick('Who is in it', 'Only people who join');
    pick('Individual or teams', 'Teams: your members pick their own');
    // In teams the target is a whole team's, and the box says so.
    expect(form().getByTestId('target-unit').textContent).toBe('workout days, for a whole team');
    expect(form().getByLabelText('Target, in workout days, for a whole team').value).toBe('5');
    type('Team 1 name', 'Lions');
    type('Prize (optional)', 'A free month');
    expect(summary()).toEqual([
      'Autumn Twelve',
      'Mon 12 Oct – Sun 18 Oct · 7 days',
      'Workouts in the app · counted by the app',
      'Reach 5 workout days as a team',
      'Members who join',
      'Lions · your members pick their own',
      'A free month',
    ]);
    type('Team 1 name', '');
    expect(summary()[5]).toBe('Not named yet · your members pick their own');
  });
});

// V9b, the third look. The worst thing the page could do now that a long board is a list of boxes with the
// buttons pinned under it: save a number for somebody other than the person it was typed beside.
describe('V9b: the third look keeps every person and challenge it acts on', () => {
  const people = (n) => Array.from({ length: n }, (_, i) => row(`u${i + 1}`, `Person ${i + 1}`, null, 0));

  it('a number typed beside one person far down a full page is saved for that person and nobody else', async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'Push-up Day', { counts: 'own', unit: 'push-ups' })]));
    svc.board.mockResolvedValue(boardOf(people(100), { ranked: 0, memberStatus: 'too_few' }));
    svc.setScores.mockResolvedValue(1);
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    fireEvent.click(within(cardOf('Push-up Day')).getByRole('button', { name: 'Enter numbers: Push-up Day' }));
    const board = await openedBoard();
    // Typing, every person on the page has a box: none is behind View all.
    await board.findByLabelText('Person 100: number');
    expect(board.getAllByTestId('challenge-row')).toHaveLength(100);
    expect(board.queryByRole('button', { name: /^View all/ })).toBeNull();
    fireEvent.change(board.getByLabelText('Person 57: number'), { target: { value: '31' } });
    // Save numbers is in the bar pinned under the board.
    fireEvent.click(within(board.getByTestId('board-bar')).getByRole('button', { name: 'Save numbers' }));
    await waitFor(() => expect(svc.setScores).toHaveBeenCalledTimes(1));
    expect(svc.setScores.mock.calls[0]).toEqual(['g1', 'a', [{ userId: 'u57', value: 31 }]]);
    expect((await within(board.getByTestId('board-bar')).findByRole('status')).textContent).toBe('Saved. 1 number changed.');
  }, 30_000);

  it('only read, a board shows its first 10 people until View all, and View all is for the page that is open', async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'October Week')]));
    svc.board.mockImplementation(async (_gym, _id, page) => boardOf(people(page === 1 ? 100 : 25), { page, pages: 2, total: 125 }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    fireEvent.click(within(cardOf('October Week')).getByRole('button', { name: 'View the board: October Week' }));
    const board = within(await screen.findByTestId('challenge-board'));
    await board.findByText('Person 1');
    expect(board.getAllByTestId('challenge-row')).toHaveLength(10);
    expect(board.queryByTestId('board-bar')).toBeNull();
    // Folded, the line under it never says "Showing 1–100" under 10 rows.
    expect(board.getByText('Page 1 of 2 · 125 people')).toBeTruthy();
    expect(board.queryByText(/^Showing 1–100/)).toBeNull();
    fireEvent.click(board.getByRole('button', { name: 'View all 100 on this page' }));
    expect(board.getAllByTestId('challenge-row')).toHaveLength(100);
    expect(board.getByText('Showing 1–100 of 125')).toBeTruthy();
    fireEvent.click(board.getByRole('button', { name: 'View fewer' }));
    expect(board.getAllByTestId('challenge-row')).toHaveLength(10);
    fireEvent.click(board.getByRole('button', { name: 'View all 100 on this page' }));
    fireEvent.click(board.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(svc.board).toHaveBeenLastCalledWith('g1', 'a', 2));
    await waitFor(() => expect(board.getAllByTestId('challenge-row')).toHaveLength(10));
    expect(board.getByRole('button', { name: 'View all 25 on this page' })).toBeTruthy();
  }, 30_000);

  it('past challenges: the first 10 until View all, and a list the server stops at 50 says so', async () => {
    const past = Array.from({ length: 50 }, (_, i) => challenge(`p${i + 1}`, `Past ${i + 1}`, { state: 'ended', startsOn: '2026-09-01', endsOn: '2026-09-07' }));
    svc.list.mockResolvedValue(listOf([challenge('a', 'October Week')], { past, pastTotal: 120 }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Past challenges (the newest 50 of 120)' }));
    const section = within(screen.getByRole('region', { name: 'Past challenges' }));
    expect(section.getByText(/Showing the newest 50\. Older challenges can't be shown here yet\.$/)).toBeTruthy();
    expect(section.getAllByTestId('challenge')).toHaveLength(10);
    fireEvent.click(section.getByRole('button', { name: 'View all 50 past challenges' }));
    expect(section.getAllByTestId('challenge')).toHaveLength(50);
    expect(section.queryByRole('button', { name: /^View all/ })).toBeNull();
    fireEvent.click(section.getByRole('button', { name: 'View fewer' }));
    expect(section.getAllByTestId('challenge')).toHaveLength(10);
  });

  it('Save and Cancel are in the bar at the foot; Cancel asks first only after a change, and nothing is sent', async () => {
    await openAdd();
    const bar = () => within(screen.getByTestId('challenge-form-bar'));
    expect(bar().getByRole('button', { name: 'Add challenge' })).toBeTruthy();
    // The bar is the page's own, pinned to the foot of the window.
    expect(screen.getByTestId('page-bar').classList.contains('c-save-stuck')).toBe(true);
    expect(screen.getByTestId('page-bar').contains(screen.getByTestId('challenge-form-bar'))).toBe(true);
    // Nothing typed: Cancel closes.
    fireEvent.click(bar().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('challenge-form')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add challenge' }));
    await aboutAsked();
    type('Challenge name', 'Push-up minute');
    expect(bar().getByRole('status').textContent).toBe("You have changes that aren't saved.");
    fireEvent.click(bar().getByRole('button', { name: 'Cancel' }));
    const ask = within(bar().getByRole('group', { name: 'Close without saving?' }));
    fireEvent.click(ask.getByRole('button', { name: 'Keep editing' }));
    expect(form().getByLabelText('Challenge name').value).toBe('Push-up minute');
    // Asked again, then a change to the form: they are editing, and the question goes.
    fireEvent.click(bar().getByRole('button', { name: 'Cancel' }));
    pick(ABOUT, 'Workouts in the app');
    expect(bar().queryByRole('group', { name: 'Close without saving?' })).toBeNull();
    // The way back at the top asks the same.
    fireEvent.click(screen.getByRole('button', { name: 'Back to all challenges' }));
    fireEvent.click(within(bar().getByRole('group', { name: 'Close without saving?' })).getByRole('button', { name: 'Close without saving' }));
    expect(screen.queryByTestId('challenge-form')).toBeNull();
    expect(svc.add).not.toHaveBeenCalled();
  });

  it('what Cancel challenge did is said on that challenge, under its own buttons', async () => {
    svc.list.mockResolvedValue(listOf([challenge('a', 'October Week'), challenge('b', 'Joiners')]));
    svc.setCancelled.mockResolvedValue(challenge('b', 'Joiners', { cancelled: true }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    fireEvent.click(within(cardOf('Joiners')).getByRole('button', { name: 'Cancel Joiners' }));
    fireEvent.click(within(cardOf('Joiners')).getByRole('button', { name: 'Cancel challenge' }));
    await waitFor(() => expect(svc.setCancelled).toHaveBeenCalledWith('g1', 'b', true));
    const said = await within(screen.getByTestId('challenge-detail')).findByTestId('said-here');
    expect(said.textContent).toBe('Challenge cancelled. Your members see it marked Cancelled.');
    expect(within(screen.getByTestId('challenge-detail')).getByRole('heading', { name: 'Joiners' })).toBeTruthy();
  });
});
