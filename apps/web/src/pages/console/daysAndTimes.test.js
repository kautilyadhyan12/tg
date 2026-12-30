// ONE WAY TO WRITE A DAY AND A TIME ON EVERY CONSOLE PAGE (ROADMAP 33f-i). The worst this could do: show somebody the wrong time
// or day for a class. So each row is an instant written by hand as the business's own wall clock shows it, at midnight, noon and
// late evening, in time zones either side of this test's own (Asia/Kolkata, `vitest.config.js`), and every page must say it.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { visitTimeLabel } from '../../components/gym/attendanceView';
import { eventWhen } from '../../components/gym/eventsView';
import { updatedText, visitText } from '../../components/gym/leaderboardView';
import { postedText } from '../../components/gym/postsView';
import { dayAt } from './atRiskView';
import { planEndingText, trialEndDateLabel } from './billingView';
import { momentLabel } from './checkinDevicesView';
import { sessionName, timeRange as classRange } from './classesView';
import { formatJoinedAt } from './consoleView';
import { nextStep } from './failedPaymentsView';
import { clockLabel } from './hoursView';
import { removeVisitBox } from './leaderboardStaffView';
import { addedDay } from './leadsView';
import { byLine } from './mealPlansView';
import { appBuyingNotice, appPayingNotice, feeAppPayingNotice } from './memberBillsView';
import { noteDay, sentTime, sentWhen, whenWords } from './memberListPeople';
import { dayWords } from './memberListView';
import { paymentsDay } from './paymentsView';
import { timeRange as sessionRange } from './personalTrainingView';

/** [zone, the instant, its day there, its time there on a 24-hour clock, on a 12-hour clock] */
const INSTANTS = [
  ['Asia/Kolkata', '2026-12-26T18:30:00.000Z', '27 Dec 2026', '00:00', '12:00 AM'],
  ['Asia/Kolkata', '2026-12-27T06:30:00.000Z', '27 Dec 2026', '12:00', '12:00 PM'],
  ['Asia/Kolkata', '2026-12-27T18:25:00.000Z', '27 Dec 2026', '23:55', '11:55 PM'],
  ['America/New_York', '2026-12-27T05:00:00.000Z', '27 Dec 2026', '00:00', '12:00 AM'],
  ['America/New_York', '2026-12-27T17:00:00.000Z', '27 Dec 2026', '12:00', '12:00 PM'],
  ['America/New_York', '2026-12-28T04:55:00.000Z', '27 Dec 2026', '23:55', '11:55 PM'],
  // Summer time, an hour nearer.
  ['America/New_York', '2026-07-15T03:55:00.000Z', '14 Jul 2026', '23:55', '11:55 PM'],
  ['Pacific/Auckland', '2026-12-26T11:00:00.000Z', '27 Dec 2026', '00:00', '12:00 AM'],
  ['Pacific/Auckland', '2026-12-26T23:00:00.000Z', '27 Dec 2026', '12:00', '12:00 PM'],
  ['Pacific/Auckland', '2026-12-27T10:55:00.000Z', '27 Dec 2026', '23:55', '11:55 PM'],
  ['Europe/London', '2026-09-02T23:00:00.000Z', '3 Sep 2026', '00:00', '12:00 AM'],
  ['Europe/London', '2026-09-03T11:00:00.000Z', '3 Sep 2026', '12:00', '12:00 PM'],
  ['Europe/London', '2026-09-03T22:55:00.000Z', '3 Sep 2026', '23:55', '11:55 PM'],
  // The day before the new year here, the new year itself in London.
  ['America/New_York', '2027-01-01T02:05:00.000Z', '31 Dec 2026', '21:05', '9:05 PM'],
];

/** Ten days on, so no page says "today" for the row's day. */
const later = (iso) => new Date(Date.parse(iso) + 10 * 86_400_000);
const noYear = (day) => day.replace(/ \d{4}$/, '');
const PAYING = { id: 'p1', payerName: 'Asha' };

/** Every console page that writes a time: what it says of an instant, in the zone and on the clock given. */
const TIMES = {
  'Attendance, a check-in': (iso, zone, clock) => visitTimeLabel(iso, zone, clock),
  'Settings, a check-in device': (iso, zone, clock) => momentLabel(iso, { timezone: zone, clockFormat: clock }, new Date(iso)),
  'Leaderboard, a visit': (iso, zone, clock) => visitText({ at: iso, how: 'desk', by: null }, zone, clock).split(' · ')[0],
  'Leaderboard, when it was updated': (iso, zone, clock) => updatedText(iso, zone, clock).replace('Updated ', ''),
  'Updates, a post': (iso, zone, clock) => postedText(iso, new Date(iso), zone, clock).split(', ')[1],
  'Members, a sent message': (iso, zone, clock) => sentTime(iso, zone, clock),
  'A bill being paid in the app': (iso, zone, clock) => /closes at (.+) if/.exec(appPayingNotice({ billing: { appPayment: { ...PAYING, closesAt: iso } } }, zone, clock).line)[1],
  'A fee being paid in the app': (iso, zone, clock) => /closes at (.+) if/.exec(feeAppPayingNotice({ appPayment: { ...PAYING, closesAt: iso } }, zone, clock).line)[1],
  'A membership being bought in the app': (iso, zone, clock) => /closes at (.+) if/.exec(appBuyingNotice({ appBuying: { ...PAYING, typeName: 'Gold', closesAt: iso } }, zone, clock).line)[1],
};

/** And every one that writes an instant's day: the whole date, with its year. */
const DAYS = {
  'Staff, since when': (iso, zone) => formatJoinedAt(iso, zone),
  'A note, a waiver, a sent message': (iso, zone) => noteDay(iso, zone),
  'A person, in the app since': (iso, zone) => whenWords(iso, zone),
  'Settings, Square connected': (iso, zone) => paymentsDay(iso, zone),
};

describe('a time on the console', () => {
  for (const [page, says] of Object.entries(TIMES)) {
    it(`is the business's own, on the clock it chose: ${page}`, () => {
      for (const [zone, iso, , on24, on12] of INSTANTS) {
        expect(says(iso, zone, '24h'), `${zone} ${iso}`).toBe(on24);
        expect(says(iso, zone, '12h'), `${zone} ${iso}`).toBe(on12);
      }
    });
  }

  it('says the day with the time where the day is another one', () => {
    for (const [zone, iso, day, on24, on12] of INSTANTS) {
      const wait = (clock) => nextStep({ retry: { kind: 'wait', from: iso }, declined: {} }, zone, clock);
      expect(wait('24h'), iso).toContain(`from ${on24} on ${noYear(day)} (`);
      expect(wait('12h'), iso).toContain(`from ${on12} on ${noYear(day)} (`);
      expect(sentWhen(iso, zone, '24h'), iso).toBe(`${day}, ${on24}`);
      const box = (clock) => removeVisitBox('Asha', { at: iso, how: 'desk', by: null }, { day: '2026-12-27', visits: [1] }, { period: 'week', value: 3, timezone: zone }, clock).changes[0];
      expect(box('24h'), iso).toContain(`the ${on24} visit on`);
      expect(box('12h'), iso).toContain(`the ${on12} visit on`);
    }
  });

  it("is a class's own time, never moved, at midnight, noon and late evening", () => {
    const WALL = [
      [0, '00:00', '12:00 AM'],
      [5, '00:05', '12:05 AM'],
      [720, '12:00', '12:00 PM'],
      [725, '12:05', '12:05 PM'],
      [1080, '18:00', '6:00 PM'],
      [1435, '23:55', '11:55 PM'],
    ];
    for (const [minute, on24, on12] of WALL) {
      for (const [clock, text] of [['24h', on24], ['12h', on12]]) {
        expect(clockLabel(minute, clock)).toBe(text);
        expect(classRange(minute, 0, clock)).toBe(text);
        expect(sessionRange(minute, minute, clock)).toBe(`${text} – ${text}`);
        expect(sessionName({ name: 'Spin', localDate: '2026-12-27', startMinute: minute }, clock)).toBe(`Spin on Sun 27 Dec 2026 at ${text}`);
        const event = { startsOn: '2026-12-27', endsOn: '2026-12-27', startMinute: minute, endMinute: minute };
        expect(eventWhen(event, '2026-12-01', clock)).toBe(`Sun 27 Dec · ${text} – ${text}`);
      }
    }
  });

  it("is in the plan's own lines too, on the clock the business chose", () => {
    const org = (clockFormat) => ({
      clockFormat,
      timezone: 'Asia/Kolkata',
      privileges: ['billing.manage'],
      subscription: { status: 'active', paidThrough: 'razorpay', cancelAtPeriodEnd: true, currentPeriodEnd: '2027-01-20T00:00:00.000Z', keepUntil: '2026-12-27T18:25:00.000Z' },
    });
    const now = Date.parse('2026-12-20T00:00:00.000Z');
    expect(planEndingText(org('24h'), now)).toBe('This plan is set to end. You can keep it until 27 Dec, 23:55.');
    expect(planEndingText(org('12h'), now)).toBe('This plan is set to end. You can keep it until 27 Dec, 11:55 PM.');
  });
});

describe('a day on the console', () => {
  for (const [page, says] of Object.entries(DAYS)) {
    it(`is written day first, as "3 Sep 2026", in the business's own time zone: ${page}`, () => {
      for (const [zone, iso, day] of INSTANTS) expect(says(iso, zone), `${zone} ${iso}`).toBe(day);
    });
  }

  it('leaves the year out only where the page does, and never moves the day', () => {
    for (const [zone, iso, day] of INSTANTS) {
      expect(trialEndDateLabel(iso, zone), iso).toBe(noYear(day));
      expect(dayAt(iso, zone), iso).toBe(noYear(day));
      expect(byLine({ writtenBy: null, changedBy: null, createdAt: iso, updatedAt: iso }, zone), iso).toBe(`Made ${noYear(day)}`);
      expect(postedText(iso, new Date(iso), zone, '24h').split(', ')[0], iso).toBe(noYear(day));
      expect(momentLabel(iso, { timezone: zone, clockFormat: '24h' }, later(iso)).split(', ')[0].replace(/ \d{4}$/, ''), iso).toBe(noYear(day));
    }
    // A lead's day is the reader's own, this test's: Asia/Kolkata.
    expect(addedDay('2026-09-02T18:30:00.000Z', new Date('2026-12-27T00:00:00.000Z'))).toBe('3 Sep');
  });

  it('is the same for a calendar day the server sends', () => {
    expect(dayWords('2027-01-03')).toBe('3 Jan 2027');
    expect(dayWords('2026-09-30')).toBe('30 Sep 2026');
  });
});

describe('no console file writes a day or a time of its own', () => {
  // A browser set to American English wrote "Dec 27, 2026" on Staff and Overview beside "27 Dec 2026" everywhere else.
  const HERE = ['src/pages/console', 'src/components/console'];
  const files = HERE.flatMap((dir) => readdirSync(dir).filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f)).map((f) => join(dir, f)));
  it('in the reader’s browser language', () => {
    expect(files.length).toBeGreaterThan(200);
    const found = files.filter((f) => /toLocale(Date|Time)?String\(\s*undefined|DateTimeFormat\(\s*(undefined|\[\]|\))/.test(readFileSync(f, 'utf8').replace(/DateTimeFormat\(\)\.resolvedOptions/g, '')));
    expect(found).toEqual([]);
  });
  it('or on a clock of its own', () => {
    const found = files.filter((f) => /hour12: true|DateTimeFormat\(`en-|DateTimeFormat\('en-US', \{[^}]*hour/.test(readFileSync(f, 'utf8')));
    expect(found).toEqual([]);
  });
});
