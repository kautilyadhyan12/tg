// PAY ONLINE ON A BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29, Q7): the words and checks of Join's Pay online box, and of
// the page Square sends the person back to. The box only draws them.
import { ENQUIRY_WORDS, WEBSITE_JOIN_PAID_PARAM, WEBSITE_JOIN_WORDS, everyWords, formatMinor } from '@app/shared';
import { dayWords } from './gymPublicView';

export const EMPTY_PAY_ONLINE = { fullName: '', email: '', phone: '', adult: false, agreed: false };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Why "Email me a code" cannot be pressed yet, or null. `agreement`: the agreement the line asks for, or null. */
export function payOnlineProblem(form, agreement) {
  if (form.fullName.trim() === '') return ENQUIRY_WORDS.needs_name;
  const email = form.email.trim();
  if (email === '') return 'Add your email address.';
  if (!EMAIL.test(email)) return ENQUIRY_WORDS.bad_email;
  if (!form.adult) return WEBSITE_JOIN_WORDS.adultHint;
  if (agreement !== null && !form.agreed) return 'Tick the box to agree to the membership agreement.';
  return null;
}

/** Why Pay cannot be pressed yet, or null. */
export const codeProblem = (code) => (/^\d{6}$/.test(code.trim()) ? null : 'Enter the 6-digit code from the email.');

/** What they pay today: "$135.00 today, with a $45.00 joining fee", or "$30.00 today for 18 to 31 January". `country`: the
 *  business's, whose way its days are written. */
export function dueToday(line, country = null) {
  const day = (one) => dayWords(one, undefined, { country });
  const fp = line.firstPayment;
  const parts = [];
  if (fp.part && fp.covers !== null) parts.push(`For ${day(fp.covers.from)} to ${day(fp.covers.to)}.`);
  if (fp.joiningFeeMinor > 0) parts.push(`Includes a ${formatMinor(fp.joiningFeeMinor, line.currency)} joining fee.`);
  return { amount: formatMinor(fp.amountMinor, line.currency), detail: parts.length > 0 ? parts.join(' ') : null };
}

/** A renewing membership's later payments, and where they are paid; null for one paid once. */
export function thenWords(line, gym, country = null) {
  if (line.renews === null || line.renews === undefined) return null;
  const r = line.renews;
  return `Then ${formatMinor(r.amountMinor, line.currency)} every ${everyWords(r.every.count, r.every.unit)} from ${dayWords(r.from, undefined, { country })}, paid in the KWAZO app or at ${gym}.`;
}

/** What Pay sends: the line as the box showed it, who they are, and the code from the email. */
export function payBody(line, form, code, requestKey) {
  const phone = form.phone.trim();
  return {
    requestKey,
    typeId: line.typeId,
    amountMinor: line.firstPayment.amountMinor,
    factsKey: line.factsKey,
    name: form.fullName.trim(),
    email: form.email.trim().toLowerCase(),
    phone: phone === '' ? null : phone,
    code: code.trim(),
    adult: true,
    agreement: line.agreement === null ? null : { agreementId: line.agreement.id },
  };
}

/** The page Square sent them back to: its heading and line, by how the payment stands. */
export function returnWords(payment) {
  if (payment === null) return { title: WEBSITE_JOIN_WORDS.waiting, line: null, done: false };
  switch (payment.state) {
    case 'paid':
      return { title: WEBSITE_JOIN_WORDS.paid(payment.gymName, payment.name), line: payment.invited ? WEBSITE_JOIN_WORDS.invited : WEBSITE_JOIN_WORDS.notInvited(payment.gymName), done: true };
    case 'closed':
      return { title: 'Payment not completed', line: WEBSITE_JOIN_WORDS.closed, done: true };
    case 'check':
      return { title: 'Payment being checked', line: WEBSITE_JOIN_WORDS.check(payment.gymName), done: true };
    default:
      return { title: WEBSITE_JOIN_WORDS.waiting, line: null, done: false };
  }
}

/** The payment named in the address Square sent them back to, or null. */
export function paidParam(search) {
  const id = new URLSearchParams(search).get(WEBSITE_JOIN_PAID_PARAM);
  return id !== null && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
