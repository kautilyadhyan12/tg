// The Memberships page: its words and its form's rules (spec Part 3 §13.1; ROADMAP 17a-i).
import { describe, expect, it } from 'vitest';
import { saveGymMembershipTypeRequestSchema, updateGymMembershipTypeRequestSchema } from '@app/shared';
import {
  accessChoices,
  descriptionExample,
  typeTaxLine,
  archivedNote,
  canAddType,
  canLimitPt,
  canManageMemberships,
  classOptions,
  draftBody,
  draftFromType,
  draftLimitsPt,
  draftProblems,
  emptyDraft,
  firstProblem,
  includesLine,
  kindChoice,
  kindTag,
  priceExample,
  termLine,
  priceParts,
  membershipTabFor,
  termUnitOptions,
  typesSummary,
  wholeNumber,
  withChoice,
  restoredTypeWords,
  sellInAppHint,
  soldInAppWords,
  squareSellState,
} from './membershipTypesView';

const YOGA = { id: '33333333-3333-4333-8333-000000000001', name: 'Yoga' };
const SPIN = { id: '33333333-3333-4333-8333-000000000002', name: 'Spin' };

const type = (over = {}) => ({
  id: '22222222-2222-4222-8222-000000000001',
  name: 'Gold Monthly',
  description: null,
  kind: 'recurring',
  priceMinor: 4999,
  currency: 'USD',
  termCount: 1,
  termUnit: 'month',
  packClasses: null,
  packDays: null,
  access: 'all_classes',
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypes: null,
  archivedAt: null,
  updatedAt: '2026-10-04T09:00:00.000Z',
  ...over,
});
const packType = (over = {}) => type({ kind: 'pack', termCount: null, termUnit: null, packClasses: 10, packDays: 60, ...over });

describe('the price a gym typed is the price that is sent and shown', () => {
  // The worst thing this screen could do: send or show a price a hundred times off.
  it.each([
    ['49.99', 'USD', 4999, '$49.99 every month'],
    ['49.9', 'USD', 4990, '$49.90 every month'],
    ['49', 'GBP', 4900, '£49.00 every month'],
    ['4.35', 'EUR', 435, '€4.35 every month'],
    ['1500', 'INR', 150000, '₹1,500.00 every month'],
    ['5000', 'JPY', 5000, '¥5,000 every month'],
    ['0', 'USD', 0, 'Free · renews every month'],
  ])('%s in %s is %i minor units, shown as "%s"', (typed, currency, minor, shown) => {
    const draft = { ...emptyDraft(), name: 'Gold', price: typed };
    expect(draftProblems(draft, currency)).toBeNull();
    const body = draftBody(draft, currency);
    expect(body.priceMinor).toBe(minor);
    expect(termLine(type({ priceMinor: body.priceMinor, currency }))).toBe(shown);
    // And the form opens again on the same number.
    expect(draftBody(draftFromType(type({ priceMinor: minor, currency })), currency).priceMinor).toBe(minor);
  });

  it.each(['49,99', '1,500', '$49.99', '49.999', '', ' ', '-5', 'free', '1e3'])(
    'refuses "%s" and says how to type a price, and never sends it',
    (typed) => {
      const problems = draftProblems({ ...emptyDraft(), name: 'Gold', price: typed }, 'USD');
      expect(problems?.price).toBe('Type the price as a number, like 49.99. Type 0 for free.');
    },
  );

  it('gives a yen example without decimals', () => {
    expect(priceExample('JPY')).toBe('5000');
    expect(draftProblems({ ...emptyDraft(), name: 'Gold', price: '5000.5' }, 'JPY')?.price).toBe(
      'Type the price as a number, like 5000. Type 0 for free.',
    );
  });
});

describe("a row's price on the right (V4b-i)", () => {
  it.each([
    ['a repeating one', { kind: 'recurring', priceMinor: 4999, termCount: 1, termUnit: 'month' }, { price: '$49.99 every month', detail: null }],
    ['a free repeating one', { kind: 'recurring', priceMinor: 0, termCount: 3, termUnit: 'month' }, { price: 'Free', detail: 'renews every 3 months' }],
    ['paid once', { kind: 'one_time', priceMinor: 4999, termCount: 90, termUnit: 'day' }, { price: '$49.99 once', detail: 'lasts 90 days' }],
    ['a class pack', { kind: 'pack', priceMinor: 9000, termCount: null, termUnit: null, packClasses: 10, packDays: 60 }, { price: '$90.00', detail: '10 classes, used within 60 days' }],
  ])('%s: the price, and what it holds under it, say all that termLine says', (_what, over, parts) => {
    const t = type(over);
    expect(priceParts(t)).toEqual(parts);
    expect([parts.price, parts.detail].filter((x) => x !== null).join(' · ')).toBe(termLine(t));
  });

  it('an address opens its tab, and anything else the price list', () => {
    expect(membershipTabFor('#tax')).toBe('tax');
    expect(membershipTabFor('#discounts')).toBe('discounts');
    expect(membershipTabFor('#bills')).toBe('price');
    expect(membershipTabFor('')).toBe('price');
    expect(membershipTabFor(undefined)).toBe('price');
  });
});

describe('what each type says on the list', () => {
  it('names its kind, and a pack of 1 for 1 day is a day pass', () => {
    expect(kindTag(type())).toBe('Recurring');
    expect(kindTag(type({ kind: 'one_time' }))).toBe('One time');
    expect(kindTag(type({ kind: 'trial' }))).toBe('Trial');
    expect(kindTag(packType())).toBe('Class pack');
    expect(kindTag(packType({ packClasses: 1, packDays: 1 }))).toBe('Day pass');
    expect(kindChoice(packType({ packClasses: 1, packDays: 2 }))).toBe('pack');
  });

  it('says what it costs and how long it lasts', () => {
    expect(termLine(type())).toBe('$49.99 every month');
    expect(termLine(type({ termCount: 3 }))).toBe('$49.99 every 3 months');
    expect(termLine(type({ termUnit: 'year' }))).toBe('$49.99 every year');
    expect(termLine(type({ priceMinor: 0, termCount: 3 }))).toBe('Free · renews every 3 months');
    expect(termLine(type({ kind: 'one_time', termCount: 90, termUnit: 'day' }))).toBe('$49.99 once · lasts 90 days');
    expect(termLine(type({ kind: 'one_time', termCount: 1, termUnit: 'year' }))).toBe('$49.99 once · lasts 1 year');
    expect(termLine(type({ kind: 'trial', priceMinor: 0, termCount: 7, termUnit: 'day' }))).toBe('Free · lasts 7 days');
    expect(termLine(packType())).toBe('$49.99 · 10 classes, used within 60 days');
    expect(termLine(packType({ packClasses: 1, packDays: 30 }))).toBe('$49.99 · 1 class, used within 30 days');
    expect(termLine(packType({ packClasses: 1, packDays: 1, priceMinor: 1500, currency: 'GBP' }))).toBe('£15.00 · 1 visit, on the day');
  });

  it('says what it includes', () => {
    expect(includesLine(type())).toBe('Unlimited classes');
    expect(includesLine(type({ access: 'gym_only' }))).toBe('No classes, gym only');
    expect(includesLine(type({ access: 'limited', bookingsLimit: 3, bookingsPeriod: 'week' }))).toBe('3 classes a week');
    expect(includesLine(type({ access: 'limited', bookingsLimit: 8, bookingsPeriod: 'month' }))).toBe('8 classes a month');
    expect(includesLine(type({ access: 'limited', bookingsLimit: 1, bookingsPeriod: 'week' }))).toBe('1 class a week');
    expect(includesLine(type({ classTypes: [YOGA, SPIN] }))).toBe('Only Yoga, Spin');
    expect(includesLine(type({ access: 'limited', bookingsLimit: 2, bookingsPeriod: 'week', classTypes: [YOGA] }))).toBe('2 classes a week · only Yoga');
    expect(includesLine(packType())).toBe('Any class');
    // A day pass says what the visit is for, not "Any class" under "1 visit".
    expect(includesLine(packType({ packClasses: 1, packDays: 1 }))).toBe('The gym or any class');
    expect(includesLine(packType({ packClasses: 1, packDays: 1, classTypes: [YOGA] }))).toBe('Only Yoga');
    expect(includesLine(packType({ classTypes: [YOGA] }))).toBe('Only Yoga');
    expect(includesLine(type({ access: 'gym_only' }), 'gym')).toBe('No classes, gym only');
  });

  // 5f-iii: a membership with no classes names the place the way each kind of business does.
  it.each([
    ['gym', 'No classes, gym only', 'The gym or any class'],
    ['crossfit_box', 'No classes, open gym only', 'Open gym or any class'],
    ['studio', 'No classes, open studio only', 'Open studio or any class'],
    ['yoga_studio', 'No classes, open studio only', 'Open studio or any class'],
    ['pilates_studio', 'No classes, open studio only', 'Open studio or any class'],
    ['personal_trainer', 'No classes, open gym only', 'Open gym or any class'],
    ['clinic', 'No classes, open gym only', 'Open gym or any class'],
    ['not_a_kind', 'No classes, gym only', 'The gym or any class'],
  ])('a %s reads its own words for no classes and a day pass', (orgType, only, dayPass) => {
    expect(accessChoices(orgType).map((a) => a.label)).toEqual(['Unlimited classes', 'A limit on classes', only]);
    expect(includesLine(type({ access: 'gym_only' }), orgType)).toBe(only);
    expect(includesLine(type({ access: 'gym_only', includesPt: true }), orgType)).toBe(`${only} · Personal training`);
    expect(includesLine(packType({ packClasses: 1, packDays: 1 }), orgType)).toBe(dayPass);
    expect(descriptionExample(orgType)).toMatch(/^For example: All classes and (open gym|open studio|personal training)$/);
    if (only.includes('studio')) expect(descriptionExample(orgType)).toBe('For example: All classes and open studio');
    if (orgType !== 'gym' && orgType !== 'not_a_kind') expect(`${only} ${dayPass}`).not.toMatch(/\bthe gym\b|, gym only/i);
  });

  it('says what it includes, past the first gym words', () => {
    const five = ['A', 'B', 'C', 'D', 'E'].map((name, i) => ({ id: `33333333-3333-4333-8333-00000000001${String(i)}`, name }));
    expect(includesLine(type({ classTypes: five }))).toBe('Only A, B, C and 2 more');
    expect(includesLine(type({ classTypes: [] }))).toBe('No classes ticked');
  });

  it('sums the list up while its box is closed', () => {
    expect(typesSummary(null)).toBeUndefined();
    expect(typesSummary({ types: [] })).toBe('Nothing for sale yet');
    expect(typesSummary({ types: [type()] })).toBe('1 membership type');
    expect(typesSummary({ types: [type(), type()] })).toBe('2 membership types');
  });

  it('says when the archived list is only its newest page', () => {
    expect(archivedNote({ archived: [type()], archivedTotal: 1 })).toBeNull();
    expect(archivedNote({ archived: [type(), type()], archivedTotal: 5 })).toBe('Showing the newest 2 of 5.');
  });

  it('has room for a new type until the list is full', () => {
    expect(canAddType({ types: [] })).toBe(true);
    expect(canAddType({ types: Array.from({ length: 60 }, () => type()) })).toBe(false);
    expect(canAddType(null)).toBe(false);
  });
});

describe('who may change the list', () => {
  it('is whoever holds the tick, whatever their role', () => {
    expect(canManageMemberships(['members.read', 'memberships.manage'])).toBe(true);
    expect(canManageMemberships(['members.read', 'org.manage', 'staff.manage'])).toBe(false);
    expect(canManageMemberships(undefined)).toBe(false);
    expect(canManageMemberships('memberships.manage')).toBe(false);
  });
});

describe('the form', () => {
  const named = (over = {}) => ({ ...emptyDraft(), name: ' Gold ', price: '49.99', ...over });
  const valid = (body) => saveGymMembershipTypeRequestSchema.safeParse(body).success;

  it('sends each kind in the shape the server takes', () => {
    expect(draftBody(named(), 'USD')).toEqual({
      name: 'Gold',
      description: null,
      kind: 'recurring',
      priceMinor: 4999,
      termCount: 1,
      termUnit: 'month',
      packClasses: null,
      packDays: null,
      access: 'all_classes',
      bookingsLimit: null,
      bookingsPeriod: null,
      classTypeIds: null,
      includesPt: false,
      ptLimit: null,
      ptPeriod: null,
      taxRateIds: [],
      joiningFeeMinor: 0,
      contractPeriods: null,
      contractThen: null,
      leaveFeeMinor: null,
      noticeDays: null,

      coolingOffDays: null,

      renewalReminderDays: null, termReminderDays: null,
      soldInApp: false,
    });
    expect(draftBody(named({ description: '  All classes and open gym  ' }), 'USD').description).toBe('All classes and open gym');
    expect(draftBody(named({ choice: 'pack' }), 'USD')).toMatchObject({ kind: 'pack', packClasses: 10, packDays: 60, termCount: null, termUnit: null, access: 'all_classes' });
    expect(draftBody(named({ choice: 'day_pass', packClasses: '25', packDays: '90' }), 'USD')).toMatchObject({ kind: 'pack', packClasses: 1, packDays: 1 });
    expect(draftBody(named({ choice: 'trial', termCount: '7', termUnit: 'day' }), 'USD')).toMatchObject({ kind: 'trial', termCount: 7, termUnit: 'day' });
    expect(draftBody(named({ access: 'limited', bookingsLimit: '2', bookingsPeriod: 'week' }), 'USD')).toMatchObject({ access: 'limited', bookingsLimit: 2, bookingsPeriod: 'week' });
    expect(draftBody(named({ access: 'limited' }), 'USD')).toMatchObject({ access: 'limited', bookingsLimit: 8, bookingsPeriod: 'month' });
    expect(draftBody(named({ classScope: 'some', classIds: [YOGA.id] }), 'USD').classTypeIds).toEqual([YOGA.id]);
    // What does not apply to the kind is never sent, whatever the form still holds.
    expect(draftBody(named({ access: 'gym_only', classScope: 'some', classIds: [YOGA.id] }), 'USD')).toMatchObject({ access: 'gym_only', classTypeIds: null });
    expect(draftBody(named({ choice: 'pack', access: 'limited', bookingsLimit: '4' }), 'USD')).toMatchObject({ access: 'all_classes', bookingsLimit: null, bookingsPeriod: null });

    for (const draft of [
      named(),
      named({ choice: 'one_time', termCount: '90', termUnit: 'day' }),
      named({ choice: 'pack' }),
      named({ choice: 'day_pass' }),
      named({ choice: 'trial', price: '0', termCount: '7', termUnit: 'day' }),
      named({ access: 'limited' }),
      named({ description: 'Open gym' }),
      named({ access: 'gym_only', classScope: 'some' }),
      named({ choice: 'pack', classScope: 'some', classIds: [YOGA.id, SPIN.id] }),
    ]) {
      expect(draftProblems(draft, 'USD'), JSON.stringify(draft)).toBeNull();
      expect(valid(draftBody(draft, 'USD')), JSON.stringify(draft)).toBe(true);
    }
  });

  // 18k-i: the tick goes with a paid-once membership or a pack, and a repeating one since 18k-iv, whatever the form still holds for another kind.
  it('Sell in the app is sent for a repeating or paid-once membership or a pack, never for a trial, and a change states it', () => {
    for (const choice of ['recurring', 'one_time', 'pack', 'day_pass']) {
      const draft = named({ choice, soldInApp: true, termUnit: 'month' });
      expect(draftProblems(draft, 'USD'), choice).toBeNull();
      expect(draftBody(draft, 'USD').soldInApp, choice).toBe(true);
      expect(valid(draftBody(draft, 'USD')), choice).toBe(true);
    }
    expect(draftBody(named({ choice: 'trial', soldInApp: true, price: '0', termCount: '7', termUnit: 'day' }), 'USD').soldInApp).toBe(false);
    expect(draftProblems(named({ choice: 'one_time', soldInApp: true, price: '0' }), 'USD')).toEqual({ soldInApp: "A free membership can't be sold in the app. Untick Sell in the app." });
    const once = type({ kind: 'one_time', termCount: 3, soldInApp: true });
    expect(draftFromType(once).soldInApp).toBe(true);
    expect(draftFromType(type()).soldInApp).toBe(false);
    const change = draftBody({ ...draftFromType(once), updatedAt: '2026-10-04T09:00:00.000Z' }, 'USD');
    expect(updateGymMembershipTypeRequestSchema.safeParse(change).success).toBe(true);
    expect(change.soldInApp).toBe(true);
  });

  it("Square's state for Sell in the app, and what a ticked row says in each", () => {
    const square = (state) => ({ state, businessName: 'Iron', locationName: null, locations: [], connectedAt: '2026-10-20T09:00:00.000Z', removedAt: null });
    const box = (over) => ({ availability: 'square', squareReady: true, canConnect: true, square: square('connected'), ...over });
    expect(squareSellState(null)).toBeNull();
    expect(squareSellState(box())).toBe('ready');
    expect(squareSellState(box({ square: null }))).toBe('connect');
    expect(squareSellState(box({ square: square('removed') }))).toBe('connect');
    expect(squareSellState(box({ square: square('choose_location') }))).toBe('location');
    expect(squareSellState(box({ availability: 'india_soon', square: null }))).toBe('country');
    expect(squareSellState(box({ squareReady: false }))).toBe('off');
    expect(squareSellState(box({ availability: 'india_soon', squareReady: false }))).toBe('country');
    const sold = type({ kind: 'one_time', termCount: 3, soldInApp: true });
    expect(soldInAppWords(type(), 'ready')).toBeNull();
    // A repeating line is sold in the app since 18k-iv.
    expect(soldInAppWords(type({ soldInApp: true }), 'ready')).toEqual({ tag: 'Sold in the app', line: null });
    expect(sellInAppHint('ready', true, 'recurring').text).toBe('Members can buy it in the app with a card they save there. It renews on that card. Where your website shows it, visitors can pay for it there too.');
    expect(sellInAppHint('ready', true, 'pack').text).toBe('Members can buy it in the app and pay by card through Square. Where your website shows it, visitors can pay for it there too.');
    // The tick turns on paying on the website too (Q7), so every state that can sell says so (Kd, 2026-12-19).
    expect(sellInAppHint('connect', true).text).toBe('Connect Square to sell in the app and on your website.');
    expect(sellInAppHint(null, true).text).toBe('Lets members buy it in the app, and visitors pay for it on your website.');
    expect(soldInAppWords(sold, 'no_plan', 'studio')).toEqual({ tag: null, line: "Members can't buy it in the app until this studio has a plan." });
    expect(soldInAppWords(sold, 'ready')).toEqual({ tag: 'Sold in the app', line: null });
    expect(soldInAppWords(sold, 'connect')).toEqual({ tag: null, line: "Members can't buy it in the app until Square is connected." });
    expect(soldInAppWords(sold, 'location')).toEqual({ tag: null, line: "Members can't buy it in the app until your Square location is chosen." });
    expect(soldInAppWords(sold, 'off')).toEqual({ tag: null, line: "Members can't buy it in the app yet." });
    expect(soldInAppWords(sold, null)).toEqual({ tag: 'Sell in the app: on', line: null });
  });

  it('says what is wrong, one sentence a box', () => {
    expect(draftProblems(named({ name: '  ' }), 'USD')).toEqual({ name: 'Give it a name, like Gold Monthly.' });
    expect(draftProblems(named({ termCount: '0' }), 'USD')).toEqual({ termCount: 'Type a whole number from 1 to 365.' });
    expect(draftProblems(named({ termCount: '1.5' }), 'USD')?.termCount).toBeTruthy();
    expect(draftProblems(named({ choice: 'pack', packClasses: '', packDays: '900' }), 'USD')).toEqual({
      packClasses: 'Type how many classes, from 1 to 500.',
      packDays: 'Type how many days, from 1 to 730.',
    });
    expect(draftProblems(named({ access: 'limited', bookingsLimit: '201' }), 'USD')).toEqual({
      bookingsLimit: 'Type how many classes, from 1 to 200.',
    });
    expect(draftProblems(named({ description: 'x'.repeat(301) }), 'USD')).toEqual({ description: 'Keep the description to 300 letters.' });
    expect(draftProblems(named({ classScope: 'some' }), 'USD')).toEqual({ classes: 'Tick at least one class, or choose Every class.' });
    // A pack of 1 class for 1 day would be saved as a day pass and open as one.
    expect(draftProblems(named({ choice: 'pack', packClasses: '1', packDays: '1' }), 'USD')).toEqual({
      packDays: '1 class used within 1 day is a day pass. Add it as a Day pass, or change a number.',
    });
    expect(draftProblems(named({ choice: 'pack', packClasses: '1', packDays: '2' }), 'USD')).toBeNull();
    // However the 1 is typed.
    expect(draftProblems(named({ choice: 'pack', packClasses: '01', packDays: ' 1 ' }), 'USD')?.packDays).toMatch(/is a day pass/);
    // A hidden character pasted into the name or the description is said here, in plain words,
    // not left for the server's "invalid_string".
    const hidden = 'Something hidden was pasted in with this. Delete it and type it again.';
    expect(draftProblems(named({ name: 'Gold\u200b' }), 'USD')).toEqual({ name: hidden });
    expect(draftProblems(named({ name: '\u202eGold' }), 'USD')).toEqual({ name: hidden });
    expect(draftProblems(named({ description: 'Open\ufeff gym' }), 'USD')).toEqual({ description: hidden });
    // A joined emoji and a Hindi word typed with its joiner are names like any other.
    expect(draftProblems(named({ name: 'Strong \ud83c\udfcb\ufe0f\u200d\u2640\ufe0f' }), 'USD')).toBeNull();
    expect(draftProblems(named({ name: '\u0915\u094d\u200d\u0937' }), 'USD')).toBeNull();
    // A box the kind does not use is not checked.
    expect(draftProblems(named({ choice: 'day_pass', termCount: '', packClasses: '', bookingsLimit: '' }), 'USD')).toBeNull();
    expect(draftProblems(named({ choice: 'pack', termCount: '' }), 'USD')).toBeNull();
  });

  it('names the first wrong box from the top, for a refused save to show', () => {
    expect(firstProblem(null)).toBeNull();
    expect(firstProblem(draftProblems(named({ price: '49,99', termCount: '0' }), 'USD'))).toBe('price');
    expect(firstProblem(draftProblems(named({ name: '', price: '' }), 'USD'))).toBe('name');
    expect(firstProblem(draftProblems(named({ classScope: 'some' }), 'USD'))).toBe('classes');
  });

  it('opens a saved type as it was saved', () => {
    const saved = type({ access: 'limited', bookingsLimit: 3, bookingsPeriod: 'week', classTypes: [YOGA], termCount: 3, description: 'Small groups' });
    expect(draftBody(draftFromType(saved), 'USD')).toEqual({
      name: 'Gold Monthly',
      description: 'Small groups',
      kind: 'recurring',
      priceMinor: 4999,
      termCount: 3,
      termUnit: 'month',
      packClasses: null,
      packDays: null,
      access: 'limited',
      bookingsLimit: 3,
      bookingsPeriod: 'week',
      classTypeIds: [YOGA.id],
      includesPt: false,
      ptLimit: null,
      ptPeriod: null,
      taxRateIds: [],
      joiningFeeMinor: 0,
      contractPeriods: null,
      contractThen: null,
      leaveFeeMinor: null,
      noticeDays: null,

      coolingOffDays: null,

      renewalReminderDays: null, termReminderDays: null,
      soldInApp: false,
      // A change carries the stamp the list gave; a new type has none.
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
    expect('updatedAt' in draftBody(named(), 'USD')).toBe(false);
    expect(draftFromType(packType({ packClasses: 1, packDays: 1 })).choice).toBe('day_pass');
    expect(draftBody(draftFromType(packType({ packClasses: 5, packDays: 30 })), 'USD')).toMatchObject({ kind: 'pack', packClasses: 5, packDays: 30 });
  });

  it('personal training: the tick is sent, a pack can be for nothing else, and a day pass never has it', () => {
    // Off unless ticked; ticked, it rides with whatever classes the type has.
    expect(draftBody(named({ includesPt: true }), 'USD')).toMatchObject({ includesPt: true, classTypeIds: null });
    expect(draftBody(named({ access: 'gym_only', includesPt: true }), 'USD')).toMatchObject({ access: 'gym_only', includesPt: true, classTypeIds: null });
    // "No classes: personal training only" on a pack: no class, and the tick whatever the box says.
    const ptPack = named({ choice: 'pack', classScope: 'none', includesPt: false });
    expect(draftBody(ptPack, 'USD')).toMatchObject({ kind: 'pack', classTypeIds: [], includesPt: true });
    expect(draftProblems(ptPack, 'USD')).toBeNull();
    expect(valid(draftBody(ptPack, 'USD'))).toBe(true);
    expect(valid(draftBody(named({ includesPt: true }), 'USD'))).toBe(true);
    // A day pass is one visit.
    expect(draftBody(named({ choice: 'day_pass', includesPt: true }), 'USD').includesPt).toBe(false);
    // Changing a personal-training pack into another kind leaves "every class", not a hidden "none".
    expect(withChoice(ptPack, 'recurring').classScope).toBe('all');
    expect(withChoice(ptPack, 'pack').classScope).toBe('none');

    // A saved one opens as it was saved, and reads in a gym's words.
    const saved = packType({ packClasses: 10, packDays: 90, classTypes: [], includesPt: true });
    expect(draftFromType(saved)).toMatchObject({ choice: 'pack', classScope: 'none', includesPt: true });
    expect(draftBody(draftFromType(saved), 'USD')).toMatchObject({ classTypeIds: [], includesPt: true });
    expect(includesLine(saved)).toBe('Personal training only');
    expect(termLine(saved)).toContain('10 sessions, used within 90 days');
    expect(includesLine(type({ includesPt: true }))).toBe('Unlimited classes · Personal training');
    expect(includesLine(type({ access: 'gym_only', includesPt: true }))).toBe('No classes, gym only · Personal training');
    expect(includesLine(type({ includesPt: false }))).toBe('Unlimited classes');
    expect(includesLine(packType({ includesPt: true }))).toBe('Any class · Personal training');
  });

  it('a limit on personal training sessions: sent with its period, only for a membership that includes it, and read back in a gym’s words', () => {
    const gold = named({ includesPt: true, ptAccess: 'limited', ptLimit: '4', ptPeriod: 'month' });
    expect(draftBody(gold, 'USD')).toMatchObject({ includesPt: true, ptLimit: 4, ptPeriod: 'month' });
    expect(valid(draftBody(gold, 'USD'))).toBe(true);
    expect(draftBody({ ...gold, ptLimit: '1', ptPeriod: 'week' }, 'USD')).toMatchObject({ ptLimit: 1, ptPeriod: 'week' });
    // No limit is said outright, on a new type and on a change: both fields, both null.
    expect(draftBody(named({ includesPt: true }), 'USD')).toMatchObject({ ptLimit: null, ptPeriod: null });
    expect(draftBody(named(), 'USD')).toMatchObject({ includesPt: false, ptLimit: null, ptPeriod: null });
    // Unticked, the limit typed before goes with the tick.
    expect(canLimitPt({ ...gold, includesPt: false })).toBe(false);
    expect(draftBody({ ...gold, includesPt: false }, 'USD')).toMatchObject({ includesPt: false, ptLimit: null, ptPeriod: null });
    expect(draftProblems({ ...gold, includesPt: false, ptLimit: 'lots' }, 'USD')).toBeNull();
    // A pack's own count is its limit, and a day pass has no personal training.
    for (const choice of ['pack', 'day_pass']) {
      expect(draftLimitsPt({ ...gold, choice }), choice).toBe(false);
      expect(draftBody({ ...gold, choice }, 'USD')).toMatchObject({ ptLimit: null, ptPeriod: null });
      expect(valid(draftBody({ ...gold, choice }, 'USD')), choice).toBe(true);
    }
    for (const choice of ['recurring', 'one_time', 'trial']) expect(draftLimitsPt({ ...gold, choice }), choice).toBe(true);

    // What is not a number of sessions is never sent, and its box says how to type one.
    for (const typed of ['', '0', '201', '2.5', 'four', '-1', '4 a week']) {
      const problems = draftProblems({ ...gold, ptLimit: typed }, 'USD');
      expect(problems, typed).toEqual({ ptLimit: 'Type how many sessions, from 1 to 200.' });
      expect(firstProblem(problems)).toBe('ptLimit');
    }
    expect(draftProblems({ ...gold, ptLimit: '200' }, 'USD')).toBeNull();

    // A saved one opens as it was saved, and a change sends it whole.
    const saved = type({ includesPt: true, ptLimit: 4, ptPeriod: 'week' });
    expect(draftFromType(saved)).toMatchObject({ includesPt: true, ptAccess: 'limited', ptLimit: '4', ptPeriod: 'week' });
    expect(draftFromType(type({ includesPt: true, ptLimit: null, ptPeriod: null }))).toMatchObject({ ptAccess: 'none', ptLimit: '4', ptPeriod: 'month' });
    const change = draftBody(draftFromType(saved), 'USD');
    expect(change).toMatchObject({ ptLimit: 4, ptPeriod: 'week', updatedAt: saved.updatedAt });
    expect(updateGymMembershipTypeRequestSchema.safeParse(change).success).toBe(true);
    expect(updateGymMembershipTypeRequestSchema.safeParse(draftBody(draftFromType(type({ includesPt: false })), 'USD')).success).toBe(true);

    expect(includesLine(saved)).toBe('Unlimited classes · 4 personal training sessions a week');
    expect(includesLine(type({ includesPt: true, ptLimit: 1, ptPeriod: 'month' }))).toBe('Unlimited classes · 1 personal training session a month');
    expect(includesLine(type({ access: 'gym_only', includesPt: true, ptLimit: 8, ptPeriod: 'month' }))).toBe('No classes, gym only · 8 personal training sessions a month');
    expect(includesLine(type({ classTypes: [], includesPt: true, ptLimit: 2, ptPeriod: 'week' }))).toBe('Personal training only · 2 sessions a week');
    // A type read before the limit existed has no such fields, and reads as no limit.
    expect(includesLine(type({ includesPt: true }))).toBe('Unlimited classes · Personal training');
  });

  it('offers the live classes, and keeps one the type already covers', () => {
    const list = { classChoices: [SPIN] };
    expect(classOptions(list, undefined)).toEqual([SPIN]);
    expect(classOptions(list, type({ classTypes: [YOGA, SPIN] }))).toEqual([SPIN, YOGA]);
  });

  it('never charges a repeating type by the day', () => {
    expect(termUnitOptions('recurring').map((u) => u.value)).toEqual(['week', 'month', 'year']);
    expect(termUnitOptions('trial').map((u) => u.value)).toEqual(['day', 'week', 'month', 'year']);
    expect(withChoice({ ...emptyDraft(), choice: 'trial', termUnit: 'day' }, 'recurring').termUnit).toBe('month');
    expect(withChoice({ ...emptyDraft(), choice: 'trial', termUnit: 'week' }, 'recurring').termUnit).toBe('week');
  });

  it('reads whole numbers only', () => {
    expect(wholeNumber('12', 1, 365)).toBe(12);
    expect(wholeNumber(' 12 ', 1, 365)).toBe(12);
    for (const bad of ['', '0', '366', '1.5', '1e2', '-3', 'ten', '12345']) expect(wholeNumber(bad, 1, 365), bad).toBeNull();
  });
});

describe('a type’s tax (18b-iii)', () => {
  const list = (over = {}) => ({ taxRates: [{ id: 'r1', name: 'GST', pcm: 18000 }], taxIncluded: false, ...over });
  it('says what its bills charge, on top or inside; nothing for no tax or a rate since removed', () => {
    expect(typeTaxLine({ taxRateIds: ['r1'] }, list())).toBe('Plus GST 18% on each payment');
    expect(typeTaxLine({ taxRateIds: ['r1'] }, list({ taxIncluded: true }))).toBe('Includes GST 18%');
    expect(typeTaxLine({ taxRateIds: [] }, list())).toBeNull();
    expect(typeTaxLine({ taxRateIds: ['gone'] }, list())).toBeNull();
    // Several, in the type's order (18b-v-b).
    const quebec = list({ taxRates: [{ id: 'q', name: 'QST', pcm: 9975 }, { id: 'g', name: 'GST', pcm: 5000 }] });
    expect(typeTaxLine({ taxRateIds: ['g', 'q'] }, quebec)).toBe('Plus GST 5% and QST 9.975% on each payment');
  });
  it('the form ticks each tax, sends them in order, and refuses more than 30% together (18b-v-b)', () => {
    const rates = [{ id: 'a', name: 'A', pcm: 20000 }, { id: 'b', name: 'B', pcm: 15000 }, { id: 'c', name: 'C', pcm: 10000 }];
    expect(draftBody({ ...emptyDraft(), name: 'Gold', price: '50', taxRateIds: ['c', 'a'] }, 'USD').taxRateIds).toEqual(['c', 'a']);
    expect(draftProblems({ ...emptyDraft(), name: 'Gold', price: '50', taxRateIds: ['a', 'c'] }, 'USD', rates)).toBeNull();
    expect(draftProblems({ ...emptyDraft(), name: 'Gold', price: '50', taxRateIds: ['a', 'b'] }, 'USD', rates)?.tax).toBe("These taxes come to 35% together. A membership's taxes can come to 30% at most. Untick one.");
    expect(draftFromType(type({ taxRateIds: ['b', 'a'] })).taxRateIds).toEqual(['b', 'a']);
  });
  it('a type put back says which taxes were taken off it, and nothing where none were', () => {
    const before = { id: 't', name: 'Bronze', taxRateIds: ['c', 'b'] };
    const rates = [{ id: 'b', name: 'B', pcm: 25000 }, { id: 'c', name: 'C', pcm: 5000 }];
    expect(restoredTypeWords(before, { taxRates: rates, types: [{ id: 't', taxRateIds: ['c'] }] })).toBe(
      'Bronze is back on your price list. B 25% was taken off it, as its taxes came to more than 30% together. Press Edit on Bronze to check its tax.',
    );
    expect(restoredTypeWords(before, { taxRates: rates, types: [{ id: 't', taxRateIds: ['c', 'b'] }] })).toBeNull();
  });
  it('the form keeps the tax, sends it, starts a new type on No tax, and refuses a taxed price too high to bill', () => {
    expect(emptyDraft().taxRateIds).toEqual([]);
    expect(draftBody({ ...emptyDraft(), name: 'Gold', price: '50' }, 'USD').taxRateIds).toEqual([]);
    expect(draftBody({ ...emptyDraft(), name: 'Gold', price: '50', taxRateIds: ['r1'] }, 'USD').taxRateIds).toEqual(['r1']);
    expect(draftProblems({ ...emptyDraft(), name: 'Gold', price: '769230.76', taxRateIds: ['r1'] }, 'USD')).toBeNull();
    expect(draftProblems({ ...emptyDraft(), name: 'Gold', price: '769230.77', taxRateIds: ['r1'] }, 'USD')?.price).toBe('A price with tax can be at most $769,230.76. Lower the price, or untick the taxes.');
    expect(draftProblems({ ...emptyDraft(), name: 'Gold', price: '999999.99' }, 'USD')).toBeNull();
  });
});

describe('a free type charges no tax (18b-iii, round one)', () => {
  it('says so under Tax, first of its kind of problem', () => {
    const problems = draftProblems({ ...emptyDraft(), name: 'Free week', price: '0', taxRateIds: ['r1'] }, 'USD');
    expect(problems?.tax).toBe('A free membership charges no tax. Untick the taxes.');
    expect(firstProblem(problems)).toBe('tax');
  });
});
