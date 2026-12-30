// The console's pure helpers. Each of these exists to stop the screen asserting
// something it does not know, so each test here is aimed at the false version
// rather than at the happy path.
import { describe, expect, it } from 'vitest';
import { ROLE_PRIVILEGES, SUPPORTED_COUNTRIES, createOrgTypeSchema } from '@app/shared';
import {
  ORG_TYPE_CHOICES,
  canRemoveMembers,
  viewerPrivileges,
  codeState,
  codeToShow,
  countryOptions,
  detectTimezone,
  expiresInLabel,
  findOrgBySlug,
  formatJoinedAt,
  groupLabelText,
  offListView,
  joinedCount,
  nudgedLabel,
  manageableOrgs,
  memberCountLabel,
  memberCountLine,
  orgTypeLabel,
  orgWords,
  roleLabel,
  seatIsFree,
  timezoneOptions,
  waitingCountLabel,
  waitingForLabel,
} from './consoleView';

describe('the country picker cannot offer a country the server refuses', () => {
  it('is exactly the shared supported set', () => {
    const values = countryOptions().map((o) => o.value);
    expect(values.slice().sort()).toEqual(SUPPORTED_COUNTRIES.slice().sort());
    expect(values).toHaveLength(9);
  });

  it('omits the countries org-create answers `country_unsupported` to', () => {
    // Named one by one rather than "not in the list": a business only from India and
    // Square's countries (18s), so Germany, Italy and the Netherlands are out though
    // they use the euro, and Poland, Sweden and Brazil were never in.
    const values = countryOptions().map((o) => o.value);
    for (const code of ['DE', 'IT', 'NL', 'AT', 'FI', 'PL', 'SE', 'DK', 'CH', 'NO', 'BR', 'CZ', 'HU', 'RO', 'NZ']) {
      expect(values).not.toContain(code);
    }
  });

  it('shows the UK, and shows it separately from the euro countries', () => {
    const values = countryOptions().map((o) => o.value);
    expect(values).toContain('GB');
    expect(values).toContain('FR');
  });

  it('offers Australia and Japan', () => {
    const options = countryOptions();
    expect(options.find((o) => o.value === 'AU')?.label).toBe('Australia');
    expect(options.find((o) => o.value === 'JP')?.label).toBe('Japan');
  });

  it('labels each option with a readable name and sorts by it', () => {
    const options = countryOptions();
    expect(options.find((o) => o.value === 'US')?.label).toBe('United States');
    const labels = options.map((o) => o.label);
    expect(labels).toEqual(labels.slice().sort((a, b) => a.localeCompare(b, 'en')));
  });
});

describe('the timezone picker always contains the user’s own zone', () => {
  it('injects a detected zone the runtime does not list', () => {
    // THE MEASURED CASE, not a hypothetical: on this runtime the zone list
    // contains one of `Asia/Calcutta` / `Asia/Kolkata` and not the other, and
    // browsers disagree about which. Whichever is missing here is exactly the
    // input that must still come back selectable.
    const listed = timezoneOptions(null);
    const missing = listed.includes('Asia/Kolkata') ? 'Asia/Calcutta' : 'Asia/Kolkata';
    expect(listed).not.toContain(missing);

    const withDetected = timezoneOptions(missing);
    expect(withDetected).toContain(missing);
    // First, so the prefilled value is what a `<select>` shows without the
    // screen having to hunt for it.
    expect(withDetected[0]).toBe(missing);
    expect(withDetected).toHaveLength(listed.length + 1);
  });

  it('does not duplicate a zone the runtime already lists', () => {
    const listed = timezoneOptions(null);
    const present = listed[0];
    const again = timezoneOptions(present);
    expect(again).toHaveLength(listed.length);
    expect(again.filter((z) => z === present)).toHaveLength(1);
  });

  it('handles a runtime that cannot say what zone it is in', () => {
    expect(() => timezoneOptions(null)).not.toThrow();
    expect(() => timezoneOptions('')).not.toThrow();
    expect(timezoneOptions(null).length).toBeGreaterThan(0);
  });

  it('detects a real zone here', () => {
    // The suite pins TZ=Asia/Kolkata, so this asserts the detector reads the
    // environment rather than returning a constant.
    expect(detectTimezone()).toMatch(/^Asia\//);
  });
});

describe('codeState mirrors what the join path will actually do', () => {
  const live = { code: 'AB12CD', label: 'Front Desk', paused: false, expiresAt: null, maxUses: null, joined: 3 };

  it('calls a usable code live', () => {
    expect(codeState(live)).toMatchObject({ live: true, reason: null });
  });

  it('calls a paused code dead', () => {
    expect(codeState({ ...live, paused: true })).toMatchObject({ live: false, reason: 'paused' });
  });

  it('calls an expired code dead, on the same boundary the server uses', () => {
    const now = 1_000_000;
    expect(codeState({ ...live, expiresAt: new Date(now - 1).toISOString() }, now)).toMatchObject({
      reason: 'expired',
    });
    // The server refuses at `expires_at <= now`, so the exact instant is dead.
    expect(codeState({ ...live, expiresAt: new Date(now).toISOString() }, now)).toMatchObject({
      reason: 'expired',
    });
    expect(codeState({ ...live, expiresAt: new Date(now + 1).toISOString() }, now).live).toBe(true);
  });

  it('calls a used-up code dead at the cap, not past it', () => {
    expect(codeState({ ...live, maxUses: 5, joined: 4 }).live).toBe(true);
    expect(codeState({ ...live, maxUses: 5, joined: 5 })).toMatchObject({ reason: 'exhausted' });
    expect(codeState({ ...live, maxUses: 5, joined: 6 })).toMatchObject({ reason: 'exhausted' });
  });

  it('leaves a code live when its expiry is unreadable', () => {
    // Guessing that an unparseable date means "expired" would take a working
    // code away from a gym. The server writes ISO instants; this is the
    // fail-safe direction.
    expect(codeState({ ...live, expiresAt: 'not a date' }).live).toBe(true);
  });

  it('says nothing confident about a missing code', () => {
    expect(codeState(null).live).toBe(false);
    expect(codeState(undefined).reason).toBe('unknown');
  });
});

describe('counts are bounded rather than guessed', () => {
  const member = (id, complimentary = false) => ({
    userId: id,
    displayName: id,
    joinedAt: '2026-08-18T09:00:00.000Z',
    groupLabel: 'Front Desk',
    complimentary,
  });

  it('prints an exact count only when the page is the whole roster', () => {
    expect(memberCountLabel({ items: [member('a')], nextCursor: null })).toBe('1 member');
    expect(memberCountLabel({ items: [member('a'), member('b')], nextCursor: null })).toBe('2 members');
    expect(memberCountLabel({ items: [], nextCursor: null })).toBe('0 members');
  });

  it('prints a bound when there are more pages', () => {
    // Printing `items.length` here would be a wrong number on a gym owner's
    // screen — the rows in hand are not the roster.
    expect(memberCountLabel({ items: [member('a'), member('b')], nextCursor: 'x|y' })).toBe('2+ members');
  });

  it('returns null rather than a zero for a missing page', () => {
    expect(memberCountLabel(null)).toBeNull();
    expect(memberCountLabel({})).toBeNull();
  });

  /** ROADMAP 2b: the count is a sentence, so it takes the org's word. Both
   *  the singular and the plural are checked at both types, because they are
   *  built from two different fields and dropping either one leaves a screen
   *  saying "1 member" over a list headed Clients. */
  it('counts a studio’s people as clients and a gym’s as members', () => {
    const one = { items: [member('a')], nextCursor: null };
    const two = { items: [member('a'), member('b')], nextCursor: null };
    const more = { items: [member('a')], nextCursor: 'x|y' };
    expect(memberCountLabel(one, 'studio')).toBe('1 client');
    expect(memberCountLabel(two, 'studio')).toBe('2 clients');
    expect(memberCountLabel(more, 'studio')).toBe('1+ clients');
    expect(memberCountLabel(one, 'personal_trainer')).toBe('1 client');
    expect(memberCountLabel(one, 'gym')).toBe('1 member');
    // No type in hand reads as the gym's word — what this said before 2b.
    expect(memberCountLabel(one)).toBe('1 member');
  });

  it('says “1 client in the app (you)” to a studio’s owner about their own seat', () => {
    // The whole point of `memberCountLine`, in the studio's word: the single
    // membership is the owner's own complimentary seat.
    const page = { items: [{ ...member('u1', true), userId: 'u1' }], nextCursor: null };
    expect(memberCountLine(page, 'u1', 'studio')).toBe('1 client in the app (you)');
    expect(memberCountLine(page, 'u1', 'gym')).toBe('1 member in the app (you)');
    // Somebody else's seat is still just the count, in the same word.
    expect(memberCountLine(page, 'someone-else', 'studio')).toBe('1 client in the app');
  });

  it('does not count the owner’s complimentary seat as somebody who joined', () => {
    // A brand-new gym has one membership — the owner's own, created silently by
    // the wizard — and nobody has joined it.
    expect(joinedCount({ items: [member('owner', true)], nextCursor: null })).toBe(0);
    expect(joinedCount({ items: [member('owner', true), member('b')], nextCursor: null })).toBe(1);
  });

  it('does not count an owner who trains here (an ordinary seat since §10.4) as somebody who joined', () => {
    const owner = { ...member('owner'), staff: { role: 'owner', roleName: null } };
    const trainer = { ...member('t'), staff: { role: 'trainer', roleName: null } };
    expect(joinedCount({ items: [owner], nextCursor: null })).toBe(0);
    // A trainer who joined did join; only the owner is left out.
    expect(joinedCount({ items: [owner, trainer, member('b')], nextCursor: null })).toBe(2);
  });

  it('refuses to answer when the page is truncated', () => {
    expect(joinedCount({ items: [member('owner', true)], nextCursor: 'x|y' })).toBeNull();
  });
});

describe('only gyms the caller staffs reach the console', () => {
  const org = (slug, staffRole) => ({ id: slug, slug, name: slug, staffRole, isMember: true });

  it('drops orgs where the caller is only a member', () => {
    // Every console read 404s for a plain member (membership is not staffing),
    // so listing one would be a door onto an error.
    const orgs = [org('mine', 'owner'), org('theirs', null), org('managed', 'manager')];
    expect(manageableOrgs(orgs).map((o) => o.slug)).toEqual(['mine', 'managed']);
  });

  it('resolves a slug only among those', () => {
    const orgs = [org('mine', 'owner'), org('theirs', null)];
    expect(findOrgBySlug(orgs, 'mine')?.slug).toBe('mine');
    expect(findOrgBySlug(orgs, 'theirs')).toBeNull();
    expect(findOrgBySlug(orgs, 'nope')).toBeNull();
    expect(findOrgBySlug(undefined, 'mine')).toBeNull();
  });
});

describe('member row text', () => {
  it('formats a join date without inventing one', () => {
    expect(formatJoinedAt('2026-08-18T09:00:00.000Z')).toMatch(/2026/);
    expect(formatJoinedAt('nonsense')).toBe('—');
  });

  it('shows an em dash rather than a fabricated group', () => {
    expect(groupLabelText({ groupLabel: 'Morning Batch' })).toBe('Morning Batch');
    expect(groupLabelText({ groupLabel: null })).toBe('—');
    expect(groupLabelText({})).toBe('—');
  });
});

describe('which code the console offers (T3 L-4)', () => {
  const code = (c, over = {}) => ({
    code: c, label: 'Front Desk', paused: false, expiresAt: null, maxUses: null, joined: 0, ...over,
  });

  it('picks the first LIVE one, not merely the first', () => {
    const list = [code('OLDPAU', { paused: true }), code('NEWLIV')];
    expect(codeToShow(list)?.code).toBe('NEWLIV');
  });

  it('falls back to the oldest when none is live, so a gym still sees its code', () => {
    const list = [code('DEADXX', { paused: true })];
    expect(codeToShow(list)?.code).toBe('DEADXX');
  });

  it('answers null for no codes at all, rather than undefined', () => {
    expect(codeToShow([])).toBeNull();
    expect(codeToShow(undefined)).toBeNull();
  });
});

describe('the member-count line stops contradicting itself (T3 L-5)', () => {
  const member = (id, complimentary = false) => ({
    userId: id, displayName: id, joinedAt: '2026-08-18T09:00:00.000Z',
    groupLabel: 'Front Desk', complimentary,
  });

  it('names the one membership as yours on a brand-new gym', () => {
    // "1 member" directly above "nobody has joined yet" is two TRUE sentences
    // that read as a contradiction. Neither number changes; the line says whose.
    expect(memberCountLine({ items: [member('owner', true)], nextCursor: null }, 'owner')).toBe(
      '1 member in the app (you)',
    );
  });

  it('says "(you)" only about the person actually reading it (round 2 Low-3)', () => {
    // The first version INFERRED it from "the single seat is complimentary",
    // which is true today only because nothing can create a non-owner staff
    // member. The day a manager can open this screen, that inference tells them
    // somebody else's seat is theirs.
    const page = { items: [member('owner', true)], nextCursor: null };
    expect(memberCountLine(page, 'a-manager-who-is-not-the-owner')).toBe('1 member in the app');
    // An unknown viewer says LESS, never more — "1 member" is true for everyone.
    expect(memberCountLine(page, null)).toBe('1 member in the app');
    expect(memberCountLine(page)).toBe('1 member in the app');
  });

  it('leaves every other case exactly as it was', () => {
    // The viewer's own seat is theirs whether or not it is complimentary: an owner who
    // trains here holds an ordinary seat since §10.4.
    expect(memberCountLine({ items: [member('a')], nextCursor: null }, 'a')).toBe('1 member in the app (you)');
    expect(memberCountLine({ items: [member('a')], nextCursor: null }, 'b')).toBe('1 member in the app');
    expect(
      memberCountLine({ items: [member('owner', true), member('b')], nextCursor: null }, 'owner'),
    ).toBe('2 members in the app');
    expect(memberCountLine({ items: [member('owner', true)], nextCursor: 'x|y' }, 'owner')).toBe(
      '1+ members in the app',
    );
    expect(memberCountLine(null, 'owner')).toBeNull();
  });
});

describe('the database’s words are not the screen’s words (T3 L-6)', () => {
  it('labels org types and roles', () => {
    expect(orgTypeLabel('gym')).toBe('Gym');
    expect(orgTypeLabel('studio')).toBe('Boutique studio');
    expect(orgTypeLabel('crossfit_box')).toBe('CrossFit');
    expect(orgTypeLabel('yoga_studio')).toBe('Yoga studio');
    expect(orgTypeLabel('pilates_studio')).toBe('Pilates studio');
    expect(orgTypeLabel('personal_trainer')).toBe('Personal trainer');
    expect(roleLabel('owner')).toBe('Owner');
    expect(roleLabel('manager')).toBe('Manager');
    expect(roleLabel('trainer', 'gym')).toBe('Trainer');
  });

  /** §2.2's vocabulary row, and roadmap 2b puts a personal trainer's
   *  assistant on the studio's side: gym Trainer · studio Coach · trainer
   *  Coach. The owner and the manager are the same word everywhere, which is
   *  asserted rather than assumed — it is the reason only one of the three is
   *  looked up. */
  it('calls the third role Trainer at a gym and Coach at a studio or a trainer', () => {
    expect(roleLabel('trainer', 'studio')).toBe('Coach');
    expect(roleLabel('trainer', 'personal_trainer')).toBe('Coach');
    expect(roleLabel('trainer', 'crossfit_box')).toBe('Coach');
    expect(roleLabel('trainer', 'yoga_studio')).toBe('Trainer');
    expect(roleLabel('trainer', 'pilates_studio')).toBe('Instructor');
    // No type in hand — mid-load, or an api older than this bundle — reads as
    // the gym's word, which is what every console said before this card.
    expect(roleLabel('trainer')).toBe('Trainer');
    expect(roleLabel('trainer', 'franchise')).toBe('Trainer');
    for (const type of ['gym', 'studio', 'personal_trainer']) {
      expect(roleLabel('owner', type)).toBe('Owner');
      expect(roleLabel('manager', type)).toBe('Manager');
    }
  });

  it('shows an unknown value as itself rather than relabelling it', () => {
    expect(orgTypeLabel('franchise')).toBe('franchise');
    expect(roleLabel(null)).toBe('');
    // `in` walks the prototype chain — a role of `toString` must not resolve to
    // Object.prototype's method (the shape that bit the badge tier lookup).
    expect(roleLabel('toString')).toBe('toString');
  });
});

describe('how many people are waiting', () => {
  it('counts people, and gets the singular right', () => {
    expect(waitingCountLabel(1)).toBe('1 person waiting');
    expect(waitingCountLabel(4)).toBe('4 people waiting');
    expect(waitingCountLabel(0)).toBe('0 people waiting');
  });

  it('refuses to state a number it was not given', () => {
    // "nobody is waiting" is a claim, and a reader that could not read the
    // count has no business making it — the caller draws nothing on null.
    expect(waitingCountLabel(undefined)).toBeNull();
    expect(waitingCountLabel(null)).toBeNull();
    expect(waitingCountLabel('3')).toBeNull();
    expect(waitingCountLabel(Number.NaN)).toBeNull();
  });
});

// THE WAITING ROOM'S CLOCK, on the screen side (:11385 step 3).
//
// Every test here pins a boundary or a refusal, because the failure mode is a
// screen quoting a number nobody measured — the class the severity rule names
// outright. The clock is passed in rather than taken from the machine, so none
// of these can pass or fail depending on when they run.
describe('how long somebody has been waiting', () => {
  const applied = Date.parse('2026-08-20T09:00:00.000Z');
  const at = (ms) => applied + ms;
  const HOUR = 3600000;
  const DAY = 86400000;

  it('says "today" only on the SAME LOCAL DAY — T3 round 4, Low-1', () => {
    // **THIS TEST USED TO ASSERT THE DEFECT**, and the reasoning under it used
    // to be written in UTC while the suite runs in Asia/Kolkata (round 5,
    // Low-8) — so the times below are the ones a reader of this screen would
    // actually see. Applied 20 Aug 14:30 local; its second case was 23 hours
    // later, 13:30 the NEXT afternoon, and it demanded "Asked today". That is
    // the round-4 Low-1 finding written down as an expectation, which is how a
    // wrong rule survives four reviews. The rule now: a day WORD asks the
    // calendar; a DURATION counts elapsed time.
    expect(waitingForLabel('2026-08-20T09:00:00.000Z', at(0))).toBe('Asked today');
    // 22:30 the same local evening — still the same day, so still today.
    expect(waitingForLabel('2026-08-20T09:00:00.000Z', at(8 * HOUR))).toBe('Asked today');
    // 13:30 the next local afternoon: one calendar day on, whatever the elapsed
    // hours say — and a day word, not a count (round 5, Low-1).
    expect(waitingForLabel('2026-08-20T09:00:00.000Z', at(23 * HOUR))).toBe('Asked yesterday');
  });

  it('counts elapsed days once the day words run out, and gets the singular right', () => {
    // One calendar day is a WORD; the count starts at two, and counts ELAPSED
    // days from there.
    expect(waitingForLabel('2026-08-20T09:00:00.000Z', at(DAY))).toBe('Asked yesterday');
    expect(waitingForLabel('2026-08-20T09:00:00.000Z', at(2 * DAY))).toBe('Waiting 2 days');
    // Counting ELAPSED time and not midnights, on purpose: the server's rule is
    // "has this sat for two days", so a screen counting calendar days could say
    // "2 days" about a row the sweep still considers one — the same question
    // answered two ways. 22 Aug 14:29:59.999 local is two calendar days on and
    // one elapsed day long, and the singular is what it prints.
    expect(waitingForLabel('2026-08-20T09:00:00.000Z', at(2 * DAY - 1))).toBe('Waiting 1 day');
  });

  it('states nothing when it cannot read the date', () => {
    expect(waitingForLabel(undefined, at(DAY))).toBeNull();
    expect(waitingForLabel('not a date', at(DAY))).toBeNull();
    expect(waitingForLabel('2026-08-20T09:00:00.000Z', at(-DAY))).toBeNull();
  });
});

describe('when a request runs out', () => {
  const expires = '2026-09-03T09:00:00.000Z';
  const at = (ms) => Date.parse(expires) + ms;
  const DAY = 86400000;

  it('counts down and never says "in 0 days"', () => {
    expect(expiresInLabel(expires, at(-11 * DAY))).toBe('Expires in 11 days');
    expect(expiresInLabel(expires, at(-2 * DAY))).toBe('Expires in 2 days');
    expect(expiresInLabel(expires, at(-DAY))).toBe('Expires tomorrow');
    expect(expiresInLabel(expires, at(-1))).toBe('Expires today');
  });

  it('says "due to expire" past the deadline, NOT "expired"', () => {
    // The sweep runs nightly, so a request past its date is still PENDING until
    // the job reaches it — and the gym can still confirm it. "Expired" here
    // would be the screen contradicting the Confirm button beside it.
    expect(expiresInLabel(expires, at(1))).toBe('Due to expire');
    expect(expiresInLabel(expires, at(3 * DAY))).toBe('Due to expire');
  });

  it('states nothing when it cannot read the date', () => {
    expect(expiresInLabel(null, at(-DAY))).toBeNull();
    expect(expiresInLabel('soon', at(-DAY))).toBeNull();
  });
});

describe('the mark that says a member asked again', () => {
  const nudged = '2026-08-22T09:00:00.000Z';
  const at = (ms) => Date.parse(nudged) + ms;
  const HOUR = 3600000;

  it('describes what the PERSON did, never a message we sent', () => {
    // There is no email and no push: the nudge ARRIVES as this mark, so the
    // wording may not imply a delivery.
    expect(nudgedLabel(nudged, at(0))).toBe('They asked again in the last hour');
    expect(nudgedLabel(nudged, at(HOUR))).toBe('They asked again 1 hour ago');
    expect(nudgedLabel(nudged, at(5 * HOUR))).toBe('They asked again 5 hours ago');
    expect(nudgedLabel(nudged, at(72 * HOUR))).toBe('They asked again 3 days ago');
  });

  it('measures ELAPSED time and never claims a calendar day — T3 r1 Low-3', () => {
    // 25 hours before Tuesday 00:30 is SUNDAY, so "yesterday" — which this
    // printed — was simply false there. Elapsed wording is true whatever the
    // clock says, and matches how the server measures the same rule.
    expect(nudgedLabel(nudged, at(25 * HOUR))).toBe('They asked again 1 day ago');
    expect(nudgedLabel(nudged, at(47 * HOUR))).toBe('They asked again 1 day ago');
    expect(nudgedLabel(nudged, at(48 * HOUR))).toBe('They asked again 2 days ago');
    // And the bottom bucket makes no claim about "now" either.
    expect(nudgedLabel(nudged, at(59 * 60 * 1000))).toBe('They asked again in the last hour');
  });

  it('states nothing when nobody nudged, or the value is unreadable', () => {
    expect(nudgedLabel(null, at(HOUR))).toBeNull();
    expect(nudgedLabel(undefined, at(HOUR))).toBeNull();
    expect(nudgedLabel('whenever', at(HOUR))).toBeNull();
  });
});

describe('the org-type picker matches what the server will accept', () => {
  it('offers the five kinds of business, and neither a clinic nor a trainer working alone', () => {
    // Kd, 2026-10-16: gym · boutique studio · CrossFit · yoga studio · Pilates studio.
    expect(ORG_TYPE_CHOICES.map((c) => c.value)).toEqual(['gym', 'studio', 'crossfit_box', 'yoga_studio', 'pilates_studio']);
    expect(ORG_TYPE_CHOICES.map((c) => c.value)).toEqual([...createOrgTypeSchema.options]);
    expect(ORG_TYPE_CHOICES.map((c) => c.label)).toEqual(['Gym', 'Boutique studio', 'CrossFit', 'Yoga studio', 'Pilates studio']);
  });

  it("uses a trainer's words — clients, not members — and the gym's for anything unknown", () => {
    expect(orgWords('personal_trainer').people).toBe('clients');
    expect(orgWords('personal_trainer').nameLabel).toBe('Your business name');
    expect(orgWords('gym').people).toBe('members');
    expect(orgWords('gym').nameLabel).toBe('Gym name');
    expect(orgWords('studio').nameLabel).toBe('Studio name');
    // Part 3 §2.2: a studio is on the Clients side with the trainer.
    expect(orgWords('studio').people).toBe('clients');
    // The fallback is measured against the gym's LITERAL words, not against
    // `orgWords('gym')` — an identity would satisfy that comparison.
    expect(orgWords('franchise').nameLabel).toBe('Gym name');
    expect(orgWords('franchise').people).toBe('members');
    expect(orgWords(null).nameLabel).toBe('Gym name');
    expect(orgWords(undefined).nameLabel).toBe('Gym name');
  });
});

describe('which places on the roster cost the gym money (:14953)', () => {
  // Kd found that a trainer looked exactly like somebody occupying a paid seat.
  // The server answers this now, by the same rule the seat cap counts with; the
  // helper's whole job is to READ that answer and to fall back safely when an
  // older API did not send one.
  const row = (extra) => ({ userId: 'u1', displayName: 'X', complimentary: false, ...extra });

  it('reads the server’s answer, whichever way it points', () => {
    expect(seatIsFree(row({ takesSeat: false }))).toBe(true);
    expect(seatIsFree(row({ takesSeat: true }))).toBe(false);
  });

  it('believes the server OVER the old flag when the two disagree', () => {
    // This is the case Kd found: a staff member has `complimentary: false` (they
    // did join — :14401 is why that flag must not be touched) and takes no seat.
    expect(seatIsFree(row({ complimentary: false, takesSeat: false }))).toBe(true);
    // And the mirror, so the test cannot pass by always preferring "free".
    expect(seatIsFree(row({ complimentary: true, takesSeat: true }))).toBe(false);
  });

  it('falls back to the old flag when the server sent no answer', () => {
    // An API older than this web build (:12660's expand-then-contract window).
    // The fallback is exactly the behaviour that shipped before this card.
    expect(seatIsFree(row({ complimentary: true }))).toBe(true);
    expect(seatIsFree(row({ complimentary: false }))).toBe(false);
    // A non-boolean is not an answer, so it does not count as one.
    expect(seatIsFree(row({ complimentary: true, takesSeat: 'no' }))).toBe(true);
  });

  it('claims nothing about a row it cannot read', () => {
    // A badge is a claim, and "this place is free" is the direction that costs a
    // gym money, so an unreadable row gets no badge.
    expect(seatIsFree(null)).toBe(false);
    expect(seatIsFree(undefined)).toBe(false);
    expect(seatIsFree('Kd Owner')).toBe(false);
    expect(seatIsFree({})).toBe(false);
  });
});

/** T3 round 1 C/H-1. **`canRemoveMembers` had NO direct test at all** — its
 *  sibling `canManageCodes` had one, which is the asymmetry the whole finding is
 *  about: two functions written the same way for the same reason, and only one
 *  of them watched. Both now ask for the POWER rather than the job title. */
describe('canRemoveMembers', () => {
  it('asks for the POWER, so a trainer who was GIVEN it is allowed', () => {
    expect(canRemoveMembers(['members.read', 'codes.invite', 'members.remove'])).toBe(true);
  });

  it('still refuses the default trainer (§4.3 "Remove hidden")', () => {
    expect(canRemoveMembers(ROLE_PRIVILEGES.trainer)).toBe(false);
  });

  it('grants the roles §2.2 always granted, through their default sets', () => {
    expect(canRemoveMembers(ROLE_PRIVILEGES.owner)).toBe(true);
    expect(canRemoveMembers(ROLE_PRIVILEGES.manager)).toBe(true);
  });

  it('refuses anything that is not a set of powers', () => {
    expect(canRemoveMembers([])).toBe(false);
    expect(canRemoveMembers(null)).toBe(false);
    expect(canRemoveMembers(undefined)).toBe(false);
    // A role name is what every call site used to pass. It must fail CLOSED
    // rather than be mistaken for a power.
    expect(canRemoveMembers('owner')).toBe(false);
    expect(canRemoveMembers(['owner'])).toBe(false);
  });
});

/** The one place the console decides what an ABSENT `privileges` field means,
 *  and the three answers are deliberately different from one another. */
describe('viewerPrivileges', () => {
  it('uses the set the server sent', () => {
    expect(viewerPrivileges({ staffRole: 'trainer', privileges: ['codes.manage'] })).toEqual([
      'codes.manage',
    ]);
  });

  it('falls back to the ROLE when the field is absent — the deploy window', () => {
    // An api older than this bundle sends no field. Falling back to "nothing"
    // would strip a real manager's controls the moment the web deployed first,
    // which is the failure `.optional()` exists to prevent (:12660).
    expect(viewerPrivileges({ staffRole: 'manager' })).toEqual(ROLE_PRIVILEGES.manager);
    expect(viewerPrivileges({ staffRole: 'trainer' })).toEqual(ROLE_PRIVILEGES.trainer);
  });

  it('treats an EMPTY array as a real answer, not as "ask the role"', () => {
    // Somebody hand-narrowed to nothing has been narrowed to nothing. Falling
    // back here would hand back exactly what an owner had just removed.
    expect(viewerPrivileges({ staffRole: 'manager', privileges: [] })).toEqual([]);
  });

  it('gives nothing to somebody who staffs no gym', () => {
    expect(viewerPrivileges({ staffRole: null })).toEqual([]);
    expect(viewerPrivileges(null)).toEqual([]);
    expect(viewerPrivileges(undefined)).toEqual([]);
  });
});

// ROADMAP 3a-vi-b: why a member is not on the gym's list, in the gym's words.
describe('offListView', () => {
  it('says nothing about somebody who is on the list', () => {
    expect(offListView(undefined)).toBeNull();
  });
  it("never says 'taken off' about somebody who was never on a list", () => {
    const view = offListView({ reason: 'never_listed', at: null, sameEmailName: null });
    expect(view).toEqual({ line: 'Not on your list · not on any list you have imported', sameEmail: null, sameEmailEntryId: null, button: 'Add to your list' });
  });
  it('round one of 5b-v-c, L4: a member with no name at their address is still named and can be opened', () => {
    const view = offListView({ reason: 'never_listed', at: null, sameEmailName: '', sameEmailEntryId: '88888888-8888-4888-8888-888888888888' });
    expect(view.sameEmail).toBe('Someone on your list has the same email');
    expect(view.sameEmailEntryId).toBe('88888888-8888-4888-8888-888888888888');
  });
  it('says when their record came off, and who else on the list has their address', () => {
    const view = offListView({ reason: 'taken_off', at: '2026-09-25T09:00:00.000Z', sameEmailName: 'Arjun Shah', sameEmailEntryId: '88888888-8888-4888-8888-888888888888' });
    expect(view.line).toBe(`Not on your list · taken off ${formatJoinedAt('2026-09-25T09:00:00.000Z')}`);
    expect(view.sameEmail).toBe('Arjun Shah on your list has the same email');
    expect(view.sameEmailEntryId).toBe('88888888-8888-4888-8888-888888888888');
    expect(view.button).toBe('Put back on your list');
  });
  it('somebody who dropped off without a record of their own taken off was on an earlier list', () => {
    const view = offListView({ reason: 'no_longer_listed', at: null, sameEmailName: null });
    expect(view.line).toBe('Not on your list · was on an earlier list');
    // Nothing of theirs was taken off, so there is nothing to put back.
    expect(view.button).toBe('Add to your list');
  });
});
