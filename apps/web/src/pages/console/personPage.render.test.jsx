// A member's page as a page of its own (V2a, spec Part 3 §17.11): the strip under the name reads
// the answer the Memberships box drew, never anybody else's, and its button opens that box's own
// form; inside the console it takes the page's place, with the way back named after the page it
// was opened from, and the browser's Back closes it.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { giveHeldMembership, heldMembershipView, memberListEntryDetailSchema, memberListViewSchema } from '@app/shared';
import { heldAnswer } from './billingFixture';
import { billingFor } from './billingFixture';
import { PageOverContext, usePageOverShell } from '../../components/console/pageOver';

/** What the Memberships box was last given, and the answer it hands the page. */
const drawn = { props: null, answer: null };
vi.mock('./MemberMemberships', () => ({
  default: (props) => {
    drawn.props = props;
    const { onHeld, entryId } = props;
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => {
      onHeld?.(drawn.answer === null ? null : { entryId, ...drawn.answer });
    }, [onHeld, entryId]);
    return <section data-testid="held-memberships">Memberships</section>;
  },
}));
vi.mock('./MemberNotes', () => ({
  default: ({ onTyping }) => (
    <section data-testid="member-notes">
      <textarea aria-label="A note" onChange={(e) => onTyping?.(e.target.value !== '')} />
    </section>
  ),
}));
vi.mock('./MemberPayer', () => ({
  default: ({ onChanged }) => (
    <section data-testid="who-pays">
      Payer
      <button type="button" onClick={onChanged}>
        Payer saved
      </button>
    </section>
  ),
}));
vi.mock('./MemberCard', () => ({ default: () => <section data-testid="card-on-file">Card on file</section> }));
vi.mock('./MemberPurchases', () => ({ default: () => <section data-testid="purchases">Purchases</section> }));

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getMemberListEntry: vi.fn(),
      inviteMemberListEntry: vi.fn(),
      changeMemberListEntry: vi.fn(),
      getDeskWaiver: vi.fn(() => new Promise(() => undefined)),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const MemberListPerson = (await import('./MemberListPerson')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BEN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TODAY = '2026-10-20';
const WORDS = { people: 'members', person: 'member', peopleCap: 'Members', personCap: 'Member', it: 'gym' };
const LIST = memberListViewSchema.parse({
  hasList: true,
  version: 3,
  lastConfirmedAt: '2026-09-20T10:00:00.000Z',
  counts: { entries: 2, inApp: 0, canBeInvited: 2, noEmail: 0, former: 0 },
  statuses: [],
  membershipTypes: [],
  paymentStatuses: [],
  fields: [],
  appWords: [],
});
const GOLD = { id: '22222222-2222-4222-8222-000000000001', name: 'Gold Monthly', kind: 'recurring', priceMinor: 4999, currency: 'GBP', termCount: 1, termUnit: 'month', packClasses: null, packDays: null, taxes: [] };
// The owner, who records payments and gives memberships.
const GYM_ROW = { id: GYM, slug: 'iron-house', name: 'Iron House', timezone: 'Europe/London', staffRole: 'owner', privileges: null };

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
    inApp: true,
    invitation: null,
    app: { word: 'in_app', tone: 'green', at: null, line: null, lineTone: 'plain' },
    extra: [],
    handEdited: [],
    members: [],
    ...over,
  });
}

function held(n, startsOn, paid) {
  const made = giveHeldMembership(GOLD, startsOn, paid, startsOn);
  if (!made.ok) throw new Error(made.reason);
  const m = made.membership;
  return {
    id: `44444444-4444-4444-8444-00000000000${String(n)}`,
    typeId: GOLD.id,
    typeName: GOLD.name,
    kind: GOLD.kind,
    priceMinor: GOLD.priceMinor,
    currency: GOLD.currency,
    termCount: GOLD.termCount,
    termUnit: GOLD.termUnit,
    packClasses: null,
    packDays: null,
    startsOn,
    frozenOn: m.frozenOn,
    classesLeft: m.classesLeft,
    fromList: false,
    notCharged: false,
    refundedInFull: false,
    discount: null,
    taxes: [],
    view: heldMembershipView(m, TODAY),
    billing: billingFor(n, made.membership, m, GOLD.priceMinor, TODAY),
  };
}
const answer = (memberships) =>
  heldAnswer({ today: TODAY, past: false, memberships, earlierNotShown: 0, types: [GOLD], listed: null, canBill: true, discounts: [], taxIncluded: false });

const draw = (entryId = ADA, over = null) => {
  const page = (
    <MemberListPerson gymId={GYM} gym={GYM_ROW} entryId={entryId} list={LIST} words={WORDS} readOnly={false} canRemove onClose={onClose} onChanged={() => undefined} />
  );
  return render(<MemoryRouter>{over === null ? page : <PageOverContext.Provider value={over}>{page}</PageOverContext.Provider>}</MemoryRouter>);
};
const strip = () => screen.findByTestId('next-step');
let onClose;

beforeEach(() => {
  vi.clearAllMocks();
  onClose = vi.fn();
  drawn.props = null;
  drawn.answer = null;
  orgService.getMemberListEntry.mockImplementation((_g, id) => Promise.resolve({ data: { entry: id === ADA ? person(ADA, 'Ada Lovelace') : person(BEN, 'Ben Okafor') } }));
});
afterEach(cleanup);

describe('the strip under the name', () => {
  it('says what is due from the answer Memberships drew, and its Record payment opens that bill in Memberships', async () => {
    drawn.answer = answer([held(1, '2026-10-04', false)]);
    draw();
    const s = within(await strip());
    expect(s.getByText(/^£49\.99 (due|overdue)$/)).toBeTruthy();
    expect(s.getByText(/Gold Monthly/)).toBeTruthy();
    fireEvent.click(s.getByRole('button', { name: 'Record payment' }));
    expect(drawn.props.stripAsk).toEqual({ what: 'pay', membershipId: '44444444-4444-4444-8444-000000000001', feeBillId: null, n: 1 });
    // A second press is a new press: the box opens again if it was closed meanwhile.
    fireEvent.click(s.getByRole('button', { name: 'Record payment' }));
    expect(drawn.props.stripAsk.n).toBe(2);
  });

  it("the page's one orange button is the strip's; Edit and More beside the name are plain", async () => {
    drawn.answer = answer([held(1, '2026-10-04', false)]);
    draw();
    await strip();
    const orange = screen.getAllByRole('button').filter((b) => b.classList.contains('c-btn-p'));
    expect(orange.map((b) => b.textContent)).toEqual(['Record payment']);
    expect(within(screen.getByTestId('next-step')).getByRole('button', { name: 'Record payment' })).toBe(orange[0]);
  });

  it('draws nothing until Memberships has an answer, never "Nothing due" before it knows', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
    expect(screen.queryByTestId('next-step')).toBeNull();
  });

  it("draws nothing from an answer about somebody else", async () => {
    draw();
    await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
    act(() => drawn.props.onHeld({ entryId: BEN, ...answer([held(1, '2026-10-04', false)]) }));
    expect(screen.queryByTestId('next-step')).toBeNull();
  });

  it('paid up and in the app: Nothing due, with no button', async () => {
    drawn.answer = answer([held(1, '2026-10-04', true)]);
    draw();
    const s = await strip();
    expect(s.textContent).toBe('Nothing due');
    expect(within(s).queryByRole('button')).toBeNull();
  });

  it('no membership: Add membership opens the Add form in Memberships', async () => {
    drawn.answer = answer([]);
    draw();
    fireEvent.click(within(await strip()).getByRole('button', { name: 'Add membership' }));
    expect(drawn.props.stripAsk).toEqual({ what: 'add', n: 1 });
  });

  it('not in the app: Invite to app asks first, as the button beside the name does', async () => {
    orgService.getMemberListEntry.mockResolvedValue({ data: { entry: person(ADA, 'Ada Lovelace', { inApp: false, app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Not invited yet', lineTone: 'plain' } }) } });
    drawn.answer = answer([held(1, '2026-10-04', true)]);
    draw();
    const s = within(await strip());
    expect(s.getByText('Not in the app')).toBeTruthy();
    fireEvent.click(s.getByRole('button', { name: 'Invite to app' }));
    expect(await screen.findByTestId('confirm-invite')).toBeTruthy();
    expect(orgService.inviteMemberListEntry).not.toHaveBeenCalled();
  });
});

describe('the page', () => {
  it('who they are, what they have and who pays each hold their own boxes', async () => {
    drawn.answer = answer([held(1, '2026-10-04', true)]);
    draw();
    await strip();
    expect(within(screen.getByTestId('person-who')).getByRole('heading', { name: 'Contact details' })).toBeTruthy();
    expect(within(screen.getByTestId('person-who')).getByTestId('member-notes')).toBeTruthy();
    expect(within(screen.getByTestId('person-have')).getByTestId('held-memberships')).toBeTruthy();
    expect(within(screen.getByTestId('person-have')).getByTestId('purchases')).toBeTruthy();
    expect(within(screen.getByTestId('person-pays')).getByTestId('who-pays')).toBeTruthy();
    expect(within(screen.getByTestId('person-pays')).getByTestId('card-on-file')).toBeTruthy();
  });

  it('a phone number and an email address are drawn to be read, and are still the text that is kept', async () => {
    orgService.getMemberListEntry.mockResolvedValue({ data: { entry: person(ADA, 'Ada Lovelace', { phone: '+919812345678' }) } });
    drawn.answer = answer([]);
    draw();
    await strip();
    const details = screen.getByRole('heading', { name: 'Contact details' }).closest('section');
    // The text is the number as it is kept; that it stays on one line when copied is the style's (consoleCss.test.js).
    expect([...details.querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual(['ada@members.example', '+919812345678']);
    expect([...details.querySelectorAll('.c-phone > span')].map((s) => s.textContent)).toEqual(['+91', '98123', '45678']);
    expect(details.querySelectorAll('wbr')).toHaveLength(2);
  });

  it('Memberships reads again after a payer or the person’s details are saved: both change where they may sign', async () => {
    drawn.answer = answer([]);
    draw();
    await strip();
    const first = drawn.props.readAgain;
    fireEvent.click(screen.getByRole('button', { name: 'Payer saved' }));
    expect(drawn.props.readAgain).not.toBe(first);
    const second = drawn.props.readAgain;
    orgService.changeMemberListEntry.mockResolvedValue({ data: { outcome: 'changed', entry: person(ADA, 'Ada Byron') } });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Ada Byron' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('heading', { name: 'Ada Byron', level: 1 });
    expect(drawn.props.readAgain).not.toBe(second);
  });

  it('gives Memberships the place under the strip, where its Record payment opens', async () => {
    drawn.answer = answer([held(1, '2026-10-04', false)]);
    draw();
    const s = await strip();
    expect(drawn.props.paySlot).toBe(screen.getByTestId('strip-box'));
    expect(s.nextElementSibling).toBe(drawn.props.paySlot);
  });

});

describe('in the console', () => {
  /** The shell's own part (`usePageOverShell`, as `ConsoleLayout` uses it), with the page under it. */
  function Shell({ entryId = ADA, close = onClose, lockFirst = false, opener = false }) {
    const { setSlot, hidden, closeOver, pageOver } = usePageOverShell('Members & staff');
    const [showing, setShowing] = useState(!opener);
    // A box under the page that locked the window's scrolling, as Invite to app does.
    useEffect(() => {
      if (!lockFirst) return undefined;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }, [lockFirst]);
    return (
      <PageOverContext.Provider value={pageOver}>
        <button type="button" onClick={() => { said.closed = closeOver(); }}>
          The menu's line
        </button>
        <div ref={setSlot} data-testid="slot" />
        <div data-testid="under" style={{ display: hidden ? 'none' : 'contents' }}>
          {opener ? (
            <button type="button" onClick={() => setShowing(true)}>
              Open Ada
            </button>
          ) : null}
          {showing && pageOver.slot !== null ? (
            <MemberListPerson key={entryId} gymId={GYM} gym={GYM_ROW} entryId={entryId} list={LIST} words={WORDS} readOnly={false} canRemove onClose={() => { close(); setShowing(false); }} onChanged={() => undefined} />
          ) : null}
        </div>
      </PageOverContext.Provider>
    );
  }
  /** What `closeOver` answered: whether there was a page to close. */
  const said = { closed: null };
  const drawShell = (props = {}) => render(<MemoryRouter><Shell {...props} /></MemoryRouter>);
  const settle = () => act(() => new Promise((r) => setTimeout(r, 5)));

  beforeEach(() => {
    window.history.replaceState({ idx: 0 }, '');
    document.body.style.overflow = '';
  });

  it("drawn in the page's place, the page under it hidden, the way back named after that page", async () => {
    drawShell();
    const page = await screen.findByTestId('member-person');
    expect(within(screen.getByTestId('slot')).getByTestId('member-person')).toBe(page);
    expect(screen.getByTestId('under').style.display).toBe('none');
    expect(page.getAttribute('role')).toBe('region');
    expect(page.getAttribute('aria-modal')).toBeNull();
    expect(within(page).queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.click(within(page).getByRole('button', { name: 'Members & staff' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('under').style.display).toBe('contents');
  });

  it("the menu's line of the page under it closes it, as its own way back does (33f-ii)", async () => {
    drawShell();
    await screen.findByTestId('member-person');
    fireEvent.click(screen.getByRole('button', { name: "The menu's line" }));
    expect([said.closed, onClose.mock.calls.length]).toEqual([true, 1]);
    expect(screen.getByTestId('under').style.display).toBe('contents');
    // Nothing open any more: the press is the menu's own again.
    fireEvent.click(screen.getByRole('button', { name: "The menu's line" }));
    expect([said.closed, onClose.mock.calls.length]).toEqual([false, 1]);
  });

  it("the menu's line asks first while something typed in Edit is not saved, and goes to the list once told to (33f-ii)", async () => {
    drawShell();
    const page = await screen.findByTestId('member-person');
    await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
    fireEvent.click(within(page).getAllByRole('button', { name: /^Edit/ })[0]);
    const form = await screen.findByTestId('person-form-panel');
    const name = within(form).getByLabelText(/^(Full name|Name)/);
    fireEvent.change(name, { target: { value: 'Ada Byron' } });
    fireEvent.click(screen.getByRole('button', { name: "The menu's line" }));
    const asked = within(within(form).getByRole('group', { name: 'Close without saving?' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(name.value).toBe('Ada Byron');
    fireEvent.click(asked.getByRole('button', { name: 'Close without saving' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('a note typed and not saved is asked about first, whichever way the page is left (33f-ii)', () => {
    const type = async (value = 'Prefers mornings') => fireEvent.change(await screen.findByLabelText('A note'), { target: { value } });
    const box = () => within(screen.getByRole('alertdialog', { name: "Leave Ada Lovelace's page?" }));
    const ways = [
      ["the menu's line", () => fireEvent.click(screen.getByRole('button', { name: "The menu's line" }))],
      ['its own way back', () => fireEvent.click(screen.getByTestId('person-back'))],
      ["the browser's Back", () => act(() => {
        window.history.replaceState({ idx: 0 }, '');
        window.dispatchEvent(new PopStateEvent('popstate'));
      })],
    ];
    it.each(ways)('%s', async (_way, leave) => {
      drawShell();
      await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
      await type();
      leave();
      expect(box().getByText("The note you typed isn't saved. If you leave now, it will be lost.")).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
      fireEvent.click(box().getByRole('button', { name: 'Stay here' }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.getByLabelText('A note').value).toBe('Prefers mornings');
      leave();
      fireEvent.click(box().getByRole('button', { name: 'Leave without saving' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it.each(ways)('%s asks nothing once it is saved or cleared', async (_way, leave) => {
      drawShell();
      await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
      await type();
      await type('');
      leave();
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('a link to another page', async () => {
      render(
        <MemoryRouter initialEntries={['/members']}>
          <Link to="/leads">Leads</Link>
          <Routes>
            <Route path="/members" element={<Shell />} />
            <Route path="/leads" element={<p>The Leads page</p>} />
          </Routes>
        </MemoryRouter>,
      );
      await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
      await type();
      fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
      expect(screen.queryByText('The Leads page')).toBeNull();
      fireEvent.click(box().getByRole('button', { name: 'Leave without saving' }));
      expect(await screen.findByText('The Leads page')).toBeTruthy();
    });

    // Members itself opens other things by its own address: somebody found in the search or named as the payer, Add member, a tab.
    it.each(['/members?person=' + BEN, '/members?open=add', '/members?view=staff', '/members?search=ben'])('a link to this same page that leaves the person: %s', async (to) => {
      const At = () => <p data-testid="at">{useLocation().search}</p>;
      render(
        <MemoryRouter initialEntries={['/members']}>
          <Link to={to}>Ben Okafor</Link>
          <Link to="/members">Members</Link>
          <Link to="/members#notes">Notes</Link>
          <At />
          <Shell />
        </MemoryRouter>,
      );
      await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
      await type();
      // The page's own address, or a place on it, loses nothing.
      fireEvent.click(screen.getByRole('link', { name: 'Members' }));
      fireEvent.click(screen.getByRole('link', { name: 'Notes' }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      fireEvent.click(screen.getByRole('link', { name: 'Ben Okafor' }));
      expect(screen.getByTestId('at').textContent).toBe('');
      fireEvent.click(box().getByRole('button', { name: 'Stay here' }));
      expect(screen.getByLabelText('A note').value).toBe('Prefers mornings');
      fireEvent.click(screen.getByRole('link', { name: 'Ben Okafor' }));
      fireEvent.click(box().getByRole('button', { name: 'Leave without saving' }));
      await waitFor(() => expect(screen.getByTestId('at').textContent).toBe(to.slice('/members'.length)));
    });

    it('Open that profile, where a change typed in Edit belongs to somebody else', async () => {
      orgService.changeMemberListEntry.mockRejectedValue({ response: { status: 409, data: { error: 'already_on_list', message: 'This person is already on your list.', entryId: BEN } } });
      drawShell();
      await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
      await type();
      fireEvent.click(within(screen.getByTestId('member-person')).getAllByRole('button', { name: /^Edit/ })[0]);
      const form = within(await screen.findByTestId('person-form-panel'));
      fireEvent.change(form.getByLabelText('Email'), { target: { value: 'ben@members.example' } });
      fireEvent.click(form.getByRole('button', { name: 'Save' }));
      fireEvent.click(await form.findByRole('button', { name: 'Open that profile' }));
      fireEvent.click(form.getByRole('button', { name: 'Close without saving' }));
      // The change was given up; the note was not.
      expect(box().getByText("The note you typed isn't saved. If you leave now, it will be lost.")).toBeTruthy();
      expect(orgService.getMemberListEntry).not.toHaveBeenCalledWith(GYM, BEN);
      expect(screen.getByLabelText('A note').value).toBe('Prefers mornings');
      fireEvent.click(box().getByRole('button', { name: 'Leave without saving' }));
      expect(await screen.findByRole('heading', { name: 'Ben Okafor', level: 1 })).toBeTruthy();
    });
  });

  it("the browser's Back closes it", async () => {
    drawShell();
    await screen.findByTestId('member-person');
    expect(typeof window.history.state?.personPage).toBe('string');
    act(() => {
      window.history.replaceState({ idx: 0 }, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closed by its way back, its step of the history is taken back', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    drawShell();
    const page = await screen.findByTestId('member-person');
    fireEvent.click(within(page).getByRole('button', { name: 'Members & staff' }));
    await settle();
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });

  it("another person's page opened straight after takes over the same step, never a second one", async () => {
    const push = vi.spyOn(window.history, 'pushState');
    const view = drawShell();
    await screen.findByRole('heading', { name: 'Ada Lovelace', level: 1 });
    view.rerender(<MemoryRouter><Shell entryId={BEN} /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Ben Okafor', level: 1 });
    await settle();
    expect(push.mock.calls.filter(([state]) => typeof state?.personPage === 'string')).toHaveLength(1);
    expect(typeof window.history.state?.personPage).toBe('string');
    push.mockRestore();
  });

  it('the window scrolls while it is open, though a box under it locked scrolling; the lock is back once it closes', async () => {
    drawShell({ lockFirst: true });
    const page = await screen.findByTestId('member-person');
    expect(document.body.style.overflow).toBe('');
    fireEvent.click(within(page).getByRole('button', { name: 'Members & staff' }));
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('a step left by a page that closed by a link is gone past, the way the person was going', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    const forward = vi.spyOn(window.history, 'forward').mockImplementation(() => undefined);
    window.history.replaceState({ idx: 1 }, '');
    drawShell({ opener: true });
    await screen.findByRole('button', { name: 'Open Ada' });
    // Back from the new page (1) onto the old step (0): on to the page under it.
    act(() => {
      window.history.replaceState({ idx: 0, personPage: 'person:old' }, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(back).toHaveBeenCalledTimes(1);
    // Forward from the page under it (0) onto the old step (0): on to the new page.
    act(() => {
      window.history.replaceState({ idx: 0 }, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    act(() => {
      window.history.replaceState({ idx: 0, personPage: 'person:old' }, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(forward).toHaveBeenCalledTimes(1);
    back.mockRestore();
    forward.mockRestore();
  });

  it('closed, the focus is back on what opened it', async () => {
    drawShell({ opener: true });
    const open = await screen.findByRole('button', { name: 'Open Ada' });
    open.focus();
    fireEvent.click(open);
    const page = await screen.findByTestId('member-person');
    fireEvent.click(within(page).getByRole('button', { name: 'Members & staff' }));
    await settle();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open Ada' }));
  });
});
