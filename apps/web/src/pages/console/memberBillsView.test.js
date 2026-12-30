// A person's bills and payments, their words (spec Part 3 §14.2; ROADMAP 18a-i and 18a-ii).
//
// The worst these words could do: read "Overdue" about a bill that is paid, or send an
// amount the person did not pay. So the first tests: each state the server sends has its
// own word and no other, and the amount typed is the amount sent, to the penny.
import { describe, expect, it } from 'vitest';
import {
  billTaxLine,
  CANCEL_REASONS,
  NO_PAYMENTS_LINE,
  paymentMethodsFor,
  REFUND_REASON_CHOICES,
  billDays,
  billRow,
  billToCancel,
  billsToDraw,
  canRecordPayments,
  cancelBillBody,
  cancelBillWords,
  feeForWords,
  feeHeldWords,
  feeRow,
  feeTakeWords,
  freezeFeeFromText,
  freezeFeeText,
  waiveFeeWords,
  graceChoices,
  graceExample,
  paidWords,
  payLabel,
  paymentBody,
  paymentDraft,
  paymentOf,
  paymentWords,
  payStillOwed,
  payTarget,
  billStillCancellable,
  feePayBody,
  feePayDraft,
  feeStill,
  pressOutcomeUnknown,
  undoStill,
  undoTarget,
  BOX_CHANGED,
  refundBody,
  refundDraft,
  refundWords,
  refundedWords,
  shortDay,
  undoWords,
  paymentVoidedWords,
  voidRefundWords,
  voidedLine,
  cardRefusedLine,
  notRecordedLine,
  payCheckLine,
} from './memberBillsView';
import { paymentLine } from './heldMembershipsView';
import { formatMinor } from '@app/shared';
import { dayWords } from './memberListView';

const TODAY = '2026-10-20';
const bill = (over = {}) => ({
  id: '55555555-5555-4555-8555-000000000001',
  periodIndex: 0,
  covers: { from: '2026-10-04', to: '2026-11-03' },
  amountMinor: 4999,
  paidMinor: 0,
  dueOn: '2026-10-04',
  state: 'due',
  refundedMinor: 0,
  cancelled: null,
  payments: [],
  ...over,
});
const payment = (over = {}) => ({ id: '66666666-6666-4666-8666-000000000001', amountMinor: 4999, method: 'cash', paidOn: '2026-10-04', by: 'Sam Owner', refunds: [], voidedRefunds: [], refundableMinor: 4999, receiptNumber: 4, ...over });
const membership = (over = {}, billing = {}) => ({
  id: '44444444-4444-4444-8444-000000000001',
  typeName: 'Gold Monthly',
  currency: 'GBP',
  billing: { bills: [bill()], billsNotShown: 0, pay: { periodIndex: 0, covers: bill().covers, leftMinor: 4999, dueOn: '2026-10-04', state: 'due' }, cancel: null, undo: null, ...billing },
  ...over,
});

// V2a-ii, the worst thing the new words could do: a bill with money still due reads as paid, or
// says another amount than the server sent. Every state, part payment, due day and currency.
describe('V2a-ii: a bill still due never reads as paid, and says the amounts the server sent', () => {
  const CURRENCIES = ['GBP', 'JPY', 'INR', 'USD'];
  const AMOUNTS = [1, 2500, 4999, 1000000];
  const DUE_ON = ['2026-10-01', TODAY, '2026-11-01'];
  const cases = [];
  for (const currency of CURRENCIES) {
    for (const amountMinor of AMOUNTS) {
      const paidSteps = [...new Set([0, 1, Math.floor(amountMinor / 2), amountMinor - 1, amountMinor])].filter((p) => p >= 0 && p <= amountMinor);
      for (const paidMinor of paidSteps) {
        for (const dueOn of DUE_ON) {
          for (const state of ['due', 'overdue', 'paid', 'void', 'refunded']) {
            if ((state === 'due' || state === 'overdue') && paidMinor === amountMinor) continue;
            if (state === 'paid' && paidMinor !== amountMinor) continue;
            cases.push({ currency, amountMinor, paidMinor, dueOn, state });
          }
        }
      }
    }
  }

  it('builds a few hundred cases', () => {
    expect(cases.length).toBeGreaterThan(300);
  });

  it.each(cases)('%o', ({ currency, amountMinor, paidMinor, dueOn, state }) => {
    const row = billRow(bill({ state, amountMinor, paidMinor, dueOn }), currency, TODAY);
    expect(row.amount).toBe(formatMinor(amountMinor, currency));
    if (state === 'due' || state === 'overdue') {
      expect(row.tag).not.toBe('Paid');
      expect(row.tone).not.toBe('green');
      expect(row.when).toBe(dueOn === TODAY && state === 'due' ? 'Due today' : `Due ${dayWords(dueOn)}`);
      expect(row.left).toBe(paidMinor === 0 ? null : `${formatMinor(paidMinor, currency)} paid · ${formatMinor(amountMinor - paidMinor, currency)} due`);
    } else {
      expect(row.when).toBeNull();
      expect(row.left).toBeNull();
    }
  });

  // Written out by hand, so a fault in the money formatting itself cannot pass the sweep above.
  it.each([
    ['GBP', 4999, '£49.99 is due.'],
    ['JPY', 2500, '¥2,500 is due.'],
    ['INR', 2500, '₹25.00 is due.'],
    ['USD', 9282, '$92.82 is due.'],
  ])('%s %i reads %s', (currency, amountMinor, words) => {
    const m = membership({ currency }, { bills: [bill({ amountMinor, paidMinor: 0 })], pay: { periodIndex: 0, covers: null, leftMinor: amountMinor, dueOn: TODAY, state: 'due' } });
    expect(paymentWords(m, 'Ada', TODAY, payTarget(m)).left).toBe(words);
  });

  it.each(cases.filter((c) => c.state === 'due' || c.state === 'overdue'))('recording against %o', ({ currency, amountMinor, paidMinor }) => {
    const leftMinor = amountMinor - paidMinor;
    const m = membership({ currency }, { bills: [bill({ amountMinor, paidMinor })], pay: { periodIndex: 0, covers: null, leftMinor, dueOn: TODAY, state: 'due' } });
    expect(paymentWords(m, 'Ada', TODAY, payTarget(m)).left).toBe(`${formatMinor(leftMinor, currency)} is due.`);
    // Recording all of it says the bill is paid; anything less says what is still due, to the penny.
    expect(paidWords(m, payTarget(m), leftMinor)).toBe(`${formatMinor(leftMinor, currency)} recorded. That bill is paid.`);
    if (leftMinor > 1) expect(paidWords(m, payTarget(m), 1)).toBe(`${formatMinor(1, currency)} recorded. ${formatMinor(leftMinor - 1, currency)} is still due.`);
    // More than is due is refused, naming what is due.
    const more = paymentBody(m, { target: payTarget(m), requestKey: 'k', amount: formatMinor(leftMinor + (currency === 'JPY' ? 1 : 100), currency).replace(/[^0-9.]/g, ''), method: 'cash' });
    expect(more).toEqual({ problem: `That is more than is due. ${formatMinor(leftMinor, currency)} is due.`, body: null });
  });
});

describe('a refund made inside Square (18d-iv-d-i)', () => {
  const refund = (square) => ({ id: 'r1', amountMinor: 2500, method: 'company', refundedOn: '2026-11-01', reason: 'other', by: null, receiptNumber: 9, square });
  it('a lost chargeback: the bill says so, and its line cannot be voided (18d-iv-e-ii-a)', () => {
    const lost = { ...refund(null), reason: 'chargeback', by: null };
    const row = billRow(bill({ state: 'refunded', paidMinor: 4999, refundedMinor: 4999, payments: [payment({ method: 'company', refunds: [lost] })] }), 'GBP', TODAY);
    expect(row.tag).toBe('Chargeback lost');
    expect(row.payments[0].refunds[0].toCard).toBe(true);
    expect(row.payments[0].refunds[0].detail).toContain('Chargeback lost');
  });

  const lineOf = (square) => billRow(bill({ state: 'refunded', paidMinor: 4999, payments: [payment({ method: 'company', refunds: [refund(square)] })] }), 'GBP', TODAY).payments[0].refunds[0];

  it('says Square, the card and the day, with no reason and no name it cannot know, and is not voided here', () => {
    const line = lineOf({ state: 'completed', card: { brand: 'VISA', last4: '1111' }, late: false, pressId: null, inSquare: true });
    expect(line.detail).toBe('Refunded in Square to Visa ending 1111 · 1 Nov 2026');
    expect(line.amount).toBe('£25.00 refunded');
    expect(line.toCard).toBe(true);
  });

  it('says pending until Square finishes, and copes with no card', () => {
    const line = lineOf({ state: 'pending', card: null, late: false, pressId: null, inSquare: true });
    expect(line.detail).toBe('Refunded in Square · 1 Nov 2026');
    expect(line.amount).toBe('£25.00 refund pending');
  });

  it('a refund sent from here reads as before', () => {
    const line = lineOf({ state: 'completed', card: { brand: 'VISA', last4: '1111' }, late: false, pressId: null, inSquare: false });
    expect(line.detail).toContain('Something else');
  });
});

describe('each state the server sends has its own word, and no other', () => {
  it('Paid is Paid, with no due day beside it', () => {
    const row = billRow(bill({ state: 'paid', paidMinor: 4999, payments: [payment()] }), 'GBP', TODAY);
    expect(row).toMatchObject({ tag: 'Paid', tone: 'green', when: null, left: null });
    expect([row.days, row.amount]).toEqual(['4 Oct – 3 Nov 2026', '£49.99']);
    expect(row.payments).toEqual([{ id: payment().id, method: 'cash', amount: '£49.99', detail: 'Cash · 4 Oct 2026 · by Sam Owner', refundable: true, toCard: false, cardRefund: null, chargebacks: [], receiptNumber: 4, refunds: [], voided: null }]);
  });

  it('Due says when, and Overdue says when it was due', () => {
    expect(billRow(bill({ dueOn: '2026-11-04' }), 'GBP', TODAY)).toMatchObject({ tag: 'Due', tone: 'orange', when: 'Due 4 November 2026' });
    expect(billRow(bill({ dueOn: TODAY }), 'GBP', TODAY)).toMatchObject({ tag: 'Due', when: 'Due today' });
    expect(billRow(bill({ state: 'overdue' }), 'GBP', TODAY)).toMatchObject({ tag: 'Overdue', tone: 'red', when: 'Due 4 October 2026' });
  });

  it('a part-paid bill says what was paid and what is left, in money', () => {
    const part = billRow(bill({ state: 'overdue', paidMinor: 2000, payments: [payment({ amountMinor: 2000, method: 'card_at_desk', by: null })] }), 'GBP', TODAY);
    expect(part.left).toBe('£20.00 paid · £29.99 due');
    expect(part.payments[0]).toMatchObject({ amount: '£20.00', detail: 'Card at the desk · 4 Oct 2026' });
  });

  it('a bill for the whole of a membership says so, days across a new year keep both years, and a state from later reads as its word', () => {
    expect(billRow(bill({ covers: null, amountMinor: 9000 }), 'GBP', TODAY)).toMatchObject({ days: 'Whole membership', amount: '£90.00' });
    expect(billDays({ from: '2026-12-15', to: '2027-01-14' })).toBe('15 Dec 2026 – 14 Jan 2027');
    expect(billDays({ from: '2028-02-01', to: '2028-02-29' })).toBe('1 Feb – 29 Feb 2028');
    expect([shortDay('2026-10-01'), shortDay('2026-10-01', false)]).toEqual(['1 Oct 2026', '1 Oct']);
    expect(billRow(bill({ state: 'void' }), 'GBP', TODAY)).toMatchObject({ tag: 'Voided', tone: 'plain', when: null });
    expect(billRow(bill({ state: 'refunded' }), 'GBP', TODAY)).toMatchObject({ tag: 'Refunded', tone: 'soft', when: null });
    // No two states that can stand side by side share a colour.
    const tones = ['paid', 'due', 'overdue', 'void', 'refunded'].map((state) => billRow(bill({ state }), 'GBP', TODAY).tone);
    expect(new Set(tones).size).toBe(5);
  });
});

describe('the amount typed is the amount sent', () => {
  const m = membership();
  const draft = (over = {}) => ({ ...paymentDraft(m, () => 'key-1'), ...over });

  it('starts at what is left, with how they paid not chosen', () => {
    expect(paymentDraft(m, () => 'key-1')).toEqual({ requestKey: 'key-1', amount: '49.99', method: '', target: { periodIndex: 0, leftMinor: 4999, covers: bill().covers, dueOn: '2026-10-04' } });
    expect(paymentWords(m, 'Ada Lovelace', TODAY, payTarget(m))).toEqual({
      title: "Record a payment for Ada Lovelace's Gold Monthly",
      detail: '£49.99 is due for 4 October 2026 to 3 November 2026. This only writes it in your records: no money is taken.',
      // Card on Terminal takes the money (18d-vi-a): its box keeps what is left and drops the last sentence.
      takeTitle: "Take a payment for Ada Lovelace's Gold Monthly",
      left: '£49.99 is due for 4 October 2026 to 3 November 2026.',
    });
    expect(payLabel(m, TODAY)).toBe('Record payment');
  });

  it('says so, on the button and in the form, where the period is not due yet', () => {
    const next = membership({}, { pay: { periodIndex: 1, covers: { from: '2026-11-04', to: '2026-12-03' }, leftMinor: 4999, dueOn: '2026-11-04', state: 'due' } });
    expect(payLabel(next, TODAY)).toBe('Record payment early');
    expect(paymentWords(next, 'Ada Lovelace', TODAY, payTarget(next)).detail).toBe(
      '£49.99 is due for 4 November 2026 to 3 December 2026. It is not due until 4 November 2026. This only writes it in your records: no money is taken.',
    );
    // Due today is not early.
    expect(payLabel(next, '2026-11-04')).toBe('Record payment');
  });

  it('sends the period shown, the pennies typed and the way picked', () => {
    expect(paymentBody(m, draft({ method: 'cash' }))).toEqual({ problem: null, body: { requestKey: 'key-1', periodIndex: 0, amountMinor: 4999, method: 'cash' } });
    expect(paymentBody(m, draft({ amount: '20', method: 'bank_transfer' })).body).toMatchObject({ amountMinor: 2000, method: 'bank_transfer' });
    expect(paymentBody(m, draft({ amount: '0.01', method: 'cash' })).body.amountMinor).toBe(1);
  });

  it('sends nothing for an amount that is not one, more than is left, or no way of paying', () => {
    for (const amount of ['', '0', '0.00', 'twenty', '-5', '20.555', '1e3']) {
      expect(paymentBody(m, draft({ amount, method: 'cash' })), amount).toEqual({ problem: 'Type the amount they paid, like 20 or 20.50.', body: null });
    }
    expect(paymentBody(m, draft({ amount: '50', method: 'cash' }))).toEqual({ problem: 'That is more than is due. £49.99 is due.', body: null });
    expect(paymentBody(m, draft())).toEqual({ problem: 'Choose a payment method.', body: null });
  });

  it('asks for a whole number in a currency with no pennies', () => {
    const yen = membership({ currency: 'JPY' }, { pay: { periodIndex: 0, covers: null, leftMinor: 5000, dueOn: '2026-10-04', state: 'due' } });
    expect(paymentDraft(yen, () => 'k').amount).toBe('5000');
    expect(paymentBody(yen, { target: payTarget(yen), requestKey: 'k', amount: '50.5', method: 'cash' }).problem).toBe('Type the amount they paid, as a whole number.');
    expect(paymentBody(yen, { target: payTarget(yen), requestKey: 'k', amount: '5000', method: 'cash' }).body.amountMinor).toBe(5000);
  });

  it('says back all of it, or what is still left', () => {
    // Never "Gold Monthly is paid": another of its bills may still be owed.
    expect(paidWords(m, payTarget(m), 4999)).toBe('£49.99 recorded. That bill is paid.');
    expect(paidWords(m, payTarget(m), 2000)).toBe('£20.00 recorded. £29.99 is still due.');
  });
});

describe('taking a payment back', () => {
  it('names the payment by its amount and its day', () => {
    const m = membership({}, { bills: [bill({ state: 'paid', paidMinor: 4999, payments: [payment()] })], pay: null, undo: { kind: 'payment', paymentId: payment().id } });
    expect(undoWords(m, 'Ada Lovelace', m.billing.undo)).toMatchObject({
      link: 'Void payment',
      question: "Void the £49.99 payment recorded on 4 October 2026 for Ada Lovelace's Gold Monthly?",
      button: 'Void payment',
    });
    expect(undoWords(m, 'Ada Lovelace', m.billing.undo).detail).toContain('No money moves: to give money back, use Note a refund instead.');
  });

  it('an older mark with no payment behind it keeps its own words', () => {
    const m = membership({}, { bills: [], undo: { kind: 'mark', paidPeriods: 1 } });
    expect(undoWords(m, 'Ada Lovelace', m.billing.undo)).toMatchObject({ link: 'Undo mark paid', question: "Take back the last payment noted for Ada Lovelace's Gold Monthly?" });
  });
});

describe('who may, and the gym\'s own days of grace', () => {
  it('reads the tick, never the job title', () => {
    expect(canRecordPayments(['members.confirm', 'billing.members'])).toBe(true);
    expect(canRecordPayments(['members.confirm', 'billing.manage'])).toBe(false);
    expect(canRecordPayments(undefined)).toBe(false);
    expect(NO_PAYMENTS_LINE).toBe(`You can't record payments. Ask the owner to turn on "Record members' payments" for you.`);
  });

  it('offers the three ways staff record by hand, and UPI after Cash in India alone', () => {
    const elsewhere = [
      { value: 'cash', label: 'Cash' },
      { value: 'card_at_desk', label: 'Card at the desk' },
      { value: 'bank_transfer', label: 'Bank transfer' },
    ];
    for (const country of ['US', 'CA', 'GB', 'in', null, undefined]) expect(paymentMethodsFor(country)).toEqual(elsewhere);
    expect(paymentMethodsFor('IN')).toEqual([
      { value: 'cash', label: 'Cash' },
      { value: 'upi', label: 'UPI' },
      { value: 'card_at_desk', label: 'Card at the desk' },
      { value: 'bank_transfer', label: 'Bank transfer' },
    ]);
  });

  it('lists the days to pick, keeps a number saved from elsewhere, and says each with a real date', () => {
    expect(graceChoices(0).map((c) => c.label)).toEqual(['None', '1 day', '2 days', '3 days', '5 days', '7 days', '10 days', '14 days', '21 days', '30 days', '45 days', '60 days']);
    expect(graceChoices(9).map((c) => c.value)).toEqual([0, 1, 2, 3, 5, 7, 9, 10, 14, 21, 30, 45, 60]);
    // Due on its due day and through the days of grace; Overdue from the day after.
    expect(graceExample(0)).toBe("A bill due on 1 March reads Overdue from 2 March if it isn't paid.");
    expect(graceExample(7)).toBe("A bill due on 1 March reads Overdue from 9 March if it isn't paid.");
    expect(graceExample(30)).toBe("A bill due on 1 March reads Overdue from 1 April if it isn't paid.");
  });
});

// ── 18a-ii: a bill staff cancelled, and refunds ─────────────────────────────
//
// The worst these words could do: say "Paid" of a month nobody paid for, or send a
// refund for more than was paid, or for a payment other than the one on screen.

describe('a cancelled bill and a refunded one say what happened, in their own words', () => {
  it('a bill staff cancelled says when, why and who; one cancelled with its membership says that', () => {
    const cancelled = billRow(bill({ state: 'void', cancelled: { reason: 'not_charging', on: '2026-10-12', by: 'Sam Owner' } }), 'GBP', TODAY);
    expect([cancelled.tag, cancelled.cancelled]).toEqual(['Voided', 'Voided 12 October 2026 by Sam Owner · Not charging for this one']);
    expect(billRow(bill({ state: 'void', cancelled: { reason: 'mistake', on: '2026-10-12', by: null } }), 'GBP', TODAY).cancelled).toBe('Voided 12 October 2026 · Billed by mistake');
    expect(billRow(bill({ state: 'void' }), 'GBP', TODAY).cancelled).toBe('Voided when the membership was cancelled');
    for (const state of ['paid', 'due', 'overdue', 'refunded']) expect(billRow(bill({ state }), 'GBP', TODAY).cancelled, state).toBeNull();
  });

  it('Refunded only when all of it went back; part of it is "Part refunded", with each refund on its own line', () => {
    const refund = { id: 'r1', amountMinor: 2000, method: 'bank_transfer', refundedOn: '2026-10-12', reason: 'charged_too_much', by: 'Sam Owner', receiptNumber: 5 };
    const part = billRow(bill({ state: 'paid', paidMinor: 4999, refundedMinor: 2000, payments: [payment({ refunds: [refund], voidedRefunds: [], refundableMinor: 2999 })] }), 'GBP', TODAY);
    expect(part.tag).toBe('Part refunded');
    expect(part.payments[0]).toMatchObject({ refundable: true, refunds: [{ id: 'r1', amount: '£20.00 refunded', detail: 'Bank transfer · 12 Oct 2026 · Charged too much · by Sam Owner' }] });
    const all = billRow(bill({ state: 'refunded', paidMinor: 4999, refundedMinor: 4999, payments: [payment({ refunds: [{ ...refund, amountMinor: 4999 }], voidedRefunds: [], refundableMinor: 0 })] }), 'GBP', TODAY);
    expect([all.tag, all.payments[0].refundable]).toEqual(['Refunded', false]);
    const none = billRow(bill({ state: 'paid', paidMinor: 4999, payments: [payment()] }), 'GBP', TODAY);
    expect([none.tag, none.payments[0].refundable, none.payments[0].refunds]).toEqual(['Paid', true, []]);
  });

  it('a month let off by a cancelled bill never reads Paid on the membership line', () => {
    const m = (payment, renewsOn, notCharged) => ({ notCharged, view: { renewsOn, payment } });
    expect(paymentLine(m({ state: 'paid', until: '2026-11-04' }, '2026-11-04', true), TODAY)).toEqual({ text: 'Nothing to pay now · next payment due 4 November 2026', due: false });
    expect(paymentLine(m({ state: 'paid', until: '2026-11-04' }, null, true), TODAY).text).toBe('Nothing more to pay');
    expect(paymentLine(m({ state: 'paid', until: null }, null, true), TODAY).text).toBe('Nothing to pay');
    // Paid for by a payment: as before.
    expect(paymentLine(m({ state: 'paid', until: '2026-11-04' }, '2026-11-04', false), TODAY).text).toBe('Paid · next payment due 4 November 2026');
    // All of the newest month's money given back: "Refunded", never "Paid".
    const back = (payment, renewsOn) => ({ notCharged: false, refundedInFull: true, view: { renewsOn, payment } });
    expect(paymentLine(back({ state: 'paid', until: '2026-11-04' }, '2026-11-04'), TODAY)).toEqual({ text: 'Refunded · next payment due 4 November 2026', due: false });
    expect(paymentLine(back({ state: 'paid', until: '2026-11-04' }, null), TODAY).text).toBe('Refunded');
    expect(paymentLine(back({ state: 'paid', until: null }, null), TODAY).text).toBe('Refunded');
    // Still with Square: the line waits for it, as the bill does.
    expect(paymentLine({ ...back({ state: 'paid', until: '2026-11-04' }, '2026-11-04'), refundPending: true }, TODAY).text).toBe('Refund pending · next payment due 4 November 2026');
    expect(paymentLine(back({ state: 'due', since: '2026-10-04' }, '2026-11-04'), TODAY).text).toBe('Payment due since 4 October 2026');
    // Owing again the month after: owing is said, whatever became of the month before.
    expect(paymentLine(m({ state: 'due', since: '2026-10-04' }, '2026-11-04', true), TODAY).text).toBe('Payment due since 4 October 2026');
  });
});

describe("a member's Refer a friend gift on a bill (20e-ii-b-ii-a)", () => {
  it('says what it took off, and nothing on a bill it was not taken off', () => {
    expect(billRow(bill({ amountMinor: 3999, gift: { offMinor: 1000, currency: 'GBP', friendName: 'Tara Shah' } }), 'GBP', TODAY).gift).toBe(
      'Refer a friend gift for inviting Tara Shah: £10.00 off',
    );
    expect(billRow(bill({ amountMinor: 3999, gift: { offMinor: 1000, currency: 'GBP', friendName: null } }), 'GBP', TODAY).gift).toBe('Refer a friend gift: £10.00 off');
    expect(billRow(bill({ gift: null }), 'GBP', TODAY).gift).toBeNull();
    expect(billRow(bill(), 'GBP', TODAY).gift).toBeNull();
  });
});

describe('which bills are drawn', () => {
  const b = (periodIndex, state) => bill({ id: `bill-${String(periodIndex)}`, periodIndex, state });
  const pay = (periodIndex) => ({ periodIndex, covers: null, leftMinor: 4999, dueOn: '2026-07-04', state: 'overdue' });

  it('the three newest, and the rest behind Show all', () => {
    const bills = [b(4, 'paid'), b(3, 'refunded'), b(2, 'void'), b(1, 'paid'), b(0, 'void')];
    expect(billsToDraw({ bills, pay: null }, false)).toEqual({ bills: bills.slice(0, 3), hidden: 2 });
    expect(billsToDraw({ bills, pay: null }, true)).toEqual({ bills, hidden: 0 });
  });

  it('a bill still to be paid is never folded away, however old, and there may be several', () => {
    const paid = [b(5, 'paid'), b(4, 'paid'), b(3, 'paid')];
    const old = [b(2, 'overdue'), b(1, 'paid'), b(0, 'due')];
    // The server names one bill to pay; the other unpaid one is drawn too.
    for (const named of [pay(0), pay(2), null]) {
      expect(billsToDraw({ bills: [...paid, ...old], pay: named }, false)).toEqual({ bills: [...paid, old[0], old[2]], hidden: 1 });
    }
    // Among the newest: drawn once, in its place.
    const newest = [b(3, 'overdue'), b(2, 'paid'), b(1, 'paid'), b(0, 'paid')];
    expect(billsToDraw({ bills: newest, pay: pay(3) }, false)).toEqual({ bills: newest.slice(0, 3), hidden: 1 });
    // A payment for a period with no bill yet adds nothing.
    expect(billsToDraw({ bills: newest, pay: pay(4) }, false).bills).toHaveLength(3);
  });
});

describe('Void bill (was Cancel this bill)', () => {
  const owing = membership({}, { cancel: { billId: bill().id } });

  it('is offered for the bill the server names, and for no other', () => {
    expect(billToCancel(owing)).toMatchObject({ id: bill().id });
    expect(billToCancel(membership())).toBeNull();
    expect(billToCancel(membership({}, { cancel: { billId: 'not-on-the-page' } }))).toBeNull();
    expect(billToCancel({ billing: null })).toBeNull();
  });

  it('names the person, the amount and the days, what stops being owed and what stays', () => {
    expect(cancelBillWords(owing, 'Ada Lovelace', true, billToCancel(owing))).toEqual({
      question: "Void this £49.99 bill for Ada Lovelace's Gold Monthly?",
      detail:
        "It is the bill for 4 October 2026 to 3 November 2026. Ada Lovelace will owe nothing for it. Ada Lovelace keeps the membership and its dates. The bill stays on this page, marked Voided, with who voided it and why. This can't be undone.",
      button: 'Void bill',
      done: 'That £49.99 bill was voided. Nothing is outstanding for it.',
    });
    // A membership that is over, or a fixed term with no days on its bill: nothing said that is not so.
    const over = membership({}, { bills: [bill({ covers: null })], cancel: { billId: bill().id } });
    expect(cancelBillWords(over, 'this person', false, billToCancel(over)).detail).toBe(
      "It is the bill. This person will owe nothing for it. The bill stays on this page, marked Voided, with who voided it and why. This can't be undone.",
    );
  });

  it('wants a reason picked, and sends only that', () => {
    expect(cancelBillBody({ reason: '' })).toEqual({ problem: 'Pick why you are voiding it.', body: null });
    expect(cancelBillBody({ reason: 'mistake' })).toEqual({ problem: null, body: { reason: 'mistake' } });
    expect(CANCEL_REASONS.map((r) => r.label)).toEqual(['Billed by mistake', 'Not charging for this one', 'Something else']);
  });
});

describe('Note a refund', () => {
  const paid = payment({ refunds: [], voidedRefunds: [], refundableMinor: 4999 });
  const m = membership({}, { bills: [bill({ state: 'paid', paidMinor: 4999, payments: [paid] })], pay: null });
  const key = () => '99999999-9999-4999-8999-999999999999';

  it('starts at what can still be refunded, for the payment pressed', () => {
    expect(refundDraft(m, paid, key)).toEqual({ paymentId: paid.id, requestKey: key(), amount: '49.99', method: '', reason: '' });
    expect(refundDraft(m, { ...paid, refundableMinor: 2999 }, key).amount).toBe('29.99');
    expect(paymentOf(m, paid.id)).toBe(paid);
    expect(paymentOf(m, 'another')).toBeNull();
  });

  it('says which payment, that no money moves, and that the membership is kept', () => {
    expect(refundWords(m, 'Ada Lovelace', paid, true)).toEqual({
      title: "Note a refund for Ada Lovelace's Gold Monthly",
      detail:
        'This is for the £49.99 paid on 4 October 2026. It only writes the refund in your records: give the money back yourself. Ada Lovelace keeps the membership and its dates: to end it, use Cancel membership.',
    });
    const some = refundWords(m, 'Ada Lovelace', { ...paid, refundableMinor: 2999 }, false).detail;
    expect(some).toBe('This is for the £49.99 paid on 4 October 2026. £29.99 of it can still be refunded. It only writes the refund in your records: give the money back yourself.');
  });

  it('sends the amount typed, to the penny, and never more than can be refunded', () => {
    const draft = (over) => ({ ...refundDraft(m, paid, key), method: 'cash', reason: 'paid_twice', ...over });
    expect(refundBody(m, paid, draft({}))).toEqual({ problem: null, body: { requestKey: key(), amountMinor: 4999, method: 'cash', reason: 'paid_twice' } });
    expect(refundBody(m, paid, draft({ amount: '20' })).body?.amountMinor).toBe(2000);
    expect(refundBody(m, paid, draft({ amount: '0.01' })).body?.amountMinor).toBe(1);
    expect(refundBody(m, paid, draft({ amount: '50.00' }))).toEqual({ problem: 'That is more than can be refunded. £49.99 is the most.', body: null });
    expect(refundBody(m, { ...paid, refundableMinor: 2999 }, draft({ amount: '30' })).problem).toBe('That is more than can be refunded. £29.99 is the most.');
    for (const amount of ['', '0', '-5', 'abc', '1.999']) expect(refundBody(m, paid, draft({ amount })).body, amount).toBeNull();
    expect(refundBody(m, paid, draft({ method: '' })).problem).toBe('Pick how you gave it back.');
    expect(refundBody(m, paid, draft({ reason: '' })).problem).toBe('Pick why it was refunded.');
    expect(refundedWords(m, 2000)).toBe('£20.00 noted as refunded.');
    expect(REFUND_REASON_CHOICES.map((r) => r.label)).toEqual(['Paid twice', 'Charged too much', 'Leaving or cancelled', 'Something else']);
  });

  it('Void refund names the refund it voids', () => {
    const refund = { id: 'r1', amountMinor: 2000, method: 'cash', refundedOn: '2026-10-12', reason: 'other', by: null, receiptNumber: 5 };
    const with1 = membership({}, { bills: [bill({ state: 'paid', paidMinor: 4999, refundedMinor: 2000, payments: [{ ...paid, refunds: [refund] }] })] });
    expect(voidRefundWords(with1, 'Ada Lovelace', paid.id, 'r1')).toMatchObject({
      question: "Void the £20.00 refund noted on 12 October 2026 for Ada Lovelace's Gold Monthly?",
      button: 'Void refund',
      done: 'That refund was voided.',
    });
    expect(voidRefundWords(with1, 'Ada Lovelace', paid.id, 'gone').question).toBe("Void this refund for Ada Lovelace's Gold Monthly?");
  });
});

describe('a bill says its tax (18b-iii)', () => {
  const bill = (over = {}) => ({ amountMinor: 5900, taxes: [], ...over });
  it('on top: the price before it, the tax, and its name and rate; inside: how much of it is tax; none: nothing', () => {
    expect(billTaxLine(bill({ taxes: [{ name: 'GST', pcm: 18000, included: false, minor: 900 }] }), 'USD')).toBe('$50.00 plus $9.00 GST 18%');
    expect(billTaxLine(bill({ amountMinor: 5000, taxes: [{ name: 'VAT', pcm: 20000, included: true, minor: 833 }] }), 'GBP')).toBe('Includes £8.33 VAT 20%');
    expect(billTaxLine(bill({ amountMinor: 5411, taxes: [{ name: 'Sales tax', pcm: 8250, included: false, minor: 412 }] }), 'USD')).toBe('$49.99 plus $4.12 Sales tax 8.25%');
    expect(billTaxLine(bill(), 'USD')).toBeNull();
    // Several taxes, each with its own amount (18b-v-b).
    expect(billTaxLine(bill({ amountMinor: 11498, taxes: [{ name: 'GST', pcm: 5000, included: false, minor: 500 }, { name: 'QST', pcm: 9975, included: false, minor: 998 }] }), 'CAD')).toBe('CA$100.00 plus CA$5.00 GST 5% and CA$9.98 QST 9.975%');
    expect(billTaxLine(bill({ amountMinor: 100000, taxes: [{ name: 'CGST', pcm: 9000, included: true, minor: 7627 }, { name: 'SGST', pcm: 9000, included: true, minor: 7627 }] }), 'INR')).toBe('Includes ₹76.27 CGST 9% and ₹76.27 SGST 9%');
  });
});

describe('a void (18o)', () => {
  it('after a payment is voided, says who owes what again and what to press next, from the answer sent back', () => {
    const owed = bill({ state: 'due', paidMinor: 0, payments: [] });
    const after = membership({}, { bills: [owed], cancel: { billId: owed.id } });
    expect(paymentVoidedWords(after, 'ada Lovelace', owed.id)).toBe(
      'Payment voided. Ada Lovelace owes £49.99 for 4 Oct – 3 Nov 2026 again. If they paid, record the right amount. If they owe nothing, void the bill.',
    );
    // Part of it still paid: only the rest is owed, and a bill with a payment on it is not offered to be voided.
    const part = bill({ state: 'due', paidMinor: 1999, payments: [payment({ amountMinor: 1999 })] });
    expect(paymentVoidedWords(membership({}, { bills: [part], cancel: null }), 'Ada Lovelace', part.id)).toBe(
      'Payment voided. Ada Lovelace owes £30.00 for 4 Oct – 3 Nov 2026 again. If they paid, record the right amount.',
    );
    // The answer did not hold the bill: nothing is said that is not known.
    expect(paymentVoidedWords(null, 'Ada Lovelace', owed.id)).toBe('Payment voided.');
  });

  it('says when, who and why, and leaves out what is not known', () => {
    const words = { wrong_amount: 'Wrong amount' };
    expect(voidedLine({ reason: 'wrong_amount', on: '2026-10-15', by: 'Priya Desk' }, words)).toBe('Voided 15 October 2026 by Priya Desk · Wrong amount');
    expect(voidedLine({ reason: null, on: '2026-10-15', by: 'Priya Desk' }, words)).toBe('Voided 15 October 2026 by Priya Desk');
    // Not this bill (18d-iii-b-i) voids nothing: the payment is off the bill and its money still in Square.
    expect(voidedLine({ reason: 'not_this_bill', on: '2026-10-15', by: 'Priya Desk' }, words)).toBe('Taken off this bill 15 October 2026 by Priya Desk. The money is still in Square.');
    expect(voidedLine({ reason: 'wrong_amount', on: '2026-10-15', by: null }, words)).toBe('Voided 15 October 2026 · Wrong amount');
  });

  it('a voided payment sits among the payments by its receipt number, crossed out and never refundable', () => {
    const voided = { ...payment({ id: 'v1', receiptNumber: 3 }), voided: { reason: 'mistake', on: '2026-10-05', by: 'Sam Owner' } };
    delete voided.refunds;
    delete voided.refundableMinor;
    const row = billRow(bill({ state: 'paid', paidMinor: 4999, payments: [payment()], voidedPayments: [voided] }), 'GBP', TODAY);
    expect(row.payments.map((p) => [p.id, p.refundable, p.voided])).toEqual([
      ['v1', false, 'Voided 5 October 2026 by Sam Owner · Recorded by mistake'],
      [payment().id, true, null],
    ]);
  });
});

describe('a freeze fee on the bills (18z)', () => {
  const fee = {
    id: '55555555-5555-4555-8555-555555555555',
    fee: 'freeze',
    of: 'membership',
    forName: 'Gold Monthly',
    on: '2026-10-22',
    to: '2026-11-21',
    amountMinor: 1000,
    taxes: [],
    dueOn: '2026-10-22',
    state: 'due',
    waived: null,
    stillOwed: true,
    payments: [],
    voidedPayments: [],
    can: { pay: true, waive: true, voidPaymentId: null },
  };

  it('names the month it is for, never one day, wherever it is said', () => {
    const row = feeRow(fee, 'USD', '2026-10-22');
    expect([row.title, row.about, row.when, row.amount]).toEqual(['Freeze fee', 'Monthly fee while frozen · Gold Monthly, 22 Oct – 21 Nov 2026', 'Due today', '$10.00']);
    expect(feeForWords(fee)).toBe('Gold Monthly, frozen 22 Oct – 21 Nov 2026');
    expect(waiveFeeWords(fee, 'USD', 'Maya Rao').detail).toMatch(/^It is for Gold Monthly, frozen 22 Oct – 21 Nov 2026\. Maya Rao will owe nothing for it\./);
    expect(feeTakeWords(fee, 'USD')).toEqual({ title: 'Take $10.00 for the freeze fee', about: 'It is for Gold Monthly, frozen 22 Oct – 21 Nov 2026.' });
  });

  it('a freeze fee paid for a month the membership was unfrozen by: no longer owed, and why', () => {
    const row = feeRow({ ...fee, state: 'paid', stillOwed: false, payments: [{ id: '77777777-7777-4777-8777-777777777777', amountMinor: 1000, method: 'cash', paidOn: '2026-10-22', by: 'Sam', receiptNumber: 3 }] }, 'USD', '2026-10-22');
    expect(row.waived).toBe('No longer outstanding: the membership was unfrozen or cancelled by the day this month began. If you gave the money back, void the payment.');
  });

  it('M4: a no-show fee no longer owed while it is being paid says what it waits for, by the way it is being paid', () => {
    const noShow = { ...fee, fee: 'no_show', of: 'class', forName: 'Spin', to: null, stillOwed: false, can: { pay: false, waive: true, voidPaymentId: null } };
    const said = (over) => feeRow({ ...noShow, ...over }, 'USD', '2026-10-22').waived;
    const why = 'They were marked Came, or the class was cancelled.';
    const page = { id: '88888888-8888-4888-8888-888888888888', payerName: 'Ravi Das' };
    for (const [over, words] of [
      [{}, why],
      [{ appPayment: page }, `${why} It comes off once their payment page in the app closes, if nothing was paid.`],
      [{ terminalWaiting: true }, `${why} It comes off by itself if the payment on the Terminal does not go through.`],
      [{ charging: true }, `${why} It comes off by itself if the card payment does not go through.`],
      [{ appCheck: { why: 'gone' } }, `${why} Waive this fee once you have checked Square.`],
      // Square never answered a payment for it: staff check Square before they waive it.
      [{ cardUnchecked: { brand: 'VISA', last4: '1111', on: '2026-10-21' } }, `${why} Waive this fee once you have checked Square.`],
      [{ terminalUnchecked: { on: '2026-10-21' } }, `${why} Waive this fee once you have checked Square.`],
      [{ state: 'overdue', terminalWaiting: true }, `${why} It comes off by itself if the payment on the Terminal does not go through.`],
      // Still owed: nothing is waited for, whatever is being paid.
      [{ stillOwed: true, terminalWaiting: true }, null],
      [{ stillOwed: true, charging: true }, null],
    ]) {
      expect(said(over), JSON.stringify(over)).toBe(words);
    }
    expect(feeHeldWords({ terminalWaiting: false, charging: false, appPayment: null, appCheck: null })).toBe('');
  });

  it('M4: a fee whose payment on the Terminal Square never answered says to check Square, owed or not, as for the card on file', () => {
    const noShow = { ...fee, fee: 'no_show', of: 'class', forName: 'Spin', to: null, can: { pay: false, waive: true, voidPaymentId: null } };
    const line = "Square didn't say whether the Terminal took this payment on 21 Oct. Check your Square Dashboard before taking payment another way.";
    expect(feeRow({ ...noShow, stillOwed: false, terminalUnchecked: { on: '2026-10-21' } }, 'USD', '2026-10-22').declined).toBe(line);
    expect(feeRow({ ...noShow, stillOwed: true, can: { ...noShow.can, pay: true }, terminalUnchecked: { on: '2026-10-21' } }, 'USD', '2026-10-22').declined).toBe(line);
    expect(feeRow({ ...noShow, stillOwed: false, terminalUnchecked: null }, 'USD', '2026-10-22').declined).toBeNull();
  });

  it('a late cancel fee still says its one day', () => {
    expect(feeForWords({ ...fee, fee: 'late_cancel', of: 'class', forName: 'Yoga', to: null })).toBe('Yoga on 22 October 2026');
  });

  it('the freeze fee box: typed amounts and 0 for none; anything else is not an amount', () => {
    expect([freezeFeeFromText('10', 'USD'), freezeFeeFromText('9.99', 'USD'), freezeFeeFromText('0', 'USD'), freezeFeeFromText('', 'USD')]).toEqual([1000, 999, 0, 0]);
    expect([freezeFeeFromText('1.2.3', 'USD'), freezeFeeFromText('10', null)]).toEqual([null, null]);
    expect([freezeFeeText(1000, 'USD'), freezeFeeText(0, 'USD'), freezeFeeText(1000, null)]).toEqual(['10.00', '0', '0']);
  });
});

// M2: a box keeps what it was opened for. Every way the page as read now can differ from what the
// box opened with, for each kind of box: only "the very same" lets the box stand.
describe('M2: a box acts only on what it showed when it opened', () => {
  const owed = (over = {}) => ({ periodIndex: 0, covers: bill().covers, leftMinor: 4999, dueOn: '2026-10-04', state: 'due', ...over });
  const withPay = (pay) => membership({}, { pay });
  const target = payTarget(withPay(owed()));

  it.each([
    ['the same bill, the same amount left', withPay(owed()), true],
    ['the same bill, the due day read again', withPay(owed({ state: 'overdue' })), true],
    ['the same bill, its days moved (the box would show the old ones)', withPay(owed({ covers: { from: '2026-10-11', to: '2026-11-10' } })), false],
    ['the same bill, another due day', withPay(owed({ dueOn: '2026-10-11' })), false],
    ['the same bill, its days now none', withPay(owed({ covers: null })), false],
    ['the next bill', withPay(owed({ periodIndex: 1 })), false],
    ['the same bill, part paid elsewhere', withPay(owed({ leftMinor: 2000 })), false],
    ['the same bill, more left (a payment voided elsewhere)', withPay(owed({ leftMinor: 9998 })), false],
    ['nothing owed any more', withPay(null), false],
    ['no bills sent at all', { ...withPay(owed()), billing: null }, false],
  ])('Record payment, %s: %s', (_, now, same) => {
    expect(payStillOwed(now, target)).toBe(same);
  });

  it('a box opened with nothing owed stands for nothing, and sends nothing', () => {
    expect(payTarget(withPay(null))).toBeNull();
    expect(payStillOwed(withPay(owed()), null)).toBe(false);
    expect(paymentBody(withPay(owed()), { target: null, requestKey: 'k', amount: '49.99', method: 'cash' })).toEqual({ problem: BOX_CHANGED.record, body: null });
  });

  it('sends the period the box opened for, never the one owed as the page reads now', () => {
    const now = withPay(owed({ periodIndex: 1 }));
    expect(paymentBody(now, { target, requestKey: 'k', amount: '49.99', method: 'cash' }).body).toMatchObject({ periodIndex: 0, amountMinor: 4999 });
  });

  const voidA = { kind: 'payment', paymentId: 'pay-a' };
  const markAt = (paidPeriods) => ({ kind: 'mark', paidPeriods });
  it.each([
    ['the same payment', voidA, voidA, true],
    ['another payment', voidA, { kind: 'payment', paymentId: 'pay-b' }, false],
    ['nothing to void any more', voidA, null, false],
    ['an older mark now instead', voidA, markAt(0), false],
    ['the same mark', markAt(1), markAt(1), true],
    ['another mark', markAt(1), markAt(2), false],
    ['a payment now instead of the mark', markAt(1), voidA, false],
    ['nothing to take back any more', markAt(1), null, false],
  ])('Void payment and Undo mark paid, %s', (_, opened, now, same) => {
    const box = undoTarget(membership({}, { undo: opened }));
    expect(undoStill(membership({}, { undo: now }), box)).toBe(same);
  });

  it.each([
    ['the same bill', 'bill-a', 'bill-a', true],
    ['another bill', 'bill-a', 'bill-b', false],
    ['none can be voided now', 'bill-a', null, false],
    ['the box opened on none', null, 'bill-a', false],
  ])('Void bill, %s', (_, opened, now, same) => {
    expect(billStillCancellable(membership({}, { cancel: now === null ? null : { billId: now } }), opened)).toBe(same);
  });

  const fee = (can, amountMinor = 500) => ({ id: 'fee-1', amountMinor, can });
  it.each([
    ['Record payment, still owed at the same amount', 'payFee', fee({ pay: true, waive: true, voidPaymentId: null }), fee({ pay: true, waive: true, voidPaymentId: null }), true],
    ['Record payment, paid elsewhere', 'payFee', fee({ pay: true, waive: true, voidPaymentId: null }), fee({ pay: false, waive: false, voidPaymentId: 'p1' }), false],
    ['Record payment, another amount', 'payFee', fee({ pay: true, waive: true, voidPaymentId: null }), fee({ pay: true, waive: true, voidPaymentId: null }, 700), false],
    ['Waive, still waivable', 'waiveFee', fee({ pay: true, waive: true, voidPaymentId: null }), fee({ pay: true, waive: true, voidPaymentId: null }), true],
    ['Waive, waived or paid elsewhere', 'waiveFee', fee({ pay: true, waive: true, voidPaymentId: null }), fee({ pay: false, waive: false, voidPaymentId: null }), false],
    ['Void payment, the same payment', 'voidFeePayment', fee({ pay: false, waive: false, voidPaymentId: 'p1' }), fee({ pay: false, waive: false, voidPaymentId: 'p1' }), true],
    ['Void payment, another payment', 'voidFeePayment', fee({ pay: false, waive: false, voidPaymentId: 'p1' }), fee({ pay: false, waive: false, voidPaymentId: 'p2' }), false],
    ['Void payment, voided elsewhere', 'voidFeePayment', fee({ pay: false, waive: false, voidPaymentId: 'p1' }), fee({ pay: true, waive: true, voidPaymentId: null }), false],
    ['any box, the fee taken off', 'payFee', fee({ pay: true, waive: true, voidPaymentId: null }), null, false],
  ])("a fee's box, %s", (_, what, opened, now, same) => {
    expect(feeStill(now, { what, ...feePayDraft(opened, () => 'k') })).toBe(same);
  });

  it.each([
    ['no answer at all', new Error('Network Error'), true],
    ['an answer this screen cannot read', { isContractError: true, response: { status: 200, data: {} } }, true],
    ['a server error', { response: { status: 500, data: {} } }, true],
    ['the server too busy', { response: { status: 503, data: {} } }, true],
    ['a refusal: somebody changed it first', { response: { status: 409, data: { error: 'held_membership_changed' } } }, false],
    ['a refusal: not allowed', { response: { status: 403, data: {} } }, false],
    ['a refusal: the amount', { response: { status: 422, data: {} } }, false],
    ['an answer with no status read', { response: { data: {} } }, false],
  ])('a press answered with %s: its outcome unknown is %s', (_, err, unknown) => {
    expect(pressOutcomeUnknown(err)).toBe(unknown);
  });

  it("a fee's Record payment sends the amount its box kept", () => {
    const opened = { id: 'fee-1', amountMinor: 500, can: { pay: true, waive: true, voidPaymentId: null } };
    const draft = { ...feePayDraft(opened, () => 'k'), method: 'cash' };
    expect(feePayBody(draft, { ...opened, amountMinor: 700 }).body).toEqual({ requestKey: 'k', amountMinor: 500, method: 'cash' });
  });

  it('the bill a box is open on is always drawn, however old', () => {
    const b = (periodIndex) => bill({ id: `bill-${String(periodIndex)}`, periodIndex, state: 'paid' });
    const bills = [b(4), b(3), b(2), b(1), b(0)];
    expect(billsToDraw({ bills, pay: null }, false, 'bill-0')).toEqual({ bills: [...bills.slice(0, 3), bills[4]], hidden: 1 });
    expect(billsToDraw({ bills, pay: null }, false, 'bill-4')).toEqual({ bills: bills.slice(0, 3), hidden: 2 });
    expect(billsToDraw({ bills, pay: null }, false, 'not-here')).toEqual({ bills: bills.slice(0, 3), hidden: 2 });
  });
});

// M5: every ending of a Square payment is said on its bill, read aloud as somebody who opened the app last week.
describe('M5: a refused charge, and money Square took that is not on the bill', () => {
  it('a refusal says nothing was taken and what to check; money taken says to refund it before taking payment again', () => {
    expect(cardRefusedLine({ brand: 'VISA', last4: '1111', on: '2026-10-20' })).toBe(
      "Square couldn't process the payment to Visa ending 1111 on 20 Oct. No money was taken. Check the card on file and your Square account, then try again or take payment another way.",
    );
    expect(notRecordedLine({ via: 'card', card: { brand: 'VISA', last4: '1111' }, on: '2026-10-20' })).toBe(
      "Square charged Visa ending 1111 on 20 Oct, but the payment wasn't applied to this bill. Refund it in your Square Dashboard before taking payment again.",
    );
    expect(notRecordedLine({ via: 'terminal', card: null, on: '2026-10-20' }, true)).toBe(
      "Square took a payment on the Terminal on 20 Oct, but it wasn't applied to this fee. Refund it in your Square Dashboard before taking payment again.",
    );
  });

  it("on a bill's box: money taken first, then the newest charge's ending, then the Terminal's", () => {
    const taken = { via: 'card', card: { brand: 'VISA', last4: '1111' }, on: '2026-10-19' };
    const row = billRow(bill({ notRecorded: taken, cardRefused: { brand: 'VISA', last4: '1111', on: '2026-10-20' }, terminalUnchecked: { on: '2026-10-18' } }), 'USD', TODAY);
    expect(row.declined).toBe(
      [
        "Square charged Visa ending 1111 on 19 Oct, but the payment wasn't applied to this bill. Refund it in your Square Dashboard before taking payment again.",
        "Square couldn't process the payment to Visa ending 1111 on 20 Oct. No money was taken. Check the card on file and your Square account, then try again or take payment another way.",
        "Square didn't say whether the Terminal took this payment on 18 Oct. Check your Square Dashboard before taking payment another way.",
      ].join(' '),
    );
    // A decline is the newest charge's ending: a refusal kept from before it is not said beside it.
    const declinedRow = billRow(bill({ cardDeclined: { brand: 'VISA', last4: '1111', on: '2026-10-20', reason: 'declined', next: null, stop: 'manual', notice: null }, cardRefused: null }), 'USD', TODAY);
    expect(declinedRow.declined).toMatch(/^Visa ending 1111 was declined on 20 Oct\./);
    expect(billRow(bill(), 'USD', TODAY).declined).toBeNull();
  });

  // Its bills drawn under it are other periods', so it never says "this bill": it names the payment by the day it is due.
  it('a period paid ahead with no bill yet names the payment due; nothing where it says none', () => {
    const pay = { periodIndex: 1, dueOn: '2026-11-20', notRecorded: null, cardDeclined: null, cardRefused: null, cardUnchecked: null, terminalUnchecked: null };
    expect(payCheckLine({ ...pay, notRecorded: { via: 'card', card: { brand: 'VISA', last4: '1111' }, on: '2026-10-20' } })).toBe(
      "Square charged Visa ending 1111 on 20 Oct for the payment due 20 Nov 2026, but it wasn't applied. Refund it in your Square Dashboard before taking payment again.",
    );
    expect(payCheckLine({ ...pay, notRecorded: { via: 'terminal', card: null, on: '2026-10-20' } })).toBe(
      "Square took a payment on the Terminal on 20 Oct for the payment due 20 Nov 2026, but it wasn't applied. Refund it in your Square Dashboard before taking payment again.",
    );
    expect(payCheckLine({ ...pay, cardUnchecked: { brand: 'VISA', last4: '1111', on: '2026-10-20' } })).toBe(
      "Square didn't say whether it charged Visa ending 1111 on 20 Oct for the payment due 20 Nov 2026. Check your Square Dashboard before taking payment another way.",
    );
    expect(payCheckLine({ ...pay, terminalUnchecked: { on: '2026-10-20' } })).toBe(
      "Square didn't say whether the Terminal took a payment on 20 Oct for the payment due 20 Nov 2026. Check your Square Dashboard before taking payment another way.",
    );
    // Round one, L1: a charge to the card on file declined or refused for it, said as its bill would, with no retry promised.
    expect(payCheckLine({ ...pay, cardRefused: { brand: 'VISA', last4: '1111', on: '2026-10-20' } })).toBe(
      "Square couldn't process the payment to Visa ending 1111 on 20 Oct for the payment due 20 Nov 2026. No money was taken. Check the card on file and your Square account, then try again or take payment another way.",
    );
    expect(payCheckLine({ ...pay, cardDeclined: { brand: 'VISA', last4: '1111', on: '2026-10-20', reason: 'insufficient_funds', next: null, stop: null, notice: null } })).toBe(
      'Visa ending 1111 was declined on 20 Oct for the payment due 20 Nov 2026. The card did not have enough funds.',
    );
    expect(payCheckLine(pay)).toBeNull();
    expect(payCheckLine({ periodIndex: 0, dueOn: '2026-10-20' })).toBeNull();
    expect(payCheckLine(null)).toBeNull();
  });

  it("a fee no longer owed with money taken on it is waived once Square is checked", () => {
    expect(feeHeldWords({ notRecorded: { via: 'terminal', card: null, on: '2026-10-20' } })).toBe(' Waive this fee once you have checked Square.');
  });
});
