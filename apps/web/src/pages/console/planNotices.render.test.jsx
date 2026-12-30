// THE WORST THING THE SLIMMER NOTICES COULD DO (33d-i): an owner whose payment failed, or whose business can change
// nothing, is not told. Every notice the console has is drawn here for every kind of staff. The plan's own news (the
// free trial, a nearly full plan) is for whoever manages the plan; what stops anybody's work is for everybody.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ROLE_PRIVILEGES } from '@app/shared';
import ConsoleBanner from '../../components/console/ConsoleBanner';
import { bannerFor, planSizeLine } from './billingView';

const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString();

const STAFF = [
  ['the owner', { staffRole: 'owner', privileges: ROLE_PRIVILEGES.owner }, true],
  ['a co-owner', { staffRole: 'owner', coOwner: true, privileges: ROLE_PRIVILEGES.owner }, true],
  ['an owner whose permissions the server did not list', { staffRole: 'owner' }, true],
  ['a manager', { staffRole: 'manager', privileges: ROLE_PRIVILEGES.manager }, false],
  ['a manager given the plan', { staffRole: 'manager', privileges: [...ROLE_PRIVILEGES.manager, 'billing.manage'] }, true],
  ['a trainer', { staffRole: 'trainer', privileges: ROLE_PRIVILEGES.trainer }, false],
  ['a trainer whose permissions the server did not list', { staffRole: 'trainer' }, false],
  ['a role of the business’s own, without the plan', { staffRole: 'trainer', privileges: ['members.read', 'members.confirm', 'schedule.manage'] }, false],
  ['a role of the business’s own, with the plan', { staffRole: 'trainer', privileges: ['members.read', 'billing.manage'] }, true],
];

const trial = (days, over = {}) => ({ subscription: { status: 'trialing', trialEndsAt: inDays(days), seatCap: 100, ...over }, seatsUsed: 35, trialMembers: 100 });

/** Each notice, how the business stands, and whether staff without the plan read it too. */
const NOTICES = [
  ['a business with no plan', { subscription: null, consoleReadOnly: true }, 'read_only', true],
  ['a payment overdue', { subscription: null, consoleReadOnly: true, paymentOverdue: true }, 'read_only', true],
  ['a payment overdue through Razorpay', { subscription: null, consoleReadOnly: true, paymentOverdue: true, paymentOverdueThrough: 'razorpay' }, 'read_only', true],
  ['a payment that failed', { subscription: { status: 'past_due', seatCap: 100 }, seatsUsed: 35 }, 'past_due', true],
  ['a full app', { subscription: { status: 'active', seatCap: 100 }, seatsUsed: 100 }, 'seat_pressure', true],
  ['a full app on a free trial', { ...trial(12), seatsUsed: 100 }, 'seat_pressure', true],
  ['a nearly full plan', { subscription: { status: 'active', seatCap: 100 }, seatsUsed: 95 }, 'seat_pressure', false],
  ['a free trial', trial(12), 'trial_info', false],
  ['a free trial’s last days', trial(2), 'trial_urgent', false],
  ['a free trial past its end date', trial(-2), 'trial_urgent', false],
  ['a trial already paid for', trial(6, { subscribed: true, priceLabel: '$129', currentPeriodEnd: inDays(6) }), 'trial_info', false],
];

const org = (state, who) => ({ id: '11111111-1111-4111-8111-111111111111', slug: 'iron-house', name: 'Iron House', orgType: 'gym', consoleReadOnly: false, ...state, ...who });

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe.each(NOTICES)('%s', (_name, state, key, everybody) => {
  it.each(STAFF)('for %s', (_who, who, managesPlan) => {
    const gym = org(state, who);
    render(
      <MemoryRouter>
        <ConsoleBanner org={gym} />
      </MemoryRouter>,
    );
    const drawn = screen.queryByTestId('console-banner');
    if (everybody || managesPlan) {
      expect(bannerFor(gym)?.key).toBe(key);
      expect(drawn?.textContent).toContain(bannerFor(gym).text);
    } else {
      expect(bannerFor(gym)).toBeNull();
      expect(drawn).toBeNull();
    }
  });
});

describe('a full app in a free trial’s last days', () => {
  const full = { ...trial(2), seatsUsed: 100 };
  it.each(STAFF)('for %s: the plan’s deadline for whoever manages it, and for everybody else that nobody can join', (_who, who, managesPlan) => {
    const shown = bannerFor(org(full, who));
    expect(shown?.key).toBe(managesPlan ? 'trial_urgent' : 'seat_pressure');
    if (!managesPlan) expect(shown.text).toBe('100 of 100 members in the app — your gym is full, so nobody else can join.');
  });
});

describe('the plan’s size under Members’ title', () => {
  it.each(STAFF)('for %s', (_who, who, managesPlan) => {
    expect(planSizeLine(org(trial(12), who))).toBe(managesPlan ? '35 of 100 members in the app' : null);
    // A full app stops whoever adds or invites people, so everybody reads that.
    expect(planSizeLine(org({ ...trial(12), seatsUsed: 100 }, who))).toBe('100 of 100 members in the app — your gym is full, so nobody else can join.');
    expect(planSizeLine(org({ subscription: null }, who))).toBeNull();
  });
});

// One slim line on a computer: measured at 1366 × 609, about 128 characters fit beside a button, and 145 without one.
describe('each notice is short enough for one line on a computer', () => {
  const kinds = ['gym', 'studio', 'crossfit_box', 'yoga_studio', 'pilates_studio'];
  it.each(NOTICES)('%s', (_name, state) => {
    for (const orgType of kinds) {
      for (const [who, person] of STAFF) {
        const shown = bannerFor({ ...org(state, person), orgType });
        if (shown === null) continue;
        const button = shown.place !== undefined || shown.mailto !== undefined || shown.dismissible;
        expect(shown.text.length, `${who}, ${orgType}: ${shown.text}`).toBeLessThanOrEqual(button ? 128 : 145);
      }
    }
  });
});
