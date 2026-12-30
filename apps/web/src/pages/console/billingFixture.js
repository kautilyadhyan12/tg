// A membership's bills as the server sends them, for tests (ROADMAP 18a-i): built with
// the server's own shared rules, so a test's page is one the server could have sent.
import {
  billCovers,
  billMonths,
  billsToOpen,
  heldMembershipsResponseSchema,
  memberBillState,
  memberCancelTarget,
  memberPayTarget,
  memberUndoTarget,
  periodStart,
} from '@app/shared';

/** A person's memberships as the server answers them: each one's months worked out from all of its bills, as the server does
 *  (33e-ii). Where the page is sent only some of them, a test gives the rest too, as `allBills`. */
export function heldAnswer(body) {
  const memberships = body.memberships.map((m) => {
    if (m.billing === null) return m;
    const { allBills, ...billing } = m.billing;
    return { ...m, billing: { ...billing, months: billMonths(allBills ?? billing.bills) } };
  });
  return heldMembershipsResponseSchema.parse({ ...body, memberships });
}

/** The same bills on a past member's page: only a bill left owing can be paid, and
 *  nothing is taken back. */
export function asPast(billing) {
  if (billing === null) return null;
  const owed = [...billing.bills].filter((b) => b.state === 'due' || b.state === 'overdue').sort((a, b) => a.periodIndex - b.periodIndex)[0];
  return {
    ...billing,
    pay: owed === undefined ? null : { periodIndex: owed.periodIndex, covers: owed.covers, leftMinor: owed.amountMinor - owed.paidMinor, dueOn: owed.dueOn, state: owed.state },
    cancel: owed === undefined || owed.paidMinor > 0 ? null : { billId: owed.id },
    undo: null,
  };
}

const billId = (n, i) => `55555555-5555-4555-8555-${String(n).padStart(6, '0')}${String(i).padStart(6, '0')}`;
const paymentId = (n, i) => `66666666-6666-4666-8666-${String(n).padStart(6, '0')}${String(i).padStart(6, '0')}`;

/** `given` is the membership as it was given, `m` as it is now: a bill opened when it was
 *  given stays after a cancel. Every period counted paid has a settled bill with one cash
 *  payment by `by`. `n` keeps ids apart between memberships. `ranOn`: earlier days a bill was opened for a period still
 *  unpaid, as the app does when each begins; without them only today's is. */
export function billingFor(n, given, m, priceMinor, today, by = 'Sam Owner', ranOn = []) {
  if (m.free) return { bills: [], billsNotShown: 0, pay: null, cancel: null, undo: null };
  const dueOf = (i) => (m.kind === 'recurring' ? periodStart(m, i) : m.startsOn);
  const facts = [];
  const payments = [];
  for (let i = m.paidFloor; i < m.paidPeriods; i += 1) {
    facts.push({ periodIndex: i, status: 'paid', amountMinor: priceMinor, paidMinor: priceMinor, dueOn: dueOf(i), covers: billCovers(given, i) });
    payments.push({ id: paymentId(n, i), periodIndex: i, seq: i + 1 });
  }
  const have = () => new Set(facts.map((f) => f.periodIndex));
  for (const source of [[given, given.startsOn], ...ranOn.map((day) => [m, day]), [m, today]]) {
    for (const due of billsToOpen(source[0], source[1], have())) {
      if (due.periodIndex >= m.paidPeriods) facts.push({ periodIndex: due.periodIndex, status: 'open', amountMinor: priceMinor, paidMinor: 0, dueOn: due.dueOn, covers: due.covers });
    }
  }
  const pay = memberPayTarget(m, priceMinor, today, facts);
  const cancel = memberCancelTarget(m, priceMinor, today, facts);
  const undo = memberUndoTarget(m, today, facts, payments);
  return {
    bills: [...facts]
      .sort((a, b) => b.periodIndex - a.periodIndex)
      .map((f) => ({
        id: billId(n, f.periodIndex),
        periodIndex: f.periodIndex,
        // The days it was opened for: a freeze since has not moved them.
        covers: f.covers,
        amountMinor: f.amountMinor,
        taxes: [],
        paidMinor: f.paidMinor,
        dueOn: f.dueOn,
        state: memberBillState(f, today, 0),
        refundedMinor: 0,
        cancelled: null,
        voidedPayments: [],
        payments:
          f.status === 'paid'
            ? [{ id: paymentId(n, f.periodIndex), amountMinor: f.amountMinor, method: 'cash', paidOn: f.dueOn, by, refunds: [], voidedRefunds: [], refundableMinor: f.amountMinor, receiptNumber: n * 100 + f.periodIndex + 1 }]
            : [],
      })),
    billsNotShown: 0,
    pay:
      pay === null
        ? null
        : { periodIndex: pay.periodIndex, covers: pay.covers, leftMinor: pay.leftMinor, dueOn: pay.dueOn, state: memberBillState({ status: 'open', dueOn: pay.dueOn }, today, 0) === 'overdue' ? 'overdue' : 'due' },
    cancel: cancel === null ? null : { billId: billId(n, cancel.periodIndex) },
    undo: undo === null ? null : { kind: 'payment', paymentId: undo.paymentId },
  };
}

const refundId = (n) => `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`;

/** The same bills with a refund noted against the newest payment: part of it, or all. */
export function withRefund(billing, amountMinor, by = 'Sam Owner') {
  const at = billing.bills.findIndex((b) => b.payments.length > 0);
  if (at < 0) throw new Error('no paid bill to refund');
  const bills = billing.bills.map((b, i) => {
    if (i !== at) return b;
    const [p, ...rest] = b.payments;
    const all = amountMinor >= b.paidMinor;
    const refund = { id: refundId(i + 1), amountMinor, method: 'cash', refundedOn: p.paidOn, reason: 'charged_too_much', by, receiptNumber: 9000 + i };
    return {
      ...b,
      state: all ? 'refunded' : 'paid',
      refundedMinor: amountMinor,
      payments: [{ ...p, refunds: [refund], refundableMinor: all ? 0 : p.amountMinor - amountMinor }, ...rest],
    };
  });
  return { ...billing, bills, undo: null };
}

/** The same bills after staff cancelled the one that could be: the server's next answer. */
export function withBillCancelled(billing, on, by = 'Sam Owner') {
  const id = billing.cancel?.billId;
  if (id === undefined) throw new Error('no bill to cancel');
  return {
    ...billing,
    bills: billing.bills.map((b) => (b.id === id ? { ...b, state: 'void', cancelled: { reason: 'not_charging', on, by } } : b)),
    pay: null,
    cancel: null,
    undo: null,
  };
}
