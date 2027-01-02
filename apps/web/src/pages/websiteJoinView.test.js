// Pay online on a business's website (Q7): the box's checks, what it says they pay, what Pay sends, and the page Square
// sends them back to.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_PAY_ONLINE, codeProblem, paidParam, payBody, payOnlineProblem, returnWords, thenWords, dueToday } from './websiteJoinView';

const LINE = {
  typeId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  currency: 'USD',
  priceMinor: 9000,
  factsKey: 'f'.repeat(64),
  firstPayment: { amountMinor: 13500, joiningFeeMinor: 4500, part: false, covers: null },
  renews: null,
  agreement: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: null, version: 1, text: 'Terms.' },
};
const FILLED = { fullName: 'Vera Ortiz', email: 'Vera@Gmail.com ', phone: '', adult: true, agreed: true };

describe('Pay sends what the box showed, and nothing the person did not give', () => {
  it('the amount, the key of the details and the agreement are the line’s as quoted; the email is sent as typed, lower case', () => {
    expect(payBody(LINE, FILLED, ' 123456 ', 'k')).toEqual({
      requestKey: 'k',
      typeId: LINE.typeId,
      amountMinor: 13500,
      factsKey: LINE.factsKey,
      name: 'Vera Ortiz',
      email: 'vera@gmail.com',
      phone: null,
      code: '123456',
      adult: true,
      agreement: { agreementId: LINE.agreement.id },
    });
    expect(payBody({ ...LINE, agreement: null }, { ...FILLED, phone: ' +1 512 555 0142 ' }, '123456', 'k')).toMatchObject({ phone: '+1 512 555 0142', agreement: null });
  });
});

describe('the box asks for what is missing before a code is sent', () => {
  const cases = [
    [{ ...FILLED, fullName: '  ' }, LINE.agreement, 'Add your name.'],
    [{ ...FILLED, email: '' }, LINE.agreement, 'Add your email address.'],
    [{ ...FILLED, email: 'vera@gmail' }, LINE.agreement, 'Check your email address.'],
    [{ ...FILLED, adult: false }, LINE.agreement, 'Under 18? Join at the front desk with a parent or guardian.'],
    [{ ...FILLED, agreed: false }, LINE.agreement, 'Tick the box to agree to the membership agreement.'],
    [{ ...FILLED, agreed: false }, null, null],
    [FILLED, LINE.agreement, null],
  ];
  it.each(cases)('%#', (form, agreement, said) => expect(payOnlineProblem(form, agreement)).toBe(said));
  it('starts empty, with neither box ticked', () => expect(EMPTY_PAY_ONLINE).toEqual({ fullName: '', email: '', phone: '', adult: false, agreed: false }));
  it('the code is six digits', () => {
    expect(codeProblem('12345')).toBe('Enter the 6-digit code from the email.');
    expect(codeProblem('12345a')).toBe('Enter the 6-digit code from the email.');
    expect(codeProblem(' 123456 ')).toBeNull();
  });
});

describe('what they pay', () => {
  // Read in January 2026, so a day of that year has no year after it.
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-01-20T12:00:00Z') }));
  afterEach(() => vi.useRealTimers());
  it('due today, as a checkout shows it: the amount, then its joining fee or the days a part month covers', () => {
    expect(dueToday(LINE)).toEqual({ amount: '$135.00', detail: 'Includes a $45.00 joining fee.' });
    expect(dueToday({ ...LINE, firstPayment: { amountMinor: 9000, joiningFeeMinor: 0, part: false, covers: null } })).toEqual({ amount: '$90.00', detail: null });
    const part = dueToday({ ...LINE, firstPayment: { amountMinor: 7500, joiningFeeMinor: 4500, part: true, covers: { from: '2026-01-18', to: '2026-01-31' } } }, 'US');
    expect(part.amount).toBe('$75.00');
    expect(part.detail).toBe('For January 18 to January 31. Includes a $45.00 joining fee.');
  });
  it('after: a renewing one says how much, how often, from when and where it is paid; one paid once says nothing', () => {
    expect(thenWords(LINE, 'Canal Street Gym')).toBeNull();
    const monthly = { ...LINE, renews: { amountMinor: 9000, from: '2027-02-01', every: { count: 1, unit: 'month' } } };
    expect(thenWords(monthly, 'Canal Street Gym', 'US')).toBe('Then $90.00 every month from February 1, 2027, paid in the KWAZO app or at Canal Street Gym.');
    expect(thenWords(monthly, 'Canal Street Gym', 'GB')).toBe('Then $90.00 every month from 1 February 2027, paid in the KWAZO app or at Canal Street Gym.');
    const quarterly = { ...monthly, renews: { ...monthly.renews, every: { count: 3, unit: 'month' } } };
    expect(thenWords(quarterly, 'Canal Street Gym')).toContain('every 3 months');
  });
});

describe('back from Square', () => {
  const P = { id: 'p', name: 'Gold Monthly', gymName: 'Canal Street Gym', url: null, invited: true };
  it('says they are a member only once the server says paid', () => {
    expect(returnWords(null)).toEqual({ title: 'Checking your payment…', line: null, done: false });
    expect(returnWords({ ...P, state: 'open' }).done).toBe(false);
    expect(returnWords({ ...P, state: 'open' }).title).toBe('Checking your payment…');
    expect(returnWords({ ...P, state: 'paid' })).toEqual({ title: 'You\'re a member of Canal Street Gym. Gold Monthly is yours.', line: 'We\'ve emailed you an invitation to the KWAZO app.', done: true });
    expect(returnWords({ ...P, state: 'paid', invited: false }).line).toBe('Ask Canal Street Gym about the KWAZO app.');
    expect(returnWords({ ...P, state: 'closed' }).title).toBe('Payment not completed');
    expect(returnWords({ ...P, state: 'check' }).line).toBe('We couldn\'t confirm your payment. Canal Street Gym has been told and will check it.');
    for (const state of ['closed', 'check']) expect(returnWords({ ...P, state }).title).not.toMatch(/member/i);
  });
  it('reads the payment from the address only where it is a payment’s id', () => {
    expect(paidParam('?paid=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')).toBe('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    expect(paidParam('?x=1&paid=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')).toBe('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    for (const search of ['', '?paid=', '?paid=1', '?paid=../../x', '?paid=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbbX']) expect(paidParam(search)).toBeNull();
  });
});
