// A membership's bills as a year of months, on a person's page (ROADMAP 33e-ii; spec Part 3 §17.15).
//
// THE WORST THING THIS SCREEN COULD DO: say a month is Paid while a bill in it is still owed, or leave the bill owed with no
// button on the page to pay it. So those are the first tests; then each way onto an older bill, which the page is not sent and
// reads by its year: the arrows, a link from another page, and a press after another desk changed it.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { billMonth, cardChargeSchema, giveHeldMembership, heldMembershipView, memberBillsYearResponseSchema, moveHeldMembership, terminalPaymentSchema } from '@app/shared';
import { heldAnswer, billingFor } from './billingFixture';
import { answered, pickLine, pickWay } from '../../test-pickers';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getHeldMemberships: vi.fn(),
      getMembershipBillsOfYear: vi.fn(),
      getTerminalPayments: vi.fn(() => Promise.resolve({ data: { terminals: [], waiting: [] } })),
      changeHeldMembership: vi.fn(),
      chargeCardOnFile: vi.fn(),
      startTerminalPayment: vi.fn(),
      checkTerminalPayment: vi.fn(),
      getMembershipAgreement: vi.fn(() => new Promise(() => undefined)),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const MemberMemberships = (await import('./MemberMemberships')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TODAY = '2026-10-20';
const DAY = 86_400_000;
const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const GOLD = { id: '22222222-2222-4222-8222-000000000001', name: 'Gold Monthly', kind: 'recurring', priceMinor: 4999, currency: 'GBP', termCount: 1, termUnit: 'month', packClasses: null, packDays: null, taxes: [] };
const WEEK = { ...GOLD, id: '22222222-2222-4222-8222-000000000002', name: 'Weekly', termUnit: 'week', priceMinor: 1200 };
const YEAR = { ...GOLD, id: '22222222-2222-4222-8222-000000000003', name: 'Yearly', termUnit: 'year', priceMinor: 48000 };
const PACK = { ...GOLD, id: '22222222-2222-4222-8222-000000000004', name: '10 classes', kind: 'pack', termCount: null, termUnit: null, packClasses: 10, packDays: 60, priceMinor: 9000 };

/** A membership from `startsOn`, its first `paid` periods paid as each began (`dayOf`), with every bill it has: one opened as
 *  each period began, up to today. */
function held(n, type, startsOn, paid, dayOf = (i) => addDays(startsOn, i * 7)) {
  const made = giveHeldMembership(type, startsOn, paid > 0, startsOn);
  if (!made.ok) throw new Error(made.reason);
  let m = made.membership;
  for (let i = 1; i < paid; i += 1) {
    const move = moveHeldMembership(m, { type: 'paid', paidPeriods: i + 1 }, dayOf(i));
    if (!move.ok) throw new Error('refused');
    m = move.membership;
  }
  const ranOn = Array.from({ length: 60 }, (_, i) => dayOf(i)).filter((day) => day <= TODAY);
  const { priceMinor, currency, termCount, termUnit, packClasses, packDays, kind } = type;
  return {
    id: `44444444-4444-4444-8444-00000000000${String(n)}`,
    typeId: type.id,
    typeName: type.name,
    kind,
    priceMinor,
    currency,
    termCount,
    termUnit,
    packClasses,
    packDays,
    startsOn,
    frozenOn: m.frozenOn,
    classesLeft: m.classesLeft,
    fromList: false,
    notCharged: false,
    refundedInFull: false,
    discount: null,
    taxes: [],
    view: heldMembershipView(m, TODAY),
    billing: billingFor(n, made.membership, m, priceMinor, TODAY, 'Sam Owner', type.kind === 'recurring' ? ranOn : []),
  };
}
/** The same as the page is sent it: the newest twelve bills and the one to be paid, with every month. */
const sent = (m) => {
  const all = m.billing.bills;
  const bills = all.filter((b, i) => i < 12 || b.periodIndex === m.billing.pay?.periodIndex);
  return { ...m, billing: { ...m.billing, bills, allBills: all, billsNotShown: all.length - bills.length } };
};
const answer = (memberships, more = {}) => ({
  data: heldAnswer({ today: TODAY, past: false, memberships, earlierNotShown: 0, types: [GOLD, WEEK, YEAR, PACK], listed: null, canBill: true, discounts: [], taxIncluded: false, ...more }),
});
const yearOf = (m, year) => ({ data: memberBillsYearResponseSchema.parse({ membershipId: m.id, year: Number(year), bills: m.billing.bills.filter((b) => billMonth(b).startsWith(String(year))) }) });
/** The server's refusal, as the page gets it. */
const refusedBy = (status, error, message = '') => Object.assign(new Error(error), { response: { status, data: { error, message } } });
/** The same membership with one of its bills changed. */
const withBill = (m, id, over) => ({ ...m, billing: { ...m.billing, bills: m.billing.bills.map((b) => (b.id === id ? { ...b, ...over(b) } : b)) } });
/** As `sent`, with one older bill the server always sends: one with something to see to. */
const sentWith = (m, id) => {
  const page = sent(m);
  return { ...page, billing: { ...page.billing, bills: [...page.billing.bills, m.billing.bills.find((b) => b.id === id)], billsNotShown: page.billing.billsNotShown - 1 } };
};
const CHARGEBACK = { id: '77777777-7777-4777-8777-000000000002', amountMinor: 1200, currency: 'GBP', state: 'EVIDENCE_REQUIRED', reason: 'DUPLICATE', dueOn: '2026-11-14', duePassed: false, card: null, stops: true };
/** The server's year read, over these memberships' whole bills. */
const serveYears = (...all) =>
  orgService.getMembershipBillsOfYear.mockImplementation((_gym, _entry, id, asked) => {
    const m = all.find((x) => x.id === id);
    if (asked.year !== undefined) return Promise.resolve(yearOf(m, asked.year));
    const bill = m.billing.bills.find((b) => b.payments.some((p) => p.id === asked.paymentId));
    return bill === undefined ? Promise.reject(refusedBy(404, 'held_membership_not_found')) : Promise.resolve(yearOf(m, billMonth(bill).slice(0, 4)));
  });

const draw = (extra = {}) =>
  render(
    <MemoryRouter>
      <MemberMemberships gymId={GYM} entryId={ADA} name="Ada Lovelace" readOnly={false} {...extra} />
    </MemoryRouter>,
  );
const rowSoon = () => screen.findByTestId('held-membership');
const bills = () => screen.getAllByTestId('held-bill');
const months = () => screen.getAllByRole('button').filter((b) => b.dataset.month !== undefined);
const says = () => months().map((b) => b.getAttribute('aria-label'));
const month = (name) => screen.getByRole('button', { name: new RegExp(`^${name},`) });
const pressed = () => months().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.month);
const openLines = () => bills().filter((b) => within(b).queryByRole('button', { expanded: true }) !== null).map((b) => within(b).getByRole('heading').textContent);

/** Weekly from Monday 6 October 2025: 55 bills over two years. */
const weekly = (paid) => held(1, WEEK, '2025-10-06', paid);
/** Monthly from 4 March 2026. */
const monthly = (paid) => held(1, GOLD, '2026-03-04', paid, (i) => (i > 9 ? '2027-01-04' : `2026-${String(3 + i).padStart(2, '0')}-04`));

beforeEach(() => {
  vi.resetAllMocks();
  orgService.getTerminalPayments.mockResolvedValue({ data: { terminals: [], waiting: [] } });
  orgService.getMembershipAgreement.mockReturnValue(new Promise(() => undefined));
});
afterEach(cleanup);

// Kd, 2026-12-30: two memberships "are mixed visually for human eyes".
describe('two memberships are two boxes', () => {
  const cards = () => [...screen.getByTestId('held-memberships').parentElement.querySelectorAll('.c-card')];

  /** The line its name stands on: orange for one in use, not for one that is over. */
  const nameLine = (row, typeName) => {
    const name = within(row).getByRole('heading', { level: 4, name: typeName });
    expect(name.className).toBe('c-held-name');
    return name.parentElement.className;
  };

  it('each has a box of its own, with its name as the title, and its bills say whose they are', async () => {
    const [week, gold] = [weekly(54), held(2, GOLD, '2026-03-04', 8, (i) => (i > 9 ? '2027-01-04' : `2026-${String(3 + i).padStart(2, '0')}-04`))];
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(week), sent(gold)]));
    draw();
    await screen.findAllByTestId('held-membership');
    const rows = screen.getAllByTestId('held-membership');
    expect(rows).toHaveLength(2);
    // The heading's box, then one for each: neither is inside another.
    expect(cards()).toHaveLength(3);
    expect(within(cards()[0]).getByRole('button', { name: 'Add membership' })).toBeTruthy();
    expect(cards().slice(1)).toEqual(rows);
    expect(cards().some((c) => c.parentElement.closest('.c-card') !== null)).toBe(false);
    for (const [row, m] of [[rows[0], week], [rows[1], gold]]) {
      expect(nameLine(row, m.typeName)).toBe('c-held-top');
      const over = within(row).getByRole('heading', { level: 5, name: `Bills for ${m.typeName}` });
      expect(within(over).getByText(m.typeName).className).toBe('c-held-whose');
      expect(within(row).getByRole('group', { name: `Bills for ${m.typeName} in 2026` })).toBeTruthy();
      expect(within(row).getByRole('button', { name: 'Cancel membership' })).toBeTruthy();
    }
  });

  it('one membership is one box with its heading, as it was', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(weekly(54))]));
    draw();
    const row = await rowSoon();
    expect(cards()).toHaveLength(1);
    expect(cards()[0].contains(row)).toBe(true);
    expect(within(row).getByRole('heading', { level: 5, name: 'Bills' })).toBeTruthy();
    expect(nameLine(row, WEEK.name)).toBe('c-held-top');
  });

  it('on the page of a past member no name is orange, as none is in use', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(weekly(54))], { past: true }));
    draw();
    expect(nameLine(await rowSoon(), WEEK.name)).toBe('c-held-top c-held-top-over');
  });
});

describe('a bill still owed is never hidden', () => {
  it('the worst thing: a month with one week owed among its paid ones says so, never Paid, and the page opens on that bill with its Record payment', async () => {
    const m = weekly(54);
    const october = m.billing.bills.filter((b) => billMonth(b) === '2026-10');
    expect(october.map((b) => b.state)).toEqual(['overdue', 'paid', 'paid']);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw();
    await rowSoon();
    expect(month('October 2026').getAttribute('aria-label')).toBe('October 2026, 1 overdue');
    expect(month('October 2026').className).toContain('c-bills-m-red');
    expect(says().filter((s) => s.includes('paid'))).toHaveLength(9);
    expect(pressed()).toEqual(['2026-10']);
    expect(bills()).toHaveLength(3);
    expect(openLines()).toEqual(['19 Oct – 25 Oct 2026']);
    expect(within(bills()[0]).getByRole('button', { name: 'Record payment' })).toBeTruthy();
  });

  it('with several months owed the oldest is on view; on any other month Record payment is under the bills, and brings its own back', async () => {
    const m = monthly(4);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw();
    const row = await rowSoon();
    expect(says()).toEqual(['March 2026, Paid', 'April 2026, Paid', 'May 2026, Paid', 'June 2026, Paid', 'July 2026, Overdue', 'August 2026, Overdue', 'September 2026, Overdue', 'October 2026, Overdue']);
    expect(pressed()).toEqual(['2026-07']);
    fireEvent.click(month('April 2026'));
    expect(bills()).toHaveLength(1);
    expect(bills()[0].textContent).toContain('4 Apr – 3 May 2026');
    // One button for it, outside the bill on view, which is paid.
    const button = within(row).getByRole('button', { name: 'Record payment' });
    expect(bills()[0].contains(button)).toBe(false);
    fireEvent.click(button);
    expect(pressed()).toEqual(['2026-07']);
    expect(within(bills()[0]).getByTestId('held-pay')).toBeTruthy();
    expect(bills()[0].textContent).toContain('4 Jul – 3 Aug 2026');
    // Another month pressed with the form open: the bill it is for stays, form and all.
    fireEvent.click(month('April 2026'));
    expect(bills().map((b) => b.textContent.slice(0, 5))).toEqual(['4 Jul', '4 Apr']);
    expect(within(bills()[0]).getByTestId('held-pay')).toBeTruthy();
    // Sent for July with April still on view: said on July's bill, and July is on view again.
    orgService.changeHeldMembership.mockResolvedValue(answer([sent(monthly(5))]));
    pickWay(screen.getByLabelText('Payment method'), 'cash');
    fireEvent.click(within(screen.getByTestId('held-pay')).getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership.mock.calls[0]?.[4]).toMatchObject({ periodIndex: 4 }));
    await waitFor(() => expect(month('July 2026').getAttribute('aria-label')).toBe('July 2026, Paid'));
    expect(within(bills()[0]).getByText('£49.99 recorded. That bill is paid.')).toBeTruthy();
    expect(pressed()).toEqual(['2026-07']);
  });

  // Round one, H1: saved with another month on view, the page said nothing and offered the next month's Record payment.
  describe('sent with another month on view, what happened is said on the bill it was for', () => {
    const VISA = { brand: 'VISA', last4: '1111', expired: false, payerName: null, ref: '88888888-8888-4888-8888-000000000001' };
    const DESK = { id: '33333333-3333-4333-8333-000000000001', serial: '108CS1234567', practice: null };
    const paidRow = { membershipId: monthly(4).id, feeBillId: null, amountMinor: 4999, currency: 'GBP', step: 'done', outcome: 'paid', receiptNumber: 12 };
    const charge = cardChargeSchema.parse({ id: '66666666-6666-4666-8666-000000000001', card: { brand: 'VISA', last4: '1111' }, reason: null, ...paidRow });
    const payment = (over) => terminalPaymentSchema.parse({ id: '55555555-5555-4555-8555-000000000001', pickedUp: true, stopping: false, tooLate: false, terminal: DESK, startedAt: new Date().toISOString(), ...paidRow, ...over });

    it.each([
      ['recorded by hand', 'cash', 'Record payment', '£49.99 recorded. That bill is paid.', () => orgService.changeHeldMembership.mockResolvedValue(answer([sent(monthly(5))]))],
      ['charged to the card on file', 'card_on_file', 'Charge £49.99', 'Charged £49.99 to Visa ending 1111. Receipt 12.', () => orgService.chargeCardOnFile.mockResolvedValue({ data: { charge } })],
      [
        'paid on the Terminal',
        'terminal',
        'Take payment on Terminal',
        '£49.99 paid by card on the Terminal. That bill is paid.',
        () => {
          orgService.startTerminalPayment.mockResolvedValue({ data: { payment: payment({ step: 'waiting', outcome: null, receiptNumber: null }) } });
          orgService.checkTerminalPayment.mockResolvedValue({ data: { payment: payment({}) } });
        },
      ],
      [
        'refused: somebody else changed it first',
        'cash',
        'Record payment',
        'This membership changed. Check it and try again.',
        () => orgService.changeHeldMembership.mockRejectedValue(refusedBy(409, 'held_membership_changed', 'This membership changed. Check it and try again.')),
      ],
    ])('%s', async (_what, way, button, words, serve) => {
      orgService.getHeldMemberships.mockResolvedValue(answer([sent(monthly(4))]));
      orgService.getTerminalPayments.mockResolvedValue({ data: { terminals: [DESK], waiting: [], square: 'ready', isOwner: true, cardOnFile: VISA } });
      serve();
      draw({ checkEveryMs: 5 });
      await rowSoon();
      await answered(orgService.getTerminalPayments);
      fireEvent.click(within(bills()[0]).getByRole('button', { name: 'Record payment' }));
      await answered(orgService.getTerminalPayments);
      pickWay(screen.getByLabelText('Payment method'), way);
      fireEvent.click(month('April 2026'));
      expect(pressed()).toEqual(['2026-04']);
      // The bill is read again once the press is answered.
      if (!words.startsWith('This')) orgService.getHeldMemberships.mockResolvedValue(answer([sent(monthly(5))]));
      fireEvent.click(within(screen.getByTestId('held-pay')).getByRole('button', { name: button }));
      const said = await screen.findByText(words);
      expect(pressed()).toEqual(['2026-07']);
      expect(bills()[0].contains(said)).toBe(true);
      expect(bills()[0].textContent).toContain('4 Jul – 3 Aug 2026');
      expect(screen.queryByTestId('held-pay')).toBeNull();
    });
  });

  it('a payment waiting on the Terminal opens the page on the bill it is for, whatever month was pressed meanwhile', async () => {
    const waiting = terminalPaymentSchema.parse({ id: '55555555-5555-4555-8555-000000000001', membershipId: monthly(4).id, feeBillId: null, amountMinor: 4999, currency: 'GBP', step: 'waiting', outcome: null, receiptNumber: null, pickedUp: false, stopping: false, tooLate: false, terminal: null, startedAt: new Date().toISOString() });
    let give;
    orgService.getTerminalPayments.mockReturnValue(new Promise((resolve) => (give = resolve)));
    orgService.checkTerminalPayment.mockResolvedValue({ data: { payment: waiting } });
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(monthly(4))]));
    draw();
    await rowSoon();
    fireEvent.click(month('April 2026'));
    await act(async () => give({ data: { terminals: [], waiting: [waiting] } }));
    expect(pressed()).toEqual(['2026-07']);
    expect(bills()[0].contains(screen.getByTestId('terminal-pay-wait'))).toBe(true);
  });

  it('paid among several bills, its line stays open under what was said, and closes when pressed', async () => {
    const m = weekly(54);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw();
    await rowSoon();
    fireEvent.click(within(bills()[0]).getByRole('button', { name: 'Record payment' }));
    orgService.changeHeldMembership.mockResolvedValue(answer([sent(weekly(55))]));
    pickWay(screen.getByLabelText('Payment method'), 'cash');
    fireEvent.click(within(screen.getByTestId('held-pay')).getByRole('button', { name: 'Record payment' }));
    expect(await screen.findByText('£12.00 recorded. That bill is paid.')).toBeTruthy();
    expect(openLines()).toEqual(['19 Oct – 25 Oct 2026']);
    fireEvent.click(within(bills()[0]).getByRole('button', { name: '19 Oct – 25 Oct 2026' }));
    expect(openLines()).toEqual([]);
    expect(screen.queryByText('£12.00 recorded. That bill is paid.')).toBeNull();
  });

  it('its line closed, Record payment is still on the page', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(weekly(54))]));
    draw();
    const row = await rowSoon();
    fireEvent.click(within(bills()[0]).getByRole('button', { name: '19 Oct – 25 Oct 2026' }));
    expect(openLines()).toEqual([]);
    fireEvent.click(within(row).getByRole('button', { name: 'Record payment' }));
    expect(openLines()).toEqual([]);
    expect(within(bills()[0]).getByTestId('held-pay')).toBeTruthy();
  });

  it('a dot on an arrow is a bill still to be paid that way, and the arrow opens its month', async () => {
    const m = weekly(12);
    serveYears(m);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw();
    await rowSoon();
    expect(pressed()).toEqual(['2025-12']);
    const next = screen.getByRole('button', { name: 'Bills in 2026, payment due' });
    expect(within(next).getByTestId('bills-owed-dot')).toBeTruthy();
    fireEvent.click(next);
    expect(pressed()).toEqual(['2026-01']);
    const back = screen.getByRole('button', { name: 'Bills in 2025, payment due' });
    expect(within(back).getByTestId('bills-owed-dot')).toBeTruthy();
    // The last year: the arrow stays, says so, and does nothing.
    const end = screen.getByRole('button', { name: 'No later bills' });
    expect(end.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(end);
    expect(pressed()).toEqual(['2026-01']);
    await waitFor(() => expect(bills()).toHaveLength(4));
  });
});

describe('the bills of a month', () => {
  it('one opens under the months as it always was; several are lines, one open at a time', async () => {
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(weekly(55))]));
    draw();
    await rowSoon();
    expect(bills()).toHaveLength(3);
    // Nothing owed: no line is open, and each says what it is for, how much and Paid.
    expect(openLines()).toEqual([]);
    expect(bills()[0].textContent).toBe('19 Oct – 25 Oct 2026£12.00Paid');
    fireEvent.click(within(bills()[1]).getByRole('button', { name: '12 Oct – 18 Oct 2026' }));
    expect(openLines()).toEqual(['12 Oct – 18 Oct 2026']);
    expect(within(bills()[1]).getByRole('button', { name: /receipt/ })).toBeTruthy();
    fireEvent.click(within(bills()[0]).getByRole('button', { name: '19 Oct – 25 Oct 2026' }));
    expect(openLines()).toEqual(['19 Oct – 25 Oct 2026']);
    // A press on another month closes them.
    fireEvent.click(month('September 2026'));
    fireEvent.click(month('October 2026'));
    expect(openLines()).toEqual([]);
    expect(orgService.getMembershipBillsOfYear).not.toHaveBeenCalled();
  });

  it('billed once a year, or only once: a short list with no months', async () => {
    const yearly = held(1, YEAR, '2024-03-10', 3, (i) => `${String(2024 + i)}-03-10`);
    orgService.getHeldMemberships.mockResolvedValue(answer([yearly, held(2, PACK, '2026-10-10', 0)]));
    draw();
    await screen.findAllByTestId('held-membership');
    expect(months()).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Bills in|^No / })).toBeNull();
    expect(bills().map((b) => b.textContent.slice(0, 11))).toEqual(['10 Mar 2026', '10 Mar 2025', '10 Mar 2024', 'Whole membe']);
  });
});

describe('an older month, whose bills the page is not sent', () => {
  const openMarch = async (m) => {
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw();
    await rowSoon();
    expect(orgService.getMembershipBillsOfYear).not.toHaveBeenCalled();
    fireEvent.click(month('March 2026'));
  };

  it('is read once for its year, says it is loading meanwhile, and its payment is refunded from there', async () => {
    const m = weekly(55);
    let give;
    orgService.getMembershipBillsOfYear.mockReturnValue(new Promise((resolve) => (give = resolve)));
    await openMarch(m);
    expect(screen.getByText('Loading bills…')).toBeTruthy();
    expect(screen.queryAllByTestId('held-bill')).toEqual([]);
    await act(async () => give(yearOf(m, 2026)));
    expect(screen.queryByText('Loading bills…')).toBeNull();
    expect(bills()).toHaveLength(5);
    fireEvent.click(month('April 2026'));
    expect(bills()).toHaveLength(4);
    expect(orgService.getMembershipBillsOfYear.mock.calls).toEqual([[GYM, ADA, m.id, { year: '2026' }]]);

    const april = m.billing.bills.find((b) => b.covers.from === '2026-04-06');
    const line = bills().find((b) => b.textContent.startsWith('6 Apr'));
    fireEvent.click(within(line).getByRole('button', { name: '6 Apr – 12 Apr 2026' }));
    fireEvent.click(within(line).getByRole('button', { name: /^More for the payment/ }));
    fireEvent.click(within(line).getByRole('menuitem', { name: /^Note a refund/ }));
    expect(screen.getByTestId('held-refund-form').textContent).toContain('£12.00 paid on 6 April 2026');
    pickWay(screen.getByLabelText('How you gave it back'), 'cash');
    expect(april.payments).toHaveLength(1);
  });

  it('a read that fails says so, with Try again; nothing is drawn as if it were all of them', async () => {
    const m = weekly(55);
    orgService.getMembershipBillsOfYear.mockRejectedValueOnce(new Error('offline'));
    await openMarch(m);
    const failed = await screen.findByTestId('held-bills-failed');
    expect(failed.textContent).toContain("We couldn't load all the bills for this month.");
    expect(screen.queryAllByTestId('held-bill')).toEqual([]);
    serveYears(m);
    fireEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(bills()).toHaveLength(5));
    expect(screen.queryByTestId('held-bills-failed')).toBeNull();
  });

  /** The page told to read the person again, as live news does. */
  const readAgainWith = (view, memberships, readAgain, extra = {}) => {
    orgService.getHeldMemberships.mockResolvedValue(answer(memberships));
    view.rerender(
      <MemoryRouter>
        <MemberMemberships gymId={GYM} entryId={ADA} name="Ada Lovelace" readOnly={false} readAgain={readAgain} {...extra} />
      </MemoryRouter>,
    );
  };

  it('one that failed is asked for again by itself once the page has read this person again', async () => {
    const m = weekly(55);
    orgService.getMembershipBillsOfYear.mockRejectedValueOnce(new Error('offline'));
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    const view = draw({ readAgain: 0 });
    await rowSoon();
    fireEvent.click(month('March 2026'));
    await screen.findByTestId('held-bills-failed');
    let give;
    orgService.getMembershipBillsOfYear.mockReturnValue(new Promise((resolve) => (give = resolve)));
    readAgainWith(view, [sent(m)], 1);
    // Being read: it does not go on saying it could not be.
    expect(await screen.findByText('Loading bills…')).toBeTruthy();
    expect(screen.queryByTestId('held-bills-failed')).toBeNull();
    await act(async () => give(yearOf(m, 2026)));
    expect(bills()).toHaveLength(5);
    expect(screen.queryByTestId('held-bills-failed')).toBeNull();
  });

  it('a refund noted there is still said under its payment when that year cannot be read again', async () => {
    const m = weekly(55);
    serveYears(m);
    await openMarch(m);
    await waitFor(() => expect(bills()).toHaveLength(5));
    const first = () => bills().find((b) => b.textContent.startsWith('2 Mar'));
    fireEvent.click(within(first()).getByRole('button', { name: '2 Mar – 8 Mar 2026' }));
    fireEvent.click(within(first()).getByRole('button', { name: /^More for the payment/ }));
    fireEvent.click(within(first()).getByRole('menuitem', { name: /^Note a refund/ }));
    pickWay(screen.getByLabelText('How you gave it back'), 'cash');
    pickLine('Why it was refunded', 'Something else');
    orgService.changeHeldMembership.mockResolvedValue(answer([sent(m)]));
    orgService.getMembershipBillsOfYear.mockRejectedValue(new Error('offline'));
    fireEvent.click(within(screen.getByTestId('held-refund-form')).getByRole('button', { name: 'Note refund' }));
    expect(await screen.findByTestId('held-bills-failed')).toBeTruthy();
    expect(bills()).toHaveLength(1);
    expect(within(first()).getByTestId('held-payment-said').textContent).toContain('£12.00');
  });

  // Round one, H2: the page went on saying what an older year had said, after it was over.
  it.each([
    ['a chargeback that has been won', { chargebacks: [CHARGEBACK] }, 'There is a chargeback on the bill for 10 Nov – 16 Nov 2025.'],
    ['a refund Square has since answered', { cardRefund: { amountMinor: 1200, on: TODAY, lost: false } }, 'Check the refund on the bill for 10 Nov – 16 Nov 2025.'],
  ])('%s is not said any more, though its year was opened before', async (_what, asks, words) => {
    const m = weekly(55);
    const old = m.billing.bills.find((b) => b.covers.from === '2025-11-10');
    const on = withBill(m, old.id, (b) => ({ payments: [{ ...b.payments[0], ...asks }] }));
    serveYears(on);
    orgService.getHeldMemberships.mockResolvedValue(answer([sentWith(on, old.id)]));
    const view = draw({ readAgain: 0, squareEveryMs: 60_000 });
    await rowSoon();
    expect(screen.getByTestId('held-bills-elsewhere').textContent).toContain(words);
    fireEvent.click(screen.getByRole('button', { name: 'Bills in 2025' }));
    await waitFor(() => expect(bills().length).toBeGreaterThan(3));
    fireEvent.click(screen.getByRole('button', { name: 'Bills in 2026' }));
    expect(screen.getByTestId('held-bills-elsewhere').textContent).toContain(words);
    serveYears(m);
    readAgainWith(view, [sent(m)], 1, { squareEveryMs: 60_000 });
    await waitFor(() => expect(screen.queryByTestId('held-bills-elsewhere')).toBeNull());
  });

  // Round one, L3.
  it('a refund Square has answered is not waited for any more, though its year was opened before', async () => {
    const m = weekly(55);
    const old = m.billing.bills.find((b) => b.covers.from === '2025-11-10');
    const on = withBill(m, old.id, (b) => ({ payments: [{ ...b.payments[0], cardRefund: { amountMinor: 1200, on: TODAY, lost: false } }] }));
    serveYears(on);
    orgService.getHeldMemberships.mockResolvedValue(answer([sentWith(on, old.id)]));
    draw({ squareEveryMs: 20 });
    await rowSoon();
    fireEvent.click(screen.getByRole('button', { name: 'Bills in 2025' }));
    await waitFor(() => expect(orgService.getMembershipBillsOfYear).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Bills in 2026' }));
    // Still with Square: the page keeps asking.
    const asked = () => orgService.getHeldMemberships.mock.calls.length;
    const before = asked();
    await waitFor(() => expect(asked()).toBeGreaterThan(before + 2));
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    await waitFor(() => expect(screen.queryByTestId('held-bills-elsewhere')).toBeNull());
    const done = asked();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(asked()).toBeLessThanOrEqual(done + 1);
  });

  // The re-check, N1: each new answer let go of the year on view until it had come again, and the 15 minutes began afresh.
  it.each([
    ['is read again after each answer', false],
    ['cannot be read again', true],
  ])('a refund still with Square is waited for 15 minutes and no longer, where its year is on view and %s', async (_what, lost) => {
    const m = weekly(55);
    const old = m.billing.bills.find((b) => b.covers.from === '2025-11-10');
    const on = withBill(m, old.id, (b) => ({ payments: [{ ...b.payments[0], cardRefund: { amountMinor: 1200, on: TODAY, lost: false } }] }));
    serveYears(on);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(on)]));
    draw({ squareEveryMs: 20 });
    await rowSoon();
    fireEvent.click(screen.getByRole('button', { name: 'Bills in 2025' }));
    const asked = () => orgService.getHeldMemberships.mock.calls.length;
    await waitFor(() => expect(asked()).toBeGreaterThan(2));
    if (lost) orgService.getMembershipBillsOfYear.mockRejectedValue(new Error('offline'));
    const before = asked();
    await waitFor(() => expect(asked()).toBeGreaterThan(before + 2));
    const later = Date.now() + 16 * 60_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => later);
    try {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 100)));
      const done = asked();
      await act(async () => new Promise((resolve) => setTimeout(resolve, 200)));
      expect(asked()).toBe(done);
    } finally {
      clock.mockRestore();
    }
  });

  it('and no longer than Square takes: answered with its year on view, the page stops asking', async () => {
    const m = weekly(55);
    const old = m.billing.bills.find((b) => b.covers.from === '2025-11-10');
    serveYears(withBill(m, old.id, (b) => ({ payments: [{ ...b.payments[0], cardRefund: { amountMinor: 1200, on: TODAY, lost: false } }] })));
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw({ squareEveryMs: 20 });
    await rowSoon();
    fireEvent.click(screen.getByRole('button', { name: 'Bills in 2025' }));
    const asked = () => orgService.getHeldMemberships.mock.calls.length;
    await waitFor(() => expect(asked()).toBeGreaterThan(2));
    serveYears(m);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 100)));
    const done = asked();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(asked()).toBe(done);
  });

  // Round one, L1.
  it('says it is loading while a month and the bills held for it disagree', async () => {
    const m = weekly(55);
    serveYears(m);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    const view = draw({ readAgain: 0 });
    await rowSoon();
    fireEvent.click(month('March 2026'));
    await waitFor(() => expect(bills()).toHaveLength(5));
    const refunded = { ...m, billing: { ...m.billing, bills: m.billing.bills.map((b) => (billMonth(b) === '2026-03' ? { ...b, state: 'refunded', refundedMinor: b.paidMinor } : b)) } };
    let give;
    orgService.getMembershipBillsOfYear.mockReturnValue(new Promise((resolve) => (give = resolve)));
    readAgainWith(view, [sent(refunded)], 1);
    await waitFor(() => expect(month('March 2026').getAttribute('aria-label')).toBe('March 2026, 5 refunded'));
    expect(screen.getByText('Loading bills…')).toBeTruthy();
    await act(async () => give(yearOf(refunded, 2026)));
    expect(screen.queryByText('Loading bills…')).toBeNull();
    expect(bills()[0].textContent).toContain('Refunded');
  });

  it('is read again once the page has read this person again, and a slower, older answer never comes back over it', async () => {
    const m = weekly(55);
    const waiting = [];
    orgService.getMembershipBillsOfYear.mockImplementation(() => new Promise((resolve) => waiting.push(resolve)));
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    const view = draw({ readAgain: 0 });
    await rowSoon();
    fireEvent.click(month('March 2026'));
    await waitFor(() => expect(waiting).toHaveLength(1));
    // Another desk voided the week of 2 March: the page reads the person again before the year has come.
    const changed = { ...m, billing: { ...m.billing, bills: m.billing.bills.map((b) => (b.covers.from === '2026-03-02' ? { ...b, state: 'void', payments: [], cancelled: { reason: 'mistake', on: TODAY, by: 'Sam Owner' } } : b)) } };
    readAgainWith(view, [sent(changed)], 1);
    await waitFor(() => expect(waiting).toHaveLength(2));
    await act(async () => waiting[1](yearOf(changed, 2026)));
    expect(month('March 2026').getAttribute('aria-label')).toBe('March 2026, 4 paid');
    expect(bills().at(-1).textContent).toContain('Voided');
    await act(async () => waiting[0](yearOf(m, 2026)));
    expect(bills().at(-1).textContent).toContain('Voided');
  });
});

describe('a link from another page opens the right month', () => {
  it('Failed payments: the bill’s own form, on its month', async () => {
    const m = monthly(6);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw({ payNow: { membershipId: m.id, feeBillId: null } });
    expect(await screen.findByTestId('held-pay')).toBeTruthy();
    expect(pressed()).toEqual(['2026-09']);
    expect(bills()[0].contains(screen.getByTestId('held-pay'))).toBe(true);
  });

  it('Refunds to review: a payment in an older year is looked for, and its refund opens on its own bill', async () => {
    const m = weekly(55);
    const old = m.billing.bills.find((b) => b.covers.from === '2025-11-10');
    serveYears(m);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw({ refundNow: { membershipId: m.id, paymentId: old.payments[0].id, voidFeeId: null } });
    expect((await screen.findByTestId('held-refund-form')).textContent).toContain('£12.00 paid on 10 November 2025');
    expect(orgService.getMembershipBillsOfYear.mock.calls[0]).toEqual([GYM, ADA, m.id, { paymentId: old.payments[0].id }]);
    expect(pressed()).toEqual(['2025-11']);
    expect(openLines()).toEqual([]);
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(openLines()).toEqual(['10 Nov – 16 Nov 2025']);
  });

  it('and one that is nowhere says so, once, on the bills as they are', async () => {
    const m = weekly(55);
    serveYears(m);
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw({ refundNow: { membershipId: m.id, paymentId: '99999999-9999-4999-8999-999999999999', voidFeeId: null } });
    expect(await screen.findByText(/^This payment isn't on this page\./)).toBeTruthy();
    expect(orgService.getMembershipBillsOfYear).toHaveBeenCalledTimes(1);
    expect(pressed()).toEqual(['2026-10']);
  });

  // Round one, L2: a lost connection said the payment was not on the page.
  it('and where that year could not be read, the page says so, with Try again, and never that the payment is not here', async () => {
    const m = weekly(55);
    const old = m.billing.bills.find((b) => b.covers.from === '2025-11-10');
    orgService.getMembershipBillsOfYear.mockRejectedValue(new Error('offline'));
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
    draw({ refundNow: { membershipId: m.id, paymentId: old.payments[0].id, voidFeeId: null } });
    const failed = await screen.findByTestId('held-refund-failed');
    expect(failed.textContent).toBe("We couldn't open this refund.Try again");
    expect(screen.queryByText(/^This payment isn't on this page/)).toBeNull();
    expect(orgService.getMembershipBillsOfYear).toHaveBeenCalledTimes(1);
    serveYears(m);
    fireEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
    expect((await screen.findByTestId('held-refund-form')).textContent).toContain('£12.00 paid on 10 November 2025');
    expect(screen.queryByTestId('held-refund-failed')).toBeNull();
  });

  // The re-check, N2: the year pressed later brought the payment, and its refund box opened over a payment being typed.
  describe('and once that has failed, its box opens only when staff ask for it', () => {
    const typing = async () => {
      const m = weekly(53);
      const old = m.billing.bills.find((b) => b.covers.from === '2025-11-10');
      orgService.getMembershipBillsOfYear.mockRejectedValueOnce(new Error('offline'));
      orgService.getHeldMemberships.mockResolvedValue(answer([sent(m)]));
      draw({ refundNow: { membershipId: m.id, paymentId: old.payments[0].id, voidFeeId: null } });
      await screen.findByTestId('held-refund-failed');
      serveYears(m);
      fireEvent.click(within(await rowSoon()).getAllByRole('button', { name: 'Record payment' })[0]);
      pickWay(screen.getByLabelText('Payment method'), 'cash');
      fireEvent.click(screen.getByRole('button', { name: 'Bills in 2025' }));
      fireEvent.click(month('November 2025'));
      await waitFor(() => expect(screen.getAllByTestId('held-bill').some((b) => b.textContent.startsWith('10 Nov'))).toBe(true));
    };
    const way = () => screen.getByLabelText('Payment method').textContent;

    it('a payment being typed stays as it was while its year is opened, and Try again is still there', async () => {
      await typing();
      expect(screen.getByTestId('held-pay')).toBeTruthy();
      expect(way()).toContain('Cash');
      expect(screen.queryByTestId('held-refund-form')).toBeNull();
      expect(pressed()).toEqual(['2025-11']);
      fireEvent.click(within(screen.getByTestId('held-refund-failed')).getByRole('button', { name: 'Try again' }));
      expect((await screen.findByTestId('held-refund-form')).textContent).toContain('£12.00 paid on 10 November 2025');
      expect(screen.queryByTestId('held-refund-failed')).toBeNull();
    });

    it('opened from the payment itself, nothing goes on saying it could not be', async () => {
      await typing();
      fireEvent.click(within(screen.getByTestId('held-pay')).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByTestId('held-refund-form')).toBeNull();
      expect(screen.getByTestId('held-refund-failed')).toBeTruthy();
      fireEvent.click(month('November 2025'));
      const paid = () => bills().find((b) => b.textContent.startsWith('10 Nov'));
      fireEvent.click(within(paid()).getByRole('button', { name: '10 Nov – 16 Nov 2025' }));
      fireEvent.click(within(paid()).getByRole('button', { name: /^More for the payment/ }));
      fireEvent.click(within(paid()).getByRole('menuitem', { name: /^Note a refund/ }));
      expect(screen.getByTestId('held-refund-form')).toBeTruthy();
      expect(screen.queryByTestId('held-refund-failed')).toBeNull();
    });
  });

  it('Chargebacks on a membership that is over: it is unfolded, on the bill', async () => {
    const given = held(1, GOLD, '2026-03-04', 4, (i) => `2026-${String(3 + i).padStart(2, '0')}-04`);
    const made = giveHeldMembership(GOLD, '2026-03-04', true, '2026-03-04').membership;
    const over = moveHeldMembership(made, { type: 'cancel', when: 'today' }, '2026-04-01').membership;
    const paid = given.billing.bills.filter((b) => b.periodIndex === 0).map((b) => ({ ...b, payments: [{ ...b.payments[0], chargebacks: [CHARGEBACK] }] }));
    const ended = { ...given, view: heldMembershipView(over, TODAY), billing: { ...given.billing, bills: paid, pay: null, cancel: null, undo: null } };
    orgService.getHeldMemberships.mockResolvedValue(answer([ended]));
    draw({ checkNow: `chargeback:${CHARGEBACK.id}` });
    expect((await screen.findByTestId('chargeback')).textContent).toContain('The cardholder says they were charged twice.');
  });

  it('Chargebacks: the paid bill it is on, however old, its line open; on any other month a line says so and opens it', async () => {
    const m = weekly(55);
    const old = m.billing.bills.find((b) => b.covers.from === '2025-11-10');
    const on = withBill(m, old.id, (b) => ({ payments: [{ ...b.payments[0], chargebacks: [CHARGEBACK] }] }));
    serveYears(on);
    orgService.getHeldMemberships.mockResolvedValue(answer([sentWith(on, old.id)]));
    const view = draw({ checkNow: `chargeback:${CHARGEBACK.id}` });
    expect((await screen.findByTestId('chargeback')).textContent).toContain('The cardholder says they were charged twice.');
    expect(pressed()).toEqual(['2025-11']);
    expect(openLines()).toEqual(['10 Nov – 16 Nov 2025']);
    expect(screen.queryByTestId('held-bills-elsewhere')).toBeNull();
    view.unmount();

    draw();
    await rowSoon();
    expect(pressed()).toEqual(['2026-10']);
    const line = screen.getByTestId('held-bills-elsewhere');
    expect(line.textContent).toBe('There is a chargeback on the bill for 10 Nov – 16 Nov 2025.View bill');
    fireEvent.click(within(line).getByRole('button', { name: 'View bill' }));
    expect(openLines()).toEqual(['10 Nov – 16 Nov 2025']);
    // Its button is gone: the keys are on the bill it opened (round one, L4), and stay there once the year has come.
    const opened = () => bills().find((b) => b.textContent.startsWith('10 Nov'));
    expect(document.activeElement).toBe(opened());
    await waitFor(() => expect(bills()).toHaveLength(4));
    expect(document.activeElement).toBe(opened());
  });

  it('Payments to review: the bill it is about, its line open', async () => {
    const m = weekly(53);
    const second = m.billing.bills.find((b) => b.periodIndex === 54);
    const on = { ...m, billing: { ...m.billing, bills: m.billing.bills.map((b) => (b.id === second.id ? { ...b, cardUnchecked: { brand: 'VISA', last4: '1111', on: '2026-10-19' } } : b)) } };
    orgService.getHeldMemberships.mockResolvedValue(answer([sent(on)]));
    draw({ checkNow: `square:${second.id}` });
    await rowSoon();
    expect(openLines()).toEqual(['19 Oct – 25 Oct 2026']);
    expect(within(bills()[0]).getByTestId('held-bill-declined').textContent).toContain("Square didn't say whether it charged");
  });
});

it('staff without the payments tick are shown no month at all', async () => {
  orgService.getHeldMemberships.mockResolvedValue(answer([{ ...monthly(4), billing: null }], { canBill: false }));
  draw();
  await rowSoon();
  expect(months()).toEqual([]);
  expect(screen.queryByTestId('held-bills')).toBeNull();
});
