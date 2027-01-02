import { describe, expect, it } from 'vitest';
import { ROLE_PRIVILEGES } from '@app/shared';
import {
  OTHER_REASON,
  approvalOf,
  approveLists,
  canSeeAllHours,
  changeWords,
  changesShown,
  correctedWords,
  dayWords,
  daysPicked,
  entryTags,
  entryWords,
  finishDays,
  finishOf,
  leftWords,
  namesShown,
  openStateNow,
  openWords,
  onOwnHours,
  ownHoursTo,
  periodAsked,
  removedWords,
  rowRole,
  seesHoursPage,
  spanWords,
  saveNeeds,
  timesDraft,
  wallOf,
  weeksWorked,
} from './staffHoursView';
import { consoleMenu } from './consoleMenu';

const KOLKATA = { timezone: 'Asia/Kolkata', clockFormat: '12h' };
const asked = (text) => periodAsked(new URLSearchParams(text));

describe('who has Staff hours in their menu', () => {
  const page = (privileges, own, work) => consoleMenu('iron-house', privileges, 'gym', own, work).pages.find((p) => p.key === 'hours');
  const inMenu = (privileges, own) => page(privileges, own) !== undefined;

  it('a coach who never clocks in has a page of their own, and it is called theirs', () => {
    expect(page(ROLE_PRIVILEGES.trainer, null, true)?.label).toBe('Your hours and classes');
    expect(page(ROLE_PRIVILEGES.trainer, null, false)).toBeUndefined();
    expect(page(ROLE_PRIVILEGES.trainer, 'clocks')?.label).toBe('Your hours');
    expect(page(ROLE_PRIVILEGES.owner, null, true)?.label).toBe('Staff hours');
  });

  it.each([
    ['the owner, with no hours of their own', ROLE_PRIVILEGES.owner, null, true],
    ['a trainer who clocks in', ROLE_PRIVILEGES.trainer, 'clocks', true],
    ['a trainer whose hours are kept from before', ROLE_PRIVILEGES.trainer, 'kept', true],
    ['a trainer who never recorded hours', ROLE_PRIVILEGES.trainer, null, false],
    ['a manager who never recorded hours', ROLE_PRIVILEGES.manager, null, false],
    ['a manager the owner lets manage staff hours', [...ROLE_PRIVILEGES.manager, 'hours.manage'], null, true],
    ['a trainer the owner lets manage staff hours', [...ROLE_PRIVILEGES.trainer, 'hours.manage'], null, true],
    ['a manager, on an answer from before the field', ROLE_PRIVILEGES.manager, undefined, false],
  ])('%s', (_, privileges, own, sees) => {
    expect(seesHoursPage(privileges, own)).toBe(sees);
    expect(inMenu(privileges, own)).toBe(sees);
  });

  it('the clock has no button to the page its person is already on', () => {
    const row = (role) => ({ slug: 'iron-house', staffRole: role });
    expect(onOwnHours(row('trainer'), '/console/iron-house/hours')).toBe(true);
    expect(onOwnHours(row('trainer'), '/console/iron-house')).toBe(false);
    // The owner's is everybody's: the button opens their own over it.
    expect(onOwnHours(row('owner'), '/console/iron-house/hours')).toBe(false);
  });

  it('Your hours opens the page on the owner themselves, and the page alone for anybody else', () => {
    const org = { slug: 'iron-house', staffRole: 'owner', privileges: ROLE_PRIVILEGES.owner };
    expect(ownHoursTo(org, 'u-1')).toBe('/console/iron-house/hours?person=u-1&show=hours');
    expect(ownHoursTo({ ...org, staffRole: 'trainer', privileges: ROLE_PRIVILEGES.trainer }, 'u-1')).toBe('/console/iron-house/hours?show=hours');
  });
});

describe('days in words', () => {
  it.each([
    ['2026-12-21', '2026-12-27', 'Mon 21 to Sun 27 Dec'],
    ['2026-12-28', '2027-01-03', 'Mon 28 Dec to Sun 3 Jan'],
    ['2026-12-23', '2026-12-23', 'Wed 23 Dec'],
    ['2026-12-01', '2027-12-31', 'Tue 1 Dec to Fri 31 Dec'],
  ])('%s to %s', (from, to, words) => expect(spanWords(from, to)).toBe(words));

  it('a day that is not one is no words', () => {
    for (const day of ['', null, '2026-13-40', '23/12/2026']) expect(dayWords(day)).toBe('');
  });
});

describe('the period in the address', () => {
  it('this week without one, or with one nobody offers', () => {
    expect(asked('')).toMatchObject({ when: 'this-week', query: { period: 'this-week' } });
    expect(asked('when=always')).toMatchObject({ when: 'this-week', query: { period: 'this-week' } });
    expect(asked('when=last-month')).toMatchObject({ when: 'last-month', query: { period: 'last-month' } });
  });

  it('two dates: asked for once both are in, in order, and 62 days at most', () => {
    expect(asked('when=dates')).toMatchObject({ query: null, problem: null });
    expect(asked('when=dates&from=2026-12-01')).toMatchObject({ from: '2026-12-01', query: null, problem: null });
    expect(asked('when=dates&from=2026-12-01&to=2026-12-31')).toMatchObject({ query: { from: '2026-12-01', to: '2026-12-31' }, problem: null });
    expect(asked('when=dates&from=2026-12-02&to=2026-12-01')).toMatchObject({ query: null, problem: 'The last day is before the first day.' });
    expect(asked('when=dates&from=2026-07-01&to=2026-08-31').query).not.toBeNull();
    expect(asked('when=dates&from=2026-07-01&to=2026-09-01')).toMatchObject({ query: null, problem: 'Choose 62 days or fewer.' });
    expect(asked('when=dates&from=2026-02-31&to=x')).toMatchObject({ query: null, problem: null });
    expect(asked('when=dates&from=0000-01-01&to=0000-01-02')).toMatchObject({ from: '', to: '', query: null, problem: null });
  });
});

describe('a day picked on one of the two calendars', () => {
  const TODAY = '2027-01-02';
  const MIN = '2024-01-02';
  const week = { from: '2026-12-21', to: '2026-12-27' };
  it.each([
    ['an earlier first day: the last stays', 'from', '2026-12-15', week, ['2026-12-15', '2026-12-27']],
    ['a later last day: the first stays', 'to', '2026-12-31', week, ['2026-12-21', '2026-12-31']],
    ['one day alone', 'to', '2026-12-21', week, ['2026-12-21', '2026-12-21']],
    ['a first day past the last: as many days from there', 'from', '2026-12-28', week, ['2026-12-28', '2027-01-02']],
    ['a last day before the first: as many days up to there', 'to', '2026-12-10', week, ['2026-12-04', '2026-12-10']],
    ['a first day months back: as many days from there, never a refusal', 'from', '2026-09-01', week, ['2026-09-01', '2026-09-07']],
    ['a last day months back', 'to', '2026-09-30', week, ['2026-09-24', '2026-09-30']],
    ['62 days are kept', 'from', '2026-10-27', week, ['2026-10-27', '2026-12-27']],
    ['63 days are not', 'from', '2026-10-26', week, ['2026-10-26', '2026-11-01']],
    ['a week that ends after today ends today once it is picked', 'from', '2026-12-29', { from: '2026-12-28', to: '2027-01-03' }, ['2026-12-29', '2027-01-02']],
    ['today itself', 'from', TODAY, week, [TODAY, TODAY]],
    ['never before the first day there is', 'to', '2024-01-04', week, [MIN, '2024-01-04']],
    ['the other end not picked yet stays empty', 'from', '2026-12-15', { from: '', to: '' }, ['2026-12-15', '']],
    ['the second end, with the first one in', 'to', '2026-12-20', { from: '2026-12-15', to: '' }, ['2026-12-15', '2026-12-20']],
    ['the second end, before the first one', 'to', '2026-12-10', { from: '2026-12-15', to: '' }, ['2026-12-10', '2026-12-10']],
    ['two days that came the wrong way round in an old link', 'from', '2026-12-28', { from: '2026-12-27', to: '2026-12-21' }, ['2026-12-28', '2026-12-28']],
  ])('%s', (_name, end, day, shown, [from, to]) => {
    const picked = daysPicked(end, day, shown, MIN, TODAY);
    expect(picked).toEqual({ from, to });
    // Whatever is picked can be read at once.
    if (from !== '' && to !== '') expect(asked(`when=dates&from=${from}&to=${to}`)).toMatchObject({ query: { from, to }, problem: null });
  });
});

describe('an open entry', () => {
  const open = { clockedInAt: '2026-12-23T03:32:00.000Z', workDay: '2026-12-23' };

  it('says since when, with its day once that is not today, or that the clock-out was missed', () => {
    expect(openWords(null, '2026-12-23', KOLKATA)).toBeNull();
    expect(openWords({ ...open, missed: false }, '2026-12-23', KOLKATA)).toEqual({ missed: false, text: 'Clocked in since 9:02 AM' });
    expect(openWords({ ...open, missed: false }, '2026-12-24', { ...KOLKATA, clockFormat: '24h' })).toEqual({ missed: false, text: 'Clocked in since 09:02 on Wed 23 Dec' });
    expect(openWords({ ...open, missed: true }, '2026-12-24', KOLKATA)).toEqual({ missed: true, text: 'No clock-out on Wed 23 Dec' });
  });

  it('a page left open asks by itself once the shift is long, and once it is too long', () => {
    const at = (iso) => openStateNow(open, 'Asia/Kolkata', new Date(iso));
    expect([at('2026-12-23T12:00:00Z'), at('2026-12-23T14:00:00Z'), at('2026-12-23T18:35:00Z')]).toEqual(['running', 'asks', 'missed']);
  });

  it('a finish is on the day they clocked in or the day after, never a day to come', () => {
    expect(finishDays('2026-12-23', '2026-12-23').map((d) => d.value)).toEqual(['2026-12-23']);
    expect(finishDays('2026-12-31', '2027-01-05')).toEqual([
      { value: '2026-12-31', label: 'Thu 31 Dec' },
      { value: '2027-01-01', label: 'Fri 1 Jan' },
    ]);
  });
});

it('an entry past midnight says the day it finished', () => {
  const entry = { id: 'e1', clockedInAt: '2026-12-23T16:30:00.000Z', clockedOutAt: '2026-12-23T20:30:00.000Z', addedLater: false, minutes: 240 };
  expect(entryWords(entry, '2026-12-23', null, KOLKATA)).toEqual({ times: '10:00 PM to 2:00 AM on Thu 24 Dec', hours: '4 h', counts: true });
  expect(entryWords({ ...entry, clockedOutAt: null, minutes: 0 }, '2026-12-23', { missed: true }, KOLKATA)).toEqual({ times: '10:00 PM', hours: 'No clock-out', counts: false });
});

it('weeks with no hours are left out, and one cut by the period totals only its own days', () => {
  const day = (d, minutes) => ({ day: d, minutes, entries: [{ id: d, clockedInAt: `${d}T03:30:00.000Z`, clockedOutAt: null, addedLater: false, minutes }] });
  const weeks = weeksWorked({ from: '2026-12-02', to: '2026-12-31', weekStart: 1, days: [day('2026-12-02', 60), day('2026-12-06', 30), day('2026-12-28', 90)] });
  expect(weeks.map((w) => [w.label, w.minutes, w.days.length])).toEqual([
    ['Wed 2 to Sun 6 Dec', 90, 2],
    ['Mon 28 to Thu 31 Dec', 90, 1],
  ]);
});

it('a row says their role, a co-owner, the role the business made, or that they left', () => {
  const who = { onStaff: true, role: 'trainer', roleName: null, coOwner: false };
  expect(rowRole(who, 'gym')).toBe('Trainer');
  expect(rowRole({ ...who, role: 'owner', coOwner: true }, 'gym')).toBe('Co-owner');
  expect(rowRole({ ...who, roleName: 'Front desk' }, 'gym')).toBe('Front desk');
  expect(rowRole({ ...who, onStaff: false, role: null }, 'gym')).toBe('No longer on staff');
});

describe("who is offered everybody's hours (32a-ii)", () => {
  it('THE WORST THING: only the tick opens them, never the role, nor the tick for managing staff alone', () => {
    for (const role of ['manager', 'trainer']) expect(canSeeAllHours(ROLE_PRIVILEGES[role]), role).toBe(false);
    expect(canSeeAllHours(ROLE_PRIVILEGES.owner.filter((p) => p !== 'hours.manage'))).toBe(false);
    for (const nothing of [null, undefined, [], 'hours.manage']) expect(canSeeAllHours(nothing)).toBe(false);
    expect(canSeeAllHours(['hours.manage'])).toBe(true);
  });
});

describe('who an approval takes (32a-ii)', () => {
  const row = (name, entries, over = {}) => ({ userId: name, name, minutes: [entries * 60], waiting: { entries, minutes: entries * 60, check: 0 }, own: false, ownerApproves: false, open: null, ...over });
  const open = (workDay, missed = true) => ({ open: { workDay, missed, clockedInAt: `${workDay}T03:30:00.000Z` } });
  const lists = (...people) => approveLists({ from: '2026-12-21', to: '2026-12-27', people });

  it('everybody with a finished shift that waits, and nobody else; the rest by name with the reason', () => {
    const { inIt, notIn } = lists(
      row('waits', 2),
      row('nothing', 0),
      row('both', 1, open('2026-12-25')),
      row('only open', 0, open('2026-12-27', false)),
      row('open before these days', 1, open('2026-12-20')),
      row('the manager', 3, { own: true, ownerApproves: true }),
      row('the manager with nothing', 0, { own: true, ownerApproves: true }),
      row('another who manages hours', 2, { ownerApproves: true }),
    );
    expect(inIt.map((p) => p.name)).toEqual(['waits', 'both', 'open before these days']);
    expect(notIn.map((p) => [p.name, p.why])).toEqual([
      ['both', 'No clock-out on Fri 25 Dec'],
      ['only open', 'Still clocked in on Sun 27 Dec'],
      ['the manager', 'An owner approves your own hours'],
      ['another who manages hours', 'An owner approves their hours'],
    ]);
  });

  it('who is left, in one line: a name for everybody but the reader, three at most and how many more', () => {
    const left = (n) => Array.from({ length: n }, (_, i) => ({ userId: String(i), name: `P${i}`, why: 'No clock-out on Fri 25 Dec' }));
    expect(leftWords([])).toBeNull();
    expect(leftWords([{ userId: 'a', name: 'Arjun Das', own: true, why: 'An owner approves your own hours' }, ...left(1)])).toBe('An owner approves your own hours. P0: No clock-out on Fri 25 Dec.');
    expect(leftWords(left(3))).not.toContain('more');
    expect(leftWords(left(5))).toMatch(/P2: No clock-out on Fri 25 Dec\. And 2 more in the list\.$/);
  });

  it('a long list of names is cut to a few, one left over is never counted, and all of them on asking', () => {
    const names = (n) => Array.from({ length: n }, (_, i) => i);
    expect([0, 4, 5, 6, 100].map((n) => [namesShown(names(n), false).shown.length, namesShown(names(n), false).more])).toEqual([[0, 0], [4, 0], [5, 0], [4, 2], [4, 96]]);
    expect(namesShown(names(100), true)).toMatchObject({ more: 0, shown: { length: 100 } });
  });

  it("a person's line: waiting beats approved, and nobody with no finished shift is called approved", () => {
    expect(approvalOf(row('a', 1)).text).toBe('Not approved yet');
    expect(approvalOf({ ...row('a', 0), minutes: [60] }).text).toBe('Approved');
    expect(approvalOf(row('a', 0))).toBeNull();
  });
});

describe('what a shift says of itself (32a-ii)', () => {
  const shift = { clockedInAt: '2026-12-22T03:30:00.000Z', clockedOutAt: '2026-12-22T11:30:00.000Z', addedLater: false, minutes: 480, approved: false, changes: [] };
  const tags = (over) => entryTags({ ...shift, ...over }).map((t) => t.text);
  it.each([
    ['an ordinary one', {}, ['Not approved yet']],
    ['an approved one', { approved: true, approvedBy: 'Nora Fields' }, ['Approved by Nora Fields']],
    ['an approved one, on an answer from before the name', { approved: true }, ['Approved']],
    ['one minute under ten hours', { minutes: 599 }, ['Not approved yet']],
    ['ten hours', { minutes: 600 }, ['Long shift', 'Not approved yet']],
    ['a finish added later', { addedLater: true }, ['Added later', 'Not approved yet']],
    ['long, added later and approved', { minutes: 700, addedLater: true, approved: true }, ['Long shift', 'Added later', 'Approved']],
    ['no clock-out', { clockedOutAt: null, minutes: 0 }, []],
  ])('%s', (_, over, want) => expect(tags(over)).toEqual(want));

  it('a correction: by whom, why, and the times before, with their day where it was another', () => {
    const by = { by: 'Arjun Das', at: '2026-12-28T04:00:00.000Z', reason: 'Wrong time' };
    expect(changeWords({ ...by, was: null }, '2026-12-22', KOLKATA)).toEqual({ what: 'Added by Arjun Das: “Wrong time”', was: null });
    const was = { clockedInAt: '2026-12-22T03:30:00.000Z', clockedOutAt: '2026-12-22T12:00:00.000Z' };
    expect(changeWords({ ...by, was }, '2026-12-22', KOLKATA).was).toBe('Before: 9:00 AM to 5:30 PM');
    expect(changeWords({ ...by, was }, '2026-12-23', KOLKATA).was).toBe('Before: Tue 22 Dec, 9:00 AM to 5:30 PM');
    expect(removedWords({ ...by, ...was, clockedOutAt: null }, '2026-12-22', KOLKATA)).toEqual({ times: '9:00 AM with no clock-out', what: 'Removed by Arjun Das: “Wrong time”' });
  });

  it('the corrections shown: all of a few; of more, the first and the last until all are asked for', () => {
    const list = (n) => Array.from({ length: n }, (_, i) => i);
    expect([0, 1, 3, 4, 40].map((n) => changesShown(list(n), false))).toEqual([[], [0], [0, 1, 2], [0, 3], [0, 39]]);
    expect(changesShown(list(40), true)).toHaveLength(40);
  });

  it('what is said after a correction is said on the day it is now on, or where it was when that is off the screen', () => {
    const page = { from: '2026-12-21', to: '2026-12-27' };
    expect(correctedWords('changed', '2026-12-23', '2026-12-22', page)).toEqual({ day: '2026-12-23', text: 'Saved.' });
    expect(correctedWords('changed', '2026-12-28', '2026-12-22', page)).toEqual({ day: '2026-12-22', text: 'Saved. It is on Mon 28 Dec, which is not in the days shown.' });
    expect(correctedWords('added', '2026-12-28', null, page).text).toBe('Hours added. They are on Mon 28 Dec, which is not in the days shown.');
    expect(correctedWords('removed', '2026-12-22', '2026-12-22', page)).toEqual({ day: '2026-12-22', text: 'Shift removed.' });
  });
});

describe('the form of one shift (32a-ii)', () => {
  const draft = (from, to, over = {}) => ({ day: '2026-12-31', from, to, reason: 'Wrong time', other: '', ...over });

  it("a finish before the start is the next day's, across a year's end; the same time is none", () => {
    expect(finishOf(draft('09:00', '17:30'))).toEqual({ day: '2026-12-31', time: '17:30' });
    expect(finishOf(draft('22:00', '02:00'))).toEqual({ day: '2027-01-01', time: '02:00' });
    expect(finishOf(draft('22:00', '00:00'))).toEqual({ day: '2027-01-01', time: '00:00' });
    for (const d of [draft('09:00', '09:00'), draft('', '09:00'), draft('09:00', ''), draft('09:00', '17:00', { day: '' })]) expect(finishOf(d)).toBeNull();
  });

  it('opens with the shift on the business\'s own clock, never the browser\'s', () => {
    expect(wallOf('2026-12-22T20:30:00.000Z', 'Asia/Kolkata')).toEqual({ day: '2026-12-23', time: '02:00' });
    expect(wallOf('2026-12-22T05:00:00.000Z', 'America/New_York')).toEqual({ day: '2026-12-22', time: '00:00' });
    const night = { clockedInAt: '2026-12-22T16:30:00.000Z', clockedOutAt: '2026-12-22T20:30:00.000Z' };
    const week = { from: '2026-12-21', to: '2026-12-27' };
    const first = timesDraft(night, 'Asia/Kolkata', 'change', week);
    expect(first).toEqual({ day: '2026-12-22', from: '22:00', to: '02:00', reason: '', other: '' });
    // Opened and read back, it is the shift it was.
    expect(finishOf(first)).toEqual(wallOf(night.clockedOutAt, 'Asia/Kolkata'));
    // A new shift's day: today while it is on the screen, and asked for on a week gone by.
    const fresh = (iso) => timesDraft(null, 'Asia/Kolkata', 'add', week, new Date(iso)).day;
    expect([fresh('2026-12-24T04:00:00Z'), fresh('2026-12-27T18:29:00Z'), fresh('2026-12-27T18:31:00Z')]).toEqual(['2026-12-24', '2026-12-27', '']);
  });

  const SAME = 'The finish time must be different from the start time.';
  const half = (from, to) => ({ from, to });
  it.each([
    ['both times, a change and a reason', draft('09:00', '18:00'), undefined, null],
    ['another day alone', draft('09:00', '17:30', { day: '2026-12-30' }), undefined, null],
    ['a typed reason', draft('09:00', '18:00', { reason: OTHER_REASON, other: 'Left early' }), undefined, null],
    ['no day', draft('09:00', '18:00', { day: '' }), undefined, 'Choose the day.'],
    ['no start', draft('', '18:00'), undefined, 'Pick the start time.'],
    ['no finish', draft('09:00', ''), undefined, 'Pick the finish time.'],
    ['a start with no hour', draft('', '18:00'), half('hour', null), 'Pick the hour for the start time.'],
    ['a finish with no minutes', draft('09:00', ''), half(null, 'minute'), 'Pick the minutes for the finish time.'],
    ['a finish with no AM or PM', draft('09:00', ''), half(null, 'meridiem'), 'Pick AM or PM for the finish time.'],
    ['both begun: the first first', draft('', ''), half('meridiem', 'minute'), 'Pick AM or PM for the start time.'],
    ['the same two times', draft('09:00', '09:00'), undefined, SAME],
    ['nothing changed', draft('09:00', '17:30'), undefined, 'Change the day or a time.'],
    ['no reason', draft('09:00', '18:00', { reason: '' }), undefined, 'Choose a reason.'],
    ['spaces for a reason', draft('09:00', '18:00', { reason: OTHER_REASON, other: '   ' }), undefined, 'Type the reason.'],
    ['a reason nobody would see', draft('09:00', '18:00', { reason: OTHER_REASON, other: '\u200b\u3164' }), undefined, 'Type the reason.'],
    ['a reason with hidden characters', draft('09:00', '18:00', { reason: OTHER_REASON, other: 'Left \u202eearly' }), undefined, 'The reason has hidden characters. Type it again instead of copying it.'],
  ])('says what Save waits for: %s', (_, now, begun, says) => {
    expect(saveNeeds(now, draft('09:00', '17:30', { reason: '' }), begun)).toBe(says);
  });
});
