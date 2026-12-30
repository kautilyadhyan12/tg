import { describe, expect, it } from 'vitest';
import {
  allowanceWords,
  businessPlanWords,
  businessStanding,
  changeWords,
  costWords,
  dayTotalsWords,
  dayWords,
  minutesWords,
  monthCostWords,
  newDayWords,
  openUntilWords,
  planWords,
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
  gyms: [],
  mealScans: { window: 'month', limit: 3 },
  routePlans: { window: 'month', limit: 2 },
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

  it('names the plan: how they pay, at which store and the day it renews or ends; a business; or Free', () => {
    const pays = (over = {}) => ({ interval: 'month', from: 'google_play', status: 'active', renews: true, periodEnd: '2027-01-14T10:00:00.000Z', test: false, ...over });
    const cases = [
      [{}, 'Free'],
      [{ own: pays() }, 'Pro, paid monthly on Google Play, renews 14 Jan 2027'],
      [{ own: pays({ interval: 'year', from: 'app_store' }) }, 'Pro, paid yearly on the App Store, renews 14 Jan 2027'],
      [{ own: pays({ from: 'app_store', renews: false }) }, 'Pro, paid monthly on the App Store, ends 14 Jan 2027'],
      [{ own: pays({ status: 'past_due' }) }, 'Pro, paid monthly on Google Play, the last payment failed'],
      // A store's test purchase takes no money: never "paid", and its few minutes' renewal day is not said.
      [{ own: pays({ test: true }) }, 'Pro, a test purchase on Google Play'],
      [{ own: pays({ test: true, from: 'app_store', status: 'past_due' }), gyms: ['Iron Gym'] }, 'Pro, a test purchase on the App Store · Covered by Iron Gym'],
      [{ own: pays({ from: 'elsewhere', periodEnd: null }) }, 'Pro, paid monthly outside the app stores'],
      [{ gyms: ['Asana Studio', 'Iron Gym'] }, 'Covered by Asana Studio, Iron Gym'],
      [{ own: pays(), gyms: ['Asana Studio'] }, 'Pro, paid monthly on Google Play, renews 14 Jan 2027 · Covered by Asana Studio'],
    ];
    for (const [over, words] of cases) expect(planWords(person('Asha', over))).toBe(words);
  });

  it("the month's cost in dollars and cents", () => {
    expect([0, 1, 9999, 10000, 4123456, 1000000000].map(monthCostWords)).toEqual(['$0', 'Under $0.01', 'Under $0.01', '$0.01', '$4.12', '$1000.00']);
  });

  it('What you did: each change in one sentence; a deleted account or business is said', () => {
    const base = { id: '1', at: '2026-12-29T10:00:00.000Z' };
    const maya = { name: 'Maya Patel', email: 'maya@gmail.com' };
    const cases = [
      [{ kind: 'limit', person: maya, feature: 'meal_scan', perDay: 15 }, 'Set meal scans to 15 a day for Maya Patel'],
      [{ kind: 'limit', person: maya, feature: 'route_gen', perDay: null }, "Put Maya Patel back on their plan's route plans"],
      [{ kind: 'limit', person: null, feature: 'meal_scan', perDay: 0 }, 'Set meal scans to 0 a day for a deleted account'],
      [{ kind: 'person_blocked', person: maya, reason: 'abuse', note: '' }, 'Blocked Maya Patel. Reason: Abuse or harassment'],
      [{ kind: 'person_blocked', person: maya, reason: 'spam', note: 'made ten accounts' }, 'Blocked Maya Patel. Reason: Spam or a fake account (made ten accounts)'],
      [{ kind: 'person_blocked', person: null, reason: null, note: '' }, 'Blocked a deleted account'],
      [{ kind: 'person_unblocked', person: maya }, 'Unblocked Maya Patel'],
      [{ kind: 'sign_in_unblocked' }, 'Unblocked an email address no account uses'],
      [{ kind: 'website_taken_down', business: 'Iron House' }, 'Took down the website of Iron House'],
      [{ kind: 'website_put_back', business: 'Iron House' }, 'Put the website of Iron House back online'],
      [{ kind: 'report_done', business: null }, 'Marked a report about the website of a deleted business as done'],
    ];
    for (const [change, words] of cases) expect(changeWords({ ...base, ...change })).toBe(words);
  });

  it('says what their plan gives them', () => {
    expect(allowanceWords({ window: 'month', limit: 3 })).toBe('3 a month');
    expect(allowanceWords({ window: 'day', limit: 15 })).toBe('15 a day');
    // A member of a business on its free trial (4a-i): the trial's whole, never "a trial".
    expect(allowanceWords({ window: 'trial', limit: 5 })).toBe('5 in a free trial');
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

describe('businesses and codes (14d)', () => {
  const at = (plan, today = '2026-12-29') => businessPlanWords({ plan, today });
  it('says where a business stands, in one line, for every way it can', () => {
    const paid = (kind, state, on = '2027-02-01') => ({ kind, state, on });
    const cases = [
      [{ kind: 'trial', lastDay: '2027-01-12' }, 'Free trial, ends 12 Jan 2027'],
      [{ kind: 'trial', lastDay: '2026-12-29' }, 'Free trial, ends 29 Dec 2026'],
      // Over, and not yet ended by the night's run.
      [{ kind: 'trial', lastDay: '2026-12-28' }, 'Free trial, its last day was 28 Dec 2026'],
      [{ kind: 'trial', lastDay: null }, 'Free trial, no last day'],
      [paid('paying', 'renews'), 'Paying, next payment 1 Feb 2027'],
      [paid('paying', 'ends'), 'Paying, ends 1 Feb 2027'],
      [paid('paying', 'failed'), 'Paying, the last payment failed'],
      [paid('paying', 'starts'), 'Paying, first payment 1 Feb 2027'],
      [paid('paying', 'renews', null), 'Paying'],
      // Takes no money: never only "Paying".
      [paid('test', 'renews'), 'Paying in test mode, next payment 1 Feb 2027'],
      [{ kind: 'ended', on: '2026-11-19', paid: 'never' }, 'Ended 19 Nov 2026, never paid'],
      [{ kind: 'ended', on: '2026-11-19', paid: 'before' }, 'Ended 19 Nov 2026, paid before'],
      [{ kind: 'ended', on: null, paid: 'owes' }, 'Ended, a payment is overdue'],
      [{ kind: 'none' }, 'Free trial not started'],
    ];
    for (const [plan, words] of cases) expect(at(plan)).toBe(words);
  });

  it("a business's own box: a word on a colour, and its days by name, for every way it can stand", () => {
    const paid = (kind, state, on = '2027-02-01') => ({ kind, state, on });
    const cases = [
      [{ kind: 'trial', lastDay: '2026-12-29' }, 'violet', 'Free trial', [['Last day', '29 Dec 2026']]],
      [{ kind: 'trial', lastDay: '2026-12-28' }, 'violet', 'Free trial', [['Last day was', '28 Dec 2026']]],
      [{ kind: 'trial', lastDay: null }, 'violet', 'Free trial', [['Last day', 'None']]],
      [paid('paying', 'renews'), 'good', 'Paying', [['Next payment', '1 Feb 2027']]],
      [paid('paying', 'ends'), 'good', 'Paying', [['Ends', '1 Feb 2027']]],
      [paid('paying', 'starts'), 'good', 'Paying', [['First payment', '1 Feb 2027']]],
      [paid('paying', 'renews', null), 'good', 'Paying', []],
      [paid('paying', 'failed'), 'warn', 'Paying', [['Last payment', 'Failed']]],
      // Takes no money: never only "Paying".
      [paid('test', 'renews'), 'good', 'Paying in test mode', [['Next payment', '1 Feb 2027']]],
      [{ kind: 'ended', on: '2026-11-19', paid: 'never' }, 'plain', 'Ended', [['Ended on', '19 Nov 2026'], ['Payments', 'Never paid']]],
      [{ kind: 'ended', on: '2026-11-19', paid: 'before' }, 'plain', 'Ended', [['Ended on', '19 Nov 2026'], ['Payments', 'Paid before']]],
      [{ kind: 'ended', on: null, paid: 'owes' }, 'plain', 'Ended', [['Payments', 'One is overdue']]],
      [{ kind: 'none' }, 'soft', 'Free trial not started', []],
    ];
    for (const [plan, tone, word, facts] of cases) expect(businessStanding({ plan, today: '2026-12-29', closure: null })).toEqual({ tone, word, facts });
    // Closed says so whatever its plan is; one closed before reasons were kept has none.
    const closure = { at: '2026-12-30T09:00:00.000Z', reason: 'fraud' };
    expect(businessStanding({ plan: paid('paying', 'ends'), today: '2026-12-29', closure })).toEqual({ tone: 'bad', word: 'Closed', facts: [['Closed on', '30 Dec 2026'], ['Reason', 'Suspected fraud']] });
    expect(businessStanding({ plan: { kind: 'none' }, today: '2026-12-29', closure: { ...closure, reason: null } }).facts).toEqual([['Closed on', '30 Dec 2026']]);
  });

  it('says what a picked day will do: later, earlier, one day, the same, or from today', () => {
    const on = { give: 'days', plan: { kind: 'trial', lastDay: '2026-12-31' }, today: '2026-12-29' };
    expect(newDayWords(on, '2027-01-15')).toBe('It will end on 15 Jan 2027, 15 days later than now.');
    expect(newDayWords(on, '2027-01-01')).toBe('It will end on 1 Jan 2027, 1 day later than now.');
    expect(newDayWords(on, '2026-12-29')).toBe('It will end on 29 Dec 2026, 2 days earlier than now.');
    expect(newDayWords(on, '2026-12-31')).toBe('It ends on 31 Dec 2026 already.');
    expect(newDayWords({ give: 'again', plan: { kind: 'ended', on: '2026-11-19', paid: 'never' }, today: '2026-12-29' }, '2027-01-28')).toBe('It will run until 28 Jan 2027, 30 days from today.');
  });

  it('What you did names the business, its days and what a code was for', () => {
    const cases = [
      [{ kind: 'trial_day', business: 'Asana Studio', from: '2027-01-12', to: '2027-01-27' }, "Moved the last day of Asana Studio's free trial from 12 Jan 2027 to 27 Jan 2027"],
      [{ kind: 'trial_again', business: 'Fit Hub', to: '2027-01-28' }, "Started Fit Hub's free trial again, to 28 Jan 2027"],
      [{ kind: 'codes_made', count: 20, days: 60, note: 'Gyms in Pune' }, 'Made 20 codes for a free trial of 60 days (Gyms in Pune)'],
      [{ kind: 'codes_made', count: 1, days: 60, note: '' }, 'Made a code for a free trial of 60 days'],
      [{ kind: 'codes_made', count: 1, days: null, note: 'Raj' }, 'Made a code for a second free trial (Raj)'],
      [{ kind: 'code_cancelled', firstLetters: 'ABC', note: 'Gyms in Pune' }, 'Cancelled the free trial code ABC… (Gyms in Pune)'],
    ];
    for (const [change, words] of cases) expect(changeWords(change)).toBe(words);
  });
});
