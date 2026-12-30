// A person's bills in their Memberships box, and the Bills card on Memberships (spec
// Part 3 §14.2; ROADMAP 18a-i and 18a-ii).
//
// THE WORST THING THIS SCREEN COULD DO: read "Overdue" about somebody who has paid, or
// record a payment against a membership or a period other than the one on screen. So the
// first tests: each bill reads the server's own word, and a payment is sent for exactly
// the membership and period its form named.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { linesOf, pickLine, pickWay, pickedLine, wayWords } from '../../test-pickers';
import { MemoryRouter } from 'react-router-dom';
import { giveHeldMembership, heldMembershipView, heldMembershipsResponseSchema, moveHeldMembership } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getHeldMemberships: vi.fn(),
      // No Square Terminal here (18d-vi-a): Record payment offers the ways recorded by hand.
      getTerminalPayments: vi.fn(() => Promise.resolve({ data: { terminals: [], waiting: [] } })),
      giveHeldMembership: vi.fn(),
      changeHeldMembership: vi.fn(),
      // The agreement box opened by the strip (V2a) is only looked for, never answered.
      getMembershipAgreement: vi.fn(() => new Promise(() => undefined)),
      getBillSettings: vi.fn(),
      saveBillSettings: vi.fn(),
      closeAppPayment: vi.fn(),
    },
  };
});

const { asPast, billingFor, withBillCancelled, withRefund } = await import('./billingFixture');
const { orgService } = await import('../../api/orgsApi');
const MemberMemberships = (await import('./MemberMemberships')).default;
const BillSettingsCard = (await import('../../components/console/BillSettingsCard')).default;

/** What each button in a part says: its words, or a ⋯ its name. */
/** Each button by its full name: a small More ▾ says which payment or bill it is for only in its label. */
const buttonsIn = (el) => within(el).getAllByRole('button').map((b) => (b.textContent === 'More' ? b.getAttribute('aria-label') : b.textContent || b.getAttribute('aria-label')));
/** Opens a ⋯ by its name and presses the item that starts with these words. */
const fromMenu = (el, menu, item) => {
  fireEvent.click(within(el).getByRole('button', { name: menu }));
  fireEvent.click(within(el).getByRole('menuitem', { name: new RegExp(`^${item}`) }));
};
/** What a ⋯, once open, offers: each item's name, then its one line. */
const menuOf = (el, menu) => {
  fireEvent.click(within(el).getByRole('button', { name: menu }));
  return within(el).getAllByRole('menuitem').map((i) => i.textContent);
};
const BILL_MENU = /^More for the bill/;
const REFUND_ITEM = 'Note a refundYou gave some or all of it back.';
const VOID_ITEM = 'Void paymentIt was recorded by mistake. The bill is outstanding again.';

const GYM = '11111111-1111-4111-8111-111111111111';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TODAY = '2026-10-20';
const GOLD = {
  id: '22222222-2222-4222-8222-000000000001',
  name: 'Gold Monthly',
  kind: 'recurring',
  priceMinor: 4999,
  currency: 'GBP',
  termCount: 1,
  termUnit: 'month',
  packClasses: null,
  packDays: null,
  taxes: [],
};
const PACK = { ...GOLD, id: '22222222-2222-4222-8222-000000000002', name: '10 classes', kind: 'pack', termCount: null, termUnit: null, packClasses: 10, packDays: 60, priceMinor: 9000 };

/** A held membership as the server sends it, with the bills its own rules give it. */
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
const answer = (memberships, more = {}) => ({
  data: heldMembershipsResponseSchema.parse({
    today: TODAY,
    past: false,
    memberships: more.past === true ? memberships.map((m) => ({ ...m, billing: asPast(m.billing) })) : memberships,
    earlierNotShown: 0,
    types: [GOLD, PACK],
    listed: null,
    canBill: true,
    discounts: [],
    taxIncluded: false,
    ...more,
  }),
});
/** The same page for staff without the payments tick: no bill is sent. */
const withoutBills = (memberships, more = {}) => answer(memberships.map((m) => ({ ...m, billing: null })), { canBill: false, ...more });

const draw = (extra = {}) => (
  <MemoryRouter>
    <MemberMemberships gymId={GYM} entryId={ADA} name="Ada Lovelace" readOnly={false} {...extra} />
  </MemoryRouter>
);
const rowsSoon = () => screen.findAllByTestId('held-membership');
const billsOf = (row) => within(row).getAllByTestId('held-bill').map((li) => li.textContent);

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('each bill reads the word the server sent, under its own membership', () => {
  it('Paid for the one that is paid, Overdue only for the one that is owed, each under its own name', async () => {
    // Gold: paid from 4 October. The pack: given on the 10th and never paid.
    const gold = held(1, GOLD, '2026-10-04', true);
    const pack = held(2, PACK, '2026-10-10', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold, pack]));
    render(draw());
    const rows = await rowsSoon();
    const goldRow = rows.find((r) => within(r).queryByText('Gold Monthly') !== null);
    const packRow = rows.find((r) => within(r).queryByText('10 classes') !== null);
    expect(billsOf(goldRow)).toEqual(['4 Oct – 3 Nov 2026£49.99Paid£49.99Cash · 4 Oct 2026 · by Sam OwnerView receiptMore']);
    // The pack's bill holds its Record payment and its ⋯ (Void bill): they act on that bill.
    expect(billsOf(packRow)).toEqual(['Whole membership£90.00OverdueDue 10 October 2026Record paymentMore']);
    expect(within(goldRow).queryByText('Overdue')).toBeNull();
    expect(within(goldRow).queryByText('Due')).toBeNull();
    expect(within(packRow).queryByText('Paid')).toBeNull();
  });

  it('Record payment offers UPI at a gym in India, and sends it; never at a gym elsewhere (18r)', async () => {
    const pack = held(2, PACK, '2026-10-10', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([pack]));
    orgService.changeHeldMembership.mockResolvedValue(answer([pack]));
    const methodsShown = (row) =>
      wayWords(within(within(row).getByTestId('held-pay')).getByLabelText('Payment method'));
    render(draw({ gym: { country: 'GB' } }));
    const [elsewhere] = await rowsSoon();
    fireEvent.click(within(elsewhere).getByRole('button', { name: 'Record payment' }));
    expect(methodsShown(elsewhere)).toEqual(['Cash', 'Card at the desk', 'Bank transfer']);
    cleanup();

    render(draw({ gym: { country: 'IN' } }));
    const [row] = await rowsSoon();
    fireEvent.click(within(row).getByRole('button', { name: 'Record payment' }));
    expect(methodsShown(row)).toEqual(['Cash', 'UPI', 'Card at the desk', 'Bank transfer']);
    const form = within(within(row).getByTestId('held-pay'));
    fireEvent.change(form.getByLabelText('Amount paid (GBP)'), { target: { value: '40' } });
    pickWay(form.getByLabelText('Payment method'), 'upi');
    fireEvent.click(form.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership.mock.calls[0][4]).toMatchObject({ amountMinor: 4000, method: 'upi' });
  });

  it('a payment is sent for the membership and the period its form named, with the amount typed', async () => {
    const gold = held(1, GOLD, '2026-10-04', true);
    const pack = held(2, PACK, '2026-10-10', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold, pack]));
    orgService.changeHeldMembership.mockResolvedValue(answer([gold, pack]));
    render(draw());
    const rows = await rowsSoon();
    const packRow = rows.find((r) => within(r).queryByText('10 classes') !== null);
    fireEvent.click(within(packRow).getByRole('button', { name: 'Record payment' }));
    const form = within(within(packRow).getByTestId('held-pay'));
    // More than is left is caught here, and nothing is sent.
    fireEvent.change(form.getByLabelText('Amount paid (GBP)'), { target: { value: '90.01' } });
    pickWay(form.getByLabelText('Payment method'), 'cash');
    fireEvent.click(form.getByRole('button', { name: 'Record payment' }));
    expect(form.getByRole('alert').textContent).toBe('That is more than is due. £90.00 is due.');
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
    // Part of it.
    fireEvent.change(form.getByLabelText('Amount paid (GBP)'), { target: { value: '40' } });
    fireEvent.click(form.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, pack.id, 'payments', {
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      periodIndex: 0,
      amountMinor: 4000,
      method: 'cash',
    });
    expect(await screen.findByText('£40.00 recorded. £50.00 is still due.')).toBeTruthy();
  });
});

describe('what the bills show', () => {
  it('a part-paid bill says what is left, and the form starts at that', async () => {
    const pack = held(2, PACK, '2026-10-10', false);
    const bill = { ...pack.billing.bills[0], paidMinor: 4000, payments: [{ id: '66666666-6666-4666-8666-000000000009', amountMinor: 4000, method: 'bank_transfer', paidOn: '2026-10-12', by: null, refunds: [], voidedRefunds: [], refundableMinor: 0, receiptNumber: 9 }] };
    const part = { ...pack, billing: { ...pack.billing, bills: [bill], pay: { ...pack.billing.pay, leftMinor: 5000 }, cancel: null, undo: { kind: 'payment', paymentId: bill.payments[0].id } } };
    orgService.getHeldMemberships.mockResolvedValue(answer([part]));
    render(draw());
    const [row] = await rowsSoon();
    expect(billsOf(row)).toEqual(['Whole membership£90.00OverdueDue 10 October 2026£40.00 paid · £50.00 due£40.00Bank transfer · 12 Oct 2026View receiptMoreRecord payment']);
    fireEvent.click(within(row).getByRole('button', { name: 'Record payment' }));
    expect(within(row).getByLabelText('Amount paid (GBP)').value).toBe('50.00');
    expect(within(row).getByText('£50.00 is due. This only writes it in your records: no money is taken.')).toBeTruthy();
  });

  it('shows the three newest bills, and the rest behind one line that closes them again', async () => {
    // Given on 4 July and paid each month since: four bills.
    const gold = held(1, GOLD, '2026-07-04', true, [
      [{ type: 'paid', paidPeriods: 2 }, '2026-08-04'],
      [{ type: 'paid', paidPeriods: 3 }, '2026-09-04'],
      [{ type: 'paid', paidPeriods: 4 }, '2026-10-04'],
    ]);
    orgService.getHeldMemberships.mockResolvedValue(answer([{ ...gold, billing: { ...gold.billing, billsNotShown: 3 } }]));
    render(draw());
    const [row] = await rowsSoon();
    expect(billsOf(row)).toHaveLength(3);
    expect(billsOf(row)[0]).toContain('4 Oct – 3 Nov 2026');
    expect(billsOf(row).some((bill) => bill.includes('4 Jul'))).toBe(false);
    fireEvent.click(within(row).getByRole('button', { name: 'Show all 4 bills' }));
    expect(billsOf(row)).toHaveLength(4);
    expect(within(row).getByText('3 older bills are not shown.')).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: 'Show fewer bills' }));
    expect(billsOf(row)).toHaveLength(3);
    expect(within(row).queryByText('3 older bills are not shown.')).toBeNull();
    expect(within(row).getByRole('button', { name: 'Show all 4 bills' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('a membership that is over and still owes a bill is not folded away, and its bill can be paid', async () => {
    const quit = held(1, GOLD, '2026-10-04', false, [[{ type: 'cancel', when: 'today' }, '2026-10-15']]);
    const paidUp = held(2, PACK, '2026-06-01', true, [[{ type: 'cancel', when: 'today' }, '2026-07-01']]);
    orgService.getHeldMemberships.mockResolvedValue(answer([quit, paidUp]));
    render(draw());
    const rows = await rowsSoon();
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('Cancelled')).toBeTruthy();
    expect(billsOf(rows[0])).toEqual(['4 Oct – 3 Nov 2026£49.99OverdueDue 4 October 2026Record paymentMore']);
    // Its bill is paid or voided: nothing else can be done to a membership that is over.
    expect(buttonsIn(rows[0])).toEqual(['Record payment', 'More for the bill 4 Oct – 3 Nov 2026']);
    expect(menuOf(rows[0], BILL_MENU)).toEqual(['Void billNothing is outstanding for these days.']);
    expect(screen.getByRole('button', { name: 'Show 1 earlier membership' })).toBeTruthy();
  });

  it('a past member who left owing has the bill paid or cancelled, and one who paid can be refunded; nothing else', async () => {
    const owing = held(1, GOLD, '2026-10-04', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([owing], { past: true }));
    const view = render(draw());
    const [row] = await rowsSoon();
    expect(buttonsIn(row)).toEqual(['Record payment', 'More for the bill 4 Oct – 3 Nov 2026']);
    view.unmount();

    orgService.getHeldMemberships.mockResolvedValue(answer([held(1, GOLD, '2026-10-04', true)], { past: true }));
    render(draw());
    const [paid] = await rowsSoon();
    expect(buttonsIn(paid)).toEqual(['View receipt', 'More for the payment of £49.99']);
    expect(menuOf(paid, 'More for the payment of £49.99')).toEqual([REFUND_ITEM]);
    expect(billsOf(paid)[0]).toContain('Paid');
  });

  it('a gym with no live plan reads the bills and has no button', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([held(2, PACK, '2026-10-10', false)]));
    render(draw({ readOnly: true }));
    const [row] = await rowsSoon();
    expect(billsOf(row)).toHaveLength(1);
    expect(within(row).queryAllByRole('button')).toEqual([]);
  });
});

describe('a membership that is over', () => {
  it("a box opened from a payment's ⋯ gives the keys back to that ⋯ when it closes (V2b-ii)", async () => {
    const TERM = { ...GOLD, id: '22222222-2222-4222-8222-000000000003', name: 'One week', kind: 'one_time', termCount: 1, termUnit: 'week', priceMinor: 2000 };
    const owing = held(3, TERM, '2026-10-01', false);
    const bill = { ...owing.billing.bills[0], paidMinor: 500, payments: [{ id: '66666666-6666-4666-8666-000000000031', amountMinor: 500, method: 'cash', paidOn: '2026-10-19', by: 'Sam Owner', refunds: [], voidedRefunds: [], refundableMinor: 0, receiptNumber: 31 }] };
    const part = { ...owing, billing: { ...owing.billing, bills: [bill], pay: { ...owing.billing.pay, leftMinor: 1500 }, cancel: null, undo: { kind: 'payment', paymentId: bill.payments[0].id } } };
    orgService.getHeldMemberships.mockResolvedValue(answer([part], { types: [GOLD, PACK, TERM] }));
    render(draw());
    const [row] = await rowsSoon();
    fromMenu(row, 'More for the payment of £5.00', 'Void payment');
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('More for the payment of £5.00'));
  });

  it('a payment recorded on it by mistake can be voided from its own ⋯, beside Record payment, and once nothing is owed', async () => {
    // A fixed term that ended unpaid: its one bill is still owed.
    const TERM = { ...GOLD, id: '22222222-2222-4222-8222-000000000003', name: 'One week', kind: 'one_time', termCount: 1, termUnit: 'week', priceMinor: 2000 };
    const owing = held(3, TERM, '2026-10-01', false);
    expect(owing.view.status).toBe('ended');
    // Part of it recorded: the rest is owed, and that payment can be taken back.
    const bill = { ...owing.billing.bills[0], paidMinor: 500, payments: [{ id: '66666666-6666-4666-8666-000000000031', amountMinor: 500, method: 'cash', paidOn: '2026-10-19', by: 'Sam Owner', refunds: [], voidedRefunds: [], refundableMinor: 0, receiptNumber: 31 }] };
    const part = { ...owing, billing: { ...owing.billing, bills: [bill], pay: { ...owing.billing.pay, leftMinor: 1500 }, cancel: null, undo: { kind: 'payment', paymentId: bill.payments[0].id } } };
    orgService.getHeldMemberships.mockResolvedValue(answer([part], { types: [GOLD, PACK, TERM] }));
    orgService.changeHeldMembership.mockResolvedValue(answer([owing], { types: [GOLD, PACK, TERM] }));
    const view = render(draw());
    const [row] = await rowsSoon();
    expect(buttonsIn(row)).toEqual(['View receipt', 'More for the payment of £5.00', 'Record payment']);
    fromMenu(row, 'More for the payment of £5.00', 'Void payment');
    // The box opens in the middle, over the page, and names the payment it is about (below).
    expect(screen.getByRole('alertdialog').contains(screen.getByTestId('held-void-payment'))).toBe(true);
    expect(row.contains(screen.getByTestId('held-void-payment'))).toBe(false);
    const voidBox = within(screen.getByTestId('held-void-payment'));
    expect(voidBox.getByText("Void the £5.00 payment recorded on 19 October 2026 for Ada Lovelace's One week?")).toBeTruthy();
    // Nothing is sent until a reason is picked.
    fireEvent.click(voidBox.getByRole('button', { name: 'Void payment' }));
    expect(voidBox.getByRole('alert').textContent).toBe('Pick why you are voiding it.');
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
    expect(linesOf('Why are you voiding it?', voidBox)).toEqual([
      'Recorded by mistake',
      'Wrong amount',
      'Wrong person',
      'Something else',
    ]);
    pickLine('Why are you voiding it?', 'Wrong amount', voidBox);
    fireEvent.click(voidBox.getByRole('button', { name: 'Void payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, part.id, `payments/${bill.payments[0].id}/void`, { reason: 'wrong_amount' }));
    // Said where it happened: who owes what again, and what to press next.
    expect(await screen.findByText(/^Payment voided. Ada Lovelace owes £20.00 for .+ again. If they paid, record the right amount./)).toBeTruthy();
    view.unmount();

    // Settled in full: nothing is owed, it is folded away, and its Void payment is still there.
    const settled = held(3, TERM, '2026-10-01', true);
    expect(settled.billing).toMatchObject({ pay: null, undo: { kind: 'payment' } });
    orgService.getHeldMemberships.mockResolvedValue(answer([settled], { types: [GOLD, PACK, TERM] }));
    render(draw());
    fireEvent.click(await screen.findByRole('button', { name: 'Show 1 earlier membership' }));
    const [folded] = await rowsSoon();
    expect(buttonsIn(folded)).toEqual(['View receipt', 'More for the payment of £20.00']);
    expect(menuOf(folded, 'More for the payment of £20.00')).toEqual([REFUND_ITEM, VOID_ITEM]);
  });

  it('a past member is offered no Void payment: they are put back on the list first', async () => {
    const TERM = { ...GOLD, id: '22222222-2222-4222-8222-000000000003', name: 'One week', kind: 'one_time', termCount: 1, termUnit: 'week', priceMinor: 2000 };
    const settled = held(3, TERM, '2026-10-01', true);
    orgService.getHeldMemberships.mockResolvedValue(answer([{ ...settled, billing: { ...settled.billing, undo: { kind: 'payment', paymentId: settled.billing.bills[0].payments[0].id } } }], { types: [GOLD, PACK, TERM] }));
    render(draw());
    fireEvent.click(await screen.findByRole('button', { name: 'Show 1 earlier membership' }));
    const [row] = await rowsSoon();
    expect(menuOf(row, 'More for the payment of £20.00')).toEqual([REFUND_ITEM, VOID_ITEM]);
    cleanup();
    // The same page for a past member.
    orgService.getHeldMemberships.mockResolvedValue(answer([{ ...settled, billing: { ...settled.billing, undo: { kind: 'payment', paymentId: settled.billing.bills[0].payments[0].id } } }], { types: [GOLD, PACK, TERM], past: true }));
    render(draw());
    fireEvent.click(await screen.findByRole('button', { name: 'Show 1 earlier membership' }));
    const [past] = await rowsSoon();
    expect(menuOf(past, 'More for the payment of £20.00')).toEqual([REFUND_ITEM]);
  });
});

describe('one payment said back', () => {
  it('says that bill is paid, never that the membership is, while another of its bills is owed', async () => {
    // Two months owed: September's and October's.
    const gold = held(1, GOLD, '2026-09-04', false);
    expect(gold.billing.bills.map((b) => b.state)).toEqual(['overdue', 'overdue']);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    orgService.changeHeldMembership.mockResolvedValue(answer([gold]));
    render(draw());
    const [row] = await rowsSoon();
    fireEvent.click(within(row).getByRole('button', { name: 'Record payment' }));
    const form = within(within(row).getByTestId('held-pay'));
    pickWay(form.getByLabelText('Payment method'), 'cash');
    fireEvent.click(form.getByRole('button', { name: 'Record payment' }));
    expect(await screen.findByText('£49.99 recorded. That bill is paid.')).toBeTruthy();
    expect(screen.queryByText(/Gold Monthly is paid/)).toBeNull();
  });
});

describe('staff without the payments tick', () => {
  it('see what is owed as before, no bill and no Record payment, and are told who can', async () => {
    orgService.getHeldMemberships.mockResolvedValue(withoutBills([held(2, PACK, '2026-10-10', false)]));
    render(draw());
    const [row] = await rowsSoon();
    expect(within(row).getByTestId('held-payment').textContent).toBe('Payment due since 10 October 2026');
    expect([...within(row).getByTestId('held-payment').parentElement.classList].filter((c) => c.startsWith('c-held-fact-'))).toEqual(['c-held-fact-warn']);
    expect(within(row).queryByTestId('held-bills')).toBeNull();
    expect(within(row).getAllByRole('button').map((b) => b.textContent)).toEqual(['Freeze', 'Cancel membership']);
    expect(within(row).getByTestId('held-no-payments').textContent).toBe(`You can't record payments. Ask the owner to turn on "Record members' payments" for you.`);
  });

  it('are told nothing where nothing is owed, and are not offered the paid tick when adding', async () => {
    orgService.getHeldMemberships.mockResolvedValue(withoutBills([held(1, GOLD, '2026-10-04', true, [[{ type: 'cancel', when: 'period_end' }, '2026-10-10']])]));
    render(draw());
    const [row] = await rowsSoon();
    expect(within(row).queryByTestId('held-no-payments')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add membership' }));
    const form = within(screen.getByTestId('held-add'));
    pickLine('Membership type', /^10 classes/, form);
    expect(form.queryByRole('checkbox')).toBeNull();
    expect(form.getByTestId('held-add-no-payments')).toBeTruthy();
    expect(form.getByRole('button', { name: 'Add membership' }).disabled).toBe(false);
  });
});

describe('an older mark with no payment behind it', () => {
  it('is taken back as it always was: the count it goes back to', async () => {
    const gold = held(1, GOLD, '2026-10-04', true);
    const marked = { ...gold, billing: { bills: [], billsNotShown: 0, pay: gold.billing.pay, cancel: null, undo: { kind: 'mark', paidPeriods: 0 } } };
    orgService.getHeldMemberships.mockResolvedValue(answer([marked]));
    orgService.changeHeldMembership.mockResolvedValue(answer([held(1, GOLD, '2026-10-04', false)]));
    render(draw());
    const [row] = await rowsSoon();
    expect(within(row).queryByTestId('held-bills')).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Undo mark paid' }));
    fireEvent.click(within(screen.getByTestId('held-ask-undo')).getByRole('button', { name: 'Take it back' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, gold.id, 'paid', { paidPeriods: 0 }));
    expect(await screen.findByText('The last payment noted for Gold Monthly was taken back.')).toBeTruthy();
  });
});

// ── 18a-ii: Void bill, Note a refund, Void refund (18o) ─────────────────────
//
// The worst this screen could do: cancel a bill or note a refund against a membership,
// a bill or a payment other than the one on screen, or without saying what it changes.

describe('Void bill (was Cancel this bill)', () => {
  it('asks first, naming the person, the amount and what stays; sends the bill on screen with the reason picked', async () => {
    const gold = held(1, GOLD, '2026-10-04', true);
    const pack = held(2, PACK, '2026-10-10', false);
    const after = { ...pack, notCharged: true, view: { ...pack.view, payment: { state: 'paid', until: null } }, billing: withBillCancelled(pack.billing, TODAY) };
    orgService.getHeldMemberships.mockResolvedValue(answer([gold, pack]));
    orgService.changeHeldMembership.mockResolvedValue(answer([gold, after]));
    render(draw());
    const rows = await rowsSoon();
    const goldRow = rows.find((r) => within(r).queryByText('Gold Monthly') !== null);
    const packRow = rows.find((r) => within(r).queryByText('10 classes') !== null);
    // Only the membership with a bill to pay has the button.
    expect(within(goldRow).queryByRole('button', { name: BILL_MENU })).toBeNull();
    fromMenu(packRow, BILL_MENU, 'Void bill');
    const box = within(screen.getByTestId('held-cancel-bill'));
    expect(box.getByText("Void this £90.00 bill for Ada Lovelace's 10 classes?")).toBeTruthy();
    expect(
      box.getByText(
        "It is the bill. Ada Lovelace will owe nothing for it. Ada Lovelace keeps the membership and its dates. The bill stays on this page, marked Voided, with who voided it and why. This can't be undone.",
      ),
    ).toBeTruthy();
    // No reason picked: said, and nothing sent.
    fireEvent.click(box.getByRole('button', { name: 'Void bill' }));
    expect(box.getByRole('alert').textContent).toBe('Pick why you are voiding it.');
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
    pickLine('Why are you voiding it?', 'Not charging for this one', box);
    fireEvent.click(box.getByRole('button', { name: 'Void bill' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, pack.id, `bills/${pack.billing.bills[0].id}/cancel`, { reason: 'not_charging' });
    expect(await screen.findByText('That £90.00 bill was voided. Nothing is outstanding for it.')).toBeTruthy();
    // Afterwards: the bill reads Voided with who and why, the line never says Paid, and nothing is left to press for it.
    const now = (await rowsSoon()).find((r) => within(r).queryByText('10 classes') !== null);
    expect(billsOf(now)).toEqual(['Whole membership£90.00VoidedVoided 20 October 2026 by Sam Owner · Not charging for this one']);
    expect(within(now).getByTestId('held-payment').textContent).toBe('Nothing to pay');
    expect(within(now).queryByRole('button', { name: BILL_MENU })).toBeNull();
    expect(within(now).queryByRole('button', { name: 'Record payment' })).toBeNull();
  });

  it('Keep it sends nothing; a part-paid bill, a gym with no live plan and staff without the tick have no button', async () => {
    const pack = held(2, PACK, '2026-10-10', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([pack]));
    const first = render(draw());
    await screen.findByRole('button', { name: BILL_MENU });
    fromMenu(document.body, BILL_MENU, 'Void bill');
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByTestId('held-cancel-bill')).toBeNull();
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
    first.unmount();

    const bills = pack.billing.bills.map((b) => ({ ...b, paidMinor: 4000 }));
    orgService.getHeldMemberships.mockResolvedValue(answer([{ ...pack, billing: { ...pack.billing, bills, pay: { ...pack.billing.pay, leftMinor: 5000 }, cancel: null } }]));
    const second = render(draw());
    await screen.findByRole('button', { name: 'Record payment' });
    expect(screen.queryByRole('button', { name: BILL_MENU })).toBeNull();
    second.unmount();

    orgService.getHeldMemberships.mockResolvedValue(answer([pack]));
    const third = render(draw({ readOnly: true }));
    await rowsSoon();
    expect(screen.queryByRole('button', { name: BILL_MENU })).toBeNull();
    third.unmount();

    orgService.getHeldMemberships.mockResolvedValue(withoutBills([pack]));
    render(draw());
    await rowsSoon();
    expect(screen.queryByRole('button', { name: BILL_MENU })).toBeNull();
  });

  it('a past member who left owing can have the bill voided as well as paid', async () => {
    const pack = held(2, PACK, '2026-10-10', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([pack], { past: true }));
    render(draw());
    expect(await screen.findByRole('button', { name: 'Record payment' })).toBeTruthy();
    fromMenu(document.body, BILL_MENU, 'Void bill');
    expect(screen.getByTestId('held-cancel-bill').textContent).toContain('Ada Lovelace will owe nothing for it.');
  });
});

describe('Note a refund', () => {
  it('is on the payment it is for, starts at what was paid, and sends that payment with the amount, how and why', async () => {
    const gold = held(1, GOLD, '2026-10-04', true);
    const refunded = { ...gold, billing: withRefund(gold.billing, 2000) };
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    orgService.changeHeldMembership.mockResolvedValue(answer([refunded]));
    render(draw());
    const [row] = await rowsSoon();
    fromMenu(row, 'More for the payment of £49.99', 'Note a refund');
    const form = within(screen.getByTestId('held-refund-form'));
    expect(form.getByText("Note a refund for Ada Lovelace's Gold Monthly")).toBeTruthy();
    expect(
      form.getByText(
        'This is for the £49.99 paid on 4 October 2026. It only writes the refund in your records: give the money back yourself. Ada Lovelace keeps the membership and its dates: to end it, use Cancel membership.',
      ),
    ).toBeTruthy();
    expect(form.getByLabelText('Amount given back (GBP)').value).toBe('49.99');
    // More than was paid is caught here, and nothing is sent.
    fireEvent.change(form.getByLabelText('Amount given back (GBP)'), { target: { value: '50' } });
    pickWay(form.getByLabelText('How you gave it back'), 'cash');
    pickLine('Why it was refunded', 'Charged too much', form);
    fireEvent.click(form.getByRole('button', { name: 'Note refund' }));
    expect(form.getByRole('alert').textContent).toBe('That is more than can be refunded. £49.99 is the most.');
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
    fireEvent.change(form.getByLabelText('Amount given back (GBP)'), { target: { value: '20' } });
    fireEvent.click(form.getByRole('button', { name: 'Note refund' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, gold.id, `payments/${gold.billing.bills[0].payments[0].id}/refunds`, {
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      amountMinor: 2000,
      method: 'cash',
      reason: 'charged_too_much',
    });
    expect(await screen.findByText('£20.00 noted as refunded.')).toBeTruthy();
    // The bill says part went back, with the refund on its own line; the membership's dates and "Paid" line stay.
    const [now] = await rowsSoon();
    expect(billsOf(now)).toEqual([
      '4 Oct – 3 Nov 2026£49.99Part refunded£49.99Cash · 4 Oct 2026 · by Sam OwnerView receiptMore£20.00 noted as refunded.£20.00 refundedCash · 4 Oct 2026 · Charged too much · by Sam OwnerView receiptMore',
    ]);
    expect(within(now).getByTestId('held-payment').textContent).toBe('Paid · next payment due 4 November 2026');
    // A payment with a refund on it is not offered to be voided: its ⋯ offers the rest of the refund only.
    expect(menuOf(now, 'More for the payment of £49.99')).toEqual([REFUND_ITEM]);
  });

  it('a payment refunded in full has no Note a refund; Void refund asks, names the refund, asks why and sends it', async () => {
    const gold = held(1, GOLD, '2026-10-04', true);
    const refunded = { ...gold, refundedInFull: true, billing: withRefund(gold.billing, 4999) };
    orgService.getHeldMemberships.mockResolvedValue(answer([refunded]));
    orgService.changeHeldMembership.mockResolvedValue(answer([gold]));
    render(draw());
    const [row] = await rowsSoon();
    expect(within(row).getByText('Refunded')).toBeTruthy();
    // All of it went back: the line above the bills never says Paid.
    expect(within(row).getByTestId('held-payment').textContent).toBe('Refunded · next payment due 4 November 2026');
    // Nothing is left to refund or void on the payment: it has no ⋯; the refund has its own.
    expect(within(row).queryByRole('button', { name: 'More for the payment of £49.99' })).toBeNull();
    expect(menuOf(row, 'More for the refund of £49.99, receipt #9000')).toEqual(['Void refundIt was noted by mistake. It will no longer count.']);
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Void refund/ }));
    const box = within(screen.getByTestId('held-void-refund'));
    expect(box.getByText("Void the £49.99 refund noted on 4 October 2026 for Ada Lovelace's Gold Monthly?")).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: 'Void refund' }));
    expect(box.getByRole('alert').textContent).toBe('Pick why you are voiding it.');
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
    expect(linesOf('Why are you voiding it?', box)).toEqual(['Noted by mistake', 'Wrong amount', 'Something else']);
    pickLine('Why are you voiding it?', 'Noted by mistake', box);
    fireEvent.click(box.getByRole('button', { name: 'Void refund' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    const payment = refunded.billing.bills[0].payments[0];
    expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, gold.id, `payments/${payment.id}/refunds/${payment.refunds[0].id}/void`, { reason: 'mistake' });
    expect(await screen.findByText('That refund was voided.')).toBeTruthy();
  });

  it('with two refunds on one payment, voiding one says the other still counts, never that the payment counts in full, and asks in the middle', async () => {
    const gold = held(1, GOLD, '2026-10-04', true);
    const [first] = gold.billing.bills;
    const refund = (n) => ({ id: `77777777-7777-4777-8777-00000000005${String(n)}`, amountMinor: 1000, method: 'cash', refundedOn: '2026-10-05', reason: 'charged_too_much', by: 'Sam Owner', receiptNumber: 50 + n });
    const payment = { ...first.payments[0], refunds: [refund(1), refund(2)], refundableMinor: 2999 };
    const bill = { ...first, refundedMinor: 2000, payments: [payment] };
    orgService.getHeldMemberships.mockResolvedValue(answer([{ ...gold, billing: { ...gold.billing, bills: [bill], undo: null } }]));
    render(draw());
    const [row] = await rowsSoon();
    expect(menuOf(row, 'More for the refund of £10.00, receipt #51').map((line) => line.replace(/^Void refund/, ''))[0]).toBe('It was noted by mistake. It will no longer count.');
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Void refund/ }));
    const box = screen.getByTestId('held-void-refund');
    expect(screen.getByRole('alertdialog').contains(box)).toBe(true);
    expect(box.textContent).toContain('It no longer counts. The other refund on this payment still counts.');
    expect(box.textContent).not.toContain('counts in full');
  });

  it('a voided payment and a voided refund stay in their bill, crossed out, with who, when and why, and nothing to press but the receipt', async () => {
    const gold = held(1, GOLD, '2026-10-04', false);
    const voidedRefund = { id: '77777777-7777-4777-8777-000000000041', amountMinor: 2000, method: 'cash', refundedOn: '2026-10-04', reason: 'charged_too_much', by: 'Sam Owner', receiptNumber: 42, voided: { reason: 'mistake', on: '2026-10-05', by: 'Priya Desk' } };
    const voidedPayment = {
      id: '66666666-6666-4666-8666-000000000041',
      amountMinor: 4999,
      method: 'cash',
      paidOn: '2026-10-04',
      by: 'Sam Owner',
      voidedRefunds: [voidedRefund],
      receiptNumber: 41,
      voided: { reason: 'wrong_person', on: '2026-10-06', by: 'Priya Desk' },
    };
    // One voided before reasons were kept, by somebody who has since left the app.
    const older = { ...voidedPayment, id: '66666666-6666-4666-8666-000000000040', voidedRefunds: [], receiptNumber: 40, voided: { reason: null, on: '2026-10-04', by: null } };
    const bill = { ...gold.billing.bills[0], voidedPayments: [older, voidedPayment] };
    orgService.getHeldMemberships.mockResolvedValue(answer([{ ...gold, billing: { ...gold.billing, bills: [bill] } }]));
    render(draw());
    const [row] = await rowsSoon();
    expect(billsOf(row)).toEqual([
      '4 Oct – 3 Nov 2026£49.99OverdueDue 4 October 2026' +
        '£49.99Cash · 4 Oct 2026 · by Sam OwnerVoided 4 October 2026View receipt' +
        '£49.99Cash · 4 Oct 2026 · by Sam OwnerVoided 6 October 2026 by Priya Desk · Wrong personView receipt' +
        '£20.00 refundedCash · 4 Oct 2026 · Charged too much · by Sam OwnerVoided 5 October 2026 by Priya Desk · Noted by mistakeView receipt' +
        'Record paymentMore',
    ]);
    const [, struck] = within(row).getAllByTestId('held-voided-payment');
    expect(within(struck).getByText('£49.99').style.textDecoration).toBe('line-through');
    expect(within(struck).getByText('£20.00 refunded').style.textDecoration).toBe('line-through');
    expect(within(struck).getAllByRole('button').map((b) => b.textContent)).toEqual(['View receipt', 'View receipt']);
    expect(within(row).queryByTestId('held-bill-payment')).toBeNull();
  });

  it('a gym with no live plan and staff without the tick have neither button', async () => {
    const gold = held(1, GOLD, '2026-10-04', true);
    const refunded = { ...gold, billing: withRefund(gold.billing, 2000) };
    orgService.getHeldMemberships.mockResolvedValue(answer([refunded]));
    const first = render(draw({ readOnly: true }));
    await rowsSoon();
    expect(screen.getByText('Part refunded')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^More for the/ })).toBeNull();
    first.unmount();
    orgService.getHeldMemberships.mockResolvedValue(withoutBills([gold]));
    render(draw());
    await rowsSoon();
    expect(screen.queryByRole('button', { name: /^More for the/ })).toBeNull();
  });

  it('a refusal that means the page is out of date is said, and the page is read again', async () => {
    const gold = held(1, GOLD, '2026-10-04', true);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    orgService.changeHeldMembership.mockRejectedValue({ response: { status: 409, data: { error: 'refund_too_much', message: 'All of that payment has already been refunded.' } } });
    render(draw());
    const [row] = await rowsSoon();
    fromMenu(row, 'More for the payment of £49.99', 'Note a refund');
    const form = within(screen.getByTestId('held-refund-form'));
    pickWay(form.getByLabelText('How you gave it back'), 'cash');
    pickLine('Why it was refunded', 'Something else', form);
    fireEvent.click(form.getByRole('button', { name: 'Note refund' }));
    expect((await screen.findByRole('alert')).textContent).toBe('All of that payment has already been refunded.');
    await waitFor(() => expect(orgService.getHeldMemberships).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('held-refund-form')).toBeNull();
  });
});

describe('the Bills card on Memberships', () => {
  const card = () => within(screen.getByTestId('bill-settings'));

  it('shows the gym\'s days of grace with a real date, and saves the one picked', async () => {
    orgService.getBillSettings.mockResolvedValue({ data: { overdueAfterDays: 0, billDay: null, canChange: true } });
    orgService.saveBillSettings.mockResolvedValue({ data: { overdueAfterDays: 7, billDay: null, canChange: true } });
    render(<BillSettingsCard gymId={GYM} readOnly={false} />);
    await screen.findByTestId('bill-settings');
    const GRACE = 'Grace period before an unpaid bill reads Overdue';
    expect(pickedLine(GRACE, card())).toBe('None');
    expect(card().getByText("A bill due on 1 March reads Overdue from 2 March if it isn't paid.")).toBeTruthy();
    // Nothing changed: nothing to save.
    expect(card().getByRole('button', { name: 'Save' }).disabled).toBe(true);
    pickLine(GRACE, '7 days', card());
    expect(card().getByText("A bill due on 1 March reads Overdue from 9 March if it isn't paid.")).toBeTruthy();
    expect(orgService.saveBillSettings).not.toHaveBeenCalled();
    fireEvent.click(card().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.saveBillSettings).toHaveBeenCalledWith(GYM, { overdueAfterDays: 7 }));
    expect(await card().findByText('Saved.')).toBeTruthy();
    expect(card().getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });

  it('staff without the tick read it, cannot change it, and are told who can', async () => {
    orgService.getBillSettings.mockResolvedValue({ data: { overdueAfterDays: 3, billDay: null, canChange: false } });
    render(<BillSettingsCard gymId={GYM} readOnly={false} />);
    await screen.findByTestId('bill-settings');
    expect(card().getByLabelText('Grace period before an unpaid bill reads Overdue').disabled).toBe(true);
    expect(card().queryByRole('button', { name: 'Save' })).toBeNull();
    expect(card().getByText(`You can't record payments. Ask the owner to turn on "Record members' payments" for you.`)).toBeTruthy();
  });

  it('a gym with no live plan reads it and cannot change it; a save that fails says so; one that cannot be read draws nothing', async () => {
    orgService.getBillSettings.mockResolvedValue({ data: { overdueAfterDays: 3, billDay: null, canChange: true } });
    const lapsed = render(<BillSettingsCard gymId={GYM} readOnly readOnlyLine="Start a plan to change anything here." />);
    await screen.findByTestId('bill-settings');
    expect(card().getByLabelText('Grace period before an unpaid bill reads Overdue').disabled).toBe(true);
    expect(card().queryByRole('button', { name: 'Save' })).toBeNull();
    // The greyed list says why.
    expect(card().getByText('Start a plan to change anything here.')).toBeTruthy();
    lapsed.unmount();

    orgService.saveBillSettings.mockRejectedValue({ response: { status: 409, data: { error: 'gym_not_on_plan', message: 'Start a plan to change this.' } } });
    const live = render(<BillSettingsCard gymId={GYM} readOnly={false} />);
    await screen.findByTestId('bill-settings');
    pickLine('Grace period before an unpaid bill reads Overdue', '5 days', card());
    fireEvent.click(card().getByRole('button', { name: 'Save' }));
    expect((await card().findByRole('alert')).textContent).toBe('Start a plan to change this.');
    live.unmount();

    orgService.getBillSettings.mockRejectedValue(new Error('offline'));
    render(<BillSettingsCard gymId={GYM} readOnly={false} />);
    await waitFor(() => expect(orgService.getBillSettings).toHaveBeenCalledTimes(3));
    expect(screen.queryByTestId('bill-settings')).toBeNull();
  });
});

describe('a late cancel or no-show fee, under its membership (18h-i)', () => {
  const FEE_ID = '55555555-5555-4555-8555-000000000001';
  const PAY_ID = '66666666-6666-4666-8666-000000000001';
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
  const feesIn = async () => within((await rowsSoon())[0]).getByTestId('held-fees');

  it('says what the fee was for and when it was due, and Record payment sends that fee, all of it', async () => {
    const gold = withFees(held(1, GOLD, '2026-10-04', true), [fee()]);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    orgService.changeHeldMembership.mockResolvedValue(answer([gold]));
    render(draw());
    const box = await feesIn();
    const item = within(box).getByTestId('held-fee');
    expect(item.textContent).toContain('Late cancel fee');
    expect(item.textContent).toContain('£5.00');
    expect(item.textContent).toContain('Overdue');
    expect(item.textContent).toContain('One-time fee · Spin, 14 Oct');
    fireEvent.click(within(item).getByRole('button', { name: 'Record payment · £5.00' }));
    const form = within(within(item).getByTestId('held-fee-pay'));
    fireEvent.click(form.getByRole('button', { name: 'Record payment' }));
    expect(form.getByRole('alert').textContent).toBe('Choose a payment method.');
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
    pickWay(form.getByLabelText('Payment method'), 'card_at_desk');
    fireEvent.click(form.getByRole('button', { name: 'Record payment' }));
    await waitFor(() =>
      expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, gold.id, `fees/${FEE_ID}/payments`, {
        requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
        amountMinor: 500,
        method: 'card_at_desk',
      }),
    );
    expect(await screen.findByText('£5.00 recorded for the late cancel fee. Its receipt is under the fee.')).toBeTruthy();
  });

  it('Waive fee asks first, naming whose fee and what for, then sends the waive', async () => {
    const gold = withFees(held(1, GOLD, '2026-10-04', true), [fee({ fee: 'no_show', state: 'due', dueOn: TODAY })]);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    orgService.changeHeldMembership.mockResolvedValue(answer([gold]));
    render(draw());
    const item = within(await feesIn()).getByTestId('held-fee');
    expect(item.textContent).toContain('Due today');
    fireEvent.click(within(item).getByRole('button', { name: 'Waive fee' }));
    const ask = screen.getByTestId('held-fee-waive');
    expect(ask.textContent).toContain("Waive Ada Lovelace's no-show fee of £5.00?");
    expect(ask.textContent).toContain('Ada Lovelace will owe nothing for it.');
    expect(orgService.changeHeldMembership).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Waive fee' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, gold.id, `fees/${FEE_ID}/waive`, {}));
  });

  it('a paid fee shows its payment with its receipt, and Void payment sends why', async () => {
    const paid = fee({ state: 'paid', payments: [{ id: PAY_ID, amountMinor: 500, method: 'cash', paidOn: '2026-10-15', by: 'Sam Owner', refunds: [], voidedRefunds: [], refundableMinor: 0, receiptNumber: 41 }], can: { pay: false, waive: false, voidPaymentId: PAY_ID } });
    const gold = withFees(held(1, GOLD, '2026-10-04', true), [paid]);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    orgService.changeHeldMembership.mockResolvedValue(answer([gold]));
    render(draw());
    const item = within(await feesIn()).getByTestId('held-fee');
    expect(within(item).queryByRole('button', { name: /Record payment/ })).toBeNull();
    expect(within(item).queryByRole('button', { name: 'Waive fee' })).toBeNull();
    expect(within(item).getByTestId('held-fee-payment').textContent).toContain('Cash · 15 Oct 2026 · by Sam Owner');
    fromMenu(item, /^More for the payment/, 'Void payment');
    const ask = screen.getByTestId('held-fee-void');
    pickLine('Why are you voiding it?', /by mistake$/, within(ask));
    fireEvent.click(within(ask).getByRole('button', { name: 'Void payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledWith(GYM, ADA, gold.id, `fees/${FEE_ID}/payments/${PAY_ID}/void`, { reason: 'mistake' }));
  });

  it('a fee paid before they were marked Came says it is no longer owed, and its void says nothing is owed again', async () => {
    const paidOld = fee({ state: 'paid', stillOwed: false, payments: [{ id: PAY_ID, amountMinor: 500, method: 'cash', paidOn: '2026-10-15', by: 'Sam Owner', refunds: [], voidedRefunds: [], refundableMinor: 0, receiptNumber: 41 }], can: { pay: false, waive: false, voidPaymentId: PAY_ID } });
    const gold = withFees(held(1, GOLD, '2026-10-04', true), [paidOld]);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    render(draw());
    const item = within(await feesIn()).getByTestId('held-fee');
    expect(item.textContent).toContain('No longer outstanding: they were marked Came, or the class was cancelled. If you gave the money back, void the payment.');
    fromMenu(item, /^More for the payment/, 'Void payment');
    const ask = screen.getByTestId('held-fee-void');
    expect(ask.textContent).toContain('Voiding the payment takes the fee off too, so nothing is outstanding.');
    expect(ask.textContent).not.toContain('outstanding again');
  });

  it('a fee taken off after its payment was voided reads Taken off, with nothing to press', async () => {
    const removed = fee({
      state: 'removed',
      stillOwed: false,
      voidedPayments: [{ id: PAY_ID, amountMinor: 500, method: 'cash', paidOn: '2026-10-15', by: 'Sam Owner', voidedRefunds: [], receiptNumber: 41, voided: { reason: 'mistake', on: '2026-10-16', by: 'Sam Owner' } }],
      can: { pay: false, waive: false, voidPaymentId: null },
    });
    const gold = withFees(held(1, GOLD, '2026-10-04', true), [removed]);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    render(draw());
    const item = within(await feesIn()).getByTestId('held-fee');
    expect(item.textContent).toContain('Taken off');
    expect(item.textContent).toContain('No longer outstanding: they were marked Came, or the class was cancelled.');
    expect(within(item).getByTestId('held-fee-voided-payment').textContent).toContain('Voided 16 October 2026 by Sam Owner');
    expect(within(item).queryByRole('button', { name: /Record payment|Waive fee/ })).toBeNull();
  });

  it('a waived fee says who waived it and offers nothing to press', async () => {
    const gold = withFees(held(1, GOLD, '2026-10-04', true), [fee({ state: 'waived', waived: { on: '2026-10-16', by: 'Sam Owner' }, can: { pay: false, waive: false, voidPaymentId: null } })]);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    render(draw());
    const item = within(await feesIn()).getByTestId('held-fee');
    expect(item.textContent).toContain('Waived');
    expect(item.textContent).toContain('Waived 16 October 2026 by Sam Owner');
    expect(within(item).queryAllByRole('button')).toEqual([]);
  });
});

describe('no new bookings while a payment is overdue (17i)', () => {
  it("says beside the bill that the person can't book in the app, only while the server says the gym stops them", async () => {
    const pack = held(2, PACK, '2026-10-10', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([pack], { bookingsStopped: true }));
    render(draw());
    await rowsSoon();
    expect(screen.getByTestId('bookings-stopped').textContent).toBe("Ada Lovelace can't book classes or personal training in the app until the overdue payment is paid.Staff who manage the timetable can change this in Booking rules.");
    cleanup();
    orgService.getHeldMemberships.mockResolvedValue(answer([pack]));
    render(draw());
    await rowsSoon();
    expect(screen.queryByTestId('bookings-stopped')).toBeNull();
  });
});

describe('a member paying in the app (18k-ii-a)', () => {
  const PAGE = '55555555-5555-4555-8555-000000000001';
  const paying = () => {
    const m = held(1, GOLD, TODAY, false);
    return { ...m, billing: { ...m.billing, appPayment: { id: PAGE, payerName: 'Ada Lovelace', closesAt: '2026-10-20T15:42:00.000Z' } } };
  };

  it('says who is paying and when the page closes, and Close payment page closes it and says so in the same place', async () => {
    orgService.getHeldMemberships.mockResolvedValueOnce(answer([paying()])).mockResolvedValue(answer([held(1, GOLD, TODAY, false)]));
    orgService.closeAppPayment.mockResolvedValue({ data: { outcome: 'closed' } });
    render(draw({ gym: { timezone: 'America/Chicago' } }));
    const box = await screen.findByTestId('held-app-payment');
    expect(box.textContent).toContain('Ada Lovelace is paying this in the app. The payment page closes at 10:42 AM if it isn\x27t paid.');
    fireEvent.click(within(box).getByRole('button', { name: 'Close payment page' }));
    await waitFor(() => expect(orgService.closeAppPayment).toHaveBeenCalledWith(GYM, ADA, paying().id));
    expect((await screen.findByRole('status')).textContent).toBe('Payment page closed. Nothing was paid in the app.');
    expect(screen.getByTestId('held-app-payment').textContent).not.toContain('is paying this in the app');
    await waitFor(() => expect(orgService.getHeldMemberships).toHaveBeenCalledTimes(2));
  });

  it('says when it was paid just before it closed', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([paying()]));
    orgService.closeAppPayment.mockResolvedValue({ data: { outcome: 'paid' } });
    render(draw());
    fireEvent.click(within(await screen.findByTestId('held-app-payment')).getByRole('button', { name: 'Close payment page' }));
    expect((await screen.findByRole('status')).textContent).toBe('It was paid in the app before the page closed.');
  });

  it('a page that ended with money Square may have taken says to check Square, under the bill owed', async () => {
    const m = held(1, GOLD, TODAY, false);
    orgService.getHeldMemberships.mockResolvedValue(answer([{ ...m, billing: { ...m.billing, appCheck: { why: 'taken', amountMinor: 4999, on: TODAY, payerName: 'Ada Lovelace' } } }]));
    render(draw());
    expect((await screen.findByTestId('held-app-check')).textContent).toBe(
      "Square charged Ada Lovelace £49.99 in the app on 20 October 2026, but the payment wasn't applied to this bill. Review it in your Square Dashboard before taking payment again. The card on file won't be charged automatically.",
    );
    expect(within(screen.getByTestId('held-app-payment')).queryByRole('button')).toBeNull();
  });

  it("where Square named no amount in the gym's money, the line names none", async () => {
    const m = held(1, GOLD, TODAY, false);
    orgService.getHeldMemberships.mockResolvedValue(answer([{ ...m, billing: { ...m.billing, appCheck: { why: 'taken', amountMinor: null, on: TODAY, payerName: null } } }]));
    render(draw());
    expect((await screen.findByTestId('held-app-check')).textContent).toMatch(/^Square charged the member in the app on 20 October 2026, but the payment wasn't applied to this bill./);
  });

  it('Close payment page says to check Square where it may have been paid', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([paying()]));
    orgService.closeAppPayment.mockResolvedValue({ data: { outcome: 'check' } });
    render(draw());
    fireEvent.click(within(await screen.findByTestId('held-app-payment')).getByRole('button', { name: 'Close payment page' }));
    expect((await screen.findByRole('status')).textContent).toBe("Square may have charged this payment, but it wasn't applied to the bill. Review it in your Square Dashboard before taking payment again.");
  });

  it('a read-only page says it with no button', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([paying()]));
    render(draw({ readOnly: true }));
    const box = await screen.findByTestId('held-app-payment');
    expect(box.textContent).toContain('is paying this in the app');
    expect(within(box).queryByRole('button')).toBeNull();
  });
});

describe('a member paying a fee in the app (18k-ii-b)', () => {
  const PAGE = '55555555-5555-4555-8555-000000000002';
  const FEE_ID = '55555555-5555-4555-8555-000000000003';
  const OPEN = { id: PAGE, payerName: 'Ada Lovelace', closesAt: '2026-10-20T15:42:00.000Z' };
  const fee = (over = {}) => ({
    id: FEE_ID,
    fee: 'no_show',
    forName: 'Spin',
    on: '2026-10-19',
    amountMinor: 1000,
    taxes: [],
    dueOn: '2026-10-19',
    state: 'due',
    waived: null,
    payments: [],
    voidedPayments: [],
    can: { pay: true, waive: true, voidPaymentId: null },
    ...over,
  });
  const withFee = (over = {}) => {
    const m = held(1, GOLD, '2026-10-04', true);
    return { ...m, billing: { ...m.billing, fees: [fee(over)] } };
  };

  it('says under the fee who is paying it, and Close payment page closes it and says so there', async () => {
    orgService.getHeldMemberships.mockResolvedValueOnce(answer([withFee({ appPayment: OPEN })])).mockResolvedValue(answer([withFee()]));
    orgService.closeAppPayment.mockResolvedValue({ data: { outcome: 'closed' } });
    render(draw({ gym: { timezone: 'America/Chicago' } }));
    const box = within(await screen.findByTestId('held-fee')).getByTestId('held-fee-app-payment');
    expect(box.textContent).toContain('Ada Lovelace is paying this fee in the app. The payment page closes at 10:42 AM if it isn\x27t paid.');
    // It is the fee's, so nothing is said above the bills.
    expect(screen.queryByTestId('held-app-payment')).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Close payment page' }));
    await waitFor(() => expect(orgService.closeAppPayment).toHaveBeenCalledWith(GYM, ADA, withFee().id));
    expect((await screen.findByRole('status')).textContent).toBe('Payment page closed. Nothing was paid in the app.');
    expect(screen.getByTestId('held-fee').textContent).not.toContain('is paying this fee in the app');
  });

  it('Close payment page under a fee Square may have been paid for says to check Square, naming the fee', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([withFee({ appPayment: OPEN })]));
    orgService.closeAppPayment.mockResolvedValue({ data: { outcome: 'check' } });
    render(draw());
    fireEvent.click(within(await screen.findByTestId('held-fee-app-payment')).getByRole('button', { name: 'Close payment page' }));
    expect((await screen.findByRole('status')).textContent).toBe("Square may have charged this payment, but it wasn't applied to the fee. Review it in your Square Dashboard before taking payment again.");
  });

  it('a no-show fee Square took money for says to check Square; a freeze fee also says the card on file will not be charged', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([withFee({ appCheck: { why: 'taken', amountMinor: 1000, on: TODAY, payerName: 'Ada Lovelace' } })]));
    const { unmount } = render(draw());
    expect((await screen.findByTestId('held-fee-app-check')).textContent).toBe(
      "Square charged Ada Lovelace £10.00 in the app on 20 October 2026, but the payment wasn't applied to this fee. Review it in your Square Dashboard before taking payment again.",
    );
    expect(within(screen.getByTestId('held-fee-app-payment')).queryByRole('button')).toBeNull();
    unmount();
    orgService.getHeldMemberships.mockResolvedValue(
      answer([withFee({ fee: 'freeze', of: 'membership', forName: 'Gold Monthly', on: '2026-10-01', to: '2026-10-31', appCheck: { why: 'unknown', amountMinor: null, on: TODAY, payerName: 'Ada Lovelace' } })]),
    );
    render(draw());
    expect((await screen.findByTestId('held-fee-app-check')).textContent).toBe(
      "Square didn't confirm Ada Lovelace's payment in the app on 20 October 2026, so they may have been charged. Review it in your Square Dashboard before taking payment again. The card on file won't be charged automatically.",
    );
  });

  it('while a page is open on the membership, Record payment is offered nowhere on it: only Close payment page', async () => {
    const m = held(1, GOLD, TODAY, false);
    const owing = (over) => answer([{ ...m, billing: { ...m.billing, fees: [fee(over)] } }]);
    orgService.getHeldMemberships.mockResolvedValue(owing({}));
    const { unmount } = render(draw());
    expect(within((await rowsSoon())[0]).getAllByRole('button', { name: /^Record payment/ }).length).toBeGreaterThan(0);
    unmount();
    orgService.getHeldMemberships.mockResolvedValue(owing({ appPayment: OPEN, can: { pay: false, waive: false, voidPaymentId: null } }));
    render(draw());
    const row = (await rowsSoon())[0];
    expect(within(row).queryByRole('button', { name: /^Record payment/ })).toBeNull();
    expect(within(row).queryByRole('button', { name: 'Waive fee' })).toBeNull();
    expect(within(row).getByRole('button', { name: 'Close payment page' })).toBeTruthy();
  });

  it('a fee taken off while it is being paid says it comes off once the page closes', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([withFee({ stillOwed: false, appPayment: OPEN })]));
    render(draw({ readOnly: true }));
    const item = await screen.findByTestId('held-fee');
    expect(item.textContent).toContain('They were marked Came, or the class was cancelled. It comes off once their payment page in the app closes, if nothing was paid.');
    expect(item.textContent).not.toContain('No longer outstanding');
    expect(within(item).getByTestId('held-fee-app-payment').textContent).toContain('is paying this fee in the app');
    expect(within(within(item).getByTestId('held-fee-app-payment')).queryByRole('button')).toBeNull();
  });
});

describe('the strip under the name (V2a) and this box', () => {
  const ask = (n, more) => ({ n, ...more });
  const FEE = '55555555-5555-4555-8555-000000000009';
  const owedFee = {
    id: FEE,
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
  };

  it('hands the page the answer it drew, for this person', async () => {
    const answerOf = answer([held(1, GOLD, '2026-10-04', false)]);
    orgService.getHeldMemberships.mockResolvedValue(answerOf);
    const onHeld = vi.fn();
    render(draw({ onHeld }));
    await rowsSoon();
    // Handed over once drawn, after the rows: waited for, never read before it.
    await waitFor(() => expect(onHeld.mock.calls.at(-1)?.[0]).not.toBeNull());
    const last = onHeld.mock.calls.at(-1)[0];
    expect(last.entryId).toBe(ADA);
    expect(last.memberships.map((m) => m.id)).toEqual(answerOf.data.memberships.map((m) => m.id));
  });

  it("Record payment opens this box's own Record payment under that membership, once a press", async () => {
    const gold = held(1, GOLD, '2026-10-04', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    const press = (n) => draw({ stripAsk: ask(n, { what: 'pay', membershipId: gold.id, feeBillId: null }) });
    const { rerender } = render(draw({ stripAsk: null }));
    const [row] = await rowsSoon();
    rerender(press(1));
    expect(within(row).getByTestId('held-pay')).toBeTruthy();
    // Closed with Back, the same press does not open it again; a new press does.
    fireEvent.click(within(within(row).getByTestId('held-pay')).getByRole('button', { name: 'Cancel' }));
    expect(within(row).queryByTestId('held-pay')).toBeNull();
    rerender(press(1));
    expect(within(row).queryByTestId('held-pay')).toBeNull();
    rerender(press(2));
    expect(within(row).getByTestId('held-pay')).toBeTruthy();
  });

  it('drawn afresh (after Edit, or for another record), the box does not act on the press it was drawn with', async () => {
    const gold = held(1, GOLD, '2026-10-04', false);
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    render(draw({ stripAsk: ask(1, { what: 'pay', membershipId: gold.id, feeBillId: null }) }));
    const [row] = await rowsSoon();
    expect(within(row).queryByTestId('held-pay')).toBeNull();
    cleanup();
    render(draw({ stripAsk: ask(3, { what: 'add' }) }));
    await rowsSoon();
    expect(screen.queryByTestId('held-add')).toBeNull();
  });

  it("a fee's Record payment opens that fee's own form", async () => {
    const m = held(1, GOLD, '2026-10-04', true);
    const gold = { ...m, billing: { ...m.billing, fees: [owedFee] } };
    orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
    const { rerender } = render(draw({ stripAsk: null }));
    await rowsSoon();
    rerender(draw({ stripAsk: ask(1, { what: 'pay', membershipId: gold.id, feeBillId: FEE }) }));
    expect(within(screen.getByTestId('held-fee')).getByTestId('held-fee-pay')).toBeTruthy();
  });

  // 33e: a person's page gives this box a place under the strip.
  describe('Record payment opens where it was pressed', () => {
    let slot;
    beforeEach(() => {
      slot = document.createElement('div');
      document.body.append(slot);
    });
    afterEach(() => slot.remove());
    const gold = held(1, GOLD, '2026-10-04', false);
    const goldPaid = held(1, GOLD, '2026-10-04', true);
    const pack = held(2, PACK, '2026-10-01', false);
    const DONE = '£49.99 recorded. That bill is paid.';
    const payCash = (box) => {
      fireEvent.click(within(box).getByRole('radio', { name: 'Cash' }));
      fireEvent.click(within(within(box).getByTestId('held-pay')).getByRole('button', { name: 'Record payment' }));
    };
    const billOf = (row) => within(row).getAllByTestId('held-bill')[0];

    it('in the strip: under the strip and nowhere else, its buttons with it, and what it did is said there', async () => {
      orgService.getHeldMemberships.mockResolvedValue(answer([gold, pack]));
      const { rerender } = render(draw({ stripAsk: null, paySlot: slot }));
      const rows = await rowsSoon();
      expect(slot.textContent).toBe('');
      rerender(draw({ paySlot: slot, stripAsk: ask(1, { what: 'pay', membershipId: gold.id, feeBillId: null }) }));
      expect(screen.getAllByTestId('held-pay')).toHaveLength(1);
      const form = within(within(slot).getByTestId('held-pay'));
      expect(form.getAllByRole('button').map((b) => b.textContent)).toEqual(['Record payment', 'Cancel']);
      for (const row of rows) expect(within(row).queryByTestId('held-pay')).toBeNull();
      orgService.changeHeldMembership.mockResolvedValue(answer([goldPaid, pack]));
      payCash(slot);
      await waitFor(() => expect(within(slot).queryByTestId('held-pay')).toBeNull());
      expect(orgService.changeHeldMembership.mock.calls[0].slice(2, 4)).toEqual([gold.id, 'payments']);
      expect(within(slot).getByRole('status').textContent).toBe(DONE);
      expect(screen.getAllByText(DONE)).toHaveLength(1);
    });

    it('in the strip, refused: said there, over the form that is still open', async () => {
      orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
      orgService.changeHeldMembership.mockRejectedValue({ response: { status: 409, data: { error: 'payment_too_much', message: 'That is more than is left on this bill.' } } });
      const { rerender } = render(draw({ stripAsk: null, paySlot: slot }));
      await rowsSoon();
      rerender(draw({ paySlot: slot, stripAsk: ask(1, { what: 'pay', membershipId: gold.id, feeBillId: null }) }));
      payCash(slot);
      expect((await within(slot).findByRole('alert')).textContent).toBe('That is more than is left on this bill.');
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    });

    it('on a bill: inside that bill, and what it did stays there', async () => {
      orgService.getHeldMemberships.mockResolvedValue(answer([gold, pack]));
      render(draw({ paySlot: slot }));
      const [first, second] = await rowsSoon();
      fireEvent.click(within(billOf(first)).getByRole('button', { name: 'Record payment' }));
      expect(within(billOf(first)).getByTestId('held-pay')).toBeTruthy();
      expect(slot.textContent).toBe('');
      expect(within(second).queryByTestId('held-pay')).toBeNull();
      orgService.changeHeldMembership.mockResolvedValue(answer([goldPaid, pack]));
      payCash(billOf(first));
      expect((await within(billOf(first)).findByRole('status')).textContent).toBe(DONE);
      expect(screen.getAllByText(DONE)).toHaveLength(1);
    });

    it('on a bill while the strip has its form open: the form moves to that bill, for that membership', async () => {
      orgService.getHeldMemberships.mockResolvedValue(answer([gold, pack]));
      const { rerender } = render(draw({ stripAsk: null, paySlot: slot }));
      const [, second] = await rowsSoon();
      rerender(draw({ paySlot: slot, stripAsk: ask(1, { what: 'pay', membershipId: gold.id, feeBillId: null }) }));
      fireEvent.click(within(billOf(second)).getByRole('button', { name: 'Record payment' }));
      expect(slot.textContent).toBe('');
      expect(within(billOf(second)).getByLabelText('Amount paid (GBP)').value).toBe('90.00');
    });

    it('Cancel gives the keys back to the button it was opened with', async () => {
      const strip = document.createElement('div');
      strip.append(document.createElement('button'));
      slot.before(strip);
      orgService.getHeldMemberships.mockResolvedValue(answer([gold, pack]));
      const { rerender } = render(draw({ stripAsk: null, paySlot: slot }));
      const [, second] = await rowsSoon();
      const cancel = (el) => fireEvent.click(within(within(el).getByTestId('held-pay')).getByRole('button', { name: 'Cancel' }));
      rerender(draw({ paySlot: slot, stripAsk: ask(1, { what: 'pay', membershipId: gold.id, feeBillId: null }) }));
      cancel(slot);
      expect(document.activeElement).toBe(strip.firstChild);
      fireEvent.click(within(billOf(second)).getByRole('button', { name: 'Record payment' }));
      cancel(billOf(second));
      expect(document.activeElement).toBe(within(billOf(second)).getByRole('button', { name: 'Record payment' }));
      strip.remove();
    });

    it('for a fee named in the strip: that fee, under the strip', async () => {
      const withFee = { ...goldPaid, billing: { ...goldPaid.billing, fees: [owedFee] } };
      orgService.getHeldMemberships.mockResolvedValue(answer([withFee]));
      const { rerender } = render(draw({ stripAsk: null, paySlot: slot }));
      await rowsSoon();
      rerender(draw({ paySlot: slot, stripAsk: ask(1, { what: 'pay', membershipId: withFee.id, feeBillId: FEE }) }));
      expect(within(slot).getByTestId('held-fee-pay')).toBeTruthy();
      expect(within(screen.getByTestId('held-fee')).queryByTestId('held-fee-pay')).toBeNull();
    });

    it('something else done after it: its line is said where that is, never under the strip', async () => {
      orgService.getHeldMemberships.mockResolvedValue(answer([gold]));
      const { rerender } = render(draw({ stripAsk: null, paySlot: slot }));
      await rowsSoon();
      rerender(draw({ paySlot: slot, stripAsk: ask(1, { what: 'pay', membershipId: gold.id, feeBillId: null }) }));
      orgService.changeHeldMembership.mockResolvedValue(answer([goldPaid]));
      payCash(slot);
      await within(slot).findByRole('status');
      fireEvent.click(screen.getByRole('button', { name: 'Freeze' }));
      expect(slot.textContent).toBe('');
      fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Freeze/ }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(slot.textContent).toBe('');
      expect(within(screen.getByTestId('held-memberships')).getByRole('status')).toBeTruthy();
    });
  });

  it('Add membership opens the Add form', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([]));
    const { rerender } = render(draw({ stripAsk: null }));
    await screen.findByTestId('held-memberships');
    expect(screen.queryByTestId('held-add')).toBeNull();
    rerender(draw({ stripAsk: ask(1, { what: 'add' }) }));
    expect(screen.getByTestId('held-add')).toBeTruthy();
  });

  it("Sign agreement opens that membership's agreement box", async () => {
    const gold = { ...held(1, GOLD, '2026-10-04', true), agreementAsked: true };
    orgService.getHeldMemberships.mockResolvedValue(answer([gold], { agreementInUse: true }));
    const { rerender } = render(draw({ stripAsk: null }));
    await rowsSoon();
    expect(screen.queryByRole('dialog', { name: 'Sign the agreement' })).toBeNull();
    rerender(draw({ stripAsk: ask(1, { what: 'agreement', membershipId: gold.id }) }));
    expect(screen.getByRole('dialog', { name: 'Sign the agreement' })).toBeTruthy();
  });

  it('a press for a membership that is not theirs opens nothing', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([held(1, GOLD, '2026-10-04', false)]));
    const { rerender } = render(draw({ stripAsk: null }));
    const [row] = await rowsSoon();
    rerender(draw({ stripAsk: ask(1, { what: 'pay', membershipId: '44444444-4444-4444-8444-000000000009', feeBillId: null }) }));
    expect(within(row).queryByTestId('held-pay')).toBeNull();
  });
});
