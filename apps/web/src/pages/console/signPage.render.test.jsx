// A member handed the screen to sign (33e; spec Part 3 §17.15). THE WORST THING this could do: they
// read what staff wrote about them, or who else is on the list. So from the press of Sign waiver or
// Sign agreement until staff press Done, only the paper can be seen, read out or reached by the keys.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import postcss from 'postcss';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { memberListEntryDetailSchema, memberListViewSchema } from '@app/shared';
import { PageOverContext, usePageOverShell } from '../../components/console/pageOver';

vi.mock('./MemberMemberships', () => ({ default: () => <section>Memberships</section> }));
vi.mock('./MemberPayer', () => ({ default: () => null }));
vi.mock('./MemberCard', () => ({ default: () => null }));
vi.mock('./MemberPurchases', () => ({ default: () => null }));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getMemberListEntry: vi.fn(),
      getMemberNotes: vi.fn(),
      getDeskWaiver: vi.fn(),
      signAtDesk: vi.fn(),
      getMembershipAgreement: vi.fn(),
      signMembershipAgreement: vi.fn(),
      sendAgreementLink: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const MemberListPerson = (await import('./MemberListPerson')).default;
const MembershipAgreement = (await import('./MembershipAgreement')).default;
const { leaveAtOnce } = await import('../../components/console/signing');

const GYM = '11111111-1111-4111-8111-111111111111';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOTE = 'Rude to Priya twice. Watch the locker key.';
const WORDS = { people: 'members', person: 'member', peopleCap: 'Members', personCap: 'Member', it: 'gym' };
const LIST = memberListViewSchema.parse({
  hasList: true,
  version: 1,
  lastConfirmedAt: '2026-09-20T10:00:00.000Z',
  counts: { entries: 1, inApp: 0, canBeInvited: 1, noEmail: 0, former: 0 },
  statuses: [],
  membershipTypes: [],
  paymentStatuses: [],
  fields: [],
  appWords: [],
});
const GYM_ROW = { id: GYM, slug: 'iron-house', name: 'Iron House', timezone: 'Europe/London', staffRole: 'owner', privileges: null };
const PERSON = memberListEntryDetailSchema.parse({
  entryId: ADA,
  fullName: 'Ada Lovelace',
  email: 'ada@members.example',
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
  extra: [],
  handEdited: [],
  members: [],
  waiverInUse: true,
});
const WAIVER = { gymName: 'Iron House', personName: 'Ada Lovelace', timezone: 'Europe/London', waiver: { id: '99999999-9999-4999-8999-999999999999', version: 2, text: 'I take part at my own risk.' }, minor: false, signed: null };
const SIGNED = { name: 'Ada Lovelace', signer: 'person', at: '2026-10-14T09:00:00.000Z', by: 'Sam' };

// The stylesheet's own rules for this page: jsdom applies no stylesheet, and the hiding is one.
const RULES = [];
postcss.parse(readFileSync(resolve(cwd(), 'src/components/console/console.css'), 'utf8')).walkRules((rule) => {
  if (rule.selector.includes('data-signing')) RULES.push(rule.toString());
});

/** The console round a person's page: its menu, the Members list under it, and the page over the list. */
function Shell({ children = null }) {
  const { setSlot, hidden, pageOver } = usePageOverShell('Members & staff');
  const [person, setPerson] = useState(ADA);
  return (
    <div className="c-console">
      <nav aria-label="Console">Payments</nav>
      <main>
        <PageOverContext.Provider value={pageOver}>
          <div hidden={hidden}>Bea Hart owes $50.00</div>
          {children ??
            (person === null ? null : (
              <MemberListPerson gymId={GYM} gym={GYM_ROW} entryId={person} list={LIST} words={WORDS} readOnly={false} canRemove onClose={() => setPerson(null)} onChanged={() => undefined} />
            ))}
        </PageOverContext.Provider>
        <div ref={setSlot} />
      </main>
    </div>
  );
}

/** Whether words on the page can be read: nothing round them hides them. */
const canRead = (words) => screen.queryAllByText(words, { ignore: 'style, script' }).some((el) => getComputedStyle(el).visibility !== 'hidden' && el.closest('[hidden]') === null);
const staffOnly = () => ({ note: canRead(NOTE), menu: screen.queryByRole('navigation', { name: 'Console' }) !== null, list: canRead('Bea Hart owes $50.00') });
const NOTHING = { note: false, menu: false, list: false };
const PAGE = { note: true, menu: true, list: false };

let style;
beforeEach(() => {
  vi.clearAllMocks();
  style = document.createElement('style');
  style.textContent = RULES.join('\n');
  document.head.append(style);
  orgService.getMemberListEntry.mockResolvedValue({ data: { entry: PERSON } });
  orgService.getMemberNotes.mockResolvedValue({ data: { tags: [], gymTags: [], notes: [{ id: '77777777-7777-4777-8777-777777777777', body: NOTE, authorName: 'Sam', createdAt: '2026-10-01T10:00:00.000Z' }], notesTotal: 1 } });
  orgService.getDeskWaiver.mockResolvedValue({ data: WAIVER });
  orgService.signAtDesk.mockResolvedValue({ data: { signed: SIGNED } });
});
afterEach(() => {
  cleanup();
  style.remove();
});

const openWaiver = async () => {
  render(
    <MemoryRouter>
      <Shell />
    </MemoryRouter>,
  );
  await screen.findByText(NOTE);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign waiver' }));
  await screen.findByText('I take part at my own risk.');
};
const fillIn = () => {
  fireEvent.change(screen.getByLabelText('Your full name'), { target: { value: 'Ada Lovelace' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'I have read this waiver and I agree to it.' }));
};

describe('the waiver, on a screen handed to the member', () => {
  it('nothing staff wrote, no menu and nobody else can be read while it is signed; Cancel brings the page back', async () => {
    await openWaiver();
    expect(staffOnly()).toEqual(NOTHING);
    expect(canRead('I take part at my own risk.')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(staffOnly()).toEqual(PAGE);
  });

  it('nothing is shown while the waiver is still being read from the server', async () => {
    orgService.getDeskWaiver.mockReturnValue(new Promise(() => undefined));
    render(
      <MemoryRouter>
        <Shell />
      </MemoryRouter>,
    );
    await screen.findByText(NOTE);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign waiver' }));
    expect(screen.getByText('Loading your waiver…')).toBeTruthy();
    expect(staffOnly()).toEqual(NOTHING);
  });

  it('signed, the screen still shows them nothing until Done is pressed', async () => {
    await openWaiver();
    fillIn();
    fireEvent.click(screen.getByRole('button', { name: 'Sign' }));
    const done = await screen.findByRole('button', { name: 'Done' });
    expect(orgService.signAtDesk).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Please hand this screen back.')).toBeTruthy();
    expect(staffOnly()).toEqual(NOTHING);
    fireEvent.click(done);
    expect(staffOnly()).toEqual(PAGE);
    expect(canRead("Signed. Ada Lovelace's waiver is kept with their record.")).toBe(true);
  });

  it("Escape and the browser's Back leave the paper open, with what was typed", async () => {
    await openWaiver();
    fillIn();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(staffOnly()).toEqual(NOTHING);
    act(() => {
      window.history.replaceState({}, '');
      window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    });
    expect(staffOnly()).toEqual(NOTHING);
    expect(screen.getByLabelText('Your full name').value).toBe('Ada Lovelace');
  });

  // Chrome's second Back, with nothing pressed since the first, leaves the whole app: only the browser's own question
  // stops it (walked with Chrome's real Back; a page cannot make one up).
  it('the browser asks before the app is left, from the press until Done, and never once the page is back', async () => {
    const leaving = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented ? 'asks' : 'leaves';
    };
    expect(leaving()).toBe('leaves');
    await openWaiver();
    expect(leaving()).toBe('asks');
    fillIn();
    fireEvent.click(screen.getByRole('button', { name: 'Sign' }));
    const done = await screen.findByRole('button', { name: 'Done' });
    expect(leaving()).toBe('asks');
    fireEvent.click(done);
    expect(leaving()).toBe('leaves');
  });

  it('a sign-in that has ended leaves without asking: nothing holds a signed-out screen open', async () => {
    await openWaiver();
    leaveAtOnce();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('signed, the keys go to the waiver’s own line, as the button that opened it is gone', async () => {
    render(
      <MemoryRouter>
        <Shell />
      </MemoryRouter>,
    );
    // A real press gives the button the keys first; a made-up one does not.
    const opener = await screen.findByRole('button', { name: 'Sign waiver' });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByText('I take part at my own risk.');
    fillIn();
    fireEvent.click(screen.getByRole('button', { name: 'Sign' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('button', { name: 'Sign waiver' })).toBeNull();
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Waiver'));
  });

  it('"Still there?" on a shared computer takes the keys while a member signs', async () => {
    await openWaiver();
    const pressed = vi.fn();
    render(
      <div className="c-lock" onKeyDown={(e) => pressed(e.key)}>
        <button type="button">Sign out</button>
        <button type="button">Stay signed in</button>
      </div>,
    );
    const stay = screen.getByRole('button', { name: 'Stay signed in' });
    stay.focus();
    // Tab is the browser's, not pulled back into the paper; Escape reaches the box.
    expect(fireEvent.keyDown(stay, { key: 'Tab', shiftKey: true })).toBe(true);
    expect(document.activeElement).toBe(stay);
    fireEvent.keyDown(stay, { key: 'Escape' });
    expect(pressed.mock.calls.map(([key]) => key)).toEqual(['Tab', 'Escape']);
  });
});

describe('the membership agreement, on a screen handed to the member', () => {
  const GOLD = { id: '33333333-3333-4333-8333-333333333333', agreement: null, view: { status: 'active' } };
  const BOX = {
    gymName: 'Iron House',
    personName: 'Ada Lovelace',
    timezone: 'Europe/London',
    minor: false,
    agreement: { id: '44444444-4444-4444-8444-444444444444', version: 2, text: 'Cancel with 30 days notice.' },
    facts: [{ label: 'Price', value: '$50.00 every month' }],
    factsKey: 'a'.repeat(64),
    signed: null,
    hasEmail: true,
  };
  const props = { gymId: GYM, entryId: ADA, inUse: true, signable: true, readOnly: false, when: () => '15 October 2026', onOpen: () => undefined, hasEmail: true };
  /** The page round it: what staff wrote, and the membership whose agreement it is. */
  function Page({ startOpen = false, justGiven = false }) {
    const [open, setOpen] = useState(startOpen);
    const [membership, setMembership] = useState(GOLD);
    return (
      <Shell>
        <p>{NOTE}</p>
        <button type="button" onClick={() => setMembership({ ...GOLD, agreement: { at: SIGNED.at } })}>
          Signed elsewhere
        </button>
        <MembershipAgreement
          {...props}
          membership={membership}
          open={open}
          justGiven={justGiven}
          onOpen={() => setOpen(true)}
          onClose={() => setOpen(false)}
          onSigned={(at) => {
            setMembership({ ...GOLD, agreement: { at } });
            setOpen(false);
          }}
        />
      </Shell>
    );
  }
  const SHOWN = { note: true, menu: true, list: true };

  it('nothing staff wrote can be read from the press until Done', async () => {
    orgService.getMembershipAgreement.mockResolvedValue({ data: BOX });
    orgService.signMembershipAgreement.mockResolvedValue({ data: { signed: SIGNED, emailed: 'sent' } });
    render(<Page />);
    expect(staffOnly()).toEqual(SHOWN);
    fireEvent.click(screen.getByRole('button', { name: 'Sign agreement' }));
    await screen.findByText('Cancel with 30 days notice.');
    expect(staffOnly()).toEqual(NOTHING);
    fireEvent.change(screen.getByLabelText('Your full name'), { target: { value: 'Ada Lovelace' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign' }));
    const done = await screen.findByRole('button', { name: 'Done' });
    expect(staffOnly()).toEqual(NOTHING);
    fireEvent.click(done);
    expect(staffOnly()).toEqual(SHOWN);
    expect(canRead('Signed. A copy was emailed to them.')).toBe(true);
  });

  it('opened by itself after Add membership: the same, with Sign later as its way out', async () => {
    orgService.getMembershipAgreement.mockResolvedValue({ data: BOX });
    render(<Page startOpen justGiven />);
    await screen.findByText('Cancel with 30 days notice.');
    expect(staffOnly()).toEqual(NOTHING);
    fireEvent.click(screen.getByRole('button', { name: 'Sign later' }));
    expect(staffOnly()).toEqual(SHOWN);
  });

  it('signed from the emailed link while the screen is in their hands: the page is not shown to them', async () => {
    orgService.getMembershipAgreement.mockResolvedValue({ data: BOX });
    render(<Page startOpen />);
    await screen.findByText('Cancel with 30 days notice.');
    fireEvent.click(screen.getByText('Signed elsewhere'));
    expect(staffOnly()).toEqual(NOTHING);
  });

  it('a link that did not send says so on the page in front of them', async () => {
    orgService.getMembershipAgreement.mockResolvedValue({ data: BOX });
    orgService.sendAgreementLink.mockRejectedValue({ response: { status: 500, data: { error: 'internal', message: "The link didn't send. Try again later." } } });
    render(<Page startOpen />);
    await screen.findByText('Cancel with 30 days notice.');
    fireEvent.click(screen.getByRole('button', { name: 'Email a link to sign' }));
    await waitFor(() => expect(canRead("The link didn't send. Try again later.")).toBe(true));
    expect(staffOnly()).toEqual(NOTHING);
  });

  it('View of a signed agreement stays on the page, for staff to read', async () => {
    orgService.getMembershipAgreement.mockResolvedValue({ data: { ...BOX, signed: { ...SIGNED, version: 2, text: BOX.agreement.text, facts: BOX.facts, emailedAt: null } } });
    render(
      <Shell>
        <p>{NOTE}</p>
        <MembershipAgreement {...props} membership={{ ...GOLD, agreement: { at: SIGNED.at } }} open justGiven={false} onClose={() => undefined} onSigned={() => undefined} />
      </Shell>,
    );
    await screen.findByText('Cancel with 30 days notice.');
    expect(staffOnly()).toEqual(SHOWN);
    expect(within(screen.getByRole('main')).getByRole('group', { name: 'The signed agreement' })).toBeTruthy();
  });
});
