// The Memberships page (ROADMAP 23c-i): what a gym sells, on a line of its own in the menu.
//
// THE WORST THING IT COULD DO: staff who may not change prices get the page, and inside it
// the names of the people on the gym's list. So the first tests are that somebody without
// the tick has no line in the menu, and that the address typed by hand tells them so and
// asks the server for nothing.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ROLE_PRIVILEGES } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getMine: vi.fn(),
      getMembershipTypes: vi.fn(),
      // The Bills card under the price list has its own tests (`memberBills.render.test.jsx`).
      getBillSettings: vi.fn(() => new Promise(() => undefined)),
      getMembershipWords: vi.fn(),
      previewMembershipLink: vi.fn(),
      createMembershipType: vi.fn(),
      updateMembershipType: vi.fn(),
      archiveMembershipType: vi.fn(),
      restoreMembershipType: vi.fn(),
      // Sell in the app reads the Payments box (18k-i); not answered here, so nothing is said of Square.
      getGymPayments: vi.fn(() => new Promise(() => undefined)),
    },
  };
});

// The Discounts box under the price list (18b-ii-b) reads the Sell page's discounts.
const register = {
  get: vi.fn(),
  addDiscount: vi.fn(),
  changeDiscount: vi.fn(),
  archiveDiscount: vi.fn(),
  restoreDiscount: vi.fn(),
  addTaxRate: vi.fn(),
  changeTaxRate: vi.fn(),
  removeTaxRate: vi.fn(),
  saveTaxMode: vi.fn(),
  chargeTaxRate: vi.fn(),
};
vi.mock('../../api/registerApi', () => ({ registerService: register }));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', displayName: 'Jordan Hayes', email: 'jordan@example.com' }, logout: vi.fn() }),
}));

const { orgService } = await import('../../api/orgsApi');
const { resetConsoleOrgs } = await import('./consoleOrgs');
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;
const Memberships = (await import('./Memberships')).default;
const { readOnlyNote } = await import('./billingView');

const IRON = '11111111-1111-4111-8111-111111111111';
const HARBOUR = '22222222-2222-4222-8222-222222222222';

const gym = (over = {}) => ({
  id: IRON,
  slug: 'iron-house',
  name: 'Iron House',
  city: 'Austin',
  orgType: 'gym',
  timezone: 'America/Chicago',
  country: 'US',
  status: 'active',
  staffRole: 'manager',
  isMember: false,
  privileges: [...ROLE_PRIVILEGES.manager],
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z', seatCap: 200 },
  ...over,
});

const type = (over = {}) => ({
  id: '33333333-3333-4333-8333-000000000001',
  name: 'Gold Monthly',
  description: null,
  kind: 'recurring',
  priceMinor: 4999,
  currency: 'USD',
  termCount: 1,
  termUnit: 'month',
  packClasses: null,
  packDays: null,
  access: 'all_classes',
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypes: null,
  archivedAt: null,
  updatedAt: '2026-10-04T09:00:00.000Z',
  ...over,
});
const listOf = (over = {}) => ({ currency: 'USD', types: [], archived: [], archivedTotal: 0, classChoices: [], ...over });

/** The page inside the shell, at the address a person opened or typed. */
function draw(orgs, at = '/console/iron-house/memberships') {
  orgService.getMine.mockResolvedValue({ data: { orgs } });
  render(
    <MemoryRouter initialEntries={[at]}>
      <Link to="/console/harbour/memberships">to harbour</Link>
      <Routes>
        <Route path="/console/:orgSlug/memberships" element={<ConsoleLayout><Memberships /></ConsoleLayout>} />
      </Routes>
    </MemoryRouter>,
  );
}

const railLinks = () =>
  [...within(screen.getByTestId('console-rail')).getByRole('navigation', { name: 'Console' }).querySelectorAll('a[href]')].map((a) => a.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  resetConsoleOrgs();
  orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type()] }) });
  orgService.getMembershipWords.mockResolvedValue({ data: { words: [], types: [] } });
  register.get.mockImplementation(() => new Promise(() => undefined));
  // Billing rules not answered unless a test answers it: a test that does must not reach the next.
  orgService.getBillSettings.mockImplementation(() => new Promise(() => undefined));
});
afterEach(() => cleanup());

describe('staff who may not change prices', () => {
  const NOT_ALLOWED = "Your role doesn't allow you to see or change memberships and prices. Ask the owner if you need to.";

  it.each([
    ['a trainer', 'trainer', [...ROLE_PRIVILEGES.trainer]],
    ['a manager the owner took the tick from', 'manager', ROLE_PRIVILEGES.manager.filter((p) => p !== 'memberships.manage')],
    ['a manager left with every other tick the owner can give', 'manager', [...new Set([...ROLE_PRIVILEGES.owner, ...ROLE_PRIVILEGES.manager])].filter((p) => p !== 'memberships.manage')],
  ])('%s: no Memberships line in the menu, the typed address says so, and nothing is read', async (_who, staffRole, privileges) => {
    draw([gym({ staffRole, privileges })]);
    expect(await screen.findByText(NOT_ALLOWED)).toBeTruthy();
    expect(railLinks()).not.toContain('Memberships');
    expect(within(screen.getByTestId('console-tabbar')).queryByText('Memberships')).toBeNull();
    // Neither the price list nor the names from the member list.
    await new Promise((r) => setTimeout(r, 20));
    expect(orgService.getMembershipTypes).not.toHaveBeenCalled();
    expect(orgService.getMembershipWords).not.toHaveBeenCalled();
    expect(orgService.previewMembershipLink).not.toHaveBeenCalled();
    expect(screen.queryByText('Gold Monthly')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a membership type' })).toBeNull();
  });

  it('an address that is not one of their gyms is said, and nothing is read', async () => {
    draw([gym()], '/console/somebody-elses/memberships');
    expect(await screen.findByText("We couldn't find an organisation you run at this address.")).toBeTruthy();
    expect(orgService.getMembershipTypes).not.toHaveBeenCalled();
    expect(orgService.getMembershipWords).not.toHaveBeenCalled();
  });
});

describe('discounts for memberships (18b-ii-b)', () => {
  const reach = { forProducts: false, allProducts: true, productIds: [], forMemberships: true, allMembershipTypes: true, membershipTypeIds: [] };
  const base = { code: null, kind: 'percent', percentBp: 2000, amountMinor: null, currency: null, startsOn: null, endsOn: null, maxUses: null, uses: 0, archivedAt: null, updatedAt: '2026-10-14T10:00:00.000Z' };
  const FIRST = { ...base, ...reach, id: 'd-first', name: 'First month', code: 'FIRST20', membershipPayments: 'first' };
  const WATER = { ...base, ...reach, id: 'd-water', name: 'Water deal', forProducts: true, forMemberships: false, membershipPayments: null };
  const sellPage = (discounts) => ({
    currency: 'USD',
    today: '2026-10-14',
    tax: { included: false, rates: [] },
    products: [],
    archived: [],
    archivedTotal: 0,
    discounts,
    archivedDiscounts: [],
    archivedDiscountsTotal: 0,
    membershipTypes: [{ id: type().id, name: 'Gold Monthly', taxRateIds: [] }],
    canSell: true,
    canManage: true,
    sales: [],
    salesNotShown: 0,
    payments: [],
    paymentsNotShown: 0,
    totals: { count: 0, payments: 0, totalMinor: 0, taxMinor: 0, cash: 0, card_at_desk: 0, bank_transfer: 0, link: 0, company: 0, refundedMinor: 0, discountMinor: 0, otherCurrency: 0 },
  });

  it('are made and listed beside the price list: only the ones for memberships, and a new one starts on memberships', async () => {
    register.get.mockResolvedValue(sellPage([FIRST, WATER]));
    draw([gym()]);
    fireEvent.click(await screen.findByRole('tab', { name: 'Discounts' }));
    const box = await screen.findByRole('region', { name: 'Discounts' });
    const rows = await within(box).findAllByTestId('discount-row');
    expect(rows.map((r) => r.textContent)).toEqual(['First monthActive20% off · Promo code FIRST20 · All memberships, first payment only · Not used yetEditArchive']);
    fireEvent.click(within(box).getByRole('button', { name: 'Add a discount' }));
    const form = within(screen.getByRole('form', { name: 'Add a discount' }));
    expect(form.getByRole('checkbox', { name: 'Products' }).checked).toBe(false);
    expect(form.getByRole('checkbox', { name: 'Memberships' }).checked).toBe(true);
    fireEvent.change(form.getByLabelText('Discount name'), { target: { value: 'Founders' } });
    fireEvent.change(form.getByRole('textbox', { name: 'Percentage off' }), { target: { value: '10' } });
    fireEvent.click(form.getByLabelText('Every payment'));
    const founders = { ...FIRST, id: 'd-founders', name: 'Founders', code: null, percentBp: 1000, membershipPayments: 'every' };
    register.addDiscount.mockResolvedValue(sellPage([FIRST, founders, WATER]));
    fireEvent.click(screen.getByRole('button', { name: 'Add discount' }));
    await waitFor(() => expect(register.addDiscount).toHaveBeenCalledTimes(1));
    expect(register.addDiscount.mock.calls[0][1]).toMatchObject({ name: 'Founders', percentBp: 1000, forProducts: false, forMemberships: true, allMembershipTypes: true, membershipPayments: 'every' });
    expect(await within(box).findByText("Founders added. Staff can now choose it when they add a membership on a member's page.")).toBeTruthy();
    expect(within(box).getAllByTestId('discount-row')).toHaveLength(2);
  });

  it('a gym with none is told so in its own words', async () => {
    register.get.mockResolvedValue(sellPage([WATER]));
    draw([gym()]);
    fireEvent.click(await screen.findByRole('tab', { name: 'Discounts' }));
    const box = await screen.findByRole('region', { name: 'Discounts' });
    expect(await within(box).findByText('No discounts for memberships yet. Add one to take a percentage or a fixed amount off a membership, with a promo code if you want one.')).toBeTruthy();
  });
});

describe('tax on memberships (18b-iii)', () => {
  const GST = { id: '44444444-4444-4444-8444-000000000001', name: 'GST', pcm: 18000 };
  const VAT = { id: '44444444-4444-4444-8444-000000000002', name: 'VAT', pcm: 20000 };
  const rateRow = (r, over = {}) => ({ ...r, products: 0, membershipTypes: 1, memberships: 0, ...over });
  const sellPage = (rates) => ({
    currency: 'USD',
    today: '2026-10-14',
    tax: { included: false, rates },
    products: [],
    archived: [],
    archivedTotal: 0,
    discounts: [],
    archivedDiscounts: [],
    archivedDiscountsTotal: 0,
    membershipTypes: [{ id: type().id, name: 'Gold Monthly', taxRateIds: [] }],
    canSell: true,
    canManage: true,
    sales: [],
    salesNotShown: 0,
    payments: [],
    paymentsNotShown: 0,
    totals: { count: 0, payments: 0, totalMinor: 0, taxMinor: 0, cash: 0, card_at_desk: 0, bank_transfer: 0, link: 0, company: 0, refundedMinor: 0, discountMinor: 0, otherCurrency: 0 },
  });

  it('a taxed type says its tax on its row, and the Tax box is under the price list with the gym’s rates', async () => {
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type({ taxRateIds: [GST.id] })], taxRates: [GST], taxIncluded: false }) });
    register.get.mockResolvedValue(sellPage([rateRow(GST, { membershipTypes: 1, memberships: 12 })]));
    draw([gym()]);
    expect(await screen.findByText('Plus GST 18% on each payment')).toBeTruthy();
    fireEvent.click(await screen.findByRole('tab', { name: 'Tax' }));
    const box = await screen.findByRole('region', { name: 'Tax' });
    expect(within(box).getAllByTestId('tax-rate-row').map((r) => r.textContent)).toEqual([expect.stringContaining("GST 18%Charged on 1 membership type and 12 members' memberships.")]);
  });

  it('a rate added in the Tax box opens what charges it: Gold Monthly ticked and saved is charged, and its row says so (Kd’s click-through)', async () => {
    register.get.mockResolvedValue(sellPage([]));
    register.addTaxRate.mockResolvedValue(sellPage([rateRow(GST, { membershipTypes: 0 })]));
    register.chargeTaxRate.mockResolvedValue({ ...sellPage([rateRow(GST)]), membershipTypes: [{ id: type().id, name: 'Gold Monthly', taxRateIds: [GST.id] }] });
    draw([gym()]);
    fireEvent.click(await screen.findByRole('tab', { name: 'Tax' }));
    const box = await screen.findByRole('region', { name: 'Tax' });
    fireEvent.click(within(box).getByRole('button', { name: 'Add a tax rate' }));
    const form = within(within(box).getByRole('form', { name: 'Add a tax rate' }));
    fireEvent.change(form.getByLabelText('Tax name'), { target: { value: 'GST' } });
    fireEvent.change(form.getByLabelText('Rate (%)'), { target: { value: '18' } });
    // The price list is read again once the rate is charged.
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type({ taxRateIds: [GST.id] })], taxRates: [GST], taxIncluded: false }) });
    // Read again after the add, the Sell page has the new rate, as the server answers.
    register.get.mockResolvedValue(sellPage([rateRow(GST, { membershipTypes: 0 })]));
    fireEvent.click(form.getByRole('button', { name: 'Add tax rate' }));
    expect(await within(box).findByText('GST 18% added. Now tick what charges it.')).toBeTruthy();
    const choose = within(within(box).getByRole('group', { name: 'What charges GST 18%' }));
    expect(choose.getByText('Which memberships charge GST 18%?')).toBeTruthy();
    expect(choose.getByText('Members who already hold a membership keep the tax it was sold with. New memberships charge what you tick here.')).toBeTruthy();
    fireEvent.click(choose.getByRole('checkbox', { name: 'Gold Monthly' }));
    fireEvent.click(choose.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(register.chargeTaxRate).toHaveBeenCalledWith(IRON, GST.id, { use: 'memberships', ids: [type().id] }));
    expect(await screen.findByText('GST 18% is now charged on Gold Monthly.')).toBeTruthy();
    expect(await screen.findByText('Plus GST 18% on each payment')).toBeTruthy();
  });

  it('the Tax box and a type’s own Add a tax rate suggest the gym country’s tax, and no rate (18b-iv)', async () => {
    for (const [country, name] of [['JP', 'Consumption tax'], ['CA', 'GST'], ['IE', 'VAT']]) {
      cleanup();
      resetConsoleOrgs();
      orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type({ taxRateIds: [] })], taxRates: [], taxIncluded: country !== 'CA' }) });
      register.get.mockResolvedValue(sellPage([]));
      draw([gym({ country })]);
      fireEvent.click(await screen.findByRole('tab', { name: 'Tax' }));
      const box = await screen.findByRole('region', { name: 'Tax' });
      fireEvent.click(await within(box).findByRole('button', { name: 'Add a tax rate' }));
      const form = within(within(box).getByRole('form', { name: 'Add a tax rate' }));
      expect(form.getByLabelText('Tax name').getAttribute('placeholder')).toBe(name);
      expect(form.getByLabelText('Rate (%)').getAttribute('placeholder')).toBeNull();
      fireEvent.click(screen.getByRole('tab', { name: 'Price list 1' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
      const typeForm = within(screen.getByRole('form', { name: 'Edit membership type' }));
      fireEvent.click(typeForm.getByRole('button', { name: 'Add a tax rate' }));
      const inline = within(typeForm.getByRole('group', { name: 'Add a tax rate' }));
      expect(inline.getByLabelText('Tax name').getAttribute('placeholder')).toBe(name);
    }
  });

  it('where the gym’s prices hold the tax, the row says the price includes it', async () => {
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type({ taxRateIds: [VAT.id] })], taxRates: [VAT], taxIncluded: true }) });
    draw([gym()]);
    expect(await screen.findByText('Includes VAT 20%')).toBeTruthy();
  });

  it('the type form ticks its taxes, a rate added from inside it is ticked there at once after the others, and refuses more than 30% together, and the save sends what is ticked', async () => {
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type({ taxRateIds: [] })], taxRates: [GST], taxIncluded: false }) });
    register.addTaxRate.mockResolvedValue(sellPage([rateRow(GST), rateRow(VAT, { membershipTypes: 0 })]));
    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [type({ taxRateIds: [VAT.id] })], taxRates: [GST, VAT], taxIncluded: false }) });
    draw([gym()]);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    const form = within(screen.getByRole('form', { name: 'Edit membership type' }));
    const tax = within(form.getByRole('group', { name: 'Tax' }));
    expect(tax.getAllByRole('checkbox').map((box) => [box.parentElement?.textContent, box.checked])).toEqual([['GST 18%', false]]);
    expect(form.getByText('Members who already hold it keep the taxes they were sold with.')).toBeTruthy();
    fireEvent.click(tax.getByRole('checkbox', { name: 'GST 18%' }));
    fireEvent.click(form.getByRole('button', { name: 'Add a tax rate' }));
    const rate = within(form.getByRole('group', { name: 'Add a tax rate' }));
    fireEvent.change(rate.getByLabelText('Tax name'), { target: { value: 'VAT' } });
    fireEvent.change(rate.getByLabelText('Rate (%)'), { target: { value: '20' } });
    fireEvent.click(rate.getByRole('button', { name: 'Add tax rate' }));
    await waitFor(() => expect(register.addTaxRate).toHaveBeenCalledWith(IRON, { name: 'VAT', pcm: 20000 }));
    await waitFor(() => expect(within(form.getByRole('group', { name: 'Tax' })).getByRole('checkbox', { name: 'VAT 20%' }).checked).toBe(true));
    // GST 18% and VAT 20% are 38%: said under Tax on the press, and nothing is sent.
    fireEvent.click(form.getByRole('button', { name: 'Save changes' }));
    expect(await form.findByText("These taxes come to 38% together. A membership's taxes can come to 30% at most. Untick one.")).toBeTruthy();
    expect(orgService.updateMembershipType).not.toHaveBeenCalled();
    // GST unticked, VAT alone is sent.
    fireEvent.click(within(form.getByRole('group', { name: 'Tax' })).getByRole('checkbox', { name: 'GST 18%' }));
    // Adding the rate saved nothing of the type.
    expect(orgService.updateMembershipType).not.toHaveBeenCalled();
    fireEvent.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][2]).toMatchObject({ name: 'Gold Monthly', priceMinor: 4999, taxRateIds: [VAT.id] });
    expect(await screen.findByText('Plus VAT 20% on each payment')).toBeTruthy();
  });

  it('a taxed price too high to bill is said under the price, and nothing is sent', async () => {
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type({ taxRateIds: [GST.id] })], taxRates: [GST], taxIncluded: false }) });
    draw([gym()]);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    const form = within(screen.getByRole('form', { name: 'Edit membership type' }));
    fireEvent.change(form.getByLabelText('Price (USD)'), { target: { value: '800000' } });
    fireEvent.click(form.getByRole('button', { name: 'Save changes' }));
    expect(await form.findByText('A price with tax can be at most $769,230.76. Lower the price, or untick the taxes.')).toBeTruthy();
    expect(orgService.updateMembershipType).not.toHaveBeenCalled();
  });
});

describe('staff who may', () => {
  it.each([
    ['the owner', 'owner', [...ROLE_PRIVILEGES.owner]],
    ['a manager on the usual ticks', 'manager', [...ROLE_PRIVILEGES.manager]],
    ['a trainer the owner gave the tick', 'trainer', [...ROLE_PRIVILEGES.trainer, 'memberships.manage']],
  ])('%s: Memberships is in the menu under Money, and the page opens with the price list already open', async (_who, staffRole, privileges) => {
    draw([gym({ staffRole, privileges })]);
    expect(await screen.findByRole('heading', { level: 1, name: 'Memberships' })).toBeTruthy();
    // The menu's five groups (spec Part 3 §17.10 rule 7): what the gym sells is Money.
    const money = within(screen.getByTestId('console-rail')).getByRole('group', { name: 'Money' });
    expect(within(money).getByRole('link', { name: 'Memberships' }).getAttribute('href')).toBe('/console/iron-house/memberships');
    // Nothing to press first: the list, its price and the main button are there.
    expect(await screen.findByText('Gold Monthly')).toBeTruthy();
    expect(screen.getByText('$49.99 every month')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a membership type' }).disabled).toBe(false);
    expect(orgService.getMembershipTypes).toHaveBeenCalledWith(IRON);
  });

  it('three tabs (V4b-i): the price list open with its count and Billing rules under it; Discounts and Tax one press away, nothing lost between them', async () => {
    register.get.mockResolvedValue({
      currency: 'USD', today: '2026-10-14', tax: { included: false, rates: [] }, products: [], archived: [], archivedTotal: 0,
      discounts: [], archivedDiscounts: [], archivedDiscountsTotal: 0, membershipTypes: [{ id: type().id, name: 'Gold Monthly', taxRateIds: [] }],
      canSell: true, canManage: true, sales: [], salesNotShown: 0, payments: [], paymentsNotShown: 0,
      totals: { count: 0, payments: 0, totalMinor: 0, taxMinor: 0, cash: 0, card_at_desk: 0, bank_transfer: 0, link: 0, company: 0, refundedMinor: 0, discountMinor: 0, otherCurrency: 0 },
    });
    orgService.getBillSettings.mockResolvedValue({ data: { overdueAfterDays: 0, billDay: null, freezeFeeMinor: 0, currency: 'USD', canChange: true } });
    draw([gym()]);
    const tabs = within(await screen.findByRole('tablist', { name: 'Memberships' }));
    expect(tabs.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Price list 1', 'Discounts', 'Tax']);
    expect(tabs.getByRole('tab', { name: 'Price list 1' }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByRole('heading', { name: 'Billing rules' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Bills' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Discounts' })).toBeNull();

    fireEvent.click(tabs.getByRole('tab', { name: 'Discounts' }));
    expect(await screen.findByRole('region', { name: 'Discounts' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Billing rules' })).toBeNull();
    // Something typed in Discounts is still there after a look at Tax.
    fireEvent.click(screen.getByRole('button', { name: 'Add a discount' }));
    fireEvent.change(await screen.findByLabelText('Discount name'), { target: { value: 'Spring' } });
    fireEvent.click(tabs.getByRole('tab', { name: 'Tax' }));
    expect(await screen.findByRole('region', { name: 'Tax' })).toBeTruthy();
    fireEvent.click(tabs.getByRole('tab', { name: 'Discounts' }));
    expect(screen.getByLabelText('Discount name').value).toBe('Spring');
  });

  it.each([
    ['#tax', 'Tax'],
    ['#discounts', 'Discounts'],
    ['#bills', 'Price list 1'],
  ])('an address ending %s (Search, Payments overview) opens the %s tab', async (hash, tab) => {
    draw([gym()], `/console/iron-house/memberships${hash}`);
    expect((await screen.findByRole('tab', { name: tab })).getAttribute('aria-selected')).toBe('true');
  });

  it('a link to a tab pressed while the page is open opens that tab again, even after another tab was pressed', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [gym()] } });
    render(
      <MemoryRouter initialEntries={['/console/iron-house/memberships#tax']}>
        <Link to="/console/iron-house/memberships#discounts">to discounts</Link>
        <Link to="/console/iron-house/memberships#tax">to tax</Link>
        <Routes>
          <Route path="/console/:orgSlug/memberships" element={<ConsoleLayout><Memberships /></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    const selected = () => screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')?.textContent;
    await screen.findByRole('tablist', { name: 'Memberships' });
    expect(selected()).toBe('Tax');
    fireEvent.click(screen.getByText('to discounts'));
    await waitFor(() => expect(selected()).toBe('Discounts'));
    // Pressed away by hand, then the same link to Tax again: Tax.
    fireEvent.click(screen.getByRole('tab', { name: 'Price list 1' }));
    fireEvent.click(screen.getByText('to tax'));
    await waitFor(() => expect(selected()).toBe('Tax'));
  });

  it('Add a membership type pressed on the Discounts tab opens on the price list, where the new type and what was said will be', async () => {
    draw([gym()]);
    fireEvent.click(await screen.findByRole('tab', { name: 'Discounts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a membership type' }));
    expect(await screen.findByRole('form', { name: 'Add a membership type' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect((await screen.findByRole('tab', { name: 'Price list 1' })).getAttribute('aria-selected')).toBe('true');
  });

  it('on a phone the page is under More, never a fifth tab', async () => {
    draw([gym()]);
    await screen.findByText('Gold Monthly');
    expect(within(screen.getByTestId('console-tabbar')).queryByText('Memberships')).toBeNull();
    // More is lit while the page is open, as for every page reached from it.
    const more = within(screen.getByTestId('console-tabbar')).getByText('More').closest('a');
    expect(more.className).toContain('c-tab-on');
    // Members is not, though its address is the start of this one: on the phone or the computer.
    expect(within(screen.getByTestId('console-tabbar')).getByText('Members').closest('a').className).not.toContain('c-tab-on');
    const rail = within(screen.getByTestId('console-rail'));
    expect(rail.getByText('Members').closest('a').className).not.toContain('c-nav-on');
    expect(rail.getByText('Memberships').closest('a').className).toContain('c-nav-on');
  });

  it('an address that names one membership and a name from the list opens that box, once, and is tidied', async () => {
    // What a button on Members or on the import's last screen leads to (`membershipBoxTo`).
    const Where = () => {
      const at = useLocation();
      return <span data-testid="where">{`${at.pathname}${at.search}`}</span>;
    };
    orgService.getMine.mockResolvedValue({ data: { orgs: [gym()] } });
    orgService.previewMembershipLink.mockResolvedValue({
      data: {
        today: '2026-10-11',
        word: '3 Month Plan',
        type: { id: type().id, name: 'Gold Monthly', kind: 'recurring', priceMinor: 4999, currency: 'USD', termCount: 1, termUnit: 'month', packClasses: null, packDays: null },
        ownName: false,
        digest: 'a'.repeat(64),
        counts: { settled: 1, due: 0, ask: 0, has: 0, full: 0, ended: 0, day: 0, again: 0, past: 0 },
        people: [],
      },
    });
    render(
      <MemoryRouter initialEntries={[`/console/iron-house/memberships?give=${type().id}&name=3%20Month%20Plan`]}>
        <Where />
        <Routes>
          <Route path="/console/:orgSlug/memberships" element={<ConsoleLayout><Memberships /></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(orgService.previewMembershipLink).toHaveBeenCalledWith(IRON, { word: '3 Month Plan', typeId: type().id }));
    expect(await screen.findByRole('dialog', { name: 'Give Gold Monthly to the people with “3 Month Plan” on your member list?' })).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/console/iron-house/memberships'));
    expect(orgService.previewMembershipLink).toHaveBeenCalledTimes(1);
  });

  it('a gym with no live plan still sees its list, is told why nothing can be changed, and its buttons are off', async () => {
    draw([gym({ consoleReadOnly: true })]);
    expect(await screen.findByText('Gold Monthly')).toBeTruthy();
    expect(screen.getByText(readOnlyNote('gym'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a membership type' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Edit Gold Monthly' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Archive Gold Monthly' }).disabled).toBe(true);
  });

  it('a gym with no country: the owner gets a button to the country box in Settings, and somebody who cannot change the details is told to ask', async () => {
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ currency: null }) });
    draw([gym({ staffRole: 'owner', privileges: [...ROLE_PRIVILEGES.owner] })]);
    expect(await screen.findByText("Set your country in Gym details before adding a membership type. Prices are in your country's own money.")).toBeTruthy();
    // Settings with Gym details open, at the country box (23d): not Settings with every box closed.
    expect(screen.getByRole('link', { name: 'Set your country' }).getAttribute('href')).toBe('/console/iron-house/settings#country');
    cleanup();
    resetConsoleOrgs();
    draw([gym()]);
    expect(await screen.findByText(/Ask the owner to set it in Gym details./)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Set your country' })).toBeNull();
    // A studio's section has the studio's name, as Settings writes it.
    cleanup();
    resetConsoleOrgs();
    draw([gym({ orgType: 'studio' })]);
    expect(await screen.findByText(/Ask the owner to set it in Studio details./)).toBeTruthy();
  });

  it('an address that names one membership to change (Your website’s Change) opens its page, once; Cancel and one Back leave, and nothing opens it again', async () => {
    function Browser() {
      const navigate = useNavigate();
      const at = useLocation();
      return (
        <>
          <button type="button" onClick={() => navigate(-1)}>
            browser back
          </button>
          <span data-testid="at">{at.search}</span>
          <span data-testid="path">{at.pathname}</span>
        </>
      );
    }
    const drawAt = (at) => {
      orgService.getMine.mockResolvedValue({ data: { orgs: [gym()] } });
      render(
        <MemoryRouter initialEntries={['/console/iron-house/page', at]} initialIndex={1}>
          <Browser />
          <Routes>
            <Route path="/console/:orgSlug/memberships" element={<ConsoleLayout><Memberships /></ConsoleLayout>} />
          </Routes>
        </MemoryRouter>,
      );
    };
    drawAt(`/console/iron-house/memberships?change=${type().id}`);
    expect(await screen.findByLabelText('Price (USD)')).toBeTruthy();
    expect(screen.getByLabelText('Price (USD)').value).toBe('49.99');
    await waitFor(() => expect(screen.getByTestId('at').textContent).toBe('?page=membership-type'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByTestId('at').textContent).toBe(''));
    expect(screen.queryByRole('form')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'browser back' }));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/console/iron-house/page'));
    cleanup();

    // One that has gone is said, and the address tidied.
    drawAt('/console/iron-house/memberships?change=33333333-3333-4333-8333-999999999999');
    expect(await screen.findByText('That membership is not on this page now.')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('at').textContent).toBe(''));
    expect(screen.queryByRole('form')).toBeNull();
  });

  it("a membership type's page is an entry of its own: the browser's Back closes it as Cancel does; after Cancel or Save one Back leaves; a reload leaves no mark", async () => {
    function Browser() {
      const navigate = useNavigate();
      const at = useLocation();
      return (
        <>
          <button type="button" onClick={() => navigate(-1)}>
            browser back
          </button>
          <span data-testid="at">{at.search}</span>
          <span data-testid="path">{at.pathname}</span>
        </>
      );
    }
    const drawAt = (at) => {
      orgService.getMine.mockResolvedValue({ data: { orgs: [gym()] } });
      render(
        <MemoryRouter initialEntries={['/console/iron-house/overview', at]} initialIndex={1}>
          <Browser />
          <Routes>
            <Route path="/console/:orgSlug/memberships" element={<ConsoleLayout><Memberships /></ConsoleLayout>} />
          </Routes>
        </MemoryRouter>,
      );
    };
    drawAt('/console/iron-house/memberships');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    expect(screen.getByTestId('at').textContent).toBe('?page=membership-type');
    fireEvent.change(screen.getByLabelText('Price (USD)'), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'browser back' }));
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull());
    expect(screen.getByTestId('at').textContent).toBe('');
    expect(screen.getByRole('button', { name: 'Edit Gold Monthly' })).toBeTruthy();
    expect(orgService.updateMembershipType).not.toHaveBeenCalled();

    // Cancel steps back off the page's entry: the keys back on Edit, and ONE more Back leaves Memberships.
    fireEvent.click(screen.getByRole('button', { name: 'Edit Gold Monthly' }));
    expect(screen.getByTestId('at').textContent).toBe('?page=membership-type');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByTestId('at').textContent).toBe(''));
    expect(screen.queryByRole('form')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit Gold Monthly' })));
    fireEvent.click(screen.getByRole('button', { name: 'browser back' }));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/console/iron-house/overview'));
    cleanup();

    // Save does the same, and what it did is said in the row.
    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [type({ priceMinor: 6000 })] }) });
    drawAt('/console/iron-house/memberships');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    fireEvent.change(screen.getByLabelText('Price (USD)'), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('at').textContent).toBe(''));
    fireEvent.click(screen.getByRole('button', { name: 'browser back' }));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/console/iron-house/overview'));
    cleanup();

    // Reloaded on the page's address: the price list, the address tidied.
    drawAt('/console/iron-house/memberships?page=membership-type');
    expect(await screen.findByRole('button', { name: 'Edit Gold Monthly' })).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('at').textContent).toBe(''));
    expect(screen.queryByRole('form')).toBeNull();
  });

  it("moving to another gym throws away what was typed for the first, and reads the second gym's own list", async () => {
    orgService.getMembershipTypes.mockImplementation((gymId) =>
      Promise.resolve({ data: listOf({ types: [type({ name: gymId === IRON ? 'Gold Monthly' : 'Harbour Pass' })] }) }),
    );
    draw([gym(), gym({ id: HARBOUR, slug: 'harbour', name: 'Harbour Gym' })]);
    await screen.findByText('Gold Monthly');
    fireEvent.click(screen.getByRole('button', { name: 'Add a membership type' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Typed for Iron House' } });

    fireEvent.click(screen.getByText('to harbour'));
    expect(await screen.findByText('Harbour Pass')).toBeTruthy();
    expect(screen.queryByText('Gold Monthly')).toBeNull();
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByDisplayValue('Typed for Iron House')).toBeNull();
    await waitFor(() => expect(orgService.getMembershipTypes).toHaveBeenCalledWith(HARBOUR));
    expect(orgService.createMembershipType).not.toHaveBeenCalled();
  });
});
