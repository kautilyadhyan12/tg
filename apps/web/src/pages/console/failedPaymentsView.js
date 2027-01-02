// FAILED PAYMENTS, its words (ROADMAP 18d-iii-ii-b). Pure, so the tests read every row without a
// browser. A row is short facts in a list, as a payments list in gym software shows them (Kd at the
// click-through: the person's page's whole sentence on every row read strangely); the facts are the
// ones the person's page says of that bill, and Try again's box uses Record payment's own words
// (`cardOnFileDetail`).
import { MEMBER_FEE_WORDS, cardName, formatMinor, gymPaymentsAvailability, orgWords } from '@app/shared';
import { paymentsElsewhereLine } from './paymentsView';
import { billDays, feeForWords, shortDay } from './memberBillsView';
import { cardOnFileDetail } from './cardChargeView';
import { dayOf, timeOf } from '../../utils/dayAndTime';

export { canSeeFailedPayments } from './failedPaymentsAccess';

export const FAILED_INTRO = "Card payments that were declined or couldn't be processed, and are still owed, the newest first.";
export const FAILED_NONE = 'No failed payments. When a payment to a card on file fails, it is listed here.';
export const failedNoSquare = (orgType) => `Cards on file are charged through Square. Connect Square to charge your ${orgWords(orgType).people}' saved cards.`;
export const FAILED_NO_SQUARE_STAFF = 'Cards on file are charged through Square. The owner can connect Square in Settings.';
export const FAILED_NO_COUNTRY_STAFF = 'The card payments you can take depend on where you are. The owner can choose your country in Settings.';

/** What the page says while no Square is connected, and its button: by the business's country, in the words Settings'
 *  Payments box uses, so a business Square does not serve is never told to connect it. `paymentsTo` and `countryTo`:
 *  those places in Settings, null for somebody who cannot open them. */
export function failedNotConnected({ country = null, orgType }, { paymentsTo = null, countryTo = null } = {}) {
  const availability = gymPaymentsAvailability(country);
  if (availability === 'square') {
    return paymentsTo === null ? { line: FAILED_NO_SQUARE_STAFF, button: null } : { line: failedNoSquare(orgType), button: { label: 'Connect Square', to: paymentsTo } };
  }
  if (availability === 'no_country' && countryTo === null) return { line: FAILED_NO_COUNTRY_STAFF, button: null };
  return {
    line: paymentsElsewhereLine({ availability, country }, orgType),
    button: availability === 'no_country' ? { label: 'Choose your country', to: countryTo } : null,
  };
}

/** "$75.00", or "$75.00 + £20.00" where a gym's bills are in more than one currency. */
export function totalWords(totals) {
  return totals.map((t) => formatMinor(t.minor, t.currency)).join(' + ');
}

/** "3 failed payments · $75.00 owed"; null where there are none. */
export function failedHeadline(summary) {
  if (summary.count === 0) return null;
  const many = summary.count === 1 ? '1 failed payment' : `${String(summary.count)} failed payments`;
  return `${many} · ${totalWords(summary.totals)} owed`;
}

/** What the row is for: "Gold Weekly · 17 Oct – 23 Oct 2026", or "Late cancel fee · Spin on 3 October". */
export function rowWhat(row) {
  if (row.fee !== null) return `${MEMBER_FEE_WORDS[row.fee.kind]} · ${feeForWords({ fee: row.fee.kind, forName: row.fee.forName, on: row.fee.on, to: row.fee.to })}`;
  return row.covers === null ? row.typeName : `${row.typeName} · ${billDays(row.covers)}`;
}

export const rowAmount = (row) => formatMinor(row.leftMinor, row.currency);

/** Why the bank declined it, in a few words. */
const REASONS = {
  insufficient_funds: 'Not enough funds',
  expired: 'Card expired',
  call_bank: 'The bank asked the cardholder to contact them',
  closed: 'Card account closed',
  not_accepted: 'Card not valid or not accepted',
  declined: 'No reason given by the bank',
};

/** The email to the cardholder about the decline. */
function emailWords(notice) {
  if (notice === null || notice === undefined) return null;
  switch (notice.state) {
    case 'emailed':
      return `Emailed on ${shortDay(notice.on, false)}`;
    case 'sending':
      return 'Sending';
    case 'no_email':
      return 'No email address on file. Contact them directly.';
    default:
      return 'Could not be sent. Contact them directly.';
  }
}

/** "13:15 on 24 Oct", or "1:15 PM on 24 Oct": the business's own time, on the clock it chose. */
export const whenWords = (iso, timezone, clockFormat) => `${timeOf(iso, timezone, clockFormat)} on ${dayOf(iso, timezone, false)}`;

/** What happens next, or what staff do: the one line a row's buttons act on. */
export function nextStep(row, timezone, clockFormat) {
  const retry = row.retry;
  const d = row.declined;
  // Square refused it (M5): nothing was taken, and the card on file or the business's Square account is checked first.
  if (d === null && retry.kind === 'charge') return 'Check the card on file and your Square account, then try again.';
  if (retry.kind === 'wait') return `This card can be tried again from ${whenWords(retry.from, timezone, clockFormat)} (Square recommends waiting 24 hours). Or add a new card, or take payment another way.`;
  if (retry.kind === 'no') {
    switch (retry.why) {
      case 'no_card':
        return 'No card on file. Add a new card, or take payment another way.';
      case 'new_card':
        return 'The bank declined this card permanently. Add a new card, or take payment another way.';
      case 'tried_out':
        return 'Tried 3 times. Add a new card, or take payment another way.';
      case 'square':
        return 'Square is not connected. Take payment another way.';
      case 'currency':
        return 'Priced in another currency from your Square account. Take payment another way.';
      default:
        return 'An earlier payment for this membership is due first. Take payment opens it.';
    }
  }
  if (d === null) return 'Not retried automatically. Try again, or take payment another way.';
  if (d.next !== null && d.next !== undefined) return `Retried automatically on ${shortDay(d.next, false)}, or try again now`;
  if (d.stop === 'bank') return 'Not retried automatically. Ask the cardholder to contact their bank, then try again.';
  return 'Not retried automatically. Try again, or take payment another way.';
}

/** The row's facts, label and value, in the order a payments list shows them. */
export function rowFacts(row, timezone, clockFormat) {
  const d = row.declined;
  // Square refused it (M5): no bank's reason and no email to the cardholder.
  if (d === null) {
    const r = row.refused;
    return [
      { label: 'Card', value: cardName(r) },
      { label: 'Failed on', value: shortDay(r.on, false) },
      { label: 'Reason', value: "Square couldn't process the payment. No money was taken." },
      { label: 'Next step', value: nextStep(row, timezone, clockFormat) },
    ];
  }
  const email = emailWords(d.notice);
  return [
    { label: 'Declined card', value: cardName(d) },
    { label: 'Declined on', value: shortDay(d.on, false) },
    { label: 'Reason', value: REASONS[d.reason] ?? REASONS.declined },
    { label: 'Next step', value: nextStep(row, timezone, clockFormat) },
    ...(email === null ? [] : [{ label: 'Cardholder email', value: email }]),
  ];
}

/** A new card is what this row needs before the card can be charged. */
export const needsCard = (row) => row.retry.kind === 'no' && ['no_card', 'new_card', 'tried_out'].includes(row.retry.why);

/** A new card can be added and charged from the row: where it needs one, and where the card on
 *  file can be charged or is waiting a day (a new card is charged at once). */
export const canAddCard = (row) => needsCard(row) || row.retry.kind === 'wait' || row.retry.kind === 'charge';

/** Try again's box: what pressing Charge does, said before it is pressed. */
export function tryAgainDetail(row) {
  const retry = row.retry;
  return cardOnFileDetail({ ...retry.card, payerName: retry.payerName, expired: retry.expired }, retry.amountMinor, row.currency, row.name);
}

/** Try again's button inside its box. */
export const chargeButton = (row) => `Charge ${formatMinor(row.retry.amountMinor, row.currency)}`;

/** Overview's line: null where there are none. */
export function overviewLine(summary) {
  if (summary.count === 0) return null;
  const many = summary.count === 1 ? '1 card payment failed and is still owed' : `${String(summary.count)} card payments failed and are still owed`;
  return { value: `${many}.`, owed: `${totalWords(summary.totals)} owed` };
}
