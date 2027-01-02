// THE WORDS OF THE SUMMARY, THE ITEMS TO REVIEW AND WHO TAUGHT A CLASS (ROADMAP 32b-i).
//
// The worst thing these words could do: say a class is somebody's that is not, or show a nought for something nobody counted.
import { describe, expect, it } from 'vitest';
import { speakAs } from '../../utils/ownWords';
import { ROLE_PRIVILEGES } from '@app/shared';
import {
  attendanceAfter,
  attendanceDone,
  attendedWords,
  classAfter,
  classFacts,
  classTags,
  endedElsewhere,
  figures,
  forOthersWords,
  groupCards,
  groupOfClass,
  hoursFacts,
  hoursOf,
  partWords,
  pickOn,
  reviewWords,
  rowTags,
  sameSlot,
  sameSlotWords,
  seenClass,
  missedWords,
  sessionNote,
  sessionTag,
  taughtChoices,
  taughtDone,
  taughtNeeds,
  taughtWill,
  teacherOptions,
  totalRow,
  workPicks,
} from './staffWorkView';
import { attentionLines } from './attentionView';

const work = (over = {}) => ({ classes: 0, attendees: null, sessions: 0, noShows: 0, lateCancels: 0, notMarked: 0, ...over });
const ARJUN = { userId: 'u-arjun', name: 'Arjun Mehta' };
const klass = (over = {}) => ({ id: 'c1', name: 'Strength', day: '2026-12-22', startMinute: 1080, minutes: 60, slot: 's1', coach: ARJUN, coveredFor: null, state: 'counted', closed: null, attended: 0, noShows: 0, notMarked: 0, ...over });
const SHAPE = { timezone: 'Asia/Kolkata', clockFormat: '12h' };
const NONE = { chargebacks: null, failedPayments: null, paymentDue: null, refunds: null, appPayments: null, appCancels: null, newLeads: null, wantToJoin: null, membershipsToGive: null, atRisk: null, reported: null };

describe('figures', () => {
  it.each([
    ['nothing at all', null, work(), { hours: '–', classes: '–', attendees: '–', sessions: '–', missed: null }],
    ['recorded hours and none worked', 0, work(), { hours: '0 min', classes: '–', attendees: '–', sessions: '–', missed: null }],
    ['classes nobody was marked in', null, work({ classes: 3 }), { hours: '–', classes: '3', attendees: '–', sessions: '–', missed: null }],
    ['classes where nobody came', null, work({ classes: 3, attendees: 0 }), { hours: '–', classes: '3', attendees: '0', sessions: '–', missed: null }],
    ['only missed sessions', null, work({ noShows: 1, lateCancels: 2 }), { hours: '–', classes: '–', attendees: '–', sessions: '0', missed: '3 missed by members' }],
    ['a full month', 5160, work({ classes: 12, attendees: 1143, sessions: 18, noShows: 1, lateCancels: 1 }), { hours: '86 h', classes: '12', attendees: '1,143', sessions: '18', missed: '2 missed by members' }],
  ])('%s', (_, minutes, w, said) => {
    expect(figures(minutes, w)).toEqual(said);
  });

  it('the total adds what is counted and stays a dash where nobody has any', () => {
    const people = [
      { minutes: null, work: work({ classes: 2 }) },
      { minutes: 90, work: work({ classes: 1, attendees: 4, sessions: 2, noShows: 1, notMarked: 3 }) },
    ];
    expect(totalRow(people)).toEqual({ minutes: 90, work: work({ classes: 3, attendees: 4, sessions: 2, noShows: 1, notMarked: 3 }) });
    expect(totalRow([people[0]])).toMatchObject({ minutes: null, work: { attendees: null } });
  });

  it("a person's line says what is not in their figures yet", () => {
    const person = { open: { clockedInAt: '2026-12-22T03:30:00.000Z', workDay: '2026-12-22', missed: true }, waiting: { entries: 1, minutes: 480, check: 0 }, work: work({ notMarked: 1 }) };
    expect(rowTags(person, '2026-12-28', SHAPE).map((t) => t.text)).toEqual(['No clock-out on Tue 22 Dec', '8 h not approved', '1 personal training session not marked']);
    expect(rowTags({ open: null, waiting: { entries: 0, minutes: 0, check: 0 }, work: work() }, '2026-12-28', SHAPE)).toEqual([]);
  });
});

describe('what waits', () => {
  it('counts each card once and names each kind', () => {
    expect(reviewWords({ classes: 3, sessions: 2, people: 3 })).toEqual({ title: '8 items to review', detail: "3 classes · 2 personal training sessions · 3 people's hours" });
    expect(reviewWords({ classes: 0, sessions: 1, people: 0 })).toEqual({ title: '1 item to review', detail: '1 personal training session' });
    expect(reviewWords({ classes: 0, sessions: 0, people: 0 })).toBeNull();
  });

  it('earlier weeks are said only where the days on the screen do not hold them', () => {
    const ended = { classes: 1, sessions: 0, people: 0, from: '2026-12-14', to: '2026-12-27' };
    expect(endedElsewhere({ from: '2026-12-28', to: '2027-01-03', ended })).toBe(ended);
    expect(endedElsewhere({ from: '2026-12-21', to: '2026-12-27', ended })).toBe(ended);
    expect(endedElsewhere({ from: '2026-12-14', to: '2026-12-27', ended })).toBeNull();
    expect(endedElsewhere({ from: '2026-12-01', to: '2026-12-31', ended })).toBeNull();
    expect(endedElsewhere({ from: '2026-12-28', to: '2027-01-03', ended: null })).toBeNull();
  });

  it('somebody who may not correct them is told who can', () => {
    expect(forOthersWords({ classes: 2, sessions: 1 })).toBe('2 classes and 1 personal training session are not counted or not marked yet. The owner, or staff who manage the timetable, can correct them.');
    expect(forOthersWords({ classes: 1, sessions: 0 })).toBe('1 class is not counted or not marked yet. The owner, or staff who manage the timetable, can correct it.');
    expect(forOthersWords({ classes: 0, sessions: 0 })).toBeNull();
  });

  it('the bell opens the list when a class or a session waits, and the Hours tab when only hours do', () => {
    const bell = (staffHours) => attentionLines({ ...NONE, staffHours }, 'iron-house', ROLE_PRIVILEGES.owner, 'gym').find((l) => l.key === 'staff-hours');
    const days = { from: '2026-12-21', to: '2026-12-27' };
    expect(bell({ count: 4, classes: 2, sessions: 1, toApprove: 1, noFinish: 1, ...days })).toMatchObject({
      count: 4,
      title: '4 staff hours items to review',
      note: "2 classes · 1 personal training session · 1 person's hours. Mon 21 to Sun 27 Dec",
      to: '/console/iron-house/hours?when=dates&from=2026-12-21&to=2026-12-27&review=1',
    });
    expect(bell({ count: 2, classes: 0, sessions: 0, toApprove: 2, noFinish: 0, ...days })?.to).toBe('/console/iron-house/hours?when=dates&from=2026-12-21&to=2026-12-27&view=hours');
  });

  const fri = { closed: { note: 'Christmas Day' }, day: '2026-12-25' };
  it.each([
    ['no coach, and nobody booked', klass({ coach: null, state: 'no_coach' }), 'no_coach', ['Tue 22 Dec, 6:00 PM · No coach', 'No bookings']],
    ['on a closed day', klass({ ...fri, state: 'closed_day' }), 'closed_day', ['Fri 25 Dec, 6:00 PM · Coach: Arjun Mehta', 'No bookings', 'Riverside was closed on this day (Christmas Day).']],
    ['no coach on a closed day is asked who taught it first', klass({ ...fri, coach: null, state: 'no_coach' }), 'no_coach', ['Fri 25 Dec, 6:00 PM · No coach', 'No bookings', 'Riverside was closed on this day (Christmas Day).']],
    ['nobody marked', klass({ notMarked: 9 }), 'attendance', ['Tue 22 Dec, 6:00 PM · Coach: Arjun Mehta', '9 people booked. No one is marked Attended or No-show.']],
    ['somebody to put it back', klass({ state: 'not_held' }), 'attendance', ['Tue 22 Dec, 6:00 PM · Coach: Arjun Mehta', 'No bookings']],
    ['one left to mark', klass({ attended: 4, noShows: 1, notMarked: 1 }), 'attendance', ['Tue 22 Dec, 6:00 PM · Coach: Arjun Mehta', '6 people booked. 1 is not marked.']],
  ])('a class with %s says so', (_, c, group, lines) => {
    expect(groupOfClass(c)).toBe(group);
    expect(classFacts(c, '12h', 'Riverside')).toEqual(lines);
  });

  it('hours to check say what waits, and what the button does', () => {
    const person = (over) => ({ open: null, waiting: { entries: 0, minutes: 0, check: 0 }, ...over });
    expect(hoursFacts(person({ waiting: { entries: 2, minutes: 990, check: 1 } }))).toEqual({ lines: ['2 shifts · 16 h 30 min not approved · 1 to check first'], button: 'Check and approve' });
    expect(hoursFacts(person({ waiting: { entries: 1, minutes: 60, check: 0 } })).lines).toEqual(['1 shift · 1 h not approved']);
    expect(hoursFacts(person({ open: { workDay: '2026-12-22', missed: true } }))).toEqual({ lines: ['No clock-out on Tue 22 Dec'], button: 'Add finish time' });
  });

  it('a list that names only the oldest says of what, in one sentence', () => {
    const of = (classes, classesTotal, sessions, sessionsTotal) => partWords({ classes: Array(classes), classesTotal, sessions: Array(sessions), sessionsTotal });
    expect(of(4, 4, 1, 1)).toBeNull();
    expect(of(100, 183, 2, 2)).toBe('Showing the oldest 100 of 183 classes. The rest appear as you finish these.');
    expect(of(100, 1183, 100, 122)).toBe('Showing the oldest 100 of 1,183 classes and 100 of 122 personal training sessions. The rest appear as you finish these.');
  });

  it('a card that is dealt with stays in its place, and one the server no longer sends stays too', () => {
    const [a, b, c] = ['2026-12-21', '2026-12-22', '2026-12-23'].map((day, i) => klass({ id: `c${i}`, day, coach: null, state: 'no_coach' }));
    const done = new Map([['no_coach:c1', { c: b, text: 'Done.' }]]);
    expect(groupCards('no_coach', [a, b, c], done).map((x) => [x.c.id, x.text])).toEqual([['c0', null], ['c1', 'Done.'], ['c2', null]]);
    expect(groupCards('no_coach', [a, c], done).map((x) => [x.c.id, x.text])).toEqual([['c0', null], ['c1', 'Done.'], ['c2', null]]);
    // Given a coach, and its attendance still to be marked: it is a card of that group, still to do.
    const now = { ...b, coach: ARJUN, state: 'counted', notMarked: 3 };
    expect(groupCards('attendance', [a, now, c], done).map((x) => [x.c.id, x.text])).toEqual([['c1', null]]);
  });

  it('a card that is dealt with says how the class is now, never how it was', () => {
    const c = klass({ coach: null, state: 'no_coach', attended: 4 });
    const now = (taught, name = null, was = c) => classFacts(classAfter(was, taught, name), '12h', 'Riverside');
    expect(now({ by: 'coach', userId: 'u-meera' }, 'Meera Shah')).toEqual(['Tue 22 Dec, 6:00 PM · Coach: Meera Shah', '4 attendees']);
    expect(now({ by: 'nobody' })).toEqual(['Tue 22 Dec, 6:00 PM · No coach', '4 attendees']);
    const closed = klass({ ...fri, state: 'closed_day', notMarked: 2 });
    expect(now({ by: 'not_held', confirm: 'x' }, null, closed)).toEqual(['Fri 25 Dec, 6:00 PM · Coach: Arjun Mehta', 'Its bookings are cancelled.', 'Riverside was closed on this day (Christmas Day).']);
    expect(now({ by: 'unmarked' }, null, klass({ notMarked: 1 }))[1]).toBe('1 person booked. No one is marked Attended or No-show.');
    const marked = attendanceAfter(klass({ notMarked: 3 }), { booked: [{ status: 'attended' }, { status: 'attended' }, { status: 'no_show' }] });
    expect(classFacts(marked, '12h', 'Riverside')[1]).toBe('2 attendees');
  });

  it('marking is done once nobody is left', () => {
    const list = (...s) => ({ booked: s.map((status) => ({ status })) });
    expect(attendanceDone(list('attended', 'booked'))).toBeNull();
    expect(attendanceDone(list('attended', 'attended', 'no_show'))).toBe('Attendance saved: 2 attendees, 1 no-show.');
    expect(attendanceDone(list('no_show'))).toBe('Attendance saved: 0 attendees, 1 no-show.');
  });
});

describe('who taught a class', () => {
  const MEERA = { userId: 'u-meera', name: 'Meera Shah', onStaff: true };
  const DEV = { userId: 'u-dev', name: 'Dev Nair', onStaff: false };

  it('offers the coach it has, somebody else, nobody, and that it did not take place', () => {
    expect(taughtChoices(klass(), true).map((o) => [o.value, o.label])).toEqual([['same', 'Arjun Mehta'], ['coach', 'Another staff member'], ['nobody', 'It took place without a coach'], ['not_held', 'It did not take place']]);
    expect(taughtChoices(klass({ coach: null }), false).map((o) => o.value)).toEqual(['coach', 'nobody']);
    expect(teacherOptions([MEERA, DEV, { ...ARJUN, onStaff: true }], klass())).toEqual([{ value: 'u-meera', label: 'Meera Shah' }, { value: 'u-dev', label: 'Dev Nair (no longer on staff)' }]);
  });

  it('Save waits for an answer that changes something, and says what it will do', () => {
    expect(taughtNeeds('same', '')).toBe('Choose who taught it.');
    expect(taughtNeeds('coach', '')).toBe('Choose the staff member.');
    expect([taughtNeeds('coach', 'u-meera'), taughtNeeds('nobody', ''), taughtNeeds('not_held', '')]).toEqual([null, null, null]);
    expect(taughtWill(klass(), 'coach', 'Meera Shah')).toBe('Saving moves this class from Arjun Mehta to Meera Shah, here and on the calendar.');
    expect(taughtWill(klass({ coach: null }), 'coach', 'Meera Shah', 2)).toBe('Meera Shah becomes the coach of these 3 classes, here and on the calendar.');
    expect(taughtWill(klass(), 'nobody', null)).toBe('Saving takes this class off Arjun Mehta, here and on the calendar.');
  });

  it('sends the class as it stood on the screen', () => {
    expect(seenClass(klass())).toEqual({ id: 'c1', coachUserId: 'u-arjun', held: true });
    expect(seenClass(klass({ coach: null, state: 'no_coach' }))).toEqual({ id: 'c1', coachUserId: null, held: true });
    expect(seenClass(klass({ state: 'not_held' }))).toEqual({ id: 'c1', coachUserId: 'u-arjun', held: false });
  });

  it('only the same weekly time with no coach is settled with it', () => {
    const none = (id, over = {}) => klass({ id, coach: null, state: 'no_coach', ...over });
    const c = none('c1');
    const list = [c, none('c2', { day: '2026-12-29' }), none('c3', { slot: 's2' }), none('c4', { slot: null }), klass({ id: 'c5' }), none('c6', { state: 'closed_day' })];
    expect(sameSlot(list, c).map((o) => o.id)).toEqual(['c2']);
    expect(sameSlot(list, none('c9', { slot: null }))).toEqual([]);
    expect(sameSlot(list, klass())).toEqual([]);
    expect(sameSlotWords(c, sameSlot(list, c))).toEqual({ label: 'Also for 1 other Strength class at this time with no coach', days: '29 Dec' });
    expect(sameSlotWords(c, [1, 2, 3, 4].map((d) => none(`d${d}`, { day: `2026-12-0${d}` }))).days).toBe('1 Dec, 2 Dec, 3 Dec and 1 more');
  });

  it.each([
    ['coach', klass(), 'Meera Shah', 'Strength, Tue 22 Dec, 6:00 PM is now counted for Meera Shah.'],
    ['nobody', klass(), null, 'Strength, Tue 22 Dec, 6:00 PM is saved as taken without a coach.'],
    ['held', klass(), null, 'Strength, Tue 22 Dec, 6:00 PM is now counted for Arjun Mehta.'],
    ['held', klass({ coach: null }), null, 'Strength, Tue 22 Dec, 6:00 PM is saved as held.'],
    ['not_held', klass(), null, 'Strength, Tue 22 Dec, 6:00 PM is saved as not held, and not counted.'],
    ['unmarked', klass(), null, 'Strength, Tue 22 Dec, 6:00 PM: attendance is left unmarked.'],
  ])('%s is said where it was pressed', (by, c, name, said) => {
    expect(taughtDone(c, by, name, '12h')).toBe(said);
  });
});

describe("one person's classes and sessions", () => {
  it.each([
    [klass(), 'No bookings'],
    [klass({ attended: 13 }), '13 attendees'],
    [klass({ attended: 1, noShows: 2 }), '1 attendee'],
    [klass({ noShows: 2 }), 'No one attended'],
    [klass({ notMarked: 1 }), '1 person booked, attendance not marked'],
    [klass({ attended: 4, notMarked: 2 }), '4 attendees, 2 not marked'],
  ])('who attended is never guessed', (c, said) => {
    expect(attendedWords(c)).toBe(said);
  });

  it('a class that is not counted says why, and a cover whose it was', () => {
    expect(classTags(klass({ state: 'closed_day', closed: { note: 'Christmas Day' } })).map((t) => t.text)).toEqual(['Not counted: closed that day (Christmas Day)']);
    expect(classTags(klass({ state: 'closed_day', closed: { note: null } })).map((t) => t.text)).toEqual(['Not counted: closed that day']);
    expect(classTags(klass({ state: 'not_held' })).map((t) => t.text)).toEqual(['Not counted: did not take place']);
    expect(classTags(klass({ coveredFor: 'Meera Shah' })).map((t) => t.text)).toEqual(['Covered for Meera Shah']);
    expect(classTags(klass())).toEqual([]);
  });

  it('a session says who marked it, and when one of the member’s sessions was used', () => {
    const s = (over) => ({ status: 'attended', markedBy: 'Arjun Mehta', packCharged: false, usesLimit: false, ...over });
    expect(sessionNote(s())).toBe('Marked by Arjun Mehta');
    expect(sessionNote(s({ markedBy: null }))).toBe('');
    expect(sessionNote(s({ status: 'late_cancelled', markedBy: null, packCharged: true }))).toBe("One of the member's sessions was used");
    expect(sessionNote(s({ status: 'late_cancelled', markedBy: null }))).toBe('');
    speakAs('studio');
    expect(sessionNote(s({ status: 'late_cancelled', markedBy: null, packCharged: true }))).toBe("One of the client's sessions was used");
    speakAs('gym');
  });

  describe('the three buttons of one person', () => {
    const klass = (state = 'counted') => ({ state });
    const answer = (classes, sessions, totals) => ({ classes, sessions, totals: work(totals) });
    const shift = (minutes, approved) => ({ minutes, approved, clockedOutAt: 'x' });
    const hours = (...entries) => ({ recordsHours: true, days: entries.length === 0 ? [] : [{ minutes: entries.reduce((n, e) => n + e.minutes, 0), entries }] });
    const said = (w, h) => workPicks(w, h).map((p) => `${p.figure} | ${p.detail}${p.off ? ' | off' : ''}`);
    const none = answer([], [], {});
    it.each([
      ['nothing, and hours not recorded', none, null, ['– | Not recorded | off', '– | None on these dates | off', '– | None on these dates | off']],
      ['hours recorded and none worked', none, hours(), ['0 min | None on these dates', '– | None on these dates | off', '– | None on these dates | off']],
      ['hours nobody approved', none, hours(shift(540, false)), ['9 h | Not approved yet', '– | None on these dates | off', '– | None on these dates | off']],
      ['hours partly approved', none, hours(shift(480, true), shift(60, false)), ['9 h | 1 h not approved', '– | None on these dates | off', '– | None on these dates | off']],
      ['hours approved', none, hours(shift(480, true)), ['8 h | Approved', '– | None on these dates | off', '– | None on these dates | off']],
      ['classes with nobody marked', answer([klass(), klass()], [], { classes: 2 }), null, ['– | Not recorded | off', '2 | Taught', '– | None on these dates | off']],
      ['classes nobody came to', answer([klass()], [], { classes: 1, attendees: 0 }), null, ['– | Not recorded | off', '1 | 0 attendees', '– | None on these dates | off']],
      ['one class, and it is not counted', answer([klass('closed_day')], [], {}), null, ['– | Not recorded | off', '0 | 1 not counted', '– | None on these dates | off']],
      ['sessions, all attended', answer([], [1, 2], { sessions: 2 }), null, ['– | Not recorded | off', '– | None on these dates | off', '2 sessions | Attended']],
      ['one missed and one not marked', answer([], [1, 2, 3], { sessions: 1, lateCancels: 1, notMarked: 1 }), null, ['– | Not recorded | off', '– | None on these dates | off', '1 session | 1 missed by the member · 1 not marked']],
      ['only missed ones', answer([], [1, 2], { noShows: 1, lateCancels: 1 }), null, ['– | Not recorded | off', '– | None on these dates | off', '0 sessions | 2 missed by members']],
    ])('%s', (_name, w, h, want) => expect(said(w, h)).toEqual(want));

    it('what could not be read is never said to be none', () => {
      const lost = (picks) => picks.map((p) => [p.detail, p.off, p.lost === true]);
      expect(lost(workPicks(null, hours(shift(480, true))))).toEqual([['Approved', false, false], ['Could not be loaded', true, true], ['Could not be loaded', true, true]]);
      expect(lost(workPicks(answer([klass()], [], { classes: 1 }), null, true))).toEqual([['Could not be loaded', true, true], ['Taught', false, false], ['None on these dates', true, false]]);
    });

    it('opens on the one asked for, else the first with something in it, and never on one with nothing to open', () => {
      const both = workPicks(answer([klass()], [], { classes: 1 }), hours());
      expect(pickOn(null, both)).toBe('classes');
      expect(pickOn('hours', both)).toBe('hours');
      expect(pickOn('sessions', both)).toBe('classes');
      expect(pickOn(null, workPicks(answer([klass()], [], { classes: 1 }), hours(shift(60, true))))).toBe('hours');
      expect(pickOn(null, workPicks(none, hours()))).toBe('hours');
      expect(pickOn(null, workPicks(none, null))).toBeNull();
      expect(pickOn(null, [])).toBeNull();
    });
  });

  it('how a session went is said of the member, in the business’s own word', () => {
    const tags = () => ['attended', 'no_show', 'late_cancelled', 'booked'].map((status) => sessionTag({ status }).text);
    expect(tags()).toEqual(['Member attended', 'Member no-show', 'Member cancelled late', 'Not marked']);
    speakAs('studio');
    expect(tags()).toEqual(['Client attended', 'Client no-show', 'Client cancelled late', 'Not marked']);
    expect(missedWords(work({ noShows: 1 }))).toBe('1 missed by the client');
    speakAs('gym');
  });

  it('their hours are a dash where nobody records them, and what waits is the finished shifts not approved', () => {
    expect(hoursOf(null)).toEqual({ minutes: null, waiting: 0 });
    expect(hoursOf({ recordsHours: false, days: [] })).toEqual({ minutes: null, waiting: 0 });
    const shift = (minutes, approved, clockedOutAt = 'x') => ({ minutes, approved, clockedOutAt });
    expect(hoursOf({ recordsHours: true, days: [{ minutes: 540, entries: [shift(480, true), shift(60, false), shift(0, false, null)] }] })).toEqual({ minutes: 540, waiting: 60 });
  });
});
