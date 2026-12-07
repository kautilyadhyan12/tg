// WHO IS BOOKED, BEFORE A CLASS GOES, AND THE FOUR BOOKING SETTINGS: the words and the
// numbers (ROADMAP 17c-ii-a).
import { describe, expect, it } from 'vitest';
import {
  bookingSettingsBody,
  bookingSettingsChanged,
  bookingSettingsDraft,
  bookingSettingsProblem,
  bookingSettingsSavedLine,
  bookingSettingsSummary,
  bookingRulesLine,
  bookingsAsked,
  endingChangeLine,
  endingConfirmLabel,
  endingKeptLine,
  endingMark,
  endingMore,
  endingPersonLine,
  endingTitle,
  endingTotal,
  minutesAsUnit,
} from './bookingsEndView';

const person = (over = {}) => ({
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Asha Rao',
  initials: 'AR',
  waiting: false,
  className: 'Yoga',
  localDate: '2026-10-12',
  localStartMinute: 1080,
  ...over,
});
const ending = (over = {}) => ({ classes: 1, booked: 12, waiting: 3, mark: 'c'.repeat(64), people: [person()], ...over });
const refusal = (data) => ({ response: { status: 409, data } });

describe('the server asking before bookings end', () => {
  it('is read from a 409 class_has_bookings, and from nothing else', () => {
    expect(bookingsAsked(refusal({ error: 'class_has_bookings', ending: ending() }))).toEqual(ending());
    expect(bookingsAsked(refusal({ error: 'class_slot_replaces', replaces: 3 }))).toBeNull();
    expect(bookingsAsked(refusal({ error: 'class_has_bookings' }))).toBeNull();
    expect(bookingsAsked(refusal({ error: 'class_has_bookings', ending: ending({ booked: 0, waiting: 0, people: [] }) }))).toBeNull();
    expect(bookingsAsked(new Error('offline'))).toBeNull();
  });

  it('counts the people the request confirms: booked and waiting together', () => {
    expect(endingTotal(ending())).toBe(15);
    expect(endingTotal(ending({ booked: 0, waiting: 2 }))).toBe(2);
    expect(endingMore(ending(), 3)).toBe(12);
    expect(endingMore(ending({ booked: 1, waiting: 0 }), 3)).toBe(0);
  });

  it("sends back the server's mark of the bookings the box named, never a count", () => {
    expect(endingMark(ending())).toBe('c'.repeat(64));
    expect(endingMark(ending({ mark: undefined }))).toBeNull();
    expect(endingMark(null)).toBeNull();
  });
});

describe('the box’s words', () => {
  it.each([
    [{ booked: 12, waiting: 3, classes: 1 }, '12 people are booked and 3 are on the waitlist'],
    [{ booked: 1, waiting: 0, classes: 1 }, '1 person is booked'],
    [{ booked: 0, waiting: 1, classes: 1 }, '1 person is on the waitlist'],
    // Several classes: the numbers are bookings, and one person on three of them is three.
    [{ booked: 0, waiting: 4, classes: 2 }, '4 waitlist places will end, across 2 classes'],
    [{ booked: 0, waiting: 1, classes: 2 }, '1 waitlist place will end, across 2 classes'],
    [{ booked: 2, waiting: 1, classes: 3 }, '3 bookings will end, 1 of them waitlist places, across 3 classes'],
    [{ booked: 3, waiting: 0, classes: 2 }, '3 bookings will end, across 2 classes'],
    [{ booked: 1200, waiting: 0, classes: 40 }, '1,200 bookings will end, across 40 classes'],
  ])('%j reads "%s"', (counts, words) => {
    expect(endingTitle(ending(counts))).toBe(words);
  });

  it('says what happens to them, for one booking and for several', () => {
    expect(endingChangeLine(ending({ booked: 1, waiting: 0 }))).toBe('Their booking ends. If it used a class from a pack, the class goes back on the pack.');
    expect(endingChangeLine(ending())).toBe('Their bookings end. A booking that used a class from a pack puts the class back on the pack.');
    // Several classes: the list is of bookings, and the box says so.
    expect(endingChangeLine(ending({ classes: 3 }))).toBe(
      'Each is listed below; somebody booked on several of these classes is there once for each. A booking that used a class from a pack puts the class back on the pack.',
    );
  });

  it('says who does not change, for each kind of change', () => {
    expect(endingKeptLine('cancel')).toBe("Nobody else's bookings change.");
    expect(endingKeptLine('slot')).toBe("Bookings for other classes and time slots don't change.");
    expect(endingKeptLine('class')).toBe("Bookings for other classes and time slots don't change.");
    expect(endingKeptLine('move', '2026-10-12')).toBe("Bookings for classes before Mon 12 Oct don't change.");
    expect(endingKeptLine('move', undefined)).toBe("Bookings for classes before that date don't change.");
  });

  it('names the change and the number on the button', () => {
    expect(endingConfirmLabel('cancel', ending())).toBe('Cancel class and end 15 bookings');
    expect(endingConfirmLabel('slot', ending({ booked: 1, waiting: 0 }))).toBe('Cancel time slot and end 1 booking');
    expect(endingConfirmLabel('class', ending({ booked: 1500, waiting: 0 }))).toBe('Archive class and end 1,500 bookings');
    expect(endingConfirmLabel('move', ending({ booked: 2, waiting: 0 }))).toBe('Move time slot and end 2 bookings');
  });

  it('draws a person with the class their booking is for', () => {
    expect(endingPersonLine(person(), '24h')).toEqual({ name: 'Asha Rao', detail: 'Yoga · Mon 12 Oct · 18:00' });
    expect(endingPersonLine(person({ waiting: true }), '12h')).toEqual({ name: 'Asha Rao', detail: 'Yoga · Mon 12 Oct · 6:00 PM · On the waitlist' });
    expect(endingPersonLine(person({ name: null }), '24h').name).toBe('No name');
  });
});

describe('the four booking settings', () => {
  const START = { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 1440, waitlistMax: 20 };

  it.each([
    [0, { amount: '0', unit: 'hours' }],
    [45, { amount: '45', unit: 'minutes' }],
    [90, { amount: '90', unit: 'minutes' }],
    [120, { amount: '2', unit: 'hours' }],
    [1440, { amount: '1', unit: 'days' }],
    [2160, { amount: '36', unit: 'hours' }],
    [10080, { amount: '7', unit: 'days' }],
  ])('%i minutes is shown as %j', (minutes, shown) => {
    expect(minutesAsUnit(minutes)).toEqual(shown);
  });

  // Personal training's own two (17e-vi), set apart from the classes' so a mix-up shows.
  const PT = { opensDays: 3, freeCancelMinutes: 1440 };

  it('opens with what is saved, and saves back the same minutes', () => {
    const draft = bookingSettingsDraft(START, PT);
    expect(draft).toEqual({
      opensDays: '7',
      freeAmount: '2',
      freeUnit: 'hours',
      handoverAmount: '1',
      handoverUnit: 'days',
      waitlistMax: '20',
      ptOpensDays: '3',
      ptFreeAmount: '1',
      ptFreeUnit: 'days',
    });
    expect(bookingSettingsBody(draft)).toEqual({ ...START, pt: PT });
    expect(bookingSettingsChanged(draft, START, PT)).toBe(false);
    expect(bookingSettingsProblem(draft)).toBeNull();
  });

  it('turns the unit into minutes', () => {
    const draft = { ...bookingSettingsDraft(START, PT), freeAmount: '90', freeUnit: 'minutes', handoverAmount: '3', handoverUnit: 'hours' };
    expect(bookingSettingsBody(draft)).toEqual({ ...START, freeCancelMinutes: 90, handoverMinutes: 180, pt: PT });
    expect(bookingSettingsChanged(draft, START, PT)).toBe(true);
  });

  it('personal training’s two are their own: changing one leaves the classes’ four, and the other way round', () => {
    const ptOnly = { ...bookingSettingsDraft(START, PT), ptOpensDays: '14', ptFreeAmount: '45', ptFreeUnit: 'minutes' };
    expect(bookingSettingsBody(ptOnly)).toEqual({ ...START, pt: { opensDays: 14, freeCancelMinutes: 45 } });
    expect(bookingSettingsChanged(ptOnly, START, PT)).toBe(true);
    const classesOnly = { ...bookingSettingsDraft(START, PT), opensDays: '14', freeAmount: '45', freeUnit: 'minutes' };
    expect(bookingSettingsBody(classesOnly)).toEqual({ ...START, opensDays: 14, freeCancelMinutes: 45, pt: PT });
    // What was saved for one is never read as the other's.
    expect(bookingSettingsChanged(bookingSettingsDraft(START, PT), START, { opensDays: 7, freeCancelMinutes: 120 })).toBe(true);
    expect(bookingSettingsChanged(bookingSettingsDraft(START, PT), { ...START, opensDays: 3, freeCancelMinutes: 1440 }, PT)).toBe(true);
  });

  it.each([
    [{ opensDays: '' }, 'Type a whole number in each box.'],
    [{ waitlistMax: '1.5' }, 'Type a whole number in each box.'],
    [{ ptOpensDays: '' }, 'Type a whole number in each box.'],
    [{ ptFreeAmount: '' }, 'Type a whole number in each box.'],
    [{ opensDays: '0' }, 'Classes, when booking opens: pick 1 to 56 days.'],
    [{ opensDays: '57' }, 'Classes, when booking opens: pick 1 to 56 days.'],
    [{ freeAmount: '8', freeUnit: 'days' }, 'Classes, free cancelling: pick 0 to 7 days.'],
    [{ ptOpensDays: '0' }, 'Personal training, when booking opens: pick 1 to 56 days.'],
    [{ ptOpensDays: '57' }, 'Personal training, when booking opens: pick 1 to 56 days.'],
    [{ ptFreeAmount: '8', ptFreeUnit: 'days' }, 'Personal training, free cancelling: pick 0 to 7 days.'],
    [{ ptFreeAmount: '169', ptFreeUnit: 'hours' }, 'Personal training, free cancelling: pick 0 to 7 days.'],
    [{ handoverAmount: '169', handoverUnit: 'hours' }, 'The waitlist time: pick 0 to 7 days.'],
    [{ waitlistMax: '101' }, 'The waitlist size: pick 0 to 100 people.'],
  ])('%j is refused: %s', (patch, words) => {
    expect(bookingSettingsProblem({ ...bookingSettingsDraft(START, PT), ...patch })).toBe(words);
  });

  it('allows each end of each range', () => {
    const least = { opensDays: '1', freeAmount: '0', freeUnit: 'minutes', handoverAmount: '0', handoverUnit: 'days', waitlistMax: '0', ptOpensDays: '1', ptFreeAmount: '0', ptFreeUnit: 'minutes' };
    const most = { opensDays: '56', freeAmount: '7', freeUnit: 'days', handoverAmount: '168', handoverUnit: 'hours', waitlistMax: '100', ptOpensDays: '56', ptFreeAmount: '168', ptFreeUnit: 'hours' };
    expect(bookingSettingsProblem(least)).toBeNull();
    expect(bookingSettingsProblem(most)).toBeNull();
    expect(bookingSettingsBody(most).pt).toEqual({ opensDays: 56, freeCancelMinutes: 10080 });
  });

  it('says what a save did: a shorter waitlist time can book people who were waiting', () => {
    expect(bookingSettingsSavedLine(undefined)).toBe('Saved.');
    expect(bookingSettingsSavedLine(0)).toBe('Saved.');
    expect(bookingSettingsSavedLine(1)).toBe('Saved. 1 person moved in from a waitlist.');
    expect(bookingSettingsSavedLine(4)).toBe('Saved. 4 people moved in from waitlists.');
  });

  it('sums the settings up in the closed section', () => {
    expect(bookingSettingsSummary(null)).toBe('When members can book and cancel, and how the waitlist works');
    expect(bookingSettingsSummary(START, PT)).toBe(
      'Classes: opens 7 days before · free to cancel until 2 hours before · waitlist of 20. Personal training: opens 3 days before · free to cancel until 1 day before.',
    );
    expect(bookingSettingsSummary({ opensDays: 1, freeCancelMinutes: 0, handoverMinutes: 0, waitlistMax: 0 }, { opensDays: 1, freeCancelMinutes: 0 })).toBe(
      'Classes: opens 1 day before · free to cancel until the start · no waitlist. Personal training: opens 1 day before · free to cancel until the start.',
    );
    // With personal training's two not read, they are left out, never made up.
    expect(bookingSettingsSummary(START)).toBe('Classes: opens 7 days before · free to cancel until 2 hours before · waitlist of 20');
    // Each part says its own fees (18h-i, 18h-ii).
    expect(
      bookingSettingsSummary(START, PT, { lateCancelMinor: 500, noShowMinor: 0, currency: 'GBP' }, { lateCancelMinor: 1200, noShowMinor: 1500, currency: 'GBP' }),
    ).toBe(
      'Classes: opens 7 days before · free to cancel until 2 hours before · waitlist of 20 · one-time fee for each late cancel £5.00. Personal training: opens 3 days before · free to cancel until 1 day before · one-time fee for each late cancel £12.00 · no-show £15.00.',
    );
    expect(bookingSettingsSummary(START, PT, null, { lateCancelMinor: 0, noShowMinor: 0, currency: 'GBP' })).toBe(
      'Classes: opens 7 days before · free to cancel until 2 hours before · waitlist of 20. Personal training: opens 3 days before · free to cancel until 1 day before.',
    );
  });
});

describe('the booking rules line, in each kind of business’s own words', () => {
  it('says who can book: members at a gym and a yoga studio, clients at a Pilates studio, members at a CrossFit box', () => {
    const rules = { opensDays: 7, freeCancelMinutes: 120 };
    expect(bookingRulesLine(rules, 'gym')).toBe('Members can book up to 7 days ahead and cancel for free until 2 hours before it starts.');
    expect(bookingRulesLine(rules, 'yoga_studio')).toBe('Members can book up to 7 days ahead and cancel for free until 2 hours before it starts.');
    expect(bookingRulesLine(rules, 'pilates_studio')).toBe('Clients can book up to 7 days ahead and cancel for free until 2 hours before it starts.');
    expect(bookingRulesLine(rules, 'crossfit_box')).toBe('Members can book up to 7 days ahead and cancel for free until 2 hours before it starts.');
  });
  it("names the page's own fees after, where the gym sells memberships (18h-ii)", () => {
    const rules = { opensDays: 7, freeCancelMinutes: 120 };
    const fees = { lateCancelMinor: 1200, noShowMinor: 1500, currency: 'GBP', onBills: true };
    expect(bookingRulesLine(rules, 'gym', fees)).toBe(
      'Members can book up to 7 days ahead and cancel for free until 2 hours before it starts. One-time fee for each late cancel £12.00 · no-show £15.00.',
    );
    expect(bookingRulesLine(rules, 'gym', { ...fees, onBills: false })).toBe('Members can book up to 7 days ahead and cancel for free until 2 hours before it starts.');
  });
});

describe('no new bookings while a payment is overdue (17i): the words', async () => {
  const { bookingsStoppedLine, overdueNames, overduePeopleWords } = await import('./bookingsEndView');
  // What a member reads in the app when they try to book: the phone app's own words.
  const { whyText } = await import('../../../../mobile/src/screens/gym/classesView.ts');
  const { payText } = await import('../../../../mobile/src/screens/gym/ptView.ts');

  it('one person, several, nobody, and nothing sent to staff who do not take payments', () => {
    expect(overduePeopleWords({ count: 1, people: [] }, 'stop', false)).toEqual({
      title: 'Today 1 person on your list has an overdue payment:',
      rest: "They can't book classes or personal training in the app until they pay.",
    });
    expect(overduePeopleWords({ count: 1200, people: [] }, 'let_book', true)).toEqual({
      title: 'Today 1,200 people on your list have an overdue payment:',
      rest: 'Once you save, they can book in the app again.',
    });
    expect(overduePeopleWords({ count: 0, people: [] }, 'stop', false)).toEqual({ title: 'Nobody on your list has an overdue payment today.', rest: null });
    expect(overduePeopleWords(null, 'stop', false)).toBeNull();
    const many = { count: 700, people: Array.from({ length: 500 }, (_, n) => ({ entryId: String(n), name: n === 0 ? '' : `P${String(n)}` })) };
    expect(overdueNames(many, false)).toMatchObject({ more: 697, canSeeAll: true, notSent: 200 });
    expect(overdueNames(many, false).shown[0].name).toBe('No name');
    expect(overdueNames(many, true)).toMatchObject({ more: 200, canSeeAll: false, notSent: 200 });
  });

  it("the person's page, the summary, and what a member reads on a class", () => {
    expect(bookingsStoppedLine('Ana Lopez')).toBe("Ana Lopez can't book classes or personal training in the app until the overdue payment is paid.");
    expect(bookingsStoppedLine('  ')).toBe("This person can't book classes or personal training in the app until the overdue payment is paid.");
    const settings = { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 60, waitlistMax: 20 };
    expect(bookingSettingsSummary(settings, null, null, null, 'stop')).toMatch(/waitlist of 20\. No new bookings while a payment is overdue\.$/);
    expect(bookingSettingsSummary(settings, null, null, null, 'let_book')).toBe(bookingSettingsSummary(settings, null));
    expect(whyText({ cancelled: false, can: { why: 'payment_overdue' } }, '24h')).toBe('Your payment is overdue. Please pay at the front desk to book.');
    expect(payText({ record: 'own', today: '2026-10-07' }, { localDate: '2026-10-09', pays: null, why: 'payment_overdue', limit: null }, 'gym')).toEqual({
      text: 'Your payment is overdue. Please pay at the front desk to book.',
      can: false,
      unsigned: false,
    });
  });
});
