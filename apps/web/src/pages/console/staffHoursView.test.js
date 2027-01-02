import { describe, expect, it } from 'vitest';
import { ROLE_PRIVILEGES } from '@app/shared';
import { dayWords, entryWords, finishDays, openStateNow, openWords, ownHoursTo, periodAsked, rowRole, seesHoursPage, spanWords, weeksWorked } from './staffHoursView';
import { consoleMenu } from './consoleMenu';

const KOLKATA = { timezone: 'Asia/Kolkata', clockFormat: '12h' };
const asked = (text) => periodAsked(new URLSearchParams(text));

describe('who has Hours and pay in their menu', () => {
  const inMenu = (privileges, own) => consoleMenu('iron-house', privileges, 'gym', own).pages.some((p) => p.key === 'hours');

  it.each([
    ['the owner, with no hours of their own', ROLE_PRIVILEGES.owner, null, true],
    ['a trainer who clocks in', ROLE_PRIVILEGES.trainer, 'clocks', true],
    ['a trainer whose hours are kept from before', ROLE_PRIVILEGES.trainer, 'kept', true],
    ['a trainer who never recorded hours', ROLE_PRIVILEGES.trainer, null, false],
    ['a manager who never recorded hours', ROLE_PRIVILEGES.manager, null, false],
    ['a manager, on an answer from before the field', ROLE_PRIVILEGES.manager, undefined, false],
  ])('%s', (_, privileges, own, sees) => {
    expect(seesHoursPage(privileges, own)).toBe(sees);
    expect(inMenu(privileges, own)).toBe(sees);
  });

  it('Your hours opens the page on the owner themselves, and the page alone for anybody else', () => {
    const org = { slug: 'iron-house', staffRole: 'owner', privileges: ROLE_PRIVILEGES.owner };
    expect(ownHoursTo(org, 'u-1')).toBe('/console/iron-house/hours?person=u-1');
    expect(ownHoursTo({ ...org, staffRole: 'trainer', privileges: ROLE_PRIVILEGES.trainer }, 'u-1')).toBe('/console/iron-house/hours');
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
