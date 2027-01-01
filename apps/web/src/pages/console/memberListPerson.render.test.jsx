// One person on the gym's own list (ROADMAP 5b-i): their page, Change, Take off, Put
// back, Delete permanently and Join.
//
// THE WORST THING THIS SCREEN COULD DO: staff tap one person and the page shows,
// changes or deletes somebody else's record — an answer for somebody tapped a moment
// earlier landing under the wrong name, or Join keeping the record staff meant to
// remove. So the first tests: a late answer for another person is never shown and a
// save goes to the person on screen; the server answering for a different record is
// refused; and Join removes exactly the record shown under "Remove".
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MEMBER_INVITE_EMAIL_REASON_WORDS, MEMBER_LIST_BY_HAND_WORDS } from '@app/shared';
import {
  MEMBER_LIST_QUERY_MAX_CHARS,
  memberListEntryDetailSchema,
  memberListEntriesPageSchema,
  memberListMayBeOnListSchema,
  memberListViewSchema,
} from '@app/shared';

// The person's Memberships box (17a-ii) has its own tests in `memberMemberships.render.test.jsx`.
vi.mock('./MemberMemberships', () => ({ default: () => null }));
// Their tags and staff notes (5d) have their own tests in `memberNotes.render.test.jsx`.
const notesDrawn = vi.fn();
vi.mock('./MemberNotes', () => ({
  default: (props) => {
    notesDrawn(props);
    return null;
  },
}));
// Who pays (18i) has its own tests in `memberPayer.render.test.jsx`.
vi.mock('./MemberPayer', () => ({ default: () => null }));
vi.mock('./MemberCard', () => ({ default: () => null }));

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getMemberList: vi.fn(),
      getMemberListEntries: vi.fn(),
      getMemberListEntry: vi.fn(),
      addMemberListEntry: vi.fn(),
      matchLead: vi.fn(() => Promise.resolve({ data: { lead: null } })),
      getNextMemberNumber: vi.fn(),
      changeMemberListEntry: vi.fn(),
      takeOffMemberListEntry: vi.fn(),
      restoreMemberListEntry: vi.fn(),
      mergeMemberListEntries: vi.fn(),
      deleteFormerMemberListEntry: vi.fn(),
      notThem: vi.fn(),
      inviteMemberListEntry: vi.fn(),
      resendMemberListInvite: vi.fn(),
      getDeskWaiver: vi.fn(),
      signAtDesk: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const MemberListPerson = (await import('./MemberListPerson')).default;
const MemberListPanel = (await import('./MemberListPanel')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BEA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADA_OLD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const WORDS = { people: 'members', person: 'member', peopleCap: 'Members', personCap: 'Member', it: 'gym' };

const LIST = memberListViewSchema.parse({
  hasList: true,
  version: 3,
  lastConfirmedAt: '2026-09-20T10:00:00.000Z',
  counts: { entries: 2, inApp: 0, canBeInvited: 2, noEmail: 0, former: 1 },
  statuses: [{ label: 'Active', count: 2, inApp: 0, canBeInvited: 2 }],
  membershipTypes: [],
  paymentStatuses: [],
  fields: [{ key: 'locker', label: 'Locker' }],
  appWords: [],
});

function person(entryId, fullName, over = {}) {
  return memberListEntryDetailSchema.parse({
    entryId,
    fullName,
    email: `${fullName.split(' ')[0].toLowerCase()}@members.example`,
    phone: null,
    memberNumber: null,
    status: 'Active',
    membershipType: null,
    joinedOn: null,
    endsOn: null,
    endsOnKind: null,
    paymentStatus: null,
    dateOfBirth: null,
    formerAt: null,
    source: 'upload',
    inApp: false,
    invitation: null,
    app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Not invited yet', lineTone: 'plain' },
    extra: [{ key: 'locker', label: 'Locker', value: '' }],
    handEdited: [],
    members: [],
    ...over,
  });
}
const ada = person(ADA, 'Ada Lovelace', { phone: '+447700900123' });
const bea = person(BEA, 'Bea Hart');
const adaOld = person(ADA_OLD, 'Ada Lovelace', { email: 'ada.old@members.example', formerAt: '2026-08-01T10:00:00.000Z' });

/** The list's row for a person: their page without its page-only parts. */
const row = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => !['extra', 'handEdited', 'members'].includes(k)));
const entryAnswer = (p) => ({ data: { entry: p } });
const written = (outcome, p) => ({ data: { outcome, entry: p, version: 4 } });
const pageOf = (people) => ({ data: { page: memberListEntriesPageSchema.parse({ total: people.length, entries: people.map(row), cursor: null }) } });
const refusal = (status, data) => Object.assign(new Error('refused'), { response: { status, data } });

function later() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

let onClose;
let onChanged;

function openBox(entryId, extra = {}) {
  return render(
    <MemberListPerson
      gymId={GYM}
      entryId={entryId}
      list={LIST}
      words={WORDS}
      readOnly={false}
      canRemove
      onClose={onClose}
      onChanged={onChanged}
      {...extra}
    />,
  );
}

/** The box on top: Add member's or Edit's panel from the right while it is open (V2b-i), a question in the middle (V2b-iii), else the page. */
const dialog = () => within(screen.queryByTestId('person-form-panel') ?? screen.queryByTestId('person-ask') ?? screen.getAllByRole('dialog')[0]);
/** Words said once a panel has closed: looked for in whichever box is on top by then. */
const onTop = (text) => waitFor(() => dialog().getByText(text));
/** Open "More" on a person's page and pick one of its items. */
const pickMore = async (name) => {
  fireEvent.click(await dialog().findByRole('button', { name: /^More/ }));
  fireEvent.click(await dialog().findByRole('menuitem', { name: new RegExp(`^${name}`) }));
};

beforeEach(() => {
  // Reset, not clear: a queued answer a failed test never used must not reach the next test.
  vi.resetAllMocks();
  onClose = vi.fn();
  onChanged = vi.fn();
  orgService.getMemberList.mockResolvedValue({ data: { list: LIST } });
  // Add member looks the person up in Leads (20e-ii-b-i): nobody, unless a test says so.
  orgService.matchLead.mockResolvedValue({ data: { lead: null } });
  // Add member fills in the gym's next member number (5e-i).
  orgService.getNextMemberNumber.mockResolvedValue({ data: { memberNumber: '1' } });
  orgService.getMemberListEntries.mockResolvedValue(pageOf([ada, bea]));
  orgService.getMemberListEntry.mockImplementation((_gym, id) =>
    Promise.resolve(entryAnswer({ [ADA]: ada, [BEA]: bea, [ADA_OLD]: adaOld }[id])),
  );
});

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

describe('the worst thing: one person tapped, another shown or changed', () => {
  it('never shows a late answer for somebody tapped earlier, and saves to the person on screen', async () => {
    const adaRead = later();
    const beaRead = later();
    orgService.getMemberListEntry.mockImplementation((_gym, id) => (id === ADA ? adaRead.promise : beaRead.promise));
    render(<MemberListPanel gymId={GYM} words={WORDS} readOnly={false} refreshKey={0} />);

    const rows = await screen.findAllByTestId('list-row');
    fireEvent.click(rows[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getAllByTestId('list-row')[1]);

    // Ada's answer arrives after Bea was tapped.
    adaRead.resolve(entryAnswer(ada));
    await new Promise((r) => setTimeout(r, 0));
    expect(dialog().queryByText('Ada Lovelace')).toBeNull();
    expect(dialog().queryByText('ada@members.example')).toBeNull();

    beaRead.resolve(entryAnswer(bea));
    expect(await dialog().findByText('bea@members.example')).toBeTruthy();
    expect(dialog().queryByText('ada@members.example')).toBeNull();

    orgService.changeMemberListEntry.mockResolvedValue(written('changed', { ...bea, phone: '+447700900555' }));
    fireEvent.click(dialog().getByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Phone'), { target: { value: '+447700900555' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.changeMemberListEntry).toHaveBeenCalledTimes(1));
    expect(orgService.changeMemberListEntry).toHaveBeenCalledWith(GYM, BEA, { phone: '+447700900555' });
  });

  it('refuses an answer about a different record than the one it asked for', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(bea));
    openBox(ADA);
    expect(await dialog().findByText(/couldn't open this person/i)).toBeTruthy();
    expect(dialog().queryByText('Bea Hart')).toBeNull();
    expect(dialog().queryByText('bea@members.example')).toBeNull();
  });

  it("opens the other record from a clash with nothing of the first one left on screen", async () => {
    const beaRead = later();
    orgService.getMemberListEntry.mockImplementation((_gym, id) => (id === ADA ? Promise.resolve(entryAnswer(ada)) : beaRead.promise));
    orgService.changeMemberListEntry.mockRejectedValue(
      refusal(409, { error: 'already_on_list', message: 'This person is already on your list.', entryId: BEA }),
    );
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    fireEvent.click(await dialog().findByRole('button', { name: 'Open that profile' }));
    // What was typed is asked about first, as at every way out of the panel.
    fireEvent.click(dialog().getByRole('button', { name: 'Close without saving' }));

    expect(dialog().queryByText('Ada Lovelace')).toBeNull();
    expect(dialog().queryByDisplayValue('bea@members.example')).toBeNull();
    beaRead.resolve(entryAnswer(bea));
    expect(await dialog().findByText('Bea Hart')).toBeTruthy();
    expect(orgService.getMemberListEntry).toHaveBeenLastCalledWith(GYM, BEA);
  });

  it("5b-v-c: after Open that profile, the App word, the Invite question and its press are all the second person's", async () => {
    const adaInApp = { ...ada, inApp: true, app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' } };
    const beaRead = later();
    orgService.getMemberListEntry.mockImplementation((_gym, id) => (id === ADA ? Promise.resolve(entryAnswer(adaInApp)) : beaRead.promise));
    orgService.changeMemberListEntry.mockRejectedValue(
      refusal(409, { error: 'already_on_list', message: 'This person is already on your list.', entryId: BEA }),
    );
    orgService.inviteMemberListEntry.mockResolvedValue({ data: { invite: { outcome: 'queued', invitation: null } } });
    openBox(ADA);
    expect(await dialog().findByText('In the app')).toBeTruthy();
    fireEvent.click(dialog().getByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    fireEvent.click(await dialog().findByRole('button', { name: 'Open that profile' }));
    // What was typed is asked about first, as at every way out of the panel.
    fireEvent.click(dialog().getByRole('button', { name: 'Close without saving' }));
    // While Bea is read, nothing of Ada's stays: not her name, not her App word.
    expect(dialog().queryByText('In the app')).toBeNull();
    expect(dialog().queryByRole('heading', { name: 'Ada Lovelace' })).toBeNull();
    beaRead.resolve(entryAnswer(bea));
    expect(await dialog().findByRole('heading', { name: 'Bea Hart' })).toBeTruthy();
    expect(dialog().getByText('Not in the app')).toBeTruthy();

    fireEvent.click(dialog().getByRole('button', { name: 'Invite to app' }));
    const ask = within(dialog().getByTestId('confirm-invite'));
    expect(ask.getByText('Invite Bea Hart to the app?')).toBeTruthy();
    expect(ask.getByText('One email goes to bea@members.example with a link to the app.')).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: 'Send invitation' }));
    await waitFor(() => expect(orgService.inviteMemberListEntry).toHaveBeenCalledTimes(1));
    expect(orgService.inviteMemberListEntry).toHaveBeenCalledWith(GYM, BEA);
  });

  it('Merge keeps the column staff chose and removes the other; the columns never move', async () => {
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ada, adaOld]));
    orgService.mergeMemberListEntries.mockResolvedValue(written('merged', { ...adaOld, formerAt: null }));
    openBox(ADA);
    await pickMore('Merge duplicate');
    fireEvent.change(dialog().getByLabelText('Find the other profile'), { target: { value: 'ada' } });
    // The record the page is open on is never offered as its own other half.
    const pick = await dialog().findByRole('button', { name: /ada\.old@members\.example/ });
    expect(dialog().queryByRole('button', { name: /^Ada Lovelace ada@members\.example/ })).toBeNull();
    fireEvent.click(pick);

    // The record the page is open on is the first column, the one picked the second, and
    // nothing is kept or removed until staff choose.
    expect((await screen.findByTestId('join-first-email')).textContent).toBe('ada@members.example');
    expect(screen.getByTestId('join-second-email').textContent).toBe('ada.old@members.example');
    expect(orgService.getMemberListEntry).toHaveBeenLastCalledWith(GYM, ADA_OLD);
    expect(dialog().getByRole('button', { name: 'Merge' }).disabled).toBe(true);
    expect(dialog().queryByTestId('merge-preview')).toBeNull();

    // Keep the old one, then change the mind: the columns stay where they are, and the
    // request follows the last choice.
    fireEvent.click(dialog().getByTestId('keep-second'));
    expect(dialog().getByTestId('keep-second').textContent).toBe('Keeping');
    expect(dialog().getByTestId('keep-first').textContent).toBe('Removed');
    fireEvent.click(dialog().getByTestId('keep-first'));
    expect(dialog().getByTestId('keep-first').getAttribute('aria-checked')).toBe('true');
    expect(dialog().getByTestId('keep-second').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('join-first-email').textContent).toBe('ada@members.example');
    expect(within(dialog().getByTestId('merge-preview')).getByTestId('after-email').textContent).toBe('ada@members.example');
    orgService.mergeMemberListEntries.mockResolvedValue(written('merged', ada));
    fireEvent.click(dialog().getByRole('button', { name: 'Merge' }));
    await waitFor(() => expect(orgService.mergeMemberListEntries).toHaveBeenCalledTimes(1));
    expect(orgService.mergeMemberListEntries).toHaveBeenCalledWith(GYM, ADA_OLD, ADA, false);
    expect(await dialog().findByText(/Profiles merged\. This is the one you kept/)).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });

  it('Keeping the record picked removes this one, then shows the kept one', async () => {
    const merged = { ...adaOld, formerAt: null };
    orgService.getMemberListEntries.mockResolvedValue(pageOf([adaOld]));
    orgService.mergeMemberListEntries.mockImplementation(() => {
      // The server now holds the kept record back on the list.
      orgService.getMemberListEntry.mockImplementation((_gym, id) => Promise.resolve(entryAnswer(id === ADA_OLD ? merged : ada)));
      return Promise.resolve(written('merged', merged));
    });
    openBox(ADA);
    await pickMore('Merge duplicate');
    fireEvent.change(dialog().getByLabelText('Find the other profile'), { target: { value: 'ada' } });
    fireEvent.click(await dialog().findByRole('button', { name: /ada\.old@members\.example/ }));
    fireEvent.click(await dialog().findByTestId('keep-second'));
    fireEvent.click(dialog().getByRole('button', { name: 'Merge' }));
    await waitFor(() => expect(orgService.mergeMemberListEntries).toHaveBeenCalledWith(GYM, ADA, ADA_OLD, false));
    expect(await dialog().findByText(/Profiles merged\. This is the one you kept/)).toBeTruthy();
    expect(dialog().getByText('ada.old@members.example')).toBeTruthy();
    // A later change goes to the kept record, never to the one removed.
    orgService.changeMemberListEntry.mockResolvedValue(written('changed', adaOld));
    fireEvent.click(dialog().getByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Member number'), { target: { value: 'M-1' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.changeMemberListEntry).toHaveBeenCalledWith(GYM, ADA_OLD, { memberNumber: 'M-1' }));
  });
});

describe('round one: a confirm only ever sends what was refused', () => {
  const leaves = () => refusal(409, { error: 'leaves_list', message: 'This would leave people who use the app off your list.', members: 1 });

  it('C1: after a refused merge, choosing the other record takes the old confirm away, and Merge then sends the new choice', async () => {
    orgService.getMemberListEntries.mockResolvedValue(pageOf([adaOld]));
    orgService.mergeMemberListEntries.mockRejectedValueOnce(leaves()).mockResolvedValueOnce(written('merged', ada));
    openBox(ADA);
    await pickMore('Merge duplicate');
    fireEvent.click(await dialog().findByRole('button', { name: /ada\.old@members\.example/ }));
    fireEvent.click(await dialog().findByTestId('keep-second'));
    fireEvent.click(dialog().getByRole('button', { name: 'Merge' }));
    expect(await dialog().findByRole('button', { name: 'Go ahead anyway' })).toBeTruthy();
    expect(orgService.mergeMemberListEntries).toHaveBeenLastCalledWith(GYM, ADA, ADA_OLD, false);

    fireEvent.click(dialog().getByTestId('keep-first'));
    expect(dialog().queryByRole('button', { name: 'Go ahead anyway' })).toBeNull();
    expect(dialog().getByTestId('keep-first').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(dialog().getByRole('button', { name: 'Merge' }));
    await waitFor(() => expect(orgService.mergeMemberListEntries).toHaveBeenCalledTimes(2));
    expect(orgService.mergeMemberListEntries).toHaveBeenLastCalledWith(GYM, ADA_OLD, ADA, false);
  });

  it('C1: "Go ahead anyway" sends exactly the merge that was refused', async () => {
    orgService.getMemberListEntries.mockResolvedValue(pageOf([adaOld]));
    orgService.mergeMemberListEntries.mockRejectedValueOnce(leaves()).mockResolvedValueOnce(written('merged', adaOld));
    openBox(ADA);
    await pickMore('Merge duplicate');
    fireEvent.click(await dialog().findByRole('button', { name: /ada\.old@members\.example/ }));
    fireEvent.click(await dialog().findByTestId('keep-second'));
    fireEvent.click(dialog().getByRole('button', { name: 'Merge' }));
    fireEvent.click(await dialog().findByRole('button', { name: 'Go ahead anyway' }));
    await waitFor(() => expect(orgService.mergeMemberListEntries).toHaveBeenCalledTimes(2));
    expect(orgService.mergeMemberListEntries).toHaveBeenLastCalledWith(GYM, ADA, ADA_OLD, true);
  });

  it('H1: a box changed after a refused save takes the old confirm away, and Save sends the form as it is now', async () => {
    orgService.changeMemberListEntry.mockRejectedValueOnce(leaves()).mockResolvedValueOnce(written('changed', ada));
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'new@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    expect(await dialog().findByRole('button', { name: 'Go ahead anyway' })).toBeTruthy();
    fireEvent.change(dialog().getByLabelText('Status'), { target: { value: 'Frozen' } });
    expect(dialog().queryByRole('button', { name: 'Go ahead anyway' })).toBeNull();
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.changeMemberListEntry).toHaveBeenCalledTimes(2));
    expect(orgService.changeMemberListEntry).toHaveBeenLastCalledWith(GYM, ADA, { email: 'new@members.example', status: 'Frozen' });
  });

  it('H1: "Go ahead anyway" sends exactly the change that was refused', async () => {
    orgService.changeMemberListEntry.mockRejectedValueOnce(leaves()).mockResolvedValueOnce(written('changed', ada));
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'new@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    fireEvent.click(await dialog().findByRole('button', { name: 'Go ahead anyway' }));
    await waitFor(() => expect(orgService.changeMemberListEntry).toHaveBeenCalledTimes(2));
    expect(orgService.changeMemberListEntry).toHaveBeenLastCalledWith(GYM, ADA, { email: 'new@members.example', acknowledgeLeavesList: true });
  });

  it('H3: after Remove from list then Delete permanently, nothing still says the record is kept', async () => {
    orgService.takeOffMemberListEntry.mockResolvedValue(written('taken_off', { ...ada, formerAt: '2026-09-25T10:00:00.000Z' }));
    orgService.deleteFormerMemberListEntry.mockResolvedValue({ data: { deleted: true, version: 6 } });
    openBox(ADA);
    await pickMore('Remove');
    fireEvent.click(within(screen.getByTestId('confirm-take-off')).getByRole('button', { name: 'Remove' }));
    expect(await dialog().findByText(/Their details are kept/)).toBeTruthy();
    fireEvent.click(await dialog().findByRole('button', { name: 'Delete permanently' }));
    // Before it goes, the box says what stays: the money, with no name (18m).
    expect(within(screen.getByTestId('confirm-delete')).getByText(/Payments they made stay in your sales and reports, as “A deleted member”./)).toBeTruthy();
    expect(within(screen.getByTestId('confirm-delete')).getByText(/Waivers signed at the front desk and membership agreements are kept for six years, for the owner, in Settings./)).toBeTruthy();
    fireEvent.click(within(screen.getByTestId('confirm-delete')).getByRole('button', { name: 'Delete permanently' }));
    await screen.findByTestId('deleted-note');
    expect(dialog().queryByText(/Their details are kept/)).toBeNull();
  });

  it('L1: the Merge search takes no more than the server reads', async () => {
    openBox(ADA);
    await pickMore('Merge duplicate');
    expect(dialog().getByLabelText('Find the other profile').getAttribute('maxLength')).toBe(String(MEMBER_LIST_QUERY_MAX_CHARS));
  });
});
describe("5b-v-c: the one main button, and Invite asks first (spec Part 3 §18.6, §18.7)", () => {
  const went = { state: 'sent', reason: null, at: '2026-09-20T10:01:00.000Z', result: 'delivered' };
  const pending = { state: 'pending', invitedAt: '2026-09-20T10:00:00.000Z', email: went, sentAgain: 0, waitingSince: null, notMeAt: null };
  const cases = [
    ['not invited, with an email', {}, 'Invite to app'],
    ['invited', { invitation: pending, app: { word: 'invited', tone: 'grey', at: '2026-09-20T10:00:00.000Z', line: null, lineTone: 'plain' } }, 'Send again'],
    [
      'removed from the app',
      {
        invitation: { ...pending, state: 'withdrawn', removedAt: '2026-09-26T09:30:00.000Z', addressRemovedAt: null, wrongPersonAt: null },
        app: { word: 'not_in_app', tone: 'grey', at: '2026-09-26T09:30:00.000Z', line: 'Removed from app · 26 Sep', lineTone: 'plain' },
      },
      'Invite again',
    ],
    ['in the app', { inApp: true, app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' } }, 'Edit'],
    ['with no email', { email: null, phone: '+447700900123' }, 'Edit'],
    ['under 18', { dateOfBirth: '2015-03-14', app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Under 18', lineTone: 'plain' } }, 'Edit'],
    ['a past member', { formerAt: '2026-08-01T10:00:00.000Z' }, 'Put back on your list'],
  ];
  // The main button by their state comes first beside the name. The page's one orange button is
  // the strip's under the name (V2a, §17.11; `personPage.render.test.jsx`), so beside the name it
  // is plain; a past member's Put back on your list stays orange while the strip has none.
  it.each(cases)('%s: the right main button first beside the name', async (_label, over, main) => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(person(ADA, 'Ada Lovelace', over)));
    openBox(ADA);
    await dialog().findByRole('heading', { name: 'Ada Lovelace' });
    const head = within(screen.getByTestId('member-person').querySelector('header'));
    const pressable = head.getAllByRole('button').filter((b) => b.getAttribute('aria-label') !== 'Close');
    expect(pressable[0].textContent).toBe(main);
    const orange = dialog()
      .getAllByRole('button')
      .filter((b) => b.classList.contains('c-btn-p'));
    expect(orange.map((b) => b.textContent)).toEqual(over.formerAt ? [main] : []);
  });

  it('Invite to app names the person and the address first; Cancel sends nothing', async () => {
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Invite to app' }));
    const ask = within(dialog().getByTestId('confirm-invite'));
    expect(ask.getByText('Invite Ada Lovelace to the app?')).toBeTruthy();
    expect(ask.getByText('One email goes to ada@members.example with a link to the app.')).toBeTruthy();
    expect(orgService.inviteMemberListEntry).not.toHaveBeenCalled();
    fireEvent.click(ask.getByRole('button', { name: 'Cancel' }));
    expect(dialog().queryByTestId('confirm-invite')).toBeNull();
    expect(dialog().getByRole('button', { name: 'Invite to app' })).toBeTruthy();
    expect(orgService.inviteMemberListEntry).not.toHaveBeenCalled();
  });

  it('opens as a page of its own with the App word under the name, in the console look', async () => {
    openBox(ADA);
    await dialog().findByRole('heading', { name: 'Ada Lovelace' });
    expect(screen.getByRole('dialog').classList.contains('c-person')).toBe(true);
    expect(dialog().getByText('Not in the app').classList.contains('c-tag')).toBe(true);
  });
});

describe('a person on the list', () => {
  it('shows both records side by side, every field, the ones that differ marked, so two different people can be told apart', async () => {
    const liam = person(ADA, 'Liam Hughes', { email: 'liam.hughes@members.example', phone: '+447700900302', memberNumber: 'M-103', dateOfBirth: '1990-03-12', joinedOn: '2025-03-03', status: 'Frozen', inApp: true, extra: [{ key: 'locker', label: 'Locker', value: '4' }] });
    const other = person(ADA_OLD, 'Liam Hughes', { email: 'liam.h@members.example', phone: null, memberNumber: null, dateOfBirth: '2008-07-01', joinedOn: '2026-09-01', status: 'Active', formerAt: '2026-08-01T10:00:00.000Z' });
    orgService.getMemberListEntry.mockImplementation((_gym, id) => Promise.resolve(entryAnswer(id === ADA ? liam : other)));
    orgService.getMemberListEntries.mockResolvedValue(pageOf([other]));
    openBox(ADA);
    await pickMore('Merge duplicate');
    fireEvent.click(await dialog().findByRole('button', { name: /liam\.h@members\.example/ }));
    const compare = await screen.findByTestId('merge-compare');
    const cell = (side, key) => within(compare).getByTestId(`join-${side}-${key}`).textContent;
    // This record first, the one picked second.
    expect([cell('first', 'dateOfBirth'), cell('second', 'dateOfBirth')]).toEqual(['12 Mar 1990', '1 Jul 2008']);
    expect([cell('first', 'joinedOn'), cell('second', 'joinedOn')]).toEqual(['3 Mar 2025', '1 Sep 2026']);
    expect([cell('first', 'phone'), cell('second', 'phone')]).toEqual(['+447700900302', '—']);
    expect([cell('first', 'app'), cell('second', 'app')]).toEqual(['Yes', 'No']);
    expect([cell('first', 'list'), cell('second', 'list')]).toEqual(['On the list', 'Past member']);
    expect([cell('first', 'extra:locker'), cell('second', 'extra:locker')]).toEqual(['4', '—']);
    const shaded = [...compare.querySelectorAll('tr[data-differs=true]')].map((r) => r.querySelector('th').textContent);
    expect(shaded).toEqual(['Email', 'Phone', 'Member number', 'Date of birth', 'Join date', 'Status', 'On the list', 'In the app', 'Locker']);
    expect(within(compare).getByText('9 of 10 details differ.')).toBeTruthy();
    // Nothing either record holds is not a row.
    expect(within(compare).queryByTestId('join-first-endsOn')).toBeNull();
    // The name is the same, so it is not marked.
    expect(within(compare).getByTestId('join-first-fullName').textContent).toBe('Liam Hughes');
  });
  it("draws that person's tags and notes: their own record, the gym's day, and no buttons where the page has none", async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(person(ADA, 'Ada Lovelace')));
    notesDrawn.mockClear();
    openBox(ADA, { readOnly: true, gym: { timezone: 'America/Chicago' } });
    await dialog().findByRole('heading', { name: 'Contact details' });
    expect(notesDrawn).toHaveBeenLastCalledWith({ gymId: GYM, entryId: ADA, name: 'Ada Lovelace', readOnly: true, timeZone: 'America/Chicago', onTyping: expect.any(Function) });
  });
  it("shows every kept field, the gym's own columns and who uses the app", async () => {
    orgService.getMemberListEntry.mockResolvedValue(
      entryAnswer(
        person(ADA, 'Ada Lovelace', {
          phone: '+447700900123',
          membershipType: 'Gold',
          endsOn: '2026-10-03',
          endsOnKind: 'renews',
          inApp: true,
          app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' },
          handEdited: ['phone'],
          extra: [{ key: 'locker', label: 'Locker', value: '12' }],
          members: [{ userId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', displayName: 'Ada L', joinedAt: '2026-09-02T10:00:00.000Z', visits: 4, lastVisitOn: '2026-09-20' }],
        }),
      ),
    );
    openBox(ADA);
    // The number in its groups (33e): its text is the number as it is kept.
    expect((await dialog().findByText('+44')).closest('.c-phone').textContent).toBe('+447700900123');
    expect(dialog().getByText('Gold')).toBeTruthy();
    expect(dialog().getByText('Renews 3 Oct 2026')).toBeTruthy();
    expect(dialog().getByText('Locker')).toBeTruthy();
    expect(dialog().getByText('12')).toBeTruthy();
    // The App word, and the App section of who uses the app.
    expect(dialog().getByText('In the app')).toBeTruthy();
    expect(dialog().getByRole('heading', { name: 'App' })).toBeTruthy();
    expect(dialog().getByText(/4 visits · last 20 Sep 2026/)).toBeTruthy();
    expect(dialog().getByText(/Changed by hand: Phone/)).toBeTruthy();
  });

  it("Remove names, in its box, whose app access ends, and says less for someone nobody uses the app as (One Remove)", async () => {
    const ADA_APP = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    orgService.getMemberListEntry.mockResolvedValue(
      entryAnswer({
        ...ada,
        inApp: true,
        removeEndsApp: true,
        removeEndsAppFor: [ADA_APP],
        members: [{ userId: ADA_APP, displayName: 'Ada L', joinedAt: '2026-09-07T10:00:00.000Z', visits: 2, lastVisitOn: null, sharedEmail: false }],
        app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' },
      }),
    );
    openBox(ADA);
    await pickMore('Remove');
    const box = within(screen.getByTestId('confirm-take-off'));
    expect(box.getByText('Remove Ada Lovelace?')).toBeTruthy();
    expect(box.getByText(/They'll be moved to past members\. Ada L will lose access to your gym in the app\./)).toBeTruthy();
    expect(box.getByText(/you can put them back at any time/)).toBeTruthy();
    cleanup();

    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(ada));
    openBox(ADA);
    await pickMore('Remove');
    const plain = within(screen.getByTestId('confirm-take-off'));
    expect(plain.getByText(/They'll be moved to past members\./)).toBeTruthy();
    expect(plain.queryByText(/use the app/)).toBeNull();
    expect(plain.queryByText(/lose access/)).toBeNull();
  });

  it("a family's shared email the list can't place: the page names her with no Not …?, and Remove says she keeps her access (round one, High-1)", async () => {
    const MUM = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const line = "Mum uses the app with the email address Ada Lovelace and Leo Lovelace share, so we can't tell which of them it is. Give each of them their own email address.";
    orgService.getMemberListEntry.mockResolvedValue(
      entryAnswer({
        ...ada,
        inApp: true,
        removeEndsApp: false,
        removeEndsAppFor: [],
        members: [{ userId: MUM, displayName: 'Mum', joinedAt: '2026-09-07T10:00:00.000Z', visits: 0, lastVisitOn: null, sharedEmail: true }],
        app: { word: 'in_app', tone: 'amber', at: null, line, lineTone: 'amber' },
      }),
    );
    openBox(ADA);
    const who = within(await screen.findByTestId('in-app-person'));
    expect(who.getByText('Mum')).toBeTruthy();
    expect(who.queryByRole('button', { name: /^Not / })).toBeNull();
    expect(dialog().getByText(line)).toBeTruthy();
    await pickMore('Remove');
    const box = within(screen.getByTestId('confirm-take-off'));
    expect(box.getByText(/They'll be moved to past members\. Mum keeps app access: we can't tell whether they are Ada Lovelace\./)).toBeTruthy();
    expect(box.queryByText(/lose access/)).toBeNull();
  });

  it('asks before removing somebody from the list, then shows them as a past member with Put back and Delete permanently beside it', async () => {
    const off = { ...ada, formerAt: '2026-09-25T10:00:00.000Z' };
    orgService.takeOffMemberListEntry.mockResolvedValue(written('taken_off', off));
    openBox(ADA);
    await pickMore('Remove');
    expect(screen.getByTestId('confirm-take-off')).toBeTruthy();
    expect(orgService.takeOffMemberListEntry).not.toHaveBeenCalled();
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(orgService.takeOffMemberListEntry).not.toHaveBeenCalled();

    await pickMore('Remove');
    fireEvent.click(within(screen.getByTestId('confirm-take-off')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(orgService.takeOffMemberListEntry).toHaveBeenCalledWith(GYM, ADA));
    expect(await dialog().findByText(/Past member since 25 Sep 2026/)).toBeTruthy();
    expect(dialog().getByRole('button', { name: 'Put back on your list' })).toBeTruthy();
    // In plain view beside Put back, not under More (Kd's click-through, 2026-10-16).
    expect(dialog().getByTestId('delete-press').textContent).toBe('Delete permanently');
    fireEvent.click(dialog().getByRole('button', { name: /^More/ }));
    expect(dialog().queryByRole('menuitem', { name: /^Delete/ })).toBeNull();
    expect(dialog().queryByRole('menuitem', { name: /^Remove/ })).toBeNull();

    // Put back undoes both (RULINGS 2026-09-27): the answer says whether their app came back.
    orgService.restoreMemberListEntry.mockResolvedValue({ data: { ...written('restored', ada).data, app: 'back' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Put back on your list' }));
    await waitFor(() => expect(orgService.restoreMemberListEntry).toHaveBeenCalledWith(GYM, ADA));
    expect(await dialog().findByText('Put back on your list, with their app access.')).toBeTruthy();
  });

  it('Put back with no free place on the plan says the app access was not given back, and what to do', async () => {
    const off = { ...ada, formerAt: '2026-09-25T10:00:00.000Z' };
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(off));
    openBox(ADA);
    orgService.restoreMemberListEntry.mockResolvedValue({ data: { ...written('restored', ada).data, app: 'no_place' } });
    fireEvent.click(await dialog().findByRole('button', { name: 'Put back on your list' }));
    expect(
      await dialog().findByText(
        "Put back on your list. Their app access wasn't given back because your plan is full. Invite them again when it has room.",
      ),
    ).toBeTruthy();
  });

  it('someone removed from the app is invited again, asked first, never offered Send again (RULINGS 2026-09-26; round one, Low-8)', async () => {
    const removed = {
      ...ada,
      app: { word: 'not_in_app', tone: 'grey', at: '2026-09-26T09:30:00.000Z', line: 'Removed from app', lineTone: 'plain' },
      invitation: {
        state: 'withdrawn',
        invitedAt: '2026-09-20T10:00:00.000Z',
        email: null,
        sentAgain: 0,
        waitingSince: null,
        notMeAt: null,
        removedAt: '2026-09-26T09:30:00.000Z',
        addressRemovedAt: null,
        wrongPersonAt: null,
      },
    };
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(removed));
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Invite again' }));
    expect(dialog().queryByRole('button', { name: 'Send again' })).toBeNull();
    const box = within(screen.getByTestId('confirm-invite-again'));
    expect(box.getByText('Invite Ada Lovelace again?')).toBeTruthy();
    expect(box.getByText(/You removed Ada Lovelace from the app on 26 Sep 2026\. They'll get one invitation email at/)).toBeTruthy();
    expect(orgService.resendMemberListInvite).not.toHaveBeenCalled();
    // Pressed in the box: one email, through the same door Send again uses.
    orgService.resendMemberListInvite.mockResolvedValue({
      data: { invite: { outcome: 'queued', invitation: { ...removed.invitation, state: 'pending', removedAt: null } } },
    });
    fireEvent.click(box.getByRole('button', { name: 'Invite again' }));
    await waitFor(() => expect(orgService.resendMemberListInvite).toHaveBeenCalledWith(GYM, ADA));
    cleanup();

    // An address staff said is somebody else's is offered nothing.
    const wrong = { ...removed, invitation: { ...removed.invitation, removedAt: null, wrongPersonAt: '2026-09-26T09:30:00.000Z' } };
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(wrong));
    openBox(ADA);
    await dialog().findByRole('button', { name: 'Edit' });
    expect(dialog().queryByRole('button', { name: 'Invite again' })).toBeNull();
    expect(dialog().queryByRole('button', { name: 'Send again' })).toBeNull();
    expect(dialog().queryByRole('button', { name: 'Invite to app' })).toBeNull();
  });

  describe("who uses the app with a record, and Not this person (RULINGS 2026-09-28: the email is the link)", () => {
    const DAN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const daniel = {
      ...person(ADA, 'Daniel Wu'),
      inApp: true,
      removeEndsApp: true,
      app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' },
      members: [{ userId: DAN, displayName: 'du', joinedAt: '2026-09-07T10:00:00.000Z', visits: 0, lastVisitOn: null }],
    };

    it('names who uses the app under the name they gave it, and asks nothing about the name', async () => {
      orgService.getMemberListEntry.mockResolvedValue(entryAnswer(daniel));
      openBox(ADA);
      const who = within(await screen.findByTestId('in-app-person'));
      expect(who.getByText('du')).toBeTruthy();
      // Round one of 5b-v-c, L3: §18.3's words, never "joined".
      expect(who.getByText(/· In the app since 7 Sep 2026/)).toBeTruthy();
      expect(who.queryByText(/joined/)).toBeNull();
      expect(dialog().queryByText(/Check this is them/)).toBeNull();
      expect(who.getByRole('button', { name: 'Not Daniel Wu?' })).toBeTruthy();
    });

    it('Not this person asks first, naming who loses the app and who stays, then takes out that one account', async () => {
      orgService.getMemberListEntry.mockResolvedValue(entryAnswer(daniel));
      openBox(ADA);
      fireEvent.click(within(await screen.findByTestId('in-app-person')).getByRole('button', { name: 'Not Daniel Wu?' }));
      const box = within(screen.getByTestId('confirm-not-them'));
      expect(box.getByText("Remove du's app access?")).toBeTruthy();
      expect(box.getByText(/du uses the app as Daniel Wu\. If du isn't Daniel Wu, remove their access to your gym in the app\./)).toBeTruthy();
      expect(box.getByText(/Daniel Wu stays on your list/)).toBeTruthy();
      fireEvent.click(box.getByRole('button', { name: 'Cancel' }));
      expect(orgService.notThem).not.toHaveBeenCalled();

      fireEvent.click(within(screen.getByTestId('in-app-person')).getByRole('button', { name: 'Not Daniel Wu?' }));
      const out = { ...daniel, inApp: false, removeEndsApp: false, members: [], app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Invitation cancelled', lineTone: 'plain' } };
      orgService.notThem.mockResolvedValue(written('not_them', out));
      fireEvent.click(within(screen.getByTestId('confirm-not-them')).getByRole('button', { name: 'Remove access' }));
      await waitFor(() => expect(orgService.notThem).toHaveBeenCalledWith(GYM, ADA, DAN));
      expect(
        await dialog().findByText('App access removed. Nothing more is sent to that email address: update it with Edit before inviting again.'),
      ).toBeTruthy();
      expect(orgService.takeOffMemberListEntry).not.toHaveBeenCalled();
    });

    it("offers no Not this person on a past member's page: Remove is there for them", async () => {
      orgService.getMemberListEntry.mockResolvedValue(entryAnswer({ ...daniel, formerAt: '2026-09-25T10:00:00.000Z' }));
      openBox(ADA);
      const who = within(await screen.findByTestId('in-app-person'));
      expect(who.queryByRole('button', { name: /^Not / })).toBeNull();
    });
  });

  it("a past member still in the app is removed from it here, as from 'Using the app' (Kd, 2026-09-27: one card in both places)", async () => {
    const grace = {
      ...person(ADA, 'Grace Hall'),
      formerAt: '2026-09-25T10:00:00.000Z',
      inApp: true,
      removeEndsApp: true,
      app: { word: 'in_app', tone: 'amber', at: null, line: "Grace still uses the app through your gym. Remove them from the app if they've left.", lineTone: 'amber' },
    };
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(grace));
    openBox(ADA);
    // §18.7: the amber line and its Remove from app on the page, not under More.
    const line = within(await dialog().findByTestId('past-in-app'));
    expect(line.getByText("Grace still uses the app through your gym. Remove them from the app if they've left.")).toBeTruthy();
    fireEvent.click(dialog().getByRole('button', { name: /^More/ }));
    expect(dialog().queryByRole('menuitem', { name: /^Remove/ })).toBeNull();
    fireEvent.click(line.getByRole('button', { name: 'Remove from app' }));
    const box = within(screen.getByTestId('confirm-take-off'));
    expect(box.getByText("Remove Grace Hall's app access?")).toBeTruthy();
    expect(box.getByText(/already a past member\. This removes their access to your gym in the app\./)).toBeTruthy();
    const done = { ...grace, inApp: false, removeEndsApp: false, app: { word: 'not_in_app', tone: 'grey', at: '2026-09-27T10:00:00.000Z', line: 'Removed from app', lineTone: 'plain' } };
    orgService.takeOffMemberListEntry.mockResolvedValue(written('removed_from_app', done));
    // Round one of 5b-v-c, L2: the button says what it takes away.
    expect(box.queryByRole('button', { name: 'Remove' })).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Remove access' }));
    await waitFor(() => expect(orgService.takeOffMemberListEntry).toHaveBeenCalledWith(GYM, ADA));
    expect(await dialog().findByText('App access removed. They remain a past member.')).toBeTruthy();
  });

  it('offers no Remove on a past member whose Remove would change nothing', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer({ ...person(ADA, 'Sam Park'), formerAt: '2026-09-25T10:00:00.000Z', removeEndsApp: false }));
    openBox(ADA);
    expect(await dialog().findByRole('button', { name: 'Delete permanently' })).toBeTruthy();
    fireEvent.click(dialog().getByRole('button', { name: /^More/ }));
    expect(dialog().queryByRole('menuitem', { name: /^Remove/ })).toBeNull();
    expect(dialog().queryByRole('button', { name: 'Remove from app' })).toBeNull();
  });

  it('says an invitation stops working when somebody invited is removed from the list', async () => {
    orgService.getMemberListEntry.mockResolvedValue(
      entryAnswer(person(ADA, 'Ada Lovelace', { invitation: { state: 'pending', invitedAt: '2026-09-20T10:00:00.000Z', email: null, sentAgain: 0, waitingSince: null, notMeAt: null } })),
    );
    openBox(ADA);
    await pickMore('Remove');
    expect(within(screen.getByTestId('confirm-take-off')).getByText(/pending invitation will be cancelled/)).toBeTruthy();
  });

  it('offers no Delete permanently on somebody still on the list', async () => {
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: /^More/ }));
    expect(dialog().getByRole('menuitem', { name: /^Merge duplicate/ })).toBeTruthy();
    expect(dialog().queryByRole('menuitem', { name: /^Delete/ })).toBeNull();
    expect(dialog().queryByRole('button', { name: 'Delete permanently' })).toBeNull();
  });

  it('starts Merge duplicate with the name already searched, so a second record under it shows at once', async () => {
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ada, adaOld]));
    openBox(ADA);
    await pickMore('Merge duplicate');
    expect(dialog().getByLabelText('Find the other profile').value).toBe('Ada Lovelace');
    expect(await dialog().findByRole('button', { name: /ada\.old@members\.example/ })).toBeTruthy();
    expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'records=all&query=Ada+Lovelace');
  });

  it('deletes a past member permanently only on the second tap, and says it was done', async () => {
    orgService.deleteFormerMemberListEntry.mockResolvedValue({ data: { deleted: true, version: 5 } });
    openBox(ADA_OLD);
    fireEvent.click(await dialog().findByRole('button', { name: 'Delete permanently' }));
    expect(orgService.deleteFormerMemberListEntry).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByTestId('confirm-delete')).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(orgService.deleteFormerMemberListEntry).toHaveBeenCalledWith(GYM, ADA_OLD));
    expect((await screen.findByTestId('deleted-note')).textContent).toBe('Ada Lovelace was deleted permanently.');
    expect(onChanged).toHaveBeenCalled();
  });

  // 18d-iii-b-ii-b-ii-b-ii: the question says what Delete permanently does about their customer in the gym's Square.
  describe('Delete permanently and their customer in Square', () => {
    const past = (squareOnDelete) => entryAnswer({ ...adaOld, squareOnDelete });
    const ask = async (squareOnDelete, props = {}) => {
      orgService.getMemberListEntry.mockResolvedValue(past(squareOnDelete));
      orgService.deleteFormerMemberListEntry.mockResolvedValue({ data: { deleted: true, version: 5, squareDeleting: squareOnDelete === 'deletes' ? 1 : 0 } });
      render(
        <MemoryRouter>
          <MemberListPerson gymId={GYM} entryId={ADA_OLD} list={LIST} words={WORDS} readOnly={false} canRemove onClose={onClose} onChanged={onChanged} {...props} />
        </MemoryRouter>,
      );
      fireEvent.click(await dialog().findByRole('button', { name: 'Delete permanently' }));
      return within(screen.getByTestId('confirm-delete'));
    };

    it('a customer the app added is said to be deleted from Square too, and the done line says it is being deleted', async () => {
      const box = await ask('deletes');
      expect(box.getByTestId('delete-square').textContent).toBe('Ada Lovelace is in your Square customer list, added by the app, and is deleted from it too. If Square is still charging them, or they were changed in Square, they stay.');
      fireEvent.click(box.getByRole('button', { name: 'Delete permanently' }));
      expect((await screen.findByTestId('deleted-note')).textContent).toBe('Ada Lovelace was deleted permanently. They are also being deleted from your Square customer list.');
    });

    it('a customer that stays is said to stay, and the done line says nothing of Square', async () => {
      const box = await ask('stays');
      expect(box.getByTestId('delete-square').textContent).toBe('Ada Lovelace is in your Square customer list, but the app didn’t add them, so they stay there.');
      fireEvent.click(box.getByRole('button', { name: 'Delete permanently' }));
      expect((await screen.findByTestId('deleted-note')).textContent).toBe('Ada Lovelace was deleted permanently.');
    });

    it('nobody in Square: the question says nothing about Square', async () => {
      const box = await ask('none');
      expect(box.queryByTestId('delete-square')).toBeNull();
      expect(box.queryByTestId('delete-square-connect')).toBeNull();
    });

    it('a customer the app cannot reach: the owner gets the button to Connect Square, anybody else reads who can', async () => {
      const owner = await ask('not_reached', { gym: { slug: 'iron-house', orgType: 'gym', staffRole: 'owner' } });
      expect(owner.getByTestId('delete-square').textContent).toBe('The app can’t reach your Square, or needs another permission from it, so Ada Lovelace stays in your Square customer list.');
      expect(owner.getByRole('link', { name: 'Open Square settings' }).getAttribute('href')).toBe('/console/iron-house/settings#payments');
      cleanup();
      const manager = await ask('not_reached', { gym: { slug: 'iron-house', orgType: 'gym', staffRole: 'manager', privileges: ['members.read', 'members.confirm', 'members.remove'] } });
      expect(manager.queryByRole('link', { name: 'Open Square settings' })).toBeNull();
      expect(manager.getByTestId('delete-square-owner').textContent).toBe('Only the owner can connect Square.');
    });
  });

  // 5e-iii: a past member still in the app loses it with their record, by the rule Remove from app uses; staff keep it.
  describe('Delete permanently and the app', () => {
    const U1 = '11111111-1111-4111-8111-111111111111';
    const U2 = '22222222-2222-4222-8222-222222222222';
    const member = (userId, displayName) => ({ userId, displayName, joinedAt: '2026-07-01T10:00:00.000Z', visits: 3, lastVisitOn: null, sharedEmail: false, waiverSigned: null });
    const ask = async (gym) => {
      orgService.getMemberListEntry.mockResolvedValue(
        entryAnswer({ ...adaOld, inApp: true, removeEndsApp: true, removeEndsAppFor: [U1], keepsAppFor: [U2], members: [member(U1, 'Ada Lovelace'), member(U2, 'Tom Coach')] }),
      );
      orgService.deleteFormerMemberListEntry.mockResolvedValue({ data: { deleted: true, version: 5, squareDeleting: 0, appEnded: true } });
      render(
        <MemoryRouter>
          <MemberListPerson gymId={GYM} gym={gym} entryId={ADA_OLD} list={LIST} words={WORDS} readOnly={false} canRemove onClose={onClose} onChanged={onChanged} />
        </MemoryRouter>,
      );
      fireEvent.click(await dialog().findByRole('button', { name: 'Delete permanently' }));
      return within(screen.getByTestId('confirm-delete'));
    };

    it('names who loses access and who keeps it, and the done line says their access has ended', async () => {
      const box = await ask({ slug: 'iron-house', orgType: 'gym', staffRole: 'owner' });
      expect(box.getByTestId('delete-app').textContent).toBe('Ada Lovelace will also lose access to your gym in the app. Their own account and workout history aren’t affected.');
      expect(box.getByTestId('delete-app-keeps').textContent).toBe('Tom Coach is on your staff, so they keep access to your gym in the app.');
      fireEvent.click(box.getByRole('button', { name: 'Delete permanently' }));
      expect((await screen.findByTestId('deleted-note')).textContent).toBe('Ada Lovelace was deleted permanently. They no longer have access to your gym in the app.');
    });

    it('a role that can’t remove app access reads why, and has no Delete button', async () => {
      const box = await ask({ slug: 'iron-house', orgType: 'gym', staffRole: 'manager', privileges: ['members.read', 'members.confirm'] });
      expect(box.getByTestId('delete-app').textContent).toBe('Ada Lovelace still uses the app. Deleting them also removes their access to your gym there, which your role can’t do. Ask the owner.');
      expect(box.queryByRole('button', { name: 'Delete permanently' })).toBeNull();
      expect(box.getByRole('button', { name: 'Back' })).toBeTruthy();
      expect(orgService.deleteFormerMemberListEntry).not.toHaveBeenCalled();
    });
  });

  it("goes ahead with a change that leaves app members off the list only when staff say so", async () => {
    orgService.changeMemberListEntry
      .mockRejectedValueOnce(refusal(409, { error: 'leaves_list', message: 'This would leave people who use the app off your list.', members: 1 }))
      .mockResolvedValueOnce(written('changed', { ...ada, email: 'new@members.example' }));
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'new@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    expect(await dialog().findByText(/leave people who use the app off your list/)).toBeTruthy();
    expect(orgService.changeMemberListEntry).toHaveBeenLastCalledWith(GYM, ADA, { email: 'new@members.example' });
    fireEvent.click(dialog().getByRole('button', { name: 'Go ahead anyway' }));
    await waitFor(() =>
      expect(orgService.changeMemberListEntry).toHaveBeenLastCalledWith(GYM, ADA, { email: 'new@members.example', acknowledgeLeavesList: true }),
    );
    expect(await dialog().findByText('Changes saved.')).toBeTruthy();
  });

  it("prints the server's own sentence when a change is refused", async () => {
    orgService.changeMemberListEntry.mockRejectedValue(refusal(400, { error: 'bad_email', message: "That email address doesn't look right. Check it and try again." }));
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'nope' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    expect(await dialog().findByText(/doesn't look right/)).toBeTruthy();
  });

  it("round one of 5b-v-c, L1: without members.remove, nothing that ends somebody's app is offered", async () => {
    const DAN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const inApp = {
      ...person(ADA, 'Daniel Wu'),
      inApp: true,
      removeEndsApp: true,
      app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' },
      members: [{ userId: DAN, displayName: 'du', joinedAt: '2026-09-07T10:00:00.000Z', visits: 0, lastVisitOn: null }],
    };
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(inApp));
    openBox(ADA, { canRemove: false });
    const who = within(await screen.findByTestId('in-app-person'));
    expect(who.queryByRole('button', { name: /^Not / })).toBeNull();
    fireEvent.click(dialog().getByRole('button', { name: /^More/ }));
    expect(dialog().queryByRole('menuitem', { name: /^Remove/ })).toBeNull();
    expect(dialog().getByRole('menuitem', { name: /^Merge duplicate/ })).toBeTruthy();
    cleanup();

    // A past member still in the app: the amber line stays, its button goes.
    const grace = { ...person(ADA, 'Grace Hall'), formerAt: '2026-09-25T10:00:00.000Z', inApp: true, removeEndsApp: true };
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(grace));
    openBox(ADA, { canRemove: false });
    const line = within(await dialog().findByTestId('past-in-app'));
    expect(line.getByText(/Grace Hall is still in the app through your gym\./)).toBeTruthy();
    expect(line.queryByRole('button', { name: 'Remove from app' })).toBeNull();
    cleanup();

    // Nobody uses the app with this record: Remove only moves it, which the list's tick allows.
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(ada));
    openBox(ADA, { canRemove: false });
    fireEvent.click(await dialog().findByRole('button', { name: /^More/ }));
    expect(dialog().getByRole('menuitem', { name: /^Remove/ })).toBeTruthy();
  });

  it('greys every change on a gym whose plan has lapsed', async () => {
    openBox(ADA, { readOnly: true });
    expect((await dialog().findByRole('button', { name: 'Edit' })).disabled).toBe(true);
    expect(dialog().getByRole('button', { name: /^More/ }).disabled).toBe(true);
  });

  it('closes only by its X', async () => {
    openBox(ADA);
    await dialog().findByText('ada@members.example');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(screen.getByTestId('member-person'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(dialog().getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// 23a-ii: where the app answers for a person (`held`, what the Members list's row reads),
// their page says their status, membership, dates and payment ONCE, in the Memberships box.
describe("the gym's waiver on a person's page (3e-i)", () => {
  const MUM = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const inApp = (over, page = {}) =>
    entryAnswer({
      ...ada,
      inApp: true,
      waiverInUse: true,
      members: [{ userId: MUM, displayName: 'Ada L', joinedAt: '2026-09-07T10:00:00.000Z', visits: 0, lastVisitOn: null, sharedEmail: false, ...over }],
      ...page,
    });

  it('says who signed, on what day and under what name', async () => {
    orgService.getMemberListEntry.mockResolvedValue(inApp({ waiverSigned: { name: 'Ada Lovelace', at: '2026-10-13T09:00:00.000Z' } }));
    openBox(ADA);
    const who = within(await screen.findByTestId('in-app-person'));
    expect(who.getByTestId('waiver-line').textContent).toBe('Waiver signed on 13 Oct 2026 as Ada Lovelace');
    // The state is a coloured label, so it is seen at a glance.
    expect(who.getByText('Waiver signed').className).toContain('c-tag-good');
  });

  it('says not signed for somebody in the app who has not, and offers to sign at the desk', async () => {
    orgService.getMemberListEntry.mockResolvedValue(inApp({ waiverSigned: null }));
    openBox(ADA);
    const who = within(await screen.findByTestId('in-app-person'));
    expect(who.getByTestId('waiver-line').textContent).toBe('Waiver not signed');
    expect(who.getByText('Waiver not signed').className).toContain('c-tag-warn');
    const desk = within(screen.getByTestId('desk-waiver'));
    expect(desk.getByTestId('waiver-line').textContent).toBe('Waiver not signedAda Lovelace can sign it here at the desk, or in the app.');
    expect(desk.getByRole('button', { name: 'Sign waiver' })).toBeTruthy();
  });

  it('somebody in the app who signed at the desk: the App card never says not signed (round one, High-1)', async () => {
    orgService.getMemberListEntry.mockResolvedValue(
      inApp({ waiverSigned: null }, { waiverDesk: { name: 'Ada Lovelace', signer: 'person', at: '2026-10-14T09:00:00.000Z', by: 'Sam' } }),
    );
    openBox(ADA);
    const who = within(await screen.findByTestId('in-app-person'));
    expect(who.getByTestId('waiver-line').textContent).toBe('Signed at the desk · not signed in the app yet');
    expect(who.queryByText('Waiver not signed')).toBeNull();
    expect(within(screen.getByTestId('desk-waiver')).getByTestId('waiver-line').textContent).toBe('Waiver signedat the desk on 14 Oct 2026 as Ada Lovelace');
  });

  it("a relative on a shared email never reads as signed by the record's desk signature (re-check, High-A)", async () => {
    orgService.getMemberListEntry.mockResolvedValue(
      inApp({ displayName: 'Luis Reyes', sharedEmail: true, waiverSigned: null }, { waiverDesk: { name: 'Ada Lovelace', signer: 'person', at: '2026-10-14T09:00:00.000Z', by: 'Sam' } }),
    );
    openBox(ADA);
    const who = within(await screen.findByTestId('in-app-person'));
    expect(who.getByTestId('waiver-line').textContent).toBe('Waiver not signed');
    expect(who.queryByText('Signed at the desk')).toBeNull();
  });

  it('the one person in the app on a shared email: the desk card offers only the desk (round one, High-2)', async () => {
    orgService.getMemberListEntry.mockResolvedValue(inApp({ sharedEmail: true, waiverSigned: { name: 'Leo Lovelace', at: '2026-10-13T09:00:00.000Z' } }));
    openBox(ADA);
    await screen.findByTestId('in-app-person');
    expect(within(screen.getByTestId('desk-waiver')).getByTestId('waiver-line').textContent).toBe('Waiver not signedAda Lovelace can sign it here at the desk.');
  });

  it('shows no desk card for somebody who signed in the app', async () => {
    orgService.getMemberListEntry.mockResolvedValue(inApp({ waiverSigned: { name: 'Ada Lovelace', at: '2026-10-13T09:00:00.000Z' } }));
    openBox(ADA);
    await screen.findByTestId('in-app-person');
    expect(screen.queryByTestId('desk-waiver')).toBeNull();
  });

  // Round one, High-1. Ada's page; Leo, on the email they share, typed the signature.
  it("a family's shared email: Ada's page never says she signed, it names who typed the signature", async () => {
    orgService.getMemberListEntry.mockResolvedValue(inApp({ displayName: 'Mum', sharedEmail: true, waiverSigned: { name: 'Leo Lovelace', at: '2026-10-13T09:00:00.000Z' } }));
    openBox(ADA);
    const line = within(await screen.findByTestId('in-app-person')).getByTestId('waiver-line');
    expect(line.textContent).toBe("Signed as Leo Lovelace on 13 Oct 2026. This email address is shared, so we can't tell which of them signed.");
    expect(within(line).queryByText('Waiver signed')).toBeNull();
    expect(line.querySelector('.c-tag-good')).toBeNull();
    expect(within(line).getByText('Signed as Leo Lovelace').className).toContain('c-tag-plain');
  });

  // Round one, L7: the day is the gym's own, whatever calendar the reader's laptop is on.
  it("writes the day signed on the gym's own calendar", async () => {
    // 23:30 on 13 October in Los Angeles is already 14 October in London and Kolkata.
    orgService.getMemberListEntry.mockResolvedValue(inApp({ waiverSigned: { name: 'Ada Lovelace', at: '2026-10-14T06:30:00.000Z' } }));
    openBox(ADA, { gym: { timezone: 'America/Los_Angeles' } });
    expect(within(await screen.findByTestId('in-app-person')).getByTestId('waiver-line').textContent).toBe('Waiver signed on 13 Oct 2026 as Ada Lovelace');
  });

  it('says why somebody with no app has not signed', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer({ ...ada, waiverInUse: true, members: [] }));
    openBox(ADA);
    expect((await screen.findByTestId('waiver-line')).textContent).toBe('Waiver not signedAda Lovelace can sign it here at the desk, or in the app when they join.');
  });

  it('says nothing about a waiver at a gym that asks for none', async () => {
    orgService.getMemberListEntry.mockResolvedValue(inApp({ waiverSigned: null }, { waiverInUse: false }));
    openBox(ADA);
    await screen.findByTestId('in-app-person');
    expect(screen.queryByTestId('waiver-line')).toBeNull();
    expect(dialog().queryByText(/waiver/i)).toBeNull();
  });
});

describe('signed at the desk (3e-ii)', () => {
  const WAIVER = { id: '99999999-9999-4999-8999-999999999999', version: 2, text: 'I take part at my own risk.' };
  const page = (over = {}) => entryAnswer({ ...ada, waiverInUse: true, members: [], dateOfBirth: null, ...over });
  const box = (over = {}) => ({ data: { gymName: 'Iron House', personName: 'Ada Lovelace', timezone: 'Europe/London', waiver: WAIVER, minor: false, signed: null, ...over } });
  const desk = () => within(screen.getByTestId('desk-waiver'));
  const openDesk = async (extra = {}) => {
    openBox(ADA, extra);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign waiver' }));
    return await screen.findByRole('dialog', { name: 'Sign the waiver' });
  };

  it('hands the screen over, shows the words, and signs only with a name and the tick', async () => {
    orgService.getMemberListEntry.mockResolvedValue(page());
    orgService.getDeskWaiver.mockResolvedValue(box());
    orgService.signAtDesk.mockResolvedValue({ data: { signed: { name: 'Ada Lovelace', signer: 'person', at: '2026-10-14T09:00:00.000Z', by: 'Sam' } } });
    const group = within(await openDesk());
    expect(await group.findByText('Hand this screen to Ada Lovelace. They read the waiver and sign it themselves.')).toBeTruthy();
    expect(group.getByRole('region', { name: "Iron House's waiver" }).textContent).toBe(WAIVER.text);
    const sign = group.getByRole('button', { name: 'Sign' });
    expect(sign.disabled).toBe(true);
    fireEvent.change(group.getByLabelText('Your full name'), { target: { value: 'Ada Lovelace' } });
    expect(sign.disabled).toBe(true);
    fireEvent.click(group.getByRole('checkbox', { name: 'I have read this waiver and I agree to it.' }));
    expect(sign.disabled).toBe(false);
    fireEvent.click(sign);
    await waitFor(() => expect(orgService.signAtDesk).toHaveBeenCalledWith(GYM, ADA, { waiverId: WAIVER.id, signer: 'person', name: 'Ada Lovelace' }));
    expect((await desk().findByRole('status')).textContent).toBe("Signed. Ada Lovelace's waiver is kept on their page.");
    expect(desk().getByTestId('waiver-line').textContent).toBe('Waiver signedat the desk on 14 Oct 2026 as Ada Lovelace');
    expect(desk().queryByRole('button', { name: 'Sign waiver' })).toBeNull();
  });

  it('asks a parent or guardian to sign for somebody under 18, and never offers the child', async () => {
    orgService.getMemberListEntry.mockResolvedValue(page());
    orgService.getDeskWaiver.mockResolvedValue(box({ minor: true }));
    orgService.signAtDesk.mockResolvedValue({ data: { signed: { name: 'Mum Lovelace', signer: 'guardian', at: '2026-10-14T09:00:00.000Z', by: 'Sam' } } });
    const group = within(await openDesk());
    expect(await group.findByText('Ada Lovelace is under 18. Hand this screen to their parent or guardian, who reads the waiver and signs it for them.')).toBeTruthy();
    expect(group.queryByRole('radiogroup')).toBeNull();
    fireEvent.change(group.getByLabelText("Parent or guardian's full name"), { target: { value: 'Mum Lovelace' } });
    fireEvent.click(group.getByRole('checkbox', { name: "I am Ada Lovelace's parent or guardian. I have read this waiver and I agree to it for them." }));
    fireEvent.click(group.getByRole('button', { name: 'Sign' }));
    await waitFor(() => expect(orgService.signAtDesk).toHaveBeenCalledWith(GYM, ADA, { waiverId: WAIVER.id, signer: 'guardian', name: 'Mum Lovelace' }));
    expect((await desk().findByTestId('waiver-line')).textContent).toBe('Waiver signedat the desk on 14 Oct 2026 by Mum Lovelace, parent or guardian');
  });

  it('asks who is signing where the record holds no date of birth, and shows nothing to sign until it is answered', async () => {
    orgService.getMemberListEntry.mockResolvedValue(page());
    orgService.getDeskWaiver.mockResolvedValue(box({ minor: null }));
    const group = within(await openDesk());
    const who = await group.findByRole('radiogroup', { name: 'Who is signing?' });
    expect(group.queryByRole('region')).toBeNull();
    fireEvent.click(within(who).getByRole('radio', { name: 'A parent or guardian, for someone under 18' }));
    expect(group.getByText("Hand this screen to Ada Lovelace's parent or guardian. They read the waiver and sign it for Ada Lovelace.")).toBeTruthy();
    fireEvent.click(within(who).getByRole('radio', { name: 'Ada Lovelace' }));
    expect(group.getByLabelText('Your full name')).toBeTruthy();
  });

  it('new words while the box was open: nothing is signed, it says so, and the new words are read again with the tick off', async () => {
    orgService.getMemberListEntry.mockResolvedValue(page());
    orgService.getDeskWaiver
      .mockResolvedValueOnce(box())
      .mockResolvedValueOnce(box({ waiver: { ...WAIVER, id: '88888888-8888-4888-8888-888888888888', version: 3, text: 'New words.' } }));
    orgService.signAtDesk.mockRejectedValue({ response: { status: 409, data: { error: 'waiver_changed', message: 'Iron House has changed its waiver. Read the new one below, then agree to it.' } } });
    const group = within(await openDesk());
    fireEvent.change(await group.findByLabelText('Your full name'), { target: { value: 'Ada Lovelace' } });
    fireEvent.click(group.getByRole('checkbox'));
    fireEvent.click(group.getByRole('button', { name: 'Sign' }));
    expect((await group.findByRole('alert')).textContent).toBe('Iron House has changed its waiver. Read the new one below, then agree to it.');
    await waitFor(() => expect(group.getByRole('region').textContent).toBe('New words.'));
    expect(group.getByRole('checkbox').getAttribute('aria-checked')).toBe('false');
    expect(group.getByRole('button', { name: 'Sign' }).disabled).toBe(true);
    expect(desk().getByTestId('waiver-line').textContent).toContain('Waiver not signed');
  });

  it("a record found to be under 18 at Sign: the box asks the guardian and empties the name typed (round one, Low-1)", async () => {
    orgService.getMemberListEntry.mockResolvedValue(page());
    orgService.getDeskWaiver.mockResolvedValueOnce(box()).mockResolvedValueOnce(box({ minor: true }));
    orgService.signAtDesk.mockRejectedValue({ response: { status: 409, data: { error: 'guardian_needed', message: 'Ada Lovelace is under 18, so a parent or guardian signs for them.' } } });
    const group = within(await openDesk());
    fireEvent.change(await group.findByLabelText('Your full name'), { target: { value: 'Ada Lovelace' } });
    fireEvent.click(group.getByRole('checkbox'));
    fireEvent.click(group.getByRole('button', { name: 'Sign' }));
    expect(await group.findByLabelText("Parent or guardian's full name")).toBeTruthy();
    expect(group.getByLabelText("Parent or guardian's full name").value).toBe('');
    expect(group.getByRole('checkbox').getAttribute('aria-checked')).toBe('false');
  });

  it('changing who is signing empties the name typed', async () => {
    orgService.getMemberListEntry.mockResolvedValue(page());
    orgService.getDeskWaiver.mockResolvedValue(box({ minor: null }));
    const group = within(await openDesk());
    const who = await group.findByRole('radiogroup', { name: 'Who is signing?' });
    fireEvent.click(within(who).getByRole('radio', { name: 'Ada Lovelace' }));
    fireEvent.change(group.getByLabelText('Your full name'), { target: { value: 'Ada Lovelace' } });
    fireEvent.click(within(who).getByRole('radio', { name: 'A parent or guardian, for someone under 18' }));
    expect(group.getByLabelText("Parent or guardian's full name").value).toBe('');
  });

  it('Cancel closes the box and signs nothing', async () => {
    orgService.getMemberListEntry.mockResolvedValue(page());
    orgService.getDeskWaiver.mockResolvedValue(box());
    const group = within(await openDesk());
    fireEvent.click(await group.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Sign the waiver' })).toBeNull();
    expect(orgService.signAtDesk).not.toHaveBeenCalled();
  });

  it('a gym on no plan cannot open it', async () => {
    orgService.getMemberListEntry.mockResolvedValue(page());
    openBox(ADA, { readOnly: true });
    expect((await screen.findByRole('button', { name: 'Sign waiver' })).disabled).toBe(true);
  });
});

describe('23a-ii: Details and Edit agree with the Memberships box', () => {
  const heldGold = {
    status: 'active',
    memberships: ['Gold Monthly'],
    day: { what: 'renews', on: '2026-11-03' },
    payment: { state: 'due', since: '2026-10-03' },
  };
  // Her record came from the gym's old file; here she holds Gold Monthly.
  const fromFile = { status: 'Expired', membershipType: 'Gold 2019', paymentStatus: 'Unpaid', endsOn: '2026-09-01', endsOnKind: 'ends', joinedOn: '2024-01-05', dateOfBirth: '1990-04-02' };
  const priya = person(ADA, 'Priya Shah', { ...fromFile, held: heldGold });
  const nina = person(ADA, 'Nina Nothing', fromFile);
  const HELD_LABELS = ['Status', 'Membership', 'Payment status'];

  it("leaves the old file's status, membership, end date and payment out of Details for somebody who holds a membership here", async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(priya));
    openBox(ADA);
    await dialog().findByRole('heading', { name: 'Priya Shah' });
    for (const word of ['Expired', 'Gold 2019', 'Unpaid', 'Ends 1 Sep 2026']) expect(dialog().queryByText(word), word).toBeNull();
    for (const label of [...HELD_LABELS, 'End or renewal date']) expect(dialog().queryByText(label), label).toBeNull();
    // What the Memberships box does not say stays under Details.
    const details = within(dialog().getByRole('heading', { name: 'Details' }).closest('section'));
    expect(details.getByText('Join date')).toBeTruthy();
    expect(details.getByText('Date of birth')).toBeTruthy();
  });

  it("keeps every one of the gym's own words for somebody the app holds nothing for", async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(nina));
    openBox(ADA);
    await dialog().findByRole('heading', { name: 'Nina Nothing' });
    for (const word of ['Expired', 'Gold 2019', 'Unpaid', 'Ends 1 Sep 2026']) expect(dialog().getByText(word), word).toBeTruthy();
    fireEvent.click(dialog().getByRole('button', { name: 'Edit' }));
    for (const label of HELD_LABELS) expect(dialog().getByLabelText(label), label).toBeTruthy();
    expect(dialog().getByRole('button', { name: /End or renewal date/ })).toBeTruthy();
    expect(dialog().queryByTestId('edit-held-note')).toBeNull();
    // Edit keeps the order it had.
    const order = [...dialog().getByLabelText('Name').closest('form').querySelectorAll('.c-label')].map((el) => el.textContent);
    expect(order).toEqual(['Name', 'Email', 'Phone', 'Member number', 'Status', 'Membership', 'Payment status', 'Join date', 'End or renewal date', 'Date of birth', 'Locker']);
  });

  it('Edit asks for none of them, says where they are changed, and Save sends only what staff changed', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(priya));
    orgService.changeMemberListEntry.mockResolvedValue(written('changed', { ...priya, phone: '+447700900555' }));
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    for (const label of HELD_LABELS) expect(dialog().queryByLabelText(label), label).toBeNull();
    expect(dialog().queryByRole('button', { name: /End or renewal date/ })).toBeNull();
    expect(dialog().getByTestId('edit-held-note').textContent).toContain(
      "Priya Shah's status, payment and dates come from their memberships. Change them under Memberships.",
    );
    // The rest of the form is as it was.
    const order = [...dialog().getByLabelText('Name').closest('form').querySelectorAll('.c-label')].map((el) => el.textContent);
    expect(order).toEqual(['Name', 'Email', 'Phone', 'Member number', 'Join date', 'Date of birth', 'Locker']);
    fireEvent.change(dialog().getByLabelText('Phone'), { target: { value: '+447700900555' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.changeMemberListEntry).toHaveBeenCalledTimes(1));
    expect(orgService.changeMemberListEntry).toHaveBeenCalledWith(GYM, ADA, { phone: '+447700900555' });
    expect(await dialog().findByText('Changes saved.')).toBeTruthy();
  });

  it('Go to Memberships goes back to their page, sending nothing', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(priya));
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    fireEvent.click(within(dialog().getByTestId('edit-held-note')).getByRole('button', { name: 'Go to Memberships' }));
    expect(await dialog().findByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(dialog().queryByRole('button', { name: 'Save' })).toBeNull();
    expect(orgService.changeMemberListEntry).not.toHaveBeenCalled();
  });

  it('V2b-i: Go to Memberships with a change typed asks first, as Cancel does, and keeps it on Keep editing', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(priya));
    openBox(ADA);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Phone'), { target: { value: '+447700900444' } });
    fireEvent.click(within(dialog().getByTestId('edit-held-note')).getByRole('button', { name: 'Go to Memberships' }));
    expect(dialog().getByText("Your changes aren't saved. Close and lose them?")).toBeTruthy();
    fireEvent.click(dialog().getByRole('button', { name: 'Keep editing' }));
    expect(dialog().getByLabelText('Phone').value).toBe('+447700900444');
    fireEvent.click(within(dialog().getByTestId('edit-held-note')).getByRole('button', { name: 'Go to Memberships' }));
    fireEvent.click(dialog().getByRole('button', { name: 'Close without saving' }));
    expect(await dialog().findByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(orgService.changeMemberListEntry).not.toHaveBeenCalled();
  });

  it('says nothing was changed by hand about a word the page does not show; a word it shows is still named', async () => {
    // Picking a membership in Add member writes the type's name as the list's Membership word.
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer({ ...priya, handEdited: ['membershipType'] }));
    const first = openBox(ADA);
    await dialog().findByRole('heading', { name: 'Priya Shah' });
    expect(dialog().queryByText(/Changed by hand/)).toBeNull();
    first.unmount();

    orgService.getMemberListEntry.mockResolvedValue(entryAnswer({ ...priya, phone: '+447700900123', handEdited: ['membershipType', 'phone', 'status'] }));
    const second = openBox(ADA);
    expect(await dialog().findByText('Changed by hand: Phone. An import asks before it writes over these.')).toBeTruthy();
    second.unmount();

    // Somebody the app holds nothing for is shown the word, and told it was changed.
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer({ ...nina, handEdited: ['membershipType'] }));
    openBox(ADA);
    expect(await dialog().findByText('Changed by hand: Membership. An import asks before it writes over these.')).toBeTruthy();
  });

  it('a membership that is over is said once too: her old file\'s "Paid" is not put beside "Cancelled"', async () => {
    const over = { status: 'cancelled', memberships: ['Gold Monthly'], day: { what: 'cancelled', on: '2026-10-01' }, payment: null };
    // Her list's own word names the membership she had here, as it does once one is given.
    orgService.getMemberListEntry.mockResolvedValue(
      entryAnswer(person(ADA, 'Cara Cancelled', { ...fromFile, status: 'Active', membershipType: 'Gold Monthly', paymentStatus: 'Paid', held: over })),
    );
    openBox(ADA);
    await dialog().findByRole('heading', { name: 'Cara Cancelled' });
    for (const word of ['Active', 'Paid', 'Gold Monthly', 'Ends 1 Sep 2026']) expect(dialog().queryByText(word), word).toBeNull();
  });
});

describe('Add member', () => {
  it('sends the boxes filled in, then shows the person added', async () => {
    const added = person(BEA, 'Bea Hart', { extra: [{ key: 'locker', label: 'Locker', value: '7' }] });
    orgService.addMemberListEntry.mockResolvedValue(written('added', added));
    openBox(null);
    expect(dialog().getByRole('heading', { name: 'Add member' })).toBeTruthy();
    fireEvent.change(dialog().getByLabelText('Name'), { target: { value: 'Bea Hart' } });
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    fireEvent.change(dialog().getByLabelText('Locker'), { target: { value: '7' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    await waitFor(() =>
      expect(orgService.addMemberListEntry).toHaveBeenCalledWith(GYM, { fullName: 'Bea Hart', email: 'bea@members.example', extra: { locker: '7' } }),
    );
    expect(await dialog().findByText('Member added.')).toBeTruthy();
    expect(dialog().getByText('bea@members.example')).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });

  // The app numbers members itself (5e-i): the number filled in is the server's to give, so
  // two desks shown the same one are never given it twice; a number staff type is theirs.
  it('fills in the next member number and, left as it is, leaves it to the server to give', async () => {
    orgService.getNextMemberNumber.mockResolvedValue({ data: { memberNumber: 'M0042' } });
    orgService.addMemberListEntry.mockResolvedValue(written('added', person(BEA, 'Bea Hart', { memberNumber: 'M0043' })));
    openBox(null);
    const box = dialog().getByLabelText('Member number');
    await waitFor(() => expect(box.value).toBe('M0042'));
    expect(dialog().getByText('Your next member number. You can type a different one.')).toBeTruthy();
    fireEvent.change(dialog().getByLabelText('Name'), { target: { value: 'Bea Hart' } });
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    await waitFor(() => expect(orgService.addMemberListEntry).toHaveBeenCalledWith(GYM, { fullName: 'Bea Hart', email: 'bea@members.example' }));
    expect(orgService.getNextMemberNumber).toHaveBeenCalledWith(GYM);
    // The number given is the one on their page, and why it is not the one shown.
    expect(await dialog().findByText('M0043')).toBeTruthy();
    expect(dialog().getByText('Member added. Their member number is M0043, as M0042 was given to someone else a moment ago.')).toBeTruthy();
  });

  it('given the number shown, says nothing more than that they were added', async () => {
    orgService.getNextMemberNumber.mockResolvedValue({ data: { memberNumber: 'M0042' } });
    orgService.addMemberListEntry.mockResolvedValue(written('added', person(BEA, 'Bea Hart', { memberNumber: 'M0042' })));
    openBox(null);
    await waitFor(() => expect(dialog().getByLabelText('Member number').value).toBe('M0042'));
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    expect(await onTop('Member added.')).toBeTruthy();
  });

  it('an emptied number box says the person is still given the next number', async () => {
    openBox(null);
    const box = dialog().getByLabelText('Member number');
    await waitFor(() => expect(box.value).toBe('1'));
    fireEvent.change(box, { target: { value: '' } });
    expect(dialog().getByText('Left empty, they are given your next member number.')).toBeTruthy();
    expect(dialog().queryByText('Your next member number. You can type a different one.')).toBeNull();
  });

  it('sends a member number staff changed, as they typed it', async () => {
    orgService.addMemberListEntry.mockResolvedValue(written('added', person(BEA, 'Bea Hart', { memberNumber: 'M0100' })));
    openBox(null);
    const box = dialog().getByLabelText('Member number');
    await waitFor(() => expect(box.value).toBe('1'));
    fireEvent.change(box, { target: { value: 'M0100' } });
    expect(dialog().queryByText('Your next member number. You can type a different one.')).toBeNull();
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    await waitFor(() => expect(orgService.addMemberListEntry).toHaveBeenCalledWith(GYM, { email: 'bea@members.example', memberNumber: 'M0100' }));
  });

  it('a number somebody holds is refused with their name, and Open that profile opens them', async () => {
    const message = 'Member number 7 belongs to Ada Lovelace. Use another number, or open their record.';
    orgService.addMemberListEntry.mockRejectedValueOnce(refusal(409, { error: 'member_number_taken', message, entryId: ADA }));
    openBox(null);
    await waitFor(() => expect(dialog().getByLabelText('Member number').value).toBe('1'));
    fireEvent.change(dialog().getByLabelText('Member number'), { target: { value: '7' } });
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    expect(await dialog().findByText(message)).toBeTruthy();
    fireEvent.click(dialog().getByRole('button', { name: 'Open that profile' }));
    // What was typed is asked about first, as at every way out of the panel.
    fireEvent.click(dialog().getByRole('button', { name: 'Close without saving' }));
    await waitFor(() => expect(orgService.getMemberListEntry).toHaveBeenCalledWith(GYM, ADA));
  });

  it('with no number to offer, the box is empty and nothing is sent for it', async () => {
    orgService.getNextMemberNumber.mockRejectedValue(new Error('offline'));
    orgService.addMemberListEntry.mockResolvedValue(written('added', bea));
    openBox(null);
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    await waitFor(() => expect(orgService.getNextMemberNumber).toHaveBeenCalled());
    expect(dialog().getByLabelText('Member number').value).toBe('');
    // Nothing was offered, so the box does not promise a number (round one re-check, Low-B).
    expect(dialog().queryByText('Left empty, they are given your next member number.')).toBeNull();
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    await waitFor(() => expect(orgService.addMemberListEntry).toHaveBeenCalledWith(GYM, { email: 'bea@members.example' }));
  });

  it('shows the person already on the list rather than a second copy', async () => {
    orgService.addMemberListEntry.mockResolvedValue(written('already_on_list', bea));
    openBox(null);
    fireEvent.change(dialog().getByLabelText('Email'), { target: { value: 'bea@members.example' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    expect(await onTop('They are already on your list.')).toBeTruthy();
    expect(dialog().getByText('Bea Hart')).toBeTruthy();
  });
});

// ── May already be on your list (5b-iv-b; RULINGS 2026-09-30) ──
describe('Add member: may already be on your list', () => {
  const LIAM = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const LIAM_PAST = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const maybeRefusal = () =>
    refusal(
      409,
      memberListMayBeOnListSchema.parse({
        error: 'may_be_on_list',
        message: 'This person may already be on your list. Open a record to check, or add them anyway.',
        people: [
          { entryId: LIAM, fullName: 'Liam Hughes', email: 'liam@members.example', phone: null, memberNumber: 'GG-0042', past: false, sameName: true, samePhone: false, sameMemberNumber: true },
          { entryId: LIAM_PAST, fullName: 'Hughes, Liam', email: null, phone: '+919876543210', memberNumber: null, past: true, sameName: true, samePhone: true, sameMemberNumber: false },
        ],
      }),
    );
  const typeLiam = () => {
    fireEvent.change(dialog().getByLabelText('Name'), { target: { value: 'Liam Hughes' } });
    fireEvent.change(dialog().getByLabelText('Phone'), { target: { value: '9876543210' } });
  };

  it('names each record alike and what it shares, adds nobody, and Add anyway sends exactly the details warned about', async () => {
    orgService.addMemberListEntry.mockRejectedValueOnce(maybeRefusal());
    openBox(null);
    typeLiam();
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    const box = within(await dialog().findByTestId('maybe-box'));
    expect(box.getByRole('heading', { name: 'Liam Hughes may already be on your list' })).toBeTruthy();
    const rows = box.getAllByTestId('maybe-match').map((li) => li.textContent);
    expect(rows).toEqual([
      'Liam Hughesliam@members.example · Member number GG-0042Same name and member numberOpen',
      'Hughes, LiamPast member+919876543210Same name and phoneOpen',
    ]);
    expect(dialog().queryByText('Member added.')).toBeNull();
    expect(onChanged).not.toHaveBeenCalled();

    orgService.addMemberListEntry.mockResolvedValueOnce(written('added', person(ADA, 'Liam Hughes', { phone: '+919876543210' })));
    fireEvent.click(box.getByRole('button', { name: 'Add anyway' }));
    await waitFor(() =>
      expect(orgService.addMemberListEntry).toHaveBeenLastCalledWith(GYM, { fullName: 'Liam Hughes', phone: '9876543210', acknowledgedDuplicates: [LIAM, LIAM_PAST] }),
    );
    expect(await dialog().findByText('Member added.')).toBeTruthy();
    expect(dialog().queryByTestId('maybe-box')).toBeNull();
  });

  it('brings the warning into view and puts the focus on it, since Add member sits at the bottom of a long form', async () => {
    const scrolled = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this);
    };
    try {
      orgService.addMemberListEntry.mockRejectedValueOnce(maybeRefusal());
      openBox(null);
      typeLiam();
      fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
      const box = await dialog().findByTestId('maybe-box');
      await waitFor(() => expect(scrolled.some((el) => el.contains(box))).toBe(true));
      expect(document.activeElement?.contains(box)).toBe(true);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('brings a refusal into view the same way', async () => {
    const scrolled = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this);
    };
    try {
      orgService.addMemberListEntry.mockRejectedValueOnce(refusal(400, { error: 'bad_phone', message: "That phone number doesn't look right." }));
      openBox(null);
      typeLiam();
      fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
      const alert = await dialog().findByText("That phone number doesn't look right.");
      await waitFor(() => expect(scrolled.some((el) => el.contains(alert))).toBe(true));
      expect(document.activeElement?.contains(alert)).toBe(true);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('Add and invite warns first, and only Add and invite anyway invites', async () => {
    orgService.addMemberListEntry.mockRejectedValueOnce(maybeRefusal());
    openBox(null);
    typeLiam();
    fireEvent.click(dialog().getByRole('button', { name: 'Add and invite' }));
    const box = within(await dialog().findByTestId('maybe-box'));
    expect(box.queryByRole('button', { name: 'Add anyway' })).toBeNull();
    orgService.addMemberListEntry.mockResolvedValueOnce(written('added', person(ADA, 'Liam Hughes')));
    fireEvent.click(box.getByRole('button', { name: 'Add and invite anyway' }));
    await waitFor(() =>
      expect(orgService.addMemberListEntry).toHaveBeenLastCalledWith(GYM, {
        fullName: 'Liam Hughes',
        phone: '9876543210',
        invite: true,
        acknowledgedDuplicates: [LIAM, LIAM_PAST],
      }),
    );
  });

  it('changing a box takes the warning away, so Add anyway never sends details it did not warn about', async () => {
    orgService.addMemberListEntry.mockRejectedValueOnce(maybeRefusal());
    openBox(null);
    typeLiam();
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    await dialog().findByTestId('maybe-box');
    fireEvent.change(dialog().getByLabelText('Phone'), { target: { value: '9876500000' } });
    expect(dialog().queryByTestId('maybe-box')).toBeNull();
    expect(dialog().queryByRole('button', { name: 'Add anyway' })).toBeNull();
    orgService.addMemberListEntry.mockRejectedValueOnce(maybeRefusal());
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    await waitFor(() => expect(orgService.addMemberListEntry).toHaveBeenLastCalledWith(GYM, { fullName: 'Liam Hughes', phone: '9876500000' }));
    await dialog().findByTestId('maybe-box');
    // One of the gym's own columns counts the same as a standard one.
    fireEvent.change(dialog().getByLabelText('Locker'), { target: { value: '12' } });
    expect(dialog().queryByTestId('maybe-box')).toBeNull();
  });

  it('a record alike added since the warning brings it back, saying so, and Add anyway then names every record shown', async () => {
    const OMAR = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    orgService.addMemberListEntry.mockRejectedValueOnce(maybeRefusal());
    openBox(null);
    typeLiam();
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    await dialog().findByTestId('maybe-box');
    expect(dialog().queryByTestId('maybe-again')).toBeNull();
    const again = maybeRefusal();
    again.response.data.people.push({ ...again.response.data.people[0], entryId: OMAR, fullName: 'Liam Hughes Jr', email: 'jr@members.example' });
    orgService.addMemberListEntry.mockRejectedValueOnce(again);
    fireEvent.click(dialog().getByRole('button', { name: 'Add anyway' }));
    expect(await dialog().findByTestId('maybe-again')).toBeTruthy();
    expect(dialog().getAllByTestId('maybe-match')).toHaveLength(3);
    orgService.addMemberListEntry.mockResolvedValueOnce(written('added', person(ADA, 'Liam Hughes')));
    fireEvent.click(dialog().getByRole('button', { name: 'Add anyway' }));
    await waitFor(() =>
      expect(orgService.addMemberListEntry).toHaveBeenLastCalledWith(GYM, { fullName: 'Liam Hughes', phone: '9876543210', acknowledgedDuplicates: [LIAM, LIAM_PAST, OMAR] }),
    );
    expect(await dialog().findByText('Member added.')).toBeTruthy();
  });

  it('Back to adding goes once staff save a change on the record they opened', async () => {
    const liam = person(LIAM, 'Liam Hughes', { memberNumber: 'GG-0042' });
    orgService.addMemberListEntry.mockRejectedValueOnce(maybeRefusal());
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(liam));
    orgService.changeMemberListEntry.mockResolvedValueOnce(written('changed', { ...liam, phone: '+919876543210' }));
    openBox(null);
    typeLiam();
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    fireEvent.click(within(await dialog().findByTestId('maybe-box')).getAllByRole('button', { name: 'Open' })[0]);
    expect(await dialog().findByTestId('back-to-adding')).toBeTruthy();
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    fireEvent.change(dialog().getByLabelText('Phone'), { target: { value: '9876543210' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Save' }));
    expect(await onTop('Changes saved.')).toBeTruthy();
    expect(dialog().queryByTestId('back-to-adding')).toBeNull();
  });

  it('Open shows that record, and Back to adding brings back every detail typed, sending nothing', async () => {
    orgService.addMemberListEntry.mockRejectedValueOnce(maybeRefusal());
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(person(LIAM, 'Liam Hughes', { memberNumber: 'GG-0042' })));
    openBox(null);
    typeLiam();
    fireEvent.change(dialog().getByLabelText('Locker'), { target: { value: '12' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Add member' }));
    const box = within(await dialog().findByTestId('maybe-box'));
    fireEvent.click(box.getAllByRole('button', { name: 'Open' })[0]);
    expect(await dialog().findByText('liam@members.example')).toBeTruthy();
    expect(orgService.getMemberListEntry).toHaveBeenCalledWith(GYM, LIAM);
    expect(dialog().queryByTestId('maybe-box')).toBeNull();

    fireEvent.click(dialog().getByRole('button', { name: 'Back to adding Liam Hughes' }));
    expect(dialog().getByRole('heading', { name: 'Add member' })).toBeTruthy();
    expect(dialog().getByLabelText('Name').value).toBe('Liam Hughes');
    expect(dialog().getByLabelText('Phone').value).toBe('9876543210');
    expect(dialog().getByLabelText('Locker').value).toBe('12');
    expect(dialog().queryByTestId('back-to-adding')).toBeNull();
    expect(orgService.addMemberListEntry).toHaveBeenCalledTimes(1);
  });
});

// 23d-ii: two of the server's sentences name another place; each has its button for
// whoever can open it, and says who can for anybody else.
describe("the server's sentences that name another place", () => {
  const OWNER_GYM = { slug: 'iron-house', orgType: 'gym', staffRole: 'owner' };
  const MANAGER_GYM = { slug: 'iron-house', orgType: 'gym', staffRole: 'manager', privileges: ['members.read', 'members.confirm', 'members.remove'] };
  const inRouter = (entryId, gym) =>
    render(
      <MemoryRouter>
        <MemberListPerson gymId={GYM} gym={gym} entryId={entryId} list={LIST} words={WORDS} readOnly={false} canRemove onClose={onClose} onChanged={onChanged} />
      </MemoryRouter>,
    );
  // A waiting invitation whose newest email did not go, for `reason`.
  const notSent = (reason) => ({
    ...person(ADA, 'Ada Lovelace'),
    invitation: { state: 'pending', invitedAt: '2026-10-01T09:00:00.000Z', email: { state: 'skipped', reason, at: '2026-10-01T09:00:05.000Z', result: null }, sentAgain: 0 },
    app: { word: 'not_in_app', tone: 'grey', at: null, line: MEMBER_INVITE_EMAIL_REASON_WORDS[reason], lineTone: 'amber' },
  });
  const named = notSent('gym_name');

  it("an invitation not sent for the gym's name: the owner gets the button to the gym details", async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(named));
    inRouter(ADA, OWNER_GYM);
    expect(await dialog().findByText("Invitation not sent: an email couldn't show your business name as it was written. Change it to the name in words, then invite them again.")).toBeTruthy();
    expect(dialog().getByRole('link', { name: 'Open Gym details' }).getAttribute('href')).toBe('/console/iron-house/settings#gym-details');
  });

  it('a manager who cannot change the details gets no button and reads who can', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(named));
    inRouter(ADA, MANAGER_GYM);
    expect(await dialog().findByText('The owner can change the name in Gym details.')).toBeTruthy();
    expect(dialog().queryByRole('link', { name: /details/ })).toBeNull();
  });

  it('any other line that asks staff to check something has neither', async () => {
    orgService.getMemberListEntry.mockResolvedValue(
      entryAnswer(notSent('no_mail_domain')),
    );
    inRouter(ADA, OWNER_GYM);
    await dialog().findByText(MEMBER_INVITE_EMAIL_REASON_WORDS.no_mail_domain);
    expect(dialog().queryByRole('link', { name: /details/ })).toBeNull();
    expect(dialog().queryByText(/The owner can/)).toBeNull();
  });

  it('the reason is read from the email itself: the same sentence with no such email has no button', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer({ ...named, invitation: null }));
    inRouter(ADA, OWNER_GYM);
    await dialog().findByText(MEMBER_INVITE_EMAIL_REASON_WORDS.gym_name);
    expect(dialog().queryByRole('link', { name: /details/ })).toBeNull();
  });

  it('with the form open the button asks first, and Stay here keeps the form', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(named));
    inRouter(ADA, OWNER_GYM);
    fireEvent.click(await dialog().findByRole('button', { name: 'Edit' }));
    // The line is on their page, behind Edit's panel (V2b-i).
    const behind = within(screen.getByTestId('member-person'));
    expect(behind.queryByRole('link', { name: 'Open Gym details' })).toBeNull();
    fireEvent.click(behind.getByRole('button', { name: 'Open Gym details' }));
    expect(behind.getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/iron-house/settings#gym-details');
    fireEvent.click(behind.getByRole('button', { name: 'Stay here' }));
    expect(behind.getByRole('button', { name: 'Open Gym details' })).toBeTruthy();
    expect(dialog().getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('a past member still in the app, whose page moves that line into its own box, has no button', async () => {
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer({ ...named, formerAt: '2026-08-01T10:00:00.000Z', removeEndsApp: true }));
    inRouter(ADA, OWNER_GYM);
    await dialog().findByRole('heading', { name: 'Ada Lovelace' });
    // Their page says its line in the box that offers to remove them from the app.
    expect(dialog().queryByRole('link', { name: 'Open Gym details' })).toBeNull();
    expect(dialog().queryByRole('button', { name: 'Open Gym details' })).toBeNull();
  });

  describe('Not this person, refused because they are staff', () => {
    const DAN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const daniel = {
      ...person(ADA, 'Daniel Wu'),
      inApp: true,
      removeEndsApp: true,
      app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' },
      members: [{ userId: DAN, displayName: 'du', joinedAt: '2026-09-07T10:00:00.000Z', visits: 0, lastVisitOn: null }],
    };
    const refuse = async (gym, error) => {
      orgService.getMemberListEntry.mockResolvedValue(entryAnswer(daniel));
      orgService.notThem.mockRejectedValue(refusal(409, { error, message: MEMBER_LIST_BY_HAND_WORDS[error] }));
      inRouter(ADA, gym);
      fireEvent.click(within(await screen.findByTestId('in-app-person')).getByRole('button', { name: 'Not Daniel Wu?' }));
      fireEvent.click(within(screen.getByTestId('confirm-not-them')).getByRole('button', { name: 'Remove access' }));
      return within(await screen.findByRole('alert'));
    };

    it('the owner gets the button to the Staff tab', async () => {
      const alert = await refuse(OWNER_GYM, 'not_them_staff');
      expect(alert.getByText("This person is staff or has a complimentary place, so their access isn't changed here.")).toBeTruthy();
      expect(alert.getByRole('link', { name: 'Open the Staff tab' }).getAttribute('href')).toBe('/console/iron-house/members?view=staff');
    });

    it('a manager who cannot manage staff gets no button and reads who can', async () => {
      const alert = await refuse(MANAGER_GYM, 'not_them_staff');
      expect(alert.getByText('The owner can change their access.')).toBeTruthy();
      expect(alert.queryByRole('link')).toBeNull();
    });

    it('another refusal has neither', async () => {
      const alert = await refuse(OWNER_GYM, 'not_them_gone');
      expect(alert.getByText(MEMBER_LIST_BY_HAND_WORDS.not_them_gone)).toBeTruthy();
      expect(alert.queryByRole('link')).toBeNull();
      expect(alert.queryByText(/The owner can/)).toBeNull();
    });
  });
});

// REMOVE, WITH PERSONAL TRAINING BOOKED (17e-iv-a). The worst this box could do: cancel a
// person's paid sessions on a press that never named them.
describe('Remove names the personal training sessions it cancels', () => {
  const MARK = 'c'.repeat(64);
  const session = (n, localDate, localStartMinute, packSession) => ({
    id: `66666666-6666-4666-8666-00000000000${String(n)}`,
    personName: 'Ada Lovelace',
    trainerName: 'Sam Trainer',
    localDate,
    localStartMinute,
    minutes: 60,
    packSession,
  });
  const asks = (sessions) => refusal(409, { error: 'pt_sessions_ending', message: 'This person has personal training sessions booked.', sessions });
  const TWO = { count: 2, packSessions: 2, mark: MARK, sessions: [session(1, '2026-10-09', 600, true), session(2, '2026-10-12', 540, true)] };

  it('the first press removes nobody and names the sessions; its own button sends their mark back', async () => {
    orgService.takeOffMemberListEntry.mockRejectedValueOnce(asks(TWO)).mockResolvedValueOnce(written('taken_off', { ...ada, formerAt: '2026-09-25T10:00:00.000Z' }));
    openBox(ADA);
    await pickMore('Remove');
    const box = within(screen.getByTestId('confirm-take-off'));
    expect(box.queryByTestId('pt-sessions-ending')).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Remove' }));
    const part = within(await box.findByTestId('pt-sessions-ending'));
    expect(orgService.takeOffMemberListEntry).toHaveBeenLastCalledWith(GYM, ADA);
    expect(part.getByRole('heading', { name: '2 personal training sessions will be cancelled' })).toBeTruthy();
    expect(part.getAllByRole('listitem')).toHaveLength(2);
    expect(part.getAllByRole('listitem').map((li) => li.textContent.replace(/\d{1,2}:\d{2}[^w]*/, 'TIME'))).toEqual(['Fri 9 Oct · TIMEwith Sam Trainer', 'Mon 12 Oct · TIMEwith Sam Trainer']);
    expect(part.getByText("Those times are free again. 2 sessions go back to their packs. A session that has already started stays as it is.")).toBeTruthy();
    expect(part.getByText("The app doesn't tell anybody yet. Let them know yourself.")).toBeTruthy();
    // It is a question, not a failure, and she is still on the list.
    expect(dialog().queryByText('This person has personal training sessions booked.')).toBeNull();
    expect(orgService.takeOffMemberListEntry).toHaveBeenCalledTimes(1);

    fireEvent.click(box.getByRole('button', { name: 'Remove and cancel 2 sessions' }));
    await waitFor(() => expect(orgService.takeOffMemberListEntry).toHaveBeenCalledTimes(2));
    expect(orgService.takeOffMemberListEntry).toHaveBeenLastCalledWith(GYM, ADA, MARK);
    await waitFor(() => expect(screen.queryByTestId('confirm-take-off')).toBeNull());
  });

  it("Don't remove sends nothing more, and opening Remove again starts with no mark", async () => {
    orgService.takeOffMemberListEntry.mockRejectedValue(asks(TWO));
    openBox(ADA);
    await pickMore('Remove');
    fireEvent.click(within(screen.getByTestId('confirm-take-off')).getByRole('button', { name: 'Remove' }));
    await within(screen.getByTestId('confirm-take-off')).findByTestId('pt-sessions-ending');
    fireEvent.click(within(screen.getByTestId('confirm-take-off')).getByRole('button', { name: "Don't remove" }));
    expect(screen.queryByTestId('confirm-take-off')).toBeNull();
    expect(orgService.takeOffMemberListEntry).toHaveBeenCalledTimes(1);
    await pickMore('Remove');
    const box = within(screen.getByTestId('confirm-take-off'));
    expect(box.queryByTestId('pt-sessions-ending')).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(orgService.takeOffMemberListEntry).toHaveBeenCalledTimes(2));
    expect(orgService.takeOffMemberListEntry).toHaveBeenLastCalledWith(GYM, ADA);
  });
});

// 33f-i: the day on a person’s page is the business's own, never the computer's: here the computer is in India, where it is already the 20th.
describe('for a business in another time zone', () => {
  it('says one day for one thing: joining the app, and being removed from it', async () => {
    const at = '2026-12-20T03:30:00.000Z';
    orgService.getMemberListEntry.mockResolvedValue(
      entryAnswer(person(ADA, 'Ada Lovelace', { inApp: true, app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' }, members: [{ userId: BEA, displayName: 'Ada L', joinedAt: at, visits: 0, lastVisitOn: null }] })),
    );
    openBox(ADA, { gym: { timezone: 'America/New_York' } });
    expect((await screen.findByTestId('in-app-person')).textContent).toContain('In the app since 19 Dec 2026');
    cleanup();
    orgService.getMemberListEntry.mockResolvedValue(entryAnswer(person(ADA, 'Ada Lovelace', { app: { word: 'not_in_app', tone: 'grey', at, line: 'Removed from app', lineTone: 'plain' } })));
    openBox(ADA, { gym: { timezone: 'America/New_York' } });
    expect((await screen.findAllByText(/Removed from app · 19 Dec/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/20 Dec/)).toBeNull();
  });
});
