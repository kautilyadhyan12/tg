// @vitest-environment jsdom
// What Razorpay's window is told (ROADMAP 1d-i): what the app knows of the payer is filled in
// and its box hidden; what it does not know, Razorpay asks for.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openRazorpayCheckout } from './razorpayCheckout';

afterEach(() => {
  delete window.Razorpay;
});

function fakeRazorpay() {
  const made = [];
  window.Razorpay = vi.fn(function Razorpay(options) {
    // `fail`: Razorpay's window tells the page a payment failed, as its `payment.failed` does.
    const heard = { ...options, fail: () => undefined };
    made.push(heard);
    this.open = vi.fn();
    this.on = vi.fn((event, tell) => {
      if (event === 'payment.failed') heard.fail = tell;
    });
  });
  return made;
}

describe("Razorpay's window", () => {
  it("is given the subscription, and fills in and hides the owner's email and mobile", async () => {
    const made = fakeRazorpay();
    await openRazorpayCheckout({ keyId: 'rzp_test_AAAAAAAAAAAAAA', subscriptionId: 'sub_AAAAAAAAAAAAAA', name: 'Pune Fitness', description: 'Monthly, up to 200 members', email: 'owner@example.com', contact: '+919876543210', onEvent: vi.fn() });
    expect(made[0]).toMatchObject({
      key: 'rzp_test_AAAAAAAAAAAAAA',
      subscription_id: 'sub_AAAAAAAAAAAAAA',
      prefill: { email: 'owner@example.com', contact: '+919876543210' },
      readonly: { email: true, contact: true },
      hidden: { email: true, contact: true },
    });
  });

  it('leaves the mobile box for Razorpay to ask when the gym gave none', async () => {
    const made = fakeRazorpay();
    await openRazorpayCheckout({ keyId: 'rzp_test_AAAAAAAAAAAAAA', subscriptionId: 'sub_AAAAAAAAAAAAAA', name: 'Pune Fitness', description: 'x', email: 'owner@example.com', contact: '', onEvent: vi.fn() });
    expect(made[0].prefill).toEqual({ email: 'owner@example.com' });
    expect(made[0].hidden).toEqual({ email: true, contact: false });
    expect(made[0].readonly).toEqual({ email: true, contact: false });
  });

  it('a card from a bank outside India is told to the page, by Razorpay’s own reason; any other failed payment is Razorpay’s to say (4b-ii)', async () => {
    const made = fakeRazorpay();
    const onEvent = vi.fn();
    await openRazorpayCheckout({ keyId: 'rzp_test_AAAAAAAAAAAAAA', subscriptionId: 'sub_AAAAAAAAAAAAAA', name: 'Pune Fitness', email: null, contact: null, onEvent });
    // What the window handed back on the test account, 2026-12-17: a foreign test card, then a plan whose card can't be changed.
    const foreign = { code: 'BAD_REQUEST_ERROR', description: 'International cards are not supported. Please contact our support team for help', source: 'business', step: 'payment_initiation', reason: 'international_transaction_not_allowed' };
    const other = { code: 'BAD_REQUEST_ERROR', description: 'Cannot change card for the subscription at this state', source: 'NA', step: 'NA', reason: 'NA' };
    for (const failure of [{ error: other }, { error: { ...other, reason: 'payment_failed' } }, {}, undefined]) made[0].fail(failure);
    expect(onEvent).not.toHaveBeenCalled();
    made[0].fail({ error: foreign });
    expect(onEvent.mock.calls).toEqual([[{ type: 'foreign_card' }]]);
  });

  it('changes the card or bank account of the plan only when asked to (1d-ii)', async () => {
    const made = fakeRazorpay();
    await openRazorpayCheckout({ keyId: 'rzp_test_AAAAAAAAAAAAAA', subscriptionId: 'sub_AAAAAAAAAAAAAA', name: 'Pune Fitness', email: null, contact: null, changeMethod: true, onEvent: vi.fn() });
    // `true`, never `1`: Razorpay's newer window refuses to open with a number for a payer who saved their card.
    expect(made[0].subscription_id).toBe('sub_AAAAAAAAAAAAAA');
    expect(made[0].subscription_card_change).toBe(true);
    expect(made[0]).not.toHaveProperty('description');
    await openRazorpayCheckout({ keyId: 'rzp_test_AAAAAAAAAAAAAA', subscriptionId: 'sub_AAAAAAAAAAAAAA', name: 'Pune Fitness', description: 'x', email: null, contact: null, onEvent: vi.fn() });
    expect(made[1]).not.toHaveProperty('subscription_card_change');
  });
});
