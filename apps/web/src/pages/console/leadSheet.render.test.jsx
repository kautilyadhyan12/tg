// One lead's sheet (ROADMAP 20c-i).
//
// THE WORST THING THIS SCREEN COULD DO: show or change the wrong person — an answer for
// a lead opened a moment earlier landing under another's name, or Joined putting a lead
// on the list as a record staff did not choose. So the first tests: a late answer for
// another lead is never shown; a status saved goes to the lead on screen; and "This is
// them" sends exactly the record it sits beside.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { leadSchema } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getLead: vi.fn(),
      createLead: vi.fn(),
      updateLead: vi.fn(),
      deleteLead: vi.fn(),
      joinLead: vi.fn(),
      markFollowUpSent: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const LeadSheet = (await import('./LeadSheet')).default;
const { SENT_FOR_YOU_NOTE } = await import('./leadsView');

const GYM = '11111111-1111-4111-8111-111111111111';
const ARJUN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TOM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MOTHER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OWN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const WORDS = { people: 'members', person: 'member', peopleCap: 'Members' };

const lead = (id, fullName, over = {}) =>
  leadSchema.parse({
    id,
    fullName,
    email: `${fullName.split(' ')[0].toLowerCase()}@example.com`,
    phone: null,
    source: 'walk_in',
    status: 'new',
    notes: '',
    mayEmail: false,
    entryId: null,
    onList: false,
    createdAt: '2026-09-20T10:00:00.000Z',
    statusChangedAt: '2026-09-20T10:00:00.000Z',
    followUp: { sent: 0, dueOn: null, dueNow: false, overdue: false, lastSentAt: null },
    ...over,
  });
const arjun = lead(ARJUN, 'Arjun Shah', { email: 'shah.family@example.com' });
const tom = lead(TOM, 'Tom Reid');

const answer = (data) => Promise.resolve({ data });
function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
const conflict = (data) => Object.assign(new Error('409'), { response: { status: 409, data } });

const sheet = (leadId, props = {}) => (
  <MemoryRouter>
    <LeadSheet gymId={GYM} leadId={leadId} orgSlug="gym" words={WORDS} readOnly={false} onClose={() => undefined} onChanged={() => undefined} {...props} />
  </MemoryRouter>
);

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(() => cleanup());

describe('the worst thing: the wrong person', () => {
  it('a late answer for a lead opened earlier is never shown under another', async () => {
    const late = deferred();
    orgService.getLead.mockImplementation((_gym, id) => (id === ARJUN ? late.promise : answer({ lead: tom })));
    const { rerender } = render(sheet(ARJUN));
    rerender(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    late.resolve({ data: { lead: arjun } });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Arjun Shah')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Tom Reid' })).toBeTruthy();
  });

  it('an answer about a different lead than the one asked for is refused', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    render(sheet(ARJUN));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Tom Reid')).toBeNull();
  });

  it('a status saved changes the lead on screen, and only that lead', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    orgService.updateLead.mockResolvedValue({ data: { lead: { ...tom, status: 'contacted' } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Contacted' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.updateLead).toHaveBeenCalledWith(GYM, TOM, { status: 'contacted', fromStatus: 'new' }));
    await waitFor(() =>
      expect(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Contacted' }).getAttribute('aria-pressed')).toBe('true'),
    );
  });

  it('a save refused because somebody moved the lead on meanwhile says so, in plain words', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    orgService.updateLead.mockRejectedValue({
      response: { status: 409, data: { error: 'lead_changed', message: 'Somebody changed this lead while you had it open. Look at it again, then make your change.' } },
    });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Contacted' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Somebody changed this lead while you had it open. Look at it again, then make your change.')).toBeTruthy();
  });

  it('Joined asks which record is this person, and "This is them" sends the record it sits beside', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: arjun } });
    orgService.joinLead
      .mockRejectedValueOnce(
        conflict({
          error: 'lead_join_choose',
          message: 'Somebody on your list has the same email or phone. Choose the record that is this person, or add them as someone new.',
          candidates: [
            { entryId: MOTHER, fullName: 'Priya Shah', email: 'shah.family@example.com', phone: null, former: false },
            { entryId: OWN, fullName: 'Arjun Shah', email: 'shah.family@example.com', phone: '+447700900004', former: true },
          ],
          requestId: 'r1',
        }),
      )
      .mockResolvedValueOnce({ data: { lead: { ...arjun, status: 'joined', entryId: OWN }, outcome: 'restored' } });
    render(sheet(ARJUN));
    await screen.findByRole('heading', { name: 'Arjun Shah' });
    fireEvent.click(screen.getByRole('button', { name: 'Joined · add to your members' }));
    const choose = await screen.findByTestId('join-choose');
    expect(orgService.joinLead).toHaveBeenLastCalledWith(GYM, ARJUN, {});
    // Nothing was joined by asking.
    expect(screen.queryByRole('status')).toBeNull();
    const own = within(choose).getByText('Arjun Shah').closest('li');
    expect(within(own).getByText(/Past member/)).toBeTruthy();
    fireEvent.click(within(own).getByRole('button', { name: 'This is them · put back' }));
    await waitFor(() => expect(orgService.joinLead).toHaveBeenLastCalledWith(GYM, ARJUN, { entryId: OWN }));
    await screen.findByText("Arjun Shah's record is back on your list of members.");
    expect(screen.queryByTestId('join-choose')).toBeNull();
  });

  it('"Add as someone new" sends asNew and nothing else', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: arjun } });
    orgService.joinLead
      .mockRejectedValueOnce(
        conflict({
          error: 'lead_join_choose',
          message: 'Choose.',
          candidates: [{ entryId: MOTHER, fullName: 'Priya Shah', email: 'shah.family@example.com', phone: null, former: false }],
          requestId: 'r1',
        }),
      )
      .mockResolvedValueOnce({ data: { lead: { ...arjun, status: 'joined', entryId: OWN }, outcome: 'added' } });
    render(sheet(ARJUN));
    await screen.findByRole('heading', { name: 'Arjun Shah' });
    fireEvent.click(screen.getByRole('button', { name: 'Joined · add to your members' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add Arjun Shah as someone new' }));
    await waitFor(() => expect(orgService.joinLead).toHaveBeenLastCalledWith(GYM, ARJUN, { asNew: true }));
    await screen.findByText('Arjun Shah is on your list of members now.');
  });
});

describe('adding and keeping a lead', () => {
  it('Add lead says what is missing before sending, then sends only what was typed', async () => {
    const made = lead(TOM, 'Tom Reid', { email: null, phone: '+447700900456', source: 'friend' });
    orgService.createLead.mockResolvedValue({ data: { lead: made } });
    const added = vi.fn();
    render(sheet(null, { onAdded: added }));
    fireEvent.click(screen.getByRole('button', { name: 'Add lead' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', "Add the person's name.");
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Tom Reid ' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '07700 900456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add lead' }));
    expect(screen.getByRole('alert').textContent).toBe('Choose where they heard of you.');
    fireEvent.click(within(screen.getByRole('group', { name: 'Heard of you from' })).getByRole('button', { name: 'A friend' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add lead' }));
    await waitFor(() => expect(orgService.createLead).toHaveBeenCalledWith(GYM, { fullName: 'Tom Reid', phone: '07700 900456', source: 'friend' }));
    // Back to the list, which names who was added.
    await waitFor(() => expect(added).toHaveBeenCalledWith(made));
  });

  it('the tick asks for an email first, and a tick goes with the new lead', async () => {
    const made = lead(TOM, 'Tom Reid', { email: 'tom@example.com', mayEmail: true });
    orgService.createLead.mockResolvedValue({ data: { lead: made } });
    render(sheet(null));
    const tick = screen.getByRole('checkbox', { name: 'Happy to hear from us by email' });
    expect(tick.disabled).toBe(true);
    expect(screen.getByText('Add their email address to ask.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Tom Reid' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tom@example.com' } });
    expect(tick.disabled).toBe(false);
    fireEvent.click(tick);
    expect(tick.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(screen.getByRole('group', { name: 'Heard of you from' })).getByRole('button', { name: 'Website' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add lead' }));
    await waitFor(() =>
      expect(orgService.createLead).toHaveBeenCalledWith(GYM, { fullName: 'Tom Reid', email: 'tom@example.com', source: 'website', mayEmail: true }),
    );
  });

  it('on a lead, the tick is saved with Save, for that lead', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    orgService.updateLead.mockResolvedValue({ data: { lead: { ...tom, mayEmail: true } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Happy to hear from us by email' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(orgService.updateLead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.updateLead).toHaveBeenCalledWith(GYM, TOM, { mayEmail: true, fromStatus: 'new' }));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Happy to hear from us by email' }).getAttribute('aria-checked')).toBe('true'));
  });

  it("the server's refusal is shown in its own words", async () => {
    orgService.createLead.mockRejectedValue(
      Object.assign(new Error('409'), { response: { status: 409, data: { error: 'lead_exists', message: 'This person is already one of your leads.' } } }),
    );
    render(sheet(null));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Priya Shah' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'priya@example.com' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Heard of you from' })).getByRole('button', { name: 'Walked in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add lead' }));
    expect((await screen.findByRole('alert')).textContent).toBe('This person is already one of your leads.');
  });

  it('a joined lead on the list says so and offers no second Joined', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: { ...tom, status: 'joined', entryId: OWN, onList: true } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    expect(screen.getByText(/On your list of members/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Joined · add to your members' })).toBeNull();
  });

  it("a joined friend a member invited says what became of Refer a friend's gift (20e-ii-b-i)", async () => {
    const invited = { ...tom, source: 'friend', status: 'joined', entryId: OWN, onList: true, invitedBy: { name: 'Maya Patel', member: true } };
    orgService.getLead.mockResolvedValue({ data: { lead: { ...invited, friendGift: { state: 'given', on: 'Gold Monthly', day: '2026-10-15' } } } });
    const { unmount } = render(sheet(TOM));
    expect((await screen.findByTestId('friend-gift-line')).textContent).toBe("Friend's gift given on Gold Monthly, 15 October 2026.");
    unmount();
    orgService.getLead.mockResolvedValue({ data: { lead: { ...invited, friendGift: { state: 'member_before' } } } });
    render(sheet(TOM));
    expect((await screen.findByTestId('friend-gift-line')).textContent).toBe("No friend's gift: Tom was already on your Members list before they were invited.");
  });

  it("a joined friend's lead says what became of the inviting member's own gift (20e-ii-b-ii-a)", async () => {
    const invited = { ...tom, source: 'friend', status: 'joined', entryId: OWN, onList: true, invitedBy: { name: 'Maya Patel', member: true } };
    const memberGift = { gift: { state: 'used', words: '£10.00 off', on: { kind: 'bill', what: 'Gold Monthly', dueOn: '2026-11-01' } }, memberName: 'Maya Patel' };
    orgService.getLead.mockResolvedValue({ data: { lead: { ...invited, friendGift: null, memberGift } } });
    const { unmount } = render(sheet(TOM));
    expect((await screen.findByTestId('member-gift-line')).textContent).toBe("Maya Patel's gift for inviting Tom (£10.00 off) came off their Gold Monthly bill due 1 November 2026.");
    unmount();
    const back = { gift: { state: 'taken_back', words: '£10.00 off', why: 'voided', day: '2026-10-15' }, memberName: null };
    orgService.getLead.mockResolvedValue({ data: { lead: { ...invited, friendGift: null, memberGift: back } } });
    render(sheet(TOM));
    expect((await screen.findByTestId('member-gift-line')).textContent).toBe(
      "The inviting member's gift for inviting Tom (£10.00 off) was taken back: Tom's payment of 15 October 2026 was voided.",
    );
  });

  it("a member's gift waiting for a member not on the list says so, with the place to find them (round one, H3)", async () => {
    const invited = { ...tom, source: 'friend', status: 'joined', entryId: OWN, onList: true, invitedBy: { name: 'Ned Fox', member: true } };
    const memberGift = { gift: { state: 'waiting_no_record', words: '£10.00 off' }, memberName: 'Ned Fox' };
    orgService.getLead.mockResolvedValue({ data: { lead: { ...invited, friendGift: null, memberGift } } });
    render(sheet(TOM));
    expect((await screen.findByTestId('member-gift-line')).textContent).toBe(
      "Ned Fox's gift for inviting Tom (£10.00 off) is waiting: Ned Fox is in the app but not on your Members list, so there is no bill to take it off. Add them to your list and it comes off their next bill.",
    );
    const find = screen.getByTestId('member-gift-find');
    expect(find.textContent).toBe('Find Ned Fox in the app');
    expect(find.getAttribute('href')).toMatch(/\/members\?view=app$/);
  });

  it('a lead nobody invited has no line about a gift', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: { ...tom, status: 'joined', entryId: OWN, onList: true } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    expect(screen.queryByTestId('friend-gift-line')).toBeNull();
  });

  it('a joined lead whose record was taken off says so, and Put back sends Joined for that lead', async () => {
    const off = { ...tom, status: 'joined', entryId: OWN, onList: false };
    orgService.getLead.mockResolvedValue({ data: { lead: off } });
    orgService.joinLead.mockResolvedValue({ data: { lead: { ...off, onList: true }, outcome: 'restored' } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    expect(screen.getByText(/Their record was taken off your list of members/)).toBeTruthy();
    expect(screen.queryByText(/On your list of members/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Put back on your list of members' }));
    await waitFor(() => expect(orgService.joinLead).toHaveBeenCalledWith(GYM, TOM, {}));
    await screen.findByText("Tom Reid's record is back on your list of members.");
    expect(screen.getByText(/On your list of members/)).toBeTruthy();
  });

  it('Delete asks first, and says the member list is not changed', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    orgService.deleteLead.mockResolvedValue({ status: 204 });
    const closed = vi.fn();
    render(sheet(TOM, { onClose: closed }));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete lead' }));
    expect(screen.getByText(/Your list of members is not changed/)).toBeTruthy();
    expect(orgService.deleteLead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete lead' }));
    await waitFor(() => expect(orgService.deleteLead).toHaveBeenCalledWith(GYM, TOM));
    await waitFor(() => expect(closed).toHaveBeenCalled());
  });
});

describe('a lead who asked to join on the page (Q1)', () => {
  const GOLD = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const ENTRY = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const wants = (over = {}) => ({ kind: 'join', name: 'Gold Monthly', typeId: GOLD, at: '2026-12-08T10:00:00.000Z', askedAs: 'Maya Patel', waiting: true, ...over });
  const maya = lead(OWN, 'Maya Patel', { phone: '+447700900123', source: 'website', wants: wants() });
  function MembersProbe() {
    const where = useLocation();
    return <p data-testid="members-probe">{`${where.pathname}${where.search} ${JSON.stringify(where.state)}`}</p>;
  }
  const drawWithMembers = () =>
    render(
      <MemoryRouter initialEntries={['/console/gym/leads']}>
        <Routes>
          <Route
            path="/console/gym/leads"
            element={<LeadSheet gymId={GYM} leadId={OWN} orgSlug="gym" words={WORDS} readOnly={false} onClose={() => undefined} onChanged={() => undefined} />}
          />
          <Route path="/console/gym/members" element={<MembersProbe />} />
        </Routes>
      </MemoryRouter>,
    );

  // Round one's H1, as the reviewer ran it: a stranger's Join with a member's email and another name. Add as member is the
  // same request as Joined, so staff choose the record; nothing is added and nothing opens until they do.
  it('THE WORST THING: a record that shares their email under another name is chosen first, under the button, never doubled', async () => {
    const mallory = lead(OWN, 'Mallory', { email: 'mona@example.com', source: 'website', wants: wants({ askedAs: 'Mallory' }) });
    orgService.getLead.mockResolvedValue(answer({ lead: mallory }));
    orgService.joinLead
      .mockRejectedValueOnce(
        conflict({
          error: 'lead_join_choose',
          message: 'Somebody on your list has the same email or phone. Choose the record that is this person, or add them as someone new.',
          candidates: [{ entryId: MOTHER, fullName: 'Mona Member', email: 'mona@example.com', phone: null, former: false }],
          requestId: 'r1',
        }),
      )
      .mockResolvedValueOnce({ data: { lead: { ...mallory, status: 'joined', entryId: MOTHER, onList: true }, outcome: 'linked' } });
    drawWithMembers();
    fireEvent.click(await screen.findByRole('button', { name: 'Add as member' }));
    const box = screen.getByTestId('wants-box');
    const choose = await within(box).findByTestId('join-choose');
    expect(orgService.joinLead).toHaveBeenLastCalledWith(GYM, OWN, {});
    // Asked, nothing done: the line stays, no page opens.
    expect(within(box).getByTestId('wants-line').textContent).toBe('Mallory asked to join: Gold Monthly.');
    expect(screen.queryByTestId('members-probe')).toBeNull();
    expect(within(choose).getByText('Mona Member')).toBeTruthy();
    expect(within(choose).getByRole('button', { name: 'Add Mallory as someone new' })).toBeTruthy();
    fireEvent.click(within(choose).getByRole('button', { name: 'This is them' }));
    await waitFor(() => expect(orgService.joinLead).toHaveBeenLastCalledWith(GYM, OWN, { entryId: MOTHER }));
    // Their page opens on the record chosen, with the membership asked for, and says what was done.
    const probe = (await screen.findByTestId('members-probe')).textContent;
    expect(probe).toBe(
      `/console/gym/members?person=${MOTHER} ${JSON.stringify({ addMembership: { entryId: MOTHER, typeId: GOLD, note: 'Mallory is on your list of members, as the record that was already there.' } })}`,
    );
    expect(orgService.updateLead).not.toHaveBeenCalled();
  });

  it("says what they asked for; Add as member adds them as Joined does, then opens their page with that membership, in the link's state", async () => {
    orgService.getLead.mockResolvedValue(answer({ lead: maya }));
    orgService.joinLead.mockResolvedValue({ data: { lead: { ...maya, status: 'joined', entryId: ENTRY, onList: true }, outcome: 'added' } });
    drawWithMembers();
    expect((await screen.findByTestId('wants-line')).textContent).toBe('Maya Patel asked to join: Gold Monthly.');
    expect(screen.queryByRole('button', { name: 'Joined · add to your members' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add as member' }));
    const probe = (await screen.findByTestId('members-probe')).textContent;
    expect(probe).toBe(`/console/gym/members?person=${ENTRY} ${JSON.stringify({ addMembership: { entryId: ENTRY, typeId: GOLD, note: 'Maya Patel is on your list of members now.' } })}`);
    expect(orgService.joinLead).toHaveBeenCalledTimes(1);
    expect(orgService.joinLead).toHaveBeenCalledWith(GYM, OWN, {});
  });

  // Round one's H3: a Join is matched to a lead by its email or phone, so the name typed can be somebody else's.
  it('names who typed the Join when it is not the lead, and never says the lead asked', async () => {
    const lisa = lead(OWN, 'Lisa Lead', { status: 'lost', wants: wants({ askedAs: 'Mallory Other' }) });
    orgService.getLead.mockResolvedValue(answer({ lead: lisa }));
    drawWithMembers();
    expect((await screen.findByTestId('wants-line')).textContent).toBe("Mallory Other asked to join: Gold Monthly, with Lisa Lead's contact details.");
  });

  it('with changes not saved, Add as member says so in its own box and sends nothing', async () => {
    orgService.getLead.mockResolvedValue(answer({ lead: maya }));
    drawWithMembers();
    await screen.findByTestId('wants-line');
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Called back' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add as member' }));
    expect(within(screen.getByTestId('wants-box')).getByTestId('wants-problem').textContent).toBe('Save or cancel your changes first.');
    expect(orgService.joinLead).not.toHaveBeenCalled();
    expect(screen.queryByTestId('members-probe')).toBeNull();
  });

  // Round one's L2: once their ask is answered, the box goes and Joined is where it always is.
  it('an ask already answered, or a lead already joined, has no Add as member', async () => {
    orgService.getLead.mockResolvedValue(answer({ lead: { ...maya, status: 'lost', wants: wants({ waiting: false }) } }));
    const view = drawWithMembers();
    await screen.findByRole('button', { name: 'Joined · add to your members' });
    expect(screen.queryByRole('button', { name: 'Add as member' })).toBeNull();
    expect(screen.queryByTestId('wants-box')).toBeNull();
    view.unmount();

    orgService.getLead.mockResolvedValue(answer({ lead: { ...maya, status: 'joined', entryId: MOTHER, onList: true } }));
    drawWithMembers();
    await screen.findByText('On your list of members.');
    expect(screen.queryByRole('button', { name: 'Add as member' })).toBeNull();
    expect(screen.queryByTestId('wants-line')).toBeNull();
  });
});

describe('the details open beside the status (R3)', () => {
  it('the Joined status asks first, and Keep as a lead changes nothing', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Joined' }));
    expect(screen.getByText('Add Tom Reid to your members?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep as a lead' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('ask-join')).toBeNull();
    expect(orgService.joinLead).not.toHaveBeenCalled();
    expect(orgService.updateLead).not.toHaveBeenCalled();
  });

  it('the Joined status, once asked, does what "Joined · add to your members" does', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    orgService.joinLead.mockResolvedValue({ data: { lead: { ...tom, status: 'joined', entryId: OWN, onList: true }, outcome: 'added' } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Joined' }));
    expect(orgService.joinLead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Add to members' }));
    await waitFor(() => expect(orgService.joinLead).toHaveBeenCalledWith(GYM, TOM, {}));
    await screen.findByText('Tom Reid is on your list of members now.');
    expect(orgService.updateLead).not.toHaveBeenCalled();
    // Pressed now, and a second tap asks nothing more.
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Joined' }));
    expect(orgService.joinLead).toHaveBeenCalledTimes(1);
  });

  it('a status waits for Save, goes with the details, and Cancel puts it back', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    orgService.updateLead.mockResolvedValue({ data: { lead: { ...tom, status: 'contacted', phone: '+447700900456' } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    const status = (name) => within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name });
    fireEvent.click(status('Lost'));
    expect(status('Lost').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(status('New').getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '07700 900456' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Call on Friday' } });
    fireEvent.click(status('Contacted'));
    await new Promise((r) => setTimeout(r, 20));
    expect(orgService.updateLead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.updateLead).toHaveBeenCalledWith(GYM, TOM, { phone: '07700 900456', status: 'contacted', fromStatus: 'new' }));
    await screen.findByText('Saved.');
    expect(status('Contacted').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Notes').value).toBe('Call on Friday');
  });

  it('one page that scrolls as a whole, its Save and Cancel pinned at the foot saying what is not saved (Kd at 20e-ii-b-ii-b)', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    orgService.updateLead.mockResolvedValue({ data: { lead: { ...tom, status: 'on_trial' } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    // The console's panel from the right (spec Part 3 §17.11): it scrolls as one page, its foot pinned.
    expect(screen.getByRole('dialog').className).toContain('c-panel');
    const foot = screen.getByRole('dialog').querySelector('.c-panel-f');
    const bar = () => within(foot);
    expect(bar().getByRole('button', { name: 'Save' }).disabled).toBe(true);
    expect(bar().queryByText("You have changes that aren't saved.")).toBeNull();
    // Closing the tab now asks nothing.
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);

    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'On trial' }));
    expect(bar().getByText("You have changes that aren't saved.")).toBeTruthy();
    // Closing or reloading the tab now asks first.
    const asked = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);
    fireEvent.click(bar().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.updateLead).toHaveBeenCalledWith(GYM, TOM, { status: 'on_trial', fromStatus: 'new' }));
    expect(await bar().findByText('Saved.')).toBeTruthy();
    expect(bar().queryByText("You have changes that aren't saved.")).toBeNull();
  });

  it('Save sends only the details that moved, never the notes; Cancel puts the typing back', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    orgService.updateLead
      .mockResolvedValueOnce({ data: { lead: { ...tom, notes: 'Call on Friday' } } })
      .mockResolvedValueOnce({ data: { lead: { ...tom, notes: 'Call on Friday', phone: '07700 900456' } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Call on Friday' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save notes' }));
    await screen.findByText('Notes saved.');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '07700 900456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.updateLead).toHaveBeenLastCalledWith(GYM, TOM, { phone: '07700 900456', fromStatus: 'new' }));
    await screen.findByText('Saved.');
    expect(screen.getByLabelText('Notes').value).toBe('Call on Friday');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Tommy Reid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByLabelText('Name').value).toBe('Tom Reid');
    expect(orgService.updateLead).toHaveBeenCalledTimes(2);
  });

  it('a new email address unticks the tick until staff ask again', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: { ...tom, mayEmail: true } } });
    orgService.updateLead.mockResolvedValue({ data: { lead: { ...tom, email: 'tom.reid@example.com', mayEmail: false } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    const tick = screen.getByRole('checkbox', { name: 'Happy to hear from us by email' });
    expect(tick.getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tom.reid@example.com' } });
    expect(tick.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.updateLead).toHaveBeenCalledWith(GYM, TOM, { email: 'tom.reid@example.com', mayEmail: false, fromStatus: 'new' }));
  });
});

describe('round one: nothing typed is lost or sent without Save', () => {
  it('Joined waits while the details on screen differ from the saved ones (H1)', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Thomas Reid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Joined · add to your members' }));
    expect(screen.getByRole('alert').textContent).toBe('Save or cancel your changes first.');
    // The Joined status says so under the status buttons, where a phone can see it.
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Joined' }));
    expect(screen.queryByTestId('ask-join')).toBeNull();
    const said = screen.getAllByRole('alert');
    expect(said).toHaveLength(2);
    expect(said[0].compareDocumentPosition(screen.getByLabelText('Name')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(said[0].textContent).toBe('Save or cancel your changes first.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 20));
    expect(orgService.joinLead).not.toHaveBeenCalled();
  });

  it('Close with a status picked and not saved asks first; Keep editing keeps it (H2)', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    const closed = vi.fn();
    render(sheet(TOM, { onClose: closed }));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Lost' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(closed).not.toHaveBeenCalled();
    expect(screen.getByText('Your changes to Tom Reid are not saved.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Lost' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(orgService.updateLead).not.toHaveBeenCalled();
  });

  it('Go to Members with notes not saved asks first too (H2)', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: { ...tom, status: 'joined', entryId: OWN, onList: true } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Call on Friday' } });
    fireEvent.click(screen.getByRole('link', { name: 'Go to Members' }));
    expect(screen.getByText('Your changes to Tom Reid are not saved.')).toBeTruthy();
  });

  it('Close on Add lead with something typed asks first', async () => {
    const closed = vi.fn();
    render(sheet(null, { onClose: closed }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(closed).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Tom Reid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(screen.getByText('This lead is not added yet.')).toBeTruthy();
  });

  it('Close with nothing changed closes at once', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    const closed = vi.fn();
    render(sheet(TOM, { onClose: closed }));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('Save is offered only when something changed (L4)', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: tom } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Lost' }));
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(false);
  });

  it('typing the email away and back gives the tick back (L1)', async () => {
    orgService.getLead.mockResolvedValue({ data: { lead: { ...tom, mayEmail: true } } });
    render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    const tick = screen.getByRole('checkbox', { name: 'Happy to hear from us by email' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tom@example.co' } });
    expect(tick.getAttribute('aria-checked')).toBe('false');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tom@example.com' } });
    expect(tick.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('a late Save answer for a lead opened earlier is never shown under another (T1)', async () => {
    const late = deferred();
    orgService.getLead.mockImplementation((_gym, id) => answer({ lead: id === TOM ? tom : arjun }));
    orgService.updateLead.mockReturnValue(late.promise);
    const { rerender } = render(sheet(TOM));
    await screen.findByRole('heading', { name: 'Tom Reid' });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Tom Reid-Hall' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    rerender(sheet(ARJUN));
    await screen.findByRole('heading', { name: 'Arjun Shah' });
    late.resolve({ data: { lead: { ...tom, fullName: 'Tom Reid-Hall' } } });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/Tom Reid/)).toBeNull();
    expect(screen.getByLabelText('Name').value).toBe('Arjun Shah');
  });
});

describe('the follow-up emails (20c-ii): the gym sends them, the app reminds', () => {
  const GYM_INFO = { name: 'Iron House', city: 'Leeds', postalAddress: '12 Kirkgate, Leeds' };
  const dueTom = lead(TOM, 'Tom Reid', { mayEmail: true, followUp: { sent: 0, dueOn: '2026-09-27', dueNow: true, overdue: false, lastSentAt: null } });
  const open = (l, props = {}) => {
    orgService.getLead.mockResolvedValue({ data: { lead: l } });
    render(sheet(l.id, { gym: GYM_INFO, ...props }));
    return screen.findByRole('heading', { name: l.fullName });
  };

  it('the worst thing: a lead who never said yes, or who is no longer New, gets nothing to send', async () => {
    const cases = [
      lead(TOM, 'Tom Reid'),
      lead(TOM, 'Tom Reid', { status: 'lost', mayEmail: true }),
      lead(TOM, 'Tom Reid', { status: 'contacted', mayEmail: true, followUp: { sent: 1, dueOn: null, dueNow: false, overdue: false, lastSentAt: '2026-09-20T10:00:00.000Z' } }),
      lead(TOM, 'Tom Reid', { status: 'joined', mayEmail: true, onList: true, entryId: OWN }),
      // Even when an answer says one is due, a lead who is not New is offered nothing.
      lead(TOM, 'Tom Reid', { status: 'lost', mayEmail: true, followUp: { sent: 0, dueOn: '2026-09-27', dueNow: true, overdue: false, lastSentAt: null } }),
    ];
    for (const l of cases) {
      await open(l);
      expect(screen.queryByRole('link', { name: 'Email Tom' }), l.status).toBeNull();
      expect(screen.queryByRole('button', { name: /^Mark email/ }), l.status).toBeNull();
      cleanup();
    }
  });

  it("a due lead's Email opens the gym's own email to the SAVED address, even while another is typed", async () => {
    await open(dueTom);
    expect(screen.getByText('Email 1 of 3 is due today')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'someone.else@example.com' } });
    const link = screen.getByRole('link', { name: 'Email Tom' });
    const url = new URL(link.getAttribute('href'));
    expect(url.protocol).toBe('mailto:');
    expect(decodeURIComponent(url.pathname)).toBe('tom@example.com');
    expect(url.searchParams.get('subject')).toBe('Thank you for your interest in Iron House');
    expect(url.searchParams.get('body')).toContain('Hi Tom,');
  });

  it('Mark as sent sends that step for that lead, shows the next, and keeps what was typed', async () => {
    orgService.markFollowUpSent.mockResolvedValue({
      data: { lead: { ...dueTom, followUp: { sent: 1, dueOn: '2026-09-30', dueNow: false, overdue: false, lastSentAt: new Date().toISOString() } } },
    });
    await open(dueTom);
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '07700 900456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark email 1 as sent' }));
    await waitFor(() => expect(orgService.markFollowUpSent).toHaveBeenCalledWith(GYM, TOM, 1, 'tom@example.com'));
    await screen.findByText('Email 2 of 3 is due Wed 30 Sept');
    expect(screen.getByText('1 of 3 sent, the last today.')).toBeTruthy();
    // Before its day the second is only announced: nothing to email or mark yet.
    expect(screen.queryByRole('button', { name: 'Mark email 2 as sent' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Email Tom' })).toBeNull();
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toContain('Email 1 marked as sent.');
    expect(screen.getByLabelText('Phone').value).toBe('07700 900456');
    expect(orgService.updateLead).not.toHaveBeenCalled();
  });

  it("the server's refusal is shown in its words", async () => {
    orgService.markFollowUpSent.mockRejectedValue(
      Object.assign(new Error('409'), {
        response: { status: 409, data: { error: 'follow_up_not_due', message: "This lead isn't waiting for that follow-up email." } },
      }),
    );
    await open(dueTom);
    fireEvent.click(screen.getByRole('button', { name: 'Mark email 1 as sent' }));
    expect((await screen.findByRole('alert')).textContent).toContain("This lead isn't waiting for that follow-up email.");
  });

  it('a lapsed gym sees what is due and can neither open the email nor mark it', async () => {
    await open(dueTom, { readOnly: true });
    expect(screen.queryByRole('link', { name: 'Email Tom' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Email Tom' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Mark email 1 as sent' }).disabled).toBe(true);
  });

  it('where replies go has a button to that box in Settings, for whoever may change it (23d)', async () => {
    const sentForYou = { ...dueTom, followUp: { ...dueTom.followUp, by: 'app', notSent: null, optedOutAt: null } };
    await open(sentForYou, { gym: { ...GYM_INFO, slug: 'iron-house', privileges: ['org.manage', 'members.confirm'] } });
    expect(screen.getByText('Sent for you from 8 in the morning, by your clock. Replies go to your reply address.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Change reply address' });
    expect(link.getAttribute('href')).toBe('/console/iron-house/settings#follow-up-emails');
    expect(link.getAttribute('target')).toBeNull();
    // With something typed on the lead and not saved, the press asks before it leaves.
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Call back on Friday' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change reply address' }));
    expect(screen.getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/iron-house/settings#follow-up-emails');
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.getByLabelText('Notes').value).toBe('Call back on Friday');
    cleanup();
    // Staff who work the leads and cannot change the gym's details get the words alone.
    await open(sentForYou, { gym: { ...GYM_INFO, slug: 'iron-house', privileges: ['members.confirm', 'members.manage'] } });
    expect(screen.getByText(SENT_FOR_YOU_NOTE)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Change reply address/ })).toBeNull();
  });

  it('with "Send them for me" on, the panel says the app sends it and offers nothing to email or mark (20c-v)', async () => {
    await open({ ...dueTom, followUp: { ...dueTom.followUp, by: 'app', notSent: null, optedOutAt: null } });
    expect(screen.getByText('Email 1 of 3 will be sent for you today')).toBeTruthy();
    expect(screen.getByText(SENT_FOR_YOU_NOTE)).toBeTruthy();
    // No gym on this sheet says who the reader is: nobody is sent to Settings on a guess.
    expect(screen.queryByRole('link', { name: /^Change reply address/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Email Tom' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Email Tom' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Mark email/ })).toBeNull();
  });

  it('when the app could not send it, the buttons come back with the reason', async () => {
    await open({ ...dueTom, followUp: { ...dueTom.followUp, by: 'you', notSent: 'bounced', optedOutAt: null } });
    expect(screen.getByText('Emails to this address bounce. Check the address with them.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Email Tom' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark email 1 as sent' })).toBeTruthy();
  });
});
