// THE PROMPT AN OWNER CANNOT SKIP, ON SCREEN — Kd's ruling of 2026-08-28
// (:22215, :22697), and the surface that replaced the Overview's trial button.
//
// `billingView.test.js` next door proves WHICH ARM the rules pick, from the org
// row alone. This file proves the separate claim that the arm reaches a screen,
// covers it, and cannot be got rid of — which is the whole point of the ruling
// and is not something a pure test can say.
//
// THE FOUR GUARANTEES HERE THAT NO PURE TEST CAN MAKE:
//
//   1. **It cannot be closed.** There is no X, no Escape, no click-outside.
//      Those are ABSENCES in the component, so they are asserted from the
//      outside: press Escape, click the backdrop, and the prompt is still there.
//      A test that only checked the prompt APPEARS would stay green against a
//      dialog anybody can dismiss, which is the exact defect Kd found on the
//      screen this replaces — *"a pop up in the middle of the screen is needed
//      for free trial not a button"*.
//
//   2. **It covers every console screen, not just the Overview.** It is drawn
//      from the shell for that reason; mounted on one screen, an owner would
//      walk around it by typing an address.
//
//   3. **A started trial survives the background re-read failing.** Starting a
//      trial kicks a background refresh of the console's gym list, and the store
//      keeps its previous answer when that read fails (:20440). The answer is
//      therefore written into the store itself — without that, a failed refresh
//      would put an UNCLOSABLE prompt straight back over a gym that is now
//      trialling.
//
//   4. **A failed price read is never drawn as an empty price book.** They are
//      different sentences: one is "we could not ask", the other is "there is
//      nothing to buy", and this console has shipped that confusion before.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, cleanup, fireEvent, within, configure } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { attendanceDay, overview } from './__fixtures__/overview';
import { pickZone } from '../../test-pickers';

/** Create (15c): its one tick for KWAZO's Business Terms and Data Processing Agreement, then Create. */
const pressCreate = () => {
  const city = screen.getByLabelText('City');
  if (city.value === '') fireEvent.change(city, { target: { value: 'Pune' } });
  const tick = within(screen.getByTestId('terms-tick')).getByRole('checkbox');
  if (!tick.checked) fireEvent.click(tick);
  fireEvent.click(screen.getByText('Create'));
};

// Under a whole run's load the prompt has taken 1.9 s to draw (master, 2026-10-23): wait as long
// as the other new-gym files do.
configure({ asyncUtilTimeout: 3000 });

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
      createOrg: vi.fn(),
    },
  };
});

vi.mock('../../utils/paddleCheckout', () => ({ openPaddleCheckout: vi.fn(), closePaddleCheckout: vi.fn() }));
vi.mock('../../utils/razorpayCheckout', () => ({ openRazorpayCheckout: vi.fn(), closeRazorpayCheckout: vi.fn() }));

const logout = vi.fn();
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'owner@example.com' }, logout }),
}));

const { orgService } = await import('../../api/orgsApi');
const { openPaddleCheckout, closePaddleCheckout } = await import('../../utils/paddleCheckout');
const { openRazorpayCheckout, closeRazorpayCheckout } = await import('../../utils/razorpayCheckout');
const { resetConsoleOrgs } = await import('./consoleOrgs');
const { setCurrentUserId } = await import('../../utils/storage');
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;
const Overview = (await import('./Overview')).default;
const Members = (await import('./Members')).default;
const NewGym = (await import('./NewGym')).default;

const GYM_ID = '11111111-1111-4111-8111-111111111111';

/** An owner's row as `/v1/orgs/mine` serves it. `privileges` is spelled out
 *  rather than left absent: the prompt's gate reads the effective set, and a
 *  fixture relying on the role fallback would stop testing the tick the day
 *  somebody narrows that fallback. */
const ORG = {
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
  privileges: [
    'members.read',
    'codes.invite',
    'codes.manage',
    'members.confirm',
    'members.remove',
    'staff.manage',
    'org.manage',
    'billing.manage',
  ],
  subscription: null,
  seatsUsed: 0,
  ownerTrialUsed: false,
  // The free trial's size, as the server sends it to whoever can pay (4a-i).
  trialMembers: 2000,
  isMember: true,
  joinedAt: '2026-08-18T09:00:00.000Z',
};

/** The same gym, read by somebody who may run the roster and NOT the money.
 *  §2.2's Billing row is the owner's alone by default, and Kd ruled 2026-08-28
 *  that the prompt stops only whoever can pay. */
const TRAINER_ORG = {
  ...ORG,
  staffRole: 'trainer',
  privileges: ['members.read', 'codes.invite'],
};

const daysFromNow = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const mineIs = (...orgs) => ({ data: { orgs, formerOrgs: [] } });

const PLANS = [
  { code: 'org_b1_us_m', priceLabel: '$35', currency: 'USD', interval: 'month', seatCap: 300 },
  { code: 'org_b2_us_m', priceLabel: '$50', currency: 'USD', interval: 'month', seatCap: 500 },
  { code: 'org_b5_us_m', priceLabel: '$129', currency: 'USD', interval: 'month', seatCap: 2100 },
];

/** Everything the screens behind the prompt read. Fixed and boring — this file
 *  is not about the join code or the roster. */
function quietTheRestOfTheScreen() {
  orgService.getCodes.mockResolvedValue({
    data: {
      codes: [{ code: 'K7QM2X', label: 'Front Desk', paused: false, expiresAt: null, maxUses: null, joined: 0 }],
    },
  });
  orgService.getMembers.mockResolvedValue({ data: { items: [], nextCursor: null } });
  orgService.getApplications.mockResolvedValue({ data: { items: [], nextCursor: null, pendingCount: 0 } });
  // The numbers zone reads this. QUIET IS THE TRUTHFUL DEFAULT for these
  // fixtures — no attendance, and a roster whose only seat is the owner's
  // complimentary one, which `month.members` excludes — so it draws nothing at
  // all and this suite sees the screen it was written against.
  orgService.getOverview.mockResolvedValue(overview());
  // The names under the numbers read this. EMPTY is the truthful default here
  // for the same reason the overview above is quiet: these fixtures have no
  // attendance, so the preview draws nothing.
  orgService.getAttendanceDay.mockResolvedValue(attendanceDay());
  orgService.getPlans.mockResolvedValue({ data: { plans: PLANS } });
}

/** The console as a person meets it: the shell — which owns the prompt — with a
 *  screen inside it. Rendering a screen alone would skip the prompt entirely,
 *  which is the surface under test. */
function renderConsole(Screen, path = '/console/iron-house') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/console/:orgSlug"
          element={
            <ConsoleLayout>
              <Screen />
            </ConsoleLayout>
          }
        />
        <Route
          path="/console/:orgSlug/members"
          element={
            <ConsoleLayout>
              <Screen />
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
  quietTheRestOfTheScreen();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  setCurrentUserId(null);
});

// ── ARM 1 · never trialled ─────────────────────────────────────────────────

describe('the forced trial prompt', () => {
  it('stops an owner whose gym has never had a plan', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    renderConsole(Overview);

    expect(await screen.findByTestId('plan-modal')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('button', { name: /start your 15-day free trial/i })).toBeTruthy();
    // The trial's length and member limit, in Kd's numbers (2026-12-16), written out here; the
    // limit is the server's own, the same it writes on the trial, and a bigger business writes to us.
    expect(screen.getByText('Try every feature free for 15 days, for up to 2,000 members.')).toBeTruthy();
    // And beside the trial, every size with its price, to pay today (Kd, 2026-12-16, at 4a-i's
    // click-through: "where are the fucking price ... there nedds the options for subscription as well").
    expect(orgService.getPlans).toHaveBeenCalledWith(GYM_ID);
    const plans = within(await screen.findByTestId('trial-plans'));
    expect(plans.getByText('Or choose a plan')).toBeTruthy();
    expect(await plans.findByText('$35 a month')).toBeTruthy();
    expect(plans.getByText('$50 a month')).toBeTruthy();
    expect(plans.getByText('$129 a month')).toBeTruthy();
    expect(plans.getByText(/More than 2,000 members\? Write to us at/)).toBeTruthy();
    expect(plans.getByRole('link', { name: 'support@getkwazo.com' }).getAttribute('href')).toBe('mailto:support@getkwazo.com');
    // Paying online is off on this server: nothing says "you pay today" (re-check, L3).
    expect(plans.queryByText('You pay today, and your plan starts at once.')).toBeNull();
    expect(plans.getByText(/Paying online isn't available here yet\./)).toBeTruthy();
  });

  it('offers each size beside the trial with its own Subscribe, where paying online works', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    orgService.getPlans.mockResolvedValue({ data: { plans: PLANS, payOnline: 'available' } });
    renderConsole(Overview);
    const plans = within(await screen.findByTestId('trial-plans'));
    await plans.findByText('$35 a month');
    expect(plans.getAllByRole('button', { name: 'Subscribe' })).toHaveLength(PLANS.length);
    expect(plans.getByText('You pay today, and your plan starts at once.')).toBeTruthy();
    expect(plans.getByText('Prices are a month. Tax is added at checkout where it applies.')).toBeTruthy();
    // The trial is still the first thing, above the plans.
    expect(screen.getByRole('button', { name: /start your 15-day free trial/i })).toBeTruthy();
  });

  it('says More plans below while a plan is under the box’s foot, and not once the last is in sight', async () => {
    const runs = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(run) {
          runs.push(run);
        }
        observe() {}
        disconnect() {}
      },
    );
    // jsdom lays nothing out: the foot starts at 500, and the last plan ends at `last`.
    let last = 900;
    const sizes = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
      const [top, bottom] = this.classList.contains('c-plan-row') ? [last - 80, last] : [500, 560];
      return { top, bottom, left: 0, right: 0, width: 0, height: bottom - top };
    });
    try {
      orgService.getMine.mockResolvedValue(mineIs(ORG));
      renderConsole(Overview);
      const box = await screen.findByTestId('plan-modal');
      await within(box).findByText('$129 a month');
      act(() => runs.forEach((run) => run([])));
      expect(within(box).getByTestId('plans-below').textContent).toBe('More plans below');
      last = 480;
      act(() => runs.forEach((run) => run([])));
      expect(within(box).queryByTestId('plans-below')).toBeNull();
    } finally {
      sizes.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('CANNOT BE CLOSED — no X, no Escape, no click-outside', async () => {
    // GUARANTEE 1, and all three are absences in the component, so they are
    // driven from the outside. A prompt with any of them is the dismissible card
    // Kd rejected: "a pop up ... not a button".
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    renderConsole(Overview);

    const modal = await screen.findByTestId('plan-modal');

    // There is no close control of any kind.
    expect(screen.queryByRole('button', { name: /close|dismiss|not now|later|skip|×/i })).toBeNull();

    // Escape does nothing.
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    fireEvent.keyDown(modal, { key: 'Escape', code: 'Escape' });
    expect(screen.getByTestId('plan-modal')).toBeTruthy();

    // Nor does clicking the backdrop, which is the click a person makes next.
    fireEvent.click(modal);
    expect(screen.getByTestId('plan-modal')).toBeTruthy();
    expect(screen.getByRole('button', { name: /start your 15-day free trial/i })).toBeTruthy();

    // AND ON THE DIALOG ITSELF, not only the backdrop — T3 round 1's instrument
    // note. Focus now moves INTO the dialog, so a real Escape press lands there;
    // a handler added to this element would have gone undetected by the two
    // lines above, and it is the likely place somebody adds one.
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
    expect(screen.getByTestId('plan-modal')).toBeTruthy();
  });

  it('CONTAINS THE KEYBOARD, not just the mouse', async () => {
    // T3 round 1, Low-1 — the one finding that touched the ruling itself. The
    // overlay stops a mouse; it did not stop TAB, so focus walked out to the
    // rail's links and the phone tab bar behind it, invisible under a 94%-opaque
    // cover but still activatable with Enter.
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    renderConsole(Overview);

    const dialog = await screen.findByRole('dialog');
    // Focus lands in the dialog rather than on whatever the screen behind had.
    await waitFor(() => expect(document.activeElement).toBe(dialog));

    // ── WHAT THIS CAN AND CANNOT ASSERT, because the first version of this test
    // was a LIAR and mutant C103 is what caught it ─────────────────────────────
    //
    // **jsdom does not implement Tab.** `fireEvent.keyDown` moves no focus, so
    // "after Tab, focus is still inside the dialog" is true whether the trap
    // exists or not — it was green with the handler deleted, which is exactly
    // rule 4's category. What IS observable is the handler's own work: at each
    // EDGE it calls `preventDefault` and moves focus to the other end. Without
    // it, focus does not move at all. So both edges are asserted by WHERE focus
    // lands, never by "still inside".
    //
    // The middle of the cycle is the browser's own business and is not asserted
    // here — in a real browser Tab walks the dialog's own controls in order, and
    // the two edges are the only places it could escape.
    const reachable = [...dialog.querySelectorAll('a[href], button:not([disabled])')];
    expect(reachable.length).toBeGreaterThan(1);
    const first = reachable[0];
    const last = reachable[reachable.length - 1];
    // The shell's own controls are in the document — this is the escape route
    // being closed, not an absence of anywhere to escape to.
    const rail = screen.getByTestId('console-rail');
    expect(within(rail).getByTestId('menu-top')).not.toBeNull();
    expect(rail.querySelector('button.c-rail-me')).not.toBeNull();

    // Tab off the LAST control wraps to the FIRST instead of leaving for the rail.
    last.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    // And Shift-Tab off the FIRST wraps back to the LAST rather than reaching the
    // screen behind.
    first.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('covers the MEMBERS screen too, not only the gym screen', async () => {
    // GUARANTEE 2. Mounted on the Overview, an owner would walk around it by
    // typing an address — which is a prompt, not an unskippable one.
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    renderConsole(Members, '/console/iron-house/members');

    expect(await screen.findByTestId('plan-modal')).toBeTruthy();
  });

  it('offers a way OUT of the gym without a way PAST the prompt', async () => {
    // Kd's call at the plan gate, against an arm offering sign-out alone: an
    // owner of two gyms who opens the lapsed one must not be stuck on it. Both
    // exits leave this gym's console shut.
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    renderConsole(Overview);

    // Scoped INSIDE the prompt on purpose: the shell's rail and its phone tab
    // bar both carry a "Your organisations" link and a Sign out of their own, and they
    // are BEHIND this overlay — unreachable while it is up. An unscoped query
    // would pass on those and say nothing about the exits that can be pressed.
    const modal = await screen.findByTestId('plan-modal');
    const out = within(modal).getByRole('link', { name: 'Your organisations' });
    expect(out.getAttribute('href')).toBe('/console');
    expect(within(modal).getByRole('button', { name: /sign out/i })).toBeTruthy();
  });

  it('starts the trial, and the prompt goes when the gym has a plan', async () => {
    // THE REAL SEQUENCE, and the fixture says so deliberately: the first read
    // finds a gym on nothing, and the background re-read that follows the press
    // finds it trialling — because the write committed before the server
    // answered, so a re-read that SUCCEEDS cannot be older than the trial. (The
    // case where that read fails is the next test, and it is the one the store
    // patch exists for.)
    orgService.getMine.mockResolvedValueOnce(mineIs(ORG));
    orgService.getMine.mockResolvedValue(
      mineIs({
        ...ORG,
        ownerTrialUsed: true,
        subscription: { status: 'trialing', trialEndsAt: daysFromNow(30), seatCap: 300 },
      }),
    );
    orgService.startTrial.mockResolvedValue({
      data: {
        outcome: 'started',
        subscription: { status: 'trialing', trialEndsAt: daysFromNow(30), seatCap: 300 },
      },
    });
    renderConsole(Overview);

    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }));

    await waitFor(() => expect(screen.queryByTestId('plan-modal')).toBeNull());
    expect(orgService.startTrial).toHaveBeenCalledTimes(1);
    expect(orgService.startTrial).toHaveBeenCalledWith(GYM_ID);
    // …and the screen behind it now states the plan the server just created.
    expect(screen.getByText('Free trial')).toBeTruthy();
    expect(screen.getByText(/0 of 300 members/)).toBeTruthy();
  });

  it('STAYS GONE when the background re-read never confirms it', async () => {
    // GUARANTEE 3, and the reason the answer is written into the store rather
    // than held in this component. `getMine` fails on the refresh — which is
    // what a dropped connection looks like from here — and the store keeps its
    // previous answer by design (:20440). Held in the component, this prompt
    // would be back over a gym that IS trialling, and it cannot be closed.
    orgService.getMine.mockResolvedValueOnce(mineIs(ORG));
    orgService.getMine.mockRejectedValue(new Error('network'));
    orgService.startTrial.mockResolvedValue({
      data: {
        outcome: 'started',
        subscription: { status: 'trialing', trialEndsAt: daysFromNow(30), seatCap: 300 },
      },
    });
    renderConsole(Overview);

    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }));
    await waitFor(() => expect(screen.queryByTestId('plan-modal')).toBeNull());

    // The refresh has now failed; the true thing is still on screen.
    await waitFor(() => expect(orgService.getMine).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('plan-modal')).toBeNull();
    expect(screen.getByText('Free trial')).toBeTruthy();
  });

  it('prints the server’s refusal and offers no Try again', async () => {
    // Both of the trial door's refusals are permanent, so a retry button would
    // promise that pressing again might work.
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    orgService.startTrial.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'no_plan_for_currency',
          message: "We're not open for business in your country yet.",
        },
      },
    });
    renderConsole(Overview);

    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }));

    await waitFor(() => expect(screen.getByText(/not open for business/i)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
    expect(screen.getByTestId('plan-modal')).toBeTruthy();
  });

  it('turns into the PLANS when the server says the trial is already spent', async () => {
    // A kept answer can go stale — the owner started their one trial on another
    // gym in another tab. Without this the owner is left pressing a button that
    // can only ever refuse, behind a prompt they cannot close.
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    orgService.startTrial.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'trial_already_used',
          message: "You've already used your free trial. It's one per person, not one per gym.",
        },
      },
    });
    renderConsole(Overview);

    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }));

    await waitFor(() => expect(screen.getByText(/one per person, not one per gym/i)).toBeTruthy());
    expect(await screen.findByTestId('plan-list')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /start your 15-day free trial/i })).toBeNull();
  });

  it('turns into the box that pays the bill when the server says a payment is overdue (4c)', async () => {
    // The page was opened before the plan's payment failed, so it still offers the trial.
    orgService.getMine.mockResolvedValueOnce(mineIs(ORG));
    orgService.getMine.mockResolvedValue(mineIs({ ...ORG, paymentOverdue: true, paymentOverdueThrough: 'razorpay' }));
    orgService.startTrial.mockRejectedValue({
      response: { status: 409, data: { error: 'payment_overdue', message: 'A payment is overdue. Press Pay now on your plan to pay it and carry on.' } },
    });
    renderConsole(Overview);
    expect(screen.queryByRole('button', { name: 'Pay now' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }));
    expect(await screen.findByRole('button', { name: 'Pay now' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /start your 15-day free trial/i })).toBeNull();
  });

  it('turns into the PLANS, saying "this computer" once, when the door says this browser had a trial (2c)', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    orgService.startTrial.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'trial_used_on_device',
          message: 'A free trial has already been used on this computer, so this gym needs a plan to start.',
        },
      },
    });
    renderConsole(Overview);

    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }));

    expect(await screen.findByTestId('plan-list')).toBeTruthy();
    expect(
      screen.getAllByText('A free trial has already been used on this computer, so this gym needs a plan to start.'),
    ).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /start your 15-day free trial/i })).toBeNull();
  });

  it('an owner whose email is not confirmed is told so, and the button signs in with a code', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    orgService.startTrial.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'email_not_confirmed',
          message: "Confirm your email address to start the free trial. Sign in with a code sent to your email to confirm it.",
        },
      },
    });
    logout.mockClear();
    renderConsole(Overview);

    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }));

    await waitFor(() => expect(screen.getByText(/Confirm your email address to start the free trial/i)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /start your 15-day free trial/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with an email code' }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  it('a manager waiting on an unconfirmed owner is told who can, with no button that cannot help', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    orgService.startTrial.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'owner_email_not_confirmed',
          message: "Only the owner can start this gym's free trial, once their email address is confirmed. They confirm it by signing in with a code sent to their email.",
        },
      },
    });
    renderConsole(Overview);

    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }));

    await waitFor(() => expect(screen.getByText(/Only the owner can start this gym's free trial/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /start your 15-day free trial/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in with an email code' })).toBeNull();
  });
});

// ── THE MOMENT A GYM IS CREATED ────────────────────────────────────────────

describe('a gym the moment it is created', () => {
  /** The create form drawn the way `App.jsx` draws it, inside the shell at
   *  `/console/new`, and Create opening the new gym's Overview (Kd, 2026-10-16). */
  function renderNewGym() {
    return render(
      <MemoryRouter initialEntries={['/console/new']}>
        <Routes>
          <Route
            path="/console/new"
            element={
              <ConsoleLayout>
                <NewGym />
              </ConsoleLayout>
            }
          />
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

  const createGym = async () => {
    fireEvent.change(screen.getByLabelText('Gym name'), { target: { value: 'Iron House' } });
    fireEvent.click(screen.getByLabelText('Country'));
    fireEvent.click(await screen.findByRole('option', { name: 'United States' }));
    pickZone('Timezone', 'New York, United States');
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    pressCreate();
  };

  it('opens its console under the prompt, so a gym on no plan is not handing out its code', async () => {
    // Kd, 2026-08-28: the prompt comes the moment a gym is created, before its code.
    orgService.createOrg.mockResolvedValue({
      data: { org: { ...ORG }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } },
    });
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    renderNewGym();
    await createGym();

    expect(await screen.findByTestId('plan-modal')).toBeTruthy();
    expect(screen.getByRole('button', { name: /start your 15-day free trial/i })).toBeTruthy();
    expect(screen.queryByText(/Iron House is ready/i)).toBeNull();
    expect(screen.queryByText('K7QM2X')).toBeNull();
    // With the same two exits and no way past.
    const modal = screen.getByTestId('plan-modal');
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    fireEvent.click(modal);
    expect(screen.getByTestId('plan-modal')).toBeTruthy();
  });

  it('a throwaway address is told why, and the button signs in with another email', async () => {
    orgService.createOrg.mockRejectedValue({
      response: {
        status: 422,
        data: {
          error: 'email_throwaway',
          message: "A throwaway email address can't open a gym. Sign in with an email address you keep, or with Google.",
        },
      },
    });
    logout.mockClear();
    renderNewGym();
    await createGym();

    expect(await screen.findByText(/A throwaway email address can't open a gym/)).toBeTruthy();
    expect(screen.queryByTestId('plan-modal')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with another email' }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  it('an owner with ten gyms on no plan is told why, and the button opens Your organisations', async () => {
    orgService.createOrg.mockRejectedValue({
      response: {
        status: 403,
        data: {
          error: 'unpaid_gym_limit',
          message: 'You already have 10 gyms or studios with no paid plan. Choose a plan for one of them to create another.',
        },
      },
    });
    renderNewGym();
    await createGym();

    expect(await screen.findByText(/You already have 10 gyms or studios with no paid plan/)).toBeTruthy();
    expect(screen.queryByTestId('plan-modal')).toBeNull();
    expect(screen.getByRole('link', { name: 'Your organisations' }).getAttribute('href')).toBe('/console');
    expect(screen.queryByRole('button', { name: 'Sign in with another email' })).toBeNull();
  });

  it('shows the code on Overview once the trial has started', async () => {
    // The control for the prompt above: it lets the owner through, then the code is there.
    orgService.createOrg.mockResolvedValue({
      data: { org: { ...ORG }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } },
    });
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    orgService.startTrial.mockResolvedValue({
      data: {
        outcome: 'started',
        subscription: { status: 'trialing', trialEndsAt: daysFromNow(30), seatCap: 300 },
      },
    });
    renderNewGym();
    await createGym();

    fireEvent.click(await screen.findByRole('button', { name: /start your 15-day free trial/i }, { timeout: 5000 }));
    await waitFor(() => expect(screen.queryByTestId('plan-modal')).toBeNull(), { timeout: 5000 });
    expect(within(await screen.findByTestId('join-code-card', {}, { timeout: 5000 })).getByText('K7QM2X')).toBeTruthy();
  }, 15_000);

  it('shows no code while the console has not been told the gym exists, and a way to try again when that read fails', async () => {
    orgService.createOrg.mockResolvedValue({
      data: { org: { ...ORG }, joinCode: { code: 'K7QM2X', label: 'Front Desk' } },
    });
    orgService.getMine.mockImplementation(() => new Promise(() => {}));
    renderNewGym();
    await createGym();
    await waitFor(() => expect(screen.queryByLabelText('Gym name')).toBeNull());
    expect(screen.queryByText('K7QM2X')).toBeNull();
    expect(screen.queryByTestId('plan-modal')).toBeNull();

    cleanup();
    resetConsoleOrgs();
    orgService.getMine.mockReset();
    orgService.getMine.mockRejectedValue(new Error('network'));
    renderNewGym();
    await createGym();
    await waitFor(() => expect(orgService.getMine).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: /try again/i })).toBeTruthy();
    expect(screen.queryByText('K7QM2X')).toBeNull();
  });
});

// ── ARM 2 · the trial is spent ─────────────────────────────────────────────

describe('the forced subscribe prompt', () => {
  const spent = { ...ORG, ownerTrialUsed: true };

  it('shows the real plans at their real prices, and says the trial is used', async () => {
    // Kd, :22697: "they will be showed subscription option that they can take
    // and say that they alreday ahd a free trial".
    orgService.getMine.mockResolvedValue(mineIs(spent));
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(screen.getByText(/owner has already used their free trial/i)).toBeTruthy();
    // With no plan the front desk is paused too (Kd, 2026-10-15).
    expect(screen.getByText('Until it has one, nobody can be checked in at your front desk.')).toBeTruthy();
    expect(orgService.getPlans).toHaveBeenCalledWith(GYM_ID);

    // Each row is the server's own price string beside the only human fact the
    // plan row carries. Nothing here is computed.
    expect(screen.getByText('$35 a month')).toBeTruthy();
    expect(screen.getByText('Up to 300 members')).toBeTruthy();
    expect(screen.getByText('$129 a month')).toBeTruthy();
    expect(screen.getByText(`Up to ${(2100).toLocaleString()} members`)).toBeTruthy();

    // No trial button — that owner's one trial is spent, and a button whose only
    // answer is a 409 is the brick wall the ruling exists to remove.
    expect(screen.queryByRole('button', { name: /free trial/i })).toBeNull();
  });

  it('says why when the trial ended because the first members came from another gym (2d)', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...spent, trialEndedFirstPeople: true }));
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(
      screen.getByText(
        "This gym's free trial has ended because 11 of its members came from another gym that already had one. Choose a plan to keep going.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/owner has already used their free trial/i)).toBeNull();
    expect(screen.getByText('$35 a month')).toBeTruthy();
  });

  it('says it of the gym when the gym itself already had its free trial, which a new owner never had (4b-ii)', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...spent, gymTrialUsed: true }));
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(screen.getByText('This gym has already had its free trial, so it needs a plan to start.')).toBeTruthy();
    expect(screen.queryByText(/owner has already used their free trial/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /free trial/i })).toBeNull();
  });

  it('says "this computer" when the browser already started a free trial and the owner never had one (2c)', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...ORG, ownerTrialUsed: false, deviceTrialUsed: true }));
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(
      screen.getByText('A free trial has already been used on this computer, so this gym needs a plan to start.'),
    ).toBeTruthy();
    expect(screen.queryByText(/owner has already used their free trial/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /free trial/i })).toBeNull();
  });

  it('an owner who had their own trial is told so, in this browser too (2c)', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...spent, deviceTrialUsed: true }));
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(screen.getByText(/owner has already used their free trial/i)).toBeTruthy();
    expect(screen.queryByText(/on this computer/i)).toBeNull();
  });

  it('a business that never had a trial types its code beside the free trial button, and the code starts it, not the usual 15 days (14d)', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    orgService.startTrial.mockRejectedValueOnce({
      response: { status: 409, data: { error: 'trial_code_not_valid', message: "That code isn't valid. Check it and try again, or ask us for a new one." } },
    });
    orgService.startTrial.mockResolvedValueOnce({
      data: { outcome: 'started', subscription: { status: 'trialing', trialEndsAt: daysFromNow(60), seatCap: 2000 } },
    });
    renderConsole(Overview);

    const start = await screen.findByRole('button', { name: /^Start your 15-day free trial$/ });
    const field = screen.getByLabelText('Have a free trial code from us?');
    // Straight after the button that would start the usual trial, and before the plans.
    expect(start.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(field.compareDocumentPosition(screen.getByTestId('trial-plans')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(field, { target: { value: 'abcde-fghjx' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use code' }));
    expect(await screen.findByText("That code isn't valid. Check it and try again, or ask us for a new one.")).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Start your 15-day free trial$/ })).toBeTruthy();
    fireEvent.change(field, { target: { value: 'abcde-fghjk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use code' }));
    await waitFor(() => expect(screen.queryByTestId('plan-modal')).toBeNull());
    expect(orgService.startTrial.mock.calls).toEqual([[GYM_ID, 'abcde-fghjx'], [GYM_ID, 'abcde-fghjk']]);
  });

  it('a code for a first free trial, typed where the trial was spent meanwhile: the box says a plan is needed, and why the code did not work (14d)', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    const line = "That code is for a first free trial, and this gym's owner has already had one. Choose a plan, or write to us.";
    orgService.startTrial.mockRejectedValue({ response: { status: 409, data: { error: 'trial_code_first_only', message: line } } });
    renderConsole(Overview);
    fireEvent.change(await screen.findByLabelText('Have a free trial code from us?'), { target: { value: 'ABCDE-FGHJK' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use code' }));
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Start your 15-day free trial$/ })).toBeNull();
    expect(screen.getByText(/owner has already used their free trial/i)).toBeTruthy();
  });

  it('a code typed where the free trial had started already: said that it was not used, and Continue opens the page (14d)', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    const line = "This gym's free trial has already started, so the code wasn't used. Write to us if it should give you more days.";
    orgService.startTrial.mockRejectedValue({ response: { status: 409, data: { error: 'trial_already_running', message: line } } });
    renderConsole(Overview);
    fireEvent.change(await screen.findByLabelText('Have a free trial code from us?'), { target: { value: 'ABCDE-FGHJK' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use code' }));
    expect(await screen.findByText(line)).toBeTruthy();
    orgService.getMine.mockResolvedValue(mineIs({ ...ORG, ownerTrialUsed: true, subscription: { status: 'trialing', trialEndsAt: daysFromNow(15), seatCap: 2000 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByTestId('plan-modal')).toBeNull());
  });

  it('a code typed by an owner whose address was never confirmed: the first face says why, with the code sign-in in place of the form (14d)', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    const line = 'Confirm your email address to start the free trial. Sign in with a code sent to your email to confirm it.';
    orgService.startTrial.mockRejectedValue({ response: { status: 409, data: { error: 'email_not_confirmed', message: line } } });
    renderConsole(Overview);
    fireEvent.change(await screen.findByLabelText('Have a free trial code from us?'), { target: { value: 'ABCDE-FGHJK' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use code' }));
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Sign in with an email code' })).toHaveLength(1);
    expect(screen.queryByLabelText('Have a free trial code from us?')).toBeNull();
  });

  it('says where to write to us, and a free trial code from us starts the trial and closes the prompt (2e-i)', async () => {
    orgService.getMine.mockResolvedValue(mineIs(spent));
    orgService.getPlans.mockResolvedValue({ data: { plans: PLANS, supportEmail: 'help@gmail.com' } });
    orgService.startTrial.mockResolvedValue({
      data: { outcome: 'started', subscription: { status: 'trialing', trialEndsAt: daysFromNow(10), seatCap: 200 } },
    });
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    const line = screen.getByText(/Questions, or opening a second gym\? Write to us at/);
    expect(line.textContent).toBe('Questions, or opening a second gym? Write to us at help@gmail.com.');
    expect(within(line).getByRole('link', { name: 'help@gmail.com' }).getAttribute('href')).toBe('mailto:help@gmail.com');

    const use = screen.getByRole('button', { name: 'Use code' });
    expect(use.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Have a free trial code from us?'), { target: { value: 'abcde-fghjk' } });
    fireEvent.click(use);

    await waitFor(() => expect(screen.queryByTestId('plan-modal')).toBeNull());
    expect(orgService.startTrial).toHaveBeenCalledWith(GYM_ID, 'abcde-fghjk');
  });

  it("shows the server's line under the code box when a code is refused, and no address it was not given", async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...spent, trialEndedFirstPeople: true }));
    orgService.startTrial.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'trial_code_not_valid',
          message: "That code isn't valid. Check it and try again, or ask us for a new one.",
        },
      },
    });
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(screen.queryByText(/Write to us at/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Have a free trial code from us?'), { target: { value: 'WRONG-CODE1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use code' }));

    expect(await screen.findByText("That code isn't valid. Check it and try again, or ask us for a new one.")).toBeTruthy();
    expect(screen.getByTestId('plan-modal')).toBeTruthy();
    expect(screen.getByText('$35 a month')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign in with an email code' })).toBeNull();
  });

  it('offers the email code sign-in under the code box when the owner must confirm their address first', async () => {
    orgService.getMine.mockResolvedValue(mineIs(spent));
    orgService.startTrial.mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'email_not_confirmed',
          message: 'Confirm your email address to start the free trial. Sign in with a code sent to your email to confirm it.',
        },
      },
    });
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    fireEvent.change(screen.getByLabelText('Have a free trial code from us?'), { target: { value: 'ABCDE-FGHJK' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use code' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with an email code' }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  it('promises no payment it cannot take', async () => {
    // A server with no Paddle set up says so, and draws no button that could only fail.
    orgService.getMine.mockResolvedValue(mineIs(spent));
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(screen.getByText(/no way to pay online yet/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /pay|subscribe|checkout|choose/i })).toBeNull();
  });

  it('says something TRUE when the price book has nothing in the gym’s currency', async () => {
    // The empty-list case deferred to this card by T3 round 1 on the server half
    // (:22921, its own OWED line): the route reads a STORED currency column
    // while the guard proving every currency has a book walks the country map,
    // so a gym carrying a dropped currency gets a 200 and no plans.
    //
    // DECIDED HERE: the screen says the true thing, rather than the service
    // refusing. A refusal would leave the owner on an error card behind a prompt
    // that cannot be closed — a dead end dressed as a failure.
    orgService.getMine.mockResolvedValue(mineIs(spent));
    orgService.getPlans.mockResolvedValue({ data: { plans: [] } });
    renderConsole(Overview);

    await screen.findByTestId('plan-modal');
    await waitFor(() =>
      expect(screen.getByText(/don’t have plans listed in your gym’s currency yet|don't have plans listed in your gym's currency yet/i)).toBeTruthy(),
    );
    // The way forward is the same one the arm always ends on, so the prompt is
    // never a dead end.
    expect(screen.getByText(/no way to pay online yet/i)).toBeTruthy();
    expect(screen.queryByTestId('plan-list')).toBeNull();
  });

  it('does NOT draw a failed price read as an empty price book', async () => {
    // GUARANTEE 4. "We could not ask" and "there is nothing to buy" are
    // different sentences, and the second one told to an owner whose connection
    // blipped is a gym owner concluding this product has no plans for them.
    orgService.getMine.mockResolvedValue(mineIs(spent));
    orgService.getPlans.mockRejectedValue(new Error('network'));
    renderConsole(Overview);

    await screen.findByTestId('plan-modal');
    await waitFor(() => expect(screen.getByText(/couldn’t reach the server|couldn't reach the server/i)).toBeTruthy());
    expect(screen.queryByText(/don’t have plans listed|don't have plans listed/i)).toBeNull();
    expect(screen.queryByTestId('plan-list')).toBeNull();
    // A dropped read is worth retrying, unlike the trial's permanent refusals.
    expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy();
  });

  it('asks again when Try again is pressed, and draws what comes back', async () => {
    orgService.getMine.mockResolvedValue(mineIs(spent));
    orgService.getPlans.mockRejectedValueOnce(new Error('network'));
    orgService.getPlans.mockResolvedValue({ data: { plans: PLANS } });
    renderConsole(Overview);

    await screen.findByTestId('plan-modal');
    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));

    expect(await screen.findByTestId('plan-list')).toBeTruthy();
    expect(screen.getByText('$35 a month')).toBeTruthy();
  });
});

// ── PAYING THROUGH PADDLE (ROADMAP Stage 3 item 1a) ─────────────────────────

describe('subscribing from the prompt', () => {
  const spent = { ...ORG, ownerTrialUsed: true };
  const OFFERS = [
    { code: 'org_b1_us_m', priceLabel: '$79', currency: 'USD', interval: 'month', seatCap: 200, fits: false },
    { code: 'org_b2_us_m', priceLabel: '$129', currency: 'USD', interval: 'month', seatCap: 500, fits: true },
  ];
  const PAID = {
    status: 'active',
    trialEndsAt: null,
    seatCap: 500,
    priceLabel: '$129',
    currentPeriodEnd: '2026-11-01T00:00:00.000Z',
    cancelAtPeriodEnd: false,
  };

  it('opens Paddle for the plan pressed, and the prompt goes once the payment reaches the gym', async () => {
    orgService.getMine.mockResolvedValueOnce(mineIs(spent));
    orgService.getMine.mockResolvedValue(mineIs({ ...spent, subscription: PAID, consoleReadOnly: false }));
    orgService.getPlans.mockResolvedValue({ data: { plans: OFFERS, payOnline: 'available' } });
    orgService.startCheckout.mockResolvedValue({
      data: { checkoutId: 'c1', provider: 'paddle', environment: 'sandbox', clientToken: 'test_x', transactionId: 'txn_1', email: 'owner@example.com', country: 'AT' },
    });
    orgService.syncCheckout.mockResolvedValueOnce({ data: { state: 'waiting' } });
    orgService.syncCheckout.mockResolvedValue({ data: { state: 'paid', subscription: PAID } });
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(screen.getByText(/tax is added at checkout/i)).toBeTruthy();
    // Only the plan the gym fits has a button.
    const buttons = screen.getAllByRole('button', { name: /^subscribe$/i });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);

    await waitFor(() => expect(openPaddleCheckout).toHaveBeenCalledTimes(1));
    // The plan and a key for this press; never an amount.
    expect(orgService.startCheckout).toHaveBeenCalledWith(GYM_ID, 'org_b2_us_m', expect.stringMatching(/^[0-9a-f-]{36}$/));
    const opened = openPaddleCheckout.mock.calls[0][0];
    // Filled in with what the server sent: the owner's email and the gym's country.
    expect(opened).toMatchObject({ environment: 'sandbox', clientToken: 'test_x', transactionId: 'txn_1', email: 'owner@example.com', country: 'AT' });

    opened.onEvent({ type: 'completed', transactionId: 'txn_1' });
    expect(await screen.findByText(/confirming your payment/i)).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('plan-modal')).toBeNull(), { timeout: 5000 });
    expect(orgService.syncCheckout).toHaveBeenCalledWith(GYM_ID, 'c1');
    expect(closePaddleCheckout).toHaveBeenCalled();
  }, 10_000);

  it('says why a plan the gym has outgrown has no button', async () => {
    orgService.getMine.mockResolvedValue(mineIs(spent));
    orgService.getPlans.mockResolvedValue({ data: { plans: OFFERS, payOnline: 'available' } });
    renderConsole(Overview);
    await screen.findByTestId('plan-list');
    expect(screen.getByText(/more members than this plan allows/i)).toBeTruthy();
  });

  it("opens Razorpay's window for an Indian gym, says no GST is added, and goes once the payment reaches the gym", async () => {
    const india = { ...spent, country: 'IN', currencyDisplay: 'INR' };
    const RUPEES = { ...PAID, priceLabel: '₹7,500', seatCap: 200, subscribed: true, paidThrough: 'razorpay' };
    orgService.getMine.mockResolvedValueOnce(mineIs(india));
    orgService.getMine.mockResolvedValue(mineIs({ ...india, subscription: RUPEES, consoleReadOnly: false }));
    orgService.getPlans.mockResolvedValue({
      data: { plans: [{ code: 'org_b1_in_m', priceLabel: '₹7,500', currency: 'INR', interval: 'month', seatCap: 200, fits: true }], payOnline: 'available' },
    });
    orgService.startCheckout.mockResolvedValue({
      data: {
        checkoutId: 'c9',
        provider: 'razorpay',
        keyId: 'rzp_test_AAAAAAAAAAAAAA',
        subscriptionId: 'sub_AAAAAAAAAAAAAA',
        description: 'Monthly, up to 200 members',
        contact: '+917012345678',
        email: 'the-owner@example.com',
      },
    });
    orgService.syncCheckout.mockResolvedValue({ data: { state: 'paid', subscription: RUPEES } });
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(screen.getByText('Prices are a month, with no GST added.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^subscribe$/i }));

    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(1));
    expect(openPaddleCheckout).not.toHaveBeenCalled();
    const opened = openRazorpayCheckout.mock.calls[0][0];
    // The owner's email and mobile, from the server — not the signed-in viewer's (owner@example.com here).
    expect(opened).toMatchObject({
      keyId: 'rzp_test_AAAAAAAAAAAAAA',
      subscriptionId: 'sub_AAAAAAAAAAAAAA',
      name: spent.name,
      description: 'Monthly, up to 200 members',
      email: 'the-owner@example.com',
      contact: '+917012345678',
    });

    // A card from a bank outside India, refused in Razorpay's window (4b-ii): read on the page once the window is closed,
    // and Subscribe can be pressed again. Nothing is asked of the server: nothing was paid.
    opened.onEvent({ type: 'foreign_card' });
    opened.onEvent({ type: 'foreign_card' });
    opened.onEvent({ type: 'closed' });
    const why = await screen.findByText(/That card is from a bank outside India, so you haven’t been charged\./);
    expect(why.getAttribute('role')).toBe('alert');
    // Under the button that was pressed, so it is in sight wherever the list was scrolled to.
    expect(why.closest('li')).toBe(screen.getByRole('button', { name: /^subscribe$/i }).closest('li'));
    expect(orgService.syncCheckout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^subscribe$/i }));
    await waitFor(() => expect(openRazorpayCheckout).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/from a bank outside India/)).toBeNull();

    // Refused, then another card in the same window: paid, and the refusal is no longer said.
    const second = openRazorpayCheckout.mock.calls[1][0];
    second.onEvent({ type: 'foreign_card' });
    expect(await screen.findByText(/from a bank outside India/)).toBeTruthy();
    second.onEvent({ type: 'completed' });
    await waitFor(() => expect(screen.queryByText(/from a bank outside India/)).toBeNull());
    await waitFor(() => expect(screen.queryByTestId('plan-modal')).toBeNull(), { timeout: 5000 });
    expect(orgService.syncCheckout).toHaveBeenCalledWith(GYM_ID, 'c9');
    expect(closeRazorpayCheckout).toHaveBeenCalled();
  }, 10_000);

  it('prints the server’s refusal and opens nothing', async () => {
    orgService.getMine.mockResolvedValue(mineIs(spent));
    orgService.getPlans.mockResolvedValue({ data: { plans: OFFERS, payOnline: 'available' } });
    orgService.startCheckout.mockRejectedValue({
      response: { status: 409, data: { error: 'plan_too_small', message: 'You have 250 members, more than this plan’s 200. Choose a bigger plan.' } },
    });
    renderConsole(Overview);
    await screen.findByTestId('plan-list');
    fireEvent.click(screen.getByRole('button', { name: /^subscribe$/i }));
    expect(await screen.findByText(/choose a bigger plan/i)).toBeTruthy();
    expect(openPaddleCheckout).not.toHaveBeenCalled();
  });
});

// ── WHO IS STOPPED, AND WHO IS NOT ─────────────────────────────────────────

describe('who the prompt stops', () => {
  it('does not stop a trainer, who has no way to pay anyway', async () => {
    // Kd's ruling, :22921 §1. Blocking somebody who cannot subscribe is the
    // brick wall pointed at the wrong person.
    orgService.getMine.mockResolvedValue(mineIs(TRAINER_ORG));
    renderConsole(Overview);

    await screen.findByText('Iron House', { exact: false, selector: '[data-testid="ov-business"]' });
    expect(screen.queryByTestId('plan-modal')).toBeNull();
    expect(orgService.getPlans).not.toHaveBeenCalled();
  });

  it('does not stop anybody when the server never said whether the trial is spent', async () => {
    // An api older than this bundle omits `ownerTrialUsed`. Guessing there
    // seals a person out of their own console over a missing field.
    const { ownerTrialUsed, ...WITHOUT } = ORG;
    expect(ownerTrialUsed).toBe(false); // the fixture really did carry it
    orgService.getMine.mockResolvedValue(mineIs(WITHOUT));
    renderConsole(Overview);

    await screen.findByText('Iron House', { exact: false, selector: '[data-testid="ov-business"]' });
    expect(screen.queryByTestId('plan-modal')).toBeNull();
  });

  it('SAYS SO in that window, rather than leaving the owner a blank screen', async () => {
    // T3 round 1, Low-3. The prompt refuses to draw on an unknown (correctly —
    // it cannot be closed) and the plan card refuses to draw a plan that does
    // not exist, so between them an owner got NOTHING and no way to start a
    // trial, where before this card the Overview's button worked regardless.
    // The window heals itself, and "blocked from finishing" is still what
    // happens inside it, so it gets a true sentence (:12660).
    const { ownerTrialUsed, ...WITHOUT } = ORG;
    expect(ownerTrialUsed).toBe(false);
    orgService.getMine.mockResolvedValue(mineIs(WITHOUT));
    renderConsole(Overview);

    expect(await screen.findByText(/couldn’t check this gym’s plan|couldn't check this gym's plan/i)).toBeTruthy();
    // It promises nothing about a trial it cannot confirm they may have.
    expect(screen.queryByRole('button', { name: /free trial/i })).toBeNull();
  });

  it('says nothing in that window to somebody who could not act on it anyway', async () => {
    // The control (:7104's PG1): the sentence above is for whoever can pay. A
    // trainer meets neither the prompt nor an explanation they can do nothing
    // with — and without this, a card drawn for everybody would pass the case
    // above just as well.
    const { ownerTrialUsed, ...WITHOUT } = TRAINER_ORG;
    expect(ownerTrialUsed).toBe(false);
    orgService.getMine.mockResolvedValue(mineIs(WITHOUT));
    renderConsole(Overview);

    await screen.findByText('Iron House', { exact: false, selector: '[data-testid="ov-business"]' });
    expect(screen.queryByText(/couldn’t check this gym’s plan|couldn't check this gym's plan/i)).toBeNull();
    expect(screen.queryByTestId('plan-modal')).toBeNull();
  });

  it('does not stop a gym that is already trialling', async () => {
    orgService.getMine.mockResolvedValue(
      mineIs({
        ...ORG,
        ownerTrialUsed: true,
        subscription: { status: 'trialing', trialEndsAt: daysFromNow(27), seatCap: 300 },
        seatsUsed: 12,
      }),
    );
    renderConsole(Overview);

    await screen.findByText('Free trial');
    expect(screen.queryByTestId('plan-modal')).toBeNull();
  });

  it('does not stop a gym whose trial is past its end date but not yet swept', async () => {
    // :22697 §4's second open question, answered without a ruling: the prompt
    // keys on STATUS and never on the date (:21580's rule (c)). Until the 04:00
    // sweep moves the row the gym is still `trialing` and still has its console.
    orgService.getMine.mockResolvedValue(
      mineIs({
        ...ORG,
        ownerTrialUsed: true,
        subscription: { status: 'trialing', trialEndsAt: daysFromNow(-1), seatCap: 300 },
        seatsUsed: 12,
      }),
    );
    renderConsole(Overview);

    await screen.findByText('Free trial');
    expect(screen.queryByTestId('plan-modal')).toBeNull();
  });

  it('DOES stop that gym once the sweep has ended its trial', async () => {
    // The other side of the same rule, and the defect this card closes: the
    // sweep writes `expired`, the row leaves §4.1's live statuses, and the
    // console reads `subscription: null` — which used to be indistinguishable
    // from a gym that never trialled, so the owner was offered a trial that
    // answers 409 (:22341 §7). `ownerTrialUsed` is what tells them apart.
    orgService.getMine.mockResolvedValue(mineIs({ ...ORG, ownerTrialUsed: true }));
    renderConsole(Overview);

    await screen.findByTestId('plan-list');
    expect(screen.queryByRole('button', { name: /start your 15-day free trial/i })).toBeNull();
    expect(screen.getByText(/owner has already used their free trial/i)).toBeTruthy();
  });
});

// V5-c, THE WORST THING: the third look draws the prompt as the console's box in the middle, over the
// same dark cover every other box has, and every other box closes when that cover is pressed. This one
// must not: a gym on no plan that closed it would think its console was working.
describe('V5-c: the prompt in the third look still cannot be closed', () => {
  it('pressing the cover, Escape on the page or the box, and every key leave it there; no X is drawn', async () => {
    orgService.getMine.mockResolvedValue(mineIs(ORG));
    const { container } = renderConsole(Overview);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.className).toContain('c-ask');
    const cover = container.ownerDocument.querySelector('.c-scrim-shut');
    expect(cover).not.toBeNull();
    fireEvent.click(cover);
    fireEvent.mouseDown(cover);
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
    expect(screen.getByTestId('plan-modal')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(within(dialog).queryByRole('button', { name: /close|dismiss|not now|later|skip|×/i })).toBeNull();
    expect(within(dialog).getByRole('button', { name: /start your 15-day free trial/i })).toBeTruthy();
  });

  it('its two ways out are in its foot, pinned in sight, and lead out of the business, not past the prompt', async () => {
    orgService.getMine.mockResolvedValue(mineIs({ ...ORG, ownerTrialUsed: true }));
    renderConsole(Overview);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByTestId('plan-list');
    const foot = dialog.querySelector('.c-ask-foot');
    expect(foot).not.toBeNull();
    expect(within(foot).getByRole('link', { name: 'Your organisations' }).getAttribute('href')).toBe('/console');
    expect(within(foot).getByRole('button', { name: 'Sign out' })).toBeTruthy();
    // The foot is the box's last part, so nothing it holds can be scrolled under the list.
    expect(dialog.lastElementChild).toBe(foot);
  });
});
