import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { LEAD_STATUSES } from '@app/shared';
import {
  leadSourceLine,
  addedDay,
  addedWords,
  deleteGoneLine,
  deleteTitle,
  deletedLine,
  detailsRequest,
  createLeadRequest,
  followUpEmail,
  followUpState,
  joinedWords,
  leadProblem,
  leadSelectionOf,
  leadsPageTickState,
  leadsQueryString,
  leadsSelectionFilter,
  SENT_FOR_YOU_NOTE,
  WAITING_FOR_YOU_NOTE,
  showsEmailDue,
  statusChips,
  updateLeadRequest,
  addMembershipState,
  enquiryLines,
  addMembershipFrom,
  wantsLine,
  wantsTag,
  statusTone,
  statusWord,
} from './leadsView';

const WORDS = { people: 'members', person: 'member', peopleCap: 'Members' };
const lead = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  fullName: 'Priya Shah',
  email: 'priya@example.com',
  phone: null,
  source: 'walk_in',
  status: 'new',
  notes: 'Mornings',
  mayEmail: false,
  entryId: null,
  onList: false,
  createdAt: '2026-09-20T10:00:00.000Z',
  statusChangedAt: '2026-09-20T10:00:00.000Z',
  followUp: { sent: 0, dueOn: null, dueNow: false, overdue: false, lastSentAt: null },
};

/** The business's zone, and this test's own (`vitest.config.js`). */
const ZONE = 'Asia/Kolkata';

describe('the Leads screen', () => {
  it('draws All and every status with the server counts, zeros included', () => {
    expect(statusChips({ all: 4, new: 2, contacted: 0, on_trial: 1, joined: 1, lost: 0 })).toEqual([
      { key: 'all', label: 'All', count: 4 },
      { key: 'new', label: 'New', count: 2 },
      { key: 'contacted', label: 'Contacted', count: 0 },
      { key: 'on_trial', label: 'On trial', count: 1 },
      { key: 'joined', label: 'Joined', count: 1 },
      { key: 'lost', label: 'Lost', count: 0 },
    ]);
  });

  it('asks for a status only when one is picked, and for a trimmed search', () => {
    expect(leadsQueryString({ status: 'all', query: '  ' })).toBe('');
    expect(leadsQueryString({ status: 'on_trial', query: ' shah ' })).toBe('status=on_trial&q=shah');
    expect(leadsQueryString({ status: 'all', query: '' }, 'abc')).toBe('cursor=abc');
  });

  it('says what is missing before sending', () => {
    const draft = { fullName: '', email: '', phone: '', source: '', notes: '' };
    expect(leadProblem(draft)).toBe("Add the person's name.");
    expect(leadProblem({ ...draft, fullName: 'Tom' })).toMatch(/email address or a phone number/);
    expect(leadProblem({ ...draft, fullName: 'Tom', phone: '07700' })).toBe('Choose a source.');
    expect(leadProblem({ ...draft, fullName: 'Tom', phone: '07700', source: 'other' })).toBeNull();
  });

  it('sends only what was typed, and only what moved', () => {
    // A tick with no email is not sent: it is a yes to an address.
    expect(createLeadRequest({ fullName: 'Tom', email: '', phone: '07700', source: 'friend', notes: '', mayEmail: true })).toEqual({
      fullName: 'Tom',
      phone: '07700',
      source: 'friend',
    });
    expect(createLeadRequest({ fullName: 'Tom', email: 't@example.com', phone: '', source: 'friend', notes: '', mayEmail: true }).mayEmail).toBe(true);
    expect(createLeadRequest({ fullName: ' Tom ', email: '', phone: ' 07700 ', source: 'friend', notes: ' ', mayEmail: false })).toEqual({
      fullName: 'Tom',
      phone: '07700',
      source: 'friend',
    });
    expect(updateLeadRequest(lead, { fullName: 'Priya Shah', email: '', phone: '+447700900123', source: 'walk_in', notes: 'Mornings' })).toEqual({
      email: null,
      phone: '+447700900123',
    });
    expect(updateLeadRequest(lead, { fullName: 'Priya Shah', email: 'priya@example.com', phone: '', source: 'walk_in', notes: 'Mornings' })).toEqual({});
  });

  it("writes the day added in the viewer's own calendar: Today, Yesterday, then the date", () => {
    const now = new Date(2026, 8, 26, 0, 10);
    expect(addedDay(new Date(2026, 8, 26, 0, 1).toISOString(), ZONE, now)).toBe('Today');
    expect(addedDay(new Date(2026, 8, 25, 23, 30).toISOString(), ZONE, now)).toBe('Yesterday');
    expect(addedDay(new Date(2026, 8, 24, 23, 59).toISOString(), ZONE, now)).toBe('24 Sep');
    expect(addedDay(new Date(2025, 11, 31, 22, 0).toISOString(), ZONE, new Date(2026, 0, 1, 8, 0))).toBe('Yesterday');
    expect(addedDay(new Date(2025, 11, 30, 22, 0).toISOString(), ZONE, new Date(2026, 0, 1, 8, 0))).toBe('30 Dec 2025');
    expect(addedDay('not a date', ZONE, now)).toBe('');
    expect(addedWords(new Date(2026, 8, 26, 9, 0).toISOString(), ZONE, new Date(2026, 8, 26, 18, 0))).toBe('Added today');
    expect(addedWords(new Date(2026, 8, 25, 9, 0).toISOString(), ZONE, new Date(2026, 8, 26, 18, 0))).toBe('Added yesterday');
    expect(addedWords('2026-09-20T10:00:00.000Z', ZONE, new Date('2026-10-01T10:00:00.000Z'))).toBe('Added 20 Sep');
    expect(addedWords('2025-09-20T10:00:00.000Z', ZONE, new Date('2026-10-01T10:00:00.000Z'))).toBe('Added 20 Sep 2025');
  });

  it("saves an open lead's status and details without its notes, which save on their own", () => {
    const draft = { status: 'new', fullName: 'Priya Shah', email: 'priya@example.com', phone: '', source: 'website', notes: 'stale', mayEmail: false };
    expect(detailsRequest({ ...lead, notes: 'Mornings' }, draft)).toEqual({ source: 'website' });
    expect(detailsRequest({ ...lead, notes: 'Mornings' }, { ...draft, source: 'walk_in' })).toEqual({});
    expect(detailsRequest(lead, { ...draft, source: 'walk_in', mayEmail: true })).toEqual({ mayEmail: true });
    expect(detailsRequest(lead, { ...draft, source: 'walk_in', status: 'lost' })).toEqual({ status: 'lost' });
    const joined = { ...lead, status: 'joined', entryId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
    expect(detailsRequest(joined, { ...draft, source: 'walk_in', status: 'joined' })).toEqual({});
    expect(detailsRequest(joined, { ...draft, source: 'walk_in', status: 'contacted' })).toEqual({ status: 'contacted' });
    expect(detailsRequest({ ...lead, mayEmail: true }, { ...draft, source: 'walk_in', mayEmail: true })).toEqual({});
    // An emptied email takes the tick with it.
    expect(detailsRequest({ ...lead, mayEmail: true }, { ...draft, source: 'walk_in', email: '', phone: '07700 900123', mayEmail: true })).toEqual({
      email: null,
      phone: '07700 900123',
      mayEmail: false,
    });
  });

  it('says what Joined did in the gym words', () => {
    expect(joinedWords('added', 'Tom', WORDS)).toBe('Tom is on your list of members now.');
    expect(joinedWords('linked', 'Tom', WORDS)).toBe('Tom is on your list of members already, so nobody was added twice.');
    expect(joinedWords('restored', 'Tom', { ...WORDS, people: 'clients' })).toBe("Tom is back on your list of clients.");
  });
});

describe('the follow-up emails (20c-ii)', () => {
  const GYM = { name: 'Iron House', city: 'Leeds', postalAddress: '12 Kirkgate, Leeds LS1 6BY' };
  const due = (over) => ({ ...lead, mayEmail: true, followUp: { sent: 0, dueOn: '2026-09-27', dueNow: true, overdue: false, lastSentAt: null, ...over } });

  it("each email goes to the lead's saved address, names them and the gym, and ends with where the gym is", () => {
    const one = followUpEmail(1, { ...lead, fullName: 'Priya  Shah', email: 'priya+gym@example.com' }, GYM);
    expect(one.subject).toBe('Thank you for your interest in Iron House');
    expect(one.body).toBe(
      "Hi Priya,\n\nThank you for getting in touch. We'd be glad to show you around Iron House and answer any questions.\n\n" +
        "You're welcome to visit during our opening hours, or reply to this email to arrange a time.\n\nIron House\n12 Kirkgate, Leeds LS1 6BY",
    );
    const url = new URL(one.href);
    expect(url.protocol).toBe('mailto:');
    expect(decodeURIComponent(url.pathname)).toBe('priya+gym@example.com');
    expect(url.searchParams.get('subject')).toBe(one.subject);
    expect(url.searchParams.get('body')).toBe(one.body);
    expect(followUpEmail(2, lead, GYM).subject).toBe('Would you like to visit Iron House?');
    expect(followUpEmail(3, lead, GYM).subject).toBe('Still interested in Iron House?');
    expect(followUpEmail(3, lead, GYM).body).toContain("This is our last follow-up email, so we won't write again unless we hear from you.");
    expect(followUpEmail(4, lead, GYM)).toBeNull();
  });

  it('a gym with no postal address signs with its city, and with neither, its name', () => {
    expect(followUpEmail(1, lead, { name: 'Iron House', city: 'Leeds', postalAddress: null }).body.endsWith('\n\nIron House\nLeeds')).toBe(true);
    expect(followUpEmail(1, lead, { name: 'Iron House', city: null, postalAddress: null }).body.endsWith('\n\nIron House')).toBe(true);
  });

  it('a name the gym typed with & or ? cannot break the email link', () => {
    const odd = followUpEmail(1, { ...lead, fullName: 'Jo & Sam?' }, { ...GYM, name: 'Fit & Well? Gym' });
    const url = new URL(odd.href);
    expect(url.searchParams.get('subject')).toBe('Thank you for your interest in Fit & Well? Gym');
    expect(url.searchParams.get('body').startsWith('Hi Jo,')).toBe(true);
  });

  it('says which is due and when, what went, and why they stopped', () => {
    const now = new Date('2026-09-27T12:00:00');
    expect(followUpState(due({}), ZONE, now)).toEqual({ next: 1, headline: 'Email 1 of 3 is due today', due: true, sentLine: null, note: null });
    // Before its day it is only announced: nothing to send yet.
    expect(followUpState(due({ sent: 1, dueOn: '2026-09-30', dueNow: false, overdue: false, lastSentAt: '2026-09-27T09:00:00.000Z' }), ZONE, now)).toEqual({
      next: null,
      headline: 'Email 2 of 3 is due Wed 30 Sep',
      due: false,
      sentLine: '1 of 3 sent, the last today.',
      note: null,
    });
    expect(followUpState(due({ sent: 3, dueOn: null, dueNow: false, overdue: false, lastSentAt: '2026-09-20T09:00:00.000Z' }), ZONE, now)).toMatchObject({
      next: null,
      headline: 'All 3 follow-up emails sent',
      sentLine: '3 of 3 sent, the last on 20 Sep.',
    });
    expect(followUpState({ ...due({ sent: 1, dueOn: null, dueNow: false, overdue: false, lastSentAt: '2026-09-26T09:00:00.000Z' }), status: 'contacted' }, ZONE, now)).toMatchObject({
      next: null,
      headline: "Follow-up emails stopped: they're marked Contacted",
      sentLine: '1 of 3 sent, the last yesterday.',
    });
    expect(followUpState({ ...due({ sent: 2, dueOn: null, dueNow: false, overdue: false, lastSentAt: '2026-09-26T09:00:00.000Z' }), mayEmail: false }, ZONE, now).headline).toBe(
      'Follow-up emails stopped: the "Happy to hear from us" tick is off',
    );
    // Late: still sent now, and says so.
    expect(followUpState(due({ dueOn: '2026-09-07', overdue: true }), ZONE, now)).toEqual({
      next: 1,
      headline: 'Email 1 of 3 was due Mon 7 Sep',
      due: true,
      sentLine: null,
      note: null,
    });
    // A due day on a lead that is not New, or has no tick, is never offered.
    expect(followUpState({ ...due({}), status: 'lost' }, ZONE, now).next).toBeNull();
    expect(followUpState({ ...due({}), mayEmail: false }, ZONE, now)).toBeNull();
  });

  it('with "Send them for me" on, says when the app sends it and offers nothing to press (20c-v)', () => {
    const now = new Date('2026-09-27T12:00:00');
    expect(followUpState(due({ by: 'app', appWhen: 'today' }), ZONE, now)).toEqual({
      next: null,
      headline: 'Email 1 of 3 will be sent for you today',
      due: false,
      sentLine: null,
      note: SENT_FOR_YOU_NOTE,
      // The note says where replies go; the screen puts a button to that box under it.
      notePlace: 'leadEmails',
    });
    expect(SENT_FOR_YOU_NOTE).toBe('Sent for you from 8 in the morning, your time. Replies go to your reply address.');
    // After 8 in the evening by the gym's clock, it goes in the morning (round one, H3).
    expect(followUpState(due({ by: 'app', appWhen: 'tomorrow' }), ZONE, now).headline).toBe('Email 1 of 3 will be sent for you tomorrow morning');
    // Held for another try, or its day gone by in the sending hours: waiting, never "today".
    expect(followUpState(due({ by: 'app', appWhen: 'waiting' }), ZONE, now)).toEqual({
      next: null,
      headline: 'Email 1 of 3 is waiting to be sent for you (due today)',
      due: false,
      sentLine: null,
      note: WAITING_FOR_YOU_NOTE,
    });
    expect(followUpState(due({ by: 'app', appWhen: 'waiting', dueOn: '2026-09-25', overdue: true }), ZONE, now).headline).toBe(
      'Email 1 of 3 is waiting to be sent for you (due Fri 25 Sep)',
    );
    expect(
      followUpState(due({ by: 'app', sent: 1, dueOn: '2026-09-30', dueNow: false, lastSentAt: '2026-09-27T09:00:00.000Z' }), ZONE, now),
    ).toEqual({
      next: null,
      headline: 'Email 2 of 3 will be sent for you on Wed 30 Sep',
      due: false,
      sentLine: '1 of 3 sent, the last today.',
      note: SENT_FOR_YOU_NOTE,
      notePlace: 'leadEmails',
    });
    // One that is waiting names no place, so it has no button.
    expect(followUpState(due({ by: 'app', appWhen: 'waiting' }), ZONE, now).notePlace).toBeUndefined();
  });

  it('when the app could not send one, staff get it back with the reason', () => {
    const now = new Date('2026-09-27T12:00:00');
    expect(followUpState(due({ by: 'you', notSent: 'bounced' }), ZONE, now)).toEqual({
      next: 1,
      headline: 'Email 1 of 3 is due today',
      due: true,
      sentLine: null,
      note: 'Emails to this address bounce. Check the address with them.',
    });
    expect(followUpState(due({ by: 'you', notSent: 'refused' }), ZONE, now).note).toBe("Our email service won't send to this address. Check the address with them.");
    expect(followUpState(due({ by: 'you', notSent: 'on_member_list' }), ZONE, now).note).toBe(
      'Not sent for you: this email address is on your member list.',
    );
    expect(followUpState(due({ by: 'you', notSent: 'something_new' }), ZONE, now).note).toBe("Not sent for you: our email service didn't take it.");
  });

  it('a person who asked to stop is said so, with or without any sent', () => {
    const now = new Date('2026-09-27T12:00:00');
    const stopped = { ...lead, mayEmail: false, followUp: { sent: 1, dueOn: null, dueNow: false, overdue: false, lastSentAt: '2026-09-26T09:00:00.000Z', by: null, notSent: null, optedOutAt: '2026-09-26T10:00:00.000Z' } };
    expect(followUpState(stopped, ZONE, now).headline).toBe('Follow-up emails stopped: they asked not to get your emails through KWAZO');
    expect(followUpState({ ...stopped, followUp: { ...stopped.followUp, sent: 0, lastSentAt: null } }, ZONE, now)).toMatchObject({
      next: null,
      headline: 'Follow-up emails stopped: they asked not to get your emails through KWAZO',
      sentLine: null,
    });
  });

  it('a lead tagged on the list for its address says so on its panel, with or without a follow-up to come (20c-v-b)', () => {
    const now = new Date('2026-09-27T12:00:00');
    const none = { ...lead, mayEmail: false, emailProblem: 'bounced', followUp: { sent: 0, dueOn: null, dueNow: false, overdue: false, lastSentAt: null, by: null, notSent: null, optedOutAt: null } };
    expect(followUpState(none, ZONE, now)).toEqual({ next: null, headline: 'Emails to this address bounce. Check the address with them.', due: false, sentLine: null, note: null });
    const allSent = { ...none, emailProblem: 'refused', followUp: { ...none.followUp, sent: 3, lastSentAt: '2026-09-26T09:00:00.000Z' } };
    expect(followUpState(allSent, ZONE, now)).toMatchObject({
      headline: 'All 3 follow-up emails sent',
      note: "Our email service won't send to this address. Check the address with them.",
    });
    expect(followUpState({ ...none, emailProblem: null }, ZONE, now)).toBeNull();
  });

  it('a person who marked an email as spam is said so, not that they pressed Stop', () => {
    const now = new Date('2026-09-27T12:00:00');
    const spam = { ...lead, mayEmail: false, followUp: { sent: 1, dueOn: null, dueNow: false, overdue: false, lastSentAt: '2026-09-26T09:00:00.000Z', by: null, notSent: null, optedOutAt: '2026-09-26T10:00:00.000Z', optedOutHow: 'complained' } };
    expect(followUpState(spam, ZONE, now).headline).toBe('Follow-up emails stopped: they marked one of your emails as spam');
    expect(followUpState({ ...spam, followUp: { ...spam.followUp, optedOutHow: 'unsubscribed' } }, ZONE, now).headline).toBe(
      'Follow-up emails stopped: they asked not to get your emails through KWAZO',
    );
  });

  it('"Email due" on a row only when it is due now and staff send it', () => {
    expect(showsEmailDue(due({}))).toBe(true);
    expect(showsEmailDue(due({ by: 'you' }))).toBe(true);
    expect(showsEmailDue(due({ by: 'app' }))).toBe(false);
    expect(showsEmailDue(due({ dueNow: false }))).toBe(false);
    expect(showsEmailDue(lead)).toBe(false);
  });

  it('a lead who never said yes and has had none gets no box, and nothing to send', () => {
    expect(followUpState(lead, ZONE)).toBeNull();
    expect(followUpState({ ...lead, status: 'lost' }, ZONE)).toBeNull();
  });

  it('"Email due" asks the server for due leads only', () => {
    expect(leadsQueryString({ status: 'all', query: '', due: true })).toBe('followUp=due');
    expect(leadsQueryString({ status: 'all', query: '', problem: true })).toBe('followUp=problem');
    expect(leadsQueryString({ status: 'new', query: 'pri', due: false })).toBe('status=new&q=pri');
  });
});

describe('people who asked to join on the page (Q1)', () => {
  const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const maya = { fullName: 'Maya Patel', email: 'maya@example.com', phone: null, wants: { kind: 'join', name: 'Gold Monthly', typeId: GOLD, at: '2026-12-08T10:00:00.000Z', askedAs: 'Maya Patel', waiting: true } };

  it('Want to join asks the server for those still waiting, and Select all means the same list', () => {
    expect(leadsQueryString({ status: 'all', query: '', wants: true })).toBe('followUp=wants');
    expect(leadsSelectionFilter({ status: 'all', query: '', wants: true })).toEqual({ followUp: 'wants' });
  });

  it('the row is tagged only while staff have not answered, with the membership they asked for', () => {
    expect(wantsTag(maya)).toBe('Wants to join · Gold Monthly');
    expect(wantsTag({ ...maya, wants: { ...maya.wants, kind: 'trial', name: '7-day trial' } })).toBe('Wants a trial · 7-day trial');
    expect(wantsTag({ ...maya, wants: { ...maya.wants, waiting: false } })).toBeNull();
    expect(wantsTag({ ...maya, wants: null })).toBeNull();
    expect(wantsLine(maya)).toBe('Maya Patel asked to join: Gold Monthly.');
  });

  it('the message says what was asked for', () => {
    const lines = enquiryLines({ createdAt: '2026-12-08T10:00:00.000Z', fullName: 'Maya Patel', email: 'maya@example.com', phone: null, source: null, mayEmail: false, message: '', ask: { kind: 'join', name: 'Gold Monthly' } }, ZONE);
    expect(lines.said).toEqual(['Asked to join: Gold Monthly']);
  });

  // Round one's H3: the line never says the lead asked when somebody else's name was typed with their email or phone.
  it.each([
    ['Maya Patel', 'Maya Patel asked to join: Gold Monthly.'],
    ['maya  PATEL ', 'Maya Patel asked to join: Gold Monthly.'],
    ['Máya Pátel', 'Maya Patel asked to join: Gold Monthly.'],
    ['Mallory Other', "Mallory Other asked to join: Gold Monthly, with Maya Patel's contact details."],
    ['Maya', "Maya asked to join: Gold Monthly, with Maya Patel's contact details."],
  ])('typed as %j: %s', (askedAs, line) => {
    expect(wantsLine({ ...maya, wants: { ...maya.wants, askedAs } })).toBe(line);
  });

  it('a trial says so, under either name', () => {
    const trial = { ...maya.wants, kind: 'trial', name: '7-day trial' };
    expect(wantsLine({ ...maya, wants: trial })).toBe('Maya Patel asked for a trial: 7-day trial.');
    expect(wantsLine({ ...maya, wants: { ...trial, askedAs: 'Tom Reid' } })).toBe("Tom Reid asked for a trial: 7-day trial, with Maya Patel's contact details.");
  });

  it("Add as member carries the person and membership to their page, and Members reads back only ids and words, for that person only", () => {
    const ENTRY = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const state = addMembershipState(maya, ENTRY, 'Maya Patel is on your list of members now.');
    expect(state).toEqual({ addMembership: { entryId: ENTRY, typeId: GOLD, note: 'Maya Patel is on your list of members now.' } });
    expect(addMembershipFrom(state, ENTRY)).toEqual({ entryId: ENTRY, typeId: GOLD, note: 'Maya Patel is on your list of members now.' });
    // Another person's address, or nothing carried: nothing opens.
    expect(addMembershipFrom(state, GOLD)).toBeNull();
    for (const bad of [null, undefined, 'x', {}, { addMembership: null }, { addMembership: { entryId: 5 } }]) expect(addMembershipFrom(bad, ENTRY)).toBeNull();
    expect(addMembershipFrom({ addMembership: { entryId: "1' OR 1=1" } }, "1' OR 1=1")).toBeNull();
    expect(addMembershipFrom({ addMembership: { entryId: ENTRY, typeId: "1' OR 1=1", note: { x: 1 } } }, ENTRY)).toEqual({ entryId: ENTRY, typeId: null, note: null });
    expect(addMembershipState({ ...maya, wants: null }, ENTRY, 'x').addMembership.typeId).toBeNull();
  });
});

describe('deleting many leads (20c-vii)', () => {
  it("Select all means the list's status, chip and search, never its place in the list", () => {
    expect(leadsSelectionFilter({ status: 'all', query: '  ', due: false, problem: false })).toEqual({});
    expect(leadsSelectionFilter({ status: 'new', query: ' spam ', due: false, problem: false })).toEqual({ status: 'new', q: 'spam' });
    expect(leadsSelectionFilter({ status: 'all', query: '', due: true, problem: true })).toEqual({ followUp: 'due' });
    expect(leadsSelectionFilter({ status: 'all', query: '', due: false, problem: true })).toEqual({ followUp: 'problem' });
  });

  it("sends the leads ticked, or Select all's filter with its count and digest, or nothing", () => {
    expect(leadSelectionOf(new Set(), null)).toBeNull();
    expect(leadSelectionOf(new Set(['a']), null)).toEqual({ kind: 'ticked', leadIds: ['a'] });
    const all = { filter: { status: 'new' }, count: 9, digest: 'd' };
    expect(leadSelectionOf(new Set(['a']), all)).toEqual({ kind: 'all', filter: { status: 'new' }, count: 9, digest: 'd' });
  });

  it('the heading ticks every row shown, and is on only when every one is', () => {
    expect(leadsPageTickState(['a', 'b'], new Set(['a']), null)).toEqual({ pageIds: ['a', 'b'], pageTicked: false });
    expect(leadsPageTickState(['a', 'b'], new Set(['a', 'b']), null).pageTicked).toBe(true);
    expect(leadsPageTickState([], new Set(), null).pageTicked).toBe(false);
  });

  it('says how many go, and how many had gone already', () => {
    expect(deleteTitle(null)).toBe('Delete leads');
    expect(deleteTitle({ leads: [{ id: 'a', name: 'A' }] })).toBe('Delete 1 lead?');
    expect(deleteTitle({ leads: Array.from({ length: 1240 }, (_, i) => ({ id: String(i), name: 'x' })) })).toBe('Delete 1,240 leads?');
    expect(deleteGoneLine(0)).toBeNull();
    expect(deleteGoneLine(1)).toBe('1 lead you selected was already deleted.');
    expect(deleteGoneLine(3)).toBe('3 leads you selected were already deleted.');
    expect(deletedLine({ deleted: 37, alreadyDeleted: false })).toBe('37 leads deleted.');
    expect(deletedLine({ deleted: 1, alreadyDeleted: true })).toBe('1 lead was already deleted.');
  });
});

describe('who invited a lead (20e-ii-a)', () => {
  it.each([
    [{ source: 'friend', invitedBy: null }, 'A friend'],
    [{ source: 'walk_in', invitedBy: undefined }, 'Walked in'],
    [{ source: 'friend', invitedBy: { name: 'Maya Patel', member: true } }, 'Invited by Maya Patel'],
    [{ source: 'friend', invitedBy: { name: 'Maya Patel', member: false } }, 'Invited by Maya Patel, who is no longer a member'],
    [{ source: 'friend', invitedBy: { name: null, member: false } }, 'Invited by a member who has since deleted their account'],
  ])('%j reads %s', (lead, words) => {
    expect(leadSourceLine(lead)).toBe(words);
  });
});

// 33b: the pill each status is drawn in. Its word is always on it (`statusWord`); a colour that is not in the stylesheet
// would leave the word on nothing.
describe('the colour of a lead’s status', () => {
  const css = readFileSync(resolve(cwd(), 'src/components/console/console.css'), 'utf8');
  it('is one of the stylesheet’s own for every status, and says no more than the word', () => {
    expect(LEAD_STATUSES.map((status) => [status, statusTone(status)])).toEqual([['new', 'info'], ['contacted', 'plain'], ['on_trial', 'violet'], ['joined', 'good'], ['lost', 'plain']]);
    for (const status of LEAD_STATUSES) {
      expect(css, status).toContain(`\n.c-tag-${statusTone(status)} { background:`);
      expect(statusWord(status)).toMatch(/\w/);
    }
    // One the app does not know yet: plain, never a guess.
    expect(statusTone('waiting')).toBe('plain');
  });
});
