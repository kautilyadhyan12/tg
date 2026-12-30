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
    // A lead's day is the business's own too: added at 21:49 on 18 November in Chicago, already the 19th here.
    expect(addedDay('2026-11-19T03:49:00.000Z', 'America/Chicago', new Date('2026-12-27T00:00:00.000Z'))).toBe('18 Nov');
    expect(addedDay('2026-11-19T03:49:00.000Z', 'America/Chicago', new Date('2026-11-19T04:00:00.000Z'))).toBe('Today');
    expect(addedDay('2026-11-19T03:49:00.000Z', 'America/Chicago', new Date('2026-11-19T07:00:00.000Z'))).toBe('Yesterday');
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
  // Any other way round `dayAndTime.js` starts with one of these, so a new file that uses one says here what for.
  const OWN_USE = {
    'businessTermsView.js': "the business's day, as a date to compare",
    'checkinDevicesView.js': "the business's day, as a date to compare",
    'consoleView.js': "the computer's time zone, offered when a business is created",
    'hoursView.js': "the business's day and minute, to compare",
    'liveNews.js': "seconds until the business's midnight",
    'memberListPeople.js': "the business's day, as a date to compare",
    'overviewView.js': "Overview's heading, with its weekday",
    'datePickView.js': "a calendar's month and year",
    'timeZoneWords.js': "a time zone's name",
  };
  it('or by a formatter of its own, but in the files that use one for something else', () => {
    const found = files.filter((f) => /\bDateTimeFormat\b|\.toLocale(Date|Time)String\(/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '')));
    expect(found.map((f) => f.split(/[\\/]/).at(-1)).sort()).toEqual(Object.keys(OWN_USE).sort());
  });
  it('or on a clock of its own', () => {
    const found = files.filter((f) => /hour12: true|DateTimeFormat\(`en-|DateTimeFormat\('en-US', \{[^}]*hour/.test(readFileSync(f, 'utf8')));
    expect(found).toEqual([]);
  });
});

describe('every console page says whose clock a day or a time is on', () => {
  // A helper given no time zone reads the computer's own. Five of them once took the zone and most of their callers left it out:
  // two pages then gave two days for the same joining (round one, H3). Each helper is named with the place its zone is given.
  const ZONE_AT = {
    dayOf: 1, timeOf: 1, wallClock: 1, formatJoinedAt: 1, noteDay: 1, whenWords: 1, sentWhen: 1, sentTime: 1, paymentsDay: 1, dayAt: 1, byLine: 1,
    visitTimeLabel: 1, visitText: 1, updatedText: 1, nextStep: 1, appPayingNotice: 1, feeAppPayingNotice: 1, appBuyingNotice: 1, sentAgainNotice: 1,
    addedDay: 1, addedWords: 1, followUpState: 1, enquiryLines: 1, pastSince: 1, trialEndDateLabel: 1,
    shortWhen: 2, goneWords: 2, appView: 2, invitationView: 2, pastWords: 2, staffInviteView: 2, postedText: 2,
    rowWords: 3, inviteWhyNot: 3, leadLine: 3, memberLine: 4,
  };
  /** Where a time's 12 or 24 hours is given: left out, a business that chose 12 hours reads 24. */
  const CLOCK_AT = {
    timeOf: 2, visitTimeLabel: 2, visitText: 2, updatedText: 2, nextStep: 2, appPayingNotice: 2, feeAppPayingNotice: 2, appBuyingNotice: 2,
    sentWhen: 2, sentTime: 2, postedText: 3,
  };
  /** Read on the reader's own clock, and why. */
  const READERS_OWN = [
    [/(billingView\.js|PlanChoiceDialog\.jsx)$/, /^(dayOf|timeOf|trialEndDateLabel)$/, 'the plan the business pays KWAZO for: its dates and deadlines, for whoever pays'],
    [/staffView\.js$/, /^formatJoinedAt$/, 'when that plan stops'],
    [/StaffInvitations\.jsx$/, /^formatJoinedAt$/, 'an invitation as the invited person reads it, before the business is open to them'],
  ];
  const HERE = ['src/pages/console', 'src/components/console'];
  const files = HERE.flatMap((dir) => readdirSync(dir).filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f)).map((f) => join(dir, f)));

  /** What each call of a helper is given: [name, its arguments, the line]. A definition is not a call. */
  function calls(source) {
    const text = source.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/.*$/gm, '$1');
    const found = [];
    for (const m of text.matchAll(new RegExp(`(?<![.\\w$])(${Object.keys(ZONE_AT).join('|')})\\(`, 'g'))) {
      if (/function\s+$/.test(text.slice(0, m.index))) continue;
      const args = [''];
      let deep = 1;
      let quote = null;
      for (let i = m.index + m[0].length; i < text.length && deep > 0; i += 1) {
        const c = text[i];
        if (quote !== null) {
          if (c === quote && text[i - 1] !== '\\') quote = null;
        } else if (/['"`]/.test(c)) quote = c;
        else if (/[([{]/.test(c)) deep += 1;
        else if (/[)\]}]/.test(c)) deep -= 1;
        if (deep === 0) break;
        if (c === ',' && deep === 1 && quote === null) args.push('');
        else args[args.length - 1] += c;
      }
      found.push([m[1], args.map((a) => a.trim()), text.slice(0, m.index).split('\n').length]);
    }
    return found;
  }
  const without = (at, source, name) => {
    // A card inside Updates or a person's page gets its `postedText` with the business already in it.
    const bound = /const postedText = usePostedText\(\)/.test(source);
    return calls(source).filter(([helper, args]) => at[helper] !== undefined && !(helper === 'postedText' && bound) && /^(undefined|null|)$/.test(args[at[helper]] ?? '') && !READERS_OWN.some(([file, one]) => file.test(name) && one.test(helper)));
  };

  it('finds a call with no zone, however it is written', () => {
    const at = (source) => without(ZONE_AT, source, 'x.jsx').map(([helper]) => helper);
    expect(at("a(formatJoinedAt(m.joinedAt)); b(formatJoinedAt(m.joinedAt, gym?.timezone));")).toEqual(['formatJoinedAt']);
    expect(at("rowWords(entry, today(), words.person)")).toEqual(['rowWords']);
    expect(at("rowWords(entry, f(1, 2), 'a, b', gym?.timezone)")).toEqual([]);
    expect(at('noteDay(iso, undefined)')).toEqual(['noteDay']);
    expect(at("// noteDay(iso)\nfunction noteDay(iso) {}\n/* noteDay(iso) */")).toEqual([]);
    expect(at('const postedText = usePostedText(); postedText(p.at)')).toEqual([]);
    expect(without(CLOCK_AT, 'appPayingNotice(m, gym?.timezone ?? null)', 'x.jsx')).toHaveLength(1);
    expect(without(CLOCK_AT, 'appPayingNotice(m, gym?.timezone ?? null, clockFormat)', 'x.jsx')).toEqual([]);
  });

  it('on every page and in every box', () => {
    const all = files.flatMap((f) => calls(readFileSync(f, 'utf8')));
    expect(all.length).toBeGreaterThan(80);
    for (const at of [ZONE_AT, CLOCK_AT]) expect(files.flatMap((f) => without(at, readFileSync(f, 'utf8'), f).map(([helper, args, line]) => `${f}:${line} ${helper}(${args.join(', ')})`))).toEqual([]);
  });
});
