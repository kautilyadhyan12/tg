// A box left open keeps the bill it was opened for (M2; the payments bug hunt's problems 37 to 40).
//
// THE WORST THING THIS SCREEN COULD DO: staff press Charge $49.99 in a box they opened for one
// month, and the member's card is charged for the next. A person's page reads them again whenever
// anybody changes them, and leaves an open box open: another desk, the member's app or an automatic
// charge can pay or change the bill under it. So each test here opens a box, hands the page the
// person as another desk would leave them, and checks what the box shows and what its press sends.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { giveHeldMembership, heldMembershipView, heldMembershipsResponseSchema, moveHeldMembership, terminalPaymentSchema } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getHeldMemberships: vi.fn(),
      changeHeldMembership: vi.fn(),
      getTerminalPayments: vi.fn(),
      chargeCardOnFile: vi.fn(),
      chargeFeeToCardOnFile: vi.fn(),
      startTerminalPayment: vi.fn(),
      startTerminalFeePayment: vi.fn(),
      checkTerminalPayment: vi.fn(),
      cancelTerminalPayment: vi.fn(),
    },
  };
});

// The gym's open line has its own tests; here a test says what the server would tell the page.
const live = vi.hoisted(() => ({ listeners: new Set() }));
vi.mock('./liveNews', async (importOriginal) => {
  const actual = await importOriginal();
  const { useEffect, useRef } = await import('react');
  return {
    ...actual,
    useLiveNews: (gymId, onMessage, active = true) => {
      const latest = useRef(onMessage);
      latest.current = onMessage;
      useEffect(() => {
        if (!active || !gymId) return undefined;
        const listener = { fn: (message) => latest.current(message) };
        live.listeners.add(listener);
        return () => live.listeners.delete(listener);
      }, [gymId, active]);
    },
  };
});
const { billingFor } = await import('./billingFixture');
const { orgService } = await import('../../api/orgsApi');
const MemberMemberships = (await import('./MemberMemberships')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const TARA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TODAY = '2026-10-20';
const REF = `${TARA}:2026-10-01T10:00:00.000Z`;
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
const PACK = { ...GOLD, id: '22222222-2222-4222-8222-000000000002', name: '10 classes', kind: 'pack', termCount: null, termUnit: null, packClasses: 10, packDays: 60, priceMinor: 9000 };
const VISA = { brand: 'VISA', last4: '1111', expired: false, payerName: null, ref: REF };
const DESK = { id: '33333333-3333-4333-8333-000000000001', serial: '108CS1234567', practice: null };
const PAYMENT_B = '66666666-6666-4666-8666-0000000000bb';

/** A held membership as the server sends it, with the bills its own rules give it. One id for each
 *  `n`, so the same membership read again after another desk changed it is the same membership. */
function held(n, type, startsOn, paid, moves = []) {
  const made = giveHeldMembership(type, startsOn, paid, startsOn);
  if (!made.ok) throw new Error(made.reason);
  let m = made.membership;
  for (const [event, on] of moves) {
    const move = moveHeldMembership(m, event, on);
    if (!move.ok) throw new Error('refused');
    m = move.membership;
  }
  return {
    id: `44444444-4444-4444-8444-00000000000${String(n)}`,
    typeId: type.id,
    typeName: type.name,
    kind: type.kind,
    priceMinor: type.priceMinor,
    currency: type.currency,
    termCount: type.termCount,
    termUnit: type.termUnit,
    packClasses: type.packClasses,
    packDays: type.packDays,
    startsOn,
    frozenOn: m.frozenOn,
    classesLeft: m.classesLeft,
    fromList: false,
    notCharged: false,
    refundedInFull: false,
    discount: null,
    taxes: [],
    view: heldMembershipView(m, TODAY),
    billing: billingFor(n, made.membership, m, type.priceMinor, TODAY),
  };
}
const page = (memberships) => ({
  data: heldMembershipsResponseSchema.parse({
    today: TODAY,
    past: false,
    memberships,
    earlierNotShown: 0,
    types: [GOLD, PACK],
    listed: null,
    canBill: true,
    discounts: [],
    taxIncluded: false,
  }),
});
const offered = ({ terminals = [], cardOnFile = null } = {}) => Promise.resolve({ data: { terminals, waiting: [], square: 'ready', isOwner: true, cardOnFile } });
const terminalPayment = (over = {}) =>
  terminalPaymentSchema.parse({
    id: '55555555-5555-4555-8555-000000000001',
    membershipId: held(1, GOLD, TODAY, false).id,
    feeBillId: null,
    amountMinor: 4999,
    currency: 'USD',
    step: 'waiting',
    outcome: null,
    pickedUp: false,
    stopping: false,
    tooLate: false,
    terminal: DESK,
    startedAt: new Date().toISOString(),
    receiptNumber: null,
    ...over,
  });

const draw = () =>
  render(
    <MemoryRouter>
      <MemberMemberships gymId={GYM} entryId={TARA} name="Tara Singh" readOnly={false} checkEveryMs={5} />
    </MemoryRouter>,
  );
const rowSoon = async () => (await screen.findAllByTestId('held-membership'))[0];
/** Opens Record payment on the membership's bill. */
const openPay = async () => {
  fireEvent.click(within(await rowSoon()).getByRole('button', { name: 'Record payment' }));
  return within(await screen.findByTestId('held-pay'));
};
const howPaid = (form) => form.getByLabelText('Payment method');
/** Opens a ⋯ by its name and presses the item that starts with these words. */
const fromMenu = (el, menu, item) => {
  fireEvent.click(within(el).getByRole('button', { name: menu }));
  fireEvent.click(within(el).getByRole('menuitem', { name: new RegExp(`^${item}`) }));
};

/** Another desk changed the person: the server tells the page, and the page reads them again. */
async function readAgain(memberships) {
  const asked = orgService.getHeldMemberships.mock.calls.length;
  orgService.getHeldMemberships.mockResolvedValue(page(memberships));
  act(() => {
    for (const listener of live.listeners) listener.fn({ what: 'memberships', entryId: TARA });
  });
  await waitFor(() => expect(orgService.getHeldMemberships.mock.calls.length).toBe(asked + 1));
  await act(async () => {
    await Promise.resolve();
  });
}
const changedBox = async () => within(await screen.findByTestId('held-box-changed'));
// Said where the box's own press got no answer, or an answer that does not say what happened, and the page then reads a change:
// the change may be that press's own, so the box never says nothing was done, and offers no Open again.
const BILL_UNCONFIRMED = "This bill changed and we couldn't confirm whether your payment went through. Check the bill's payments before taking another payment.";
const FEE_UNCONFIRMED = "This fee changed and we couldn't confirm whether your payment went through. Check the fee's payments before taking another payment.";
const VOID_UNCONFIRMED = "This payment changed and we couldn't confirm whether it was voided. Check the bill before voiding anything else.";
const buttonsOf = (box) => box.getAllByRole('button').map((b) => b.textContent);

// October is owed; another desk records it, and November can be paid early.
const OCTOBER_OWED = () => held(1, GOLD, TODAY, false);
const OCTOBER_PAID = () => held(1, GOLD, TODAY, true);

beforeEach(() => {
  vi.resetAllMocks();
  orgService.getHeldMemberships.mockResolvedValue(page([OCTOBER_OWED()]));
  orgService.getTerminalPayments.mockReturnValue(offered());
});
afterEach(cleanup);

describe('the worst thing: a card charged for a month the box did not show', () => {
  it('a Charge box opened for October, with October paid at another desk, charges nothing; Open again is for November', async () => {
    expect(OCTOBER_OWED().billing.pay.periodIndex).toBe(0);
    expect(OCTOBER_PAID().billing.pay.periodIndex).toBe(1);
    orgService.getTerminalPayments.mockReturnValue(offered({ cardOnFile: VISA }));
    draw();
    const form = await openPay();
    await waitFor(() => expect([...howPaid(form).querySelectorAll('option')].map((o) => o.value)).toContain('card_on_file'));
    fireEvent.change(howPaid(form), { target: { value: 'card_on_file' } });
    expect(form.getByRole('button', { name: 'Charge $49.99' })).toBeTruthy();

    await readAgain([OCTOBER_PAID()]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This bill changed since you opened it. Nothing was charged.');
    expect(screen.queryByRole('button', { name: /^Charge/ })).toBeNull();
    expect(screen.queryByTestId('held-pay')).toBeNull();
    expect(orgService.chargeCardOnFile).not.toHaveBeenCalled();
    expect(buttonsOf(box)).toEqual(['Open again', 'Close']);

    // Open again: a fresh box on what is owed now, November, and its press is for November.
    fireEvent.click(box.getByRole('button', { name: 'Open again' }));
    const again = within(await screen.findByTestId('held-pay'));
    expect(again.getByText(/It is not due until 20 November 2026\./)).toBeTruthy();
    orgService.chargeCardOnFile.mockResolvedValue({ data: { charge: { id: '66666666-6666-4666-8666-000000000001', membershipId: OCTOBER_OWED().id, feeBillId: null, amountMinor: 4999, currency: 'USD', card: { brand: 'VISA', last4: '1111' }, step: 'done', outcome: 'paid', reason: null, receiptNumber: 12 } } });
    await waitFor(() => expect([...howPaid(again).querySelectorAll('option')].map((o) => o.value)).toContain('card_on_file'));
    fireEvent.change(howPaid(again), { target: { value: 'card_on_file' } });
    fireEvent.click(again.getByRole('button', { name: 'Charge $49.99' }));
    await waitFor(() => expect(orgService.chargeCardOnFile).toHaveBeenCalledTimes(1));
    expect(orgService.chargeCardOnFile.mock.calls[0][3]).toMatchObject({ periodIndex: 1, amountMinor: 4999, cardRef: REF });
  });
});

describe('Record payment keeps the bill it was opened for', () => {
  it('by hand: nothing is recorded for the next bill, and Open again sends that bill with a new key', async () => {
    orgService.changeHeldMembership.mockRejectedValueOnce({ response: { status: 422, data: { error: 'payment_refused', message: 'That payment was not recorded. Try again.' } } });
    draw();
    const form = await openPay();
    fireEvent.change(howPaid(form), { target: { value: 'cash' } });
    fireEvent.click(form.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    const first = orgService.changeHeldMembership.mock.calls[0][4];
    expect(first).toMatchObject({ periodIndex: 0, amountMinor: 4999, method: 'cash' });
    expect(await screen.findByText('That payment was not recorded. Try again.')).toBeTruthy();

    await readAgain([OCTOBER_PAID()]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This bill changed since you opened it. Nothing was recorded.');
    expect(screen.queryByTestId('held-pay')).toBeNull();
    expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1);

    orgService.changeHeldMembership.mockResolvedValue(page([held(1, GOLD, TODAY, true)]));
    fireEvent.click(box.getByRole('button', { name: 'Open again' }));
    const again = within(await screen.findByTestId('held-pay'));
    fireEvent.change(howPaid(again), { target: { value: 'cash' } });
    fireEvent.click(again.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(2));
    const second = orgService.changeHeldMembership.mock.calls[1][4];
    expect(second).toMatchObject({ periodIndex: 1, amountMinor: 4999, method: 'cash' });
    expect(second.requestKey).not.toBe(first.requestKey);
  });

  it('Take payment on Terminal: nothing is sent to the Terminal for the next bill', async () => {
    orgService.getTerminalPayments.mockReturnValue(offered({ terminals: [DESK] }));
    draw();
    const form = await openPay();
    await waitFor(() => expect([...howPaid(form).querySelectorAll('option')].map((o) => o.value)).toContain('terminal'));
    fireEvent.change(howPaid(form), { target: { value: 'terminal' } });
    expect(form.getByRole('button', { name: 'Take payment on Terminal' })).toBeTruthy();

    await readAgain([OCTOBER_PAID()]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This bill changed since you opened it. Nothing was sent to the Terminal.');
    expect(screen.queryByRole('button', { name: 'Take payment on Terminal' })).toBeNull();
    expect(orgService.startTerminalPayment).not.toHaveBeenCalled();
  });

  it('another amount left on the same bill (part paid elsewhere) is a change too; Open again starts at what is left now', async () => {
    const before = OCTOBER_OWED();
    const partPaid = { ...before, billing: { ...before.billing, pay: { ...before.billing.pay, leftMinor: 2000 }, cancel: null, bills: before.billing.bills.map((b) => ({ ...b, paidMinor: 2999 })) } };
    draw();
    const form = await openPay();
    expect(form.getByLabelText('Amount paid (USD)').value).toBe('49.99');
    await readAgain([partPaid]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This bill changed since you opened it. Nothing was recorded.');
    fireEvent.click(box.getByRole('button', { name: 'Open again' }));
    expect(within(await screen.findByTestId('held-pay')).getByLabelText('Amount paid (USD)').value).toBe('20.00');
  });

  it('nothing owed any more: no white screen, the line, and only Close', async () => {
    orgService.getHeldMemberships.mockResolvedValue(page([held(1, PACK, TODAY, false)]));
    draw();
    await openPay();
    const paidUp = held(1, PACK, TODAY, true);
    expect(paidUp.billing.pay).toBeNull();
    await readAgain([paidUp]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This bill changed since you opened it. Nothing was recorded.');
    expect(buttonsOf(box)).toEqual(['Close']);
    fireEvent.click(box.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('held-box-changed')).toBeNull();
    expect(screen.getByTestId('held-memberships')).toBeTruthy();
  });

  it('a cancelled membership whose last bill is paid elsewhere is not folded away while its box is open', async () => {
    const cancelled = held(1, GOLD, '2026-09-04', false, [[{ type: 'cancel', when: 'today' }, TODAY]]);
    expect(cancelled.view.status).toBe('cancelled');
    expect(cancelled.billing.pay).not.toBeNull();
    const settled = { ...cancelled, billing: { ...cancelled.billing, pay: null, cancel: null, bills: cancelled.billing.bills.map((b) => ({ ...b, state: 'paid', paidMinor: b.amountMinor })) } };
    orgService.getHeldMemberships.mockResolvedValue(page([cancelled]));
    draw();
    await openPay();
    await readAgain([settled]);
    expect((await changedBox()).getByRole('alert').textContent).toBe('This bill changed since you opened it. Nothing was recorded.');
  });

  it('its own press, still waiting for its answer, is not called changed when the page reads the payment it made', async () => {
    let answer;
    orgService.changeHeldMembership.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    draw();
    const form = await openPay();
    fireEvent.change(howPaid(form), { target: { value: 'cash' } });
    fireEvent.click(form.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    await readAgain([OCTOBER_PAID()]);
    expect(screen.queryByTestId('held-box-changed')).toBeNull();
    expect(screen.getByTestId('held-pay')).toBeTruthy();
    await act(async () => {
      answer(page([OCTOBER_PAID()]));
    });
    expect(await screen.findByText('$49.99 recorded. That bill is paid.')).toBeTruthy();
    expect(screen.queryByTestId('held-box-changed')).toBeNull();
  });
});

describe('Void payment, Undo mark paid and Void bill keep what they were opened for', () => {
  it('Void payment opened on one payment never voids another', async () => {
    const paidOnce = OCTOBER_PAID();
    const paymentA = paidOnce.billing.undo.paymentId;
    // Another desk voided A and recorded B: A stays on its bill, crossed out, and B is now the payment that can be voided.
    const recordedAgain = {
      ...paidOnce,
      billing: {
        ...paidOnce.billing,
        bills: paidOnce.billing.bills.map((b) => {
          const a = b.payments.find((p) => p.id === paymentA);
          if (a === undefined) return b;
          const voided = { id: a.id, amountMinor: a.amountMinor, method: a.method, paidOn: a.paidOn, by: a.by, voidedRefunds: [], receiptNumber: a.receiptNumber, voided: { reason: 'mistake', on: TODAY, by: 'Sam Owner' } };
          return { ...b, payments: [{ ...a, id: PAYMENT_B, receiptNumber: 99 }], voidedPayments: [voided] };
        }),
        undo: { kind: 'payment', paymentId: PAYMENT_B },
      },
    };
    orgService.getHeldMemberships.mockResolvedValue(page([paidOnce]));
    draw();
    fromMenu(await rowSoon(), 'More for the payment of $49.99', 'Void payment');
    const ask = within(screen.getByTestId('held-void-payment'));
    fireEvent.change(ask.getByRole('combobox'), { target: { value: 'mistake' } });

    await readAgain([recordedAgain]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This payment changed since you opened it. Nothing was voided.');
    expect(screen.queryByTestId('held-void-payment')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Void payment' })).toBeNull();
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();

    // Open again asks about B, by name, and sends B.
    orgService.changeHeldMembership.mockResolvedValue(page([recordedAgain]));
    fireEvent.click(box.getByRole('button', { name: 'Open again' }));
    const fresh = within(await screen.findByTestId('held-void-payment'));
    fireEvent.change(fresh.getByRole('combobox'), { target: { value: 'mistake' } });
    fireEvent.click(fresh.getByRole('button', { name: 'Void payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership.mock.calls[0][3]).toBe(`payments/${PAYMENT_B}/void`);
  });

  it('Void payment whose payment was voided elsewhere: the line, and only Close', async () => {
    const paidOnce = OCTOBER_PAID();
    orgService.getHeldMemberships.mockResolvedValue(page([paidOnce]));
    draw();
    fromMenu(await rowSoon(), 'More for the payment of $49.99', 'Void payment');
    expect(screen.getByTestId('held-void-payment')).toBeTruthy();
    await readAgain([{ ...paidOnce, billing: { ...paidOnce.billing, undo: null } }]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This payment changed since you opened it. Nothing was voided.');
    expect(buttonsOf(box)).toEqual(['Close']);
  });

  it('Void payment whose payment is no longer on its bill at all still says so, under the membership', async () => {
    const paidOnce = OCTOBER_PAID();
    orgService.getHeldMemberships.mockResolvedValue(page([paidOnce]));
    draw();
    fromMenu(await rowSoon(), 'More for the payment of $49.99', 'Void payment');
    const gone = { ...paidOnce, billing: { ...paidOnce.billing, bills: paidOnce.billing.bills.map((b) => ({ ...b, payments: [] })), undo: null } };
    await readAgain([gone]);
    expect((await changedBox()).getByRole('alert').textContent).toBe('This payment changed since you opened it. Nothing was voided.');
  });

  it('Undo mark paid takes back nothing once the marks have changed', async () => {
    const gold = OCTOBER_PAID();
    const marked = { ...gold, billing: { bills: [], billsNotShown: 0, pay: gold.billing.pay, cancel: null, undo: { kind: 'mark', paidPeriods: 0 } } };
    orgService.getHeldMemberships.mockResolvedValue(page([marked]));
    draw();
    fireEvent.click(within(await rowSoon()).getByRole('button', { name: 'Undo mark paid' }));
    expect(screen.getByRole('button', { name: 'Take it back' })).toBeTruthy();
    await readAgain([{ ...marked, billing: { ...marked.billing, undo: { kind: 'mark', paidPeriods: 1 } } }]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('Their payments changed since you opened this. Nothing was taken back.');
    expect(screen.queryByRole('button', { name: 'Take it back' })).toBeNull();
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
  });

  it('Void bill opened on one bill never voids the next one', async () => {
    const owing = held(1, GOLD, '2026-09-04', false);
    const [first, second] = [...owing.billing.bills].sort((a, b) => a.periodIndex - b.periodIndex);
    expect(owing.billing.cancel.billId).toBe(first.id);
    // Another desk voided the first: the next bill is the one that can be voided now.
    const nextOne = {
      ...owing,
      billing: {
        ...owing.billing,
        bills: owing.billing.bills.map((b) => (b.id === first.id ? { ...b, state: 'void', cancelled: { reason: 'mistake', on: TODAY, by: 'Sam Owner' } } : b)),
        pay: { periodIndex: second.periodIndex, covers: second.covers, leftMinor: second.amountMinor, dueOn: second.dueOn, state: 'overdue' },
        cancel: { billId: second.id },
      },
    };
    orgService.getHeldMemberships.mockResolvedValue(page([owing]));
    draw();
    fromMenu(await rowSoon(), /^More for the bill/, 'Void bill');
    const ask = within(screen.getByTestId('held-cancel-bill'));
    fireEvent.change(ask.getByLabelText('Why are you voiding it?'), { target: { value: 'mistake' } });

    await readAgain([nextOne]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This bill changed since you opened it. Nothing was voided.');
    expect(screen.queryByTestId('held-cancel-bill')).toBeNull();
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();

    orgService.changeHeldMembership.mockResolvedValue(page([nextOne]));
    fireEvent.click(box.getByRole('button', { name: 'Open again' }));
    const fresh = within(await screen.findByTestId('held-cancel-bill'));
    fireEvent.change(fresh.getByLabelText('Why are you voiding it?'), { target: { value: 'mistake' } });
    fireEvent.click(fresh.getByRole('button', { name: 'Void bill' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership.mock.calls[0][3]).toBe(`bills/${second.id}/cancel`);
  });
});

describe("a fee's boxes keep the fee and the payment they were opened for", () => {
  const FEE_ID = '55555555-5555-4555-8555-0000000000f1';
  const PAY_A = '66666666-6666-4666-8666-0000000000a1';
  const feePayment = (id) => ({ id, amountMinor: 500, method: 'cash', paidOn: '2026-10-15', by: 'Sam Owner', refunds: [], voidedRefunds: [], refundableMinor: 0, receiptNumber: 41 });
  const fee = (over = {}) => ({
    id: FEE_ID,
    fee: 'late_cancel',
    forName: 'Spin',
    on: '2026-10-14',
    amountMinor: 500,
    taxes: [],
    dueOn: '2026-10-14',
    state: 'overdue',
    waived: null,
    payments: [],
    voidedPayments: [],
    can: { pay: true, waive: true, voidPaymentId: null },
    ...over,
  });
  const withFees = (m, fees) => ({ ...m, billing: { ...m.billing, fees } });

  it("a fee's Void payment never voids a payment recorded after it", async () => {
    const gold = OCTOBER_PAID();
    const paidA = withFees(gold, [fee({ state: 'paid', payments: [feePayment(PAY_A)], can: { pay: false, waive: false, voidPaymentId: PAY_A } })]);
    const paidB = withFees(gold, [fee({ state: 'paid', payments: [feePayment(PAYMENT_B)], can: { pay: false, waive: false, voidPaymentId: PAYMENT_B } })]);
    orgService.getHeldMemberships.mockResolvedValue(page([paidA]));
    draw();
    const item = within(await rowSoon()).getByTestId('held-fee');
    fromMenu(item, /^More for the payment/, 'Void payment');
    fireEvent.change(within(screen.getByTestId('held-fee-void')).getByRole('combobox'), { target: { value: 'mistake' } });
    await readAgain([paidB]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This payment changed since you opened it. Nothing was voided.');
    expect(screen.queryByTestId('held-fee-void')).toBeNull();
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
  });

  it("a fee's Charge with no answer, the fee then paid: the line says it could not confirm, with only Close", async () => {
    const gold = OCTOBER_PAID();
    orgService.getHeldMemberships.mockResolvedValue(page([withFees(gold, [fee()])]));
    orgService.getTerminalPayments.mockReturnValue(offered({ cardOnFile: VISA }));
    orgService.chargeFeeToCardOnFile.mockRejectedValue(new Error('Network Error'));
    draw();
    const item = within(await rowSoon()).getByTestId('held-fee');
    fireEvent.click(within(item).getByRole('button', { name: 'Record payment · $5.00' }));
    const form = within(screen.getByTestId('held-fee-pay'));
    await waitFor(() => expect([...form.getByLabelText('Payment method').querySelectorAll('option')].map((o) => o.value)).toContain('card_on_file'));
    fireEvent.change(form.getByLabelText('Payment method'), { target: { value: 'card_on_file' } });
    fireEvent.click(form.getByRole('button', { name: 'Charge $5.00' }));
    await waitFor(() => expect(orgService.chargeFeeToCardOnFile).toHaveBeenCalledTimes(1));
    await readAgain([withFees(gold, [fee({ state: 'paid', payments: [feePayment(PAY_A)], can: { pay: false, waive: false, voidPaymentId: PAY_A } })])]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe(FEE_UNCONFIRMED);
    expect(buttonsOf(box)).toEqual(['Close']);
  });

  it("a fee's Record payment box, with the fee's amount changed meanwhile, records nothing; Open again is for the new amount", async () => {
    const gold = OCTOBER_PAID();
    orgService.getHeldMemberships.mockResolvedValue(page([withFees(gold, [fee()])]));
    draw();
    const item = within(await rowSoon()).getByTestId('held-fee');
    fireEvent.click(within(item).getByRole('button', { name: 'Record payment · $5.00' }));
    expect(screen.getByTestId('held-fee-pay')).toBeTruthy();
    await readAgain([withFees(gold, [fee({ amountMinor: 700 })])]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This fee changed since you opened it. Nothing was recorded.');
    orgService.changeHeldMembership.mockResolvedValue(page([withFees(gold, [fee({ amountMinor: 700 })])]));
    fireEvent.click(box.getByRole('button', { name: 'Open again' }));
    const fresh = within(await screen.findByTestId('held-fee-pay'));
    expect(fresh.getByText('Record $7.00 for the late cancel fee')).toBeTruthy();
    fireEvent.change(fresh.getByLabelText('Payment method'), { target: { value: 'cash' } });
    fireEvent.click(fresh.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership.mock.calls[0][4]).toMatchObject({ amountMinor: 700, method: 'cash' });
  });

  it("a fee's Record payment box, with the fee taken off meanwhile, says so under the membership", async () => {
    const gold = OCTOBER_PAID();
    orgService.getHeldMemberships.mockResolvedValue(page([withFees(gold, [fee()])]));
    draw();
    const item = within(await rowSoon()).getByTestId('held-fee');
    fireEvent.click(within(item).getByRole('button', { name: 'Record payment · $5.00' }));
    expect(screen.getByTestId('held-fee-pay')).toBeTruthy();
    await readAgain([withFees(gold, [])]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This fee changed since you opened it. Nothing was recorded.');
    expect(buttonsOf(box)).toEqual(['Close']);
  });
});

describe("the Terminal's Try again after a payment that was not made", () => {
  it('is not offered once the bill it was sent for is paid elsewhere, and says why', async () => {
    orgService.getTerminalPayments.mockReturnValue(offered({ terminals: [DESK] }));
    orgService.startTerminalPayment.mockResolvedValue({ data: { payment: terminalPayment() } });
    orgService.checkTerminalPayment.mockResolvedValue({ data: { payment: terminalPayment({ pickedUp: true, step: 'done', outcome: 'cancelled_on_terminal' }) } });
    draw();
    const form = await openPay();
    await waitFor(() => expect([...howPaid(form).querySelectorAll('option')].map((o) => o.value)).toContain('terminal'));
    fireEvent.change(howPaid(form), { target: { value: 'terminal' } });
    fireEvent.click(form.getByRole('button', { name: 'Take payment on Terminal' }));
    const ended = within(await screen.findByTestId('terminal-pay-ended'));
    expect(buttonsOf(ended)).toEqual(['Try again', 'Record another way', 'Back']);

    await readAgain([OCTOBER_PAID()]);
    await waitFor(() => expect(ended.queryByRole('button', { name: 'Try again' })).toBeNull());
    expect(ended.getByTestId('held-box-changed').textContent).toBe('This bill changed since this payment was sent. Check what is owed now before taking another payment.');
    expect(buttonsOf(ended)).toEqual(['Record another way', 'Back']);
    expect(orgService.startTerminalPayment).toHaveBeenCalledTimes(1);
  });
});

describe('a press whose answer was lost, then the page reads the change: never "Nothing was …"', () => {
  /** Opens Record payment, picks how, presses, and waits for the press to fail. */
  async function pressAndLose(method, button, call) {
    draw();
    const form = await openPay();
    await waitFor(() => expect([...howPaid(form).querySelectorAll('option')].map((o) => o.value)).toContain(method));
    fireEvent.change(howPaid(form), { target: { value: method } });
    fireEvent.click(form.getByRole('button', { name: button }));
    await waitFor(() => expect(call).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
  }

  it('Charge with no answer, the card in fact charged: the line says it could not confirm, with only Close', async () => {
    orgService.getTerminalPayments.mockReturnValue(offered({ cardOnFile: VISA }));
    orgService.chargeCardOnFile.mockRejectedValue(new Error('Network Error'));
    await pressAndLose('card_on_file', 'Charge $49.99', orgService.chargeCardOnFile);
    await readAgain([OCTOBER_PAID()]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe(BILL_UNCONFIRMED);
    expect(buttonsOf(box)).toEqual(['Close']);
    expect(screen.queryByText(/Nothing was/)).toBeNull();
    expect(orgService.chargeCardOnFile).toHaveBeenCalledTimes(1);
  });

  it('Take payment on Terminal with no answer, then the bill paid: the same', async () => {
    orgService.getTerminalPayments.mockReturnValue(offered({ terminals: [DESK] }));
    orgService.startTerminalPayment.mockRejectedValue(new Error('Network Error'));
    await pressAndLose('terminal', 'Take payment on Terminal', orgService.startTerminalPayment);
    await readAgain([OCTOBER_PAID()]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe(BILL_UNCONFIRMED);
    expect(buttonsOf(box)).toEqual(['Close']);
    expect(screen.queryByText(/Nothing was/)).toBeNull();
  });

  it('Record payment by hand answered with a server error, then the bill paid: the same', async () => {
    orgService.changeHeldMembership.mockRejectedValue({ response: { status: 503, data: { error: 'unavailable', message: 'The server is busy. Try again.' } } });
    await pressAndLose('cash', 'Record payment', orgService.changeHeldMembership);
    await readAgain([OCTOBER_PAID()]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe(BILL_UNCONFIRMED);
    expect(buttonsOf(box)).toEqual(['Close']);
    expect(screen.queryByText(/Nothing was/)).toBeNull();
  });

  it('Void payment with no answer, then the payment voided: the void line says it could not confirm', async () => {
    const paidOnce = OCTOBER_PAID();
    orgService.getHeldMemberships.mockResolvedValue(page([paidOnce]));
    orgService.changeHeldMembership.mockRejectedValue(new Error('Network Error'));
    draw();
    fromMenu(await rowSoon(), 'More for the payment of $49.99', 'Void payment');
    const ask = within(screen.getByTestId('held-void-payment'));
    fireEvent.change(ask.getByRole('combobox'), { target: { value: 'mistake' } });
    fireEvent.click(ask.getByRole('button', { name: 'Void payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    await readAgain([{ ...paidOnce, billing: { ...paidOnce.billing, undo: null } }]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe(VOID_UNCONFIRMED);
    expect(buttonsOf(box)).toEqual(['Close']);
    expect(screen.queryByText(/Nothing was/)).toBeNull();
  });

  it('Back, then a fresh box before the page has read the person again: the fresh box cannot confirm either', async () => {
    orgService.getTerminalPayments.mockReturnValue(offered({ cardOnFile: VISA }));
    orgService.chargeCardOnFile.mockRejectedValue(new Error('Network Error'));
    await pressAndLose('card_on_file', 'Charge $49.99', orgService.chargeCardOnFile);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(within(await rowSoon()).getByRole('button', { name: 'Record payment' }));
    await screen.findByTestId('held-pay');
    await readAgain([OCTOBER_PAID()]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe(BILL_UNCONFIRMED);
    expect(buttonsOf(box)).toEqual(['Close']);
  });

  it('once the page has read the person after the lost press, a box opened then starts fresh', async () => {
    orgService.getTerminalPayments.mockReturnValue(offered({ cardOnFile: VISA }));
    orgService.chargeCardOnFile.mockRejectedValue(new Error('Network Error'));
    await pressAndLose('card_on_file', 'Charge $49.99', orgService.chargeCardOnFile);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    // The read shows the lost press never landed: October is still owed.
    await readAgain([OCTOBER_OWED()]);
    fireEvent.click(within(await rowSoon()).getByRole('button', { name: 'Record payment' }));
    await screen.findByTestId('held-pay');
    // Then another desk records October: this box's own press was never made, so it says nothing was recorded.
    await readAgain([OCTOBER_PAID()]);
    const box = await changedBox();
    expect(box.getByRole('alert').textContent).toBe('This bill changed since you opened it. Nothing was recorded.');
    expect(buttonsOf(box)).toEqual(['Open again', 'Close']);
  });
});

describe('a press that got no answer at all says the sentence written for that moment', () => {
  it('Charge: press again to see whether the card was charged, never "check your connection"; again is the same press', async () => {
    orgService.getTerminalPayments.mockReturnValue(offered({ cardOnFile: VISA }));
    orgService.chargeCardOnFile.mockRejectedValue(new Error('Network Error'));
    draw();
    const form = await openPay();
    await waitFor(() => expect([...howPaid(form).querySelectorAll('option')].map((o) => o.value)).toContain('card_on_file'));
    fireEvent.change(howPaid(form), { target: { value: 'card_on_file' } });
    fireEvent.click(form.getByRole('button', { name: 'Charge $49.99' }));
    expect((await form.findByTestId('card-charge-said')).textContent).toBe(
      "We couldn't get an answer. Press Charge again to see whether the card was charged: it is never charged twice.",
    );
    expect(screen.queryByText(/Couldn't reach the server/)).toBeNull();
    fireEvent.click(form.getByRole('button', { name: 'Charge $49.99' }));
    await waitFor(() => expect(orgService.chargeCardOnFile).toHaveBeenCalledTimes(2));
    expect(orgService.chargeCardOnFile.mock.calls[1][3].requestKey).toBe(orgService.chargeCardOnFile.mock.calls[0][3].requestKey);
  });

  it('Take payment on Terminal: press again, the amount is not sent twice; again is the same press', async () => {
    orgService.getTerminalPayments.mockReturnValue(offered({ terminals: [DESK] }));
    orgService.startTerminalPayment.mockRejectedValue(new Error('Network Error'));
    draw();
    const form = await openPay();
    await waitFor(() => expect([...howPaid(form).querySelectorAll('option')].map((o) => o.value)).toContain('terminal'));
    fireEvent.change(howPaid(form), { target: { value: 'terminal' } });
    fireEvent.click(form.getByRole('button', { name: 'Take payment on Terminal' }));
    expect((await form.findByTestId('card-charge-said')).textContent).toBe(
      "We couldn't get an answer. Press Take payment on Terminal again: if the Terminal already shows the amount, it is not sent twice.",
    );
    expect(screen.queryByText(/Couldn't reach the server/)).toBeNull();
    fireEvent.click(form.getByRole('button', { name: 'Take payment on Terminal' }));
    await waitFor(() => expect(orgService.startTerminalPayment).toHaveBeenCalledTimes(2));
    expect(orgService.startTerminalPayment.mock.calls[1][3].requestKey).toBe(orgService.startTerminalPayment.mock.calls[0][3].requestKey);
  });
});
