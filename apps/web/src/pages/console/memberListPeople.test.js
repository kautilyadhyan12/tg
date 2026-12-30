// The gym's own list on the Members screen (ROADMAP 5b-i): what a filter sends, what a
// row says about an invitation, and what a form sends back.
import { describe, expect, it } from 'vitest';
import {
  MEMBER_APP_WORDS,
  MEMBER_INVITE_EMAIL_REASON_WORDS,
  memberInvitePreviewQuerySchema,
  memberInviteRequestSchema,
  memberListEntryDetailSchema,
  memberListEntriesQuerySchema,
  memberListFilterSchema,
} from '@app/shared';
import {
  EMPTY_FILTERS,
  HELD_ANSWERS,
  filtersAreEmpty,
  keptListedLine,
  overSignWords,
  activeFilters,
  appAnswers,
  appView,
  compareRecords,
  mergePreview,
  entriesQueryString,
  formFrom,
  goneWords,
  gymToday,
  handEditedWords,
  inputFrom,
  invitationView,
  inviteBody,
  inviteQueryString,
  matchDetailWords,
  mayBeOnListWords,
  patchFrom,
  personInviteAction,
  inviteAgeOf,
  inviteWhyNot,
  underAgeWhen,
  pageTickState,
  rowCells,
  rowWords,
  selectedInviteSummary,
  selectionFilter,
  skippedLines,
  toggleApp,
  toggleWord,
  untickFromAll,
} from './memberListPeople';
import { FIELD_LABELS } from './memberListView';
import CONTRACT from '../../../../../packages/shared/test/fixtures/mergeContract.json';

const FIELDS = [
  { key: 'locker', label: 'Locker' },
  { key: 'notes_2', label: 'Coach' },
];

const entry = (over = {}) =>
  memberListEntryDetailSchema.parse({
    entryId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    fullName: 'Ada Lovelace',
    email: 'ada@members.example',
    phone: '+447700900123',
    memberNumber: null,
    status: 'Active',
    membershipType: 'Gold',
    joinedOn: '2025-01-04',
    endsOn: '2026-10-03',
    endsOnKind: 'renews',
    paymentStatus: null,
    dateOfBirth: null,
    formerAt: null,
    source: 'upload',
    inApp: false,
    invitation: null,
    app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Not invited yet', lineTone: 'plain' },
    extra: [{ key: 'locker', label: 'Locker', value: '12' }],
    handEdited: [],
    members: [],
    ...over,
  });

/** Read a query string back the way the server does: repeated keys become a list. */
function serverReads(qs) {
  const out = {};
  for (const [k, v] of new URLSearchParams(qs)) {
    if (k in out) out[k] = [].concat(out[k], v);
    else out[k] = v;
  }
  return memberListEntriesQuerySchema.parse(out);
}

describe('the query a filter sends', () => {
  it('sends nothing for the whole list', () => {
    expect(entriesQueryString(EMPTY_FILTERS)).toBe('');
  });

  it('sends a word ticked twice as two keys, which the server reads as a list', () => {
    let f = toggleWord(EMPTY_FILTERS, 'status', 'Active');
    f = toggleWord(f, 'status', 'Frozen');
    expect(serverReads(entriesQueryString(f)).status).toEqual(['Active', 'Frozen']);
  });

  it('sends "no status" as an empty value, which is how the server names the people with none', () => {
    const f = toggleWord(EMPTY_FILTERS, 'status', '');
    expect(entriesQueryString(f)).toBe('status=');
    expect(serverReads(entriesQueryString(f)).status).toBe('');
  });

  it('unticks a word ticked in another case or spacing, as the server folds them', () => {
    const f = toggleWord(toggleWord(EMPTY_FILTERS, 'status', 'Active'), 'status', ' active ');
    expect(f.status).toEqual([]);
  });

  it('keeps the three kinds apart and sends the App words and the search', () => {
    let f = toggleWord(EMPTY_FILTERS, 'membershipType', 'Gold');
    f = toggleWord(f, 'paymentStatus', 'Overdue');
    f = { ...toggleApp(toggleApp(f, 'invited'), 'needs_check'), query: '  ada ' };
    expect(serverReads(entriesQueryString(f))).toEqual({
      app: ['invited', 'needs_check'],
      membershipType: 'Gold',
      paymentStatus: 'Overdue',
      query: 'ada',
    });
    expect(toggleApp(f, 'invited').app).toEqual(['needs_check']);
  });

  it('asks for past members only, and never mixes in chips that count the current list', () => {
    const f = { ...toggleWord(EMPTY_FILTERS, 'status', 'Active'), app: ['in_app'], records: 'former' };
    expect(serverReads(entriesQueryString(f))).toEqual({ records: 'former' });
  });

  it('passes the cursor back as it came', () => {
    expect(serverReads(entriesQueryString(EMPTY_FILTERS, 'opaque:1')).cursor).toBe('opaque:1');
  });
});

describe('the members whose membership is over (21c-iii)', () => {
  const WORDS = { people: 'members', person: 'member' };
  const over = { ...EMPTY_FILTERS, over: true };

  it('asks the server for only those people, and Select all asks for the same', () => {
    expect(entriesQueryString(over)).toBe('membership=over');
    expect(memberListEntriesQuerySchema.safeParse(Object.fromEntries(new URLSearchParams(entriesQueryString(over)))).success).toBe(true);
    expect(selectionFilter(over)).toEqual({ membership: 'over' });
    expect(memberListFilterSchema.safeParse(selectionFilter(over)).success).toBe(true);
    // With a status ticked as well, both are sent.
    expect(entriesQueryString({ ...over, status: ['Ended'] })).toBe('status=Ended&membership=over');
    // Past members are never asked for by it.
    expect(entriesQueryString({ ...over, records: 'former' })).toBe('records=former');
    expect(selectionFilter({ ...over, records: 'former' })).toEqual({ records: 'former' });
  });

  it('is a filter: the list is not the whole list, and its pill takes off only itself', () => {
    expect(filtersAreEmpty(over)).toBe(false);
    expect(filtersAreEmpty(EMPTY_FILTERS)).toBe(true);
    const pills = activeFilters({ ...over, status: ['Ended'] }, WORDS);
    expect(pills.map((p) => p.text)).toEqual(['Membership ended or cancelled', 'Ended']);
    expect(pills[0].without).toEqual({ ...EMPTY_FILTERS, status: ['Ended'] });
    expect(activeFilters(EMPTY_FILTERS, WORDS)).toEqual([]);
  });

  it('the sign reads as a sentence for one and for many, for a studio, and for a gym that can only read', () => {
    expect(overSignWords(3, WORDS)).toEqual({
      title: '3 memberships have ended or been cancelled',
      button: 'Review them',
      detail: 'These members are still on your member list. Reports already counts them as having left.',
      owingLine: null,
      owingButton: null,
    });
    expect(overSignWords(1, WORDS)).toMatchObject({
      title: '1 membership has ended or been cancelled',
      button: 'Review it',
      detail: 'This member is still on your member list. Reports already counts them as having left.',
    });
    expect(overSignWords(1200, { people: 'clients', person: 'client' })).toMatchObject({
      title: '1,200 memberships have ended or been cancelled',
      button: 'Review them',
      detail: 'These clients are still on your client list. Reports already counts them as having left.',
    });
    expect(overSignWords(3, WORDS, { inView: true })).toMatchObject({
      title: '3 memberships have ended or been cancelled',
      button: null,
      detail: 'For each member, renew their membership, remove them from your list, or keep them on it. To do the same for several at once, tick them first.',
    });
    expect(overSignWords(3, WORDS, { readOnly: true }).button).toBe('View list');
    // Shown who, and told nothing it cannot do.
    expect(overSignWords(3, WORDS, { inView: true, readOnly: true })).toMatchObject({
      title: '3 memberships have ended or been cancelled',
      button: null,
      detail: 'These members are still on your member list. Reports already counts them as having left.',
    });
  });

  it('the sign says who is held back because they owe, with a button that shows them; alone, the sign is about them', () => {
    const first = 'Record the payment or void the bill on their page first.';
    expect(overSignWords(3, WORDS, { owing: 2 })).toMatchObject({
      title: '3 memberships have ended or been cancelled',
      button: 'Review them',
      owingLine: `2 more members have a membership that is over and still owe a payment, so are not counted above. ${first}`,
      owingButton: 'Show these members',
    });
    expect(overSignWords(3, WORDS, { owing: 1 })).toMatchObject({
      owingLine: `1 more member has a membership that is over and still owes a payment, so is not counted above. ${first}`,
      owingButton: 'Show this member',
    });
    // Nobody owes: nothing is said of it.
    expect(overSignWords(3, WORDS)).toMatchObject({ owingLine: null, owingButton: null });
    // Their own list is on screen: the button has done its job.
    expect(overSignWords(3, WORDS, { owing: 2, owingInView: true })).toMatchObject({
      owingButton: null,
      owingLine: `The list below shows the 2 members whose membership is over and who still owe a payment. ${first}`,
    });
    expect(overSignWords(3, WORDS, { owing: 1, owingInView: true, readOnly: true }).owingLine).toBe(
      'The list below shows the 1 member whose membership is over and who still owes a payment.',
    );
    // The sign's own list is shown: they are still not counted above, and the line says only that.
    expect(overSignWords(3, WORDS, { owing: 2, inView: true }).owingLine).toBe(
      `2 more members have a membership that is over and still owe a payment, so are not counted above. ${first}`,
    );
    // Nobody else to review: the sign is about them alone, and says what to do first.
    expect(overSignWords(0, WORDS, { owing: 2 })).toEqual({
      title: '2 members with a membership that is over still owe a payment',
      button: null,
      detail: `${first} After that you can renew them, remove them from your list, or keep them on it, here.`,
      owingLine: null,
      owingButton: 'Show these members',
    });
    expect(overSignWords(0, WORDS, { owing: 1 }).title).toBe('1 member with a membership that is over still owes a payment');
    expect(overSignWords(0, { people: 'clients', person: 'client' }, { owing: 1200 })).toMatchObject({
      title: '1,200 clients with a membership that is over still owe a payment',
      owingButton: 'Show these clients',
    });
    // A gym that can only read is told the fact, and nothing it cannot do.
    expect(overSignWords(0, WORDS, { owing: 2, readOnly: true }).detail).toBe('They are still on your member list.');
    expect(overSignWords(3, WORDS, { owing: 2, readOnly: true }).owingLine).toBe(
      '2 more members have a membership that is over and still owe a payment, so are not counted above.',
    );
  });

  it('the list of people who owe is its own filter, asked of the server by its own word', () => {
    const owing = { ...EMPTY_FILTERS, overOwing: true };
    expect(entriesQueryString(owing)).toBe('membership=over_owing');
    expect(memberListEntriesQuerySchema.safeParse(Object.fromEntries(new URLSearchParams(entriesQueryString(owing)))).success).toBe(true);
    expect(selectionFilter(owing)).toEqual({ membership: 'over_owing' });
    expect(memberListFilterSchema.safeParse(selectionFilter(owing)).success).toBe(true);
    expect(filtersAreEmpty(owing)).toBe(false);
    const pills = activeFilters(owing, WORDS);
    expect(pills.map((p) => p.text)).toEqual(['Membership over, payment due']);
    expect(pills[0].without).toEqual(EMPTY_FILTERS);
    expect(entriesQueryString({ ...owing, records: 'former' })).toBe('records=former');
  });

  it('Keep on list says who stays and where to find them, and says truly why anybody was left as they are', () => {
    const find = 'You can still find them with Filter, under Status.';
    const done = (kept, already, notOver) => ({ kept, already, notOver });
    expect(keptListedLine(done(1, 0, 0), WORDS, 'Kit Kept')).toBe(`Kit Kept stays on your list and is no longer counted here. ${find}`);
    expect(keptListedLine(done(1, 0, 0), WORDS)).toBe(`1 member stays on your list and is no longer counted here. ${find}`);
    expect(keptListedLine(done(1500, 0, 0), WORDS)).toBe(`1,500 members stay on your list and are no longer counted here. ${find}`);
    // A colleague got there first: kept already, which is never "not over any more".
    expect(keptListedLine(done(0, 1, 0), WORDS, 'Kit Kept')).toBe('Nothing was changed. 1 was already kept on your list.');
    expect(keptListedLine(done(0, 3, 0), WORDS)).toBe('Nothing was changed. 3 were already kept on your list.');
    // Removed, renewed or owing since the page was read: no longer on this list, whichever it was.
    expect(keptListedLine(done(0, 0, 1), WORDS, 'Kit Kept')).toBe('Nothing was changed. 1 is no longer on this list.');
    expect(keptListedLine(done(0, 0, 4), WORDS)).toBe('Nothing was changed. 4 are no longer on this list.');
    expect(keptListedLine(done(2, 1, 3), WORDS)).toBe(
      `2 members stay on your list and are no longer counted here. ${find} 1 was already kept on your list. 3 are no longer on this list.`,
    );
    // An answer from before the server said who was kept already still reads.
    expect(keptListedLine({ kept: 1, notOver: 0 }, WORDS, 'Kit Kept')).toBe(`Kit Kept stays on your list and is no longer counted here. ${find}`);
    expect(keptListedLine(done(0, 1, 0), WORDS)).not.toMatch(/not over/);
  });
});

describe("how a row shows the server's App word (spec Part 3 §18.4)", () => {
  const app = (over) => ({ at: null, line: null, lineTone: 'plain', ...over });
  const TODAY = '2026-09-27';

  it.each([
    ['in the app', app({ word: 'in_app', tone: 'green' }), { text: 'In the app', tag: 'c-tag-good', plain: null, note: null }],
    [
      'in the app under another name: a line to check, under the row',
      app({ word: 'in_app', tone: 'green', line: 'Signed up in the app as Dan Wu. Check this is them.', lineTone: 'amber' }),
      { text: 'In the app', tag: 'c-tag-good', plain: null, note: 'Signed up in the app as Dan Wu. Check this is them.' },
    ],
    [
      'wrong email: a red line to check',
      app({ word: 'not_in_app', tone: 'grey', line: 'Whoever gets email at x says they are not Jacob.', lineTone: 'red' }),
      { text: 'Not in the app', tag: 'c-tag-plain', plain: null, note: 'Whoever gets email at x says they are not Jacob.' },
    ],
    [
      'removed, the day on their page',
      app({ word: 'not_in_app', tone: 'grey', line: 'Removed from app', at: '2026-09-26T09:30:00.000Z' }),
      { text: 'Not in the app', tag: 'c-tag-plain', plain: 'Removed from app · 26 Sep', note: null },
    ],
    [
      'invited, the day on their page',
      app({ word: 'invited', tone: 'grey', line: 'Invitation sent', at: '2026-09-22T10:00:00.000Z' }),
      { text: 'Invited', tag: 'c-tag-plain', plain: 'Invitation sent · 22 Sep', note: null },
    ],
    ['no email, on their page', app({ word: 'not_in_app', tone: 'grey', line: 'No email address' }), { text: 'Not in the app', tag: 'c-tag-plain', plain: 'No email address', note: null }],
    [
      'an email that went and did not arrive: an amber line to check',
      app({ word: 'invited', tone: 'grey', line: "This email bounced: the address doesn't take email. Check it with the person.", lineTone: 'amber' }),
      { text: 'Invited', tag: 'c-tag-plain', plain: null, note: "This email bounced: the address doesn't take email. Check it with the person." },
    ],
    [
      'an invitation email that never went: not in the app, with an amber line to check',
      app({ word: 'not_in_app', tone: 'grey', line: "The invitation email wasn't sent: emails to this address bounce.", lineTone: 'amber' }),
      { text: 'Not in the app', tag: 'c-tag-plain', plain: null, note: "The invitation email wasn't sent: emails to this address bounce." },
    ],
    [
      'a removal last year keeps its year',
      app({ word: 'not_in_app', tone: 'grey', line: 'Removed from app', at: '2025-03-02T12:00:00.000Z' }),
      { text: 'Not in the app', tag: 'c-tag-plain', plain: 'Removed from app · 2 Mar 2025', note: null },
    ],
  ])('%s', (_name, given, expected) => {
    const view = appView(given, TODAY);
    expect({ text: view.text, tag: view.tag, plain: view.plain, note: view.note }).toEqual(expected);
  });

  it('each of the three words has its own text and a tag colour', () => {
    for (const word of ['in_app', 'invited', 'not_in_app']) {
      for (const tone of ['green', 'amber', 'red', 'grey']) {
        const view = appView(app({ word, tone }), TODAY);
        expect(view.text, word).toBe(MEMBER_APP_WORDS[word]);
        expect(view.tag, `${word} ${tone}`).toMatch(/^c-tag-(good|warn|bad|plain)$/);
      }
    }
  });

  it("a person's page reads the same word", () => {
    const view = invitationView(entry({ app: app({ word: 'not_in_app', tone: 'grey', line: 'Check the address.', lineTone: 'red' }) }), TODAY);
    expect(view).toEqual({ tag: 'Not in the app', tone: 'plain', detail: 'Check the address.', line: null, place: null });
  });

  it("the line about the gym's name carries the place to change it, and no other line does (23d-ii)", () => {
    // Read from the email's own reason, never from the sentence: every reason keeps one
    // sentence here, so only the reason can tell them apart.
    const line = 'One sentence for every reason.';
    const waiting = (email, state = 'pending') => ({ state, invitedAt: '2026-10-01T09:00:00.000Z', email, sentAgain: 0 });
    const sent = (reason, state = 'skipped') => ({ state, reason, at: '2026-10-01T09:00:05.000Z', result: null });
    const amber = app({ word: 'not_in_app', tone: 'grey', line, lineTone: 'amber' });
    const place = (over) => invitationView(entry({ app: amber, ...over }), TODAY).place;
    expect(place({ invitation: waiting(sent('gym_name')) })).toBe('gymName');
    expect(place({ invitation: waiting(sent('gym_name', 'failed')) })).toBe('gymName');
    for (const reason of Object.keys(MEMBER_INVITE_EMAIL_REASON_WORDS)) {
      if (reason !== 'gym_name') expect(place({ invitation: waiting(sent(reason)) }), reason).toBeNull();
    }
    // No email, one that went or is on its way, an invitation no longer waiting, no invitation.
    expect(place({ invitation: waiting(null) })).toBeNull();
    expect(place({ invitation: waiting({ state: 'sent', reason: null, at: '2026-10-01T09:00:05.000Z', result: null }) })).toBeNull();
    expect(place({ invitation: waiting({ state: 'queued', reason: null, at: '2026-10-01T09:00:05.000Z', result: null }) })).toBeNull();
    expect(place({ invitation: null })).toBeNull();
    // Waiting for a place: the warning is the full plan's, so the button is not under it.
    expect(place({ app: app({ word: 'invited', tone: 'amber', line, lineTone: 'amber' }), invitation: waiting(sent('gym_name')) })).toBeNull();
    expect(place({ invitation: { ...waiting(sent('gym_name')), waitingSince: '2026-10-02T09:00:00.000Z' } })).toBeNull();
    // A line that only explains is not shown as a warning, so it has no button.
    expect(place({ app: app({ word: 'not_in_app', tone: 'grey', line, lineTone: 'plain' }), invitation: waiting(sent('gym_name')) })).toBeNull();
  });

  it("names the gym's own words on the row, and since when a past member is one", () => {
    expect(rowWords(entry({ paymentStatus: 'Paid' }), TODAY)).toEqual(['Active', 'Gold', 'Renews 3 Oct', 'Paid']);
    expect(rowWords(entry({ endsOn: '2026-08-31', endsOnKind: 'ends' }), TODAY)).toEqual(['Active', 'Gold', 'Ended 31 Aug']);
    expect(rowWords(entry({ endsOn: '2027-01-31', endsOnKind: 'ends' }), TODAY)).toEqual(['Active', 'Gold', 'Ends 31 Jan 2027']);
    expect(rowWords(entry({ formerAt: '2026-09-03T10:00:00.000Z' }), TODAY)).toEqual(['Past member since 3 Sep 2026']);
    // A past member who left a bill unpaid (18a-ii): the row says so, whatever the gym's file said of payment.
    const owing = entry({ formerAt: '2026-09-03T10:00:00.000Z', owedSince: '2026-08-01', paymentStatus: 'Paid' });
    expect(rowCells(owing, TODAY)).toMatchObject({ payment: 'Payment due', owes: true });
    // Past members are found by the one word: it is sent with the past list and with Select all, and nothing else of the kind is.
    const pastOwing = { ...EMPTY_FILTERS, records: 'former', paymentStatus: ['Payment due'], status: ['Active'] };
    expect(entriesQueryString(pastOwing, null)).toBe('records=former&paymentStatus=Payment+due');
    expect(selectionFilter(pastOwing)).toEqual({ records: 'former', paymentStatus: ['Payment due'] });
    expect(selectionFilter({ ...EMPTY_FILTERS, records: 'former' })).toEqual({ records: 'former' });
    // Said once, by the tag the row draws from that; the line of words under the name stays as it was.
    expect(rowWords(owing, TODAY)).toEqual(['Past member since 3 Sep 2026']);
    expect(rowCells(entry({ formerAt: '2026-09-03T10:00:00.000Z', owedSince: null, paymentStatus: 'Paid' }), TODAY)).toMatchObject({ payment: 'Paid', owes: false });
  });
});

// 23a-i. The worst thing a row could say: "Paid", from the gym's old file, about somebody
// who owes on a membership they hold here.
describe('a row for somebody who holds a membership in the app (23a-i)', () => {
  const TODAY = '2026-09-27';
  const held = (over = {}) => ({ status: 'active', memberships: ['Gold Monthly'], day: { what: 'renews', on: '2026-11-06' }, payment: { state: 'paid' }, ...over });

  it("reads what the membership says, never the record's own words", () => {
    const e = entry({ status: 'Expired', membershipType: 'Gold', paymentStatus: 'Paid', held: held({ payment: { state: 'due', since: '2026-09-20' } }) });
    expect(rowCells(e, TODAY)).toEqual({ status: 'Active', membership: 'Gold Monthly', ends: 'Renews 6 Nov', payment: 'Payment due', owes: true, overdue: false });
    expect(rowWords(e, TODAY)).toEqual(['Active', 'Gold Monthly', 'Renews 6 Nov', 'Payment due']);
  });

  it("says every state in the words of the person's own page", () => {
    // [what the server says they hold, the four cells, a payment is owed now]
    const cases = [
      [held(), ['Active', 'Gold Monthly', 'Renews 6 Nov', 'Paid'], false],
      [held({ memberships: ['Gold Monthly', 'PT 10'] }), ['Active', 'Gold Monthly +1', 'Renews 6 Nov', 'Paid'], false],
      [held({ memberships: ['A', 'B', 'C'] }), ['Active', 'A +2', 'Renews 6 Nov', 'Paid'], false],
      [held({ day: { what: 'ends', on: '2027-01-03' } }), ['Active', 'Gold Monthly', 'Ends 3 Jan 2027', 'Paid'], false],
      [held({ day: null, payment: { state: 'free' } }), ['Active', 'Gold Monthly', null, 'Free'], false],
      [held({ status: 'frozen', day: { what: 'frozen', on: '2026-09-09' }, payment: { state: 'due', since: null } }), ['Frozen', 'Gold Monthly', 'Frozen since 9 Sep', 'Payment due'], true],
      // A payment whose day has not come is not owed: never the word staff chase people by.
      [held({ status: 'upcoming', day: { what: 'starts', on: '2026-10-20' }, payment: { state: 'later', on: '2026-10-20' } }), ['Not started', 'Gold Monthly', 'Starts 20 Oct', 'Not due yet'], false],
      [held({ memberships: ['Gold Monthly', 'Annual'], payment: { state: 'later', on: '2026-10-20' } }), ['Active', 'Gold Monthly +1', 'Renews 6 Nov', 'Not due yet'], false],
      [held({ payment: { state: 'due', since: TODAY } }), ['Active', 'Gold Monthly', 'Renews 6 Nov', 'Payment due'], true],
      [held({ status: 'cancelled', day: { what: 'cancelled', on: '2026-09-03' }, payment: null }), ['Cancelled', 'Gold Monthly', 'Cancelled 3 Sep', null], false],
      [held({ status: 'ended', day: { what: 'ended', on: '2026-08-31' }, payment: null }), ['Ended', 'Gold Monthly', 'Ended 31 Aug', null], false],
      [held({ status: 'ended', day: { what: 'ended', on: null }, payment: null }), ['Ended', 'Gold Monthly', null, null], false],
    ];
    for (const [says, [status, membership, ends, payment], owes] of cases) {
      expect(rowCells(entry({ held: says }), TODAY), JSON.stringify(says)).toEqual({ status, membership, ends, payment, owes, overdue: false });
    }
  });

  it("reads the gym's own words for somebody who holds nothing here, an empty one as none", () => {
    expect(rowCells(entry({ paymentStatus: 'Paid' }), TODAY)).toEqual({ status: 'Active', membership: 'Gold', ends: 'Renews 3 Oct', payment: 'Paid', owes: false, overdue: false });
    expect(rowCells(entry({ status: null, membershipType: '', endsOn: null, endsOnKind: null }), TODAY)).toEqual({ status: null, membership: null, ends: null, payment: null, owes: false, overdue: false });
  });

  // 17i-ii. The server says whose oldest bill reads Overdue on their page; the row only says it.
  it('says Overdue where the server says so, and only where the row would say Payment due', () => {
    const owing = held({ payment: { state: 'due', since: '2026-09-01' } });
    expect(rowCells(entry({ held: owing, overdue: true }), TODAY)).toEqual({ status: 'Active', membership: 'Gold Monthly', ends: 'Renews 6 Nov', payment: 'Overdue', owes: true, overdue: true });
    expect(rowWords(entry({ held: owing, overdue: true }), TODAY)).toEqual(['Active', 'Gold Monthly', 'Renews 6 Nov', 'Overdue']);
    expect(rowCells(entry({ held: owing, overdue: false }), TODAY)).toMatchObject({ payment: 'Payment due', overdue: false });
    expect(rowCells(entry({ held: owing }), TODAY)).toMatchObject({ payment: 'Payment due', overdue: false });
    // Never over a row that does not owe, whatever is sent.
    expect(rowCells(entry({ held: held(), overdue: true }), TODAY)).toMatchObject({ payment: 'Paid', overdue: false });
    expect(rowCells(entry({ paymentStatus: 'Paid', overdue: true }), TODAY)).toMatchObject({ payment: 'Paid', overdue: false });
    // A past member who left a bill unpaid.
    const past = { formerAt: '2026-09-03T10:00:00.000Z', owedSince: '2026-08-01', paymentStatus: 'Paid' };
    expect(rowCells(entry({ ...past, overdue: true }), TODAY)).toMatchObject({ payment: 'Overdue', owes: true, overdue: true });
    expect(rowCells(entry({ ...past, overdue: false }), TODAY)).toMatchObject({ payment: 'Payment due', owes: true, overdue: false });
  });
});

describe('what the form sends', () => {
  it('sends only the boxes staff changed, so nothing untouched is marked as changed by hand', () => {
    const e = entry();
    const form = { ...formFrom(e, FIELDS), phone: '+447700900999' };
    expect(patchFrom(form, e, FIELDS)).toEqual({ phone: '+447700900999' });
  });

  it('sends nothing when nothing changed, spaces included', () => {
    const e = entry();
    const form = { ...formFrom(e, FIELDS), fullName: '  Ada Lovelace ' };
    expect(patchFrom(form, e, FIELDS)).toEqual({});
  });

  it('empties a cleared box with null, and clears the end date with its word', () => {
    const e = entry();
    const form = { ...formFrom(e, FIELDS), email: '', endsOn: '' };
    expect(patchFrom(form, e, FIELDS)).toEqual({ email: null, endsOn: null, endsOnKind: null });
  });

  it('sends a changed "ends or renews" on its own', () => {
    const e = entry();
    const form = { ...formFrom(e, FIELDS), endsOnKind: 'ends' };
    expect(patchFrom(form, e, FIELDS)).toEqual({ endsOnKind: 'ends' });
  });

  it("sends a change to the gym's own column under its own key, and \"\" to empty it", () => {
    const e = entry();
    const form = formFrom(e, FIELDS);
    form.extra = { locker: '', notes_2: 'Sam' };
    expect(patchFrom(form, e, FIELDS)).toEqual({ extra: { locker: '', notes_2: 'Sam' } });
  });

  it('adds with every box filled in and none of the empty ones', () => {
    const form = { ...formFrom(null, FIELDS), fullName: ' Bea ', email: 'bea@members.example', endsOn: '2027-01-01', endsOnKind: 'renews' };
    form.extra.locker = '7';
    expect(inputFrom(form)).toEqual({
      fullName: 'Bea',
      email: 'bea@members.example',
      endsOn: '2027-01-01',
      endsOnKind: 'renews',
      extra: { locker: '7' },
    });
  });

  it('names the fields changed by hand, the gym columns under their own heading', () => {
    expect(handEditedWords(entry({ handEdited: ['phone', 'extra:locker'] }), FIELDS, FIELD_LABELS)).toEqual(['Phone', 'Locker']);
  });

  // 23a-ii: where a membership is picked or held, the list's own words for it are not asked.
  it('a box the form does not show sends nothing, whatever it holds', () => {
    const typed = { ...formFrom(null, FIELDS), fullName: 'Bea', status: 'Active', membershipType: 'Gold', paymentStatus: 'Paid', endsOn: '2027-01-01', endsOnKind: 'renews', joinedOn: '2026-01-05' };
    expect(inputFrom(typed, HELD_ANSWERS)).toEqual({ fullName: 'Bea', joinedOn: '2026-01-05' });
    const e = entry();
    const changed = { ...formFrom(e, FIELDS), phone: '+447700900999', status: 'Frozen', membershipType: 'Silver', paymentStatus: 'Overdue', endsOn: '', endsOnKind: 'ends' };
    expect(patchFrom(changed, e, FIELDS, HELD_ANSWERS)).toEqual({ phone: '+447700900999' });
    // Shown, every one of them is sent, as before.
    expect(Object.keys(patchFrom(changed, e, FIELDS)).sort()).toEqual(['endsOn', 'endsOnKind', 'membershipType', 'paymentStatus', 'phone', 'status']);
  });

  it('the app answers for a person exactly where their row reads what they hold', () => {
    expect(appAnswers(entry())).toBe(false);
    expect(appAnswers(entry({ held: null }))).toBe(false);
    expect(appAnswers(null)).toBe(false);
    expect(appAnswers(entry({ held: { status: 'cancelled', memberships: ['Gold Monthly'], day: null, payment: null } }))).toBe(true);
    // The four things a row reads from a membership, and no others.
    expect([...HELD_ANSWERS].sort()).toEqual(['endsOn', 'membershipType', 'paymentStatus', 'status']);
  });
});

describe('the "Showing:" line', () => {
  const WORDS = { people: 'members', person: 'member' };

  it('names each ticked word, "no status" in words, and the App words; each pill takes off only itself', () => {
    let f = toggleWord(EMPTY_FILTERS, 'status', 'Frozen');
    f = toggleWord(f, 'status', '');
    f = { ...toggleWord(f, 'membershipType', 'Gold'), app: ['needs_check', 'in_app'], query: 'ada' };
    const pills = activeFilters(f, WORDS);
    expect(pills.map((p) => p.text)).toEqual(['Frozen', 'No status', 'Gold', 'In the app', 'Needs attention']);
    expect(pills[0].without.status).toEqual(['']);
    expect(pills[0].without.membershipType).toEqual(['Gold']);
    expect(pills[4].without.app).toEqual(['in_app']);
    expect(pills[4].without.query).toBe('ada');
  });

  it('shows past members as the one pill, since the other filters do not apply to them', () => {
    const f = { ...toggleWord(EMPTY_FILTERS, 'status', 'Frozen'), records: 'former' };
    const pills = activeFilters(f, WORDS);
    expect(pills.map((p) => p.text)).toEqual(['Past members']);
    expect(pills[0].without.records).toBe('current');
  });

  it('shows nothing for the whole list, a search alone included', () => {
    expect(activeFilters({ ...EMPTY_FILTERS, query: 'ada' }, WORDS)).toEqual([]);
  });
});

describe("Merge duplicate's side-by-side view", () => {
  it("After the merge leaves the old file's four words out where either person holds a membership here, and says their memberships stay", () => {
    const holds = { status: 'active', memberships: ['Gold Monthly'], day: { what: 'renews', on: '2026-11-03' }, payment: { state: 'paid' } };
    const old = { status: 'Expired', membershipType: 'Gold 2019', paymentStatus: 'Unpaid', endsOn: '2026-09-01', endsOnKind: 'ends' };
    const other = entry({ entryId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', status: 'Lapsed', membershipType: 'Bronze', paymentStatus: 'Overdue', joinedOn: '2024-01-05' });
    for (const [keep, gone] of [
      [entry({ ...old, held: holds }), other],
      [other, entry({ ...old, held: holds })],
    ]) {
      const shown = mergePreview(keep, gone, FIELDS);
      expect(shown.memberships).toBe(true);
      expect(JSON.stringify(shown)).not.toMatch(/Expired|Gold 2019|Unpaid|Lapsed|Bronze|Overdue/);
      expect(shown.rows.map((r) => r.key)).toContain('joinedOn');
    }
    // Nobody holds anything here: every word, as before.
    const plain = mergePreview(entry(old), other, FIELDS);
    expect(plain.memberships).toBe(false);
    expect(plain.rows.map((r) => r.key)).toEqual(expect.arrayContaining(['status', 'membershipType', 'endsOn', 'paymentStatus']));
  });

  // 23a-ii: the page says what a person holds once; the comparison says the same.
  it("compares a record the app answers for by what its person holds, never by the old file's four words", () => {
    const holds = { status: 'active', memberships: ['Gold Monthly', 'PT 10'], day: { what: 'renews', on: '2026-11-03' }, payment: { state: 'due', since: '2026-10-03' } };
    const a = entry({ status: 'Expired', membershipType: 'Gold 2019', paymentStatus: 'Unpaid', endsOn: '2026-09-01', endsOnKind: 'ends', held: holds });
    const b = entry({ entryId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', status: 'Lapsed', membershipType: 'Bronze', paymentStatus: 'Overdue', endsOn: '2026-08-01', endsOnKind: 'ends' });
    const rows = compareRecords(a, b, FIELDS);
    const row = (key) => rows.find((r) => r.key === key);
    expect(row('status')).toMatchObject({ first: 'Active', second: 'Lapsed', differs: true });
    expect(row('membershipType')).toMatchObject({ first: 'Gold Monthly +1', second: 'Bronze' });
    expect(row('endsOn').first).toMatch(/^Renews 3 Nov/);
    expect(row('endsOn').second).toMatch(/^Ends 1 Aug/);
    expect(row('paymentStatus')).toMatchObject({ first: 'Payment due', second: 'Overdue' });
    expect(JSON.stringify(rows)).not.toMatch(/Expired|Gold 2019|Unpaid/);
  });

  it('lists every field of both records in one order, "—" for none, marks what differs, and leaves out what neither holds', () => {
    const a = entry({ memberNumber: 'M-1', dateOfBirth: '1990-03-12', inApp: true });
    const b = entry({ entryId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'ada.old@members.example', phone: null, dateOfBirth: '1990-03-12', formerAt: '2026-08-01T10:00:00.000Z', extra: [] });
    const rows = compareRecords(a, b, FIELDS);
    const row = (key) => rows.find((r) => r.key === key);
    expect(rows.map((r) => r.label)).toEqual([
      'Name', 'Email', 'Phone', 'Member number', 'Date of birth', 'Join date', 'Status', 'Membership', 'End or renewal date', 'On the list', 'In the app', 'Locker',
    ]);
    expect(row('fullName')).toMatchObject({ first: 'Ada Lovelace', second: 'Ada Lovelace', differs: false });
    expect(row('dateOfBirth')).toMatchObject({ first: '12 Mar 1990', second: '12 Mar 1990', differs: false });
    expect(row('email')).toMatchObject({ second: 'ada.old@members.example', differs: true });
    expect(row('phone')).toMatchObject({ first: '+447700900123', second: '—', differs: true });
    expect(row('memberNumber')).toMatchObject({ first: 'M-1', second: '—', differs: true });
    expect(row('list')).toMatchObject({ first: 'On the list', second: 'Past member', differs: true });
    expect(row('app')).toMatchObject({ first: 'Yes', second: 'No', differs: true });
    expect(row('paymentStatus')).toBeUndefined();
    expect(row('extra:locker')).toMatchObject({ first: '12', second: '—', differs: true });
    // A custom field neither record holds is left out.
    expect(row('extra:notes_2')).toBeUndefined();
  });
});
describe("Merge duplicate's preview of the one record it leaves (the server's rule, RULINGS 2026-09-23)", () => {
  const keep = entry({
    email: 'ada@members.example',
    phone: null,
    memberNumber: null,
    status: 'Frozen',
    membershipType: null,
    joinedOn: '2025-01-04',
    endsOn: null,
    endsOnKind: null,
    paymentStatus: null,
    dateOfBirth: '1990-03-12',
    formerAt: '2026-08-01T10:00:00.000Z',
    extra: [{ key: 'locker', label: 'Locker', value: '' }],
  });
  const gone = entry({
    entryId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    fullName: 'Lovelace, Ada',
    email: 'ada.old@members.example',
    phone: '+447700900999',
    memberNumber: 'M-7',
    status: 'Active',
    membershipType: 'Gold',
    joinedOn: '2024-06-01',
    endsOn: '2026-10-03',
    endsOnKind: 'renews',
    paymentStatus: 'Paid',
    dateOfBirth: '1990-03-12',
    formerAt: null,
    extra: [{ key: 'locker', label: 'Locker', value: '9' }],
  });
  const { rows, lost } = mergePreview(keep, gone, FIELDS);
  const after = Object.fromEntries(rows.map((r) => [r.key, [r.value, r.fromOther]]));
  const why = Object.fromEntries(lost.map((l) => [l.key, `${l.value} | ${l.why}`]));

  it("keeps the kept record's name, email, phone and member number, never the other's, and says what is lost", () => {
    expect(after.fullName).toEqual(['Ada Lovelace', false]);
    expect(after.email).toEqual(['ada@members.example', false]);
    // The kept record has no phone or member number: they stay empty, and the other's are named as lost.
    expect(after.phone).toBeUndefined();
    expect(after.memberNumber).toBeUndefined();
    expect(why.fullName).toBe("Lovelace, Ada | The kept profile keeps its own name.");
    expect(why.email).toBe('ada.old@members.example | The kept profile keeps its own email.');
    expect(why.phone).toBe("+447700900999 | The kept profile's name, email, phone and member number are never changed by a merge.");
    expect(why.memberNumber).toBe("M-7 | The kept profile's name, email, phone and member number are never changed by a merge.");
  });

  it('fills every other detail and custom field only where the kept record has none, and is on the list if either was', () => {
    expect(after.status).toEqual(['Frozen', false]);
    expect(after.membershipType).toEqual(['Gold', true]);
    expect(after.joinedOn).toEqual(['4 Jan 2025', false]);
    expect(after.endsOn[1]).toBe(true);
    expect(after.endsOn[0]).toMatch(/^Renews /);
    expect(after.paymentStatus).toEqual(['Paid', true]);
    expect(after.dateOfBirth).toEqual(['12 Mar 1990', false]);
    expect(after['extra:locker']).toEqual(['9', true]);
    expect(after.list).toEqual(['On the list', false]);
    expect(why.status).toBe('Active | The kept profile keeps its own status.');
    expect(why.joinedOn).toBe('1 Jun 2024 | The kept profile keeps its own join date.');
    // The same value on both is not lost; a value taken across is not lost.
    expect(why.dateOfBirth).toBeUndefined();
    expect(why.membershipType).toBeUndefined();
    expect(why['extra:locker']).toBeUndefined();
    expect(Object.keys(why).sort()).toEqual(['email', 'fullName', 'joinedOn', 'memberNumber', 'phone', 'status']);
  });

  it("shows exactly what the server's merge leaves (the contract its api test runs for real)", () => {
    const asEntry = (r, entryId) =>
      entry({ ...r, entryId, formerAt: null, extra: CONTRACT.fields.map((f) => ({ key: f.key, label: f.label, value: r.extra[f.key] ?? '' })) });
    const values = (preview) => preview.rows.map((r) => [r.key, r.value]);
    const shown = mergePreview(asEntry(CONTRACT.keep, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), asEntry(CONTRACT.gone, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), CONTRACT.fields);
    // The server's result, read the same way: a record merged with nothing is itself.
    const empty = asEntry({ fullName: '', email: null, phone: null, memberNumber: null, status: null, membershipType: null, joinedOn: null, endsOn: null, endsOnKind: null, paymentStatus: null, dateOfBirth: null, extra: {} }, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    const server = mergePreview(asEntry(CONTRACT.merged, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), empty, CONTRACT.fields);
    expect(values(shown)).toEqual(values(server));
  });

  it('two past members stay a past member', () => {
    const both = mergePreview({ ...keep, formerAt: '2026-08-01T10:00:00.000Z' }, { ...gone, formerAt: '2026-07-01T10:00:00.000Z' }, FIELDS);
    expect(both.rows.find((r) => r.key === 'list').value).toBe('Past member');
  });
});

describe("what a person's page offers about the invitation — every class", () => {
  const inv = (over = {}, email = { state: 'sent', reason: null, at: '2026-09-20T10:01:00.000Z', result: 'delivered' }) => ({
    state: 'pending',
    invitedAt: '2026-09-20T10:00:00.000Z',
    email,
    sentAgain: 0,
    waitingSince: null,
    notMeAt: null,
    ...over,
  });
  const at = '2026-09-20T10:01:00.000Z';
  it.each([
    ['never invited', {}, 'invite'],
    ['no email', { email: null }, null],
    ['a past member', { formerAt: '2026-09-01T10:00:00.000Z' }, null],
    ['already in the app', { inApp: true }, null],
    ['invited, email went', { invitation: inv() }, 'again'],
    ['invited, email waiting to go', { invitation: inv({}, { state: 'queued', reason: null, at, result: null }) }, null],
    ['invited, email being sent', { invitation: inv({}, { state: 'sending', reason: null, at, result: null }) }, null],
    ['invited, email skipped: invite queues the first email again', { invitation: inv({}, { state: 'skipped', reason: 'under_age', at, result: null }) }, 'invite'],
    ['invited, email given up after a week', { invitation: inv({}, { state: 'failed', reason: 'provider_unavailable', at, result: null }) }, 'invite'],
    ['invited, email may have gone', { invitation: inv({}, { state: 'failed', reason: 'send_unknown', at, result: null }) }, 'again'],
    ['invited, email bounced', { invitation: inv({}, { state: 'sent', reason: null, at, result: 'bounced' }) }, 'again'],
    ['invited, no email yet', { invitation: inv({}, null) }, 'invite'],
    ['waiting for a place', { invitation: inv({ waitingSince: at }) }, 'again'],
    ['joined', { invitation: inv({ state: 'accepted' }) }, null],
    ['declined', { invitation: inv({ state: 'declined' }) }, 'again'],
    ['said "Not me"', { invitation: inv({ state: 'declined', notMeAt: at }) }, null],
    // Stopped: invited again, asked first (RULINGS 2026-09-26), never "Send again … only
    // when they ask"; never at all to an address staff said is somebody else's.
    ['invitation stopped', { invitation: inv({ state: 'withdrawn' }) }, 'invite_again'],
    ['removed from the app', { invitation: inv({ state: 'withdrawn', removedAt: at }) }, 'invite_again'],
    ['someone else at the address removed', { invitation: inv({ state: 'withdrawn', addressRemovedAt: at }) }, 'invite_again'],
    ['staff said someone else uses the address', { invitation: inv({ state: 'withdrawn', wrongPersonAt: at }) }, null],
    ['16 by the list, never invited', { dateOfBirth: '2010-03-14' }, 'under_age'],
    ['turns 18 tomorrow', { dateOfBirth: '2008-09-26' }, 'under_age'],
    ['turned 18 today', { dateOfBirth: '2008-09-25' }, 'invite'],
    ['16 by the list, invited before the date was corrected', { dateOfBirth: '2010-03-14', invitation: inv() }, 'under_age'],
    ['16 by the list, but already joined', { dateOfBirth: '2010-03-14', invitation: inv({ state: 'accepted' }) }, null],
  ])('%s', (_name, over, action) => {
    expect(personInviteAction(entry(over), '2026-09-25', 18)).toBe(action);
  });

  // A business whose country's age is 16 (14e-ii), the United States's or the United Kingdom's.
  it.each([
    ['16 by the list, never invited', { dateOfBirth: '2010-03-14' }, 'invite'],
    ['17 by the list, invited before', { dateOfBirth: '2009-03-14', invitation: inv() }, 'again'],
    ['turns 16 tomorrow', { dateOfBirth: '2010-09-26' }, 'under_age'],
    ['turned 16 today', { dateOfBirth: '2010-09-25' }, 'invite'],
    ['12 by the list', { dateOfBirth: '2014-03-14' }, 'under_age'],
  ])('where the business invites from 16: %s', (_name, over, action) => {
    expect(personInviteAction(entry(over), '2026-09-25', 16)).toBe(action);
  });
});

describe('Invite: what the count asks and the press sends', () => {
  const ticked = { ...EMPTY_FILTERS, status: ['Active', ''], membershipType: ['Gold'], app: 'not_in_app', query: 'ada' };
  it("asks only by the gym's own words, the search and the app filter left out", () => {
    const read = memberInvitePreviewQuerySchema.parse(Object.fromEntries(
      [...new URLSearchParams(inviteQueryString(ticked)).keys()].map((key) => [key, new URLSearchParams(inviteQueryString(ticked)).getAll(key)]),
    ));
    expect(read).toEqual({ status: ['Active', ''], membershipType: ['Gold'] });
  });
  it('sends the same words, the version and the number shown, and the server takes it', () => {
    const body = inviteBody(ticked, { version: 9, reach: 214 }, true);
    expect(body).toEqual({ status: ['Active', ''], membershipType: ['Gold'], version: 9, expectedCount: 214, permissionConfirmed: true });
    expect(memberInviteRequestSchema.safeParse(body).success).toBe(true);
  });
  it('sends back the value the box came with for the people it showed, and the server takes it', () => {
    const digest = 'a1'.repeat(32);
    const body = inviteBody(ticked, { version: 9, reach: 214, digest }, true);
    expect(body).toEqual({ status: ['Active', ''], membershipType: ['Gold'], version: 9, expectedCount: 214, expectedDigest: digest, permissionConfirmed: true });
    expect(memberInviteRequestSchema.safeParse(body).success).toBe(true);
  });
  it('with nothing ticked, everyone: no words at all', () => {
    expect(inviteQueryString(EMPTY_FILTERS)).toBe('');
    expect(inviteBody(EMPTY_FILTERS, { version: 1, reach: 3 }, false)).toEqual({ version: 1, expectedCount: 3, permissionConfirmed: false });
  });
});

describe('who an Invite leaves out, in words', () => {
  it('one line a reason, zeros left out, one person said as one', () => {
    const lines = skippedLines({ noEmail: 1, underAge: 3, inApp: 0, alreadyInvited: 2, unsubscribed: 0, bounced: 1, refused: 0, sharedAddress: 1 }, 18);
    expect(lines.map((line) => line.text)).toEqual([
      '1 without an email address',
      '3 under 18',
      '2 already invited, or sharing an invited email address',
      '1 with an email address that bounces',
      '1 with a shared email address such as info@',
    ]);
  });
  it("names the business's own age where it invites from 16 (14e-ii)", () => {
    const lines = skippedLines({ noEmail: 0, underAge: 1, inApp: 0, alreadyInvited: 0, unsubscribed: 0, bounced: 0, refused: 0, sharedAddress: 0 }, 16);
    expect(lines.map((line) => line.text)).toEqual(['1 under 16']);
  });
});

describe("the age a business invites from, as the console reads it (14e-ii)", () => {
  it.each([
    ['the United States', { country: 'US' }, 16],
    ['the United Kingdom', { country: 'GB' }, 16],
    ['India', { country: 'IN' }, 18],
    ['Australia, whose law nobody has read', { country: 'AU' }, 18],
    ['a business with no country', { country: null }, 18],
    ['a business not read yet', null, 18],
  ])('%s', (_name, gym, age) => {
    expect(inviteAgeOf(gym)).toBe(age);
  });
  it('Invite says why a 15-year-old is left out, in the business\'s own age', () => {
    const app = { word: 'not_in_app', tone: 'grey', at: null, line: 'Under 16', lineTone: 'plain' };
    expect(inviteWhyNot({ reason: 'underAge', invitableFrom: '2027-03-14', app }, '2026-09-25', 16, 'Europe/London')).toEqual({
      text: 'Under 16 (can be invited from 14 Mar 2027)',
      hint: 'If the date of birth is incorrect, update it on their page.',
    });
    expect(underAgeWhen('2011-03-14', 16)).toBe('They can be invited from 14 Mar 2027, when they turn 16. If the date of birth is incorrect, select Edit to update it.');
  });
});
describe("the gym's own day for a birthday", () => {
  // 20:00 on 24 September in London is already 25 September in Auckland.
  const at = new Date('2026-09-24T20:00:00Z');
  it('is the gym\'s calendar day, not the reader\'s', () => {
    expect(gymToday('Pacific/Auckland', at)).toBe('2026-09-25');
    expect(gymToday('America/Los_Angeles', at)).toBe('2026-09-24');
  });
  it('falls back to the reader\'s own day for a zone it cannot read', () => {
    expect(gymToday('Not/AZone', at)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
// "Select all" sends the filter the list shows; a key lost on the way would select people
// the list did not show (round one of 5b-v-b-i, test gap 2).
describe('Select all sends exactly the filter the list is read with', () => {
  const read = (qs) => {
    const out = {};
    for (const [k, v] of new URLSearchParams(qs)) out[k] = k in out ? [].concat(out[k], v) : v;
    return out;
  };
  const cases = [
    ['nothing', EMPTY_FILTERS],
    ['one status', { ...EMPTY_FILTERS, status: ['Active'] }],
    ['two statuses and no status', { ...EMPTY_FILTERS, status: ['Active', ''] }],
    ['membership and payment', { ...EMPTY_FILTERS, membershipType: ['Gold'], paymentStatus: ['Overdue'] }],
    ['an App word', { ...EMPTY_FILTERS, app: ['invited'] }],
    ['two App words and a status', { ...EMPTY_FILTERS, app: ['in_app', 'needs_check'], status: ['Frozen'] }],
    ['a search', { ...EMPTY_FILTERS, query: ' park ' }],
    ['past members', { ...EMPTY_FILTERS, records: 'former' }],
    ['past members and a search', { ...EMPTY_FILTERS, records: 'former', query: 'hall' }],
  ];
  for (const [name, filters] of cases) {
    it(name, () => {
      const sent = selectionFilter(filters);
      expect(memberListFilterSchema.safeParse(sent).success).toBe(true);
      const asList = (v) => (v === undefined ? [] : [].concat(v));
      const listed = read(entriesQueryString(filters));
      for (const key of ['records', 'query', 'app', 'status', 'membershipType', 'paymentStatus']) {
        expect(asList(sent[key]), key).toEqual(asList(listed[key]));
      }
    });
  }
});

// Invite's headline for the people selected agrees with the bar behind it (round one, L2).
describe('Invite for the people selected counts everyone selected', () => {
  const skipped = { noEmail: 0, underAge: 0, inApp: 1, alreadyInvited: 0, unsubscribed: 0, bounced: 0, refused: 0, sharedAddress: 0 };
  const words = { people: 'members', person: 'member' };
  it('three selected, one invited, one in the app, one gone from the list', () => {
    const s = selectedInviteSummary({ version: 1, reach: 1, skipped, blocked: null }, words, 3);
    expect(s.gets).toBe('1 of 3 selected members will receive an invitation email');
    expect(s.wont).toBe('2 not included');
    expect(s.goneLine).toBe('1 is no longer on your list');
  });
  it('nobody gone: no such line', () => {
    const s = selectedInviteSummary({ version: 1, reach: 1, skipped, blocked: null }, words, 2);
    expect(s.gets).toBe('1 of 2 selected members will receive an invitation email');
    expect(s.goneLine).toBeNull();
  });
});

// Past 500 rows loaded, the heading ticks the first 500, counts as ticked so Select all is
// still offered, and unticking after Select all keeps at most 500 (round one, L4).
describe('the heading box past 500 rows', () => {
  const loaded = Array.from({ length: 600 }, (_, k) => `id-${String(k)}`);
  it('ticks the first 500 and reads as ticked', () => {
    const { pageIds } = pageTickState(loaded, new Set(), null);
    expect(pageIds).toHaveLength(500);
    expect(pageIds[499]).toBe('id-499');
    expect(pageTickState(loaded, new Set(pageIds), null).pageTicked).toBe(true);
  });
  it('one of the 500 unticked is not the page ticked', () => {
    const some = new Set(loaded.slice(1, 500));
    expect(pageTickState(loaded, some, null).pageTicked).toBe(false);
  });
  it('under 500 rows, every row counts', () => {
    const few = loaded.slice(0, 3);
    expect(pageTickState(few, new Set(few.slice(0, 2)), null).pageTicked).toBe(false);
    expect(pageTickState(few, new Set(few), null).pageTicked).toBe(true);
    expect(pageTickState([], new Set(), null).pageTicked).toBe(false);
  });
  it('after Select all everything reads as ticked, and unticking one keeps 499', () => {
    expect(pageTickState(loaded, new Set(), { count: 612 }).pageTicked).toBe(true);
    const next = untickFromAll(loaded, 'id-7');
    expect(next.size).toBe(499);
    expect(next.has('id-7')).toBe(false);
    expect(next.has('id-500')).toBe(false);
    // Unticking a row past the 500 still leaves 500, never 600.
    expect(untickFromAll(loaded, 'id-550').size).toBe(500);
  });
});

// Kd, 2026-09-29: "Status: Cancelled should show when was cancelled … same for the other
// scenario". The end date the file gave stands beside the status; none given, none shown.
describe('someone a file leaves out: the status with its date, then the rest', () => {
  const TODAY = '2026-09-29';
  const person = (wasStatus, onList) => ({
    wasStatus,
    onList: { membershipType: 'Gold', endsOn: null, endsOnKind: null, paymentStatus: 'Paid', source: 'upload', addedAt: '2026-01-05T10:00:00.000Z', ...onList },
  });
  it.each([
    ['Cancelled, ended', person('Cancelled', { endsOn: '2026-09-05', endsOnKind: 'ends' }), 'Status: Cancelled · Ended 5 Sep · Membership: Gold · Payment: Paid'],
    ['Expired, a renewal date passed', person('Expired', { endsOn: '2026-09-01', endsOnKind: 'renews' }), 'Status: Expired · Ended 1 Sep · Membership: Gold · Payment: Paid'],
    ['Active, renews', person('Active', { endsOn: '2026-10-04', endsOnKind: 'renews' }), 'Status: Active · Renews 4 Oct · Membership: Gold · Payment: Paid'],
    ['Frozen, ends next year', person('Frozen', { endsOn: '2027-01-02', endsOnKind: 'ends' }), 'Status: Frozen · Ends 2 Jan 2027 · Membership: Gold · Payment: Paid'],
    ['Cancelled, the file gave no date', person('Cancelled', {}), 'Status: Cancelled · Membership: Gold · Payment: Paid'],
    ['no status, a date', person(null, { endsOn: '2026-08-31', endsOnKind: 'ends' }), 'Ended 31 Aug · Membership: Gold · Payment: Paid'],
  ])('%s', (_, who, words) => {
    expect(goneWords(who, TODAY).facts).toBe(words);
  });
  it('says how each came onto the list: by hand, from the app, or from the business’s own page (Q7); a file says nothing', () => {
    const at = { addedAt: '2026-09-20T10:00:00.000Z' };
    expect(goneWords(person('Expired', { ...at, source: 'typed' }), TODAY).added).toMatch(/^Added manually · /);
    expect(goneWords(person('Expired', { ...at, source: 'member' }), TODAY).added).toMatch(/^Added from the app · /);
    expect(goneWords(person('Expired', { ...at, source: 'website' }), TODAY).added).toMatch(/^Joined from your page · /);
    expect(goneWords(person('Expired', { ...at, source: 'upload' }), TODAY).added).toBeNull();
  });
});

describe('Add member: may already be on your list (5b-iv-b)', () => {
  it('heads the warning with the name as typed, or This person when none was', () => {
    expect(mayBeOnListWords('  Liam Hughes ')).toBe('Liam Hughes may already be on your list');
    expect(mayBeOnListWords('')).toBe('This person may already be on your list');
    expect(mayBeOnListWords(undefined)).toBe('This person may already be on your list');
  });

  it('says every detail that tells two people apart, and says so when there is none', () => {
    const m = (over) => ({ email: null, phone: null, memberNumber: null, ...over });
    expect(matchDetailWords(m({ email: 'liam@members.example', phone: '+919876543210', memberNumber: 'GG-0042' }))).toBe(
      'liam@members.example · +919876543210 · Member number GG-0042',
    );
    expect(matchDetailWords(m({ memberNumber: 'GG-0042' }))).toBe('Member number GG-0042');
    expect(matchDetailWords(m({}))).toBe('No email or phone');
  });
});

describe('Agreement not signed in the Filter (18u-ii-a)', () => {
  const on = { ...EMPTY_FILTERS, agreementNotSigned: true };
  it('asks the server for it, shows its pill, and Select all means the same people; a page of past members does not send it', () => {
    expect(entriesQueryString(on, null)).toBe('agreement=not_signed');
    expect(selectionFilter(on)).toEqual({ agreement: 'not_signed' });
    expect(filtersAreEmpty(on)).toBe(false);
    const pills = activeFilters(on, { people: 'members' });
    expect(pills.map((pill) => pill.text)).toEqual(['Agreement not signed']);
    expect(pills[0].without).toEqual(EMPTY_FILTERS);
    expect(entriesQueryString({ ...on, records: 'former' }, null)).toBe('records=former');
    expect(entriesQueryString({ ...on, waiverNotSigned: true }, null)).toBe('waiver=not_signed&agreement=not_signed');
  });
});

describe('Waiver not signed in the Filter (3e-ii)', () => {
  const on = { ...EMPTY_FILTERS, waiverNotSigned: true };
  const words = { people: 'members' };

  it('asks the server for it, shows its pill, and Select all means the same people', () => {
    expect(entriesQueryString(on, null)).toBe('waiver=not_signed');
    expect(selectionFilter(on)).toEqual({ waiver: 'not_signed' });
    expect(filtersAreEmpty(on)).toBe(false);
    const pills = activeFilters(on, words);
    expect(pills.map((pill) => pill.text)).toEqual(['Waiver not signed']);
    expect(pills[0].without).toEqual(EMPTY_FILTERS);
  });

  it('is a member\'s choice: a page of past members does not send it', () => {
    const past = { ...on, records: 'former' };
    expect(entriesQueryString(past, null)).toBe('records=former');
    expect(selectionFilter(past)).toEqual({ records: 'former' });
  });

  it('goes with the other choices ticked', () => {
    const both = { ...on, app: ['in_app'] };
    expect(entriesQueryString(both, null)).toBe('app=in_app&waiver=not_signed');
    expect(selectionFilter(both)).toEqual({ app: ['in_app'], waiver: 'not_signed' });
  });
});
