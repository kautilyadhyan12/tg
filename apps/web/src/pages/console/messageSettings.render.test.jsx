// SETTINGS → AUTOMATIC MESSAGES, drawn (ROADMAP 20b-i, 20b-ii, 20b-iii). Only the network is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GYM_MESSAGE_OWN_LINE_WORDS, memberBillState, paymentNoticeAfterDays } from '@app/shared';
import { linesOf, pickLine, pickedLine } from '../../test-pickers';

const getMessageSettings = vi.fn();
const updateMessageSettings = vi.fn();
vi.mock('../../api/orgsApi', () => ({
  orgService: { getMessageSettings, updateMessageSettings },
  errorText: (err, fallback) => err?.response?.data?.message ?? fallback,
  errorCode: (err) => err?.response?.data?.error ?? null,
}));

const MessageSettingsPanel = (await import('../../components/console/MessageSettingsPanel')).default;
const { SettingsSectionContext } = await import('../../components/console/settingsSectionState');
const view = await import('./messageSettingsView');

const ORG = { id: 'g1', slug: 'iron-house', name: 'Iron House', orgType: 'gym', staffRole: 'owner', privileges: ['org.manage', 'attendance.read', 'memberships.manage'] };
const KINDS = ['welcome', 'trial_check_in', 'trial_ending', 'membership_ending', 'payment_overdue', 'class_reminder', 'birthday', 'milestone', 'miss_you', 'review'];
const NAMES = ['Welcome', 'Trial check-in', 'Trial ending', 'Membership ending', 'Payment overdue', 'Class reminder', 'Birthday', 'Visit milestone', 'We miss you', 'Ask for a review'];
const NUMBERS = { missYouDays: 10, milestones: [50, 100], trialCheckInDay: 2, trialEndingDays: 2, membershipEndingDays: 7, classReminderHours: 2, reviewVisits: 10, reviewLink: null };
/** A gym that uses everything: check-in, a price list with a trial on it, payments, classes.
 *  Ask for a review is off until a gym gives its link. */
const START = {
  messages: KINDS.map((kind) => ({ kind, on: kind !== 'review', ownLine: null })),
  ...NUMBERS,
  checkIn: true,
  trialOnList: true,
  priceList: true,
  payments: true,
  billsOverdueDays: 0,
  bookings: true,
  version: 'v1',
};
const loaded = () => screen.findByText(/^(All 10 on|\d+ of 10 on|All switched off)$/);
const withKind = (kind, change, over = {}) => ({ ...START, ...over, messages: START.messages.map((m) => (m.kind === kind ? { ...m, ...change } : m)) });
const draw = (org = ORG, props = {}) =>
  render(
    <MemoryRouter>
      <MessageSettingsPanel org={org} readOnly={false} startOpen {...props} />
    </MemoryRouter>,
  );
const box = (name) => screen.getByRole('group', { name });
const theSwitch = (name) => screen.getByRole('switch', { name: `Send the ${name} message` });
const preview = (kind) => screen.getByTestId(`preview-${kind}`).textContent;
const line = (name) => within(box(name)).getByLabelText('Add a line of your own (optional)');
const save = () => screen.getByRole('button', { name: 'Save changes' });
/** A message's own line, which opens for the rest of it (33f-ii). */
const theLine = (name) => within(box(name)).getByRole('button', { name });
const openLines = (...names) => (names.length === 0 ? NAMES : names).forEach((name) => fireEvent.click(theLine(name)));

beforeEach(() => {
  getMessageSettings.mockReset();
  updateMessageSettings.mockReset();
});
afterEach(cleanup);

describe('Automatic messages', () => {
  // THE WORST THING (V11-c's plan): a message the gym switched off reads On, or one still sent
  // reads Off, or Save sends a switch nobody pressed, so members get messages the gym turned off.
  it('each switch and its On or Off says what the server holds, and Save sends only the switch pressed', async () => {
    const offs = new Set(['trial_ending', 'birthday', 'review']);
    const held = { ...START, messages: KINDS.map((kind) => ({ kind, on: !offs.has(kind), ownLine: null })) };
    getMessageSettings.mockResolvedValue({ data: held });
    updateMessageSettings.mockResolvedValue({ data: { ...held, messages: held.messages.map((m) => (m.kind === 'welcome' ? { ...m, on: false } : m)) } });
    draw();
    await screen.findByText('7 of 10 on');
    KINDS.forEach((kind, i) => {
      const on = !offs.has(kind);
      expect(theSwitch(NAMES[i]).getAttribute('aria-checked')).toBe(String(on));
      // What it looks like: lit when on, and only then.
      expect(theSwitch(NAMES[i]).className.split(' ').includes('c-switch-on')).toBe(on);
      expect(within(box(NAMES[i])).getByText(on ? 'On' : 'Off')).toBeTruthy();
    });
    fireEvent.click(theSwitch('Welcome'));
    expect(within(box('Welcome')).getByText('Off')).toBeTruthy();
    expect(theSwitch('Welcome').className.split(' ').includes('c-switch-on')).toBe(false);
    expect(updateMessageSettings).not.toHaveBeenCalled();
    fireEvent.click(save());
    await screen.findByText('Saved. It applies from the next message sent.');
    expect(updateMessageSettings).toHaveBeenCalledTimes(1);
    expect(updateMessageSettings.mock.calls[0][1].messages).toEqual(KINDS.map((kind) => ({ kind, on: kind !== 'welcome' && !offs.has(kind), ownLine: null })));
    expect(screen.getByText('6 of 10 on')).toBeTruthy();
  });

  // A list of ten lines (33f-ii): the last one is as near as the first, and nothing is hidden without saying so.
  it('each message is one line with its name, when it is sent and its switch: the tenth is switched with none opened', async () => {
    getMessageSettings.mockResolvedValue({ data: { ...START, reviewLink: 'https://g.page/r/abc/review' } });
    updateMessageSettings.mockResolvedValue({ data: withKind('review', { on: true }, { reviewLink: 'https://g.page/r/abc/review' }) });
    draw();
    await loaded();
    expect(NAMES.map((name) => theLine(name).getAttribute('aria-expanded'))).toEqual(NAMES.map(() => 'false'));
    expect(NAMES.map((name) => within(box(name)).getByText((_, el) => el.className === 'c-s14 c-t2').textContent)).toEqual([
      'When somebody joins your gym in the app',
      'On day 2 of a trial',
      '2 days before a trial ends',
      '7 days before a membership ends',
      "3 days after a payment's due date",
      '2 hours before a class or session they booked',
      "On a member's birthday",
      'At 50 and 100 visits',
      'After 10 days without a check-in',
      'After 10 visits',
    ]);
    fireEvent.click(theSwitch('Ask for a review'));
    fireEvent.click(save());
    await screen.findByText('Saved. It applies from the next message sent.');
    expect(updateMessageSettings.mock.calls[0][1].messages.at(-1)).toEqual({ kind: 'review', on: true, ownLine: null });
    // None opened by it, the others' boxes never drawn.
    expect(NAMES.map((name) => theLine(name).getAttribute('aria-expanded'))).toEqual(NAMES.map(() => 'false'));
    expect(screen.queryByLabelText('Add a line of your own (optional)')).toBeNull();
  });

  it('a line opens for the whole of it and closes again, keeping what was typed; its short words follow what is picked', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    draw();
    await loaded();
    openLines('We miss you');
    expect(theLine('We miss you').getAttribute('aria-expanded')).toBe('true');
    pickLine('Days without a check-in', '14 days', within(box('We miss you')));
    fireEvent.change(line('We miss you'), { target: { value: 'Come by.' } });
    openLines('We miss you');
    expect(screen.queryByTestId('preview-miss_you')).toBeNull();
    expect(within(box('We miss you')).getByText('After 14 days without a check-in')).toBeTruthy();
    expect(screen.getByText("You have changes that aren't saved.")).toBeTruthy();
    openLines('We miss you');
    expect(line('We miss you').value).toBe('Come by.');
  });

  it('a closed line says when nobody gets it yet, only where it is on, and why it cannot be saved', async () => {
    getMessageSettings.mockResolvedValue({ data: withKind('trial_ending', { on: false }, { trialOnList: false, checkIn: false }) });
    draw();
    await loaded();
    expect(NAMES.filter((name) => within(box(name)).queryByText('Nobody gets it yet') !== null)).toEqual(['Trial check-in', 'Visit milestone', 'We miss you']);
    openLines('Welcome');
    fireEvent.change(line('Welcome'), { target: { value: 'Book at ironhouse.com' } });
    openLines('Welcome');
    expect(within(box('Welcome')).getByRole('alert').textContent).toBe(GYM_MESSAGE_OWN_LINE_WORDS.link);
  });

  it('inside Settings, a button to another page is a plain link: Settings asks Leave this page? in the middle, once', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    const report = vi.fn();
    render(
      <MemoryRouter>
        <SettingsSectionContext.Provider value={{ id: 'messages', report, shown: true }}>
          <MessageSettingsPanel org={ORG} readOnly={false} />
        </SettingsSectionContext.Provider>
      </MemoryRouter>,
    );
    await screen.findByText('9 of 10 on');
    fireEvent.click(theSwitch('Welcome'));
    openLines('Payment overdue');
    expect(within(box('Payment overdue')).getByRole('link', { name: 'Open Billing rules' }).getAttribute('href')).toBe('/console/iron-house/memberships');
    expect(screen.queryByRole('button', { name: 'Open Billing rules' })).toBeNull();
    // The side list is told the section holds a change not saved, which is what Settings asks on.
    expect(report).toHaveBeenLastCalledWith('messages', 'main', { line: '9 of 10 on', attention: false, unsaved: true });
  });

  it('shows each message with its switch, when it is sent and the words a member will read, in the gym\'s name', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    draw();
    await screen.findByText('9 of 10 on');
    openLines();
    expect(screen.getAllByRole('switch').map((s) => [s.getAttribute('aria-label'), s.getAttribute('aria-checked')])).toEqual(NAMES.map((name) => [`Send the ${name} message`, name === 'Ask for a review' ? 'false' : 'true']));
    expect(preview('trial_check_in')).toBe("Hi [member's first name], how is your trial at Iron House going so far? If you have any questions or would like help getting started, just let us know.");
    expect(preview('trial_ending')).toBe("Hi [member's first name], your trial at Iron House ends on [its last day]. We hope you've enjoyed it. If you'd like to continue, we'll be glad to help you choose a membership.");
    expect(preview('membership_ending')).toBe("Hi [member's first name], your membership at Iron House ends on [its last day]. We'd be glad to have you stay. Let us know if you'd like to renew and we'll take care of the rest.");
    expect(preview('payment_overdue')).toBe("Hi [member's first name], this is a reminder that your payment to Iron House is overdue. Please get in touch with us so we can help you settle it.");
    // No date and no amount of money stands in any example.
    expect(KINDS.map(preview).join(' ')).not.toMatch(/January|2026|[$£€₹]/);
    expect(pickedLine('Day of the trial', within(box('Trial check-in')))).toBe('day 2');
    expect(pickedLine('Days before a trial ends', within(box('Trial ending')))).toBe('2 days');
    expect(pickedLine('Days before a membership ends', within(box('Membership ending')))).toBe('7 days');
    expect(within(box('Payment overdue')).getByText(/^Sent in the morning, 3 days after its due date: by then the bill reads Overdue on a member's page, and it never goes sooner than 3 days after\. One message covers every bill of theirs that is overdue that morning\./)).toBeTruthy();
    expect(within(box('Payment overdue')).getByText(/Never for a bill that is paid, cancelled or refunded, a membership that is frozen, cancelled or over, a membership taken from your own list with no payment recorded for it here, or a bill more than 30 days past that day\./)).toBeTruthy();
    expect(within(box('Membership ending')).getByText(/For a membership shorter than twice this notice, it is sent halfway through instead: with 30 days picked, a one-month membership gets it 15 days before\./)).toBeTruthy();
    expect(within(box('Trial ending')).getByText(/For a trial shorter than twice this notice, it is sent halfway through instead\./)).toBeTruthy();
    expect(within(box('Payment overdue')).getByText(/No amount is shown\. A member cannot switch this one off\./)).toBeTruthy();
    expect(within(box('Membership ending')).getByText(/A membership that renews automatically has no last day\./)).toBeTruthy();
    expect(screen.getByText(/A member can switch them off for themselves, except Welcome and Payment overdue\./)).toBeTruthy();
    // Nothing is missing at this gym, so no row says nobody will get it.
    expect(screen.queryByText(/nobody will get (this|it) yet/)).toBeNull();
    expect(preview('welcome')).toBe("Welcome to Iron House, [member's first name]. We're glad to have you with us. You'll find our messages here in your inbox.");
    expect(preview('birthday')).toBe("Happy birthday, [member's first name]! Wishing you a great day from all of us at Iron House.");
    expect(preview('milestone')).toBe("Congratulations, [member's first name]! You've now made 50 visits to Iron House. Well done.");
    expect(preview('miss_you')).toBe("Hi [member's first name], we haven't seen you at Iron House in a while and wanted to check in. We'd be glad to see you back whenever you're ready.");
    expect(within(box('Birthday')).getByText(/when their date of birth is on your member list\. It isn't sent for 1 Jan or 31 Dec, or for a date that makes them under 18/)).toBeTruthy();
    expect(within(box('Welcome')).getByText("Sent when somebody joins your gym in the app, within 15 minutes. If they join at night, it is sent the next morning. It isn't sent to your own staff.")).toBeTruthy();
    expect(within(box('We miss you')).getByText(/It isn't sent to somebody who stopped coming more than 30 days before that\./)).toBeTruthy();
    expect(within(box('Visit milestone')).getByText(/A visit is a day the front desk or staff checked them in\./)).toBeTruthy();
    expect(screen.getByText(/Nobody gets more than one a day, apart from a class reminder, and none is sent at night\./)).toBeTruthy();
    expect(screen.getByText(/Where you see \[member's first name\] below, each member reads their own first name: "Happy birthday, Priya!"/)).toBeTruthy();
    // No name of a person is in any example.
    expect(document.body.textContent).not.toContain('Maya');
    // The gym's numbers as kept.
    expect(within(box('Visit milestone')).getAllByRole('checkbox').map((c) => c.checked)).toEqual([false, false, true, true, false, false, false]);
    // The box is hidden: the chip lit is the only thing that shows a number is ticked.
    expect(within(box('Visit milestone')).getAllByRole('checkbox').map((c) => c.closest('label').className.split(' ').includes('c-chip-on'))).toEqual([false, false, true, true, false, false, false]);
    expect(pickedLine('Days without a check-in', within(box('We miss you')))).toBe('10 days');
    expect(save().disabled).toBe(true);
    expect(screen.queryByText(/This one counts check-ins/)).toBeNull();
  });

  it('nothing is sent to the server until Save, and Save sends every message and every number once', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    const after = withKind('birthday', { on: false }, { missYouDays: 14, milestones: [10, 50, 100] });
    after.messages[8] = { kind: 'miss_you', on: true, ownLine: 'Your first class back is on us.' };
    Object.assign(after, { trialCheckInDay: 3, trialEndingDays: 1, membershipEndingDays: 14 });
    updateMessageSettings.mockResolvedValue({ data: after });
    draw();
    await loaded();
    openLines();
    fireEvent.click(theSwitch('Birthday'));
    fireEvent.click(within(box('Visit milestone')).getByLabelText('10 visits'));
    pickLine('Days without a check-in', '14 days', within(box('We miss you')));
    fireEvent.change(line('We miss you'), { target: { value: '  Your first class back is on us. ' } });
    pickLine('Day of the trial', 'day 3', within(box('Trial check-in')));
    pickLine('Days before a trial ends', '1 day', within(box('Trial ending')));
    pickLine('Days before a membership ends', '14 days', within(box('Membership ending')));
    // The words follow what is typed, before any save.
    expect(preview('miss_you')).toBe("Hi [member's first name], we haven't seen you at Iron House in a while and wanted to check in. We'd be glad to see you back whenever you're ready.\nYour first class back is on us.");
    expect(preview('milestone')).toBe("Congratulations, [member's first name]! You've now made 10 visits to Iron House. Well done.");
    expect(screen.getByText("You have changes that aren't saved.")).toBeTruthy();
    expect(updateMessageSettings).not.toHaveBeenCalled();

    fireEvent.click(save());
    await screen.findByText('Saved. It applies from the next message sent.');
    expect(updateMessageSettings).toHaveBeenCalledTimes(1);
    expect(updateMessageSettings).toHaveBeenCalledWith('g1', {
      messages: KINDS.map((kind) => ({ kind, on: kind !== 'birthday' && kind !== 'review', ownLine: kind === 'miss_you' ? 'Your first class back is on us.' : null })),
      missYouDays: 14,
      milestones: [10, 50, 100],
      trialCheckInDay: 3,
      trialEndingDays: 1,
      membershipEndingDays: 14,
      classReminderHours: 2,
      reviewVisits: 10,
      reviewLink: null,
      // The settings as the box read them: a save made since in another tab refuses this one.
      version: 'v1',
    });
    expect(screen.getByText('8 of 10 on')).toBeTruthy();
    expect(within(box('Trial check-in')).getByLabelText('Day of the trial').value).toBe('3');
    expect(theSwitch('Birthday').getAttribute('aria-checked')).toBe('false');
    expect(save().disabled).toBe(true);
  });

  it('a line with a link, an @ or too many characters is refused as typed, in the server\'s words, and cannot be saved', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    draw();
    await loaded();
    openLines();
    const cases = [
      ['Book at ironhouse.com', GYM_MESSAGE_OWN_LINE_WORDS.link],
      ['Follow @ironhouse', GYM_MESSAGE_OWN_LINE_WORDS.at],
      ['x'.repeat(141), GYM_MESSAGE_OWN_LINE_WORDS.too_long],
    ];
    for (const [typed, words] of cases) {
      fireEvent.change(line('Welcome'), { target: { value: typed } });
      expect(within(box('Welcome')).getByRole('alert').textContent).toBe(words);
      expect(save().disabled).toBe(true);
    }
    fireEvent.change(line('Welcome'), { target: { value: 'Your first class is free.' } });
    expect(within(box('Welcome')).queryByRole('alert')).toBeNull();
    expect(within(box('Welcome')).getByText('25 of 140 characters. No web addresses and no @.')).toBeTruthy();
    expect(save().disabled).toBe(false);
    // Every number of visits unticked: said, and not saved.
    fireEvent.click(within(box('Visit milestone')).getByLabelText('50 visits'));
    fireEvent.click(within(box('Visit milestone')).getByLabelText('100 visits'));
    expect(within(box('Visit milestone')).getByRole('alert').textContent).toBe('Tick at least one number of visits, or switch this message off.');
    expect(save().disabled).toBe(true);
    expect(updateMessageSettings).not.toHaveBeenCalled();
  });

  it('a gym nobody is checked in at is told on the three messages that count visits, with a button to Attendance, or who can', async () => {
    getMessageSettings.mockResolvedValue({ data: { ...START, checkIn: false } });
    draw();
    await loaded();
    openLines();
    const note = 'This one counts check-ins. Nobody has been checked in at your gym in the last 30 days, so nobody will get it yet.';
    for (const name of ['Visit milestone', 'We miss you', 'Ask for a review']) {
      expect(within(box(name)).getByText(note)).toBeTruthy();
      // The box holds what was typed, so the button asks before it leaves.
      expect(within(box(name)).getByRole('button', { name: 'Open Attendance' })).toBeTruthy();
    }
    for (const name of ['Welcome', 'Birthday']) expect(within(box(name)).queryByText(note)).toBeNull();
    fireEvent.click(within(box('We miss you')).getByRole('button', { name: 'Open Attendance' }));
    expect(within(box('We miss you')).getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/iron-house/attendance');

    cleanup();
    getMessageSettings.mockResolvedValue({ data: { ...START, checkIn: false } });
    draw({ ...ORG, staffRole: 'manager', privileges: ['org.manage'] });
    await loaded();
    openLines();
    expect(within(box('We miss you')).getByText('Staff who can open Attendance check people in there.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open Attendance' })).toBeNull();
  });

  it('a gym with no trial, no price list or no payment recorded is told on the rows that need one, with a button to where it is set up, or who can', async () => {
    const noTrial = 'There is no trial on your price list and nobody is on one, so nobody will get this yet. Add a trial on Memberships, and give it to a member on their page.';
    const noList = 'Your price list is empty, so no member has a membership in the app and nobody will get this yet.';
    const noPayments = /^No payment has been recorded in the app in the last 45 days, so nobody will get this yet\. It is only sent while you record payments here, on a member's page: otherwise people who paid you somewhere else would be told they owe./;
    const missing = (kind) => screen.queryByTestId(`missing-${kind}`);

    // An empty price list: all four rows say so, each with one button to Memberships.
    getMessageSettings.mockResolvedValue({ data: { ...START, trialOnList: false, priceList: false, payments: false } });
    draw();
    await loaded();
    openLines();
    for (const kind of ['trial_check_in', 'trial_ending']) expect(missing(kind).textContent).toContain(noTrial);
    for (const kind of ['membership_ending', 'payment_overdue']) expect(missing(kind).textContent).toContain(noList);
    for (const kind of ['welcome', 'birthday', 'milestone', 'miss_you']) expect(missing(kind)).toBeNull();
    for (const name of ['Trial check-in', 'Trial ending', 'Membership ending', 'Payment overdue']) {
      expect(within(box(name)).getAllByRole('button', { name: /^Open / }).map((b) => b.textContent)).toEqual(['Open Memberships']);
    }
    // The box holds what was typed, so the button asks before it leaves.
    fireEvent.click(within(box('Trial ending')).getByRole('button', { name: 'Open Memberships' }));
    expect(within(box('Trial ending')).getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/iron-house/memberships');

    // A price list with no trial, and no payment recorded: the payment row sends them to Members.
    cleanup();
    getMessageSettings.mockResolvedValue({ data: { ...START, trialOnList: false, payments: false, billsOverdueDays: 7 } });
    draw();
    await loaded();
    openLines();
    expect(missing('membership_ending')).toBeNull();
    expect(missing('trial_check_in').textContent).toContain(noTrial);
    expect(missing('payment_overdue').textContent).toMatch(noPayments);
    fireEvent.click(within(missing('payment_overdue')).getByRole('button', { name: 'Open Members' }));
    expect(within(missing('payment_overdue')).getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/iron-house/members');
    // The gym's own grace period is said, with a button to the box that changes it.
    // Seven days' grace: the bill reads Overdue on the eighth day after, as Billing rules says.
    expect(within(box('Payment overdue')).getByText(/^Sent in the morning, 8 days after its due date: by then the bill reads Overdue/)).toBeTruthy();
    expect(within(box('Payment overdue')).getByText('It follows the grace period you set in Billing rules on Memberships.')).toBeTruthy();
    fireEvent.click(within(box('Payment overdue')).getByRole('button', { name: 'Open Billing rules' }));
    expect(within(box('Payment overdue')).getAllByRole('link', { name: 'Leave this page' }).map((a) => a.getAttribute('href'))).toContain('/console/iron-house/memberships');

    // Somebody who cannot change the price list is told who can, with no button to it.
    cleanup();
    getMessageSettings.mockResolvedValue({ data: { ...START, trialOnList: false, priceList: false, payments: false } });
    draw({ ...ORG, staffRole: 'manager', privileges: ['org.manage'] });
    await loaded();
    openLines();
    expect(missing('trial_check_in').textContent).toContain('Staff who can change the price list add one on Memberships.');
    expect(screen.queryByRole('button', { name: 'Open Memberships' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open Billing rules' })).toBeNull();

    // A reply from a server that says nothing of these is read as nothing missing.
    cleanup();
    getMessageSettings.mockResolvedValue({ data: { messages: START.messages, ...NUMBERS, checkIn: true } });
    draw();
    await loaded();
    openLines();
    for (const kind of KINDS) expect(missing(kind)).toBeNull();
  });

  it("the server's refusal is shown and what was typed is kept; a load that fails offers Try again", async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    updateMessageSettings.mockRejectedValue({ response: { data: { message: "We can't keep a line with this word in it: darn. Take it out and try again." } } });
    draw();
    await loaded();
    openLines('Birthday');
    fireEvent.change(line('Birthday'), { target: { value: 'darn good cake' } });
    fireEvent.click(save());
    await screen.findByText("We can't keep a line with this word in it: darn. Take it out and try again.");
    expect(line('Birthday').value).toBe('darn good cake');

    cleanup();
    getMessageSettings.mockRejectedValueOnce(new Error('offline'));
    getMessageSettings.mockResolvedValue({ data: START });
    draw(ORG, { startOpen: false });
    await screen.findByText("We couldn't load your automatic messages.");
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    await loaded();
  });

  it('a gym on no plan sees everything and can change nothing; a studio reads its own words', async () => {
    getMessageSettings.mockResolvedValue({ data: withKind('welcome', { on: false }) });
    draw({ ...ORG, orgType: 'studio' }, { readOnly: true });
    await screen.findByText('8 of 10 on');
    openLines();
    expect(screen.getAllByRole('switch').every((s) => s.disabled)).toBe(true);
    expect(within(box('Ask for a review')).getByLabelText('Your review link').disabled).toBe(true);
    expect(line('Welcome').disabled).toBe(true);
    expect(save().disabled).toBe(true);
    expect(within(box('Welcome')).getByText(/^Sent when somebody joins your studio in the app, within 15 minutes\./)).toBeTruthy();
    expect(within(box('Birthday')).getByText(/^Sent on a client's birthday, in the morning/)).toBeTruthy();
  });
});

describe('the class reminder', () => {
  it('says what a member will read and when, with the hours picked, and saves the pick', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    draw();
    await loaded();
    openLines('Class reminder');
    expect(preview('class_reminder')).toBe("Hi [member's first name], a reminder that you're booked for [the class's name] [its day and time] at Iron House. See you there.");
    const row = within(box('Class reminder'));
    const WHEN =
      'Sent before a class or a personal training session a member has booked, as long before it starts as you pick here. It names the class and its time, like "Yoga today at 18:00"; for personal training it names the trainer. None is sent at night, between 21:00 and 08:00. One whose time falls late in the evening goes at 18:00 that evening; one whose time falls after midnight goes at 08:00 that morning, or at 18:00 the evening before for a class before 09:00. ';
    const REST = " It isn't sent to people on the waitlist. It is sent as well as any other message that day.";
    expect(row.getByText(`${WHEN}It isn't sent to somebody who books, or gets a place from the waitlist, in the last 2 hours before it starts.${REST}`)).toBeTruthy();
    expect(pickedLine('Hours before it starts', row)).toBe('2 hours');
    expect(linesOf('Hours before it starts', row)).toEqual(['1 hour', '2 hours', '3 hours', '12 hours', '24 hours']);
    expect(screen.queryByTestId('missing-class_reminder')).toBeNull();
    // Nothing is sent before Save.
    // Save stays at the foot of the window; "You have changes…" appears only once something changed.
    expect(screen.getByTestId('message-settings-save').className).toContain('c-box-foot');
    expect(screen.queryByText("You have changes that aren't saved.")).toBeNull();
    // What a late booking gets follows the hours picked, as the sender's rule has it.
    pickLine('Hours before it starts', '1 hour', row);
    expect(row.getByText(`${WHEN}It isn't sent to somebody who books, or gets a place from the waitlist, in the last hour before it starts.${REST}`)).toBeTruthy();
    pickLine('Hours before it starts', '24 hours', row);
    expect(row.getByText(`${WHEN}Somebody who books, or gets a place from the waitlist, closer to the start than that is reminded 2 hours before instead. In the last 2 hours, no reminder is sent.${REST}`)).toBeTruthy();
    expect(updateMessageSettings).not.toHaveBeenCalled();
    expect(screen.getByText("You have changes that aren't saved.")).toBeTruthy();
    expect(screen.getByTestId('message-settings-save').className).toContain('c-box-foot');
    updateMessageSettings.mockResolvedValue({ data: { ...START, classReminderHours: 24 } });
    fireEvent.click(save());
    await screen.findByText('Saved. It applies from the next message sent.');
    expect(updateMessageSettings).toHaveBeenCalledWith('g1', { messages: START.messages, ...NUMBERS, classReminderHours: 24, version: 'v1' });
    expect(within(box('Class reminder')).getByLabelText('Hours before it starts').value).toBe('24');
    // "Saved." is said where Save was pressed.
    expect(screen.getByTestId('message-settings-save').className).toContain('c-box-foot');
  });

  it('says its times on the gym\'s own clock', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    draw({ ...ORG, clockFormat: '12h' });
    await loaded();
    openLines('Class reminder');
    expect(within(box('Class reminder')).getByText(/like "Yoga today at 6:00 PM".*between 9:00 PM and 8:00 AM\. One whose time falls late in the evening goes at 6:00 PM that evening; one whose time falls after midnight goes at 8:00 AM that morning, or at 6:00 PM the evening before for a class before 9:00 AM\./)).toBeTruthy();
  });

  it('what stops a save, and a save that failed, are said where Save is', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    draw();
    await loaded();
    openLines('Welcome');
    const bar = () => within(screen.getByTestId('message-settings-save'));
    expect(bar().queryByRole('alert')).toBeNull();
    // A web address in the first row's line: Save is greyed, and its row says which and why.
    fireEvent.change(line('Welcome'), { target: { value: 'See www.ironhouse.com' } });
    expect(save().disabled).toBe(true);
    expect(bar().getByRole('alert').textContent).toBe(`Welcome: ${GYM_MESSAGE_OWN_LINE_WORDS.link}`);
    fireEvent.change(line('Welcome'), { target: { value: 'See you at the desk.' } });
    expect(bar().queryByRole('alert')).toBeNull();
    updateMessageSettings.mockRejectedValue({ response: { data: { message: 'This business is read-only right now.' } } });
    fireEvent.click(save());
    expect(await bar().findByText('This business is read-only right now.')).toBeTruthy();
    expect(screen.getByTestId('message-settings-save').className).toContain('c-box-foot');
  });

  it('a gym with nothing to book is told nobody will get it, with a button to Classes, or who can add one', async () => {
    getMessageSettings.mockResolvedValue({ data: { ...START, bookings: false } });
    draw({ ...ORG, privileges: ['org.manage', 'schedule.manage'] });
    await loaded();
    openLines('Class reminder');
    const note = within(screen.getByTestId('missing-class_reminder'));
    expect(note.getByText('There is no class on your calendar and no trainer offers personal training, so no member has a booking and nobody will get this yet.')).toBeTruthy();
    expect(note.getByRole('button', { name: 'Open Classes' })).toBeTruthy();
    cleanup();
    // Somebody who may not change the timetable reads who can, and has no dead button.
    getMessageSettings.mockResolvedValue({ data: { ...START, bookings: false } });
    draw({ ...ORG, staffRole: 'manager', privileges: ['org.manage'] });
    await loaded();
    openLines('Class reminder');
    const asked = within(screen.getByTestId('missing-class_reminder'));
    expect(asked.getByText('Staff who can change the timetable add classes on Classes.')).toBeTruthy();
    expect(asked.queryByRole('button')).toBeNull();
    // An older server says nothing of bookings: no such note.
    cleanup();
    getMessageSettings.mockResolvedValue({ data: { ...START, bookings: undefined } });
    draw();
    await loaded();
    openLines('Class reminder');
    expect(screen.queryByTestId('missing-class_reminder')).toBeNull();
  });
});

describe('ask for a review', () => {
  const LINK = 'https://g.page/r/CbX1aBcDeFgHEBM/review';
  const reviewBox = () => within(box('Ask for a review'));
  const link = () => reviewBox().getByLabelText('Your review link');

  it('says when it is sent and what a member reads, and tells the gym where its link is', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    draw();
    await loaded();
    openLines('Ask for a review');
    expect(preview('review')).toBe("Hi [member's first name], thank you for being a member of Iron House. If you have a minute, a short review would mean a lot to us.");
    expect(
      reviewBox().getByText(
        'Sent once, in the morning, when a member has made the number of visits you pick here. A visit is a day the front desk or staff checked them in. Only to people who came in during the last 7 days, never to your staff, and never twice. Under the words, a Leave a review button opens your review link.',
      ),
    ).toBeTruthy();
    expect(reviewBox().getByText('The page where people write a review of you. On Google, open your Business Profile, press Ask for reviews and copy the link.')).toBeTruthy();
    expect([pickedLine('Visits before asking', reviewBox()), linesOf('Visits before asking', reviewBox())]).toEqual(['10 visits', ['5 visits', '10 visits', '20 visits', '30 visits', '50 visits']]);
    expect(link().value).toBe('');
    expect(reviewBox().queryByRole('alert')).toBeNull();
  });

  it('switched on with no link, or with a link that is not a whole https link, cannot be saved, and says why where Save is', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    draw();
    await loaded();
    const bar = () => within(screen.getByTestId('message-settings-save'));
    // Switched on without its link, the line opens on the box that takes it.
    fireEvent.click(theSwitch('Ask for a review'));
    expect(theLine('Ask for a review').getAttribute('aria-expanded')).toBe('true');
    expect(reviewBox().getByRole('alert').textContent).toBe('Add your review link to switch this on, or switch it off.');
    expect(bar().getByRole('alert').textContent).toBe('Ask for a review: Add your review link to switch this on, or switch it off.');
    expect(save().disabled).toBe(true);
    for (const typed of ['g.page/r/abc/review', 'http://g.page/r/abc/review', 'javascript:alert(1)', 'https://g.page/r/a b']) {
      fireEvent.change(link(), { target: { value: typed } });
      expect(reviewBox().getByRole('alert').textContent, typed).toBe(view.REVIEW_LINK_WRONG);
      expect(save().disabled, typed).toBe(true);
    }
    // Off again, a wrong link still cannot be kept.
    fireEvent.click(theSwitch('Ask for a review'));
    expect(reviewBox().getByRole('alert').textContent).toBe(view.REVIEW_LINK_WRONG);
    expect(updateMessageSettings).not.toHaveBeenCalled();
  });

  it('a link and a number are saved with the rest, and the switch then reads on', async () => {
    getMessageSettings.mockResolvedValue({ data: START });
    const after = { ...withKind('review', { on: true }), reviewVisits: 20, reviewLink: LINK };
    updateMessageSettings.mockResolvedValue({ data: after });
    draw();
    await loaded();
    fireEvent.click(theSwitch('Ask for a review'));
    fireEvent.change(link(), { target: { value: `  ${LINK} ` } });
    pickLine('Visits before asking', '20 visits', reviewBox());
    expect(reviewBox().queryByRole('alert')).toBeNull();
    fireEvent.click(save());
    await screen.findByText('Saved. It applies from the next message sent.');
    expect(updateMessageSettings).toHaveBeenCalledWith('g1', { messages: after.messages, ...NUMBERS, reviewVisits: 20, reviewLink: LINK, version: 'v1' });
    expect(screen.getByText('All 10 on')).toBeTruthy();
    expect(link().value).toBe(LINK);
    expect(theSwitch('Ask for a review').getAttribute('aria-checked')).toBe('true');
  });
});

describe('the box\'s own rules', () => {
  it('saved meanwhile in another tab: nothing is saved, it says so where Save is, and the box shows the settings as they now are (item 20\'s passes, H2)', async () => {
    const changed = 'These settings were changed since you opened them. Nothing was saved: check them and save again.';
    getMessageSettings.mockResolvedValueOnce({ data: START }).mockResolvedValueOnce({ data: { ...withKind('birthday', { on: false }), version: 'v2' } });
    updateMessageSettings.mockRejectedValueOnce({ response: { status: 409, data: { error: 'message_settings_changed', message: changed } } });
    draw();
    await loaded();
    openLines('We miss you');
    pickLine('Days without a check-in', '14 days', within(box('We miss you')));
    fireEvent.click(save());
    expect(await screen.findByText(changed)).toBeTruthy();
    // Read again: Birthday as the other tab left it, We miss you as it is kept.
    await screen.findByText('8 of 10 on');
    expect(theSwitch('Birthday').getAttribute('aria-checked')).toBe('false');
    expect(pickedLine('Days without a check-in', within(box('We miss you')))).toBe('10 days');
    expect(getMessageSettings).toHaveBeenCalledTimes(2);
  });

  it('reads what the server holds, and says whether anything changed', () => {
    const kept = view.messageDraft(withKind('birthday', { on: false, ownLine: 'Cake at the desk' }, { missYouDays: 21, milestones: [100, 10] }));
    expect(kept).toEqual({
      on: Object.fromEntries(KINDS.map((kind) => [kind, kind !== 'birthday' && kind !== 'review'])),
      lines: Object.fromEntries(KINDS.map((kind) => [kind, kind === 'birthday' ? 'Cake at the desk' : ''])),
      trialCheckInDay: 2,
      trialEndingDays: 2,
      membershipEndingDays: 7,
      missYouDays: 21,
      classReminderHours: 2,
      reviewVisits: 10,
      milestones: [10, 100],
      reviewLink: '',
    });
    for (const field of ['trialCheckInDay', 'trialEndingDays', 'membershipEndingDays', 'classReminderHours', 'reviewVisits']) expect(view.messageDraftChanged({ ...kept, [field]: 3 }, kept), field).toBe(true);
    // A reply with no numbers in it starts at the app's own.
    expect(view.messageDraft({ messages: [] })).toMatchObject({ trialCheckInDay: 2, trialEndingDays: 2, membershipEndingDays: 7, missYouDays: 10 });
    // The row's day is the sender's own, for every grace period Billing rules offers: on that
    // day the bill already reads Overdue on the person's page, and it is never before the third.
    for (const grace of [0, 1, 2, 3, 5, 7, 14, 30, 60]) {
      const after = paymentNoticeAfterDays(grace);
      expect(view.overdueAfter(grace), String(grace)).toBe(`${String(after)} days after its due date`);
      const day = (n) => new Date(Date.UTC(2026, 2, 1) + n * 86_400_000).toISOString().slice(0, 10);
      expect(memberBillState({ status: 'open', dueOn: day(0) }, day(after), grace), String(grace)).toBe('overdue');
      expect(after >= 3 && after > grace, String(grace)).toBe(true);
    }
    expect([view.overdueAfter(0), view.overdueAfter(7), view.overdueAfter(undefined)]).toEqual(['3 days after its due date', '8 days after its due date', '3 days after its due date']);
    expect(view.messageSettingsSummary(kept)).toBe('8 of 10 on');
    expect(view.messageSettingsSummary(view.messageDraft(START))).toBe('9 of 10 on');
    expect(view.messageDraftChanged(kept, kept)).toBe(false);
    // Spaces alone are no change.
    expect(view.messageDraftChanged({ ...kept, lines: { ...kept.lines, birthday: ' Cake at the desk ' } }, kept)).toBe(false);
    expect(view.messageDraftChanged({ ...kept, missYouDays: 7 }, kept)).toBe(true);
    expect(view.messageDraftChanged({ ...kept, milestones: [10] }, kept)).toBe(true);
    expect(view.messageDraftChanged({ ...kept, on: { ...kept.on, welcome: false } }, kept)).toBe(true);
    expect(view.messageDraftChanged({ ...kept, reviewLink: ' https://g.page/r/abc/review' }, kept)).toBe(true);
    expect(view.messageDraftChanged({ ...kept, reviewLink: '   ' }, kept)).toBe(false);
    // A reply from a server older than Ask for a review: it starts off, never on.
    expect(view.messageDraft({ messages: START.messages.filter((m) => m.kind !== 'review') }).on.review).toBe(false);
    expect(view.toggleMilestone([50, 100], 10)).toEqual([10, 50, 100]);
    expect(view.toggleMilestone([50, 100], 50)).toEqual([100]);
    expect(view.messageSettingsSummary(view.messageDraft({ ...START, messages: START.messages.map((m) => ({ ...m, on: false })) }))).toBe('All switched off');
    expect(view.messageSettingsSummary(null)).toBe('');
  });
});
