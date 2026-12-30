// Choosing a plan from the plan card (ROADMAP Stage 3 items 1c-ii and 1c-iii): a gym in its
// free trial pays now and is charged when the trial ends; a paying gym moves to a bigger size
// after seeing what Paddle will charge, or to a smaller one its members fit in, from its next
// payment. The worst thing on screen: a size changed that
// nobody confirmed, or one confirm sent as two changes.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { attendanceDay, overview } from './__fixtures__/overview';

// Dates that follow the calendar, so none of these tests expires.
const NEXT_PAYMENT = new Date(Date.now() + 10 * 86_400_000).toISOString();
const DECIDE_BY = new Date(Date.now() + 9 * 86_400_000).toISOString();

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getMine: vi.fn(),
      getMembers: vi.fn(),
      getCodes: vi.fn(),
      getApplications: vi.fn(),
      getOverview: vi.fn(),
      getStartHere: vi.fn(),
      getMyCoOwnerRequest: vi.fn(() => Promise.resolve({ data: { request: null } })),
      getMyOwnerRequest: vi.fn(() => Promise.resolve({ data: { request: null } })),
      getAttendanceDay: vi.fn(),
      getPlans: vi.fn(),
      startCheckout: vi.fn(),
      syncCheckout: vi.fn(),
      startTrial: vi.fn(),
      openBillingPortal: vi.fn(),
      previewSizeChange: vi.fn(),
      changeSize: vi.fn(),
      keepSize: vi.fn(),
      startRazorpaySizeChange: vi.fn(),
    },
  };
});

vi.mock('../../utils/paddleCheckout', () => ({ openPaddleCheckout: vi.fn(), closePaddleCheckout: vi.fn() }));
vi.mock('../../utils/razorpayCheckout', () => ({ openRazorpayCheckout: vi.fn(), closeRazorpayCheckout: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, logout: vi.fn() }),
}));

const { orgService } = await import('../../api/orgsApi');
const { openPaddleCheckout } = await import('../../utils/paddleCheckout');
const { openRazorpayCheckout } = await import('../../utils/razorpayCheckout');
const { resetConsoleOrgs } = await import('./consoleOrgs');
const { setCurrentUserId } = await import('../../utils/storage');
const { trialEndDateLabel } = await import('./billingView');
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;
const Overview = (await import('./Overview')).default;

const GYM_ID = '11111111-1111-4111-8111-111111111111';
const TRIAL_END = new Date(Date.now() + 6 * 86_400_000).toISOString();

const OWNER = {
  id: GYM_ID,
  slug: 'iron-house',
  name: 'Iron House',
  city: 'Austin',
  country: 'US',
  orgType: 'gym',
  timezone: 'America/Chicago',
  locale: 'en',
  currencyDisplay: 'USD',
  status: 'active',
  staffRole: 'owner',
  privileges: ['members.read', 'codes.invite', 'codes.manage', 'members.confirm', 'members.remove', 'staff.manage', 'org.manage', 'billing.manage'],
  seatsUsed: 190,
  ownerTrialUsed: true,
  isMember: true,
  joinedAt: '2026-08-18T09:00:00.000Z',
  consoleReadOnly: false,
  paymentOverdue: false,
};
const TRAINER = { ...OWNER, staffRole: 'trainer', privileges: ['members.read', 'codes.invite'] };

const freeTrial = { status: 'trialing', trialEndsAt: TRIAL_END, seatCap: 100, planSeatCap: 100, priceLabel: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, subscribed: false };
const paidTrial = { status: 'trialing', trialEndsAt: TRIAL_END, seatCap: 200, priceLabel: '$79', currentPeriodEnd: TRIAL_END, cancelAtPeriodEnd: false, subscribed: true };
const paying = { status: 'active', trialEndsAt: null, seatCap: 200, priceLabel: '$79', currentPeriodEnd: NEXT_PAYMENT, cancelAtPeriodEnd: false, subscribed: true };
const PLANS = [
  { code: 'org_b1_us_m', priceLabel: '$79', currency: 'USD', interval: 'month', seatCap: 200, fits: true },
  { code: 'org_b2_us_m', priceLabel: '$129', currency: 'USD', interval: 'month', seatCap: 500, fits: true },
  { code: 'org_b3_us_m', priceLabel: '$199', currency: 'USD', interval: 'month', seatCap: 1000, fits: true },
];
const mineIs = (...orgs) => ({ data: { orgs, formerOrgs: [] } });

function renderOverview() {
  return render(
    <MemoryRouter initialEntries={['/console/iron-house']}>
      <Routes>
        <Route
          path="/console/:orgSlug"
          element={
            <ConsoleLayout>
              <Overview />
            </ConsoleLayout>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetConsoleOrgs();
  localStorage.clear();
  setCurrentUserId('u1');
  vi.clearAllMocks();
  orgService.getCodes.mockResolvedValue({ data: { codes: [] } });
  orgService.getMembers.mockResolvedValue({ data: { items: [], nextCursor: null } });
  orgService.getApplications.mockResolvedValue({ data: { items: [], nextCursor: null, pendingCount: 0 } });
  orgService.getOverview.mockResolvedValue(overview());
  orgService.getAttendanceDay.mockResolvedValue(attendanceDay());
  orgService.getPlans.mockResolvedValue({ data: { plans: PLANS, payOnline: 'available' } });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  setCurrentUserId(null);
});

describe('paying during the free trial', () => {
  it('WORST THING: in the free trial every plan says it is paid today, and a press asks for that plan', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: freeTrial }));
    orgService.startCheckout.mockResolvedValue({
      data: { checkoutId: '22222222-2222-4222-8222-222222222222', provider: 'paddle', environment: 'sandbox', clientToken: 'test_x', transactionId: 'txn_01j7zbyqs3vah3aafp4jf62qaw' },
    });
    orgService.syncCheckout.mockResolvedValue({ data: { state: 'paid', subscription: { ...paying, seatCap: 500, planSeatCap: 500, priceLabel: '$129' } } });
    openPaddleCheckout.mockImplementation(async ({ onEvent }) => {
      onEvent({ type: 'completed' });
    });
    renderOverview();
    expect(
      await screen.findByText('Your free trial continues until it ends. To have more members now, choose a plan. You pay today, and its full limit applies right away.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a plan' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('You pay today and get the size you choose right away. Your free trial ends then.')).toBeTruthy();
    expect(within(dialog).queryByRole('radio')).toBeNull();
    expect(within(dialog).queryAllByRole('button', { name: 'Subscribe' })).toHaveLength(0);
    const rows = await within(dialog).findAllByRole('button', { name: 'Subscribe and pay today' });
    expect(rows).toHaveLength(3);
    fireEvent.click(rows[1]);
    await waitFor(() => expect(orgService.startCheckout).toHaveBeenCalledTimes(1));
    expect(orgService.startCheckout.mock.calls[0]).toEqual([GYM_ID, 'org_b2_us_m', expect.any(String)]);
    expect(openPaddleCheckout).toHaveBeenCalledTimes(1);
    expect(await within(dialog).findByText("You're subscribed. Up to 500 members can now join.")).toBeTruthy();
  });

  // People joined while the window was open, past the size paid for (4a-ii's second review): the
  // server refunds it, and the page says why, with both numbers, and what to do.
  it.each([
    [true, 'so this payment will be refunded in full and nothing has changed. Choose a bigger size.'],
    // A new owner's plan chosen before the old one ends takes nothing in its window (4c): nothing to give back.
    [false, 'so the new plan didn’t start and nothing was charged. Choose a bigger size.'],
  ])('says what happened, with the members and the size, when people joined past it while paying (charged: %s)', async (charged, ending) => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: freeTrial }));
    orgService.startCheckout.mockResolvedValue({
      data: { checkoutId: '22222222-2222-4222-8222-222222222222', provider: 'paddle', environment: 'sandbox', clientToken: 'test_x', transactionId: 'txn_01j7zbyqs3vah3aafp4jf62qaw' },
    });
    orgService.syncCheckout.mockResolvedValue({ data: { state: 'too_many_members', members: 1080, seatCap: 1000, charged } });
    openPaddleCheckout.mockImplementation(async ({ onEvent }) => {
      onEvent({ type: 'completed' });
    });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a plan' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click((await within(dialog).findAllByRole('button', { name: 'Subscribe and pay today' }))[0]);
    expect(
      await within(dialog).findByText(
        `You had 1,080 members when this went through, more than the 1,000 that size allows, ${ending}`,
      ),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/You're subscribed/)).toBeNull();
    expect(orgService.syncCheckout).toHaveBeenCalledTimes(1);
  });

  // The server gives this answer only for a trial window made before 2f-i and paid after the
  // gym's trial ended; the page's words for it are what this checks, whichever window it was.
  it('says nothing was charged when the server answers that an old trial window did not start', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: freeTrial }));
    orgService.startCheckout.mockResolvedValue({
      data: { checkoutId: '22222222-2222-4222-8222-222222222222', provider: 'paddle', environment: 'sandbox', clientToken: 'test_x', transactionId: 'txn_01j7zbyqs3vah3aafp4jf62qaw' },
    });
    orgService.syncCheckout.mockResolvedValue({ data: { state: 'trial_ended' } });
    openPaddleCheckout.mockImplementation(async ({ onEvent }) => {
      onEvent({ type: 'completed' });
    });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a plan' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click((await within(dialog).findAllByRole('button', { name: 'Subscribe and pay today' }))[0]);
    expect(await within(dialog).findByText(/This plan didn’t start and nothing was charged/)).toBeTruthy();
    expect(orgService.syncCheckout).toHaveBeenCalledTimes(1);
  });

  it('shows a paid trial’s first payment on the card, and offers Change size instead', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paidTrial }));
    renderOverview();
    const card = (await screen.findAllByText(new RegExp(`Your plan starts on ${trialEndDateLabel(TRIAL_END)}, when \\$79 is charged for `)))[0];
    expect(card).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Choose a plan' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Change size' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Manage payment' })).toBeTruthy();
  });

  it('keeps the trial’s 200 on the card and says when the chosen size starts', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: { ...paidTrial, priceLabel: '$129', nextSeatCap: 500 } }));
    renderOverview();
    expect(await screen.findByText(`Up to 500 members from ${trialEndDateLabel(TRIAL_END)}.`)).toBeTruthy();
    expect(screen.getAllByText(/190 of 200 members/).length).toBeGreaterThan(0);
  });

  it('a bigger size during the trial says it starts with the first payment, not now', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paidTrial }));
    orgService.previewSizeChange.mockResolvedValue({ data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: null, nextPaymentAt: TRIAL_END } });
    orgService.changeSize.mockResolvedValue({ data: { subscription: { ...paidTrial, priceLabel: '$129', nextSeatCap: 500 } } });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Your trial allows up to 200 members until your first payment on .*; the size you choose starts then\. Nothing is charged now\./)).toBeTruthy();
    const list = await within(dialog).findByTestId('size-list');
    expect(within(list).getAllByText('From your first payment')).toHaveLength(2);
    fireEvent.click(within(list).getAllByRole('button', { name: 'Choose' })[0]);
    await within(dialog).findByText(/Nothing to pay now/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(
      await within(dialog).findByText(`Done. Up to 500 members from ${trialEndDateLabel(TRIAL_END)}.`),
    ).toBeTruthy();
  });
});

describe('Change size', () => {
  const NEXT = trialEndDateLabel(NEXT_PAYMENT);
  const on1000 = { ...paying, seatCap: 1000, priceLabel: '$199' };
  const waiting = { ...on1000, pendingSize: { seatCap: 500, priceLabel: '$129', from: NEXT_PAYMENT, decideAt: DECIDE_BY, ifTooMany: null } };
  const rowOf = (list, text) => within(list).getByText(text).closest('li');

  it('heads the card with the size and price, lists every size with the gym’s own marked, and a bigger one changes once on Confirm', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paying }));
    orgService.previewSizeChange.mockResolvedValue({
      data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: { totalLabel: '$53.52', subtotalLabel: '$49.15', taxLabel: '$4.37' }, nextPaymentAt: NEXT_PAYMENT },
    });
    let answer;
    orgService.changeSize.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    renderOverview();
    expect(await screen.findByText('Up to 200 members · $79 a month')).toBeTruthy();
    expect(screen.getByText(`Next payment $79 on ${NEXT}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Choose a (bigger|smaller) size/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    const list = await within(dialog).findByTestId('size-list');
    const own = rowOf(list, 'Up to 200 members');
    expect(own.getAttribute('data-kind')).toBe('current');
    expect(within(own).getByText('Your size')).toBeTruthy();
    expect(within(own).queryByRole('button')).toBeNull();
    const bigger = rowOf(list, 'Up to 500 members');
    expect(within(bigger).getByText('Pay the difference now')).toBeTruthy();

    fireEvent.click(within(bigger).getByRole('button', { name: 'Choose' }));
    expect(await within(dialog).findByText(/You pay \$53\.52 now \(\$49\.15 plus \$4\.37 tax\) for the rest of this month, then \$129 a month from/)).toBeTruthy();
    expect(orgService.previewSizeChange).toHaveBeenCalledWith(GYM_ID, 'org_b2_us_m');
    expect(orgService.changeSize).not.toHaveBeenCalled();

    const confirm = within(dialog).getByRole('button', { name: 'Confirm' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(orgService.changeSize).toHaveBeenCalledTimes(1));
    const [gym, code, key] = orgService.changeSize.mock.calls[0];
    expect([gym, code]).toEqual([GYM_ID, 'org_b2_us_m']);
    expect(typeof key).toBe('string');
    answer({ data: { subscription: { ...paying, seatCap: 500, priceLabel: '$129' } } });
    expect(await within(dialog).findByText('Done. Up to 500 members can now join.')).toBeTruthy();
  });

  it('says the server’s words on a refusal, and a press after it is a new request that can succeed', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paying }));
    orgService.previewSizeChange.mockResolvedValue({
      data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: null, nextPaymentAt: null },
    });
    const refusal = Object.assign(new Error('refused'), {
      response: { status: 503, data: { error: 'change_unconfirmed', message: "We couldn't confirm the change with Paddle. Reload the page in a minute to see your size before trying again." } },
    });
    orgService.changeSize.mockRejectedValueOnce(refusal).mockResolvedValueOnce({ data: { subscription: { ...paying, seatCap: 500 } } });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click((await within(dialog).findAllByRole('button', { name: 'Choose' }))[0]);
    await within(dialog).findByText(/Nothing to pay now/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(await within(dialog).findByText(/We couldn't confirm the change with Paddle/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await within(dialog).findByText('Done. Up to 500 members can now join.');
    // The server answers a repeated key with its first answer, so the same key would stay refused.
    expect(orgService.changeSize.mock.calls[1][2]).not.toBe(orgService.changeSize.mock.calls[0][2]);
  });

  it('is offered to nobody who cannot pay, nor on a plan set to end', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...TRAINER, subscription: paying }, { ...OWNER, id: '33333333-3333-4333-8333-333333333333', slug: 'other' }));
    renderOverview();
    await screen.findByText('Iron House', { exact: false, selector: '[data-testid="ov-business"]' });
    expect(screen.queryByRole('button', { name: 'Change size' })).toBeNull();
    cleanup();
    resetConsoleOrgs();
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: { ...paying, cancelAtPeriodEnd: true } }));
    renderOverview();
    await screen.findByRole('button', { name: 'Manage payment' });
    expect(screen.queryByRole('button', { name: 'Change size' })).toBeNull();
    expect(screen.getByText(`Ends ${NEXT}`)).toBeTruthy();
  });

  it('a smaller size starts with the next payment, nothing charged, and the gym keeps its whole size until then', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: on1000 }));
    orgService.previewSizeChange.mockResolvedValue({
      data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: null, nextPaymentAt: NEXT_PAYMENT },
    });
    orgService.changeSize.mockResolvedValue({ data: { subscription: waiting } });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(`Bigger sizes start today: you pay the difference for this month. Smaller sizes start on ${NEXT}.`)).toBeTruthy();
    const list = await within(dialog).findByTestId('size-list');
    const smaller = rowOf(list, 'Up to 500 members');
    expect(within(smaller).getByText(`From ${NEXT}`)).toBeTruthy();
    // 190 members fit 500: no warning.
    expect(within(list).queryByText(/Remove/)).toBeNull();
    fireEvent.click(within(smaller).getByRole('button', { name: 'Choose' }));
    expect(await within(dialog).findByText(`Nothing to pay now. $129 a month from ${NEXT}.`)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(
      await within(dialog).findByText(`Done. Moving to 500 members ($129 a month) on ${NEXT}.`),
    ).toBeTruthy();
    expect(orgService.changeSize).toHaveBeenCalledTimes(1);
    expect(orgService.changeSize.mock.calls[0].slice(0, 2)).toEqual([GYM_ID, 'org_b2_us_m']);
  });

  it('a smaller size the members do not fit may be chosen, and says how many to remove and by when, before and after Confirm', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 620, subscription: on1000 }));
    orgService.previewSizeChange.mockResolvedValue({
      data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: null, nextPaymentAt: NEXT_PAYMENT },
    });
    orgService.changeSize.mockResolvedValue({ data: { subscription: waiting } });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    const list = await within(dialog).findByTestId('size-list');
    const smaller = rowOf(list, 'Up to 500 members');
    const warning = new RegExp(`^You have 620 members\\. Remove 120 by .+ to move to 500\\. If not, you stay on ${(1000).toLocaleString()} members \\(\\$199 a month\\)\\.$`);
    expect(within(smaller).getByText(warning)).toBeTruthy();
    fireEvent.click(within(smaller).getByRole('button', { name: 'Choose' }));
    await within(dialog).findByText(`Nothing to pay now. $129 a month from ${NEXT}.`);
    // On its row, and again in the foot beside Confirm.
    expect(within(smaller).getByText(warning)).toBeTruthy();
    expect(within(dialog.querySelector('.c-ask-foot')).getByText(warning)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await within(dialog).findByText(/^Done\. Moving to 500 members/);
    expect(within(dialog).getByText(warning)).toBeTruthy();
  });

  it('the card says what is waiting, how many to remove, links to the members, and Cancel this change undoes it once', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 620, subscription: waiting }));
    let answer;
    orgService.keepSize.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    renderOverview();
    expect(await screen.findByText(`Changing to 500 members ($129 a month) on ${NEXT}`)).toBeTruthy();
    expect(screen.queryByText(/Next payment/)).toBeNull();
    const fit = screen.getByTestId('pending-fit');
    expect(fit.textContent).toMatch(/^You have 620 members\. Remove 120 by .+ to move to 500\. If not, you stay on .+ members \(\$199 a month\)\. Go to members$/);
    expect(within(fit).getByRole('link', { name: 'Go to members' }).getAttribute('href')).toBe('/console/iron-house/members');
    expect(screen.getAllByText(`620 of ${(1000).toLocaleString()} members in the app.`).length).toBeGreaterThan(0);

    // It asks first (Kd at 1d-iii-b's click-through): Keep the change cancels nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel this change' }));
    let box = screen.getByTestId('cancel-change-box');
    expect(within(box).getByText('Cancel the move to 500 members?')).toBeTruthy();
    expect(within(box).getByText(`You stay on ${(1000).toLocaleString()} members ($199 a month).`)).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Keep the change' }));
    expect(screen.queryByTestId('cancel-change-box')).toBeNull();
    expect(orgService.keepSize).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel this change' }));
    box = screen.getByTestId('cancel-change-box');
    const cancel = within(box).getByRole('button', { name: 'Cancel the change' });
    fireEvent.click(cancel);
    fireEvent.click(cancel);
    await waitFor(() => expect(orgService.keepSize).toHaveBeenCalledTimes(1));
    expect(orgService.keepSize).toHaveBeenCalledWith(GYM_ID);
    // The card is then re-read, and the server no longer has a size waiting.
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 620, subscription: on1000 }));
    answer({ data: { subscription: on1000 } });
    await waitFor(() => expect(screen.queryByTestId('pending-size')).toBeNull());
    expect(await screen.findByText(`Next payment $199 on ${NEXT}`)).toBeTruthy();
  });

  it('says the gym is ready when its members fit, and says so when a smaller size was not made', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 190, subscription: waiting }));
    renderOverview();
    expect(await screen.findByText('Your members fit.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Go to members' })).toBeNull();
    cleanup();
    resetConsoleOrgs();
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 620, subscription: { ...on1000, sizeKept: { seatCap: 500, members: 620 } } }));
    renderOverview();
    expect(
      await screen.findByText(
        `Size not changed: you had 620, more than 500. You stay on ${(1000).toLocaleString()} members ($199 a month).`,
      ),
    ).toBeTruthy();
  });
});

describe('the last days’ question', () => {
  const on1000 = { ...paying, seatCap: 1000, priceLabel: '$199', currentPeriodEnd: new Date(Date.now() + 2 * 86_400_000).toISOString() };
  const soon = (ifTooMany, seatCap = 200, priceLabel = '$79') => ({
    ...on1000,
    pendingSize: {
      seatCap,
      priceLabel,
      from: on1000.currentPeriodEnd,
      decideAt: new Date(Date.now() + 2 * 86_400_000 - 3 * 3_600_000).toISOString(),
      ifTooMany,
    },
  });
  const FALLBACK = { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129' };
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('asks billing staff with too many members to choose, and Move instead chooses the size that fits, once', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 250, subscription: soon(FALLBACK) }));
    let answer;
    orgService.changeSize.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    renderOverview();
    const prompt = await screen.findByTestId('size-decision');
    expect(within(prompt).getByText(/^You asked to move to 200 members on .+, but you have 250\. What would you like to do\?$/)).toBeTruthy();
    expect(within(prompt).getByRole('button', { name: 'Remove 50 members' })).toBeTruthy();
    expect(within(prompt).getByRole('button', { name: `Stay on ${(1000).toLocaleString()} ($199 a month)` })).toBeTruthy();
    expect(within(prompt).getByText(/^If you don't choose, on .+ you'll move to 500 members \(\$129 a month\)\.$/)).toBeTruthy();
    const move = within(prompt).getByRole('button', { name: 'Move to 500 instead ($129 a month)' });
    fireEvent.click(move);
    fireEvent.click(move);
    await waitFor(() => expect(orgService.changeSize).toHaveBeenCalledTimes(1));
    expect(orgService.changeSize.mock.calls[0].slice(0, 2)).toEqual([GYM_ID, 'org_b2_us_m']);
    // The server now has 500 waiting, which the 250 fit: nothing more to ask.
    const now500 = soon(null, 500, '$129');
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 250, subscription: now500 }));
    answer({ data: { subscription: now500 } });
    await waitFor(() => expect(screen.queryByTestId('size-decision')).toBeNull());
  });

  it('Remove members goes to the members page', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 250, subscription: soon(FALLBACK) }));
    render(
      <MemoryRouter initialEntries={['/console/iron-house']}>
        <Routes>
          <Route
            path="/console/:orgSlug"
            element={
              <ConsoleLayout>
                <Overview />
              </ConsoleLayout>
            }
          />
          <Route path="/console/:orgSlug/members" element={<div>the members page</div>} />
        </Routes>
      </MemoryRouter>,
    );
    const prompt = await screen.findByTestId('size-decision');
    fireEvent.click(within(prompt).getByRole('button', { name: 'Remove 50 members' }));
    expect(await screen.findByText('the members page')).toBeTruthy();
    expect(orgService.changeSize).not.toHaveBeenCalled();
    expect(orgService.keepSize).not.toHaveBeenCalled();
  });

  it('Stay cancels the change; closing it answers nothing, and it stays closed for this visit', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 250, subscription: soon(null) }));
    orgService.keepSize.mockResolvedValue({ data: { subscription: on1000 } });
    renderOverview();
    let prompt = await screen.findByTestId('size-decision');
    expect(within(prompt).queryByRole('button', { name: /instead/ })).toBeNull();
    expect(within(prompt).getByText(`If you don't choose, you'll stay on ${(1000).toLocaleString()} members.`)).toBeTruthy();
    fireEvent.click(within(prompt).getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('size-decision')).toBeNull();
    expect(orgService.keepSize).not.toHaveBeenCalled();
    expect(orgService.changeSize).not.toHaveBeenCalled();
    cleanup();
    resetConsoleOrgs();
    renderOverview();
    await screen.findByText(/^Changing to 200 members/);
    expect(screen.queryByTestId('size-decision')).toBeNull();

    // A new visit asks again; Stay cancels the change.
    cleanup();
    resetConsoleOrgs();
    window.sessionStorage.clear();
    renderOverview();
    prompt = await screen.findByTestId('size-decision');
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 250, subscription: on1000 }));
    fireEvent.click(within(prompt).getByRole('button', { name: `Stay on ${(1000).toLocaleString()} ($199 a month)` }));
    await waitFor(() => expect(orgService.keepSize).toHaveBeenCalledWith(GYM_ID));
    await waitFor(() => expect(screen.queryByTestId('size-decision')).toBeNull());
  });

  it('asks nobody when the members fit, when it is more than 3 days away, or a trainer', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 150, subscription: soon(FALLBACK) }));
    renderOverview();
    await screen.findByText(/^Changing to 200 members/);
    expect(screen.queryByTestId('size-decision')).toBeNull();
    cleanup();
    resetConsoleOrgs();
    const far = soon(FALLBACK);
    far.pendingSize = { ...far.pendingSize, decideAt: new Date(Date.now() + 5 * 86_400_000).toISOString() };
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 250, subscription: far }));
    renderOverview();
    await screen.findByText(/^Changing to 200 members/);
    expect(screen.queryByTestId('size-decision')).toBeNull();
    cleanup();
    resetConsoleOrgs();
    orgService.getMine.mockResolvedValue(mineIs({ ...TRAINER, seatsUsed: 250, subscription: soon(FALLBACK) }));
    renderOverview();
    await screen.findByText('Iron House', { exact: false, selector: '[data-testid="ov-business"]' });
    expect(screen.queryByTestId('size-decision')).toBeNull();
  });
});

describe('Change size through Razorpay (1d-iii-a)', () => {
  const INDIA = { ...OWNER, country: 'IN', currencyDisplay: 'INR', seatsUsed: 150 };
  const rupees = { ...paying, priceLabel: '₹7,500', paidThrough: 'razorpay', keepUntil: null };
  const RUPEE_PLANS = [
    { code: 'org_b1_in_m', priceLabel: '₹7,500', currency: 'INR', interval: 'month', seatCap: 200, fits: true },
    { code: 'org_b2_in_m', priceLabel: '₹12,500', currency: 'INR', interval: 'month', seatCap: 500, fits: true },
  ];
  const NEXT = trialEndDateLabel(NEXT_PAYMENT);
  const WINDOW = {
    checkoutId: '44444444-4444-4444-8444-444444444444',
    provider: 'razorpay',
    keyId: 'rzp_test_AAAAAAAAAAAAAA',
    subscriptionId: 'sub_AAAAAAAAAAAAAA',
    description: 'Monthly, up to 500 members',
    contact: null,
    email: null,
  };

  const openBigger = async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...INDIA, subscription: rupees }));
    orgService.getPlans.mockResolvedValue({ data: { plans: RUPEE_PLANS, payOnline: 'available' } });
    orgService.previewSizeChange.mockResolvedValue({
      data: {
        planCode: 'org_b2_in_m',
        seatCap: 500,
        priceLabel: '₹12,500',
        dueNow: { totalLabel: '₹2,500', subtotalLabel: '₹2,500', taxLabel: null },
        nextPaymentAt: NEXT_PAYMENT,
      },
    });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        `Bigger sizes start today: you pay the difference for this month. Smaller sizes start on ${NEXT}.`,
      ),
    ).toBeTruthy();
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Choose' }));
    expect(await within(dialog).findByText(`You pay ₹2,500 now for the rest of this month, then ₹12,500 a month from ${NEXT}.`)).toBeTruthy();
    return dialog;
  };

  it('India’s own list ends at 1,000 members, and under it says more is by writing to us, with the address to press (4b-i)', async () => {
    const INDIA_LIST = [
      { code: 'org_s50_in_m', priceLabel: '₹799', currency: 'INR', interval: 'month', seatCap: 50, fits: false },
      { code: 'org_s100_in_m', priceLabel: '₹1,099', currency: 'INR', interval: 'month', seatCap: 100, fits: false },
      { code: 'org_s200_in_m', priceLabel: '₹1,499', currency: 'INR', interval: 'month', seatCap: 200, fits: true },
      { code: 'org_s500_in_m', priceLabel: '₹3,499', currency: 'INR', interval: 'month', seatCap: 500, fits: true },
      { code: 'org_s1000_in_m', priceLabel: '₹6,499', currency: 'INR', interval: 'month', seatCap: 1000, fits: true },
    ];
    orgService.getMine.mockResolvedValue(mineIs({ ...INDIA, subscription: { ...rupees, priceLabel: '₹1,499' } }));
    orgService.getPlans.mockResolvedValue({ data: { plans: INDIA_LIST, payOnline: 'available' } });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    const line = await within(dialog).findByTestId('more-than-list');
    expect(line.textContent).toBe('More than 1,000 members? Write to us at support@getkwazo.com.');
    expect(within(line).getByRole('link', { name: 'support@getkwazo.com' }).getAttribute('href')).toBe('mailto:support@getkwazo.com');
    expect(within(dialog).getAllByText(/^₹[\d,]+ a month$/).map((n) => n.textContent)).toEqual(['₹799 a month', '₹1,099 a month', '₹1,499 a month', '₹3,499 a month', '₹6,499 a month']);
  });

  it('a business still on the old ₹7,500 for 200 reads its own price as Current, never India’s ₹1,499, which it cannot press (4b-i review, H1)', async () => {
    const INDIA_LIST = [
      { code: 'org_s100_in_m', priceLabel: '₹1,099', currency: 'INR', interval: 'month', seatCap: 100, fits: true },
      { code: 'org_s200_in_m', priceLabel: '₹1,499', currency: 'INR', interval: 'month', seatCap: 200, fits: true },
      { code: 'org_s500_in_m', priceLabel: '₹3,499', currency: 'INR', interval: 'month', seatCap: 500, fits: true },
    ];
    const onOld = { ...rupees, seatCap: 200, planSeatCap: 200, priceLabel: '₹7,500', planCode: 'org_b1_in_m' };
    orgService.getMine.mockResolvedValue(mineIs({ ...INDIA, seatsUsed: 80, subscription: onOld }));
    orgService.getPlans.mockResolvedValue({ data: { plans: INDIA_LIST, payOnline: 'available' } });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    const list = await within(dialog).findByTestId('size-list');
    const rows = within(list).getAllByRole('listitem').map((li) => [li.textContent.replace(/\s+/g, ' ').trim(), li.getAttribute('data-kind')]);
    expect(rows).toEqual([
      [expect.stringContaining('₹1,099 a month'), 'smaller'],
      [expect.stringMatching(/Up to 200 members.*₹7,500 a month.*Your size.*Current/), 'current'],
      [expect.stringMatching(/Up to 200 members.*₹1,499 a month.*Same size as yours$/), 'same'],
      [expect.stringContaining('₹3,499 a month'), 'bigger'],
    ]);
    const same = within(list).getAllByRole('listitem')[2];
    expect(within(same).queryByRole('button')).toBeNull();
    expect(within(same).queryByText('Current')).toBeNull();
  });

  it('WORST THING: one press opens one Razorpay window, and nothing says the size changed until the server says the plan on the gym is the new one', async () => {
    orgService.startRazorpaySizeChange.mockResolvedValue({ data: WINDOW });
    orgService.syncCheckout
      .mockResolvedValueOnce({ data: { state: 'waiting' } })
      .mockResolvedValue({ data: { state: 'paid', subscription: { ...rupees, seatCap: 500, priceLabel: '₹12,500' } } });
    const dialog = await openBigger();
    const go = within(dialog).getByRole('button', { name: 'Continue to payment' });
    fireEvent.click(go);
    fireEvent.click(go);
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(1));
    expect(orgService.startRazorpaySizeChange).toHaveBeenCalledTimes(1);
    expect(orgService.startRazorpaySizeChange.mock.calls[0].slice(0, 2)).toEqual([GYM_ID, 'org_b2_in_m']);
    expect(orgService.changeSize).not.toHaveBeenCalled();
    expect(openRazorpayCheckout.mock.calls[0][0]).toMatchObject({ keyId: WINDOW.keyId, subscriptionId: WINDOW.subscriptionId });
    expect(within(dialog).queryByTestId('plan-choice-done')).toBeNull();

    openRazorpayCheckout.mock.calls[0][0].onEvent({ type: 'completed' });
    expect(await within(dialog).findByText('Done. Up to 500 members can now join.', {}, { timeout: 5000 })).toBeTruthy();
    expect(orgService.syncCheckout).toHaveBeenCalledWith(GYM_ID, WINDOW.checkoutId);
  });

  it('a payment that couldn’t be used says it will be refunded and the plan hasn’t changed', async () => {
    orgService.startRazorpaySizeChange.mockResolvedValue({ data: WINDOW });
    orgService.syncCheckout.mockResolvedValue({ data: { state: 'refunded' } });
    const dialog = await openBigger();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to payment' }));
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(1));
    openRazorpayCheckout.mock.calls[0][0].onEvent({ type: 'completed' });
    expect(
      await within(dialog).findByText(
        'That payment couldn’t be used, so it will be refunded in full. Your plan hasn’t changed. Reload the page to see it.',
      ),
    ).toBeTruthy();
    expect(within(dialog).queryByTestId('plan-choice-done')).toBeNull();
  });

  it('a bigger size paid with a card from a bank outside India says the money goes back, the size hasn’t changed and what to use (4b-ii)', async () => {
    orgService.startRazorpaySizeChange.mockResolvedValue({ data: WINDOW });
    orgService.syncCheckout.mockResolvedValue({ data: { state: 'foreign_card' } });
    const dialog = await openBigger();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to payment' }));
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(1));
    openRazorpayCheckout.mock.calls[0][0].onEvent({ type: 'completed' });
    expect(await within(dialog).findByText(/so this payment will be refunded in full and nothing has changed\. Use a Visa, Mastercard or RuPay card from an Indian bank/)).toBeTruthy();
    expect(within(dialog).queryByTestId('plan-choice-done')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Continue to payment' }).hasAttribute('disabled')).toBe(false);
  });

  it('a refusal says the server’s words; closing the window changes nothing, and each press is a new request', async () => {
    orgService.startRazorpaySizeChange
      .mockRejectedValueOnce(
        Object.assign(new Error('refused'), {
          response: { status: 409, data: { error: 'renewing', message: 'Your plan renews within the hour. Change its size after it renews.' } },
        }),
      )
      .mockResolvedValue({ data: WINDOW });
    const dialog = await openBigger();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to payment' }));
    expect(await within(dialog).findByText('Your plan renews within the hour. Change its size after it renews.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to payment' }));
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(1));
    openRazorpayCheckout.mock.calls[0][0].onEvent({ type: 'closed' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Continue to payment' }).hasAttribute('disabled')).toBe(false));
    expect(orgService.syncCheckout).not.toHaveBeenCalled();
    const keys = orgService.startRazorpaySizeChange.mock.calls.map((c) => c[2]);
    expect(new Set(keys).size).toBe(2);
  });

  it('a smaller size: nothing to pay now, approved in Razorpay’s window, and Done says when it starts (1d-iii-b)', async () => {
    const on500 = { ...rupees, seatCap: 500, priceLabel: '₹12,500' };
    orgService.getMine.mockResolvedValue(mineIs({ ...INDIA, subscription: on500 }));
    orgService.getPlans.mockResolvedValue({ data: { plans: RUPEE_PLANS, payOnline: 'available' } });
    orgService.previewSizeChange.mockResolvedValue({
      data: { planCode: 'org_b1_in_m', seatCap: 200, priceLabel: '₹7,500', dueNow: null, nextPaymentAt: NEXT_PAYMENT },
    });
    orgService.startRazorpaySizeChange.mockResolvedValue({ data: { ...WINDOW, description: 'Monthly, up to 200 members' } });
    const waiting = { ...on500, pendingSize: { seatCap: 200, priceLabel: '₹7,500', from: NEXT_PAYMENT, decideAt: DECIDE_BY, ifTooMany: null } };
    orgService.syncCheckout.mockResolvedValueOnce({ data: { state: 'waiting' } }).mockResolvedValue({ data: { state: 'paid', subscription: waiting } });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    const smaller = within(await within(dialog).findByTestId('size-list')).getByText('Up to 200 members').closest('li');
    expect(within(smaller).getByText(`From ${NEXT}`)).toBeTruthy();
    fireEvent.click(within(smaller).getByRole('button', { name: 'Choose' }));
    expect(await within(dialog).findByText(`Nothing to pay now. ₹7,500 a month from ${NEXT}.`)).toBeTruthy();
    expect(within(dialog).getByText('Razorpay may check your payment method with a small charge, which it refunds.')).toBeTruthy();
    const go = within(dialog).getByRole('button', { name: 'Continue to Razorpay' });
    fireEvent.click(go);
    fireEvent.click(go);
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(1));
    expect(orgService.startRazorpaySizeChange.mock.calls[0].slice(0, 2)).toEqual([GYM_ID, 'org_b1_in_m']);
    expect(orgService.changeSize).not.toHaveBeenCalled();
    expect(within(dialog).queryByTestId('plan-choice-done')).toBeNull();
    openRazorpayCheckout.mock.calls[0][0].onEvent({ type: 'completed' });
    expect(
      await within(dialog).findByText(`Done. Moving to 200 members (₹7,500 a month) on ${NEXT}.`, {}, { timeout: 5000 }),
    ).toBeTruthy();
  });

  it('the last days’ question through Razorpay: doing nothing means staying, and Move instead opens Razorpay’s window for the size that fits', async () => {
    const end = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const on1000 = { ...rupees, seatCap: 1000, priceLabel: '₹19,000', currentPeriodEnd: end };
    const sub = {
      ...on1000,
      pendingSize: {
        seatCap: 200,
        priceLabel: '₹7,500',
        from: end,
        decideAt: new Date(Date.now() + 2 * 86_400_000 - 3 * 3_600_000).toISOString(),
        ifTooMany: { planCode: 'org_b2_in_m', seatCap: 500, priceLabel: '₹12,500' },
      },
    };
    window.sessionStorage.clear();
    orgService.getMine.mockResolvedValue(mineIs({ ...INDIA, seatsUsed: 400, subscription: sub }));
    orgService.startRazorpaySizeChange.mockResolvedValue({ data: WINDOW });
    renderOverview();
    const prompt = await screen.findByTestId('size-decision');
    expect(within(prompt).getByText(`If you don't choose, you'll stay on ${(1000).toLocaleString()} members.`)).toBeTruthy();
    fireEvent.click(within(prompt).getByRole('button', { name: 'Move to 500 instead (₹12,500 a month)' }));
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(1));
    expect(orgService.startRazorpaySizeChange.mock.calls[0].slice(0, 2)).toEqual([GYM_ID, 'org_b2_in_m']);
    expect(orgService.changeSize).not.toHaveBeenCalled();
  });
});

// V5-c, THE WORST THING: a gym asks for one size and is charged for another. The redesign keeps the list
// of sizes on screen after one is chosen (the board `OverviewPlan`), so a press on another row, or a price
// answered late for a row no longer chosen, must never change which size Confirm sends.
describe('V5-c: every size button asks for its own row, and Confirm sends the one marked Chosen', () => {
  it('each Subscribe and pay today asks for the plan of its own row', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: freeTrial }));
    orgService.startCheckout.mockRejectedValue(new Error('refused'));
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Choose a plan' }));
    const dialog = await screen.findByRole('dialog');
    const list = await within(dialog).findByTestId('plan-list');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(PLANS.length);
    for (const [i, plan] of PLANS.entries()) {
      const row = rows[i];
      expect(within(row).getByText(`Up to ${plan.seatCap.toLocaleString()} members`)).toBeTruthy();
      expect(within(row).getByText(`${plan.priceLabel} a month`)).toBeTruthy();
      await waitFor(() => expect(within(row).getByRole('button', { name: 'Subscribe and pay today' }).disabled).toBe(false));
      fireEvent.click(within(row).getByRole('button', { name: 'Subscribe and pay today' }));
      await waitFor(() => expect(orgService.startCheckout).toHaveBeenCalledTimes(i + 1));
      expect(orgService.startCheckout.mock.calls[i].slice(0, 2)).toEqual([GYM_ID, plan.code]);
    }
  });

  it('a second row chosen before Confirm is the one sent, and a late price for the first never shows', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paying }));
    const answers = {};
    orgService.previewSizeChange.mockImplementation(
      (_gym, code) =>
        new Promise((resolve) => {
          answers[code] = resolve;
        }),
    );
    orgService.changeSize.mockResolvedValue({ data: { subscription: { ...paying, seatCap: 1000, priceLabel: '$199' } } });
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    const list = await within(dialog).findByTestId('size-list');
    const row = (text) => within(list).getByText(text).closest('li');

    fireEvent.click(within(row('Up to 500 members')).getByRole('button', { name: 'Choose' }));
    expect(within(row('Up to 500 members')).getByText('Chosen')).toBeTruthy();
    // The list stays, and another size can still be chosen while the first one's price is worked out.
    fireEvent.click(within(row('Up to 1,000 members')).getByRole('button', { name: 'Choose' }));
    expect(within(row('Up to 1,000 members')).getByText('Chosen')).toBeTruthy();
    expect(within(row('Up to 500 members')).queryByText('Chosen')).toBeNull();
    expect(within(row('Up to 500 members')).getByRole('button', { name: 'Choose' })).toBeTruthy();

    // The 500's price comes back after the 1,000 was chosen: it is not shown, and Confirm still waits.
    answers.org_b2_us_m({ data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: { totalLabel: '$11.11', subtotalLabel: '$10.00', taxLabel: '$1.11' }, nextPaymentAt: NEXT_PAYMENT } });
    await Promise.resolve();
    expect(within(dialog).queryByText(/\$11\.11/)).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Confirm' }).disabled).toBe(true);

    answers.org_b3_us_m({ data: { planCode: 'org_b3_us_m', seatCap: 1000, priceLabel: '$199', dueNow: { totalLabel: '$66.00', subtotalLabel: '$60.00', taxLabel: '$6.00' }, nextPaymentAt: NEXT_PAYMENT } });
    expect(await within(dialog).findByText(/You pay \$66\.00 now/)).toBeTruthy();
    // What it costs is in the pinned foot with Confirm, so nobody presses Confirm with the price scrolled away.
    const foot = dialog.querySelector('.c-ask-foot');
    expect(within(foot).getByText(/You pay \$66\.00 now/)).toBeTruthy();
    expect(within(foot).getByRole('button', { name: 'Confirm' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(orgService.changeSize).toHaveBeenCalledTimes(1));
    expect(orgService.changeSize.mock.calls[0].slice(0, 2)).toEqual([GYM_ID, 'org_b3_us_m']);
  });

  it('while a size is being changed no other row can be chosen, and Back clears the choice', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paying }));
    orgService.previewSizeChange.mockResolvedValue({ data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: { totalLabel: '$53.52', subtotalLabel: '$49.15', taxLabel: '$4.37' }, nextPaymentAt: NEXT_PAYMENT } });
    orgService.changeSize.mockImplementation(() => new Promise(() => {}));
    renderOverview();
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    const list = await within(dialog).findByTestId('size-list');
    const row = (text) => within(list).getByText(text).closest('li');

    fireEvent.click(within(row('Up to 500 members')).getByRole('button', { name: 'Choose' }));
    await within(dialog).findByText(/You pay \$53\.52 now/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }));
    expect(within(row('Up to 500 members')).queryByText('Chosen')).toBeNull();
    expect(within(dialog).queryByTestId('size-preview')).toBeNull();

    fireEvent.click(within(row('Up to 500 members')).getByRole('button', { name: 'Choose' }));
    await within(dialog).findByText(/You pay \$53\.52 now/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(within(row('Up to 1,000 members')).getByRole('button', { name: 'Choose' }).disabled).toBe(true));
    expect(within(dialog).getByRole('button', { name: 'Back' }).disabled).toBe(true);
    expect(within(dialog).getByRole('button', { name: 'Close' }).disabled).toBe(true);
  });
});

// V5-c round one: what happens after a press is said beside Confirm, in the pinned foot; a press beside the box does not
// close a money question; a refused price for an earlier row leaves the newer choice alone.
describe('V5-c round one: Change size and the size question', () => {
  const PRICE = { data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: { totalLabel: '$53.52', subtotalLabel: '$49.15', taxLabel: '$4.37' }, nextPaymentAt: NEXT_PAYMENT } };
  const openSizes = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Change size' }));
    const dialog = await screen.findByRole('dialog');
    const list = await within(dialog).findByTestId('size-list');
    return { dialog, row: (text) => within(list).getByText(text).closest('li') };
  };

  it('a refused Confirm says why in the foot, beside Confirm, and not under the list', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paying }));
    orgService.previewSizeChange.mockResolvedValue(PRICE);
    orgService.changeSize.mockRejectedValue(Object.assign(new Error('refused'), { response: { status: 409, data: { error: { code: 'x', message: 'Your card was declined.' } } } }));
    renderOverview();
    const { dialog, row } = await openSizes();
    fireEvent.click(within(row('Up to 500 members')).getByRole('button', { name: 'Choose' }));
    await within(dialog).findByText(/You pay \$53\.52 now/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    const said = await within(dialog).findByRole('alert');
    expect(dialog.querySelector('.c-ask-foot').contains(said)).toBe(true);
    expect(within(dialog).getAllByRole('alert')).toHaveLength(1);
  });

  it('the foot names the size chosen and, for a smaller size the members do not fit, its warning', async () => {
    const on1000 = { ...paying, seatCap: 1000, priceLabel: '$199' };
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 620, subscription: on1000 }));
    orgService.previewSizeChange.mockResolvedValue({ data: { planCode: 'org_b2_us_m', seatCap: 500, priceLabel: '$129', dueNow: null, nextPaymentAt: NEXT_PAYMENT } });
    renderOverview();
    const { dialog, row } = await openSizes();
    fireEvent.click(within(row('Up to 500 members')).getByRole('button', { name: 'Choose' }));
    await within(dialog).findByText(/Nothing to pay now/);
    const foot = dialog.querySelector('.c-ask-foot');
    expect(within(foot).getByText('Up to 500 members · $129 a month')).toBeTruthy();
    expect(within(foot).getByText(/^You have 620 members\. Remove 120 by /)).toBeTruthy();
  });

  it('a refused price for a row chosen earlier leaves the newer choice and says nothing', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paying }));
    const answers = {};
    orgService.previewSizeChange.mockImplementation(
      (_gym, code) =>
        new Promise((resolve, reject) => {
          answers[code] = { resolve, reject };
        }),
    );
    renderOverview();
    const { dialog, row } = await openSizes();
    fireEvent.click(within(row('Up to 500 members')).getByRole('button', { name: 'Choose' }));
    fireEvent.click(within(row('Up to 1,000 members')).getByRole('button', { name: 'Choose' }));
    answers.org_b2_us_m.reject(new Error('refused'));
    await waitFor(() => expect(within(row('Up to 1,000 members')).getByText('Chosen')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50));
    expect(within(row('Up to 1,000 members')).getByText('Chosen')).toBeTruthy();
    expect(within(dialog).queryByText(/couldn't work out the price/)).toBeNull();
    answers.org_b3_us_m.resolve({ data: { planCode: 'org_b3_us_m', seatCap: 1000, priceLabel: '$199', dueNow: { totalLabel: '$66.00', subtotalLabel: '$60.00', taxLabel: '$6.00' }, nextPaymentAt: NEXT_PAYMENT } });
    expect(await within(dialog).findByText(/You pay \$66\.00 now/)).toBeTruthy();
  });

  it('a press beside Change size or the size question leaves it open; Escape and the X still close it', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, subscription: paying }));
    renderOverview();
    const { dialog } = await openSizes();
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(screen.getByRole('dialog')).toBe(dialog);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    cleanup();
    resetConsoleOrgs();
    window.sessionStorage.clear();
    const DAY = 86_400_000;
    const question = { ...paying, seatCap: 1000, priceLabel: '$199', pendingSize: { seatCap: 500, priceLabel: '$129', from: new Date(Date.now() + 3 * DAY).toISOString(), decideAt: new Date(Date.now() + 2 * DAY).toISOString(), ifTooMany: null } };
    orgService.getMine.mockResolvedValue(mineIs({ ...OWNER, seatsUsed: 620, subscription: question }));
    renderOverview();
    const ask = await screen.findByTestId('size-decision');
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(screen.getByTestId('size-decision')).toBe(ask);
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('size-decision')).toBeNull());
  });
});
