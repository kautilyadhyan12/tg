// The gym's own list on the Members screen (ROADMAP 5b-i): Search, Filter, Import and
// Add over the list; Filter holds the gym's own words with the server's counts, in the
// app or not, and past members; what is ticked shows as one "Showing:" line; and rows
// that say where each person stands. A page answered for an older filter is never
// shown under a newer one.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { memberListEntriesPageSchema, memberListViewSchema, MEMBER_INVITE_EMAIL_REASON_WORDS, MEMBER_LIST_QUERY_MAX_CHARS } from '@app/shared';

// The person's Memberships box (17a-ii) has its own tests in `memberMemberships.render.test.jsx`. Here it says only whether
// Add membership opens and which line it picks.
vi.mock('./MemberMemberships', () => ({
  default: ({ addNow, addType }) => <span hidden data-testid="memberships-probe" data-add-now={String(addNow === true)} data-add-type={addType ?? ''} />,
}));
// Their tags and staff notes (5d) have their own tests in `memberNotes.render.test.jsx`.
vi.mock('./MemberNotes', () => ({ default: () => null }));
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
      uploadMemberList: vi.fn(),
      changeMemberListEntry: vi.fn(),
      getInvitePreview: vi.fn(),
      inviteMemberListEntry: vi.fn(),
      getMembershipWords: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const MemberListPanel = (await import('./MemberListPanel')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const WORDS = { people: 'members', person: 'member', peopleCap: 'Members' };

const view = (over = {}) =>
  memberListViewSchema.parse({
    hasList: true,
    version: 3,
    lastConfirmedAt: '2026-09-20T10:00:00.000Z',
    counts: { entries: 312, inApp: 40, canBeInvited: 250, noEmail: 22, former: 0 },
    statuses: [
      { label: 'Active', count: 300, inApp: 40, canBeInvited: 240 },
      { label: 'Expired', count: 7, inApp: 0, canBeInvited: 7 },
      { label: '', count: 5, inApp: 0, canBeInvited: 3 },
    ],
    membershipTypes: [{ label: 'Gold', count: 12, inApp: 3, canBeInvited: 9 }],
    paymentStatuses: [],
    fields: [],
    appWords: [
      { word: 'in_app', count: 40 },
      { word: 'invited', count: 200 },
      { word: 'not_in_app', count: 72 },
    ],
    ...over,
  });

let n = 0;
const entry = (fullName, over = {}) => {
  n += 1;
  return {
    entryId: `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`,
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
    ...over,
  };
};
const pageOf = (entries, total = entries.length, cursor = null) => ({
  data: { page: memberListEntriesPageSchema.parse({ total, entries, cursor }) },
});

function later() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const draw = (props = {}) => render(<MemberListPanel gymId={GYM} words={WORDS} readOnly={false} refreshKey={0} {...props} />);
/** Open the Filter box. */
const openFilter = async () => fireEvent.click(await screen.findByRole('button', { name: /^Filter/ }));
const filterBox = () => within(screen.getByRole('dialog', { name: 'Filter' }));
const names = () => screen.queryAllByTestId('list-row').map((r) => r.textContent);

beforeEach(() => {
  // Reset, not clear: a queued answer a failed test never used must not reach the next test.
  vi.resetAllMocks();
  orgService.getMemberList.mockResolvedValue({ data: { list: view() } });
  orgService.getMemberListEntries.mockResolvedValue(pageOf([entry('Ada Lovelace'), entry('Bea Hart')], 312));
});

afterEach(() => cleanup());

// Q1, round one's H1: Leads adds the person through the record check, then opens their page here.
describe('opened from Leads after Add as member (Q1)', () => {
  const GOLD = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const detail = (e) => ({ ...e, extra: [], handEdited: [], members: [] });
  const person = () => within(screen.getByTestId('member-person'));

  it("their page opens, says what was done, and Add membership opens with the line they asked for", async () => {
    const bea = entry('Bea Hart');
    orgService.getMemberListEntry.mockResolvedValue({ data: { entry: detail(bea) } });
    const taken = vi.fn();
    draw({ startPerson: bea.entryId, startAddMembership: { entryId: bea.entryId, typeId: GOLD, note: 'Bea Hart is on your list of members now.' }, onStartPersonTaken: taken });
    expect(await person().findByRole('heading', { name: 'Bea Hart' })).toBeTruthy();
    expect(person().getByRole('status').textContent).toBe('Bea Hart is on your list of members now.');
    const probe = await screen.findByTestId('memberships-probe');
    expect(probe.dataset.addNow).toBe('true');
    expect(probe.dataset.addType).toBe(GOLD);
    expect(orgService.getMemberListEntry).toHaveBeenCalledWith(GYM, bea.entryId);
    expect(taken).toHaveBeenCalled();
  });

  it('"View all in Members" from search, pressed on their page, shows the list it asked for', async () => {
    const bea = entry('Bea Hart');
    orgService.getMemberListEntry.mockResolvedValue({ data: { entry: detail(bea) } });
    const props = { startPerson: bea.entryId, onStartPersonTaken: vi.fn(), onStartSearchTaken: vi.fn() };
    const { rerender } = draw(props);
    expect(await person().findByRole('heading', { name: 'Bea Hart' })).toBeTruthy();
    rerender(<MemberListPanel gymId={GYM} words={WORDS} readOnly={false} refreshKey={0} {...props} startPerson={null} startSearch="ada" />);
    await waitFor(() => expect(screen.queryByTestId('member-person')).toBeNull());
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, expect.stringContaining('query=ada')));
  });

  it("a membership carried for somebody else opens nothing on this person's page", async () => {
    const bea = entry('Bea Hart');
    orgService.getMemberListEntry.mockResolvedValue({ data: { entry: detail(bea) } });
    draw({ startPerson: bea.entryId, startAddMembership: { entryId: 'ffffffff-ffff-4fff-8fff-ffffffffffff', typeId: GOLD, note: 'Somebody else is on your list now.' } });
    expect(await person().findByRole('heading', { name: 'Bea Hart' })).toBeTruthy();
    expect(person().queryByRole('status')).toBeNull();
    const probe = await screen.findByTestId('memberships-probe');
    expect(probe.dataset.addNow).toBe('false');
    expect(probe.dataset.addType).toBe('');
  });
});

// 21c-i: somebody who skipped the import's "Still to do" still reads why two people say
// "Ended", and has the button, on the page where they look next.
describe('the sign while a renewal waits', () => {
  const TERM = '55555555-5555-4555-8555-555555555555';
  const names = (again, waiting = 0) => ({
    data: { words: [{ word: '3 Month Plan', people: 3, link: { typeId: TERM, typeName: '3 Months', typeArchived: false, waiting, again, ownName: false }, sameName: null }], types: [] },
  });
  const drawFor = (gym) =>
    render(
      <MemoryRouter>
        <MemberListPanel gymId={GYM} gym={gym} words={WORDS} readOnly={false} refreshKey={0} />
      </MemoryRouter>,
    );
  const OWNER = { name: 'Iron House', slug: 'iron-house', orgType: 'gym', staffRole: 'owner' };

  it('says who can be renewed and why, and its button opens that box on Memberships', async () => {
    orgService.getMembershipWords.mockResolvedValue(names(2));
    drawFor(OWNER);
    const sign = within(await screen.findByTestId('renewals-sign'));
    expect(sign.getByText('2 memberships can be renewed')).toBeTruthy();
    expect(sign.getByText("These members' 3 Months memberships have ended, and your member list shows a later end date for them.")).toBeTruthy();
    const button = sign.getByRole('link', { name: 'Renew their memberships' });
    expect(button.getAttribute('href')).toBe(`/console/iron-house/memberships?give=${TERM}&name=3%20Month%20Plan`);
    expect(orgService.getMembershipWords).toHaveBeenCalledWith(GYM);
  });

  it('with nothing to renew there is no sign, even where people have never had the membership', async () => {
    orgService.getMembershipWords.mockResolvedValue(names(0, 5));
    drawFor(OWNER);
    await screen.findAllByTestId('list-row');
    await waitFor(() => expect(orgService.getMembershipWords).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('renewals-sign')).toBeNull();
  });

  it('somebody who may not open Memberships reads who can, with no button', async () => {
    orgService.getMembershipWords.mockResolvedValue(names(1));
    drawFor({ ...OWNER, staffRole: 'trainer', privileges: ['members.confirm'] });
    const sign = within(await screen.findByTestId('renewals-sign'));
    expect(sign.getByText('1 membership can be renewed')).toBeTruthy();
    expect(sign.getByText("This member's 3 Months membership has ended, and your member list shows a later end date for them. The owner can renew it on the Memberships page.")).toBeTruthy();
    expect(sign.queryByRole('link')).toBeNull();
  });

  it('a gym that can only read sees why they read Ended, and no button it cannot use', async () => {
    orgService.getMembershipWords.mockResolvedValue(names(2));
    render(
      <MemoryRouter>
        <MemberListPanel gymId={GYM} gym={OWNER} words={WORDS} readOnly refreshKey={0} />
      </MemoryRouter>,
    );
    const sign = within(await screen.findByTestId('renewals-sign'));
    expect(sign.getByText('2 memberships have ended')).toBeTruthy();
    expect(sign.queryByText(/can be renewed/)).toBeNull();
    expect(sign.getByText("These members' 3 Months memberships have ended, and your member list shows a later end date for them.")).toBeTruthy();
    expect(sign.queryByRole('link')).toBeNull();
  });

  it('where the box also holds people who never had it, the sign says so and its button says what the box is', async () => {
    orgService.getMembershipWords.mockResolvedValue(names(2, 1));
    drawFor(OWNER);
    const sign = within(await screen.findByTestId('renewals-sign'));
    expect(sign.getByText("These members' 3 Months memberships have ended, and your member list shows a later end date for them. The same box also lists 1 member who has never had 3 Months.")).toBeTruthy();
    expect(sign.getByRole('link', { name: 'View who can get it' })).toBeTruthy();
  });

  it('staff the server does not give the names to are never asked for them, and a refused read draws nothing', async () => {
    drawFor({ ...OWNER, staffRole: 'trainer', privileges: [] });
    await screen.findAllByTestId('list-row');
    expect(orgService.getMembershipWords).not.toHaveBeenCalled();
    expect(screen.queryByTestId('renewals-sign')).toBeNull();
    cleanup();
    orgService.getMembershipWords.mockRejectedValue({ response: { status: 403, data: { error: 'forbidden' } } });
    drawFor(OWNER);
    await screen.findAllByTestId('list-row');
    await waitFor(() => expect(orgService.getMembershipWords).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('renewals-sign')).toBeNull();
  });
});

// 33d-ii: somebody who pressed Done on the import's last screen reads here what is still to do.
describe('the line while a membership on the list is not on somebody’s page', () => {
  const MONTHLY = '55555555-5555-4555-8555-555555555501';
  const ANNUAL = '55555555-5555-4555-8555-555555555502';
  const own = (typeId, typeName, toGive, over = {}) => ({ word: typeName, people: 3, link: null, sameName: { typeId, typeName, waiting: toGive, toGive, again: 0, ...over } });
  const OWNER = { name: 'Iron House', slug: 'iron-house', orgType: 'gym', staffRole: 'owner' };
  const reads = (words) => orgService.getMembershipWords.mockResolvedValue({ data: { words, types: [{ id: MONTHLY, name: 'Monthly' }] } });
  const drawFor = (gym, props = {}) =>
    render(
      <MemoryRouter>
        <MemberListPanel gymId={GYM} gym={gym} words={WORDS} readOnly={false} refreshKey={0} {...props} />
      </MemoryRouter>,
    );

  it('THE WORST THING: with everybody given, or nobody who can be, there is no line', async () => {
    for (const words of [[own(MONTHLY, 'Monthly', 0)], [own(MONTHLY, 'Monthly', 0, { waiting: 4 })]]) {
      reads(words);
      drawFor(OWNER);
      await screen.findAllByTestId('list-row');
      await waitFor(() => expect(orgService.getMembershipWords).toHaveBeenCalled());
      expect(screen.queryByTestId('give-sign')).toBeNull();
      cleanup();
    }
  });

  it('says each membership, not only the first, and each button opens its own box; given, it goes', async () => {
    reads([own(MONTHLY, 'Monthly', 2), own(ANNUAL, 'Annual', 1), { word: 'Quarterly', people: 1, link: null, sameName: null }]);
    const { rerender } = drawFor(OWNER);
    fireEvent.click(await screen.findByRole('button', { name: 'View all 3 notices' }));
    const sign = within(screen.getByTestId('list-notices'));
    expect(screen.getAllByTestId('give-sign').map((li) => li.textContent)).toEqual([
      '2 members have Monthly on your member list, but it is not on their pages yet.Give them Monthly',
      '1 member has Annual on your member list, but it is not on their page yet.Give them Annual',
      '1 member has “Quarterly” on your member list, but it has no price here yet.Set up Quarterly',
    ]);
    expect(sign.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      `/console/iron-house/memberships?give=${MONTHLY}&name=Monthly`,
      `/console/iron-house/memberships?give=${ANNUAL}&name=Annual`,
      '/console/iron-house/memberships?setup=1&name=Quarterly',
    ]);
    reads([own(MONTHLY, 'Monthly', 0), own(ANNUAL, 'Annual', 0)]);
    rerender(
      <MemoryRouter>
        <MemberListPanel gymId={GYM} gym={OWNER} words={WORDS} readOnly={false} refreshKey={1} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.queryByTestId('give-sign')).toBeNull());
  });

  it('somebody who may not open Memberships reads who can; a gym that can only read sees no button it cannot use', async () => {
    reads([own(MONTHLY, 'Monthly', 2)]);
    drawFor({ ...OWNER, staffRole: 'trainer', privileges: ['members.confirm'] });
    let sign = within(await screen.findByTestId('give-sign'));
    expect(sign.getByText('2 members have Monthly on your member list, but it is not on their pages yet. The owner can give it to them on the Memberships page.')).toBeTruthy();
    expect(sign.queryByRole('link')).toBeNull();
    cleanup();
    drawFor(OWNER, { readOnly: true });
    sign = within(await screen.findByTestId('give-sign'));
    expect(sign.getByText('2 members have Monthly on your member list, but it is not on their pages yet.')).toBeTruthy();
    expect(sign.queryByRole('link')).toBeNull();
  });
});

// 33e, Kd at the click-through: three notices filled the page, and a business has as many as it has memberships.
describe('the notices over the list', () => {
  const OWNER = { name: 'Iron House', slug: 'iron-house', orgType: 'gym', staffRole: 'owner' };
  const line = (n) => {
    const typeId = `55555555-5555-4555-8555-5555555555${String(n).padStart(2, '0')}`;
    return { word: `Plan ${n}`, people: 3, link: null, sameName: { typeId, typeName: `Plan ${n}`, waiting: 0, toGive: 0, again: 2 } };
  };
  const drawWith = (n) => {
    orgService.getMembershipWords.mockResolvedValue({ data: { words: Array.from({ length: n }, (_, i) => line(i + 1)), types: [] } });
    render(
      <MemoryRouter>
        <MemberListPanel gymId={GYM} gym={OWNER} words={WORDS} readOnly={false} refreshKey={0} />
      </MemoryRouter>,
    );
  };

  it('however many there are, one shows with a button that opens the rest and closes them again', async () => {
    drawWith(40);
    const open = await screen.findByRole('button', { name: 'View all 40 notices' });
    expect(screen.getAllByTestId('renewals-sign')).toHaveLength(1);
    expect(open.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(open);
    expect(screen.getAllByTestId('renewals-sign')).toHaveLength(40);
    // Each still has its own button, and they scroll inside the box.
    expect(within(screen.getByTestId('list-notices')).getAllByRole('link')).toHaveLength(40);
    expect(screen.getByTestId('list-notices').querySelector('ul').className).toContain('c-signs-all');
    fireEvent.click(screen.getByRole('button', { name: 'View fewer notices' }));
    expect(screen.getAllByTestId('renewals-sign')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'View all 40 notices' })).toBeTruthy();
  });

  it('one alone has no button to open, and with none there is no box', async () => {
    drawWith(1);
    expect(await screen.findAllByTestId('renewals-sign')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /notices/ })).toBeNull();
    cleanup();
    drawWith(0);
    await screen.findAllByTestId('list-row');
    expect(screen.queryByTestId('list-notices')).toBeNull();
  });
});

describe('the end of the first hundred', () => {
  it('beside Load more, how many of how many are shown; with everybody drawn, neither', async () => {
    orgService.getMemberListEntries.mockResolvedValueOnce(pageOf([entry('Ada Lovelace'), entry('Bea Hart')], 1183, 'next'));
    draw();
    const end = within(await screen.findByTestId('load-more'));
    expect(end.getByText('Showing 2 of 1,183')).toBeTruthy();
    orgService.getMemberListEntries.mockResolvedValueOnce(pageOf([entry('Cal Reid')], 3));
    fireEvent.click(end.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.queryByTestId('load-more')).toBeNull());
    expect(names()).toHaveLength(3);
  });
});

// 5b-v-c's worst thing (spec Part 3 §18.10): staff open one person, then another, and the
// first one's late answer lands on the second one's page, or a button acts on the first.
describe("the worst thing on a person's page: two people opened one after the other", () => {
  const detail = (e) => ({ ...e, extra: [], handEdited: [], members: [] });
  const person = () => within(screen.getByTestId('member-person'));
  const rowOf = async (name) => (await screen.findAllByTestId('list-row')).find((r) => r.textContent.includes(name));

  it('a record whose person also runs the gym is tagged Staff; a member is not (4a-ii)', async () => {
    const mia = entry('Mia Lopez', { inApp: true, staff: { role: 'trainer', roleName: 'Front desk' } });
    const max = entry('Max Hart', { inApp: true, staff: { role: 'manager', roleName: null } });
    const rita = entry('Rita Sen', { inApp: true, staff: null });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([mia, max, rita]));
    draw();
    expect(within(await rowOf('Mia Lopez')).getByTestId('staff-tag').textContent).toBe('Staff · Front desk');
    expect(within(await rowOf('Max Hart')).getByTestId('staff-tag').textContent).toBe('Staff · Manager');
    expect(within(await rowOf('Rita Sen')).queryByTestId('staff-tag')).toBeNull();
  });

  it("Ada's page answering late never shows under Bea's name, and Bea's Invite asks for Bea and invites Bea", async () => {
    const ada = entry('Ada Lovelace');
    const bea = entry('Bea Hart');
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ada, bea]));
    const adaLate = later();
    orgService.getMemberListEntry.mockImplementation((_gym, id) => (id === ada.entryId ? adaLate.promise : Promise.resolve({ data: { entry: detail(bea) } })));
    orgService.inviteMemberListEntry.mockResolvedValue({ data: { invite: { outcome: 'queued', invitation: null } } });
    draw();
    fireEvent.click(await rowOf('Ada Lovelace'));
    fireEvent.click(person().getByRole('button', { name: 'Close' }));
    fireEvent.click(await rowOf('Bea Hart'));
    expect(await person().findByRole('heading', { name: 'Bea Hart' })).toBeTruthy();
    adaLate.resolve({ data: { entry: detail(ada) } });
    await adaLate.promise;
    await waitFor(() => expect(person().queryByText(/ada@members\.example/)).toBeNull());
    expect(person().getByRole('heading', { name: 'Bea Hart' })).toBeTruthy();

    fireEvent.click(person().getByRole('button', { name: 'Invite to app' }));
    // Asked in the middle, over Bea's page (V2b-iii).
    const ask = within(screen.getByTestId('confirm-invite'));
    expect(ask.getByText('Invite Bea Hart to the app?')).toBeTruthy();
    expect(ask.getByText('One email goes to bea@members.example with a link to the app.')).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: 'Send invitation' }));
    await waitFor(() => expect(orgService.inviteMemberListEntry).toHaveBeenCalledTimes(1));
    expect(orgService.inviteMemberListEntry).toHaveBeenCalledWith(GYM, bea.entryId);
  });

  it("Ada's invitation answering after staff moved on to Bea says nothing on Bea's page", async () => {
    const ada = entry('Ada Lovelace');
    const bea = entry('Bea Hart');
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ada, bea]));
    orgService.getMemberListEntry.mockImplementation((_gym, id) => Promise.resolve({ data: { entry: detail(id === ada.entryId ? ada : bea) } }));
    const invited = later();
    orgService.inviteMemberListEntry.mockReturnValue(invited.promise);
    draw();
    fireEvent.click(await rowOf('Ada Lovelace'));
    fireEvent.click(await person().findByRole('button', { name: 'Invite to app' }));
    fireEvent.click(within(screen.getByTestId('person-ask')).getByRole('button', { name: 'Send invitation' }));
    fireEvent.click(person().getByRole('button', { name: 'Close' }));
    fireEvent.click(await rowOf('Bea Hart'));
    expect(await person().findByRole('heading', { name: 'Bea Hart' })).toBeTruthy();
    const queued = { state: 'queued', invitedAt: '2026-09-28T10:00:00.000Z', email: null, sentAgain: 0, waitingSince: null, notMeAt: null };
    invited.resolve({ data: { invite: { outcome: 'queued', invitation: queued } } });
    await invited.promise;
    // Ada's invitation was sent for Ada, and Bea's page is untouched by it.
    expect(orgService.inviteMemberListEntry).toHaveBeenCalledWith(GYM, ada.entryId);
    await waitFor(() => expect(person().queryByRole('status')).toBeNull());
    expect(person().queryByText(/Invitation sent/)).toBeNull();
    expect(person().getByText('Not in the app')).toBeTruthy();
    expect(person().getByRole('button', { name: 'Invite to app' })).toBeTruthy();
  });
});

describe("the gym's own list", () => {
  it('shows Search, Filter and the count over the list, and no chips until Filter is pressed', async () => {
    draw();
    expect((await screen.findByTestId('list-total')).textContent).toBe('312 members on your list');
    expect(screen.getByRole('button', { name: 'Filter' })).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Search your members by name, email, phone or member number' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Active 300' })).toBeNull();
    expect(screen.queryByTestId('showing')).toBeNull();
    // Import and Add member sit in the page's header, not over the list.
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });

  it("opens Import or Add member when the page's header asks, and says it was taken", async () => {
    const taken = vi.fn();
    const { rerender } = draw({ action: 'import', onActionTaken: taken });
    expect(await screen.findByTestId('member-import')).toBeTruthy();
    expect(taken).toHaveBeenCalledTimes(1);
    rerender(<MemberListPanel gymId={GYM} words={WORDS} readOnly={false} refreshKey={0} action="add" onActionTaken={taken} />);
    expect(await screen.findByRole('dialog', { name: 'Add member' })).toBeTruthy();
    expect(taken).toHaveBeenCalledTimes(2);
  });

  it("holds the gym's own words in the Filter box, with the server's counts", async () => {
    draw();
    await openFilter();
    const status = filterBox().getByRole('group', { name: 'Status' });
    expect(within(status).getByRole('button', { name: 'Active 300' })).toBeTruthy();
    expect(within(status).getByRole('button', { name: 'Expired 7' })).toBeTruthy();
    expect(within(status).getByRole('button', { name: 'No status 5' })).toBeTruthy();
    expect(within(filterBox().getByRole('group', { name: 'Membership' })).getByRole('button', { name: 'Gold 12' })).toBeTruthy();
    expect(filterBox().queryByRole('group', { name: 'Payment status' })).toBeNull();
    const app = within(filterBox().getByRole('group', { name: 'App' }));
    expect(app.getAllByRole('button').map((b) => b.textContent)).toEqual(['In the app 40', 'Invited 200', 'Not in the app 72']);
    // Show holds no Past members for a gym that has none, so the box starts at App.
    expect(filterBox().queryByRole('radiogroup', { name: 'Show' })).toBeNull();
  });

  it('offers Waiver not signed while the gym asks for a waiver, with its count, and asks the server for it (3e-ii)', async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ waiverNotSigned: 4 }) } });
    draw();
    await openFilter();
    const waiver = within(filterBox().getByRole('group', { name: 'Waiver' }));
    fireEvent.click(waiver.getByRole('button', { name: 'Waiver not signed 4' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'waiver=not_signed'));
    fireEvent.click(await filterBox().findByRole('button', { name: /^Show \d+ members?$/ }));
    expect(within(screen.getByTestId('showing')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Waiver not signed', 'Clear']);
  });

  it('offers Agreement not signed while the business asks for an agreement, with its count, and asks the server for it (18u-ii-a)', async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ agreementNotSigned: 3 }) } });
    draw();
    await openFilter();
    const group = within(filterBox().getByRole('group', { name: 'Agreement' }));
    fireEvent.click(group.getByRole('button', { name: 'Agreement not signed 3' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'agreement=not_signed'));
    fireEvent.click(await filterBox().findByRole('button', { name: /^Show \d+ members?$/ }));
    expect(within(screen.getByTestId('showing')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Agreement not signed', 'Clear']);
  });

  it('offers no agreement choice at a business that asks for none', async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ agreementNotSigned: null }) } });
    draw();
    await openFilter();
    expect(filterBox().queryByRole('group', { name: 'Agreement' })).toBeNull();
  });

  it('offers no waiver choice at a gym that asks for none', async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ waiverNotSigned: null }) } });
    draw();
    await openFilter();
    expect(filterBox().queryByRole('group', { name: 'Waiver' })).toBeNull();
  });

  it('asks for the ticked words, and "no status" as the people with none, then shows them on one line', async () => {
    draw();
    await openFilter();
    fireEvent.click(filterBox().getByRole('button', { name: 'Active 300' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'status=Active'));
    fireEvent.click(filterBox().getByRole('button', { name: 'No status 5' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'status=Active&status='));
    fireEvent.click(filterBox().getByRole('button', { name: 'Not in the app 72' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'app=not_in_app&status=Active&status='));
    expect(filterBox().getByRole('button', { name: 'Active 300' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(await filterBox().findByRole('button', { name: /^Show \d+ members?$/ }));
    expect(screen.queryByRole('dialog', { name: 'Filter' })).toBeNull();
    const showing = screen.getByTestId('showing');
    expect(within(showing).getAllByRole('button').map((b) => b.textContent)).toEqual(['Active', 'No status', 'Not in the app', 'Clear']);
    expect(screen.getByRole('button', { name: 'Filter · 3' })).toBeTruthy();

    // A pill takes off only itself.
    fireEvent.click(within(showing).getByRole('button', { name: 'Stop showing only No status' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'app=not_in_app&status=Active'));
    fireEvent.click(within(screen.getByTestId('showing')).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, ''));
    expect(screen.queryByTestId('showing')).toBeNull();
  });

  it('never shows a page answered for an older filter under a newer one', async () => {
    const whole = later();
    orgService.getMemberListEntries.mockImplementation((_gym, qs) =>
      qs === '' ? whole.promise : Promise.resolve(pageOf([entry('Eve Expired', { status: 'Expired' })], 7)),
    );
    draw();
    await openFilter();
    fireEvent.click(filterBox().getByRole('button', { name: 'Expired 7' }));
    await waitFor(() => expect(names().some((t) => t.includes('Eve Expired'))).toBe(true));
    whole.resolve(pageOf([entry('Ada Lovelace')], 312));
    await new Promise((r) => setTimeout(r, 0));
    expect(names().some((t) => t.includes('Ada Lovelace'))).toBe(false);
    expect(screen.getByTestId('list-total').textContent).toBe('7 members match');
  });

  it('searches once typing pauses', async () => {
    draw();
    await screen.findAllByTestId('list-row');
    fireEvent.change(screen.getByLabelText('Search your members by name, email, phone or member number'), { target: { value: 'ada' } });
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'query=ada'));
  });

  it('shows past members on their own, without the words that count the list', async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ counts: { entries: 312, inApp: 40, canBeInvited: 250, noEmail: 22, former: 4 } }) } });
    draw();
    await openFilter();
    const show = within(filterBox().getByRole('radiogroup', { name: 'Show' }));
    expect(show.getByRole('radio', { name: 'Members 312' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(show.getByRole('radio', { name: 'Past members 4' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'records=former'));
    expect(show.getByRole('radio', { name: 'Past members 4' }).getAttribute('aria-checked')).toBe('true');
    expect(filterBox().queryByRole('group', { name: 'Status' })).toBeNull();
    expect(filterBox().queryByRole('group', { name: 'App' })).toBeNull();
    fireEvent.click(filterBox().getByRole('button', { name: 'Close' }));
    expect(within(screen.getByTestId('showing')).getByRole('button', { name: 'Stop showing only Past members' })).toBeTruthy();
  });

  it('a past member who still owes says so on their row, and Past members has one chip to find them by', async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ counts: { entries: 312, inApp: 40, canBeInvited: 250, noEmail: 22, former: 4, formerOwing: 1 } }) } });
    const ivy = entry('Ivy Left Owing', { formerAt: '2026-09-03T10:00:00.000Z', owedSince: '2026-08-01', paymentStatus: 'Paid' });
    const jo = entry('Jo Left Paid', { formerAt: '2026-09-03T10:00:00.000Z', paymentStatus: 'Paid' });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ivy, jo]));
    draw();
    await openFilter();
    fireEvent.click(within(filterBox().getByRole('radiogroup', { name: 'Show' })).getByRole('radio', { name: 'Past members 4' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'records=former'));
    // The one chip, with its count; no other word chips for past members.
    const chip = within(filterBox().getByRole('group', { name: 'Payment' })).getByRole('button', { name: 'Payment due 1' });
    expect(filterBox().queryByRole('group', { name: 'Status' })).toBeNull();
    fireEvent.click(chip);
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'records=former&paymentStatus=Payment+due'));
    fireEvent.click(filterBox().getByRole('button', { name: 'Close' }));
    // The "Showing" line says both, and each can be dropped on its own.
    expect(within(screen.getByTestId('showing')).getByRole('button', { name: 'Stop showing only Payment due' })).toBeTruthy();
    expect(within(screen.getByTestId('showing')).getByRole('button', { name: 'Stop showing only Past members' })).toBeTruthy();
    // On the rows as drawn: the one who owes carries the tag, the one who paid does not.
    const rows = await screen.findAllByTestId('list-row');
    const tagged = rows.filter((row) => within(row).queryByTestId('owes-tag') !== null);
    expect(tagged.map((row) => within(row).getByTestId('owes-tag').textContent)).toEqual(['Payment due']);
    expect(tagged[0]?.textContent).toContain('Ivy Left Owing');
    expect(rows.find((row) => row.textContent.includes('Jo Left Paid'))?.textContent).not.toContain('Payment due');
  });

  it('Past members has no Payment chip where nobody who left owes', async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ counts: { entries: 312, inApp: 40, canBeInvited: 250, noEmail: 22, former: 4 } }) } });
    draw();
    await openFilter();
    fireEvent.click(within(filterBox().getByRole('radiogroup', { name: 'Show' })).getByRole('radio', { name: 'Past members 4' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'records=former'));
    expect(filterBox().queryByRole('group', { name: 'Payment' })).toBeNull();
  });

  it('offers no past-members choice to a gym that has none', async () => {
    draw();
    await openFilter();
    expect(filterBox().queryByRole('button', { name: /Past members/ })).toBeNull();
  });

  it("prints each row's App word as the server sent it, a line to check under the whole row", async () => {
    const app = (over) => ({ at: null, line: null, lineTone: 'plain', ...over });
    orgService.getMemberListEntries.mockResolvedValue(
      pageOf([
        entry('Ada Lovelace', { inApp: true, app: app({ word: 'in_app', tone: 'green' }) }),
        entry('Bea Hart', {
          app: app({ word: 'not_in_app', tone: 'grey', line: MEMBER_INVITE_EMAIL_REASON_WORDS.shared_address, lineTone: 'amber' }),
        }),
        entry('Cy No Email', { email: null, phone: '+447700900123', app: app({ word: 'not_in_app', tone: 'grey', line: 'No email address' }) }),
        entry('Maria Park', { app: app({ word: 'in_app', tone: 'green', line: 'Maria Park and Leo Park use the app with these details.', lineTone: 'amber' }) }),
      ]),
    );
    draw();
    const rows = await screen.findAllByTestId('list-row');
    expect(rows[0].textContent).toContain('In the app');
    // One tag per row, as Leads: a ⚠ on the tag itself when something needs checking,
    // the sentence on hover and to a screen reader (and on the person's page).
    expect(within(rows[0]).queryByTestId('needs-check')).toBeNull();
    expect(rows[1].textContent).toContain('Not in the app');
    expect(within(rows[1]).getByTestId('needs-check').getAttribute('title')).toBe(MEMBER_INVITE_EMAIL_REASON_WORDS.shared_address);
    expect(within(rows[1]).getByTestId('needs-check').className).toContain('c-tag-warn');
    expect(rows[1].textContent).not.toContain(MEMBER_INVITE_EMAIL_REASON_WORDS.shared_address);
    expect(rows[2].textContent).toContain('+447700900123');
    expect(rows[2].textContent).toContain('Not in the app');
    // A line that only explains is on the person's own page, not on the list.
    expect(rows[2].textContent).not.toContain('No email address');
    expect(within(rows[2]).queryByTestId('needs-check')).toBeNull();
    expect(within(rows[3]).getByTestId('needs-check').getAttribute('aria-label')).toBe(
      'In the app. Needs attention: Maria Park and Leo Park use the app with these details.',
    );
  });

  // THE WORST THING (5b-v-a-i): a row saying something false about a person with the app.
  // The server decides the word once for everybody (§18.4); a screen that worked out its
  // own from `inApp` or the address's invitation would put the mother's "In the app" or
  // "Invited" on her son's row.
  it("prints the server's App word on every row and never one of its own, whatever else the row carries", async () => {
    const app = (over) => ({ at: null, line: null, lineTone: 'plain', ...over });
    const accepted = { state: 'accepted', invitedAt: '2026-09-20T10:00:00.000Z', email: null, sentAgain: 0, waitingSince: null, notMeAt: null };
    orgService.getMemberListEntries.mockResolvedValue(
      pageOf([
        // The son: the address's invitation is his mother's, and the server says so.
        entry('Leo Park', { invitation: accepted, app: app({ word: 'not_in_app', tone: 'grey', line: 'Maria Park uses the app with this email.' }) }),
        // A row the old tick called "in the app" that the server does not.
        entry('Olu Ade', { inApp: true, app: app({ word: 'not_in_app', tone: 'grey', line: 'Removed from app', at: '2026-09-26T09:30:00.000Z' }) }),
      ]),
    );
    draw();
    const rows = await screen.findAllByTestId('list-row');
    expect(rows[0].textContent).toContain('Not in the app');
    expect(rows[0].textContent).not.toMatch(/In the app|Left the app|Invited/);
    expect(rows[1].textContent).toContain('Not in the app');
    expect(rows[1].textContent).not.toContain('In the app');
  });

  it("offers 'Check these' only when somebody needs checking, and View list shows them", async () => {
    draw();
    await screen.findAllByTestId('list-row');
    expect(screen.queryByTestId('check-these')).toBeNull();
    cleanup();
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ appWords: [{ word: 'in_app', count: 40 }, { word: 'needs_check', count: 2 }] }) } });
    draw();
    const box = await screen.findByTestId('check-these');
    expect(box.textContent).toBe('2 need attention');
    fireEvent.click(box);
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'app=needs_check'));
    expect(within(screen.getByTestId('showing')).getByRole('button', { name: 'Stop showing only Needs attention' })).toBeTruthy();
  });

  it('loads the next hundred with the cursor and adds them below', async () => {
    orgService.getMemberListEntries
      .mockResolvedValueOnce(pageOf([entry('Ada Lovelace')], 2, 'next-1'))
      .mockResolvedValueOnce(pageOf([entry('Bea Hart')], 2, null));
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'cursor=next-1');
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('says the list is empty, and how to fill it, for a gym with no list', async () => {
    orgService.getMemberList.mockResolvedValue({
      data: { list: view({ hasList: false, counts: { entries: 0, inApp: 0, canBeInvited: 0, noEmail: 0, former: 0 }, statuses: [], membershipTypes: [] }) },
    });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([]));
    draw({ emptyExtra: <p>Already in the app · 3</p> });
    expect(await screen.findByRole('heading', { name: 'Your list is empty' })).toBeTruthy();
    expect(screen.getByText('Already in the app · 3')).toBeTruthy();
    expect(screen.queryByTestId('list-total')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Import members' }));
    expect(await screen.findByTestId('member-import')).toBeTruthy();
  });

  it('says when and why the list was deleted for a gym gone for good, in the gym’s own zone, and nothing of it once a list is made', async () => {
    const empty = { hasList: false, counts: { entries: 0, inApp: 0, canBeInvited: 0, noEmail: 0, former: 0 }, statuses: [], membershipTypes: [] };
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ ...empty, goneForGoodDeletedAt: '2030-07-09T20:00:00.000Z' }) } });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([]));
    draw({ gym: { timezone: 'Asia/Kolkata' } });
    expect(await screen.findByRole('heading', { name: 'Your list is empty' })).toBeTruthy();
    expect(screen.getByTestId('members-gone-for-good').textContent).toBe('Your list, with its memberships and payments, was deleted on 10 Jul 2030 because your gym had no paid plan and nobody signed in for 6 months.');
    expect(screen.getByRole('button', { name: 'Import members' })).toBeTruthy();
    cleanup();
    orgService.getMemberList.mockResolvedValue({ data: { list: view(empty) } });
    draw({ gym: { timezone: 'Asia/Kolkata' } });
    expect(await screen.findByRole('heading', { name: 'Your list is empty' })).toBeTruthy();
    expect(screen.queryByTestId('members-gone-for-good')).toBeNull();
  });

  it('says a failed read failed, never that the list is empty, and reads again', async () => {
    orgService.getMemberListEntries.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 500, data: {} } }));
    draw();
    expect(await screen.findByText("We couldn't load your list.")).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Your list is empty' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Ada Lovelace/)).toBeTruthy();
  });

  it("greys an empty list's Import and Add on a gym whose plan has lapsed", async () => {
    orgService.getMemberList.mockResolvedValue({
      data: { list: view({ hasList: false, counts: { entries: 0, inApp: 0, canBeInvited: 0, noEmail: 0, former: 0 }, statuses: [], membershipTypes: [] }) },
    });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([]));
    draw({ readOnly: true });
    expect((await screen.findByRole('button', { name: 'Add member' })).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Import members' }).disabled).toBe(true);
  });
});

describe('round one: after a change', () => {
  const detail = (e) => ({ ...e, extra: [], handEdited: [], members: [] });

  it('H2: a change on the list tells the Members screen, so "Using the app" is read again', async () => {
    const ada = entry('Ada Lovelace');
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ada]));
    orgService.getMemberListEntry.mockResolvedValue({ data: { entry: detail(ada) } });
    orgService.changeMemberListEntry.mockResolvedValue({ data: { outcome: 'changed', entry: detail({ ...ada, phone: '+447700900555' }), version: 2 } });
    const onRosterChanged = vi.fn();
    draw({ onRosterChanged });
    fireEvent.click(await screen.findByTestId('list-row'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+447700900555' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onRosterChanged).toHaveBeenCalledTimes(1));
  });

  it('L3: a change keeps the pages already loaded, so staff keep their place', async () => {
    const ada = entry('Ada Lovelace');
    const bea = entry('Bea Hart');
    orgService.getMemberListEntries.mockImplementation((_gym, qs) =>
      Promise.resolve(qs === 'cursor=next-1' ? pageOf([bea], 2, null) : pageOf([ada], 2, 'next-1')),
    );
    orgService.getMemberListEntry.mockResolvedValue({ data: { entry: detail(bea) } });
    orgService.changeMemberListEntry.mockResolvedValue({ data: { outcome: 'changed', entry: detail(bea), version: 2 } });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(names()).toHaveLength(2));
    fireEvent.click(screen.getAllByTestId('list-row')[1]);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+447700900555' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.changeMemberListEntry).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(orgService.getMemberListEntries.mock.calls.length).toBe(4));
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(names()[1]).toContain('Bea Hart');
  });

  it('L1: the search takes no more than the server reads', async () => {
    draw();
    expect((await screen.findByLabelText('Search your members by name, email, phone or member number')).getAttribute('maxLength')).toBe(String(MEMBER_LIST_QUERY_MAX_CHARS));
  });

  it('L4: the re-read after a change walks at most five pages, and leaves Load more for the rest', async () => {
    const people = Array.from({ length: 7 }, (_, i) => entry(`Person ${String(i)}`));
    orgService.getMemberListEntries.mockImplementation((_gym, qs) => {
      const at = qs === '' ? 0 : Number(qs.replace('cursor=p', ''));
      return Promise.resolve(pageOf([people[at]], 7, at < 6 ? `p${String(at + 1)}` : null));
    });
    orgService.getMemberListEntry.mockResolvedValue({ data: { entry: { ...people[0], extra: [], handEdited: [], members: [] } } });
    orgService.changeMemberListEntry.mockResolvedValue({ data: { outcome: 'changed', entry: { ...people[0], extra: [], handEdited: [], members: [] }, version: 2 } });
    draw();
    for (let i = 1; i <= 6; i += 1) {
      fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
      await waitFor(() => expect(names()).toHaveLength(i + 1));
    }
    const before = orgService.getMemberListEntries.mock.calls.length;
    fireEvent.click(screen.getAllByTestId('list-row')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+447700900555' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(names()).toHaveLength(5));
    expect(orgService.getMemberListEntries.mock.calls.length - before).toBe(5);
    expect(screen.getByRole('button', { name: 'Load more' })).toBeTruthy();
  });
});
describe('the Invite button', () => {
  const preview = (reach) => ({ data: { preview: { version: 3, reach, skipped: { noEmail: 0, underAge: 0, inApp: 0, alreadyInvited: 0, unsubscribed: 0, bounced: 0, refused: 0, sharedAddress: 0 }, blocked: null } } });

  it("reads Invite to app, and asks the box's number again for the gym's own words but not for a search", async () => {
    orgService.getInvitePreview.mockResolvedValue(preview(214));
    draw();
    expect((await screen.findByTestId('invite-button')).textContent).toBe('Invite to app');
    await waitFor(() => expect(orgService.getInvitePreview).toHaveBeenLastCalledWith(GYM, ''));

    orgService.getInvitePreview.mockResolvedValue(preview(1));
    await openFilter();
    fireEvent.click(filterBox().getByRole('button', { name: 'Active 300' }));
    await waitFor(() => expect(orgService.getInvitePreview).toHaveBeenLastCalledWith(GYM, 'status=Active'));
    expect(screen.getByTestId('invite-button').textContent).toBe('Invite to app');
    const asked = orgService.getInvitePreview.mock.calls.length;

    fireEvent.click(filterBox().getByRole('button', { name: 'Close' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search your members by name, email, phone or member number' }), { target: { value: 'ada' } });
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'status=Active&query=ada'));
    expect(orgService.getInvitePreview.mock.calls.length).toBe(asked);
  });

  it('is not offered on past members', async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ counts: { entries: 312, inApp: 40, canBeInvited: 250, noEmail: 22, former: 4 } }) } });
    orgService.getInvitePreview.mockResolvedValue(preview(2));
    draw();
    await screen.findByTestId('invite-button');
    await openFilter();
    fireEvent.click(filterBox().getByRole('radio', { name: 'Past members 4' }));
    await waitFor(() => expect(screen.queryByTestId('invite-button')).toBeNull());
  });
});
// 23a-i: somebody given a membership in the app read as having none on the list.
describe('a row says what the person holds in the app (23a-i)', () => {
  const rowOf = async (name) => (await screen.findAllByTestId('list-row')).find((r) => r.textContent.includes(name));

  // 17i-ii: the same unpaid bill read Payment due on the list and Overdue on the person's page.
  it('says Overdue in a red tag where the server says the bill reads Overdue, Payment due in a gold one before that', async () => {
    const owing = { status: 'active', memberships: ['Gold Monthly'], day: { what: 'renews', on: '2099-11-06' }, payment: { state: 'due', since: '2026-10-01' } };
    const ben = entry('Ben Okafor', { held: owing, overdue: true });
    const dev = entry('Dev Patel', { held: owing, overdue: false });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ben, dev]));
    draw();
    const late = within(await rowOf('Ben Okafor')).getByTestId('row-pay');
    expect(late.textContent).toBe('Overdue');
    expect(late.className).toContain('c-tag-bad');
    const due = within(await rowOf('Dev Patel')).getByTestId('row-pay');
    expect(due.textContent).toBe('Payment due');
    expect(due.className).toContain('c-tag-warn');
  });

  it("a past member's tag says Overdue in red by the same answer", async () => {
    orgService.getMemberList.mockResolvedValue({ data: { list: view({ counts: { entries: 312, inApp: 40, canBeInvited: 250, noEmail: 22, former: 4, formerOwing: 2 } }) } });
    const ivy = entry('Ivy Left Owing', { formerAt: '2026-09-03T10:00:00.000Z', owedSince: '2026-08-01', paymentStatus: 'Paid', overdue: true });
    const kai = entry('Kai Left Lately', { formerAt: '2026-09-03T10:00:00.000Z', owedSince: '2026-10-06', paymentStatus: 'Paid' });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ivy, kai]));
    draw();
    await openFilter();
    fireEvent.click(within(filterBox().getByRole('radiogroup', { name: 'Show' })).getByRole('radio', { name: 'Past members 4' }));
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'records=former'));
    const ivyTag = within(await rowOf('Ivy Left Owing')).getByTestId('owes-tag');
    expect(ivyTag.textContent).toBe('Overdue');
    expect(ivyTag.className).toContain('c-tag-bad');
    const kaiTag = within(await rowOf('Kai Left Lately')).getByTestId('owes-tag');
    expect(kaiTag.textContent).toBe('Payment due');
    expect(kaiTag.className).toContain('c-tag-warn');
  });

  it("shows the membership, its day and what is owed, and never the record's own word beside it", async () => {
    // Maya's record still says "Paid" from the gym's old file; she owes on a pack she holds.
    const maya = entry('Maya Lopez', {
      status: 'Expired',
      membershipType: 'Gold',
      paymentStatus: 'Paid',
      held: { status: 'active', memberships: ['Gold Monthly', 'PT 10'], day: { what: 'renews', on: '2099-11-06' }, payment: { state: 'due', since: '2026-10-01' } },
    });
    const leo = entry('Leo Grant', { held: { status: 'active', memberships: ['Gold Monthly'], day: { what: 'renews', on: '2099-11-06' }, payment: { state: 'paid' } } });
    const dev = entry('Dev Shah', { status: null, held: { status: 'cancelled', memberships: ['Gold Monthly'], day: { what: 'cancelled', on: '2026-09-03' }, payment: null } });
    const asha = entry('Asha Patel', { status: 'Active', membershipType: 'Bronze', paymentStatus: 'Paid' });
    // Uma's membership starts later and is not paid: nothing is owed before its day.
    const uma = entry('Uma Costa', { held: { status: 'upcoming', memberships: ['Gold Monthly'], day: { what: 'starts', on: '2099-10-17' }, payment: { state: 'later', on: '2099-10-17' } } });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([maya, leo, dev, asha, uma]));
    draw();

    const mayaRow = await rowOf('Maya Lopez');
    expect(mayaRow.textContent).toContain('Gold Monthly +1');
    expect(mayaRow.textContent).toContain('Renews 6 Nov 2099');
    expect(mayaRow.textContent).not.toContain('Expired');
    const owed = within(mayaRow).getByTestId('row-pay');
    expect(owed.textContent).toBe('Payment due');
    expect(owed.className).toContain('c-tag-warn');

    const paid = within(await rowOf('Leo Grant')).getByTestId('row-pay');
    expect(paid.textContent).toBe('Paid');
    // Paid is the normal state: plain words beside the status, never a tag.
    expect(paid.className).not.toContain('c-tag');
    expect(paid.parentElement.textContent).toMatch(/ · Paid$/);

    const umaRow = await rowOf('Uma Costa');
    expect(umaRow.textContent).toContain('Not started');
    expect(umaRow.textContent).toContain('Starts 17 Oct 2099');
    const notYet = within(umaRow).getByTestId('row-pay');
    expect(notYet.textContent).toBe('Not due yet');
    expect(notYet.className).not.toContain('c-tag');

    const devRow = await rowOf('Dev Shah');
    expect(devRow.textContent).toContain('Cancelled');
    expect(within(devRow).queryByTestId('row-pay')).toBeNull();

    // Nothing held here: the gym's own words, as before.
    const ashaRow = await rowOf('Asha Patel');
    expect(ashaRow.textContent).toContain('Bronze');
    expect(within(ashaRow).getByTestId('row-pay').textContent).toBe('Paid');
  });

  // 33b's round one: "Active · Overdue", both from the business's own file, was one green pill.
  it("never gives the file's own words a colour, and says a long one whole", async () => {
    const debt = entry('Omar Haddad', { status: 'Active', membershipType: 'Gold', paymentStatus: 'Outstanding balance' });
    orgService.getMemberListEntries.mockResolvedValue(pageOf([debt]));
    draw();
    const row = await rowOf('Omar Haddad');
    const pay = within(row).getByTestId('row-pay');
    expect(pay.textContent).toBe('Outstanding balance');
    expect(pay.title).toBe('Outstanding balance');
    for (const tag of row.querySelectorAll('.c-tag')) expect(tag.className).toMatch(/c-tag-plain/);
    // Once in the Status column and once in a phone's line, never folded into the word beside it.
    expect(row.querySelector('.c-tag').textContent).toBe('Active');
  });
});

// 20d-ii: Overview's "View list" beside Payment due opens the list already showing them.
describe('opened from Overview on who has a payment due', () => {
  it('asks only for them, lights Payment due in the quick filters, and tells the page once', async () => {
    const onStartTaken = vi.fn();
    draw({ startShow: 'payment-due', onStartTaken });
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'paymentStatus=Payment+due'));
    expect(orgService.getMemberListEntries).not.toHaveBeenCalledWith(GYM, '');
    expect((await screen.findByTestId('quick-payment-due')).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('showing')).toBeNull();
    expect(onStartTaken).toHaveBeenCalledTimes(1);
  });

  it('opens on the past members who still owe when asked for them', async () => {
    draw({ startShow: 'past-payment-due' });
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'records=former&paymentStatus=Payment+due'));
  });

  it("opens on who has a membership agreement to sign, from Membership agreements' View all (18u-iv)", async () => {
    draw({ startShow: 'agreement-not-signed' });
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, 'agreement=not_signed'));
    expect(within(await screen.findByTestId('showing')).getByRole('button', { name: 'Stop showing only Agreement not signed' })).toBeTruthy();
  });

  it('opens on everybody when not asked', async () => {
    draw();
    await waitFor(() => expect(orgService.getMemberListEntries).toHaveBeenLastCalledWith(GYM, ''));
    expect(screen.queryByTestId('showing')).toBeNull();
  });
});

// 33f-i: the day on a person’s row is the business's own, never the computer's: here the computer is in India, where it is already the 20th.
describe('for a business in another time zone', () => {
  const NEW_YORK = { timezone: 'America/New_York' };
  it('says the day somebody was invited or removed from the app, and the day a past member left, on its own calendar', async () => {
    const app = (line, tone) => ({ word: 'not_in_app', tone, at: '2026-12-20T03:30:00.000Z', line, lineTone: 'amber' });
    orgService.getMemberListEntries.mockResolvedValue(
      pageOf([entry('Ria Removed', { app: app('Removed from app', 'amber') }), entry('Lee Left', { formerAt: '2026-12-20T03:30:00.000Z' })]),
    );
    draw({ gym: NEW_YORK });
    const rows = await screen.findAllByTestId('list-row');
    const row = (name) => rows.find((r) => r.textContent.includes(name)).closest('li').textContent;
    // The App word's own note: what staff read on pointing at it, and a screen reader says.
    expect(screen.getByTitle(/^Removed from app/).title).toMatch(/^Removed from app · 19 Dec/);
    // Twice: in the line a phone shows, and in the column from 768 px.
    expect(row('Lee Left').match(/19 Dec 2026/g)).toHaveLength(2);
    for (const r of rows) expect(r.closest('li').innerHTML).not.toContain('20 Dec');
  });
});
