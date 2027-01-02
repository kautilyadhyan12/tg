import { describe, expect, it } from 'vitest';
import { CARD_DECLINE_REASONS, SUPPORTED_COUNTRIES } from '@app/shared';
import { canAddCard, canSeeFailedPayments, failedHeadline, failedNotConnected, needsCard, nextStep, overviewLine, rowFacts, rowWhat } from './failedPaymentsView';

const declined = (over = {}) => ({ brand: 'VISA', last4: '0002', on: '2026-10-23', reason: 'declined', next: null, stop: 'bank', notice: { state: 'emailed', on: '2026-10-23' }, ...over });
const row = (over = {}) => ({
  typeName: 'Gold Weekly',
  declined: declined(),
  covers: { from: '2026-10-23', to: '2026-10-29' },
  fee: null,
  retry: { kind: 'charge' },
  ...over,
});

// Every kind of country, for whoever can open Settings and whoever cannot (33f-ii).
describe('no Square connected, by country', () => {
  const PLACES = { paymentsTo: '/pay', countryTo: '/country' };
  const said = (country, places, orgType = 'gym') => failedNotConnected({ country, orgType }, places);
  const INDIA = "Card and UPI payments for gyms in India are coming soon. Until then, record the payments you take at the desk on each person's page.";

  it.each(['US', 'CA', 'GB', 'IE', 'FR', 'ES', 'AU', 'JP'])('%s: Square is there to connect', (country) => {
    expect(said(country, PLACES)).toEqual({ line: "Cards on file are charged through Square. Connect Square to charge your members' saved cards.", button: { label: 'Connect Square', to: '/pay' } });
    expect(said(country, {})).toEqual({ line: 'Cards on file are charged through Square. The owner can connect Square in Settings.', button: null });
  });

  it('India: coming soon, for the owner and for staff, and no button to Square', () => {
    expect(said('IN', PLACES)).toEqual({ line: INDIA, button: null });
    expect(said('IN', {})).toEqual({ line: INDIA, button: null });
  });

  it.each([[null], [undefined], ['DE']])('no country a business can be in (%s): the button to choose one, or who can', (country) => {
    expect(said(country, PLACES)).toEqual({ line: 'Choose your country first. The card payments you can take depend on where you are.', button: { label: 'Choose your country', to: '/country' } });
    expect(said(country, {})).toEqual({ line: 'The card payments you can take depend on where you are. The owner can choose your country in Settings.', button: null });
  });

  it('every country a business can be in has a line, and Square is named only where it can be connected', () => {
    for (const country of SUPPORTED_COUNTRIES) expect(said(country, PLACES).line.includes('Square'), country).toBe(country !== 'IN');
  });
});

describe('Failed payments, in words', () => {
  it('the heading and Overview count every row, and add each currency on its own', () => {
    expect(failedHeadline({ count: 0, totals: [] })).toBeNull();
    expect(failedHeadline({ count: 1, totals: [{ currency: 'USD', minor: 2500 }] })).toBe('1 failed payment · $25.00 owed');
    expect(failedHeadline({ count: 3, totals: [{ currency: 'CAD', minor: 1000 }, { currency: 'USD', minor: 2500 }] })).toBe('3 failed payments · CA$10.00 + $25.00 owed');
    expect(overviewLine({ count: 0, totals: [] })).toBeNull();
    expect(overviewLine({ count: 1, totals: [{ currency: 'USD', minor: 2500 }] })).toEqual({ value: '1 card payment failed and is still owed.', owed: '$25.00 owed' });
    expect(overviewLine({ count: 2, totals: [{ currency: 'USD', minor: 5000 }] })?.value).toBe('2 card payments failed and are still owed.');
  });

  it('what a row is for: a period by its days, a membership of one period by its name, a fee by its own words', () => {
    expect(rowWhat(row())).toBe('Gold Weekly · 23 Oct – 29 Oct 2026');
    expect(rowWhat(row({ covers: null }))).toBe('Gold Weekly');
    expect(rowWhat(row({ fee: { kind: 'no_show', forName: 'Spin', on: '2026-10-21', to: null } }))).toMatch(/^No-show fee · Spin on /);
    expect(rowWhat(row({ fee: { kind: 'freeze', forName: 'Gold Monthly', on: '2026-10-22', to: '2026-11-21' } }))).toBe('Freeze fee · Gold Monthly, frozen 22 Oct – 21 Nov 2026');
  });

  it('a row is short facts: the card, the day, the reason, the next step and the email', () => {
    expect(rowFacts(row(), 'America/Chicago', 'US')).toEqual([
      { label: 'Declined card', value: 'Visa ending 0002' },
      { label: 'Declined on', value: '23 Oct' },
      { label: 'Reason', value: 'No reason given by the bank' },
      { label: 'Next step', value: 'Not retried automatically. Ask the cardholder to contact their bank, then try again.' },
      { label: 'Cardholder email', value: 'Emailed on 23 Oct' },
    ]);
    const short = row({ declined: declined({ reason: 'insufficient_funds', next: '2026-10-26', stop: null, notice: { state: 'no_email', on: null } }) });
    expect(rowFacts(short, 'America/Chicago', 'US').map((f) => f.value)).toEqual([
      'Visa ending 0002',
      '23 Oct',
      'Not enough funds',
      'Retried automatically on 26 Oct, or try again now',
      'No email address on file. Contact them directly.',
    ]);
    expect(rowFacts(row({ declined: declined({ notice: { state: 'sending', on: null } }) }), 'America/Chicago', 'US').at(-1)).toEqual({ label: 'Cardholder email', value: 'Sending' });
  });

  it('every reason has words of its own: a card not valid or not accepted never reads as no reason given (M3)', () => {
    const reasonOf = (over) => rowFacts(row({ declined: declined(over) }), 'America/Chicago', 'US').find((f) => f.label === 'Reason')?.value;
    expect(new Set(CARD_DECLINE_REASONS.map((reason) => reasonOf({ reason }))).size).toBe(CARD_DECLINE_REASONS.length);
    expect(reasonOf({ reason: 'not_accepted', stop: 'new_card' })).toBe('Card not valid or not accepted');
  });

  it("the next step says when it can be retried, in the gym's own time, or what to do instead", () => {
    expect(nextStep(row({ retry: { kind: 'wait', from: '2026-10-24T19:15:00.000Z' } }), 'America/Chicago', '12h')).toBe(
      'This card can be tried again from 2:15 PM on 24 Oct (Square recommends waiting 24 hours). Or add a new card, or take payment another way.',
    );
    expect(nextStep(row({ retry: { kind: 'no', why: 'new_card' } }), 'America/Chicago', 'US')).toMatch(/^The bank declined this card permanently\. Add a new card/);
    expect(nextStep(row({ retry: { kind: 'no', why: 'no_card' } }), 'America/Chicago', 'US')).toMatch(/^No card on file\. Add a new card/);
    for (const why of ['tried_out', 'square', 'currency', 'elsewhere']) {
      expect(nextStep(row({ retry: { kind: 'no', why } }), 'America/Chicago', 'US')).toMatch(/\.$/);
    }
    expect(['no_card', 'new_card', 'tried_out'].every((why) => needsCard(row({ retry: { kind: 'no', why } })))).toBe(true);
    expect(['square', 'currency', 'elsewhere'].some((why) => needsCard(row({ retry: { kind: 'no', why } })))).toBe(false);
    expect(needsCard(row())).toBe(false);
    // A new card is charged at once: offered wherever the card is the problem or is waiting a day.
    expect(['no_card', 'new_card', 'tried_out'].every((why) => canAddCard(row({ retry: { kind: 'no', why } })))).toBe(true);
    expect(canAddCard(row({ retry: { kind: 'wait', from: '2026-10-24T19:15:00.000Z' } }))).toBe(true);
    expect(canAddCard(row())).toBe(true);
    expect(['square', 'currency', 'elsewhere'].some((why) => canAddCard(row({ retry: { kind: 'no', why } })))).toBe(false);
    expect(nextStep(row({ retry: { kind: 'no', why: 'elsewhere' } }), 'America/Chicago', 'US')).toBe('An earlier payment for this membership is due first. Take payment opens it.');
  });

  it("who sees it: the list and payments both, the ticks Try again and the person's page need", () => {
    expect(canSeeFailedPayments(['members.read', 'members.confirm', 'billing.members'])).toBe(true);
    // Payments with only seeing people: every press on the page would be refused.
    expect(canSeeFailedPayments(['members.read', 'billing.members'])).toBe(false);
    expect(canSeeFailedPayments(['members.read', 'members.confirm'])).toBe(false);
    expect(canSeeFailedPayments(['members.read'])).toBe(false);
    expect(canSeeFailedPayments(['billing.members'])).toBe(false);
    expect(canSeeFailedPayments(undefined)).toBe(false);
  });
});

// M5: a charge Square refused is a failed payment too: nothing was taken, and the card on file or the Square account is
// checked before trying again.
describe('Failed payments: a charge Square refused (M5)', () => {
  const refused = (over = {}) => row({ declined: null, refused: { brand: 'VISA', last4: '1111', on: '2026-10-20' }, ...over });
  it('says the card, the day, that no money was taken, and what to check', () => {
    expect(rowFacts(refused(), 'America/Chicago', 'US')).toEqual([
      { label: 'Card', value: 'Visa ending 1111' },
      { label: 'Failed on', value: '20 Oct' },
      { label: 'Reason', value: "Square couldn't process the payment. No money was taken." },
      { label: 'Next step', value: 'Check the card on file and your Square account, then try again.' },
    ]);
  });
  it('where it cannot be charged from here, says why as any failed payment does', () => {
    expect(nextStep(refused({ retry: { kind: 'no', why: 'no_card' } }), 'America/Chicago', 'US')).toBe('No card on file. Add a new card, or take payment another way.');
    expect(nextStep(refused({ retry: { kind: 'no', why: 'square' } }), 'America/Chicago', 'US')).toBe('Square is not connected. Take payment another way.');
  });
});
