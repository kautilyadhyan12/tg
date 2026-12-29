// Card on file, on a person's page (spec Part 3 §14.5; ROADMAP 18d-ii).
//
// THE WORST THING THIS BOX COULD DO: save a card on somebody other than the person whose page
// it is, or without their tick. So the first test: Save card sends this page's own record, only
// once the box is ticked, with the words the person read; and a late answer for a person opened
// earlier is never drawn.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { StrictMode } from 'react';
import { act, render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { cardAgreementWords } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: { getMemberCard: vi.fn(), saveMemberCard: vi.fn(), removeMemberCard: vi.fn(), getAutopay: vi.fn(), pauseAutopay: vi.fn(), resumeAutopay: vi.fn() },
  };
});
vi.mock('./squareCard', () => ({ attachCardForm: vi.fn(), tokenizeToSave: vi.fn() }));

const { orgService } = await import('../../api/orgsApi');
const square = await import('./squareCard');
const MemberCard = (await import('./MemberCard')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const TARA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ZED = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRIYA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const IRON = { name: 'Iron House', slug: 'iron-house', timezone: 'Europe/London', privileges: ['members.confirm', 'billing.members'] };
const OWNER = { ...IRON, privileges: [...IRON.privileges, 'org.manage'] };
const FORM = {
  environment: 'sandbox',
  applicationId: 'sandbox-sq0idb-CONSOLETESTAPP',
  locationId: 'LIRONHOUSE',
  contact: { givenName: 'Tara', familyName: 'Singh', email: 'tara@example.com', countryCode: 'GB' },
};
const VISA = { brand: 'VISA', last4: '1111', expMonth: 12, expYear: 2028, expired: false, savedAt: '2026-10-20T10:00:00.000Z', savedFrom: 'desk' };

const viewOf = (over = {}) => ({
  state: 'ready',
  card: null,
  earlierCard: null,
  paidBy: null,
  inApp: false,
  canChange: true,
  isOwner: false,
  gymName: 'Iron House',
  agreement: cardAgreementWords('Iron House'),
  form: FORM,
  ...over,
});
const answer = (over) => Promise.resolve({ data: { cardOnFile: viewOf(over) } });

const fakeCard = { destroy: vi.fn(() => Promise.resolve(true)) };

function show(props = {}) {
  return render(
    <MemoryRouter>
      <MemberCard gymId={GYM} gym={IRON} entryId={TARA} name="Tara Singh" readOnly={false} {...props} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.mocked(square.attachCardForm).mockResolvedValue(fakeCard);
  vi.mocked(square.tokenizeToSave).mockResolvedValue('cnon:typed-on-squares-form');
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Card on file: the worst thing', () => {
  it("Save card saves on this page's own person, only once they tick the box, with the words they read", async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard.mockReturnValue(answer({ card: VISA }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    expect(await screen.findByText('Add a card for Tara Singh')).toBeTruthy();
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalled());
    const [form, slot] = vi.mocked(square.attachCardForm).mock.calls[0];
    expect(form).toEqual(FORM);
    expect(slot.parentElement).toBe(screen.getByTestId('square-card-boxes'));
    expect(screen.getByText('Tara reads and ticks this box.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The box must be ticked to agree before the card is saved.');
    expect(square.tokenizeToSave).not.toHaveBeenCalled();
    expect(orgService.saveMemberCard).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox', { name: cardAgreementWords('Iron House') }));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await waitFor(() => expect(orgService.saveMemberCard).toHaveBeenCalledTimes(1));
    const [gymId, entryId, body] = orgService.saveMemberCard.mock.calls[0];
    expect([gymId, entryId]).toEqual([GYM, TARA]);
    expect(body).toEqual({ sourceId: 'cnon:typed-on-squares-form', agreed: true, agreement: cardAgreementWords('Iron House'), requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(square.tokenizeToSave).toHaveBeenCalledWith(fakeCard, FORM.contact);
    expect((await screen.findByRole('status')).textContent).toBe('Card saved: Visa ending 1111.');
    expect(screen.getByText('Card on file: Visa ending 1111 · expires 12/2028')).toBeTruthy();
    expect(screen.queryByTestId('card-form')).toBeNull();
  });

  it("an answer for a person opened earlier is never drawn on the next person's page", async () => {
    let late;
    orgService.getMemberCard.mockImplementation((_, entryId) => (entryId === TARA ? new Promise((resolve) => (late = resolve)) : answer({ card: null })));
    const { rerender } = show();
    rerender(
      <MemoryRouter>
        <MemberCard gymId={GYM} gym={IRON} entryId={ZED} name="Zed Jones" readOnly={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('No card on file')).toBeTruthy();
    await act(async () => late({ data: { cardOnFile: viewOf({ card: VISA }) } }));
    expect(screen.queryByText(/Visa ending 1111/)).toBeNull();
  });
});

describe('Card on file: what it says', () => {
  it("shows nothing for a gym outside Square's countries", async () => {
    orgService.getMemberCard.mockReturnValue(answer({ state: 'not_offered', form: null, canChange: false }));
    const { container } = show();
    await waitFor(() => expect(orgService.getMemberCard).toHaveBeenCalled());
    await act(async () => undefined);
    expect(container.textContent).toBe('');
  });

  it('not connected: the owner gets the button to Square in Settings, everybody else who can', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ state: 'connect', form: null, canChange: false, isOwner: true }));
    show({ gym: OWNER });
    const link = await screen.findByRole('link', { name: 'Connect Square' });
    expect(link.getAttribute('href')).toBe('/console/iron-house/settings#payments');
    expect(screen.getByText('Connect Square to save a card.')).toBeTruthy();
    cleanup();

    orgService.getMemberCard.mockReturnValue(answer({ state: 'connect', form: null, canChange: false, isOwner: false }));
    show();
    expect(await screen.findByText('Only the owner of Iron House can connect Square.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Connect Square' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add card' })).toBeNull();
    cleanup();

    orgService.getMemberCard.mockReturnValue(answer({ state: 'choose_location', form: null, canChange: false, isOwner: true }));
    show({ gym: OWNER });
    expect((await screen.findByRole('link', { name: 'Choose location' })).getAttribute('href')).toBe('/console/iron-house/settings#payments');
  });

  it("somebody paid for by another person: that person's card is used, with a button to their page", async () => {
    orgService.getMemberCard.mockReturnValue(answer({ paidBy: { entryId: PRIYA, name: 'Priya Sharma' }, form: null }));
    show({ name: 'Aarav Sharma' });
    expect(await screen.findByText("Priya Sharma pays for Aarav Sharma, so Priya Sharma's card is used.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View Priya Sharma' }).getAttribute('href')).toBe(`/console/iron-house/members?person=${PRIYA}`);
    expect(screen.queryByRole('button', { name: 'Add card' })).toBeNull();
    expect(screen.queryByText('No card on file')).toBeNull();
  });

  it('a card saved with the Square account the gym used before: named, with Add card to add it again', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ inApp: true, earlierCard: { brand: 'VISA', last4: '1111' } }));
    show();
    expect(await screen.findByText('Visa ending 1111 was saved with the Square account Iron House used before. Add the card again.')).toBeTruthy();
    expect(screen.getByText('No card on file')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add card' })).toBeTruthy();
    expect(screen.queryByText(/Card on file: /)).toBeNull();
  });

  it('no card, in the app: says they can add one there', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ inApp: true }));
    show();
    expect(await screen.findByText('No card on file')).toBeTruthy();
    expect(screen.getByText('Tara can add a card in the app.')).toBeTruthy();
  });

  it('a card on file: Replace card names the card it replaces, and Remove asks first and says what it did', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ card: { ...VISA, expMonth: 4, expYear: 2025, expired: true } }));
    orgService.removeMemberCard.mockReturnValue(answer({ card: null }));
    show();
    expect(await screen.findByText('Card on file: Visa ending 1111 · expired 04/2025')).toBeTruthy();
    expect(screen.getByText('Expired')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Replace card' }));
    expect(await screen.findByText('Replace Visa ending 1111')).toBeTruthy();
    expect(screen.getByText('The new card takes the place of Visa ending 1111.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove card' }));
    expect(await screen.findByText('Remove Visa ending 1111 from Tara Singh?')).toBeTruthy();
    expect(screen.getByText("Iron House can't charge this card after it's removed. You can add a card again at any time.")).toBeTruthy();
    expect(orgService.removeMemberCard).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove card' }));
    await waitFor(() => expect(orgService.removeMemberCard).toHaveBeenCalledWith(GYM, TARA));
    expect((await screen.findByRole('status')).textContent).toBe('Card removed: Visa ending 1111.');
    expect(screen.getByText('No card on file')).toBeTruthy();
  });

  it("a form drawn twice at once (React's second mount) keeps its Square boxes: stopping the first empties only its own place", async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    // Square's own form: it draws its window into the place it is given, and stopping it
    // empties that place.
    vi.mocked(square.attachCardForm).mockImplementation(async (_, place) => {
      await Promise.resolve();
      const window = document.createElement('iframe');
      place.appendChild(window);
      return { destroy: vi.fn(() => Promise.resolve(place.replaceChildren())) };
    });
    render(
      <StrictMode>
        <MemoryRouter>
          <MemberCard gymId={GYM} gym={IRON} entryId={TARA} name="Tara Singh" readOnly={false} />
        </MemoryRouter>
      </StrictMode>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save card' }).hasAttribute('disabled')).toBe(false));
    expect(screen.getByTestId('square-card-boxes').querySelectorAll('iframe')).toHaveLength(1);
  });

  it("Square's form that does not load says so, and Save card waits for it", async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    vi.mocked(square.attachCardForm).mockRejectedValue(new Error('Square did not load'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    expect((await screen.findByRole('alert')).textContent).toBe("Square's card form didn't load. Check your internet connection, then try again.");
    expect(screen.getByRole('button', { name: 'Save card' }).hasAttribute('disabled')).toBe(true);
  });

  it("Square's refusal is said in the box, and nothing is drawn as saved", async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard.mockRejectedValue({ response: { status: 409, data: { error: 'card_declined', message: "The bank didn't accept this card. Try another card." } } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('alert')).textContent).toBe("The bank didn't accept this card. Try another card.");
    expect(screen.queryByRole('status')).toBeNull();
  });

  it("a lost answer from Square keeps the press: the next Save card sends it again, and Square gives back that card (M8)", async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard
      .mockRejectedValueOnce({ response: { status: 503, data: { error: 'square_unavailable', message: "Square didn't answer, so the card isn't saved yet. Press Save card again." } } })
      .mockReturnValueOnce(answer({ card: VISA }));
    vi.mocked(square.tokenizeToSave).mockResolvedValueOnce('cnon:first-press');
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('alert')).textContent).toBe("Square didn't answer, so the card isn't saved yet. Press Save card again.");
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('status')).textContent).toBe('Card saved: Visa ending 1111.');
    const [[, , first], [, , second]] = orgService.saveMemberCard.mock.calls;
    expect(second).toEqual(first);
    expect(second.sourceId).toBe('cnon:first-press');
    expect(square.tokenizeToSave).toHaveBeenCalledTimes(1);
  });

  it('no answer from the server keeps the press too; a refusal with words forgets it, and the next Save is a new press (M8)', async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockRejectedValueOnce({ response: { status: 409, data: { error: 'card_declined', message: "The bank didn't accept this card. Try another card." } } })
      .mockReturnValueOnce(answer({ card: VISA }));
    vi.mocked(square.tokenizeToSave).mockResolvedValueOnce('cnon:first-press').mockResolvedValueOnce('cnon:another-card');
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't reach the server. Check your connection and try again.");
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('alert')).textContent).toBe("The bank didn't accept this card. Try another card.");
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('status')).textContent).toBe('Card saved: Visa ending 1111.');
    const [[, , first], [, , again], [, , fresh]] = orgService.saveMemberCard.mock.calls;
    expect(again).toEqual(first);
    expect(fresh.sourceId).toBe('cnon:another-card');
    expect(fresh.requestKey).not.toBe(first.requestKey);
  });

  it('Back after a lost answer reads the card again: the card the server kept is shown, not "No card on file" (M8)', async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard.mockRejectedValue(new Error('Network Error'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await screen.findByRole('alert');
    // The server kept the card; only its answer was lost.
    orgService.getMemberCard.mockReturnValue(answer({ card: VISA }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Card on file: Visa ending 1111 · expires 12/2028')).toBeTruthy();
    expect(orgService.getMemberCard).toHaveBeenCalledTimes(2);
  });

  it("Back after a lost answer, when the card cannot be read again, says so instead of the old \"No card on file\" (M8)", async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard.mockRejectedValue(new Error('Network Error'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await screen.findByRole('alert');
    orgService.getMemberCard.mockRejectedValue({ response: { status: 500, data: {} } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText("We couldn't load their card on file.")).toBeTruthy();
    expect(screen.queryByText('No card on file')).toBeNull();
  });

  it('an answer the page cannot read keeps the press too: the next Save card sends it again (M8)', async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard.mockRejectedValueOnce({ isContractError: true }).mockReturnValueOnce(answer({ card: VISA }));
    vi.mocked(square.tokenizeToSave).mockResolvedValueOnce('cnon:first-press');
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('alert')).textContent).toBe("The server sent something this screen couldn't read. Please try again.");
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('status')).textContent).toBe('Card saved: Visa ending 1111.');
    const [[, , first], [, , second]] = orgService.saveMemberCard.mock.calls;
    expect(second).toEqual(first);
    expect(square.tokenizeToSave).toHaveBeenCalledTimes(1);
  });

  it('Back after a refusal with words does not read the card again (M8)', async () => {
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard.mockRejectedValue({ response: { status: 409, data: { error: 'card_declined', message: "The bank didn't accept this card. Try another card." } } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(square.attachCardForm).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await screen.findByRole('alert');
    orgService.getMemberCard.mockReturnValue(answer({ card: VISA }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('No card on file')).toBeTruthy();
    expect(orgService.getMemberCard).toHaveBeenCalledTimes(1);
  });

  it("typing in Square's boxes again after a lost answer starts a new press (M8)", async () => {
    const heard = {};
    vi.mocked(square.attachCardForm).mockResolvedValue({
      destroy: vi.fn(() => Promise.resolve(true)),
      addEventListener: (type, callback) => {
        heard[type] = callback;
      },
    });
    orgService.getMemberCard.mockReturnValue(answer());
    orgService.saveMemberCard
      .mockRejectedValueOnce({ response: { status: 503, data: { error: 'square_unavailable', message: "Square didn't answer, so the card isn't saved yet. Press Save card again." } } })
      .mockReturnValueOnce(answer({ card: VISA }));
    vi.mocked(square.tokenizeToSave).mockResolvedValueOnce('cnon:first-press').mockResolvedValueOnce('cnon:typed-again');
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add card' }));
    await waitFor(() => expect(heard.focusClassAdded).toBeTypeOf('function'));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await screen.findByRole('alert');
    act(() => heard.focusClassAdded({ detail: { field: 'cardNumber' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('status')).textContent).toBe('Card saved: Visa ending 1111.');
    const [[, , first], [, , second]] = orgService.saveMemberCard.mock.calls;
    expect(second.sourceId).toBe('cnon:typed-again');
    expect(second.requestKey).not.toBe(first.requestKey);
  });

  it('a read-only console shows the card and no buttons', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ card: VISA }));
    show({ readOnly: true });
    expect(await screen.findByText('Card on file: Visa ending 1111 · expires 12/2028')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Pause autopay (18d-iv-f)', () => {
  const preview = (over = {}) =>
    Promise.resolve({
      data: {
        pausedOn: null,
        people: [
          { name: 'Tara Singh', what: 'Gold Weekly' },
          { name: 'Zed Singh', what: 'Gold Weekly' },
        ],
        more: 0,
        card: { brand: 'VISA', last4: '1111' },
        chargebackStops: false,
        ...over,
      },
    });

  it('Pause opens a box naming the card and each membership; only its own Pause pauses, and the card stays', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ card: VISA }));
    orgService.getAutopay.mockReturnValue(preview());
    orgService.pauseAutopay.mockReturnValue(answer({ card: VISA, autopayPausedOn: '2026-11-02' }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Pause autopay' }));
    const box = await screen.findByTestId('autopay-ask');
    expect(box.textContent).toContain('Pause autopay?');
    expect(box.textContent).toContain("Visa ending 1111 won't be charged automatically for:");
    expect(box.textContent).toContain('Tara Singh · Gold Weekly');
    expect(box.textContent).toContain('Zed Singh · Gold Weekly');
    expect(box.textContent).toContain('The card stays saved. Bills still come due: take payment at the desk, or charge the card from the bill.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('autopay-ask')).toBeNull();
    expect(orgService.pauseAutopay).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Pause autopay' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(orgService.pauseAutopay).toHaveBeenCalledWith(GYM, TARA));
    expect((await screen.findByRole('status')).textContent).toBe('Autopay paused. Visa ending 1111 stays saved.');
    expect(screen.getByTestId('autopay-paused').textContent).toBe('Autopay paused on 2 November 2026.');
    expect(screen.getByText('Card on file: Visa ending 1111 · expires 12/2028')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resume autopay' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pause autopay' })).toBeNull();
  });

  it('Resume says what will be charged, and what is said once it is done', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ card: VISA, autopayPausedOn: '2026-11-02' }));
    orgService.getAutopay.mockReturnValue(preview({ pausedOn: '2026-11-02' }));
    orgService.resumeAutopay.mockReturnValue(answer({ card: VISA, autopayPausedOn: null }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Resume autopay' }));
    const box = await screen.findByTestId('autopay-ask');
    expect(box.textContent).toContain('Visa ending 1111 will be charged automatically for:');
    expect(box.textContent).toContain('A bill due in the last two days may be charged today. Charge older bills by hand, oldest first.');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect((await screen.findByRole('status')).textContent).toBe('Autopay resumed. Visa ending 1111 will be charged when bills are due.');
    expect(screen.queryByTestId('autopay-paused')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pause autopay' })).toBeTruthy();
  });

  it('paused, with the card since removed and Square no longer connected: Resume is still there', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ state: 'connect', card: null, form: null, autopayPausedOn: '2026-11-02' }));
    show();
    expect((await screen.findByTestId('autopay-paused')).textContent).toBe('Autopay paused on 2 November 2026.');
    expect(screen.getByRole('button', { name: 'Resume autopay' })).toBeTruthy();
  });

  it('no card: no Pause button', async () => {
    orgService.getMemberCard.mockReturnValue(answer({}));
    show();
    expect(await screen.findByText('No card on file')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pause autopay' })).toBeNull();
  });

  it("somebody paid for by another person: says their payer's card is paused, with no button here", async () => {
    orgService.getMemberCard.mockReturnValue(answer({ paidBy: { entryId: PRIYA, name: 'Priya Sharma' }, form: null, autopayPausedOn: '2026-11-02' }));
    show({ name: 'Aarav Sharma' });
    expect((await screen.findByTestId('autopay-paused')).textContent).toBe("Autopay is paused on Priya Sharma's card.");
    expect(screen.queryByRole('button', { name: /autopay/ })).toBeNull();
  });

  it('a read-only console shows the line and no button', async () => {
    orgService.getMemberCard.mockReturnValue(answer({ card: VISA, autopayPausedOn: '2026-11-02' }));
    show({ readOnly: true });
    expect(await screen.findByTestId('autopay-paused')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /autopay/ })).toBeNull();
  });
});

describe("Card on file in its last month (18d-iii-c)", () => {
  it("says it expires this month, and that the reminder was emailed", async () => {
    vi.mocked(orgService.getMemberCard).mockReturnValue(
      answer({ card: { ...VISA, expMonth: 11, expYear: 2026, expiresThisMonth: true, expiryReminder: "emailed", expiryReminderOn: "2026-11-01" } }),
    );
    show();
    expect(await screen.findByText("Expires this month")).toBeTruthy();
    expect(screen.getByText("Expiry reminder emailed on 1 Nov.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Replace card" })).toBeTruthy();
  });

  it("says nothing of it in any other month", async () => {
    vi.mocked(orgService.getMemberCard).mockReturnValue(answer({ card: { ...VISA, expiresThisMonth: false, expiryReminder: null, expiryReminderOn: null } }));
    show();
    expect(await screen.findByText(/Card on file: Visa ending 1111/)).toBeTruthy();
    expect(screen.queryByText("Expires this month")).toBeNull();
    expect(screen.queryByText(/Expiry reminder/)).toBeNull();
  });
});
