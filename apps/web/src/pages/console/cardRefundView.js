// REFUND TO CARD (ROADMAP 18d-iv-a; spec Part 3 §14.8): what the box under a payment says and sends. The money goes
// back through Square to the card that paid; the server decides again whether it can.
import { CARD_REFUND_TERMINAL_WORDS, CARD_REFUND_WORDS, REFUND_REASONS, REFUND_REASON_WORDS, cardName, cardRefundSentLine, currencyDecimals, formatMinor, minorToPriceText, priceToMinor } from '@app/shared';
import { dayWords } from './memberListView';

export const CARD_REFUND_REASONS = REFUND_REASONS.map((value) => ({ value, label: REFUND_REASON_WORDS[value] }));

/** Why a refund goes back. Nobody leaves over a fee (18d-iv-b-i). */
export const refundReasonsFor = (fee, reasons = CARD_REFUND_REASONS) => (fee === null ? reasons : reasons.filter((r) => r.value !== 'leaving'));

/** What stops a refund, said in the box. */
export const cardRefundBlockLine = (block) => CARD_REFUND_WORDS[block] ?? CARD_REFUND_WORDS.differs;

/** Where the money has to be given back another way, so the box offers Record a refund. */
export const blockNotes = (block) => block === 'too_old' || block === 'other_account';

/** The box's first state: all that can go back, and no reason picked. */
export const cardRefundDraft = (check, currency, newKey) => ({
  requestKey: newKey(),
  amount: minorToPriceText(check.leftMinor, currency),
  reason: '',
  tried: false,
  terminalId: check.terminals?.length === 1 ? check.terminals[0].id : '',
});

const capital = (name) => `${name.charAt(0).toUpperCase()}${name.slice(1)}`;

/** What Square gave back with no refund here yet, said in a stopped box. The app takes it in by itself, a member's payment
 *  (18d-iv-d-i) and a sale (18d-iv-d-ii) alike, so a note here would count it twice (M7). */
export function inSquareLine(m, check, thing = 'payment') {
  if (!(check.refundedInSquareMinor > 0)) return null;
  const shown = `Square shows ${formatMinor(check.refundedInSquareMinor, m.currency)} of this ${thing} was already refunded there.`;
  // All of a sale with less left in Square: its own line already says it comes by itself.
  return check.block === 'less_in_square' ? shown : `${shown} It will appear here automatically within the hour.`;
}

/** The box's words. `live`: the membership is in use. `fee`: the fee it paid (`feeRefundWords`), or null for a period. */
export function cardRefundBoxWords(m, name, payment, check, live, fee = null) {
  const some = check.leftMinor < payment.amountMinor ? ` ${formatMinor(check.leftMinor, m.currency)} of it can still be refunded.` : '';
  const keeps = live && fee === null ? ` ${capital(name)} keeps the membership and its dates: to end it, use Cancel membership.` : '';
  const forWhat = fee === null ? '' : ` for ${fee.about}`;
  return {
    title: `Refund ${name}'s ${fee === null ? m.typeName : fee.name} to ${payment.method === 'cash_app' ? 'Cash App' : 'the card'}`,
    detail: `This is for the ${formatMinor(payment.amountMinor, m.currency)} paid on ${dayWords(payment.paidOn)}${forWhat}.${some} ${CARD_REFUND_WORDS.fee} ${CARD_REFUND_WORDS.days}${keeps}`,
    // What Square gave back comes in by itself, a member's payment (18d-iv-d-i) and a sale (18d-iv-d-ii) alike.
    inSquare: check.refundedInSquareMinor > 0 ? `Square shows ${formatMinor(check.refundedInSquareMinor, m.currency)} more of this payment was refunded there. It will appear here automatically within the hour.` : null,
  };
}

/** Why the box cannot be sent as it stands, or null; and the body it sends. */
export function cardRefundBody(m, check, draft) {
  const amountMinor = priceToMinor(draft.amount, m.currency);
  if (amountMinor === null || amountMinor <= 0) {
    const decimals = currencyDecimals(m.currency) ?? 2;
    return { problem: decimals === 0 ? 'Type the amount to refund, as a whole number.' : 'Type the amount to refund, like 20 or 20.50.', body: null };
  }
  if (amountMinor > check.leftMinor) return { problem: `That is more than can be refunded. ${formatMinor(check.leftMinor, m.currency)} is the most.`, body: null };
  if (draft.reason === '') return { problem: 'Pick why it is being refunded.', body: null };
  const base = { requestKey: draft.requestKey, amountMinor, reason: draft.reason };
  if (check.onTerminal !== true) return { problem: null, body: base };
  if (draft.terminalId === '') return { problem: CARD_REFUND_TERMINAL_WORDS.pick, body: null };
  return { problem: null, body: { ...base, terminalId: draft.terminalId } };
}

/** The button says what it does and to which card, or to Cash App (Q7). */
export function cardRefundButton(m, check, draft, method = null) {
  const to = method === 'cash_app' ? 'Cash App' : check.card === null ? 'the card' : cardName(check.card);
  const amountMinor = priceToMinor(draft.amount, m.currency);
  if (check.onTerminal === true) return amountMinor === null || amountMinor <= 0 ? 'Refund on the Terminal' : `Refund ${formatMinor(amountMinor, m.currency)} on the Terminal`;
  return amountMinor === null || amountMinor <= 0 ? `Refund to ${to}` : `Refund ${formatMinor(amountMinor, m.currency)} to ${to}`;
}

/** Said under a payment while a refund to its card has no answer, or never had one. */
export function cardRefundOpenLine(open, currency) {
  const money = formatMinor(open.amountMinor, currency);
  if (open.decided !== null && open.decided !== undefined) {
    return `No refund needed on the ${money} refund of ${dayWords(open.on)}${open.decided.by === null ? ', decided' : `, decided by ${open.decided.by}`} on ${dayWords(open.decided.on)}.`;
  }
  if (open.failedInSquare === true) return `Square could not make the ${money} refund of ${dayWords(open.on)}. No money went back.`;
  if (open.noRecord === true) return `Square has no record of the ${money} refund of ${dayWords(open.on)}. No money went back.`;
  return open.lost
    ? `We don't know whether Square took the ${money} refund of ${dayWords(open.on)}. Check your Square Dashboard. If it went through, record the refund here.`
    : open.onTerminal === true
      ? `A refund of ${money} is waiting on the Terminal.`
      : `A refund of ${money} is waiting for Square's answer.`;
}

/** What the sentence under a payment says now, by its own press, never another refund of the same amount: it follows the
 *  refund as Square moves it on, so it never disagrees with the line under it, and says nothing once there is nothing true to
 *  say: the crossed-out line says a failure, and "We don't know whether…" a press Square never answered. `sent`: Square's answer
 *  to the press and the card's words; none for a sentence about anything else. `readSince`: the page has read again since the
 *  press, so what it holds of a press Square has not answered is up to date. */
export function cardRefundSaidNow(sent, payment, line, readSince = true) {
  if (sent === null || sent === undefined || sent.step === 'completed') return line;
  const refund = (payment?.refunds ?? []).find((r) => r.square?.pressId === sent.pressId);
  if (refund !== undefined) return cardRefundSentLine({ ...sent, step: refund.square.state }, sent.cardWords);
  if ((payment?.voidedRefunds ?? []).some((r) => r.square?.pressId === sent.pressId)) return null;
  if (sent.step === 'pending' || !readSince) return line;
  // Square has not answered: said while the press waits, and no longer once it has ended with nothing written.
  return payment?.cardRefund !== null && payment?.cardRefund !== undefined && !payment.cardRefund.lost ? line : null;
}

/** Whether anything on this person's page is waiting on Square: a refund it has not answered or not finished, or a
 *  member's payment page open in the app for a bill (18k-ii-a) or a fee (18k-ii-b), which the worker may find paid with
 *  nobody telling this page. */
export function waitsOnSquare(memberships) {
  return (memberships ?? []).some(
    (m) =>
      (m.billing?.appPayment ?? null) !== null ||
      (m.billing?.fees ?? []).some((f) => (f.appPayment ?? null) !== null) ||
      [...(m.billing?.bills ?? []), ...(m.billing?.fees ?? [])].some((b) => b.payments.some((p) => (p.cardRefund !== null && p.cardRefund !== undefined && !p.cardRefund.lost) || p.refunds.some((r) => r.square?.state === 'pending'))),
  );
}
