import { describe, expect, it } from 'vitest';
import {
  allowanceWords,
  changeWords,
  confirmWords,
  costWords,
  dayTotalsWords,
  dayWords,
  doneWords,
  giveDoneWords,
  giveWords,
  minutesWords,
  monthCostWords,
  namesWords,
  openUntilWords,
  planWords,
  takeBackDoneWords,
  takeBackWords,
  todayIn,
  usedGroups,
  usedWords,
  zoneName,
  zoneWords,
} from './adminView';

const person = (name, over = {}) => ({
  id: `id-${name}`,
  name,
  email: `${name.toLowerCase()}@gmail.com`,
  own: null,
  giftUntil: null,
  gyms: [],
  mealScans: { window: 'month', limit: 3, yours: false },
  routePlans: { window: 'month', limit: 2, yours: false },
  ...over,
});

const NONE = { mealPhotosSaved: 0, packLabelsSaved: 0, mealsByHand: 0, runsSaved: 0, workoutsSaved: 0, bodyMeasurements: 0 };
const dayOf = (over = {}, used = {}) => ({ minutes: 10, mealScans: 0, routePlans: 0, costMicro: 0, ...over, used: { ...NONE, ...used } });

describe('what each person used on a day (14a-iii)', () => {
  it('names each feature they used, in the tabs\' order, and Nothing saved when there is none', () => {
    const cases = [
      [dayOf(), 'Nothing saved'],
      [dayOf({ minutes: null }), 'Nothing saved'],
      [dayOf({ costMicro: 900 }), 'Nothing saved'],
      [dayOf({ mealScans: 1 }), 'Food'],
      [dayOf({}, { mealPhotosSaved: 1 }), 'Food'],
      [dayOf({}, { packLabelsSaved: 1 }), 'Food'],
      [dayOf({}, { mealsByHand: 1 }), 'Food'],
      [dayOf({ routePlans: 1 }), 'Running'],
      [dayOf({}, { runsSaved: 2 }), 'Running'],
      [dayOf({}, { workoutsSaved: 1 }), 'Workout'],
      [dayOf({}, { bodyMeasurements: 1 }), 'Progress'],
      [dayOf({}, { bodyMeasurements: 1, runsSaved: 1 }), 'Running, Progress'],
      [dayOf({ mealScans: 2, routePlans: 1 }, { workoutsSaved: 1, bodyMeasurements: 1 }), 'Food, Running, Workout, Progress'],
    ];
    for (const [day, words] of cases) expect(usedWords(day)).toBe(words);
  });

  it('the box: each line its own count, a scan made apart from a meal saved from one', () => {
    const groups = usedGroups(dayOf({ mealScans: 3, routePlans: 4 }, { mealPhotosSaved: 2, packLabelsSaved: 5, mealsByHand: 6, runsSaved: 7, workoutsSaved: 8, bodyMeasurements: 9 }));
    expect(groups).toEqual([
      { feature: 'Food', lines: [['Meal scans', 3], ['Meals saved from a photo', 2], ['Pack labels saved', 5], ['Meals added by hand', 6]] },
      { feature: 'Running', lines: [['Runs saved', 7], ['Route plans', 4]] },
      { feature: 'Workout', lines: [['Workouts saved', 8]] },
      { feature: 'Progress', lines: [['Body measurements saved', 9]] },
    ]);
  });
});

describe('the admin page words', () => {
  it('says until when the page is open, and tomorrow when the 12 hours end on the next day', () => {
    expect(openUntilWords(new Date(2026, 10, 8, 22, 50).toISOString(), new Date(2026, 10, 8, 10, 50))).toBe('10:50 pm');
    expect(openUntilWords(new Date(2026, 10, 9, 5, 56).toISOString(), new Date(2026, 10, 8, 17, 56))).toBe('5:56 am tomorrow');
  });

  it('names the plan: how they pay, at which store and the day it renews or ends; free from Kd until a day; a business; or Free', () => {
    const pays = (over = {}) => ({ interval: 'month', from: 'google_play', status: 'active', renews: true, periodEnd: '2027-01-14T10:00:00.000Z', ...over });
    const cases = [
      [{}, 'Free'],
      [{ own: pays() }, 'Pro, paid monthly on Google Play, renews 14 Jan 2027'],
      [{ own: pays({ interval: 'year', from: 'app_store' }) }, 'Pro, paid yearly on the App Store, renews 14 Jan 2027'],
      [{ own: pays({ from: 'app_store', renews: false }) }, 'Pro, paid monthly on the App Store, ends 14 Jan 2027'],
      [{ own: pays({ status: 'past_due' }) }, 'Pro, paid monthly on Google Play, the last payment failed'],
      [{ own: pays({ from: 'elsewhere', periodEnd: null }) }, 'Pro, paid monthly outside the app stores'],
      [{ giftUntil: '2027-01-28T10:00:00.000Z' }, 'Pro, free from you until 28 Jan 2027'],
      [{ own: pays({ from: 'gift', renews: false }) }, 'Pro, free from you until 14 Jan 2027, given in RevenueCat'],
      [{ gyms: ['Asana Studio', 'Iron Gym'] }, 'Covered by Asana Studio, Iron Gym'],
      [{ own: pays(), giftUntil: '2027-01-28T10:00:00.000Z', gyms: ['Asana Studio'] }, 'Pro, paid monthly on Google Play, renews 14 Jan 2027 · Pro, free from you until 28 Jan 2027 · Covered by Asana Studio'],
    ];
    for (const [over, words] of cases) expect(planWords(person('Asha', over))).toBe(words);
  });

  it("the month's cost in dollars and cents", () => {
    expect([0, 1, 9999, 10000, 4123456, 1000000000].map(monthCostWords)).toEqual(['$0', 'Under $0.01', 'Under $0.01', '$0.01', '$4.12', '$1000.00']);
  });

  const NOW = new Date('2026-12-29T10:00:00.000Z').getTime();
  const PAYS = { interval: 'month', from: 'app_store', status: 'active', renews: true, periodEnd: '2027-01-14T10:00:00.000Z' };
  const said = (lines) => lines.map((l) => `${namesWords(l.people)}${l.after}`);

  it('before giving KWAZO Pro: each person with the day theirs ends, and who will not change and why', () => {
    const w = giveWords(
      [
        person('Maya'),
        person('Tom', { own: PAYS }),
        person('Leo'),
        person('Sara', { giftUntil: '2027-01-10T10:00:00.000Z' }),
        person('Ria', { gyms: ['Asana Studio'] }),
        person('Zed', { own: { ...PAYS, from: 'gift', renews: false } }),
      ],
      15,
      NOW,
    );
    expect(w.question).toBe('Give 4 people KWAZO Pro free for 15 days?');
    expect(said(w.lines)).toEqual(['Maya, Leo and Ria: until 13 Jan 2027.', 'Sara: until 25 Jan 2027, added to the days they already have.']);
    expect(said(w.stay)).toEqual(['Tom: already paying for KWAZO Pro.', 'Zed: given KWAZO Pro in RevenueCat already.']);
    expect(w.change.map((p) => p.name)).toEqual(['Maya', 'Leo', 'Sara', 'Ria']);
    expect(giveWords([person('Maya')], 1, NOW).question).toBe('Give 1 person KWAZO Pro free for 1 day?');
    expect(giveWords([person('Tom', { own: PAYS })], 30, NOW).change).toEqual([]);
  });

  it('after giving: who has it and until when, and who was left as they are', () => {
    const [maya, leo, tom] = [person('Maya'), person('Leo'), person('Tom')];
    const given = (p, until) => ({ id: p.id, until });
    expect(giveDoneWords({ given: [given(maya, '2027-01-13T10:00:00.000Z'), given(leo, '2027-01-13T10:00:01.000Z')], hadOwn: 0, notFound: 0 }, [maya, leo])).toBe('Maya and Leo now have KWAZO Pro free until 13 Jan 2027.');
    expect(giveDoneWords({ given: [given(maya, '2027-01-13T10:00:00.000Z'), given(leo, '2027-02-13T10:00:00.000Z')], hadOwn: 0, notFound: 0 }, [maya, leo])).toBe('Maya and Leo now have KWAZO Pro free.');
    // Tom bought it while the box was open: named only among those who got it when he did.
    expect(giveDoneWords({ given: [given(maya, '2027-01-13T10:00:00.000Z')], hadOwn: 1, notFound: 1 }, [maya, tom, leo])).toBe(
      'Maya now has KWAZO Pro free until 13 Jan 2027. 1 person already has KWAZO Pro of their own. 1 person could not be changed: the account was deleted.',
    );
    expect(giveDoneWords({ given: [], hadOwn: 2, notFound: 0 }, [maya, tom])).toBe('Nothing changed. 2 people already have KWAZO Pro of their own.');
  });

  it('before and after taking back: whose stops, and what stays', () => {
    const maya = person('Maya', { giftUntil: '2027-01-28T10:00:00.000Z' });
    const leo = person('Leo', { giftUntil: '2027-01-28T11:00:00.000Z', own: PAYS });
    const w = takeBackWords([maya, leo, person('Nia'), person('Zed', { own: { ...PAYS, from: 'gift', renews: false } })]);
    expect(w.question).toBe('Take back KWAZO Pro from 2 people?');
    expect(said(w.lines)).toEqual(['Maya and Leo: it would have ended on 28 Jan 2027.']);
    expect(w.will).toBe('It stops now. Anything they bought at a store stays.');
    expect(said(w.stay)).toEqual(['Nia: nothing free from you to take back.', 'Zed: given in RevenueCat, so take it back there.']);
    expect(takeBackDoneWords({ takenBack: 2, hadNone: 0, notFound: 0 }, [maya, leo])).toBe('KWAZO Pro free from you has stopped for Maya and Leo.');
    expect(takeBackDoneWords({ takenBack: 1, hadNone: 1, notFound: 0 }, [maya, leo])).toBe('KWAZO Pro free from you has stopped for 1 person. For 1 person it had ended already.');
    expect(takeBackDoneWords({ takenBack: 0, hadNone: 1, notFound: 0 }, [maya])).toBe('Nothing changed. For 1 person it had ended already.');
  });

  it('What you did: each change in one sentence; a deleted account or business is said', () => {
    const base = { id: '1', at: '2026-12-29T10:00:00.000Z' };
    const maya = { name: 'Maya Patel', email: 'maya@gmail.com' };
    const until = '2027-01-28T10:00:00.000Z';
    const cases = [
      [{ kind: 'limit', person: maya, feature: 'meal_scan', perDay: 15 }, 'Set meal scans to 15 a day for Maya Patel'],
      [{ kind: 'limit', person: maya, feature: 'route_gen', perDay: null }, "Put Maya Patel back on their plan's route plans"],
      [{ kind: 'pro_given', person: maya, days: 30, until }, 'Gave Maya Patel KWAZO Pro free for 30 days, until 28 Jan 2027'],
      [{ kind: 'pro_given', person: null, days: 1, until }, 'Gave a deleted account KWAZO Pro free for 1 day, until 28 Jan 2027'],
      [{ kind: 'pro_taken_back', person: maya, until }, 'Took back KWAZO Pro from Maya Patel; it would have ended on 28 Jan 2027'],
      [{ kind: 'website_taken_down', business: 'Iron House' }, 'Took down the website of Iron House'],
      [{ kind: 'website_put_back', business: 'Iron House' }, 'Put the website of Iron House back online'],
      [{ kind: 'report_done', business: null }, 'Marked a report about the website of a deleted business as done'],
    ];
    for (const [change, words] of cases) expect(changeWords({ ...base, ...change })).toBe(words);
  });

  it('says what they get and whether it is your number', () => {
    expect(allowanceWords({ window: 'month', limit: 3, yours: false })).toBe('3 a month');
    expect(allowanceWords({ window: 'day', limit: 15, yours: true })).toBe('15 a day · set by you');
    expect(allowanceWords({ window: 'day', limit: 0, yours: true })).toBe('0 a day · set by you');
    // A member of a business on its free trial (4a-i): the trial's whole, never "a trial".
    expect(allowanceWords({ window: 'trial', limit: 5, yours: false })).toBe('5 in a free trial');
  });

  it('names a few people, then how many more', () => {
    expect(namesWords([person('Asha')])).toBe('Asha');
    expect(namesWords([person('Asha'), person('Ben')])).toBe('Asha and Ben');
    expect(namesWords(['A', 'B', 'C', 'D', 'E'].map((n) => person(n)))).toBe('A, B, C, D and E');
    expect(namesWords(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => person(n)))).toBe('A, B, C, D, E and 2 more');
    expect(namesWords(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => person(n)), true)).toBe('A, B, C, D, E, F and G');
    expect(namesWords([{ id: 'x', name: '', email: 'x@gmail.com' }])).toBe('x@gmail.com');
  });

  it('before setting: who changes and who already has that number', () => {
    const asha = person('Asha');
    const ben = person('Ben', { mealScans: { window: 'day', limit: 15, yours: true } });
    const chen = person('Chen', { mealScans: { window: 'day', limit: 15, yours: false } });
    const w = confirmWords([asha, ben, chen], 'meal_scan', 15);
    expect(w.change.map((p) => p.name)).toEqual(['Asha', 'Chen']);
    expect(w.question).toBe('Give 2 people 15 meal scans a day?');
    expect(w.changeLine).toBe('Asha and Chen');
    expect(w.stayLine).toBe('No change for Ben: already 15 a day.');
  });

  it('before taking back: only those on your number change', () => {
    const asha = person('Asha', { routePlans: { window: 'day', limit: 5, yours: true } });
    const ben = person('Ben');
    const w = confirmWords([asha, ben], 'route_gen', null);
    expect(w.question).toBe("Put 1 person back on their plan's route plans?");
    expect(w.stayLine).toBe("No change for Ben: already on their plan's route plans.");
  });

  it('after: what happened, in one place', () => {
    expect(doneWords({ changed: 2, unchanged: 1, notFound: 0 }, 'meal_scan', 15)).toBe('2 people now have 15 meal scans a day. 1 person already had it.');
    expect(doneWords({ changed: 1, unchanged: 0, notFound: 0 }, 'route_gen', 0)).toBe('1 person now has 0 route plans a day.');
    expect(doneWords({ changed: 1, unchanged: 0, notFound: 0 }, 'meal_scan', null)).toBe("1 person is back on their plan's meal scans.");
    expect(doneWords({ changed: 0, unchanged: 0, notFound: 1 }, 'meal_scan', 5)).toBe('Nothing changed. 1 person could not be changed: the account was deleted.');
  });
});

describe("each person's days, in words (14a-ii)", () => {
  it('time in the app: not recorded, minutes, hours', () => {
    expect([null, 0, 1, 59, 60, 61, 125, 1440].map(minutesWords)).toEqual(['Not recorded', '0 min', '1 min', '59 min', '1 h', '1 h 1 min', '2 h 5 min', '24 h']);
  });
  it('cost in dollars to the ten-thousandth, from whole micro-dollars', () => {
    expect([0, 1, 49, 50, 176, 528, 9999, 10000, 1000000, 9000000000].map(costWords)).toEqual([
      '$0', 'Under $0.0001', 'Under $0.0001', '$0.0001', '$0.0002', '$0.0005', '$0.0100', '$0.0100', '$1.0000', '$9000.0000',
    ]);
  });
  it('a day: Today, Yesterday, a weekday, and the year when it is not this one', () => {
    expect(dayWords('2026-11-08', '2026-11-08')).toBe('Today');
    expect(dayWords('2026-11-07', '2026-11-08')).toBe('Yesterday');
    expect(dayWords('2026-11-01', '2026-11-08')).toBe('Sun 1 Nov');
    expect(dayWords('2025-12-31', '2026-01-01')).toBe('Yesterday');
    expect(dayWords('2025-12-30', '2026-01-01')).toBe('Tue 30 Dec 2025');
  });
  it("a day's totals in one line, one person or many", () => {
    expect(dayTotalsWords({ people: 1, minutes: 5, mealScans: 1, routePlans: 1, costMicro: 176 })).toBe('1 person used the app · 5 min in the app · 1 meal scan · 1 route plan · cost $0.0002');
    expect(dayTotalsWords({ people: 0, minutes: 0, mealScans: 0, routePlans: 0, costMicro: 0 })).toBe('Nobody used the app on this day.');
  });
  it("today in a time zone is that zone's own date", () => {
    const at = new Date('2026-11-07T20:00:00Z');
    expect(todayIn('Asia/Kolkata', at)).toBe('2026-11-08');
    expect(todayIn('America/Los_Angeles', at)).toBe('2026-11-07');
  });
  it("a time zone in plain words, and its own name for one the browser cannot name", () => {
    const winter = new Date('2026-11-08T12:00:00Z');
    expect(zoneName('Asia/Kolkata', winter)).toBe('India Standard Time');
    expect(zoneName('Asia/Calcutta', winter)).toBe('India Standard Time');
    expect(zoneName('Europe/London', winter)).toBe('Greenwich Mean Time');
    expect(zoneName('Mars/Base', winter)).toBe('Mars/Base');
  });
  it("which clock: the phone's, the admin's own, or UTC when the admin's could not be read", () => {
    const winter = new Date('2026-11-08T12:00:00Z');
    expect(zoneWords({ zone: 'Asia/Kolkata', zoneFromPhone: true }, 'Europe/London', winter)).toBe("Each day is their own, in their phone's time zone (India Standard Time).");
    expect(zoneWords({ zone: 'Asia/Kolkata', zoneFromPhone: false }, 'Asia/Kolkata', winter)).toBe("Their phone hasn't sent its time zone yet, so these days are in yours (India Standard Time).");
    expect(zoneWords({ zone: 'UTC', zoneFromPhone: false }, '+05:30', winter)).toBe("Their phone hasn't sent its time zone yet, and yours could not be read, so these days are in UTC.");
    // Item 42: the server answers today's name to a browser that says the old one; the days are still in the admin's zone.
    expect(zoneWords({ zone: 'Asia/Kolkata', zoneFromPhone: false }, 'Asia/Calcutta', winter)).toBe("Their phone hasn't sent its time zone yet, so these days are in yours (India Standard Time).");
    expect(zoneWords({ zone: 'Europe/Kyiv', zoneFromPhone: false }, 'Europe/Kiev', winter)).toBe("Their phone hasn't sent its time zone yet, so these days are in yours (Eastern European Standard Time).");
  });
});
