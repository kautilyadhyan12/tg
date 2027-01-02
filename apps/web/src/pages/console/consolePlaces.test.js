// WHERE EACH PLACE IS, AND WHO MAY OPEN IT (ROADMAP 23d). A button that sends somebody to
// a place they cannot open is the fault this file is for: each place is checked against
// the rule the menu itself draws its pages with.
import { describe, expect, it } from 'vitest';
import {
  DETAILS_SECTIONS,
  PLAN_SECTION,
  SETTINGS_SECTION,
  calendarTo,
  canOpenPlace,
  dayOrNull,
  membershipStepTo,
  placeFor,
  placeTo,
  sentencePlace,
  trainerWeekTo,
} from './consolePlaces';
import { consoleMenu } from './consoleMenu';

const PLACES = {
  gymDetails: '/console/iron-house/settings#gym-details',
  postalAddress: '/console/iron-house/settings#postal-address',
  country: '/console/iron-house/settings#country',
  openingHours: '/console/iron-house/settings#opening-hours',
  memberContact: '/console/iron-house/settings#member-contact',
  bookingRules: '/console/iron-house/settings#booking-rules',
  overdueBookings: '/console/iron-house/settings#overdue-bookings',
  frontDesk: '/console/iron-house/settings#check-in-devices',
  checkinRules: '/console/iron-house/settings#who-can-check-in',
  leadEmails: '/console/iron-house/settings#follow-up-emails',
  memberships: '/console/iron-house/memberships',
  membershipDiscounts: '/console/iron-house/memberships#discounts',
  membershipBills: '/console/iron-house/memberships#bills',
  referrals: '/console/iron-house/settings#refer-a-friend',
  payments: '/console/iron-house/settings#payments',
  members: '/console/iron-house/members',
  importMembers: '/console/iron-house/members?open=import',
  addMember: '/console/iron-house/members?open=add',
  staff: '/console/iron-house/members?view=staff',
  inviteStaff: '/console/iron-house/members?view=staff&open=invite',
  classes: '/console/iron-house/classes',
  calendar: '/console/iron-house/classes?view=week',
  personalTraining: '/console/iron-house/personal-training',
  attendance: '/console/iron-house/attendance',
  leads: '/console/iron-house/leads',
  addLead: '/console/iron-house/leads?open=add',
  plan: '/console/iron-house#plan',
  newSale: '/console/iron-house/sell',
  addClass: '/console/iron-house/classes?open=add',
  checkIn: '/console/iron-house/attendance#check-in',
  newPost: '/console/iron-house/updates#write',
};

/** The one permission each place needs; null: anybody on the staff. */
const NEEDS = {
  gymDetails: 'org.manage',
  postalAddress: 'org.manage',
  country: 'org.manage',
  openingHours: 'org.manage',
  memberContact: 'org.manage',
  bookingRules: 'schedule.manage',
  overdueBookings: 'schedule.manage',
  frontDesk: 'org.manage',
  checkinRules: 'org.manage',
  leadEmails: 'org.manage',
  memberships: 'memberships.manage',
  membershipDiscounts: 'memberships.manage',
  membershipBills: 'memberships.manage',
  referrals: 'org.manage',
  payments: 'org.manage',
  members: null,
  importMembers: null,
  addMember: null,
  staff: 'staff.manage',
  inviteStaff: 'staff.manage',
  classes: 'schedule.manage',
  calendar: 'schedule.manage',
  personalTraining: null,
  attendance: 'attendance.read',
  leads: 'members.confirm',
  addLead: 'members.confirm',
  plan: 'billing.manage',
  newSale: 'billing.members',
  addClass: 'schedule.manage',
  checkIn: 'attendance.mark',
  newPost: 'posts.manage',
};

const EVERY = ['org.manage', 'staff.manage', 'memberships.manage', 'schedule.manage', 'members.read', 'members.confirm', 'billing.manage', 'attendance.read'];

describe('where each place is', () => {
  it('every place has one address in the gym on screen', () => {
    for (const [place, to] of Object.entries(PLACES)) expect(placeTo('iron-house', place), place).toBe(to);
    expect(Object.keys(PLACES).sort()).toEqual(Object.keys(NEEDS).sort());
  });

  it("Sell's Discounts tab has its own address, for the links that name it (V4a-i)", () => {
    expect(placeTo('iron-house', 'sellDiscounts')).toBe('/console/iron-house/sell#discounts');
    expect(placeTo('iron-house', 'sellTax')).toBe('/console/iron-house/sell#tax');
  });

  it('there is no address without a gym, or for a place that is not on the list', () => {
    for (const slug of [undefined, null, '', 7]) expect(placeTo(slug, 'members')).toBeNull();
    for (const place of ['billing', '', undefined, 'toString', '__proto__', 'constructor']) {
      expect(placeTo('iron-house', place), String(place)).toBeNull();
      expect(canOpenPlace(EVERY, place), String(place)).toBe(false);
    }
  });

  it('the parts of Settings and of Overview have the ids their pages draw', () => {
    expect(SETTINGS_SECTION).toEqual({
      details: 'gym-details',
      postalAddress: 'postal-address',
      country: 'country',
      hours: 'opening-hours',
      memberContact: 'member-contact',
      messages: 'automatic-messages',
      bookingRules: 'booking-rules',
      overdueBookings: 'overdue-bookings',
      frontDesk: 'check-in-devices',
      checkinRules: 'who-can-check-in',
      leadEmails: 'follow-up-emails',
      waiver: 'waiver',
      agreement: 'membership-agreement',
      deletedForms: 'deleted-forms',
      referrals: 'refer-a-friend',
      payments: 'payments',
      businessTerms: 'kwazo-business-terms',
    });
    // The postal address and the country are boxes inside the details: a link to either opens them.
    expect(DETAILS_SECTIONS).toEqual(['gym-details', 'postal-address', 'country']);
    expect(PLAN_SECTION).toBe('plan');
  });

  it('the Calendar opens on the week of a real day, and on this week for anything else', () => {
    expect(calendarTo('iron-house', '2026-10-09')).toBe('/console/iron-house/classes?view=week&week=2026-10-09');
    for (const day of [null, undefined, '', '2026-13-01', '2026-02-30', '9 Oct', '2026-10-09&x=1', 20261009]) {
      expect(calendarTo('iron-house', day), String(day)).toBe('/console/iron-house/classes?view=week');
    }
    expect(calendarTo(undefined, '2026-10-09')).toBeNull();
    expect(dayOrNull('2028-02-29')).toBe('2028-02-29');
    expect(dayOrNull('2027-02-29')).toBeNull();
  });

  it("Personal training opens on one trainer's week", () => {
    expect(trainerWeekTo('iron-house', 'u-sam')).toBe('/console/iron-house/personal-training?trainer=u-sam');
    expect(trainerWeekTo('iron-house', 'a b&c')).toBe('/console/iron-house/personal-training?trainer=a%20b%26c');
    expect(trainerWeekTo('iron-house', null)).toBe('/console/iron-house/personal-training');
    expect(trainerWeekTo('', 'u-sam')).toBeNull();
  });
});

describe('where a step about the list’s memberships leads (33d-ii)', () => {
  it('to the box of one membership, to one name’s Set up, to every name waiting, or to the page', () => {
    const TYPE = '55555555-5555-4555-8555-555555555501';
    const at = (step) => membershipStepTo('iron-house', { typeId: null, word: null, ...step });
    const M = '/console/iron-house/memberships';
    expect(at({ typeId: TYPE, word: '50% off & Co' })).toBe(`${M}?give=${TYPE}&name=50%25%20off%20%26%20Co`);
    expect(at({ word: 'Quarterly #2' })).toBe(`${M}?setup=1&name=Quarterly%20%232`);
    expect(at({})).toBe(`${M}?setup=1`);
    expect(at({ all: true })).toBe(M);
    // What the address says is read back as the name itself.
    expect(new URL(`https://x.test${at({ word: 'Quarterly #2' })}`).searchParams.get('name')).toBe('Quarterly #2');
    expect(membershipStepTo('', { typeId: null, word: 'Quarterly' })).toBeNull();
  });
});

describe('who may open each place', () => {
  it.each(Object.entries(NEEDS))('%s: its own permission opens it, and every other one together does not', (place, needs) => {
    if (needs === null) {
      // Anybody on the staff, whatever they hold; nobody who is not.
      expect(canOpenPlace([], place)).toBe(true);
      expect(canOpenPlace(['members.read'], place)).toBe(true);
    } else {
      expect(canOpenPlace([needs], place)).toBe(true);
      expect(canOpenPlace(EVERY.filter((p) => p !== needs), place)).toBe(false);
      expect(canOpenPlace([], place)).toBe(false);
    }
    for (const nobody of [null, undefined, 'owner', { 0: needs }]) expect(canOpenPlace(nobody, place), String(nobody)).toBe(false);
  });

  it('a button has an address only for somebody who can open its place', () => {
    for (const [place, needs] of Object.entries(NEEDS)) {
      const holds = needs === null ? [] : [needs];
      expect(placeFor('iron-house', holds, place), place).toBe(PLACES[place]);
      if (needs !== null) expect(placeFor('iron-house', EVERY.filter((p) => p !== needs), place), place).toBeNull();
      expect(placeFor('iron-house', null, place), place).toBeNull();
      expect(placeFor(undefined, EVERY, place), place).toBeNull();
    }
  });

  // The menu is what a person can open. A place on a page of the menu is offered to
  // exactly the people whose menu has that page, for every mix of the permissions.
  it('agrees with the menu, for every mix of permissions', () => {
    const PAGE_OF = {
      memberships: 'memberships',
      members: 'members',
      importMembers: 'members',
      addMember: 'members',
      classes: 'classes',
      calendar: 'classes',
      personalTraining: 'training',
      attendance: 'attendance',
      leads: 'leads',
      addLead: 'leads',
    };
    const ticks = ['org.manage', 'staff.manage', 'memberships.manage', 'schedule.manage', 'members.confirm', 'billing.manage', 'attendance.read'];
    for (let mix = 0; mix < 2 ** ticks.length; mix++) {
      const held = ticks.filter((_, bit) => (mix >> bit) % 2 === 1);
      const keys = consoleMenu('iron-house', held, 'gym').pages.map((p) => p.key);
      for (const [place, page] of Object.entries(PAGE_OF)) {
        expect(canOpenPlace(held, place), `${place} for ${held.join(',')}`).toBe(keys.includes(page));
      }
      // A section of Settings needs the gym's details, which is narrower than Settings itself.
      const settings = canOpenPlace(held, 'gymDetails');
      expect(settings).toBe(held.includes('org.manage'));
      if (settings) expect(keys).toContain('settings');
    }
  });
});

// 23d-ii. THE WORST THING: a sentence's button sends somebody to a page their role cannot
// open. Each kind is checked against the one permission its place needs.
describe("a server sentence's place", () => {
  const KINDS = {
    gymName: { needs: 'org.manage', to: '/console/iron-house/settings#gym-details', button: 'Open Gym details', ask: 'The owner can change the name in Gym details.' },
    postalAddress: { needs: 'org.manage', to: '/console/iron-house/settings#postal-address', button: 'Add your postal address', ask: 'The owner can add it in Gym details.' },
    country: { needs: 'org.manage', to: '/console/iron-house/settings#country', button: 'Set your country', ask: 'The owner can set the country in Gym details.' },
    staff: { needs: 'staff.manage', to: '/console/iron-house/members?view=staff', button: 'Open the Staff tab', ask: 'The owner can change their access.' },
  };

  it.each(Object.entries(KINDS))('%s: a button for whoever can open the place, and who can for everybody else', (kind, want) => {
    expect(sentencePlace(kind, 'iron-house', [want.needs], 'gym')).toEqual({ to: want.to, button: want.button, ask: null });
    expect(sentencePlace(kind, 'iron-house', EVERY, 'gym')).toEqual({ to: want.to, button: want.button, ask: null });
    const others = EVERY.filter((p) => p !== want.needs);
    for (const privileges of [others, ['members.read'], [], null, undefined]) {
      expect(sentencePlace(kind, 'iron-house', privileges, 'gym'), JSON.stringify(privileges)).toEqual({ to: null, button: null, ask: want.ask });
    }
    // No gym on screen yet: no button to nowhere.
    expect(sentencePlace(kind, '', [want.needs], 'gym')).toBeNull();
  });

  it("names the details section as Settings does for each kind of business", () => {
    expect(sentencePlace('gymName', 'flow', ['org.manage'], 'studio').button).toBe('Open Studio details');
    expect(sentencePlace('country', 'flow', [], 'studio').ask).toBe('The owner can set the country in Studio details.');
  });

  it('a sentence that names no place gets nothing', () => {
    for (const kind of [null, undefined, '', 'members', 'toString', '__proto__', 7]) expect(sentencePlace(kind, 'iron-house', EVERY, 'gym'), String(kind)).toBeNull();
  });
});
