import { describe, expect, it } from 'vitest';
import { closuresShown, detailsLine, hoursLine, sectionNamed, settingsGroups, shownSection } from './settingsView';

const ids = (groups) => groups.flatMap((g) => g.sections.map((s) => s.id));
const ALL = ids(settingsGroups('gym', { gym: true, schedule: true, owner: true }));

describe('who sees which section: each on the power the server gates it with', () => {
  it.each([
    ['the owner', { gym: true, schedule: true, owner: true }, ALL],
    [
      'org.manage without schedule.manage',
      { gym: true, schedule: false, owner: false },
      ALL.filter((id) => id !== 'booking-rules'),
    ],
    ['schedule.manage alone', { gym: false, schedule: true, owner: false }, ['booking-rules']],
    ["the gym's own owner without org.manage", { gym: false, schedule: false, owner: true }, ['payments']],
    // KWAZO's Business Terms (15c): every owner's, a co-owner included, after Payments; nobody else's.
    ['an owner', { gym: true, schedule: true, owner: true, anyOwner: true }, [...ALL.slice(0, 2), 'kwazo-business-terms', ...ALL.slice(2)]],
    ['a co-owner', { gym: true, schedule: true, owner: false, anyOwner: true }, [...ALL.slice(0, 2), 'kwazo-business-terms', ...ALL.slice(2)]],
    ['an owner without org.manage', { gym: false, schedule: false, owner: false, anyOwner: true }, ['kwazo-business-terms']],
    ['neither', { gym: false, schedule: false, owner: false }, []],
  ])('%s', (_who, may, expected) => {
    expect(ids(settingsGroups('gym', may))).toEqual(expected);
  });

  it('the four groups, in order, and a group with nothing in it is not drawn', () => {
    expect(settingsGroups('gym', { gym: true, schedule: true, owner: true }).map((g) => g.label)).toEqual([
      'Your gym',
      'Members',
      'Front desk',
      'Leads',
    ]);
    expect(settingsGroups('gym', { gym: false, schedule: true }).map((g) => g.label)).toEqual(['Members']);
  });

  it("a studio's words", () => {
    const groups = settingsGroups('studio', { gym: true, schedule: true, owner: true });
    expect(groups[0].label).toBe('Your studio');
    expect(groups[0].sections[0].title).toBe('Studio details');
    expect(groups[1].label).toBe('Clients');
  });
});

describe('the section an address names', () => {
  it.each([
    ['gym-details', 'gym-details'],
    ['postal-address', 'gym-details'],
    ['country', 'gym-details'],
    ['overdue-bookings', 'booking-rules'],
    ['agreement-1234', 'membership-agreement'],
    ['opening-hours', 'opening-hours'],
    ['nothing-here', null],
    ['', null],
    [null, null],
  ])('%s → %s', (named, expected) => {
    expect(sectionNamed(named, ALL)).toBe(expected);
  });

  it("a section this person may not open is not named, and the first is shown", () => {
    const mine = ['booking-rules'];
    expect(sectionNamed('gym-details', mine)).toBeNull();
    expect(shownSection('gym-details', mine)).toEqual({ id: 'booking-rules', chosen: false });
    expect(shownSection('overdue-bookings', mine)).toEqual({ id: 'booking-rules', chosen: true });
    expect(shownSection(null, [])).toEqual({ id: null, chosen: false });
  });
});

describe('the lines in the side list', () => {
  it.each([
    [{ city: 'Austin', timezone: 'America/Chicago' }, 'Austin · Chicago, United States · GMT-6'],
    [{ city: '  ', timezone: 'America/Chicago' }, 'Chicago, United States · GMT-6'],
    [{ city: null, timezone: 'Asia/Kolkata' }, 'India · GMT+5:30'],
    [{}, ''],
  ])('Gym details %j', (org, line) => {
    expect(detailsLine(org, new Date('2026-12-28T12:00:00.000Z'))).toBe(line);
  });

  const day = (n) => ({ weekday: n, sessions: [{ opens: '06:00', closes: '22:00' }] });
  it.each([
    [null, true, 'Loading…'],
    [{ mode: 'unset' }, false, 'Not set yet'],
    [{ mode: 'open_24h' }, false, 'Open 24 hours'],
    [{ mode: 'scheduled', week: [] }, false, 'Closed every day'],
    [{ mode: 'scheduled', week: [day(1)] }, false, 'Set for 1 day a week'],
    [{ mode: 'scheduled', week: [1, 2, 3, 4, 5].map(day) }, false, 'Set for 5 days a week'],
    [{ mode: 'scheduled', week: [1, 2, 3, 4, 5, 6, 7].map(day) }, false, 'Set for every day'],
  ])("When we're open %j", (hours, loading, line) => {
    expect(hoursLine(hours, loading)).toBe(line);
  });

});

describe('Closed on a date, at its biggest', () => {
  // A year ahead at most, one a day: 366 dates is the most the server sends.
  const year = Array.from({ length: 366 }, (_, i) => ({ day: `d${String(i)}`, note: null }));
  it.each([
    [0, false, 0, null],
    [5, false, 5, null],
    [6, false, 5, 'Showing the next 5 of 6 dates.'],
    [366, false, 5, 'Showing the next 5 of 366 dates.'],
    [366, true, 366, null],
  ])('%i dates, all %s: %i shown', (count, all, shown, line) => {
    const out = closuresShown(year.slice(0, count), all);
    expect(out.rows).toHaveLength(shown);
    expect(out.line).toBe(line);
  });
});
