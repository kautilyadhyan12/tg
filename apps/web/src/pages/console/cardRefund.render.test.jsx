// Refund to card on a person's page (ROADMAP 18d-iv-a).
//
// THE WORST THING THIS SCREEN COULD DO: send a refund for another payment or another amount than the one on screen, send one
// nobody meant, or say money went back when Square said no. So the first test: nothing goes until a reason is picked, the
// button names the amount and the card, and the press sends exactly the membership, payment and amount on screen, once.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { giveHeldMembership, heldMembershipView, heldMembershipsResponseSchema } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getHeldMemberships: vi.fn(),
      changeHeldMembership: vi.fn(),
      getTerminalPayments: vi.fn(),
      getCardRefund: vi.fn(),
      refundToCard: vi.fn(),
      checkCardRefund: vi.fn(),
      cancelCardRefund: vi.fn(),
    },
  };
});

const { billingFor } = await import('./billingFixture');
const { orgService } = await import('../../api/orgsApi');
const MemberMemberships = (await import('./MemberMemberships')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const TARA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TODAY = '2026-10-20';
const GOLD = {
  id: '22222222-2222-4222-8222-000000000001',
  name: 'Gold Monthly',
  kind: 'recurring',
  priceMinor: 4999,
  currency: 'USD',
  termCount: 1,
  termUnit: 'month',
  packClasses: null,
  packDays: null,
  taxes: [],
};
const VISA = { brand: 'VISA', last4: '1111' };

function held(change) {
  const made = giveHeldMembership(GOLD, TODAY, true, TODAY);
  if (!made.ok) throw new Error(made.reason);
  const m = made.membership;
  const billing = billingFor(1, made.membership, m, GOLD.priceMinor, TODAY);
  const paid = billing.bills.find((b) => b.payments.length > 0);
  paid.payments[0] = { ...paid.payments[0], method: 'company', card: VISA, refundableMinor: 4999, ...change };
  billing.undo = null;
  return {
    id: '44444444-4444-4444-8444-000000000001',
    typeId: GOLD.id,
    typeName: GOLD.name,
    kind: GOLD.kind,
    priceMinor: GOLD.priceMinor,
    currency: GOLD.currency,
    termCount: GOLD.termCount,
    termUnit: GOLD.termUnit,
    packClasses: null,
    packDays: null,
    startsOn: TODAY,
    frozenOn: m.frozenOn,
    classesLeft: m.classesLeft,
    fromList: false,
    notCharged: false,
    refundedInFull: false,
    discount: null,
    taxes: [],
    view: heldMembershipView(m, TODAY),
    billing,
  };
}
const page = (change = {}) => ({
  data: heldMembershipsResponseSchema.parse({ today: TODAY, past: false, memberships: [held(change)], earlierNotShown: 0, types: [GOLD], listed: null, canBill: true, discounts: [], taxIncluded: false }),
});
const PAYMENT_ID = () => page().data.memberships[0].billing.bills.find((b) => b.payments.length > 0).payments[0].id;
const REFUND = { id: '77777777-7777-4777-8777-000000000001', amountMinor: 2000, method: 'company', refundedOn: TODAY, reason: 'paid_twice', by: 'Sam Owner', receiptNumber: 9 };

const draw = (props = {}) =>
  render(
    <MemoryRouter>
      <MemberMemberships gymId={GYM} entryId={TARA} name="Tara Singh" readOnly={false} checkEveryMs={5} {...props} />
    </MemoryRouter>,
  );
const paymentRow = async () => within((await screen.findAllByTestId('held-bill-payment'))[0]);
const menuItems = async (row) => {
  fireEvent.click(row.getByRole('button', { name: /^(More for|Refund) the payment/ }));
  return row.findAllByRole('menuitem');
};
const openBox = async () => {
  const row = await paymentRow();
  const items = await menuItems(row);
  fireEvent.click(items.find((i) => i.textContent.startsWith('Refund to card')));
  await screen.findByTestId('card-refund-box');
  // The box asks Square first: what it draws then is another element.
  await waitFor(() => expect(screen.queryByText('Checking this payment with Square.')).toBeNull());
  return within(screen.getByTestId('card-refund-box'));
};

beforeEach(() => {
  vi.resetAllMocks();
  orgService.getHeldMemberships.mockResolvedValue(page());
  orgService.getTerminalPayments.mockResolvedValue({ data: { terminals: [], waiting: [], square: 'ready', isOwner: true, cardOnFile: null } });
  orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 4999, refundedInSquareMinor: 0, block: null } });
});
afterEach(cleanup);

// 18d-iv-b-i: a late cancel, no-show or freeze fee.
const FEE_PAYMENT = '77777777-7777-4777-8777-000000000099';
const PRESS = '88888888-8888-4888-8888-000000000001';
const OTHER = '88888888-8888-4888-8888-000000000002';
const fee = (pay = {}, over = {}) => ({
  id: '66666666-6666-4666-8666-000000000001',
  fee: 'no_show',
  of: 'class',
  forName: 'Yoga',
  on: '2026-10-18',
  to: null,
  amountMinor: 1000,
  taxes: [],
  dueOn: '2026-10-18',
  state: 'paid',
  waived: null,
  stillOwed: false,
  refundedMinor: 0,
  payments: [{ id: FEE_PAYMENT, amountMinor: 1000, method: 'terminal', paidOn: '2026-10-19', by: 'Sam Owner', refunds: [], voidedRefunds: [], refundableMinor: 1000, receiptNumber: 50, card: null, cardRefund: null, ...pay }],
  voidedPayments: [],
  cardDeclined: null,
  cardUnchecked: null,
  charging: false,
  can: { pay: false, waive: false, voidPaymentId: null },
  ...over,
});
const feePage = (pay, over) => {
  const { data } = page();
  data.memberships[0].billing.fees = [fee(pay, over)];
  return { data: heldMembershipsResponseSchema.parse(data) };
};
const feePayment = async () => within(await screen.findByTestId('held-fee-payment'));

describe('Refund to card on a fee', () => {
  it('opened from Refunds to review on a cancelled membership: the earlier memberships open, with the box (18d-iv-b-iii)', async () => {
    const cancelled = feePage();
    const [gone] = cancelled.data.memberships;
    cancelled.data.memberships[0] = { ...gone, view: { ...gone.view, status: 'cancelled' }, billing: { ...gone.billing, pay: null } };
    orgService.getHeldMemberships.mockResolvedValue(cancelled);
    orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 1000, refundedInSquareMinor: 0, block: null } });
    draw({ refundNow: { membershipId: cancelled.data.memberships[0].id, paymentId: FEE_PAYMENT, voidFeeId: null } });
    await screen.findByTestId('card-refund-box');
  });

  it('opened from Refunds to review on a fee paid by hand: its void box is open (18d-iv-b-iii)', async () => {
    const byHand = feePage({ method: 'cash', refundableMinor: 0 }, { can: { pay: false, waive: false, voidPaymentId: FEE_PAYMENT } });
    orgService.getHeldMemberships.mockResolvedValue(byHand);
    const fee0 = byHand.data.memberships[0].billing.fees[0];
    draw({ refundNow: { membershipId: byHand.data.memberships[0].id, paymentId: FEE_PAYMENT, voidFeeId: fee0.id } });
    await screen.findByTestId('held-fee-void');
    expect(orgService.getCardRefund).not.toHaveBeenCalled();
  });

  it('opened from Refunds to review: its box is open in the middle, and asks Square first (18d-iv-b-iii)', async () => {
    orgService.getHeldMemberships.mockResolvedValue(feePage());
    orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 1000, refundedInSquareMinor: 0, block: null } });
    const membershipId = feePage().data.memberships[0].id;
    draw({ refundNow: { membershipId, paymentId: FEE_PAYMENT, voidFeeId: null } });
    await feePayment();
    await screen.findByTestId('card-refund-box');
    expect(orgService.getCardRefund).toHaveBeenCalledTimes(1);
    expect(orgService.refundToCard).not.toHaveBeenCalled();
  });

  it('sends nothing until a reason is picked, then exactly the fee on screen, and has no leaving reason', async () => {
    orgService.getHeldMemberships.mockResolvedValue(feePage());
    orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 1000, refundedInSquareMinor: 0, block: null } });
    orgService.refundToCard.mockResolvedValue({ data: { step: 'pending', amountMinor: 1000, currency: 'USD', card: VISA } });
    draw();
    const row = await feePayment();
    // The word is on the button: nobody has to guess a refund is behind a ⋯.
    expect(row.getByRole('button', { name: 'Refund the payment of $10.00' }).textContent).toBe('Refund');
    const items = await menuItems(row);
    expect(items.map((i) => i.textContent)).toEqual(['Refund to cardSquare sends the money back to the card that paid.', 'Note a refundYou gave it back another way, such as cash.']);
    fireEvent.click(items[0]);
    await screen.findByTestId('card-refund-box');
    await waitFor(() => expect(screen.queryByText('Checking this payment with Square.')).toBeNull());
    const box = within(screen.getByTestId('card-refund-box'));
    await box.findByText("Refund Tara Singh's no-show fee to the card");
    const words = box.getByText(/^This is for the \$10\.00 paid on/).textContent;
    expect(words).toContain('for Yoga on');
    expect(words).not.toContain('keeps the membership');
    expect(within(box.getByLabelText('Why it is being refunded')).queryByRole('option', { name: 'Leaving or cancelled' })).toBeNull();

    fireEvent.click(box.getByRole('button', { name: 'Refund $10.00 to Visa ending 1111' }));
    expect(box.getByRole('alert').textContent).toBe('Pick why it is being refunded.');
    expect(orgService.refundToCard).not.toHaveBeenCalled();

    fireEvent.change(box.getByLabelText('Why it is being refunded'), { target: { value: 'other' } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $10.00 to Visa ending 1111' }));
    await waitFor(() => expect(orgService.refundToCard).toHaveBeenCalledTimes(1));
    const [gymId, entryId, membershipId, paymentId, body] = orgService.refundToCard.mock.calls[0];
    expect([gymId, entryId, membershipId, paymentId]).toEqual([GYM, TARA, '44444444-4444-4444-8444-000000000001', FEE_PAYMENT]);
    expect(body).toEqual({ requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/), amountMinor: 1000, reason: 'other' });
    // Said under the payment it was pressed on, not at the top of the membership, off the screen.
    const said = await within(screen.getByTestId('held-fee-payment')).findByTestId('held-payment-said');
    expect(said.textContent).toBe('Square is processing this $10.00 refund to Visa ending 1111. It can take up to 14 business days to reach the card, depending on the bank.');
    expect(screen.getAllByText(/Square is processing this/)).toHaveLength(1);
  });

  it('a fee paid by hand offers only Void payment', async () => {
    orgService.getHeldMemberships.mockResolvedValue(feePage({ method: 'cash', refundableMinor: 0 }, { can: { pay: false, waive: false, voidPaymentId: FEE_PAYMENT } }));
    draw();
    const items = await menuItems(await feePayment());
    expect(items.map((i) => i.textContent)).toEqual(['Void paymentIt was recorded by mistake. The fee is outstanding again.']);
  });

  it('Note a refund asks in the middle, names the fee, and sends to the fee\'s payment', async () => {
    orgService.getHeldMemberships.mockResolvedValue(feePage());
    orgService.changeHeldMembership.mockResolvedValue(feePage());
    draw();
    const items = await menuItems(await feePayment());
    fireEvent.click(items[1]);
    const form = within(await screen.findByTestId('held-refund-form'));
    expect(form.getByText("Note a refund for Tara Singh's no-show fee")).toBeTruthy();
    expect(within(screen.getByRole('alertdialog')).getByTestId('held-refund-form')).toBeTruthy();
    expect(within(form.getByLabelText('Why it was refunded')).queryByRole('option', { name: 'Leaving or cancelled' })).toBeNull();
    fireEvent.change(form.getByLabelText('How you gave it back'), { target: { value: 'cash' } });
    fireEvent.change(form.getByLabelText('Why it was refunded'), { target: { value: 'other' } });
    fireEvent.click(form.getByRole('button', { name: 'Note refund' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership.mock.calls[0][3]).toBe(`payments/${FEE_PAYMENT}/refunds`);
    const said = await within(screen.getByTestId('held-fee-payment')).findByTestId('held-payment-said');
    expect(said.textContent).toBe('$10.00 noted as refunded.');
  });

  it('reads Refunded in full and Part refunded in part, with its refund under the payment', async () => {
    const refund = { ...REFUND, amountMinor: 400, square: { state: 'completed', card: VISA, late: false } };
    orgService.getHeldMemberships.mockResolvedValue(feePage({ refundableMinor: 600, refunds: [refund] }, { refundedMinor: 400 }));
    draw();
    const part = within(await screen.findByTestId('held-fee'));
    expect(part.getByText('Part refunded')).toBeTruthy();
    expect(within(part.getByTestId('held-refund')).getByText('$4.00 refunded')).toBeTruthy();
    expect(within(part.getByTestId('held-refund')).queryByRole('button', { name: /^More for the refund/ })).toBeNull();
    cleanup();
    orgService.getHeldMemberships.mockResolvedValue(feePage({ refundableMinor: 0, refunds: [{ ...refund, amountMinor: 1000 }] }, { state: 'refunded', refundedMinor: 1000 }));
    draw();
    const whole = within(await screen.findByTestId('held-fee'));
    expect(whole.getByText('Refunded')).toBeTruthy();
    expect(whole.queryByRole('button', { name: /^(More for|Refund) the payment/ })).toBeNull();
    expect(whole.queryByText(/To give the money back/)).toBeNull();
  });

  it('the tag and the sentence follow the refund: Refund pending, then Refunded, and nothing says it went back once it failed', async () => {
    const waiting = { ...REFUND, amountMinor: 1000, square: { state: 'pending', card: VISA, late: false, pressId: PRESS } };
    orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 1000, refundedInSquareMinor: 0, block: null } });
    orgService.refundToCard.mockResolvedValue({ data: { step: 'pending', amountMinor: 1000, currency: 'USD', card: VISA, pressId: PRESS } });
    orgService.getHeldMemberships.mockResolvedValue(feePage());
    draw({ squareEveryMs: 5 });
    const items = await menuItems(await feePayment());
    fireEvent.click(items[0]);
    await screen.findByTestId('card-refund-box');
    await waitFor(() => expect(screen.queryByText('Checking this payment with Square.')).toBeNull());
    const box = within(screen.getByTestId('card-refund-box'));
    fireEvent.change(box.getByLabelText('Why it is being refunded'), { target: { value: 'other' } });
    orgService.getHeldMemberships.mockResolvedValue(feePage({ refundableMinor: 0, refunds: [waiting] }, { state: 'refunded', refundedMinor: 1000 }));
    fireEvent.click(box.getByRole('button', { name: 'Refund $10.00 to Visa ending 1111' }));
    await within(await screen.findByTestId('held-fee')).findByText('Refund pending');
    expect((await screen.findByTestId('held-payment-said')).textContent).toMatch(/^Square is processing this \$10\.00 refund to Visa ending 1111\./);

    orgService.getHeldMemberships.mockResolvedValue(feePage({ refundableMinor: 0, refunds: [{ ...waiting, square: { ...waiting.square, state: 'completed' } }] }, { state: 'refunded', refundedMinor: 1000 }));
    await within(screen.getByTestId('held-fee')).findByText('Refunded');
    await waitFor(() => expect(screen.getByTestId('held-payment-said').textContent).toBe('$10.00 was refunded to Visa ending 1111. It can take up to 10 business days to reach the card, depending on the bank.'));
  });

  it.each([
    ['still with Square', 'pending', { refunds: [{ amountMinor: 400, square: { state: 'pending', pressId: PRESS } }] }, /^Square is processing this \$4\.00 refund/],
    ['finished', 'pending', { refunds: [{ amountMinor: 400, square: { state: 'completed', pressId: PRESS } }] }, /^\$4\.00 was refunded to Visa ending 1111\./],
    ['no answer at the press, since finished', 'checking', { refunds: [{ amountMinor: 400, square: { state: 'completed', pressId: PRESS } }] }, /^\$4\.00 was refunded to Visa ending 1111\./],
    ['no answer at the press, since taken up', 'checking', { refunds: [{ amountMinor: 400, square: { state: 'pending', pressId: PRESS } }] }, /^Square is processing this \$4\.00 refund/],
    ['no answer yet', 'checking', { refunds: [], cardRefund: { amountMinor: 400, lost: false } }, /^said$/],
    ['another refund of the same amount finished, this one still with Square', 'pending', { refunds: [{ amountMinor: 400, square: { state: 'completed', pressId: OTHER } }, { amountMinor: 400, square: { state: 'pending', pressId: PRESS } }] }, /^Square is processing/],
    ['this one failed, another of the same amount finished', 'pending', { refunds: [{ amountMinor: 400, square: { state: 'completed', pressId: OTHER } }], voidedRefunds: [{ amountMinor: 400, square: { state: 'completed', pressId: PRESS } }] }, null],
    ['Square never answered', 'checking', { refunds: [], cardRefund: { amountMinor: 400, lost: true } }, null],
    ['the press ended with nothing written', 'checking', { refunds: [], cardRefund: null }, null],
    ['the page has not read it again yet', 'pending', { refunds: [] }, /^said$/],
  ])('the sentence under a payment: %s', async (_case, step, payment, says) => {
    const { cardRefundSaidNow } = await import('./cardRefundView');
    const line = cardRefundSaidNow({ step, amountMinor: 400, currency: 'USD', cardWords: 'Visa ending 1111', pressId: PRESS }, payment, 'said');
    if (says === null) expect(line).toBeNull();
    else expect(line).toMatch(says);
  });

  it('no answer from Square: the sentence stands until the page has read again', async () => {
    const { cardRefundSaidNow } = await import('./cardRefundView');
    const sent = { step: 'checking', amountMinor: 400, currency: 'USD', cardWords: 'Visa ending 1111', pressId: PRESS };
    expect(cardRefundSaidNow(sent, { refunds: [], cardRefund: null }, 'said', false)).toBe('said');
    expect(cardRefundSaidNow(sent, { refunds: [], cardRefund: null }, 'said', true)).toBeNull();
  });

  it('a sentence about anything else stands as it is', async () => {
    const { cardRefundSaidNow } = await import('./cardRefundView');
    expect(cardRefundSaidNow(undefined, null, 'said')).toBe('said');
  });

  it('says a refund Square has not answered under the fee, and reads again by itself while one is pending', async () => {
    orgService.getHeldMemberships.mockResolvedValue(feePage({ cardRefund: { amountMinor: 1000, on: TODAY, lost: false } }));
    draw();
    expect((await screen.findByTestId('held-card-refund-open')).textContent).toBe("A refund of $10.00 is waiting for Square's answer.");
    cleanup();
    const pending = feePage({ refundableMinor: 0, refunds: [{ ...REFUND, amountMinor: 1000, square: { state: 'pending', card: VISA, late: false } }] }, { state: 'refunded', refundedMinor: 1000 });
    const done = feePage({ refundableMinor: 0, refunds: [{ ...REFUND, amountMinor: 1000, square: { state: 'completed', card: VISA, late: false } }] }, { state: 'refunded', refundedMinor: 1000 });
    orgService.getHeldMemberships.mockResolvedValue(pending);
    draw({ squareEveryMs: 5 });
    await screen.findByText('$10.00 refund pending');
    orgService.getHeldMemberships.mockResolvedValue(done);
    await screen.findByText('$10.00 refunded');
  });
});

describe('Refund to card: the worst thing first', () => {
  it('sends nothing until a reason is picked, names the amount and the card, and sends exactly what is on screen', async () => {
    orgService.refundToCard.mockResolvedValue({ data: { step: 'pending', amountMinor: 2000, currency: 'USD', card: VISA } });
    draw();
    const box = await openBox();
    await box.findByText("Refund Tara Singh's Gold Monthly to the card");
    expect(box.getByText(/Square does not give back its card fee on a refund\. It can take up to 14 business days to reach the card, depending on the bank\./)).toBeTruthy();
    expect(box.getByRole('button', { name: 'Refund $49.99 to Visa ending 1111' })).toBeTruthy();

    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 to Visa ending 1111' }));
    expect(box.getByRole('alert').textContent).toBe('Pick why it is being refunded.');
    expect(orgService.refundToCard).not.toHaveBeenCalled();

    fireEvent.change(box.getByLabelText('Amount to refund (USD)'), { target: { value: '60' } });
    fireEvent.change(box.getByLabelText('Why it is being refunded'), { target: { value: 'paid_twice' } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $60.00 to Visa ending 1111' }));
    expect(box.getByRole('alert').textContent).toBe('That is more than can be refunded. $49.99 is the most.');
    expect(orgService.refundToCard).not.toHaveBeenCalled();

    fireEvent.change(box.getByLabelText('Amount to refund (USD)'), { target: { value: '20' } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $20.00 to Visa ending 1111' }));
    await waitFor(() => expect(orgService.refundToCard).toHaveBeenCalledTimes(1));
    const [gymId, entryId, membershipId, paymentId, body] = orgService.refundToCard.mock.calls[0];
    expect([gymId, entryId, membershipId, paymentId]).toEqual([GYM, TARA, '44444444-4444-4444-8444-000000000001', PAYMENT_ID()]);
    expect(body).toEqual({ requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/), amountMinor: 2000, reason: 'paid_twice' });
    const said = await within(screen.getAllByTestId('held-bill-payment')[0]).findByTestId('held-payment-said');
    expect(said.textContent).toBe('Square is processing this $20.00 refund to Visa ending 1111. It can take up to 14 business days to reach the card, depending on the bank.');
    expect(screen.queryByTestId('card-refund-box')).toBeNull();
  });

  it('while the press is on its way to Square, Escape and pressing outside leave the box open, and Square\'s answer is said in it', async () => {
    let refuse;
    orgService.refundToCard.mockReturnValue(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    draw();
    const box = await openBox();
    fireEvent.change(await box.findByLabelText('Why it is being refunded'), { target: { value: 'other' } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 to Visa ending 1111' }));
    await waitFor(() => expect(orgService.refundToCard).toHaveBeenCalledTimes(1));
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(screen.getByTestId('card-refund-box')).toBeTruthy();
    refuse(Object.assign(new Error('refused'), { response: { status: 409, data: { error: 'card_refund_refused', message: "Your Square account doesn't have enough money for this refund. No money went back." } } }));
    await waitFor(() => expect(within(screen.getByTestId('card-refund-box')).getByRole('alert').textContent).toContain('No money went back'));
    // Square has answered: Escape is Back again.
    await waitFor(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('card-refund-box')).toBeNull();
    });
  });

  it('says what Square refused, in the box, and says nothing went back', async () => {
    const refusal = Object.assign(new Error('refused'), { response: { status: 409, data: { error: 'card_refund_refused', message: "Your Square account doesn't have enough money for this refund. No money went back." } } });
    orgService.refundToCard.mockRejectedValue(refusal);
    draw();
    const box = await openBox();
    fireEvent.change(await box.findByLabelText('Why it is being refunded'), { target: { value: 'other' } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 to Visa ending 1111' }));
    await waitFor(() => expect(box.getByRole('alert').textContent).toContain('No money went back'));
    expect(screen.getByTestId('card-refund-box')).toBeTruthy();

    // Nothing was sent, so the next press is a new one: a lower amount is never answered as "already sent".
    orgService.refundToCard.mockResolvedValue({ data: { step: 'pending', amountMinor: 2000, currency: 'USD', card: VISA } });
    fireEvent.change(box.getByLabelText('Amount to refund (USD)'), { target: { value: '20' } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $20.00 to Visa ending 1111' }));
    await waitFor(() => expect(orgService.refundToCard).toHaveBeenCalledTimes(2));
    const keys = orgService.refundToCard.mock.calls.map((call) => call[4].requestKey);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('no answer may have reached Square, so the next press is the same one', async () => {
    orgService.refundToCard.mockRejectedValueOnce(new Error('Network Error'));
    orgService.refundToCard.mockResolvedValue({ data: { step: 'pending', amountMinor: 4999, currency: 'USD', card: VISA } });
    draw();
    const box = await openBox();
    fireEvent.change(await box.findByLabelText('Why it is being refunded'), { target: { value: 'other' } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 to Visa ending 1111' }));
    await waitFor(() => expect(box.getByRole('alert').textContent).toContain('may not have gone through'));
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 to Visa ending 1111' }));
    await waitFor(() => expect(orgService.refundToCard).toHaveBeenCalledTimes(2));
    const keys = orgService.refundToCard.mock.calls.map((call) => call[4].requestKey);
    expect(keys[0]).toBe(keys[1]);
  });

  it('a payment by hand offers only Note a refund', async () => {
    orgService.getHeldMemberships.mockResolvedValue(page({ method: 'cash', card: null }));
    draw();
    const items = await menuItems(await paymentRow());
    expect(items.map((i) => i.textContent)).toEqual(['Note a refundYou gave some or all of it back.']);
  });

  it('a payment by Cash App from the website (Q7): the menu, the box and the button say Cash App, and the press sends what is on screen', async () => {
    orgService.getHeldMemberships.mockResolvedValue(page({ method: 'cash_app', card: null }));
    orgService.getCardRefund.mockResolvedValue({ data: { card: null, leftMinor: 4999, refundedInSquareMinor: 0, block: null } });
    orgService.refundToCard.mockResolvedValue({ data: { step: 'pending', amountMinor: 4999, currency: 'USD', card: null } });
    draw();
    const row = await paymentRow();
    const items = await menuItems(row);
    expect(items.map((i) => i.textContent)).toEqual(['Refund to Cash AppSquare sends the money back to their Cash App.', 'Note a refundYou gave it back another way, such as cash.']);
    fireEvent.click(items[0]);
    await screen.findByTestId('card-refund-box');
    await waitFor(() => expect(screen.queryByText('Checking this payment with Square.')).toBeNull());
    const box = within(screen.getByTestId('card-refund-box'));
    expect(box.getByRole('button', { name: 'Refund $49.99 to Cash App' })).toBeTruthy();
    fireEvent.change(box.getByLabelText('Why it is being refunded'), { target: { value: 'paid_twice' } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 to Cash App' }));
    await waitFor(() => expect(orgService.refundToCard).toHaveBeenCalledTimes(1));
    expect(orgService.refundToCard.mock.calls[0][3]).toBe(PAYMENT_ID());
    expect(orgService.refundToCard.mock.calls[0][4]).toEqual({ requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/), amountMinor: 4999, reason: 'paid_twice' });
  });

  it('a card payment offers both, Refund to card first', async () => {
    draw();
    const items = await menuItems(await paymentRow());
    expect(items.map((i) => i.textContent)).toEqual(['Refund to cardSquare sends the money back to the card that paid.', 'Note a refundYou gave it back another way, such as cash.']);
  });
});

describe('What the box and the page say', () => {
  const INTERAC = { brand: 'INTERAC', last4: '4242' };
  const DESK = { id: 'dddddddd-dddd-4ddd-8ddd-000000000001', serial: 'R5WNWB5BKNG9R', practice: null };
  const FRONT = { id: 'dddddddd-dddd-4ddd-8ddd-000000000002', serial: 'R5WNWB5BKNG9S', practice: null };
  const interacCheck = (over = {}) => ({ data: { card: INTERAC, leftMinor: 4999, refundedInSquareMinor: 0, block: null, onTerminal: true, terminals: [DESK], waitingPress: null, ...over } });
  const onTerminal = (over = {}, press = {}) => ({
    step: 'terminal',
    amountMinor: 4999,
    currency: 'USD',
    card: INTERAC,
    pressId: 'cccccccc-cccc-4ccc-8ccc-000000000001',
    onTerminal: { terminal: DESK, pickedUp: false, stopping: false, tooLate: false, ended: null, ...over },
    ...press,
  });
  const pickReason = (box) => fireEvent.change(box.getByLabelText('Why it is being refunded'), { target: { value: 'paid_twice' } });

  it('an Interac debit card: it says the person must be here, Note a refund stays beside it, and the press names the Terminal', async () => {
    orgService.getCardRefund.mockResolvedValue(interacCheck());
    orgService.refundToCard.mockResolvedValue({ data: onTerminal() });
    orgService.checkCardRefund.mockResolvedValue({ data: onTerminal() });
    draw();
    const box = await openBox();
    await box.findByText(/The person who paid must be here with it/);
    expect(box.getByRole('button', { name: 'Note a refund' })).toBeTruthy();
    expect(box.queryByLabelText('Which Terminal')).toBeNull();
    pickReason(box);
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 on the Terminal' }));
    expect(await screen.findByTestId('terminal-refund-wait')).toBeTruthy();
    expect(orgService.refundToCard.mock.calls[0]?.[4]).toMatchObject({ amountMinor: 4999, reason: 'paid_twice', terminalId: DESK.id });
    expect(screen.getByText('Ask them to use the card they paid with on the Terminal')).toBeTruthy();
  });

  it('with two Terminals it asks which, and sends nothing until one is chosen', async () => {
    orgService.getCardRefund.mockResolvedValue(interacCheck({ terminals: [DESK, FRONT] }));
    draw();
    const box = await openBox();
    pickReason(box);
    fireEvent.click(await box.findByRole('button', { name: 'Refund $49.99 on the Terminal' }));
    await box.findByText('Choose the Terminal.');
    expect(orgService.refundToCard).not.toHaveBeenCalled();
    fireEvent.change(box.getByLabelText('Which Terminal'), { target: { value: FRONT.id } });
    orgService.refundToCard.mockResolvedValue({ data: onTerminal() });
    orgService.checkCardRefund.mockResolvedValue({ data: onTerminal() });
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 on the Terminal' }));
    await screen.findByTestId('terminal-refund-wait');
    expect(orgService.refundToCard.mock.calls[0]?.[4]).toMatchObject({ terminalId: FRONT.id });
  });

  it('no Terminal paired: nothing can be pressed but Note a refund, and it says who can pair one', async () => {
    orgService.getCardRefund.mockResolvedValue(interacCheck({ terminals: [] }));
    draw();
    const box = await openBox();
    await box.findByText(/none is set up here/);
    expect(box.queryByRole('button', { name: /on the Terminal/ })).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Note a refund' }));
    expect(await screen.findByTestId('held-refund-form')).toBeTruthy();
  });

  it('a box opened on a refund already waiting shows it, with Cancel, and the end is said in the same place with no money claimed', async () => {
    orgService.getCardRefund.mockResolvedValue(interacCheck({ block: 'waiting', waitingPress: onTerminal({ pickedUp: true }) }));
    orgService.cancelCardRefund.mockResolvedValue({ data: onTerminal({ ended: 'cancelled' }, { step: 'ended' }) });
    orgService.checkCardRefund.mockResolvedValue({ data: onTerminal({ pickedUp: true }) });
    draw();
    const items = await menuItems(await paymentRow());
    fireEvent.click(items.find((i) => i.textContent.startsWith('Refund to card')));
    const wait = within(await screen.findByTestId('terminal-refund-wait'));
    const readsBefore = orgService.getHeldMemberships.mock.calls.length;
    fireEvent.click(wait.getByRole('button', { name: 'Cancel' }));
    const box = within(await screen.findByTestId('card-refund-box'));
    await box.findByText('The refund was cancelled. No money went back.');
    // The page reads again, so its "waiting on the Terminal" line goes.
    await waitFor(() => expect(orgService.getHeldMemberships.mock.calls.length).toBeGreaterThan(readsBefore));
    expect(box.getByRole('button', { name: 'Refund $49.99 on the Terminal' })).toBeTruthy();
  });

  it('Back leaves it waiting, and the page reads again so it says so', async () => {
    orgService.getCardRefund.mockResolvedValue(interacCheck());
    orgService.refundToCard.mockResolvedValue({ data: onTerminal() });
    orgService.checkCardRefund.mockResolvedValue({ data: onTerminal() });
    draw();
    const box = await openBox();
    pickReason(box);
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 on the Terminal' }));
    const wait = within(await screen.findByTestId('terminal-refund-wait'));
    const readsBefore = orgService.getHeldMemberships.mock.calls.length;
    fireEvent.click(wait.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(orgService.getHeldMemberships.mock.calls.length).toBeGreaterThan(readsBefore));
    expect(screen.queryByTestId('terminal-refund-wait')).toBeNull();
    expect(orgService.cancelCardRefund).not.toHaveBeenCalled();
  });

  it('a Terminal removed while the box was open: nothing claimed, and the box offers what is left', async () => {
    orgService.getCardRefund.mockResolvedValueOnce(interacCheck({ terminals: [DESK, FRONT] })).mockResolvedValue(interacCheck({ terminals: [FRONT] }));
    orgService.refundToCard.mockRejectedValue({ response: { status: 404, data: { error: 'terminal_gone', message: 'This Terminal is no longer paired, so nothing was sent. Press again to use another Terminal.' } } });
    draw();
    const box = await openBox();
    pickReason(box);
    fireEvent.change(box.getByLabelText('Which Terminal'), { target: { value: DESK.id } });
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 on the Terminal' }));
    await box.findByText(/no longer paired, so nothing was sent/);
    await waitFor(() => expect(box.queryByLabelText('Which Terminal')).toBeNull());
    orgService.refundToCard.mockResolvedValue({ data: onTerminal() });
    orgService.checkCardRefund.mockResolvedValue({ data: onTerminal() });
    fireEvent.click(box.getByRole('button', { name: 'Refund $49.99 on the Terminal' }));
    await screen.findByTestId('terminal-refund-wait');
    expect(orgService.refundToCard.mock.calls[1]?.[4]).toMatchObject({ terminalId: FRONT.id });
  });

  it('the page says when Square has no record of a refund (18d-iv-d-i)', async () => {
    const { cardRefundOpenLine } = await import('./cardRefundView');
    expect(cardRefundOpenLine({ amountMinor: 4999, on: '2026-10-30', lost: true, noRecord: true, onTerminal: false, decided: null }, 'USD')).toBe('Square has no record of the $49.99 refund of 30 October 2026. No money went back.');
    expect(cardRefundOpenLine({ amountMinor: 4999, on: '2026-10-30', lost: true, noRecord: false, onTerminal: false, decided: null }, 'USD')).toContain("We don't know whether Square took");
    expect(cardRefundOpenLine({ amountMinor: 4999, on: '2026-10-30', lost: true, failedInSquare: true, onTerminal: false, decided: null }, 'USD')).toBe('Square could not make the $49.99 refund of 30 October 2026. No money went back.');
  });

  it('the page says a refund waits on the Terminal', async () => {
    const { cardRefundOpenLine } = await import('./cardRefundView');
    expect(cardRefundOpenLine({ amountMinor: 4999, on: TODAY, lost: false, onTerminal: true, decided: null }, 'USD')).toBe('A refund of $49.99 is waiting on the Terminal.');
  });

  it('money refunded inside Square and not here yet is said, and that it will come by itself', async () => {
    orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 3999, refundedInSquareMinor: 1000, block: null } });
    draw();
    const box = await openBox();
    await box.findByText('Square shows $10.00 more of this payment was refunded there. It will appear here by itself within the hour.');
    expect(box.getByRole('button', { name: 'Refund $39.99 to Visa ending 1111' })).toBeTruthy();
    expect(box.getByRole('button', { name: 'Note a refund' })).toBeTruthy();
  });

  it('refunded in full inside Square: says why nothing is left and that it will come by itself, with no Note a refund to count it twice (M7)', async () => {
    orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 0, refundedInSquareMinor: 4999, block: 'nothing_left' } });
    draw();
    const box = await openBox();
    await box.findByText('There is nothing left of this payment to refund.');
    expect(box.getByText('Square shows $49.99 of this payment was already refunded there. It will appear here by itself within the hour.')).toBeTruthy();
    expect(box.queryByText(/Note that refund here/)).toBeNull();
    expect(box.queryByRole('button', { name: 'Note a refund' })).toBeNull();
    expect(box.getByRole('button', { name: 'Back' })).toBeTruthy();
  });

  it('a refund waiting on Square with more refunded inside Square: the same sentence, no Note a refund (M7)', async () => {
    orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 2999, refundedInSquareMinor: 1000, block: 'waiting', waitingPress: null } });
    draw();
    const box = await openBox();
    await box.findByText('Square shows $10.00 of this payment was already refunded there. It will appear here by itself within the hour.');
    expect(box.queryByRole('button', { name: 'Note a refund' })).toBeNull();
  });

  it('too old to refund to the card, or taken in another Square account: Note a refund is offered, as the money goes back another way', async () => {
    for (const block of ['too_old', 'other_account']) {
      orgService.getCardRefund.mockResolvedValue({ data: { card: VISA, leftMinor: 0, refundedInSquareMinor: 0, block } });
      draw();
      const box = await openBox();
      fireEvent.click(await box.findByRole('button', { name: 'Note a refund' }));
      expect(await screen.findByTestId('held-refund-form')).toBeTruthy();
      expect(screen.getByText(/It only writes the refund in your records./)).toBeTruthy();
      cleanup();
    }
  });

  it('reads again by itself while a refund is pending, and tells the list behind it what changed', async () => {
    const pending = page({ refundableMinor: 2999, refunds: [{ ...REFUND, square: { state: 'pending', card: VISA, late: false } }] });
    const done = page({ refundableMinor: 2999, refunds: [{ ...REFUND, square: { state: 'completed', card: VISA, late: false } }] });
    orgService.getHeldMemberships.mockResolvedValue(pending);
    const onChanged = vi.fn();
    draw({ squareEveryMs: 5, onChanged });
    await screen.findByText('$20.00 refund pending');
    orgService.getHeldMemberships.mockResolvedValue(done);
    await screen.findByText('$20.00 refunded');
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    // Nothing waits on Square now: it stops asking.
    const asked = orgService.getHeldMemberships.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(orgService.getHeldMemberships.mock.calls.length).toBe(asked);
  });

  it('Square not connected: says so, and who can fix it', async () => {
    orgService.getCardRefund.mockRejectedValue(Object.assign(new Error('no'), { response: { status: 409, data: { error: 'card_not_ready', message: 'x' } } }));
    draw();
    const box = await openBox();
    await box.findByText("Square isn't connected right now, so this card can't be refunded.");
    expect(box.getByText('Ask the owner to connect Square.')).toBeTruthy();
  });

  it('a refund with Square reads pending, names the card, and has no Void refund', async () => {
    orgService.getHeldMemberships.mockResolvedValue(page({ refundableMinor: 2999, refunds: [{ ...REFUND, square: { state: 'pending', card: VISA, late: false } }] }));
    draw();
    const row = within(await screen.findByTestId('held-refund'));
    expect(row.getByText('$20.00 refund pending')).toBeTruthy();
    expect(row.getByText(/Card on file, Visa ending 1111/)).toBeTruthy();
    expect(row.queryByRole('button', { name: /^More for the refund/ })).toBeNull();
  });

  it('finished, it reads refunded; past Square\'s 14 days it says who to ask', async () => {
    orgService.getHeldMemberships.mockResolvedValue(page({ refundableMinor: 2999, refunds: [{ ...REFUND, square: { state: 'completed', card: VISA, late: false } }] }));
    draw();
    expect(within(await screen.findByTestId('held-refund')).getByText('$20.00 refunded')).toBeTruthy();
    cleanup();
    orgService.getHeldMemberships.mockResolvedValue(page({ refundableMinor: 2999, refunds: [{ ...REFUND, square: { state: 'pending', card: VISA, late: true } }] }));
    draw();
    expect(within(await screen.findByTestId('held-refund')).getByText('This refund has been pending for over 14 days. Contact Square Support.')).toBeTruthy();
  });

  it('one that failed is crossed out and says no money went back', async () => {
    const voided = { ...REFUND, square: null, voided: { reason: 'square_failed', on: TODAY, by: null } };
    orgService.getHeldMemberships.mockResolvedValue(page({ voidedRefunds: [voided] }));
    draw();
    expect(within(await screen.findByTestId('held-voided-refund')).getByText('Square could not refund this. No money went back.')).toBeTruthy();
  });

  it('one Square has not answered is said under the payment; one it may never have taken says where to check', async () => {
    orgService.getHeldMemberships.mockResolvedValue(page({ cardRefund: { amountMinor: 1500, on: TODAY, lost: false } }));
    draw();
    expect((await screen.findByTestId('held-card-refund-open')).textContent).toBe("A refund of $15.00 is waiting for Square's answer.");
    cleanup();
    orgService.getHeldMemberships.mockResolvedValue(page({ cardRefund: { amountMinor: 1500, on: TODAY, lost: true } }));
    draw();
    expect((await screen.findByTestId('held-card-refund-open')).textContent).toMatch(/^We don't know whether Square took the \$15\.00 refund of .*Check your Square Dashboard\. If it went through, note the refund here\.$/);
  });
});
