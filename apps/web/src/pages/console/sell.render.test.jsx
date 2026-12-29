// THE SELL PAGE, drawn (ROADMAP 18b-i; spec Part 3 §14.3). Only the network is mocked:
// what staff see is read off the real page.
//
// The worst thing the screen could do: send one sale twice, send a total the person was
// not shown, or offer a sale to somebody the server would refuse.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { linesOf, pickLine, pickWay, pickedWay, wayWords } from '../../test-pickers';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MEMBER_PAYMENT_METHOD_WORDS, TAX_DETAILS_WORDS } from '@app/shared';

const svc = {
  get: vi.fn(),
  findPeople: vi.fn(),
  sell: vi.fn(),
  voidSale: vi.fn(),
  refundSale: vi.fn(),
  voidSaleRefund: vi.fn(),
  getCardRefund: vi.fn(),
  refundToCard: vi.fn(),
  saveTaxMode: vi.fn(),
  addTaxRate: vi.fn(),
  changeTaxRate: vi.fn(),
  removeTaxRate: vi.fn(),
  chargeTaxRate: vi.fn(),
  addProduct: vi.fn(),
  changeProduct: vi.fn(),
  archiveProduct: vi.fn(),
  restoreProduct: vi.fn(),
  purchases: vi.fn(),
  receipt: vi.fn(),
  friendGift: vi.fn(),
};
const orgApi = {
  getMine: vi.fn(),
  getMemberList: vi.fn(),
  getMembershipTypes: vi.fn(),
  giveHeldMembership: vi.fn(),
  getTerminalSales: vi.fn(),
  startTerminalSale: vi.fn(),
  checkTerminalSale: vi.fn(),
  cancelTerminalSale: vi.fn(),
  updateOrg: vi.fn(),
};
vi.mock('../../api/registerApi', () => ({ registerService: svc }));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: orgApi };
});
vi.mock('./MemberListPerson', () => ({
  default: ({ entryId, addMembership, onClose }) => (
    <div role="dialog" aria-label={`person ${entryId}`} data-add-membership={addMembership ? 'yes' : 'no'}>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}));

const Sell = (await import('./Sell')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['members.read', 'members.confirm', 'billing.members', 'memberships.manage', 'org.manage'],
  timezone: 'America/Chicago',
  clockFormat: '12h',
  orgType: 'gym',
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
};
const SELLER = { ...ORG, staffRole: 'trainer', privileges: ['members.read', 'billing.members'] };
const PRICER = { ...ORG, staffRole: 'trainer', privileges: ['members.read', 'memberships.manage'] };
const TRAINER = { ...ORG, staffRole: 'trainer', privileges: ['members.read', 'members.confirm'] };

const RATE = { id: 'r1', name: 'Sales tax', pcm: 8250, products: 2, membershipTypes: 0, memberships: 0 };
const NO_TAX = { included: false, rates: [] };
const product = (over = {}) => ({ id: 'p-water', name: 'Water', priceMinor: 199, currency: 'USD', taxRateIds: ['r1'], stock: 8, archivedAt: null, updatedAt: '2026-10-12T10:00:00.000Z', ...over });
const TOWEL = product({ id: 'p-towel', name: 'Towel', priceMinor: 500, stock: null });
const sale = (over = {}) => ({
  id: 's1',
  itemName: 'Water',
  quantity: 2,
  unitPriceMinor: 199,
  netMinor: 398,
  taxMinor: 33,
  totalMinor: 431,
  taxes: [{ name: 'Sales tax', pcm: 8250, minor: 33 }],
  taxIncluded: false,
  discountName: null,
  discountMinor: 0,
  currency: 'USD',
  method: 'cash',
  soldOn: '2026-10-12',
  soldAt: '2026-10-12T14:05:00.000Z',
  by: 'Sam Desk',
  person: null,
  undone: false,
  voided: null,
  canUndo: true,
  receiptNumber: 40 + Number(String(over.id ?? 's1').replace(/\D/g, '') || '0'),
  ...over,
});
const totals = (over = {}) => ({ count: 0, payments: 0, totalMinor: 0, taxMinor: 0, cash: 0, card_at_desk: 0, bank_transfer: 0, link: 0, company: 0, refundedMinor: 0, discountMinor: 0, otherCurrency: 0, ...over });
const page = (over = {}) => ({
  currency: 'USD',
  today: '2026-10-12',
  tax: { included: false, rates: [RATE] },
  products: [TOWEL, product()],
  archived: [],
  archivedTotal: 0,
  discounts: [],
  archivedDiscounts: [],
  archivedDiscountsTotal: 0,
  membershipTypes: [],
  canSell: true,
  canManage: true,
  sales: [],
  salesNotShown: 0,
  payments: [],
  paymentsNotShown: 0,
  totals: totals(),
  ...over,
});
const withSale = (s = sale()) => page({ sales: [s], totals: totals({ count: 1, totalMinor: s.totalMinor, taxMinor: s.taxMinor, cash: s.totalMinor }) });
const MAYA = { entryId: 'e-maya', name: 'Maya Patel', email: null, memberNumber: '1042', past: false };
const MONTH = { id: 't-month', name: '1 Month', kind: 'one_time', priceMinor: 4999, currency: 'USD', termCount: 1, termUnit: 'month', packClasses: null, packDays: null };
const refusal = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } });

const open = (org = ORG, state = undefined, hash = '') => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [org], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={[{ pathname: '/console/iron-house/sell', state, hash }]}>
      <Routes>
        <Route path="/console/:orgSlug/sell" element={<Sell />} />
        <Route path="/console/:orgSlug/members" element={<p>The Members page</p>} />
        <Route path="/console/:orgSlug/memberships" element={<p>The Memberships page</p>} />
        <Route path="/console/:orgSlug/settings" element={<p>The Settings page</p>} />
      </Routes>
    </MemoryRouter>,
  );
};
/** Opens one of Sell's tabs (V4a-i) where it is not open already: every tab stays drawn, the others hidden. */
const showTab = (name) => {
  const tab = screen.queryByRole('tab', { name: new RegExp(`^${name}`) });
  if (tab !== null && tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab);
};
const newSale = () => {
  showTab('Register');
  return screen.getByRole('region', { name: 'New sale' });
};
const today = () => {
  showTab('Register');
  return screen.getByRole('region', { name: "Today's takings" });
};
const products = () => {
  showTab('Products');
  return screen.getByRole('region', { name: 'Products' });
};
const taxBox = () => {
  showTab('Tax');
  return screen.getByRole('region', { name: 'Taxes' });
};
/** The till's products, pressed to add one to the sale. */
const tiles = () => {
  showTab('Register');
  return within(screen.getByRole('list', { name: 'Products to add' })).getAllByRole('button');
};
const tile = (id) => tiles().find((b) => b.dataset.product === id);
const pickBox = () => {
  showTab('Register');
  return screen.getByRole('region', { name: 'Pick a product' });
};
/** The payment methods, each pressed to choose it (33a). */
const ways = () => within(within(newSale()).getByRole('radiogroup', { name: 'Payment method' })).getAllByRole('radio');
const wayNames = () => ways().map((r) => r.closest('label').textContent);
const chosenWay = () => ways().find((r) => r.checked)?.value;
const pick = (label, value) => {
  if (label === 'Add a product') return fireEvent.click(tile(value));
  if (label === 'Payment method') return fireEvent.click(ways().find((r) => r.value === value));
  return fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
/** The Revenue card's total and what it came from (V4a-ii). */
const taken = () => {
  const card = screen.getByTestId('revenue-card');
  return [within(card).queryByTestId('revenue-total')?.textContent, within(card).queryByTestId('revenue-from')?.textContent].filter(Boolean).join(' ');
};
/** The box open in the middle of the screen, the newest one (V4a-ii: Void, Refund, the receipt). */
const middle = () => {
  const open = [...document.querySelectorAll('.c-ask')];
  if (open.length === 0) throw new Error('No box is open in the middle.');
  return open[open.length - 1];
};
const takeButton = () => within(newSale()).getByRole('button', { name: /^Take payment/ });
/** A sale's ⋯, then Void sale in its list. */
const openVoid = (row) => {
  fireEvent.click(within(row).getByRole('button', { name: 'More for the sale of 2 × Water' }));
  fireEvent.click(within(row).getByRole('menuitem', { name: /^Void sale/ }));
};

beforeEach(() => {
  resetConsoleOrgs();
  svc.get.mockResolvedValue(page());
  svc.findPeople.mockResolvedValue([MAYA]);
  svc.friendGift.mockResolvedValue({ friendGift: null });
  svc.sell.mockResolvedValue({ saleId: 's1', receiptNumber: 41, register: withSale() });
  orgApi.getMemberList.mockResolvedValue({ data: { list: null } });
  orgApi.getMembershipTypes.mockResolvedValue({ data: { types: [MONTH] } });
  // A gym with no Square unless a test says: the sale goes by hand.
  orgApi.getTerminalSales.mockResolvedValue({ data: { square: 'not_offered', isOwner: true, terminals: [], pairTerminal: false, waiting: [] } });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('the till (V4a-i)', () => {
  it('the worst thing first: one press of a tile adds one, and Take payment sends exactly the sale on screen, for the member picked and never one of a near name', async () => {
    svc.findPeople.mockResolvedValue([{ entryId: 'e-patil', name: 'Maya Patil', email: null, memberNumber: '1043', past: false }, MAYA]);
    open();
    await screen.findByRole('region', { name: 'New sale' });
    expect(within(newSale()).getByText('Nothing in this sale yet. Press a product to add it.')).toBeTruthy();
    // Who is buying comes first, so a long sale never pushes it down (Kd's click-through), and nothing scrolls inside the box, so there is no More below.
    expect(within(newSale()).getByText('Who is buying?').compareDocumentPosition(within(newSale()).getByText('Nothing in this sale yet. Press a product to add it.')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(newSale()).queryByRole('button', { name: 'More below' })).toBeNull();
    pick('Add a product', 'p-water');
    expect(screen.getByLabelText('How many').value).toBe('1');
    expect(tile('p-water').getAttribute('aria-label')).toBe('Add Water · $1.99 · 8 left · plus tax, 1 in sale');
    pick('Add a product', 'p-water');
    expect(screen.getByLabelText('How many').value).toBe('2');
    expect(tile('p-water').textContent).toBe('Water$1.99 · 8 left · plus tax2 in sale');
    pick('Add a product', 'p-towel');
    expect(within(newSale()).getAllByTestId('basket-line')).toHaveLength(2);

    fireEvent.click(screen.getByLabelText(/^A member/));
    fireEvent.change(within(newSale()).getByLabelText('Find them by name or member number'), { target: { value: 'maya' } });
    fireEvent.click(await within(newSale()).findByRole('button', { name: 'Maya Patel · No. 1042' }));
    expect(within(newSale()).getByTestId('sell-person').textContent).toBe('Maya Patel · No. 1042');
    // The total at the foot is what is sent, and the button says it.
    const total = within(within(newSale()).getByTestId('sale-summary')).getByText('Total').nextSibling.textContent;
    expect(takeButton().textContent).toBe(`Take payment · ${total} · Cash`);
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    const body = svc.sell.mock.calls[0][1];
    expect(body.entryId).toBe('e-maya');
    expect(body.lines.map((l) => [l.productId, l.quantity])).toEqual([
      ['p-water', 2],
      ['p-towel', 1],
    ]);
    expect(`$${(body.totalMinor / 100).toFixed(2)}`).toBe(total);
    expect(body.totalMinor).toBe(body.lines.reduce((n, l) => n + l.totalMinor, 0));
  });

  it('a full sale takes one more of a product already in it, and no product that is not', async () => {
    const many = Array.from({ length: 21 }, (_, i) => product({ id: `p-${String(i)}`, name: `Thing ${String(i)}`, stock: null }));
    svc.get.mockResolvedValue(page({ products: many }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    for (const p of many) {
      if (tile(p.id).disabled) break;
      pick('Add a product', p.id);
    }
    const off = tiles().filter((b) => b.disabled);
    expect(off.length).toBeGreaterThan(0);
    expect(off.every((b) => !b.getAttribute('aria-label').includes('in sale'))).toBe(true);
    expect(within(pickBox()).getByText(/^One sale can hold up to \d+ products\. Take payment for these, then start a new sale\.$/)).toBeTruthy();
    pick('Add a product', 'p-0');
    expect(tile('p-0').getAttribute('aria-label')).toContain('2 in sale');
  });

  it('the tabs: the sale is still there after Products and back, Add a product opens Products at its form, and an address opens the tab it names', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Register', 'Products 2', 'Tax', 'Discounts']);
    pick('Add a product', 'p-water');
    fireEvent.click(screen.getByRole('tab', { name: /^Products/ }));
    expect(screen.queryByRole('region', { name: 'New sale' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Products' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Register' }));
    expect(screen.getByLabelText('How many').value).toBe('1');
    fireEvent.click(within(pickBox()).getByRole('button', { name: 'Add a product' }));
    expect(screen.getByRole('tab', { name: /^Products/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('form', { name: 'Add a product' })).toBeTruthy();
    cleanup();
    resetConsoleOrgs();
    open(ORG, undefined, '#tax');
    expect((await screen.findByRole('tab', { name: 'Tax' })).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('region', { name: 'Taxes' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'New sale' })).toBeNull();
  });

  it("a sale's Change stock count and a person's page open the Products tab, at that product (round one, T1)", async () => {
    const back = { id: 'rf1', amountMinor: 431, method: 'cash', reason: 'faulty', restocked: 0, refundedOn: '2026-10-12', by: 'Priya Desk', receiptNumber: 43, voided: null, square: { inSquare: true, shelfAsked: false, state: 'completed', card: null } };
    svc.get.mockResolvedValue(withSale(sale({ productId: 'p-water', canRefund: false, canUndo: false, stockCounted: true, refundedMinor: 431, refunds: [back] })));
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    fireEvent.click(within(row).getByRole('button', { name: 'Change stock count' }));
    expect(screen.getByRole('tab', { name: /^Products/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('region', { name: 'New sale' })).toBeNull();
    expect(screen.getByRole('form', { name: 'Change product' })).toBeTruthy();
    cleanup();
    resetConsoleOrgs();
    open(ORG, { showProducts: true, productId: 'p-water' });
    expect((await screen.findByRole('tab', { name: /^Products/ })).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('region', { name: 'New sale' })).toBeNull();
  });

  it("on a phone a product sale's ⋯ holds Void sale with its receipt (round one, T2)", async () => {
    const had = window.matchMedia;
    window.matchMedia = (query) => ({ matches: query === '(max-width: 767px)', addEventListener: () => undefined, removeEventListener: () => undefined });
    svc.get.mockResolvedValue(withSale());
    try {
      open();
      const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
      fireEvent.click(within(row).getByRole('button', { name: 'More for the sale of 2 × Water' }));
      expect(within(row).getAllByRole('menuitem').map((m) => m.textContent.split('.')[0])).toEqual(['View receipt', expect.stringMatching(/^Void sale/)]);
      fireEvent.click(within(row).getByRole('menuitem', { name: /^Void sale/ }));
      expect(within(middle()).getByTestId('void-sale')).toBeTruthy();
    } finally {
      window.matchMedia = had;
    }
  });

  it("on a phone a row's ⋯ holds every one of its buttons, and Open their page opens the right person", async () => {
    const had = window.matchMedia;
    window.matchMedia = (query) => ({ matches: query === '(max-width: 767px)', addEventListener: () => undefined, removeEventListener: () => undefined });
    const payment = { id: 'm1', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'card_at_desk', paidAt: '2026-10-12T15:30:00.000Z', by: 'Sam Desk', person: { entryId: 'e-maya', name: 'Maya Patel' }, receiptNumber: 40 };
    svc.get.mockResolvedValue(page({ payments: [payment], totals: totals({ payments: 1, totalMinor: 4999, card_at_desk: 4999 }) }));
    svc.receipt.mockReturnValue(new Promise(() => undefined));
    try {
      open();
      const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
      expect(within(row).queryByRole('button', { name: "Open Maya Patel's page" })).toBeNull();
      expect(within(row).queryByRole('button', { name: /^View receipt/ })).toBeNull();
      fireEvent.click(within(row).getByRole('button', { name: 'More for the sale of 1 Month (membership)' }));
      expect(within(row).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['View receipt', 'Open their page']);
      fireEvent.click(within(row).getByRole('menuitem', { name: 'View receipt' }));
      await waitFor(() => expect(svc.receipt).toHaveBeenCalledWith('g1', 40));
      fireEvent.click(within(row).getByRole('button', { name: 'More for the sale of 1 Month (membership)' }));
      fireEvent.click(within(row).getByRole('menuitem', { name: 'Open their page' }));
      expect(screen.getByRole('dialog', { name: 'person e-maya' })).toBeTruthy();
    } finally {
      window.matchMedia = had;
    }
  });
});

describe('finding a product, and what to do before Take payment (Kd, 2026-12-01)', () => {
  it('Search products shows only the products named so; Enter adds the one left and empties the box; none found says so', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    // An empty sale says to add a product, and nothing about the money yet.
    expect(within(newSale()).queryByTestId('sale-hint')).toBeNull();
    const search = within(pickBox()).getByLabelText('Search products');
    fireEvent.change(search, { target: { value: 'wat' } });
    expect(tiles().map((b) => b.dataset.product)).toEqual(['p-water']);
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(within(newSale()).getAllByTestId('basket-line')).toHaveLength(1);
    expect(search.value).toBe('');
    expect(tiles().map((b) => b.dataset.product)).toEqual(['p-towel', 'p-water']);
    // Cash is the payment method: the line says to collect the total in cash.
    expect(within(newSale()).getByTestId('sale-hint').textContent).toBe('Collect $2.15 in cash, then press Take payment to record the sale.');

    // Two products left: Enter adds neither.
    fireEvent.change(search, { target: { value: 'e' } });
    expect(tiles()).toHaveLength(2);
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(within(newSale()).getAllByTestId('basket-line')).toHaveLength(1);
    // Nothing of that name: said in the box, and no tile to press.
    fireEvent.change(search, { target: { value: 'protein' } });
    expect(within(pickBox()).getByText('No product matches "protein".')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Products to add' })).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('a sale (V4a-ii)', () => {
  const water = sale({ id: 's1', canRefund: true, canUndo: true, stockCounted: true, refunds: [], refundedMinor: 0, person: { entryId: 'e-maya', name: 'Maya Patel' } });
  const towel = sale({ id: 's2', itemName: 'Towel', quantity: 1, unitPriceMinor: 500, netMinor: 500, taxMinor: 0, totalMinor: 500, taxes: [], soldAt: '2026-10-12T13:00:00.000Z', canRefund: true, canUndo: true, stockCounted: false, refunds: [], refundedMinor: 0 });
  const twoSales = () => page({ sales: [water, towel], totals: totals({ count: 2, totalMinor: 931, taxMinor: 33, cash: 931 }) });
  const rowOf = (title) => within(today()).getAllByTestId('takings-row').find((r) => r.textContent.startsWith(title));
  const menuOf = (row, title) => fireEvent.click(within(row).getByRole('button', { name: `More for the sale of ${title}` }));

  it('the worst thing first: Void and Refund opened on the second of two sales name that sale in the middle, and send only its own number and amount', async () => {
    svc.get.mockResolvedValue(twoSales());
    svc.voidSale.mockResolvedValue(twoSales());
    svc.refundSale.mockResolvedValue({ receiptNumber: 50 });
    open();
    await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row');

    // Void on the Towel's row: the question in the middle, over the page, names the Towel and never the Water.
    const towelRow = rowOf('1 × Towel');
    menuOf(towelRow, '1 × Towel');
    fireEvent.click(within(towelRow).getByRole('menuitem', { name: /^Void sale/ }));
    const ask = screen.getByRole('alertdialog', { name: 'Void this sale?' });
    expect(towelRow.contains(ask)).toBe(false);
    expect(within(ask).getByText("1 × Towel, $5.00. It will no longer count in today's total, and it stays in the list crossed out. If you took the money, give it back yourself.")).toBeTruthy();
    expect(ask.textContent).not.toContain('Water');
    pickLine('Why are you voiding it?', /by mistake$/, within(ask));
    fireEvent.click(within(ask).getByRole('button', { name: 'Void sale' }));
    await waitFor(() => expect(svc.voidSale).toHaveBeenCalledTimes(1));
    expect(svc.voidSale).toHaveBeenCalledWith('g1', 's2', { reason: 'mistake' });
    await waitFor(() => expect(screen.queryByRole('alertdialog', { name: 'Void this sale?' })).toBeNull());

    // Refund on the Towel's row: its box names the Towel, is filled with the Towel's $5.00, and sends only s2.
    menuOf(rowOf('1 × Towel'), '1 × Towel');
    fireEvent.click(within(rowOf('1 × Towel')).getByRole('menuitem', { name: /^Refund sale/ }));
    const box = screen.getByTestId('sale-refund-form');
    expect(rowOf('1 × Towel').contains(box)).toBe(false);
    expect(screen.getByTestId('sale-refund-middle').contains(box)).toBe(true);
    expect(within(box).getByText('Refund sale: 1 × Towel')).toBeTruthy();
    expect(within(box).getByLabelText('Amount given back (USD)').value).toBe('5.00');
    pickLine('Why it was refunded', 'Brought back', within(box));
    fireEvent.click(within(box).getByRole('button', { name: 'Note refund' }));
    await waitFor(() => expect(svc.refundSale).toHaveBeenCalledTimes(1));
    expect(svc.refundSale).toHaveBeenCalledWith('g1', 's2', { requestKey: expect.any(String), amountMinor: 500, method: 'cash', reason: 'returned', restock: 0 });
    // What it did is said on the Towel's own row, and never on the Water's.
    expect((await within(rowOf('1 × Towel')).findByRole('status')).textContent).toContain('1 × Towel');
    expect(within(rowOf('2 × Water')).queryByRole('status')).toBeNull();
  });

  it('Escape and Keep it close Void sale with nothing sent; a refusal is said inside the box, which stays open', async () => {
    svc.get.mockResolvedValue(twoSales());
    svc.voidSale.mockRejectedValue(refusal(409, 'This sale was already voided.'));
    open();
    await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row');
    menuOf(rowOf('2 × Water'), '2 × Water');
    fireEvent.click(within(rowOf('2 × Water')).getByRole('menuitem', { name: /^Void sale/ }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    menuOf(rowOf('2 × Water'), '2 × Water');
    fireEvent.click(within(rowOf('2 × Water')).getByRole('menuitem', { name: /^Void sale/ }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(svc.voidSale).not.toHaveBeenCalled();
    menuOf(rowOf('2 × Water'), '2 × Water');
    fireEvent.click(within(rowOf('2 × Water')).getByRole('menuitem', { name: /^Void sale/ }));
    const ask = screen.getByRole('alertdialog');
    pickLine('Why are you voiding it?', /by mistake$/, within(ask));
    fireEvent.click(within(ask).getByRole('button', { name: 'Void sale' }));
    expect(await within(ask).findByText('This sale was already voided.')).toBeTruthy();
    expect(screen.getByRole('alertdialog')).toBe(ask);
  });

  it('a refund on its way keeps its box in the middle: Escape and a press outside wait for the answer (round one)', async () => {
    svc.get.mockResolvedValue(twoSales());
    let answer;
    svc.refundSale.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    open();
    await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row');
    menuOf(rowOf('1 × Towel'), '1 × Towel');
    fireEvent.click(within(rowOf('1 × Towel')).getByRole('menuitem', { name: /^Refund sale/ }));
    const box = screen.getByTestId('sale-refund-form');
    pickLine('Why it was refunded', 'Brought back', within(box));
    fireEvent.click(within(box).getByRole('button', { name: 'Note refund' }));
    await waitFor(() => expect(svc.refundSale).toHaveBeenCalledTimes(1));
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(screen.getByTestId('sale-refund-middle')).toBeTruthy();
    answer({ receiptNumber: 51 });
    await waitFor(() => expect(screen.queryByTestId('sale-refund-middle')).toBeNull());
    expect((await within(rowOf('1 × Towel')).findByRole('status')).textContent).toContain('1 × Towel');
  });

  it('Void refund on the second of two sales names that refund and its product, and sends only its own ids (round one)', async () => {
    const rf = (id, amountMinor, receiptNumber) => ({ id, amountMinor, method: 'cash', reason: 'faulty', restocked: 0, refundedOn: '2026-10-12', by: 'Priya Desk', receiptNumber, voided: null });
    const both = page({
      sales: [
        { ...water, canRefund: true, canUndo: false, refundedMinor: 500, refunds: [rf('rf1', 500, 61)] },
        { ...towel, canRefund: false, canUndo: false, refundedMinor: 500, refunds: [rf('rf2', 500, 62)] },
      ],
      totals: totals({ count: 2, totalMinor: 931, cash: 931, refundedMinor: 1000 }),
    });
    svc.get.mockResolvedValue(both);
    svc.voidSaleRefund.mockResolvedValue({ voided: true });
    open();
    await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row');
    const line = within(rowOf('1 × Towel')).getByTestId('sale-refund');
    fireEvent.click(within(line).getByRole('button', { name: 'More for the refund of $5.00, receipt #62' }));
    fireEvent.click(within(line).getByRole('menuitem', { name: /^Void refund/ }));
    const ask = within(middle());
    expect(ask.getByText('Void the $5.00 refund of 1 × Towel noted on 12 Oct 2026?')).toBeTruthy();
    expect(middle().textContent).not.toContain('Water');
    pickLine('Why are you voiding it?', 'Wrong amount', ask);
    fireEvent.click(ask.getByRole('button', { name: 'Void refund' }));
    await waitFor(() => expect(svc.voidSaleRefund).toHaveBeenCalledTimes(1));
    expect(svc.voidSaleRefund).toHaveBeenCalledWith('g1', 's2', 'rf2', { reason: 'wrong_amount' });
  });

  it('the Revenue card: the day, its total, what it came from and each way it was paid, the gym’s own ways at nothing too', async () => {
    svc.get.mockResolvedValue(
      page({
        sales: [water],
        payments: [],
        totals: totals({ count: 1, payments: 2, totalMinor: 10431, cash: 431, card_at_desk: 10000, refundedMinor: 215 }),
        kinds: { fees: { count: 0, totalMinor: 0 } },
      }),
    );
    open();
    const card = await screen.findByTestId('revenue-card');
    await waitFor(() => expect(within(card).getByTestId('revenue-total').textContent).toBe('$104.31'));
    expect(within(card).getByRole('heading', { name: 'Revenue today' })).toBeTruthy();
    expect(within(card).getByText('Mon 12 Oct')).toBeTruthy();
    expect(within(card).getByTestId('revenue-from').textContent).toBe('From 1 sale and 2 membership payments');
    const ways = within(card.querySelector('dl'));
    expect(ways.getByText('Cash').nextSibling.textContent).toBe('$4.31');
    expect(ways.getByText('Card at the desk').nextSibling.textContent).toBe('$100.00');
    expect(ways.getByText('Bank transfer').nextSibling.textContent).toBe('$0.00');
    expect(within(card).getByText('Refunds noted today: $2.15. They are not taken off the total above.')).toBeTruthy();
  });

  it('View another day at the top of the page reads that day into the Revenue card and the list, and Back to today returns', async () => {
    svc.get.mockImplementation((_gym, day = null) =>
      Promise.resolve(day === '2026-10-09' ? page({ day: '2026-10-09', sales: [sale({ id: 's9', soldOn: '2026-10-09' })], totals: totals({ count: 1, totalMinor: 431, cash: 431 }) }) : page({ day: '2026-10-12' })),
    );
    open();
    await screen.findByTestId('revenue-card');
    const top = document.querySelector('header.c-page-headrow');
    fireEvent.click(within(top).getByRole('button', { name: 'View another day' }));
    fireEvent.click(within(top).getByRole('button', { name: 'Fri 9 Oct 2026' }));
    await waitFor(() => expect(svc.get).toHaveBeenCalledWith('g1', '2026-10-09'));
    expect(await within(screen.getByTestId('revenue-card')).findByRole('heading', { name: 'Revenue on 9 Oct 2026' })).toBeTruthy();
    expect(within(screen.getByTestId('revenue-card')).getByTestId('revenue-total').textContent).toBe('$4.31');
    expect(within(screen.getByTestId('takings-list')).getByRole('heading', { name: 'Sales on 9 Oct 2026' })).toBeTruthy();
    fireEvent.click(within(top).getByRole('button', { name: 'Back to today' }));
    expect(await within(screen.getByTestId('revenue-card')).findByRole('heading', { name: 'Revenue today' })).toBeTruthy();
  });

  it('Sell a membership at the top of the page opens the Register at its card, with the name box ready', async () => {
    open(ORG, undefined, '#products');
    await screen.findByTestId('revenue-card');
    fireEvent.click(within(document.querySelector('header.c-page-headrow')).getByRole('button', { name: 'Sell a membership' }));
    expect(screen.getByRole('tab', { name: 'Register' }).getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(document.activeElement?.closest('#sell-membership')).not.toBeNull());
  });
});

describe('a product sale', () => {
  it('a gym in India offers UPI after Cash and sends it; a gym elsewhere never offers it (18r)', async () => {
    open({ ...ORG, country: 'IN' });
    await screen.findByRole('region', { name: 'New sale' });
    expect(wayNames()).toEqual(['Cash', 'UPI', 'Card at the desk', 'Bank transfer']);
    pick('Add a product', 'p-water');
    pick('Payment method', 'upi');
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1]).toMatchObject({ method: 'upi' });
    cleanup();

    for (const country of ['US', 'CA', undefined]) {
      resetConsoleOrgs();
      open(country === undefined ? ORG : { ...ORG, country });
      await screen.findByRole('region', { name: 'New sale' });
      expect(wayNames()).toEqual(['Cash', 'Card at the desk', 'Bank transfer']);
      cleanup();
    }
  });

  it('shows the price, the tax and the total before the press, and sends exactly that total once', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sell');
    expect(svc.get).toHaveBeenCalledWith('g1');
    expect(takeButton().disabled).toBe(true);
    expect(within(newSale()).queryByTestId('sale-summary')).toBeNull();
    expect(tiles().map((b) => b.getAttribute('aria-label'))).toEqual(['Add Towel · $5.00 · plus tax', 'Add Water · $1.99 · 8 left · plus tax']);
    expect(tiles().map((b) => b.textContent)).toEqual(['Towel$5.00 · plus tax', 'Water$1.99 · 8 left · plus tax']);

    pick('Add a product', 'p-water');
    fireEvent.change(screen.getByLabelText('How many'), { target: { value: '2' } });
    pick('Payment method', 'card_at_desk');
    expect(within(newSale()).getByTestId('sale-summary').textContent).toBe('Price$3.98Sales tax 8.25%$0.33Total$4.31');
    expect(takeButton().textContent).toBe('Take payment · $4.31 · Card at the desk');
    expect(within(newSale()).getByTestId('sale-hint').textContent).toBe('Take $4.31 on your own card machine, then press Take payment to record the sale.');

    let finish;
    svc.sell.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    fireEvent.click(takeButton());
    // Pressed again while it is being recorded: nothing more is sent.
    fireEvent.click(within(newSale()).getByRole('button', { name: 'Recording…' }));
    expect(svc.sell).toHaveBeenCalledTimes(1);
    const [gymId, body] = svc.sell.mock.calls[0];
    expect(gymId).toBe('g1');
    expect(body).toEqual({
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      entryId: null,
      method: 'card_at_desk',
      totalMinor: 431,
      lines: [{ productId: 'p-water', quantity: 2, discountId: null, totalMinor: 431 }],
    });
    finish({ saleId: 's1', receiptNumber: 41, register: withSale(sale({ method: 'card_at_desk' })) });

    const done = await within(newSale()).findByTestId('sale-done');
    expect(done.textContent).toBe("Sale recordedSold: 2 × Water to a walk-in. $4.31, card at the desk.It is in today's list below. If it was a mistake, press ⋯ on its row, then Void sale.New saleView receipt");
    // The form is gone: there is nothing to press a second time by mistake.
    expect(within(newSale()).queryByRole('button', { name: /^Take payment/ })).toBeNull();
    expect(within(newSale()).queryByLabelText('How many')).toBeNull();
    expect(taken()).toBe('$4.31 From 1 sale');
    expect(within(today()).getAllByTestId('takings-row').map((r) => r.textContent)).toEqual([expect.stringMatching(/^2 × Water.*\$4\.31/)]);
    // New sale brings back an empty form: no product picked, so nothing can be sold yet.
    fireEvent.click(within(newSale()).getByRole('button', { name: 'New sale' }));
    expect(within(newSale()).queryByTestId('sale-done')).toBeNull();
    expect(tile('p-water').getAttribute('aria-label')).toBe('Add Water · $1.99 · 8 left · plus tax');
    expect(screen.queryByLabelText('How many')).toBeNull();
    expect(takeButton().disabled).toBe(true);
    fireEvent.click(takeButton());
    expect(svc.sell).toHaveBeenCalledTimes(1);
    // The next sale has a key of its own.
    pick('Add a product', 'p-water');
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(2));
    expect(svc.sell.mock.calls[1][1].requestKey).not.toBe(body.requestKey);
    expect(svc.sell.mock.calls[1][1]).toMatchObject({ totalMinor: 215, lines: [{ quantity: 1, totalMinor: 215 }] });
  });

  it('is for a walk-in until a member is found and picked, and then names them', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-towel');
    expect(screen.getByLabelText(/^Walk-in/).checked).toBe(true);
    fireEvent.click(screen.getByLabelText(/^A member/));
    expect(takeButton().disabled).toBe(true);
    expect(within(newSale()).getByText('Find and pick the member, or choose Walk-in.')).toBeTruthy();
    fireEvent.change(within(newSale()).getByLabelText('Find them by name or member number'), { target: { value: 'm' } });
    fireEvent.change(within(newSale()).getByLabelText('Find them by name or member number'), { target: { value: 'may' } });
    fireEvent.click(await within(newSale()).findByRole('button', { name: 'Maya Patel · No. 1042' }));
    expect(svc.findPeople).toHaveBeenCalledTimes(1);
    expect(svc.findPeople).toHaveBeenCalledWith('g1', 'may');
    expect(within(newSale()).getByTestId('sell-person').textContent).toBe('Maya Patel · No. 1042');
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1]).toMatchObject({ entryId: 'e-maya', totalMinor: 541, lines: [{ productId: 'p-towel' }] });
  });

  it("Refer a friend's gift is filled in for the friend picked, never for a walk-in or anybody else, and Remove takes it off (20e-ii-b-i)", async () => {
    const gift = {
      id: 'd-friend', name: "Refer a friend: friend's gift, WELCOME10", code: 'WELCOME10', kind: 'percent', percentBp: 1000, amountMinor: null, currency: null,
      startsOn: null, endsOn: null, maxUses: null, uses: 0, forProducts: true, allProducts: true, productIds: [], forMemberships: false, allMembershipTypes: true,
      membershipTypeIds: [], membershipPayments: null, referralGift: true, archivedAt: null, updatedAt: '2026-10-12T10:00:00.000Z',
    };
    // The gym's own list holds it, for the Discounts box; the sale offers it to its friend alone.
    svc.get.mockResolvedValue(page({ discounts: [gift] }));
    svc.friendGift.mockImplementation((_gym, entryId) => Promise.resolve({ friendGift: entryId === 'e-maya' ? { discount: gift, words: '10% off products', invitedBy: 'Ravi Kumar' } : null }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-towel');
    expect(within(newSale()).queryByTestId('friend-gift')).toBeNull();
    expect(within(newSale()).queryByLabelText('Discount')).toBeNull();
    expect(within(newSale()).queryByText(/WELCOME10/)).toBeNull();

    fireEvent.click(screen.getByLabelText(/^A member/));
    fireEvent.change(within(newSale()).getByLabelText('Find them by name or member number'), { target: { value: 'may' } });
    fireEvent.click(await within(newSale()).findByRole('button', { name: 'Maya Patel · No. 1042' }));
    const note = within(await within(newSale()).findByTestId('friend-gift'));
    expect(note.getByText("Friend's gift filled in")).toBeTruthy();
    expect(note.getByText('10% off products. Refer a friend: Ravi Kumar invited them.')).toBeTruthy();
    fireEvent.click(note.getByRole('button', { name: 'Remove' }));
    expect(note.getByText("Friend's gift removed")).toBeTruthy();
    fireEvent.click(note.getByRole('button', { name: 'Put it back' }));
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1]).toMatchObject({ entryId: 'e-maya', lines: [{ productId: 'p-towel', discountId: 'd-friend' }] });
  });

  it("a member's own Refer a friend gift is filled in for them at Sell, in a discount's place, and Remove keeps it (20e-ii-b-ii-a)", async () => {
    const memberGift = { id: 'g-maya', kind: 'percent', percentBp: 1000, amountMinor: null, currency: null, words: '10% off', friendName: 'Tara Shah' };
    svc.friendGift.mockImplementation((_gym, entryId) => Promise.resolve({ friendGift: null, memberGift: entryId === 'e-maya' ? memberGift : null }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-towel');
    expect(within(newSale()).queryByTestId('member-gift')).toBeNull();
    fireEvent.click(screen.getByLabelText(/^A member/));
    fireEvent.change(within(newSale()).getByLabelText('Find them by name or member number'), { target: { value: 'may' } });
    fireEvent.click(await within(newSale()).findByRole('button', { name: 'Maya Patel · No. 1042' }));
    const note = within(await within(newSale()).findByTestId('member-gift'));
    expect(note.getByText('Refer a friend gift filled in')).toBeTruthy();
    expect(note.getByText('10% off. Refer a friend: for inviting Tara Shah, who joined.')).toBeTruthy();
    expect(within(newSale()).getByText('Discount (Refer a friend gift)')).toBeTruthy();
    fireEvent.click(note.getByRole('button', { name: 'Remove' }));
    expect(note.getByText('Refer a friend gift removed')).toBeTruthy();
    expect(within(newSale()).queryByText('Discount (Refer a friend gift)')).toBeNull();
    fireEvent.click(note.getByRole('button', { name: 'Put it back' }));
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    const sent = svc.sell.mock.calls[0][1];
    expect(sent).toMatchObject({ entryId: 'e-maya', lines: [{ productId: 'p-towel', discountId: null, memberGift: { id: 'g-maya' } }] });
    expect(sent.lines[0].memberGift.offMinor).toBeGreaterThan(0);
  });

  it("Refer a friend's gift never replaces a discount staff picked before it was found", async () => {
    const gift = {
      id: 'd-friend', name: "Refer a friend: friend's gift, WELCOME10", code: 'WELCOME10', kind: 'percent', percentBp: 1000, amountMinor: null, currency: null,
      startsOn: null, endsOn: null, maxUses: null, uses: 0, forProducts: true, allProducts: true, productIds: [], forMemberships: false, allMembershipTypes: true,
      membershipTypeIds: [], membershipPayments: null, referralGift: true, archivedAt: null, updatedAt: '2026-10-12T10:00:00.000Z',
    };
    const summer = { ...gift, id: 'd-summer', name: 'Summer', code: null, referralGift: false, percentBp: 500 };
    svc.get.mockResolvedValue(page({ discounts: [gift, summer] }));
    let answer;
    svc.friendGift.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-towel');
    fireEvent.click(screen.getByLabelText(/^A member/));
    fireEvent.change(within(newSale()).getByLabelText('Find them by name or member number'), { target: { value: 'may' } });
    fireEvent.click(await within(newSale()).findByRole('button', { name: 'Maya Patel · No. 1042' }));
    pickLine('Discount', /^Summer/);
    answer({ friendGift: { discount: gift, words: '10% off products', invitedBy: 'Ravi Kumar' } });
    const note = within(await within(newSale()).findByTestId('friend-gift'));
    expect(note.getByRole('button', { name: 'Put it back' })).toBeTruthy();
    expect(screen.getByLabelText('Discount').value).toBe('d-summer');
  });

  it('nobody found says what to do, with a button to add a member that asks before leaving', async () => {
    svc.findPeople.mockResolvedValue([]);
    open();
    await screen.findByRole('region', { name: 'New sale' });
    fireEvent.click(screen.getByLabelText(/^A member/));
    fireEvent.change(within(newSale()).getByLabelText('Find them by name or member number'), { target: { value: 'zed' } });
    expect(await within(newSale()).findByText('Nobody on your list matches. Add them to your list first, or choose Walk-in.')).toBeTruthy();
    fireEvent.click(within(newSale()).getByRole('button', { name: 'Add a member' }));
    expect(within(newSale()).getByText(/You'll leave this page/)).toBeTruthy();
    expect(screen.queryByText('The Members page')).toBeNull();
  });

  it('comes from a person’s page with them already picked', async () => {
    open(ORG, { sellTo: { entryId: 'e-maya', name: 'Maya Patel', past: false } });
    await screen.findByRole('region', { name: 'New sale' });
    expect(screen.getByLabelText(/^A member/).checked).toBe(true);
    expect(within(newSale()).getByTestId('sell-person').textContent).toBe('Maya Patel');
  });

  it('a refusal is said under the button, nothing is counted, and the page is read again', async () => {
    svc.sell.mockRejectedValue(refusal(409, 'The price or the tax changed while this was open. Nothing was sold: check the total and press again.'));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    svc.get.mockResolvedValue(page({ tax: NO_TAX }));
    fireEvent.click(takeButton());
    expect((await within(newSale()).findByRole('alert')).textContent).toBe('The price or the tax changed while this was open. Nothing was sold: check the total and press again.');
    expect(within(newSale()).queryByTestId('sale-done')).toBeNull();
    await waitFor(() => expect(takeButton().textContent).toBe('Take payment · $1.99 · Cash'));
    expect(taken()).toBe('$0.00 Nothing taken yet today.');
  });

  it('what is out of stock, or more than is left, cannot be pressed and says why', async () => {
    svc.get.mockResolvedValue(page({ products: [product({ stock: 0 }), product({ id: 'p-bar', name: 'Bar', stock: 2 })] }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    expect(takeButton().disabled).toBe(true);
    expect(within(newSale()).getByText('Water is out of stock. Change its stock count under Products if you have more.')).toBeTruthy();
    // The line names a tab, and its button opens it; the sale is still there on the way back.
    fireEvent.click(within(newSale()).getByRole('button', { name: 'Open Products' }));
    expect(screen.getByRole('tab', { name: /^Products/ }).getAttribute('aria-selected')).toBe('true');
    pick('Add a product', 'p-bar');
    // Each product is a line of its own, with its own How many.
    fireEvent.change(screen.getAllByLabelText('How many')[1], { target: { value: '3' } });
    expect(takeButton().disabled).toBe(true);
    expect(within(newSale()).getByText('Only 2 left in stock.')).toBeTruthy();
    expect(svc.sell).not.toHaveBeenCalled();
  });
});

describe('today', () => {
  it('is read again when the tab is looked at again: a page left open overnight does not go on saying yesterday', async () => {
    svc.get.mockResolvedValue(withSale());
    open();
    await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row');
    expect(taken()).toBe('$4.31 From 1 sale');
    expect(svc.get).toHaveBeenCalledTimes(1);
    // The next morning: the server's day has moved on, and nothing was taken yet.
    svc.get.mockResolvedValue(page({ today: '2026-10-13' }));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(taken()).toBe('$0.00 Nothing taken yet today.'));
    expect(within(today()).queryAllByTestId('takings-row')).toHaveLength(0);
    expect(svc.get).toHaveBeenCalledTimes(2);
  });

  it('what was taken in another currency is said and never added to the total', async () => {
    svc.get.mockResolvedValue(page({ currency: 'GBP', sales: [sale()], products: [product({ currency: 'USD' })], totals: totals({ otherCurrency: 1 }) }));
    open();
    await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row');
    expect(taken()).toBe('£0.00');
    expect(within(screen.getByTestId('revenue-card')).getByText('1 sale or payment today was taken in another currency. It is listed below and not added to the total above.')).toBeTruthy();
    // The product still priced in the old money cannot be sold, and its row says what to do.
    pick('Add a product', 'p-water');
    expect(takeButton().disabled).toBe(true);
    expect(within(newSale()).getByText('Water is priced in USD, and you now sell in GBP. Open Water under Products and save its price in GBP.')).toBeTruthy();
    expect(within(products()).getByTestId('product-row').textContent).toContain('priced in USD: save its price in GBP to sell it');
    expect(svc.sell).not.toHaveBeenCalled();
  });

  it('a sale is voided only after the box is answered with a reason, and Keep it sends nothing', async () => {
    svc.get.mockResolvedValue(withSale(sale({ person: { entryId: 'e-maya', name: 'Maya Patel' } })));
    svc.voidSale.mockResolvedValue(page({ sales: [sale({ undone: true, voided: { reason: 'returned', on: '2026-10-12', by: 'Sam Desk' }, canUndo: false })] }));
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    expect(row.textContent).toContain('Maya Patel · Cash · 9:05 AM · by Sam Desk');
    openVoid(row);
    expect(
      within(middle()).getByText("2 × Water, $4.31. It will no longer count in today's total, and it stays in the list crossed out. If you took the money, give it back yourself."),
    ).toBeTruthy();
    fireEvent.click(within(middle()).getByRole('button', { name: 'Keep it' }));
    expect(svc.voidSale).not.toHaveBeenCalled();
    openVoid(row);
    // No reason picked: nothing is sent, and the box says what is missing.
    fireEvent.click(within(middle()).getByRole('button', { name: 'Void sale' }));
    expect(within(middle()).getByRole('alert').textContent).toBe('Pick why you are voiding it.');
    expect(svc.voidSale).not.toHaveBeenCalled();
    expect(linesOf('Why are you voiding it?', within(middle()))).toEqual([
      'Recorded by mistake',
      'Wrong product or quantity',
      'Brought back',
      'Something else',
    ]);
    pickLine('Why are you voiding it?', 'Brought back', within(middle()));
    fireEvent.click(within(middle()).getByRole('button', { name: 'Void sale' }));
    await waitFor(() => expect(svc.voidSale).toHaveBeenCalledWith('g1', 's1', { reason: 'returned' }));
    expect(await within(today()).findByText("Sale voided: 2 × Water. It no longer counts in today's total.")).toBeTruthy();
    expect(taken()).toBe('$0.00 Nothing taken yet today.');
    const after = within(today()).getAllByTestId('takings-row')[0];
    expect(after.textContent).toContain('Voided');
    expect(after.textContent).toContain('Voided 12 October 2026 by Sam Desk · Brought back');
    expect(within(after).queryByRole('button', { name: /Void sale/ })).toBeNull();
  });

  it('a long day shows its newest ten rows, with one button for the rest; the total counts every one', async () => {
    const many = Array.from({ length: 23 }, (_, n) => sale({ id: `s${String(n)}`, quantity: 1, totalMinor: 215, taxMinor: 16, soldAt: `2026-10-12T14:${String(59 - n).padStart(2, '0')}:00.000Z` }));
    svc.get.mockResolvedValue(page({ sales: many, totals: totals({ count: 23, totalMinor: 23 * 215, taxMinor: 23 * 16, cash: 23 * 215 }) }));
    open();
    await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row');
    expect(within(today()).getAllByTestId('takings-row')).toHaveLength(10);
    expect(taken()).toBe('$49.45 From 23 sales');
    fireEvent.click(within(today()).getByRole('button', { name: 'Show all 23' }));
    expect(within(today()).getAllByTestId('takings-row')).toHaveLength(23);
    fireEvent.click(within(today()).getByRole('button', { name: 'Show only the newest 10' }));
    expect(within(today()).getAllByTestId('takings-row')).toHaveLength(10);
  });

  it('a membership payment is in the list with no Void, and says where it is voided; a name opens their page', async () => {
    const payment = { id: 'm1', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'card_at_desk', paidAt: '2026-10-12T15:30:00.000Z', by: 'Sam Desk', person: { entryId: 'e-maya', name: 'Maya Patel' }, receiptNumber: 40 };
    svc.get.mockResolvedValue(page({ payments: [payment], totals: totals({ payments: 1, totalMinor: 4999, card_at_desk: 4999 }) }));
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    expect(row.textContent).toContain('1 Month (membership)');
    expect(row.textContent).toContain('$49.99');
    expect(within(row).queryByRole('button', { name: /Void/ })).toBeNull();
    expect(within(today()).getByText("To void or refund a membership payment, open the member's page.")).toBeTruthy();
    expect(taken()).toBe('$49.99 From 1 membership payment');
    fireEvent.click(within(row).getByRole('button', { name: "Open Maya Patel's page" }));
    expect(screen.getByRole('dialog', { name: 'person e-maya' })).toBeTruthy();
  });
});

describe('receipts (18g-i)', () => {
  const paper = (over = {}) => ({
    kind: 'sale',
    number: 41,
    gym: { name: 'Iron House', address: '12 High Street' },
    on: '2026-10-12',
    person: null,
    personDeleted: false,
    by: 'Sam Desk',
    currency: 'USD',
    cancelled: false,
    lines: [{ name: 'Water', quantity: 2, unitPriceMinor: 199, amounts: { listedMinor: 398, discount: null, taxes: [{ name: 'Sales tax', pcm: 8250, included: false, minor: 33 }], totalMinor: 431 } }],
    totalMinor: 431,
    method: 'card_at_desk',
    ...over,
  });

  it('the sale just recorded opens its own receipt in the middle, by the number the server gave it', async () => {
    svc.receipt.mockResolvedValue(paper());
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    fireEvent.change(screen.getByLabelText('How many'), { target: { value: '2' } });
    pick('Payment method', 'card_at_desk');
    svc.sell.mockResolvedValue({ saleId: 's1', receiptNumber: 41, register: withSale(sale({ method: 'card_at_desk' })) });
    fireEvent.click(takeButton());
    const done = await within(newSale()).findByTestId('sale-done');
    fireEvent.click(within(done).getByRole('button', { name: 'View receipt #41 for this sale' }));
    const shown = await screen.findByTestId('receipt');
    expect(svc.receipt).toHaveBeenCalledWith('g1', 41);
    expect(within(shown).getByTestId('receipt-meta').textContent).toBe('Receipt no.41Date12 Oct 2026ForWalk-in');
    fireEvent.click(within(middle()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('receipt')).toBeNull();
  });

  it("each of today's rows opens its own receipt in the middle, and only that one", async () => {
    const payment = { id: 'm1', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'cash', paidAt: '2026-10-12T15:30:00.000Z', by: 'Sam Desk', person: { entryId: 'e-maya', name: 'Maya Patel' }, receiptNumber: 40 };
    svc.get.mockResolvedValue(page({ sales: [sale()], payments: [payment], totals: totals({ count: 1, payments: 1, totalMinor: 5430, cash: 5430 }) }));
    svc.receipt.mockResolvedValue(paper({ kind: 'payment', number: 40, person: 'Maya Patel', item: { name: '1 Month', covers: { from: '2026-10-12', to: '2026-11-11' } }, amounts: { listedMinor: 4999, discount: null, taxes: [], totalMinor: 4999 }, paidMinor: 4999, method: 'cash', balance: null, refunds: [] }));
    open();
    const rows = await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row');
    const paid = rows.find((r) => r.textContent.includes('1 Month'));
    const sold = rows.find((r) => r.textContent.includes('Water'));
    fireEvent.click(within(paid).getByRole('button', { name: 'View receipt #40 for 1 Month (membership)' }));
    expect(await screen.findByTestId('receipt')).toBeTruthy();
    expect(svc.receipt).toHaveBeenCalledWith('g1', 40);
    expect(screen.getAllByTestId('receipt')).toHaveLength(1);
    expect(sold.contains(middle())).toBe(false);
  });
});

describe("today's takings by kind (18q-ii)", () => {
  const kind = (over = {}) => ({ count: 0, totalMinor: 0, cash: 0, upi: 0, card_at_desk: 0, bank_transfer: 0, link: 0, company: 0, terminal: 0, refundedMinor: 0, otherCurrency: 0, notShown: 0, ...over });
  it('the tabs show each kind with its total, and a tab shows only its own rows and line', async () => {
    const fee = { id: 'f1', kind: 'fee', typeName: 'Late cancel fee · Spin', amountMinor: 1500, currency: 'USD', method: 'cash', paidAt: '2026-10-12T16:00:00.000Z', by: 'Sam Desk', person: { entryId: 'e-maya', name: 'Maya Patel' }, receiptNumber: 41 };
    const month = { id: 'm1', kind: 'membership', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'card_at_desk', paidAt: '2026-10-12T15:30:00.000Z', by: 'Sam Desk', person: { entryId: 'e-maya', name: 'Maya Patel' }, receiptNumber: 40 };
    svc.get.mockResolvedValue(
      page({
        sales: [sale()],
        payments: [fee, month],
        totals: totals({ count: 1, payments: 2, totalMinor: 431 + 4999 + 1500, cash: 431 + 1500, card_at_desk: 4999 }),
        kinds: { products: kind({ count: 1, totalMinor: 431, cash: 431 }), memberships: kind({ count: 1, totalMinor: 4999, card_at_desk: 4999 }), fees: kind({ count: 1, totalMinor: 1500, cash: 1500 }) },
      }),
    );
    open();
    const box = await screen.findByRole('region', { name: "Today's takings" });
    const tabs = within(box).getByRole('group', { name: 'Kind of sale' });
    expect(within(tabs).getAllByRole('button').map((t) => t.textContent)).toEqual(['All$69.30', 'Products$4.31', 'Memberships$49.99', 'Fees$15.00']);
    expect(within(tabs).getByRole('button', { name: /^All/ }).getAttribute('aria-pressed')).toBe('true');
    expect(within(box).getAllByTestId('takings-row')).toHaveLength(3);

    fireEvent.click(within(tabs).getByRole('button', { name: /^Fees/ }));
    expect(within(tabs).getByRole('button', { name: /^Fees/ }).getAttribute('aria-pressed')).toBe('true');
    expect(within(tabs).getByRole('button', { name: /^All/ }).getAttribute('aria-pressed')).toBe('false');
    expect(within(box).getByTestId('takings-line').textContent).toBe('Fees today: $15.00 from 1 fee. Cash $15.00.');
    expect(within(box).getAllByTestId('takings-row').map((r) => r.textContent.includes('Late cancel fee · Spin') && r.textContent.includes('$15.00'))).toEqual([true]);
    expect(within(box).getByText("To void a fee, open the member's page.")).toBeTruthy();

    fireEvent.click(within(tabs).getByRole('button', { name: /^Products/ }));
    expect(within(box).getByTestId('takings-line').textContent).toBe('Products today: $4.31 from 1 sale. Cash $4.31.');
    expect(within(box).getAllByTestId('takings-row').map((r) => r.textContent.includes('Water'))).toEqual([true]);
    expect(within(box).queryByText(/open the member's page/)).toBeNull();
  });
  it('a tab with nothing in it says so and lists nothing', async () => {
    svc.get.mockResolvedValue(page({ sales: [sale()], totals: totals({ count: 1, totalMinor: 431, cash: 431 }), kinds: { products: kind({ count: 1, totalMinor: 431, cash: 431 }), memberships: kind(), fees: kind() } }));
    open();
    const box = await screen.findByRole('region', { name: "Today's takings" });
    fireEvent.click(within(within(box).getByRole('group', { name: 'Kind of sale' })).getByRole('button', { name: /^Fees/ }));
    expect(within(box).getByTestId('takings-line').textContent).toBe('No fees taken yet today.');
    expect(within(box).queryAllByTestId('takings-row')).toHaveLength(0);
  });
});

describe('a membership', () => {
  // Kd, 2026-10-14: Sell is for products; a membership is sold on the member's own page.
  it('is not sold here: the member is found, and their page opens with Add membership already open', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    expect(within(newSale()).queryByRole('button', { name: 'A membership' })).toBeNull();
    expect(tiles()).toHaveLength(2);
    const box = screen.getByRole('region', { name: 'Sell a membership' });
    expect(within(box).getByText("Memberships are sold on the member's own page, where you pick the membership, a discount if there is one, and the payment method.")).toBeTruthy();
    fireEvent.change(within(box).getByLabelText('Find them by name or member number'), { target: { value: 'maya' } });
    fireEvent.click(await within(box).findByRole('button', { name: 'Maya Patel · No. 1042' }));
    fireEvent.click(within(box).getByRole('button', { name: 'Add a membership for Maya Patel' }));
    const page = screen.getByRole('dialog', { name: 'person e-maya' });
    expect(page.getAttribute('data-add-membership')).toBe('yes');
    expect(orgApi.giveHeldMembership).not.toHaveBeenCalled();
  });

  it('a name opened from today\'s list opens their page as it is, with nothing open', async () => {
    svc.get.mockResolvedValue(page({ payments: [{ id: 'm1', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'cash', paidAt: '2026-10-12T15:30:00.000Z', by: 'Sam Desk', person: { entryId: 'e-maya', name: 'Maya Patel' } }], totals: totals({ payments: 1, totalMinor: 4999, cash: 4999 }) }));
    open();
    fireEvent.click(await within(await screen.findByRole('region', { name: "Today's takings" })).findByRole('button', { name: "Open Maya Patel's page" }));
    expect(screen.getByRole('dialog', { name: 'person e-maya' }).getAttribute('data-add-membership')).toBe('no');
  });

  it('staff who cannot add memberships are not offered the box', async () => {
    open(SELLER);
    await screen.findByRole('region', { name: 'New sale' });
    expect(screen.queryByRole('region', { name: 'Sell a membership' })).toBeNull();
  });
});

describe('products and tax', () => {
  it.each(['1.5', '-5', '0', '1e1', ''])('a quantity typed as %j is refused: nothing is taken (33c-ii)', async (typed) => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    fireEvent.change(screen.getByLabelText('How many'), { target: { value: typed } });
    expect(screen.getByLabelText('How many').value).toBe(typed);
    expect(takeButton().disabled).toBe(true);
    fireEvent.click(takeButton());
    expect(svc.sell).not.toHaveBeenCalled();
  });

  it.each(['1.5', '-5', '1e1', ''])('stock typed as %j is refused: the product is not added (33c-ii)', async (typed) => {
    svc.get.mockResolvedValue(page({ products: [], tax: NO_TAX }));
    open();
    await screen.findByRole('region', { name: 'Pick a product' });
    fireEvent.click(within(pickBox()).getByRole('button', { name: 'Add your first product' }));
    const form = screen.getByRole('form', { name: 'Add a product' });
    fireEvent.change(within(form).getByLabelText('Product name'), { target: { value: 'Water' } });
    fireEvent.change(within(form).getByLabelText('Price in USD'), { target: { value: '1.99' } });
    fireEvent.click(within(form).getByLabelText(/^Count how many are in stock/));
    fireEvent.change(within(form).getByLabelText('How many you have now'), { target: { value: typed } });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(within(form).getByLabelText('How many you have now').value).toBe(typed);
    expect(within(form).getByLabelText('How many you have now').getAttribute('aria-invalid')).toBe('true');
    expect(svc.addProduct).not.toHaveBeenCalled();
  });

  it('a gym with no products is offered the form from the sale box, and the form says what is wrong before it is sent', async () => {
    svc.get.mockResolvedValue(page({ products: [], tax: NO_TAX }));
    svc.addProduct.mockResolvedValue(page({ products: [product({ stock: null, taxRateIds: [] })], tax: NO_TAX }));
    open();
    await screen.findByRole('region', { name: 'Pick a product' });
    expect(within(pickBox()).getByText('You have no products yet.')).toBeTruthy();
    expect(within(pickBox()).getByText('Add what you sell at the desk, such as water or a towel, and it appears here.')).toBeTruthy();
    const finder = screen.getByRole('region', { name: 'Sell a membership' });
    fireEvent.click(within(pickBox()).getByRole('button', { name: 'Add your first product' }));
    // It opens the Products tab, at its form.
    expect(screen.getByRole('tab', { name: /^Products/ }).getAttribute('aria-selected')).toBe('true');
    const form = screen.getByRole('form', { name: 'Add a product' });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(within(form).getByText('Give the product a name.')).toBeTruthy();
    expect(within(form).getByText('Enter the price as a number above 0, like 9.99.')).toBeTruthy();
    expect(svc.addProduct).not.toHaveBeenCalled();
    fireEvent.change(within(form).getByLabelText('Product name'), { target: { value: ' Water ' } });
    fireEvent.change(within(form).getByLabelText('Price in USD'), { target: { value: '1.99' } });
    fireEvent.click(within(form).getByLabelText(/^Count how many are in stock/));
    fireEvent.change(within(form).getByLabelText('How many you have now'), { target: { value: '24' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(svc.addProduct).toHaveBeenCalledWith('g1', { name: 'Water', priceMinor: 199, taxRateIds: [], stock: 24 }));
    expect(await within(products()).findByText('Water added. It is now on the Register.')).toBeTruthy();
    expect(screen.queryByRole('form')).toBeNull();
    expect(tiles().map((b) => b.getAttribute('aria-label'))).toEqual(['Add Water · $1.99']);
    // What is under the till was kept, not drawn afresh, when the first product came (round one, L4).
    expect(screen.getByRole('region', { name: 'Sell a membership' })).toBe(finder);
  });

  it('a product is changed with the time its form read it, and archived only after the box is answered', async () => {
    svc.changeProduct.mockResolvedValue(page());
    svc.archiveProduct.mockResolvedValue(page({ products: [TOWEL], archived: [product({ archivedAt: '2026-10-12T16:00:00.000Z' })], archivedTotal: 1 }));
    svc.restoreProduct.mockResolvedValue(page());
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    const rows = within(products()).getAllByTestId('product-row');
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('Towel$5.00 · plus Sales tax 8.25% · stock not counted'), expect.stringContaining('Water$1.99 · plus Sales tax 8.25% · 8 in stock')]);
    fireEvent.click(within(products()).getByRole('button', { name: 'Edit Water' }));
    const form = screen.getByRole('form', { name: 'Change product' });
    expect(within(form).getByLabelText('How many you have now').value).toBe('8');
    fireEvent.change(within(form).getByLabelText('How many you have now'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save product' }));
    await waitFor(() => expect(svc.changeProduct).toHaveBeenCalledWith('g1', 'p-water', { name: 'Water', priceMinor: 199, taxRateIds: ['r1'], stock: 20, updatedAt: '2026-10-12T10:00:00.000Z' }));

    fireEvent.click(await within(products()).findByRole('button', { name: 'Archive Water' }));
    expect(within(products()).getByText('Archive Water? It leaves the Register. Its past sales are kept, and you can put it back.')).toBeTruthy();
    fireEvent.click(within(products()).getByRole('button', { name: 'Keep it' }));
    expect(svc.archiveProduct).not.toHaveBeenCalled();
    fireEvent.click(within(products()).getByRole('button', { name: 'Archive Water' }));
    fireEvent.click(within(products()).getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(svc.archiveProduct).toHaveBeenCalledWith('g1', 'p-water'));
    expect(await within(products()).findByText('Water archived. It is listed under Archived, below.')).toBeTruthy();
    expect(within(products()).getByRole('button', { name: 'Hide archived (1)' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(products()).getByRole('button', { name: 'Put Water back' }));
    await waitFor(() => expect(svc.restoreProduct).toHaveBeenCalledWith('g1', 'p-water'));
  });

  it('a save the server refuses is said in the form, and the list is read again', async () => {
    svc.changeProduct.mockRejectedValue(refusal(409, 'This product changed while you had it open, or one was sold. Nothing was saved: check it and try again.'));
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    fireEvent.click(within(products()).getByRole('button', { name: 'Edit Water' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save product' }));
    expect((await within(screen.getByTestId('product-panel')).findByRole('alert')).textContent).toBe('This product changed while you had it open, or one was sold. Nothing was saved: check it and try again.');
    await waitFor(() => expect(svc.get).toHaveBeenCalledTimes(2));
  });

  it('the Tax box and a product’s own Add a tax suggest the gym country’s tax, and no rate (18b-iv)', async () => {
    for (const [country, name] of [['US', 'Sales tax'], ['GB', 'VAT'], ['IN', 'GST'], ['JP', 'Consumption tax']]) {
      cleanup();
      resetConsoleOrgs();
      open({ ...ORG, country });
      await screen.findByRole('tab', { name: /^Tax/ });
      fireEvent.click(within(taxBox()).getByRole('button', { name: 'Add a tax' }));
      const form = within(within(taxBox()).getByRole('form', { name: 'Add a tax' }));
      expect(form.getByLabelText('Tax name').getAttribute('placeholder')).toBe(name);
      expect(form.getByLabelText('Rate (%)').getAttribute('placeholder')).toBeNull();
      expect(form.getByText('Use the tax name and rate registered with your tax authority.')).toBeTruthy();
      fireEvent.click(form.getByRole('button', { name: 'Add tax' }));
      expect(form.getByText(`Enter a tax name, such as ${name}.`)).toBeTruthy();
      fireEvent.click(within(products()).getByRole('button', { name: 'Add a product' }));
      const product = within(screen.getByRole('form', { name: 'Add a product' }));
      fireEvent.click(product.getByRole('button', { name: 'Add a tax' }));
      const inline = within(product.getByRole('group', { name: 'Add a tax' }));
      expect(inline.getByLabelText('Tax name').getAttribute('placeholder')).toBe(name);
      expect(inline.getByLabelText('Rate (%)').getAttribute('placeholder')).toBeNull();
    }
  });

  it('the Tax box: a rate is added with its name and percentage, says what is wrong first, and is changed', async () => {
    const GST = { id: 'r2', name: 'GST', pcm: 18000, products: 0, membershipTypes: 0, memberships: 0 };
    svc.addTaxRate.mockResolvedValue(page({ tax: { included: false, rates: [GST, RATE] } }));
    svc.changeTaxRate.mockResolvedValue(page({ tax: { included: false, rates: [{ ...GST, pcm: 12000 }, RATE] } }));
    open();
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(within(taxBox()).getByText('The taxes your business charges. Sell and Memberships share this one list.')).toBeTruthy();
    expect(within(taxBox()).getByText('Tax is added on top of the price of each product and membership that charges it.')).toBeTruthy();
    expect(within(taxBox()).getAllByTestId('tax-rate-row').map((r) => r.textContent)).toEqual([expect.stringContaining('Sales tax 8.25%No tax number on your receipts.Charged on 2 products.')]);
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Add a tax' }));
    const form = within(within(taxBox()).getByRole('form', { name: 'Add a tax' }));
    fireEvent.click(form.getByRole('button', { name: 'Add tax' }));
    expect(form.getByText('Enter a tax name.')).toBeTruthy();
    expect(form.getByText('Enter a rate from 0.001 to 30, with up to three decimal places.')).toBeTruthy();
    expect(svc.addTaxRate).not.toHaveBeenCalled();
    fireEvent.change(form.getByLabelText('Tax name'), { target: { value: ' GST ' } });
    fireEvent.change(form.getByLabelText('Rate (%)'), { target: { value: '18' } });
    fireEvent.click(form.getByRole('button', { name: 'Add tax' }));
    await waitFor(() => expect(svc.addTaxRate).toHaveBeenCalledWith('g1', { name: 'GST', pcm: 18000 }));
    expect(await within(taxBox()).findByText('GST 18% added. Now tick what charges it.')).toBeTruthy();
    // A new rate charges nothing: the box to tick what charges it opens under it by itself.
    expect(within(taxBox()).getByRole('group', { name: 'What charges GST 18%' })).toBeTruthy();
    fireEvent.click(within(within(taxBox()).getByRole('group', { name: 'What charges GST 18%' })).getByRole('button', { name: 'Cancel' }));
    // A new rate reaches what is made from now on, and the form says so.
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Edit GST' }));
    const change = within(within(taxBox()).getByRole('form', { name: 'Change tax' }));
    expect(change.getByLabelText('Rate (%)').value).toBe('18');
    expect(change.getByText('A new rate is charged on sales and bills from now on. Sales and bills already made keep the tax they were made with.')).toBeTruthy();
    fireEvent.change(change.getByLabelText('Rate (%)'), { target: { value: '12' } });
    fireEvent.click(change.getByRole('button', { name: 'Save tax' }));
    await waitFor(() => expect(svc.changeTaxRate).toHaveBeenCalledWith('g1', 'r2', { name: 'GST', pcm: 12000 }));
  });

  it('the Tax box: a rate in use says why it cannot go and sends nothing; one nothing charges is removed after the box is answered', async () => {
    const SPARE = { id: 'r3', name: 'Spare', pcm: 5000, products: 0, membershipTypes: 0, memberships: 0 };
    const HELD = { ...RATE, memberships: 3 };
    svc.get.mockResolvedValue(page({ tax: { included: false, rates: [SPARE, HELD] } }));
    svc.removeTaxRate.mockResolvedValue(page({ tax: { included: false, rates: [HELD] } }));
    open();
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Remove Sales tax' }));
    expect(within(taxBox()).getByRole('alert').textContent).toBe(
      "Sales tax can't be removed: it is charged on 2 products and 3 members' memberships. Untick it on those first. A membership keeps the tax it was sold with, so Sales tax can be removed once nobody holds one.",
    );
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'OK' }));
    expect(svc.removeTaxRate).not.toHaveBeenCalled();
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Remove Spare' }));
    expect(within(taxBox()).getByText('Remove Spare? Nothing charges it now. Sales and bills already made keep it.')).toBeTruthy();
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Keep it' }));
    expect(svc.removeTaxRate).not.toHaveBeenCalled();
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Remove Spare' }));
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(svc.removeTaxRate).toHaveBeenCalledWith('g1', 'r3'));
    expect(await within(taxBox()).findByText('Spare removed.')).toBeTruthy();
  });

  it("the Tax box: Choose what's taxed ticks what charges a rate, sends every one ticked, and says it in the same place", async () => {
    svc.chargeTaxRate.mockResolvedValue(page({ products: [TOWEL, product({ taxRateIds: [] })] }));
    open();
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(within(taxBox()).getByRole('button', { name: "Choose what's taxed with Sales tax" }));
    const box = within(within(taxBox()).getByRole('group', { name: 'What charges Sales tax 8.25%' }));
    expect(box.getByText('What do you charge Sales tax 8.25% on?')).toBeTruthy();
    expect(box.getByRole('checkbox', { name: 'Towel' }).checked).toBe(true);
    expect(box.getByRole('checkbox', { name: 'Water' }).checked).toBe(true);
    fireEvent.click(box.getByRole('checkbox', { name: 'Water' }));
    fireEvent.click(box.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.chargeTaxRate).toHaveBeenCalledWith('g1', 'r1', { use: 'products', ids: ['p-towel'] }));
    expect(await within(taxBox()).findByText('Sales tax 8.25% is now charged on Towel.')).toBeTruthy();
    expect(within(taxBox()).queryByRole('group', { name: 'What charges Sales tax 8.25%' })).toBeNull();
  });

  // Kd, 2026-12-26: one Taxes box, the same on Sell and Memberships and nowhere else. Its first part is what the top of
  // every receipt shows (the business's own tax number, its registered name, its licence numbers); then the taxes.
  const OWN_TAX = { ...RATE, id: 'r2', name: 'kjgkjhk', pcm: 6000, products: 0 };
  const HST = { ...RATE, name: 'HST', pcm: 13000 };
  const GST_NUMBER = { kind: 'gst_hst', label: null, value: '123456789 RT0001', taxRateId: null };
  const OWN_NUMBER = { kind: 'other', label: 'kjgkjhk number', value: '555', taxRateId: 'r2' };
  const taxed = (rates, numbers, canNumber = true) => page({ tax: { included: false, rates, numbers, canNumber } });
  const inBox = () => within(taxBox());
  const typeIn = (label, value) => fireEvent.change(inBox().getByLabelText(label), { target: { value } });

  it('the Tax box: each tax shows its number, one with none has the button that adds it, and it is on the row once saved', async () => {
    svc.get.mockResolvedValue(taxed([HST, OWN_TAX], [GST_NUMBER]));
    svc.changeTaxRate.mockResolvedValue(taxed([HST, OWN_TAX], [GST_NUMBER, OWN_NUMBER]));
    open({ ...ORG, country: 'CA' });
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(top().getByText('GST/HST number 123456789 RT0001')).toBeTruthy();
    expect(inBox().getAllByTestId('tax-rate-number')[0].textContent).toBe('GST/HST number 123456789 RT0001');
    fireEvent.click(inBox().getByRole('button', { name: 'Add the tax number of kjgkjhk' }));
    expect(document.activeElement).toBe(inBox().getByLabelText('Tax number'));
    expect(inBox().getByText('Leave it empty if this tax has no number.')).toBeTruthy();
    typeIn('Tax number', ' 555 ');
    expect(inBox().getByText('Your receipts call it "kjgkjhk number".')).toBeTruthy();
    fireEvent.click(inBox().getByRole('button', { name: 'Save tax' }));
    await waitFor(() => expect(svc.changeTaxRate).toHaveBeenCalledWith('g1', 'r2', { name: 'kjgkjhk', pcm: 6000, number: '555', numberWas: null }));
    expect(await inBox().findByText('kjgkjhk number 555')).toBeTruthy();
    expect(inBox().getByText("Saved. New receipts show it. Receipts you've already given don't change.")).toBeTruthy();
    expect(inBox().queryByRole('link')).toBeNull();
  });

  it('the Tax box: a new tax asks its name, rate and number together, and a Social Security number stops it', async () => {
    svc.get.mockResolvedValue(taxed([], []));
    svc.addTaxRate.mockResolvedValue(taxed([RATE], [{ kind: 'us_tax_id', label: null, value: '94-2404110', taxRateId: null }]));
    open({ ...ORG, country: 'US' });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(inBox().getByRole('button', { name: 'Add a tax' }));
    typeIn('Tax name', 'Sales tax');
    typeIn('Rate (%)', '8.25');
    // Named, the box is called what the receipt calls it.
    typeIn('Tax ID', '078-05-1120');
    fireEvent.click(inBox().getByRole('button', { name: 'Add tax' }));
    expect(inBox().getByText(TAX_DETAILS_WORDS.social_security)).toBeTruthy();
    expect(svc.addTaxRate).not.toHaveBeenCalled();
    typeIn('Tax ID', '94-2404110');
    fireEvent.click(inBox().getByRole('button', { name: 'Add tax' }));
    await waitFor(() => expect(svc.addTaxRate).toHaveBeenCalledWith('g1', { name: 'Sales tax', pcm: 8250, number: '94-2404110', numberWas: null }));
    expect(await top().findByText('Tax ID 94-2404110')).toBeTruthy();
    expect(inBox().getAllByTestId('tax-rate-number').map((r) => r.textContent)).toEqual(['Tax ID 94-2404110']);
  });

  it('the Tax box: staff who may not change tax numbers read them, are asked for none, and are told who can', async () => {
    svc.get.mockResolvedValue(taxed([HST, OWN_TAX], [GST_NUMBER], false));
    open({ ...ORG, country: 'CA', taxDetails: null, staffRole: 'manager', privileges: ORG.privileges.filter((p) => p !== 'org.manage') });
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(top().getByText('GST/HST number 123456789 RT0001')).toBeTruthy();
    expect(inBox().getAllByTestId('tax-rate-number')[0].textContent).toBe('GST/HST number 123456789 RT0001');
    expect(inBox().queryByRole('button', { name: 'Add the tax number of kjgkjhk' })).toBeNull();
    expect(inBox().getByText("Changing the numbers on receipts isn't part of your role. Ask the owner to change them.")).toBeTruthy();
    expect(top().queryAllByRole('button')).toHaveLength(0);
    fireEvent.click(inBox().getByRole('button', { name: 'Edit HST' }));
    expect(inBox().queryByLabelText('Tax number')).toBeNull();
  });

  const PLAIN = [{ kind: 'other', label: 'KNLKNLKN', value: '789789', taxRateId: null }, { kind: 'other', label: 'TEST', value: '1', taxRateId: null }];
  const top = () => within(inBox().getByRole('group', { name: 'Shown on every receipt' }));
  const GSTIN = { kind: 'gstin', label: null, value: '27AAACI4798L3ZW', taxRateId: null };
  const CGST = { ...RATE, id: 'r-cgst', name: 'CGST', pcm: 2500, products: 0 };
  const SGST = { ...RATE, id: 'r-sgst', name: 'SGST', pcm: 2500, products: 0 };

  it("the worst thing: the business's own number is typed once, every tax that shares it shows it, and removing a tax leaves it", async () => {
    // As the server sends them: the details in the shape an installed app knows, India's answer beside them.
    const none = { registeredName: null, numbers: [] };
    svc.get.mockResolvedValue(taxed([], []));
    open({ ...ORG, country: 'IN', taxDetails: none });
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(top().getByText('GSTIN: not added')).toBeTruthy();
    expect(top().getByText('Receipts that charge GST should show your GSTIN.')).toBeTruthy();
    fireEvent.click(top().getByRole('button', { name: 'Set up GST' }));
    // The GSTIN is asked once the business has said Yes, with the one tick for the composition scheme.
    expect(top().queryByLabelText('GSTIN')).toBeNull();
    fireEvent.click(top().getByRole('radio', { name: /^Yes/ }));
    expect(top().getByRole('checkbox', { name: /^My business is under the composition scheme/ }).checked).toBe(false);
    fireEvent.change(top().getByLabelText('GSTIN'), { target: { value: '27AAACI4798L3ZX' } });
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    expect(top().getByText(TAX_DETAILS_WORDS.gstin_wrong)).toBeTruthy();
    expect(orgApi.updateOrg).not.toHaveBeenCalled();
    fireEvent.change(top().getByLabelText('GSTIN'), { target: { value: '27aaaci4798l3zw' } });
    fireEvent.change(top().getByLabelText('Registered name'), { target: { value: 'Shakti Fitness Private Limited' } });
    const now = { registeredName: 'Shakti Fitness Private Limited', numbers: [GSTIN], gstRegistration: 'registered' };
    orgApi.updateOrg.mockResolvedValue({ data: { taxDetails: { registeredName: now.registeredName, numbers: now.numbers }, gstRegistration: 'registered' } });
    svc.get.mockResolvedValue(taxed([CGST, SGST], [GSTIN]));
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgApi.updateOrg).toHaveBeenCalledWith('g1', { taxDetails: { ...now, was: { ...none, gstRegistration: null } } }));
    expect(await top().findByText('GSTIN 27AAACI4798L3ZW')).toBeTruthy();
    expect(top().getByText('Registered name: Shakti Fitness Private Limited')).toBeTruthy();
    expect(top().getByTestId('gst-registration').textContent).toBe('Registered for GST. Your customers get a tax invoice.');
    // Both taxes show the one number; neither is said to take it away.
    expect(inBox().getAllByTestId('tax-rate-number').map((r) => r.textContent)).toEqual(['GSTIN 27AAACI4798L3ZW', 'GSTIN 27AAACI4798L3ZW']);
    svc.removeTaxRate.mockResolvedValue(taxed([SGST], [GSTIN]));
    fireEvent.click(inBox().getByRole('button', { name: 'Remove CGST' }));
    expect(inBox().getByText(/^Remove CGST\?/).textContent).not.toMatch(/GSTIN/);
    fireEvent.click(inBox().getByRole('button', { name: 'Remove' }));
    expect(await inBox().findByText('CGST removed.')).toBeTruthy();
    expect(top().getByText('GSTIN 27AAACI4798L3ZW')).toBeTruthy();
  });

  it("the Tax box: taking the business's own number off asks first, and says every tax that shows it will show none", async () => {
    const taxDetails = { registeredName: null, numbers: [GST_NUMBER], gstRegistration: null };
    svc.get.mockResolvedValue(taxed([HST], [GST_NUMBER]));
    open({ ...ORG, country: 'CA', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(top().getByRole('button', { name: 'Edit GST/HST number' }));
    expect(top().getByRole('button', { name: 'Save' }).disabled).toBe(true);
    fireEvent.change(top().getByLabelText('GST/HST number'), { target: { value: '' } });
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    expect(top().getByText("Remove GST/HST number 123456789 RT0001 from your receipts? Every tax that shows it will show no number. Receipts you've already given keep it.")).toBeTruthy();
    expect(orgApi.updateOrg).not.toHaveBeenCalled();
    const now = { registeredName: null, numbers: [], gstRegistration: null };
    orgApi.updateOrg.mockResolvedValue({ data: { taxDetails: now } });
    svc.get.mockResolvedValue(taxed([HST], []));
    fireEvent.click(top().getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(orgApi.updateOrg).toHaveBeenCalledWith('g1', { taxDetails: { ...now, was: taxDetails } }));
    expect(await top().findByText('GST/HST number: not added')).toBeTruthy();
    // What is said is that it was removed, never that new receipts show it.
    expect(top().getByText("GST/HST number 123456789 RT0001 removed. New receipts won't show it. Receipts you've already given keep it.")).toBeTruthy();
    expect(top().queryByText(/New receipts show it/)).toBeNull();
  });

  it("the Tax box: the business's own number emptied in a tax's form stays, and the form says where it is removed", async () => {
    const taxDetails = { registeredName: null, numbers: [GSTIN], gstRegistration: null };
    svc.get.mockResolvedValue(taxed([CGST, SGST], [GSTIN]));
    open({ ...ORG, country: 'IN', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(inBox().getByRole('button', { name: 'Edit CGST' }));
    const form = () => within(inBox().getByRole('form', { name: 'Change tax' }));
    expect(form().getByLabelText('GSTIN').value).toBe('27AAACI4798L3ZW');
    expect(form().queryByText(/No number yet/)).toBeNull();
    fireEvent.change(form().getByLabelText('GSTIN'), { target: { value: '' } });
    expect(form().getByText(/Your GSTIN stays on your receipts\. To remove it, press Edit beside it under "Shown on every receipt"\./)).toBeTruthy();
    expect(form().queryByText(/No number yet/)).toBeNull();
    svc.changeTaxRate.mockResolvedValue(taxed([CGST, SGST], [GSTIN]));
    fireEvent.click(form().getByRole('button', { name: 'Save tax' }));
    await waitFor(() => expect(svc.changeTaxRate).toHaveBeenCalledWith('g1', CGST.id, { name: 'CGST', pcm: 2500 }));
    expect(await inBox().findByText('Saved.')).toBeTruthy();
    expect(inBox().queryByText(/removed/)).toBeNull();
    expect(top().getByText('GSTIN 27AAACI4798L3ZW')).toBeTruthy();
  });

  it("the Tax box: a tax's form sends the number it opened with, says a number of its own was removed, and reads the newest when it was changed on another page", async () => {
    const FEE = { ...RATE, id: 'r-fee', name: 'Bottle fee', pcm: 1000, products: 0 };
    const feeNumber = { kind: 'other', label: 'Bottle fee number', value: '555', taxRateId: FEE.id };
    svc.get.mockResolvedValue(taxed([FEE, HST], [GST_NUMBER, feeNumber]));
    open({ ...ORG, country: 'CA', taxDetails: { registeredName: null, numbers: [GST_NUMBER, feeNumber] } });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(inBox().getByRole('button', { name: 'Edit Bottle fee' }));
    const form = () => within(inBox().getByRole('form', { name: 'Change tax' }));
    fireEvent.change(form().getByLabelText('Tax number'), { target: { value: '777' } });
    svc.changeTaxRate.mockRejectedValueOnce(Object.assign(new Error('moved'), { response: { status: 409, data: { error: 'tax_moved_on', message: 'Your tax numbers were changed on another page. Check them here, then save again.' } } }));
    const newer = { ...feeNumber, value: '666' };
    svc.get.mockResolvedValue(taxed([FEE, HST], [GST_NUMBER, newer]));
    fireEvent.click(form().getByRole('button', { name: 'Save tax' }));
    await waitFor(() => expect(svc.changeTaxRate).toHaveBeenLastCalledWith('g1', FEE.id, { name: 'Bottle fee', pcm: 1000, number: '777', numberWas: '555' }));
    expect(await inBox().findByText('Your tax numbers were changed on another page. Check them here, then save again.')).toBeTruthy();
    // What was typed stays; pressed again, it is sent against the newest.
    expect(form().getByLabelText('Tax number').value).toBe('777');
    fireEvent.change(form().getByLabelText('Tax number'), { target: { value: '' } });
    svc.changeTaxRate.mockResolvedValue(taxed([FEE, HST], [GST_NUMBER]));
    fireEvent.click(form().getByRole('button', { name: 'Save tax' }));
    await waitFor(() => expect(svc.changeTaxRate).toHaveBeenLastCalledWith('g1', FEE.id, { name: 'Bottle fee', pcm: 1000, number: '', numberWas: '666' }));
    expect(await inBox().findByText("Bottle fee number 666 removed. New receipts won't show it. Receipts you've already given keep it.")).toBeTruthy();
    expect(inBox().queryByText(/New receipts show it/)).toBeNull();
  });

  // The re-check, H6: Sell reads again whenever the window is come back to, so what a form is judged against is what
  // it OPENED with, never what the page holds when Save is pressed.
  it("the Tax box: a form left open while the window was away never puts an old number or name back: a tax's, and the top part's", async () => {
    const taxDetails = { registeredName: 'Iron House Inc.', numbers: [GST_NUMBER], gstRegistration: null };
    svc.get.mockResolvedValue(taxed([HST], [GST_NUMBER]));
    open({ ...ORG, country: 'CA', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(inBox().getByRole('button', { name: 'Edit HST' }));
    const form = () => within(inBox().getByRole('form', { name: 'Change tax' }));
    fireEvent.change(form().getByLabelText('GST/HST number'), { target: { value: '111111111 RT0009' } });
    // Another page saves a newer number; this window gets the focus back and reads it.
    const newer = { ...GST_NUMBER, value: '222222222 RT0001' };
    svc.get.mockResolvedValue(taxed([HST], [newer]));
    const reads = svc.get.mock.calls.length;
    fireEvent.focus(window);
    await waitFor(() => expect(svc.get.mock.calls.length).toBeGreaterThan(reads));
    await waitFor(() => expect(top().getByText('GST/HST number 222222222 RT0001')).toBeTruthy());
    svc.changeTaxRate.mockRejectedValueOnce(Object.assign(new Error('moved'), { response: { status: 409, data: { error: 'tax_moved_on', message: 'Your tax numbers were changed on another page. Check them here, then save again.' } } }));
    fireEvent.click(form().getByRole('button', { name: 'Save tax' }));
    await waitFor(() => expect(svc.changeTaxRate).toHaveBeenLastCalledWith('g1', HST.id, { name: 'HST', pcm: HST.pcm, number: '111111111 RT0009', numberWas: GST_NUMBER.value }));
    expect(await inBox().findByText('Your tax numbers were changed on another page. Check them here, then save again.')).toBeTruthy();
    // Pressed again knowing the newest, it is sent against the newest.
    svc.changeTaxRate.mockResolvedValue(taxed([HST], [{ ...GST_NUMBER, value: '111111111 RT0009' }]));
    await waitFor(async () => {
      fireEvent.click(form().getByRole('button', { name: 'Save tax' }));
      await waitFor(() => expect(svc.changeTaxRate).toHaveBeenLastCalledWith('g1', HST.id, { name: 'HST', pcm: HST.pcm, number: '111111111 RT0009', numberWas: '222222222 RT0001' }), { timeout: 300 });
    });
  });

  it('the Tax box: the top form left open while the window was away is judged against what it opened with', async () => {
    const taxDetails = { registeredName: null, numbers: [GST_NUMBER], gstRegistration: null };
    svc.get.mockResolvedValue(taxed([HST], [GST_NUMBER]));
    open({ ...ORG, country: 'CA', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(top().getByRole('button', { name: 'Edit GST/HST number' }));
    fireEvent.change(top().getByLabelText('GST/HST number'), { target: { value: '111111111 RT0009' } });
    const newer = { ...GST_NUMBER, value: '222222222 RT0001' };
    svc.get.mockResolvedValue(taxed([HST], [newer]));
    const reads = svc.get.mock.calls.length;
    fireEvent.focus(window);
    await waitFor(() => expect(svc.get.mock.calls.length).toBeGreaterThan(reads));
    await waitFor(() => expect(inBox().getByTestId('tax-rate-number').textContent).toBe('GST/HST number 222222222 RT0001'));
    orgApi.updateOrg.mockRejectedValueOnce(Object.assign(new Error('moved'), { response: { status: 409, data: { error: 'tax_moved_on', message: 'Your tax numbers were changed on another page. Check them here, then save again.' } } }));
    // The other page saved a registered name too.
    const theirs = { registeredName: 'Changed Inc.', numbers: [newer], gstRegistration: null };
    orgApi.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, country: 'CA', taxDetails: theirs }], formerOrgs: [] } });
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgApi.updateOrg).toHaveBeenCalledWith('g1', { taxDetails: { registeredName: null, numbers: [{ ...GST_NUMBER, value: '111111111 RT0009' }], gstRegistration: null, was: taxDetails } }));
    expect(await top().findByText('Your tax numbers were changed on another page. Check them here, then save again.')).toBeTruthy();
    expect(top().getByLabelText('GST/HST number').value).toBe('111111111 RT0009');
    // The second re-check: the box nobody typed in takes the newest, so Save again keeps the other page's name.
    await waitFor(() => expect(top().getByLabelText('Registered name').value).toBe('Changed Inc.'));
    const mine = { registeredName: 'Changed Inc.', numbers: [{ ...GST_NUMBER, value: '111111111 RT0009' }], gstRegistration: null };
    orgApi.updateOrg.mockResolvedValue({ data: { taxDetails: mine } });
    svc.get.mockResolvedValue(taxed([HST], mine.numbers));
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgApi.updateOrg).toHaveBeenLastCalledWith('g1', { taxDetails: { ...mine, was: theirs } }));
    expect(await top().findByText("Saved. New receipts show it. Receipts you've already given don't change.")).toBeTruthy();
    expect(top().queryByText(/removed/)).toBeNull();
  });

  it('the Tax box: only the registered name taken off is said to be removed', async () => {
    const taxDetails = { registeredName: 'Iron House Inc.', numbers: [GST_NUMBER], gstRegistration: null };
    svc.get.mockResolvedValue(taxed([HST], [GST_NUMBER]));
    open({ ...ORG, country: 'CA', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(top().getByRole('button', { name: 'Edit GST/HST number' }));
    fireEvent.change(top().getByLabelText('Registered name'), { target: { value: '' } });
    orgApi.updateOrg.mockResolvedValue({ data: { taxDetails: { registeredName: null, numbers: [GST_NUMBER] } } });
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    expect(await top().findByText("Registered name removed. New receipts won't show it. Receipts you've already given keep it.")).toBeTruthy();
    expect(top().queryByText(/New receipts show it/)).toBeNull();
  });

  it('the Tax box: a tax named with a Social Security number is refused before it is sent', async () => {
    svc.get.mockResolvedValue(taxed([], []));
    open({ ...ORG, country: 'US', taxDetails: { registeredName: null, numbers: [] } });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(inBox().getByRole('button', { name: 'Add a tax' }));
    const form = () => within(inBox().getByRole('form', { name: 'Add a tax' }));
    fireEvent.change(form().getByLabelText('Tax name'), { target: { value: 'SSN 078-05-1120' } });
    fireEvent.change(form().getByLabelText(/Rate/), { target: { value: '5' } });
    fireEvent.click(form().getByRole('button', { name: 'Add tax' }));
    expect(form().getByText('This looks like a Social Security number. It must never be on a receipt. Take it out of the name.')).toBeTruthy();
    expect(svc.addTaxRate).not.toHaveBeenCalled();
    // The registered name and a licence's name, the same.
    fireEvent.click(form().getByRole('button', { name: 'Cancel' }));
    fireEvent.click(top().getByRole('button', { name: 'Add a licence number' }));
    fireEvent.change(top().getByLabelText('Name on the receipt'), { target: { value: '078-05-1120' } });
    fireEvent.change(top().getByLabelText('Number'), { target: { value: 'John Smith' } });
    fireEvent.click(top().getByRole('button', { name: 'Add licence number' }));
    expect(top().getByText(TAX_DETAILS_WORDS.name_social_security)).toBeTruthy();
    expect(orgApi.updateOrg).not.toHaveBeenCalled();
  });

  it('the Tax box: a licence number is added, changed and removed there, and each is said to be no tax', async () => {
    const taxDetails = { registeredName: 'Iron House Inc.', numbers: [GST_NUMBER, ...PLAIN], gstRegistration: null };
    svc.get.mockResolvedValue(taxed([HST], taxDetails.numbers));
    open({ ...ORG, country: 'CA', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(top().getAllByTestId('number-with-no-tax').map((r) => r.textContent)).toEqual([expect.stringContaining('KNLKNLKN 789789A licence number. Not a tax.'), expect.stringContaining('TEST 1A licence number. Not a tax.')]);
    fireEvent.click(top().getByRole('button', { name: 'Edit TEST' }));
    expect(top().getByRole('button', { name: 'Save' }).disabled).toBe(true);
    fireEvent.change(top().getByLabelText('Name on the receipt'), { target: { value: 'Business license' } });
    const license = { kind: 'other', label: 'Business license', value: '1', taxRateId: null };
    const now = { ...taxDetails, numbers: [GST_NUMBER, PLAIN[0], license] };
    orgApi.updateOrg.mockResolvedValue({ data: { taxDetails: now } });
    svc.get.mockResolvedValue(taxed([HST], now.numbers));
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgApi.updateOrg).toHaveBeenCalledWith('g1', { taxDetails: { ...now, was: taxDetails } }));
    expect(await top().findByText("Saved. New receipts show it. Receipts you've already given don't change.")).toBeTruthy();
    // The next change is judged against what was just saved, not what the page first read.
    const left = { ...taxDetails, numbers: [GST_NUMBER, license] };
    orgApi.updateOrg.mockResolvedValue({ data: { taxDetails: left } });
    svc.get.mockResolvedValue(taxed([HST], left.numbers));
    fireEvent.click(top().getByRole('button', { name: 'Remove KNLKNLKN' }));
    expect(top().getByText("Remove KNLKNLKN 789789? New receipts won't show it. Receipts you've already given keep it.")).toBeTruthy();
    fireEvent.click(top().getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(orgApi.updateOrg).toHaveBeenLastCalledWith('g1', { taxDetails: { ...left, was: now } }));
    expect(await top().findByText("KNLKNLKN 789789 removed. New receipts won't show it. Receipts you've already given keep it.")).toBeTruthy();
    expect(top().getAllByTestId('number-with-no-tax').map((r) => r.textContent).join(' ')).not.toMatch(/789789/);
    // One more, by its own button: said to be printed on every receipt and not a tax; a tax number's name is refused.
    fireEvent.click(top().getByRole('button', { name: 'Add a licence number' }));
    const add = () => within(top().getByRole('form', { name: 'Add a licence number' }));
    expect(add().getByText(/printed at the top of every receipt/i)).toBeTruthy();
    fireEvent.change(add().getByLabelText('Name on the receipt'), { target: { value: 'QST number' } });
    fireEvent.change(add().getByLabelText('Number'), { target: { value: '1234567890 TQ0001' } });
    fireEvent.click(add().getByRole('button', { name: 'Add licence number' }));
    expect(add().getByText(TAX_DETAILS_WORDS.label_is_tax_number)).toBeTruthy();
    expect(orgApi.updateOrg).toHaveBeenCalledTimes(2);
    fireEvent.change(add().getByLabelText('Name on the receipt'), { target: { value: 'Health permit' } });
    const permit = { kind: 'other', label: 'Health permit', value: '1234567890 TQ0001', taxRateId: null };
    const more = { ...left, numbers: [...left.numbers, permit] };
    orgApi.updateOrg.mockResolvedValue({ data: { taxDetails: more } });
    svc.get.mockResolvedValue(taxed([HST], more.numbers));
    fireEvent.click(add().getByRole('button', { name: 'Add licence number' }));
    await waitFor(() => expect(orgApi.updateOrg).toHaveBeenLastCalledWith('g1', { taxDetails: { ...more, was: left } }));
    expect(await top().findByText('Health permit added. New receipts show it.')).toBeTruthy();
  });

  it('the Tax box: the numbers changed on another page meanwhile: the refusal is said, the newest is read, and what was typed stays', async () => {
    const taxDetails = { registeredName: null, numbers: [GST_NUMBER, PLAIN[0]] };
    svc.get.mockResolvedValue(taxed([HST], taxDetails.numbers));
    open({ ...ORG, country: 'CA', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(top().getByRole('button', { name: 'Edit KNLKNLKN' }));
    fireEvent.change(top().getByLabelText('Number'), { target: { value: '42' } });
    orgApi.updateOrg.mockRejectedValue(Object.assign(new Error('moved'), { response: { status: 409, data: { error: 'tax_moved_on', message: 'Somebody changed these numbers while you had them open.' } } }));
    const reads = svc.get.mock.calls.length;
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    expect(await top().findByText('Somebody changed these numbers while you had them open.')).toBeTruthy();
    expect(svc.get.mock.calls.length).toBe(reads + 1);
    expect(top().getByLabelText('Number').value).toBe('42');
  });

  it('the Tax box: the licence somebody has open was changed on another page: its form closes, the list says why, and every button works again', async () => {
    const taxDetails = { registeredName: null, numbers: [GST_NUMBER, ...PLAIN] };
    svc.get.mockResolvedValue(taxed([HST], taxDetails.numbers));
    open({ ...ORG, country: 'CA', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(top().getByRole('button', { name: 'Edit KNLKNLKN' }));
    fireEvent.change(top().getByLabelText('Number'), { target: { value: '42' } });
    orgApi.updateOrg.mockRejectedValue(Object.assign(new Error('moved'), { response: { status: 409, data: { error: 'tax_moved_on', message: 'Your tax numbers were changed on another page. Check them here, then save again.' } } }));
    // The newest list no longer has that line: another page renamed it.
    const renamed = { ...PLAIN[0], label: 'Trade licence' };
    svc.get.mockResolvedValue(taxed([HST], [GST_NUMBER, renamed, PLAIN[1]]));
    fireEvent.click(top().getByRole('button', { name: 'Save' }));
    expect(await top().findByText('Your tax numbers were changed on another page. Check them here, then save again.')).toBeTruthy();
    expect(top().getByText('Trade licence 789789')).toBeTruthy();
    expect(top().queryByRole('form')).toBeNull();
    for (const name of ['Edit GST/HST number', 'Edit Trade licence', 'Remove Trade licence', 'Edit TEST', 'Add a licence number']) {
      expect(top().getByRole('button', { name }).disabled, name).toBe(false);
    }
    // The next thing pressed opens, and the line about the last one is gone.
    fireEvent.click(top().getByRole('button', { name: 'Edit Trade licence' }));
    expect(top().getByLabelText('Number').value).toBe('789789');
    expect(top().queryByText(/changed on another page/)).toBeNull();
  });

  it("the Tax box: staff who may change the business's details and not its taxes still change the numbers on receipts", async () => {
    const taxDetails = { registeredName: null, numbers: [GST_NUMBER, ...PLAIN] };
    svc.get.mockResolvedValue({ ...taxed([HST], taxDetails.numbers), canManage: false });
    open({ ...ORG, country: 'CA', taxDetails });
    await screen.findByRole('tab', { name: /^Tax/ });
    for (const name of ['Edit GST/HST number', 'Edit TEST', 'Remove TEST', 'Add a licence number']) expect(top().getByRole('button', { name }).disabled, name).toBe(false);
    expect(inBox().queryByRole('button', { name: 'Add a tax' })).toBeNull();
    expect(inBox().queryByText(/isn't part of your role/)).toBeNull();
  });

  it('the Tax box: staff who may not change the numbers read them with no buttons', async () => {
    svc.get.mockResolvedValue(taxed([HST], [GST_NUMBER, ...PLAIN], false));
    open({ ...ORG, country: 'CA', taxDetails: null, staffRole: 'manager', privileges: ORG.privileges.filter((p) => p !== 'org.manage') });
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(top().getByText('GST/HST number 123456789 RT0001')).toBeTruthy();
    expect(top().getAllByTestId('number-with-no-tax')).toHaveLength(2);
    expect(top().queryAllByRole('button')).toHaveLength(0);
  });

  it('the Tax box: with five licence numbers Add is off and says why', async () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ kind: 'other', label: `Licence ${String(i)}`, value: String(i), taxRateId: null }));
    svc.get.mockResolvedValue(taxed([HST], [GST_NUMBER, ...five]));
    open({ ...ORG, country: 'CA', taxDetails: { registeredName: null, numbers: [GST_NUMBER, ...five] } });
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(top().getByRole('button', { name: 'Add a licence number' }).disabled).toBe(true);
    expect(top().getByText('Your receipts can show 5 licence numbers. Remove one first.')).toBeTruthy();
  });

  it("the Tax box: removing a tax says its own number goes too; the business's own number is not said to", async () => {
    svc.get.mockResolvedValue(taxed([HST, OWN_TAX, { ...OWN_TAX, id: 'r3', name: 'GST' }], [GST_NUMBER, OWN_NUMBER]));
    svc.removeTaxRate.mockResolvedValue(taxed([HST], [GST_NUMBER]));
    open({ ...ORG, country: 'CA' });
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(inBox().getByRole('button', { name: 'Remove GST' }));
    expect(inBox().getByText('Remove GST? Nothing charges it now. Sales and bills already made keep it.')).toBeTruthy();
    fireEvent.click(inBox().getByRole('button', { name: 'Keep it' }));
    fireEvent.click(inBox().getByRole('button', { name: 'Remove kjgkjhk' }));
    expect(inBox().getByText('Remove kjgkjhk? Nothing charges it now. Sales and bills already made keep it. kjgkjhk number 555 comes off new receipts too.')).toBeTruthy();
    fireEvent.click(inBox().getByRole('button', { name: 'Remove' }));
    expect(await inBox().findByText('kjgkjhk removed.')).toBeTruthy();
    expect(inBox().queryByText(/kjgkjhk number/)).toBeNull();
  });

  it('the Tax box: products and memberships are ticked in one box, and Save pressed again after a failure sends only the half not saved', async () => {
    const GOLD = { id: 'mt-gold', name: 'Gold Monthly', taxRateIds: [] };
    const productsSaved = page({ products: [TOWEL, product({ taxRateIds: [] })], membershipTypes: [GOLD] });
    svc.get.mockResolvedValue(page({ membershipTypes: [GOLD] }));
    svc.chargeTaxRate.mockResolvedValueOnce(productsSaved).mockRejectedValueOnce(new Error('offline'));
    open();
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(within(taxBox()).getByRole('button', { name: "Choose what's taxed with Sales tax" }));
    const box = () => within(within(taxBox()).getByRole('group', { name: 'What charges Sales tax 8.25%' }));
    expect(within(box().getByRole('group', { name: 'Products' })).getAllByRole('checkbox')).toHaveLength(2);
    expect(within(box().getByRole('group', { name: 'Memberships' })).getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.click(box().getByRole('checkbox', { name: 'Water' }));
    fireEvent.click(box().getByRole('checkbox', { name: 'Gold Monthly' }));
    fireEvent.click(box().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.chargeTaxRate).toHaveBeenCalledTimes(2));
    expect(await box().findByRole('alert')).toBeTruthy();
    expect(box().getByRole('checkbox', { name: 'Gold Monthly' }).checked).toBe(true);
    svc.chargeTaxRate.mockResolvedValueOnce({ ...productsSaved, membershipTypes: [{ ...GOLD, taxRateIds: ['r1'] }] });
    fireEvent.click(box().getByRole('button', { name: 'Save' }));
    expect(await within(taxBox()).findByText('Sales tax 8.25% is now charged on Towel, Gold Monthly.')).toBeTruthy();
    expect(svc.chargeTaxRate.mock.calls).toEqual([
      ['g1', 'r1', { use: 'products', ids: ['p-towel'] }],
      ['g1', 'r1', { use: 'memberships', ids: ['mt-gold'] }],
      ['g1', 'r1', { use: 'memberships', ids: ['mt-gold'] }],
    ]);
  });

  it('the Tax box: how the tax is charged is saved on its own, and says it is saved', async () => {
    svc.saveTaxMode.mockResolvedValue(page({ tax: { included: true, rates: [RATE] } }));
    open();
    await screen.findByRole('tab', { name: /^Tax/ });
    const save = within(taxBox()).getByRole('button', { name: 'Save' });
    expect(save.disabled).toBe(true);
    fireEvent.click(within(taxBox()).getByLabelText(/Already included in the price/));
    expect(within(taxBox()).getByText('Not saved yet.')).toBeTruthy();
    fireEvent.click(save);
    await waitFor(() => expect(svc.saveTaxMode).toHaveBeenCalledWith('g1', { included: true }));
    expect(await within(taxBox()).findByText('Saved. New sales and new memberships use this. Members who already hold a membership keep how it was sold.')).toBeTruthy();
    expect(within(taxBox()).getByText('Your prices include the tax. Each sale and each bill shows how much of it is tax.')).toBeTruthy();
  });

  it('a product ticks its taxes, and a rate added from inside its form is ticked there at once (18b-v-a)', async () => {
    const GST = { id: 'r2', name: 'GST', pcm: 18000, products: 0, membershipTypes: 0, memberships: 0 };
    svc.addTaxRate.mockResolvedValue(page({ tax: { included: false, rates: [GST, RATE] } }));
    svc.addProduct.mockResolvedValue(page());
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    fireEvent.click(within(products()).getByRole('button', { name: 'Add a product' }));
    const form = within(screen.getByRole('form', { name: 'Add a product' }));
    // The gym's one rate is ticked to start with; every rate of the gym is a tick box.
    const taxes = within(form.getByRole('group', { name: 'Tax' }));
    expect(taxes.getAllByRole('checkbox').map((c) => [c.closest('label').textContent, c.checked])).toEqual([['Sales tax 8.25%', true]]);
    fireEvent.click(form.getByRole('button', { name: 'Add a tax' }));
    const rate = within(form.getByRole('group', { name: 'Add a tax' }));
    fireEvent.change(rate.getByLabelText('Tax name'), { target: { value: 'GST' } });
    fireEvent.change(rate.getByLabelText('Rate (%)'), { target: { value: '18' } });
    fireEvent.click(rate.getByRole('button', { name: 'Add tax' }));
    await waitFor(() => expect(svc.addTaxRate).toHaveBeenCalledWith('g1', { name: 'GST', pcm: 18000 }));
    await waitFor(() => expect(taxes.getByRole('checkbox', { name: 'GST 18%' }).checked).toBe(true));
    expect(taxes.getByRole('checkbox', { name: 'Sales tax 8.25%' }).checked).toBe(true);
    expect(taxes.getByText('Together: 26.25%')).toBeTruthy();
    expect(svc.addProduct).not.toHaveBeenCalled();
    // Only GST on this one: untick the other.
    fireEvent.click(taxes.getByRole('checkbox', { name: 'Sales tax 8.25%' }));
    expect(taxes.queryByText(/^Together/)).toBeNull();
    fireEvent.change(form.getByLabelText('Product name'), { target: { value: 'Shake' } });
    fireEvent.change(form.getByLabelText('Price in USD'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(svc.addProduct).toHaveBeenCalledWith('g1', { name: 'Shake', priceMinor: 400, taxRateIds: ['r2'], stock: null }));
  });

  it("a product with several taxes sends them in the order they were ticked, and taxes past 30% together are said before anything is sent (18b-v-a)", async () => {
    const GST = { id: 'r2', name: 'GST', pcm: 5000, products: 0, membershipTypes: 0, memberships: 0 };
    const QST = { id: 'r3', name: 'QST', pcm: 9975, products: 0, membershipTypes: 0, memberships: 0 };
    const BIG = { id: 'r4', name: 'State tax', pcm: 25000, products: 0, membershipTypes: 0, memberships: 0 };
    svc.get.mockResolvedValue(page({ tax: { included: false, rates: [GST, QST, RATE, BIG] } }));
    svc.addProduct.mockResolvedValue(page());
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    fireEvent.click(within(products()).getByRole('button', { name: 'Add a product' }));
    const form = within(screen.getByRole('form', { name: 'Add a product' }));
    const taxes = within(form.getByRole('group', { name: 'Tax' }));
    // Several rates: none ticked to start with.
    expect(taxes.getAllByRole('checkbox').filter((c) => c.checked)).toHaveLength(0);
    fireEvent.change(form.getByLabelText('Product name'), { target: { value: 'Day pass' } });
    fireEvent.change(form.getByLabelText('Price in USD'), { target: { value: '100' } });
    fireEvent.click(taxes.getByRole('checkbox', { name: 'QST 9.975%' }));
    fireEvent.click(taxes.getByRole('checkbox', { name: 'State tax 25%' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(taxes.getByText("These taxes come to 34.975% together. A product's taxes can come to 30% at most. Untick one.")).toBeTruthy();
    expect(svc.addProduct).not.toHaveBeenCalled();
    fireEvent.click(taxes.getByRole('checkbox', { name: 'State tax 25%' }));
    fireEvent.click(taxes.getByRole('checkbox', { name: 'GST 5%' }));
    expect(taxes.getByText('Together: 14.975%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    // Ticked QST, then GST: sent in that order, the order a receipt names them.
    await waitFor(() => expect(svc.addProduct).toHaveBeenCalledWith('g1', { name: 'Day pass', priceMinor: 10000, taxRateIds: ['r3', 'r2'], stock: null }));
  });

  it('a gym with no country is sent to set it, and has no Add button', async () => {
    svc.get.mockResolvedValue(page({ currency: null, products: [] }));
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    expect(within(products()).getByText('Set your country before adding a product. It decides the money your prices are in.')).toBeTruthy();
    expect(within(products()).queryByRole('button', { name: 'Add a product' })).toBeNull();
    fireEvent.click(within(products()).getByRole('link', { name: 'Set your country' }));
    expect(screen.getByText('The Settings page')).toBeTruthy();
  });
});

describe('who sees what', () => {
  it('staff who only record payments sell, and read the products with no button to change them', async () => {
    svc.get.mockResolvedValue(page({ canManage: false, products: [] }));
    open(SELLER);
    await screen.findByRole('region', { name: 'Pick a product' });
    expect(within(pickBox()).getByText('The owner, or staff who can change membership types and prices, can add products.')).toBeTruthy();
    expect(within(pickBox()).queryByRole('button', { name: 'Add your first product' })).toBeNull();
    // No tick for the person's page: no membership from here.
    expect(screen.queryByRole('region', { name: 'Sell a membership' })).toBeNull();
    expect(within(products()).getByText('The owner, or staff who can change membership types and prices, can add and change products and tax.')).toBeTruthy();
    expect(within(products()).queryByRole('button', { name: 'Add a product' })).toBeNull();
    // The tax is read, never changed.
    expect(within(taxBox()).getByText('The taxes your business charges. Sell and Memberships share this one list.')).toBeTruthy();
    expect(within(taxBox()).getByText('Tax is added on top of the price of each product and membership that charges it.')).toBeTruthy();
    expect(within(taxBox()).getByText('Sales tax 8.25%')).toBeTruthy();
    expect(within(taxBox()).queryByRole('button', { name: 'Add a tax' })).toBeNull();
    expect(within(taxBox()).queryByRole('button', { name: 'Edit Sales tax' })).toBeNull();
    expect(within(taxBox()).queryByRole('radio')).toBeNull();
  });

  it('staff who only change prices have the products and the tax, and are told who can sell', async () => {
    svc.get.mockResolvedValue(page({ canSell: false, payments: null }));
    open(PRICER);
    await screen.findByRole('tab', { name: /^Products/ });
    expect(screen.queryByRole('region', { name: 'New sale' })).toBeNull();
    expect(screen.queryByRole('region', { name: "Today's takings" })).toBeNull();
    expect(screen.getByText('You can change products and tax here, but you can\'t record a sale. Ask the owner to turn on "Record members\' payments" for you.')).toBeTruthy();
    expect(within(products()).getByRole('button', { name: 'Add a product' })).toBeTruthy();
  });

  it('staff with neither tick are told, and nothing is asked for them', async () => {
    open(TRAINER);
    expect(await screen.findByText("Your role doesn't allow you to sell or to change products. Ask the owner if you need to.")).toBeTruthy();
    expect(svc.get).not.toHaveBeenCalled();
    expect(orgApi.getMembershipTypes).not.toHaveBeenCalled();
  });

  it('a gym that needs a plan reads the page and can press nothing', async () => {
    svc.get.mockResolvedValue(withSale());
    open({ ...ORG, consoleReadOnly: true });
    await screen.findByRole('region', { name: 'New sale' });
    expect(screen.getAllByText('This gym needs a plan before anything here can be changed.').length).toBeGreaterThan(0);
    pick('Add a product', 'p-towel');
    expect(tiles().every((b) => b.disabled)).toBe(true);
    expect(takeButton().disabled).toBe(true);
    expect(within(today()).queryByRole('button', { name: 'More for the sale of 2 × Water' })).toBeNull();
    expect(within(products()).getByRole('button', { name: 'Add a product' }).disabled).toBe(true);
    expect(within(products()).getByRole('button', { name: 'Edit Water' }).disabled).toBe(true);
    expect(within(taxBox()).getByRole('button', { name: 'Add a tax' }).disabled).toBe(true);
    expect(within(taxBox()).getByRole('button', { name: 'Edit Sales tax' }).disabled).toBe(true);
    expect(within(taxBox()).getByRole('button', { name: 'Remove Sales tax' }).disabled).toBe(true);
    expect(within(taxBox()).getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });
});

describe('refund a sale (18p)', () => {
  const sold = (over = {}) => sale({ canRefund: true, canUndo: false, stockCounted: true, refunds: [], refundedMinor: 0, person: { entryId: 'e-maya', name: 'Maya Patel' }, ...over });
  const moreOf = (row) => within(row).getByRole('button', { name: 'More for the sale of 2 × Water' });

  it('a gym in India can note money given back by UPI; a gym elsewhere never sees it (18r)', async () => {
    svc.get.mockResolvedValue(withSale(sold()));
    const given = async (org) => {
      resetConsoleOrgs();
      open(org);
      const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
      fireEvent.click(moreOf(row));
      fireEvent.click(within(row).getByRole('menuitem', { name: /^Refund sale/ }));
      const shown = wayWords(within(within(middle()).getByTestId('sale-refund-form')).getByLabelText('How you gave it back'));
      cleanup();
      return shown;
    };
    expect(await given({ ...ORG, country: 'IN' })).toEqual(['Cash', 'UPI', 'Card at the desk', 'Bank transfer']);
    expect(await given({ ...ORG, country: 'US' })).toEqual(['Cash', 'Card at the desk', 'Bank transfer']);
  });

  it('opened from Refunds to review: that sale has its Refund to card box open, and nothing is sent (18d-iv-b-iii)', async () => {
    const onTerminal = sold({ method: 'terminal', toCard: true });
    svc.get.mockResolvedValue(withSale(onTerminal));
    svc.getCardRefund.mockResolvedValue({ card: { brand: 'VISA', last4: '1111' }, leftMinor: 431, refundedInSquareMinor: 0, block: null });
    open(ORG, { refundSale: { saleId: onTerminal.id, day: '2026-10-12', open: true } });
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    // In the middle, over the page, and for that sale.
    expect(row.contains(await screen.findByTestId('card-refund-box'))).toBe(false);
    expect(await within(middle()).findByText('Refund 2 × Water to the card')).toBeTruthy();
    expect(svc.refundToCard).not.toHaveBeenCalled();
  });

  it('opened from Refunds to review on an earlier day: that day is read, and past 14 days or not listed it says so (18d-iv-b-iii)', async () => {
    const onTerminal = sold({ method: 'terminal', toCard: true });
    svc.get.mockResolvedValue(withSale(onTerminal));
    open(ORG, { refundSale: { saleId: onTerminal.id, day: '2026-10-01', open: false } });
    await waitFor(() => expect(svc.get).toHaveBeenCalledWith(expect.anything(), '2026-10-01'));
    expect((await screen.findByTestId('sale-review-note')).textContent).toBe('This refund has been pending for over 14 days. Contact Square Support.');
    cleanup();
    open(ORG, { refundSale: { saleId: '00000000-0000-4000-8000-000000000009', day: '2026-10-12', open: true } });
    expect((await screen.findByTestId('sale-review-note')).textContent).toBe('This sale is too far down that day to be shown here. Check it in your Square Dashboard.');
  });

  it('a sale paid on the Terminal says Refund: the money goes to the card, Sell reads again, and the row reads Refund pending (18d-iv-b-ii)', async () => {
    const onTerminal = sold({ method: 'terminal', toCard: true });
    const card = { brand: 'VISA', last4: '1111' };
    const press = '00000000-0000-4000-8000-000000000001';
    svc.get.mockResolvedValue(withSale(onTerminal));
    svc.getCardRefund.mockResolvedValue({ card, leftMinor: 431, refundedInSquareMinor: 0, block: null });
    svc.refundToCard.mockResolvedValue({ step: 'pending', amountMinor: 431, currency: 'USD', card, pressId: press });
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    expect(within(row).queryByRole('button', { name: 'More for the sale of 2 × Water' })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Refund the sale of 2 × Water' }));
    expect(within(row).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Refund to cardSquare sends the money back to the card that paid.', 'Note a refundYou gave it back another way, such as cash.']);
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Refund to card/ }));
    await screen.findByText('Refund 2 × Water to the card');
    const box = within(within(middle()).getByTestId('card-refund-box'));
    pickLine('Why it is being refunded', 'Brought back', box);
    pickLine('How many went back on the shelf', '2', box);
    const pending = { id: 'rf1', amountMinor: 431, method: 'terminal', reason: 'returned', restocked: 2, refundedOn: '2026-10-12', by: 'Sam Owner', receiptNumber: 8, voided: null, square: { state: 'pending', card, late: false, pressId: press } };
    svc.get.mockResolvedValue(withSale({ ...onTerminal, canRefund: false, toCard: false, refundedMinor: 431, refunds: [pending] }));
    fireEvent.click(box.getByRole('button', { name: 'Refund $4.31 to Visa ending 1111' }));
    await waitFor(() => expect(svc.refundToCard).toHaveBeenCalledTimes(1));
    expect(svc.refundToCard.mock.calls[0][2]).toMatchObject({ amountMinor: 431, reason: 'returned', restock: 2 });
    await within(row).findByText('Refund pending');
    expect(within(row).getByRole('status').textContent).toMatch(/^Square is processing this \$4\.31 refund to Visa ending 1111\./);
    expect(within(row).getByText('$4.31 refund pending')).toBeTruthy();
    expect(within(row).queryByRole('button', { name: /^Refund the sale/ })).toBeNull();
  });

  it.each(['cash', 'upi', 'card_at_desk', 'bank_transfer'])("a sale's refund is recorded the way that is marked: %s (33c-ii)", async (way) => {
    svc.get.mockResolvedValue(withSale(sold()));
    svc.refundSale.mockResolvedValue({ receiptNumber: 42 });
    open({ ...ORG, country: 'IN' });
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    fireEvent.click(moreOf(row));
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Refund sale/ }));
    const box = within(within(middle()).getByTestId('sale-refund-form'));
    pickWay(box.getByLabelText('How you gave it back'), way);
    expect(pickedWay(box.getByLabelText('How you gave it back'))).toBe(way);
    pickLine('Why it was refunded', 'Something else', box);
    fireEvent.click(box.getByRole('button', { name: 'Note refund' }));
    await waitFor(() => expect(svc.refundSale).toHaveBeenCalledTimes(1));
    expect(svc.refundSale.mock.calls[0][2]).toMatchObject({ method: way, reason: 'other' });
  });

  it('opens inside the sale, filled with all that is left and how it was paid, sends nothing until a reason is picked, and says what it did under the sale', async () => {
    svc.get.mockResolvedValue(withSale(sold()));
    svc.refundSale.mockResolvedValue({ receiptNumber: 42 });
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    fireEvent.click(moreOf(row));
    // Void sale is not offered: this sale's own Void is over (the server said so).
    expect(within(row).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Refund saleYou gave some or all of the money back.']);
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Refund sale/ }));
    const box = within(middle()).getByTestId('sale-refund-form');
    expect(within(box).getByText('Refund sale: 2 × Water')).toBeTruthy();
    expect(within(box).getByText('Sold on 12 Oct 2026 to Maya Patel for $4.31. This only writes the refund in your records: give the money back yourself.')).toBeTruthy();
    expect(within(box).getByLabelText('Amount given back (USD)').value).toBe('4.31');
    expect(pickedWay(within(box).getByLabelText('How you gave it back'))).toBe('cash');
    expect(linesOf('How many went back on the shelf', within(box))).toEqual(['None', '1', '2']);
    expect(linesOf('Why it was refunded', within(box))).toEqual([
      'Brought back',
      'Charged too much',
      'Faulty or damaged',
      'Something else',
    ]);

    fireEvent.click(within(box).getByRole('button', { name: 'Note refund' }));
    expect(within(box).getByRole('alert').textContent).toBe('Pick why it was refunded.');
    fireEvent.change(within(box).getByLabelText('Amount given back (USD)'), { target: { value: '5' } });
    pickLine('Why it was refunded', 'Brought back', within(box));
    fireEvent.click(within(box).getByRole('button', { name: 'Note refund' }));
    expect(within(box).getByRole('alert').textContent).toBe('That is more than can be refunded. $4.31 is the most.');
    expect(svc.refundSale).not.toHaveBeenCalled();

    fireEvent.change(within(box).getByLabelText('Amount given back (USD)'), { target: { value: '2.15' } });
    pickLine('How many went back on the shelf', '1', within(box));
    svc.get.mockResolvedValue(withSale(sold({ refundedMinor: 215 })));
    fireEvent.click(within(box).getByRole('button', { name: 'Note refund' }));
    await waitFor(() => expect(svc.refundSale).toHaveBeenCalledTimes(1));
    expect(svc.refundSale).toHaveBeenCalledWith('g1', 's1', { requestKey: expect.any(String), amountMinor: 215, method: 'cash', reason: 'returned', restock: 1 });
    const after = (await within(today()).findAllByTestId('takings-row'))[0];
    expect((await within(after).findByRole('status')).textContent).toBe('Refund noted: $2.15 back on the sale of 2 × Water. 1 went back on the shelf. Its receipt is #42.');
    expect(within(after).getByText('Part refunded')).toBeTruthy();
    expect(svc.get).toHaveBeenCalledTimes(2);
  });

  it('a sale whose stock is not counted is never asked about the shelf, and Back sends nothing', async () => {
    svc.get.mockResolvedValue(withSale(sold({ stockCounted: false })));
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    fireEvent.click(moreOf(row));
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Refund sale/ }));
    expect(within(middle()).queryByLabelText('How many went back on the shelf')).toBeNull();
    fireEvent.click(within(middle()).getByRole('button', { name: 'Cancel' }));
    expect(within(row).queryByTestId('sale-refund-form')).toBeNull();
    expect(svc.refundSale).not.toHaveBeenCalled();
  });

  it('a refund stands under its sale with who, when and why; Void refund asks why and is sent with it; a voided one is crossed out', async () => {
    const refund = { id: 'rf1', amountMinor: 431, method: 'cash', reason: 'faulty', restocked: 0, refundedOn: '2026-10-12', by: 'Priya Desk', receiptNumber: 43, voided: null };
    svc.get.mockResolvedValue(withSale(sold({ canRefund: false, refundedMinor: 431, refunds: [refund] })));
    svc.voidSaleRefund.mockResolvedValue({ voided: true });
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    expect(within(row).getByText('Refunded')).toBeTruthy();
    // Everything went back: nothing is left to refund, so the sale has no ⋯.
    expect(within(row).queryByRole('button', { name: 'More for the sale of 2 × Water' })).toBeNull();
    const line = within(row).getByTestId('sale-refund');
    expect(line.textContent).toContain('$4.31 refunded');
    expect(line.textContent).toContain('Cash · 12 Oct 2026 · Faulty or damaged · by Priya Desk');
    fireEvent.click(within(line).getByRole('button', { name: 'More for the refund of $4.31, receipt #43' }));
    fireEvent.click(within(line).getByRole('menuitem', { name: /^Void refund/ }));
    const box = within(middle()).getByTestId('sale-void-refund');
    expect(within(box).getByText('Void the $4.31 refund of 2 × Water noted on 12 Oct 2026?')).toBeTruthy();
    expect(within(box).getByText('It will no longer count, and the sale counts that much again. It stays in the list crossed out.')).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Void refund' }));
    expect(within(box).getByRole('alert').textContent).toBe('Pick why you are voiding it.');
    expect(svc.voidSaleRefund).not.toHaveBeenCalled();
    pickLine('Why are you voiding it?', 'Wrong amount', within(box));
    svc.get.mockResolvedValue(withSale(sold({ refunds: [{ ...refund, voided: { reason: 'wrong_amount', on: '2026-10-12', by: 'Sam Desk' } }] })));
    fireEvent.click(within(box).getByRole('button', { name: 'Void refund' }));
    await waitFor(() => expect(svc.voidSaleRefund).toHaveBeenCalledWith('g1', 's1', 'rf1', { reason: 'wrong_amount' }));
    const after = (await within(today()).findAllByTestId('takings-row'))[0];
    expect((await within(after).findByRole('status')).textContent).toBe('Refund voided. The sale counts $4.31 again.');
    const voided = await within(after).findByTestId('sale-voided-refund');
    expect(voided.textContent).toContain('Voided 12 October 2026 by Sam Desk · Wrong amount');
    expect(within(voided).queryByRole('button', { name: /^More for the refund/ })).toBeNull();
  });

  it('another day is picked from a calendar, its sales are read for that day, and Back to today returns', async () => {
    svc.get.mockImplementation((gymId, day = null) =>
      Promise.resolve(
        day === '2026-10-09'
          ? page({ day: '2026-10-09', sales: [sold({ soldOn: '2026-10-09' })], totals: totals({ count: 1, totalMinor: 431, cash: 431 }) })
          : page({ day: '2026-10-12' }),
      ),
    );
    open();
    await screen.findByRole('region', { name: "Today's takings" });
    const card = screen.getByTestId('revenue-card');
    fireEvent.click(within(card).getByRole('button', { name: 'View another day' }));
    expect(within(card).getByRole('button', { name: 'Tue 13 Oct 2026' }).disabled).toBe(true);
    fireEvent.click(within(card).getByRole('button', { name: 'Fri 9 Oct 2026' }));
    const region = await screen.findByRole('region', { name: 'Takings on another day' });
    expect(svc.get).toHaveBeenCalledWith('g1', '2026-10-09');
    await waitFor(() => expect(taken()).toBe('$4.31 From 1 sale'));
    expect(within(region).getByRole('heading', { name: 'Sales on 9 Oct 2026' })).toBeTruthy();
    const row = within(region).getAllByTestId('takings-row')[0];
    fireEvent.click(moreOf(row));
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Refund sale/ }));
    pickLine('Why it was refunded', 'Brought back', within(middle()));
    svc.refundSale.mockResolvedValue({ receiptNumber: 50 });
    const asked = svc.get.mock.calls.length;
    fireEvent.click(within(middle()).getByRole('button', { name: 'Note refund' }));
    // A refund of an earlier day's sale is noted today: both lists are read again.
    await waitFor(() => expect(svc.get.mock.calls.slice(asked).map((c) => c[1] ?? null).sort()).toEqual(['2026-10-09', null]));
    fireEvent.click(within(screen.getByTestId('revenue-card')).getByRole('button', { name: 'Back to today' }));
    expect(await screen.findByRole('region', { name: "Today's takings" })).toBeTruthy();
    expect(taken()).toBe('$0.00 Nothing taken yet today.');
  });
});

describe('a basket (18q)', () => {
  // Two waters ($3.98 + 8.25% = $4.31) and a towel ($5.00 + 8.25% = $5.41) under one receipt, #41.
  const towelLine = (over = {}) =>
    sale({ id: 's2', itemName: 'Towel', quantity: 1, unitPriceMinor: 500, netMinor: 500, taxMinor: 41, totalMinor: 541, receiptNumber: 41, lineNo: 2, ...over });
  const basketPage = (over = {}) => {
    const lines = [sale({ lineNo: 1, person: { entryId: 'e-maya', name: 'Maya Patel' }, ...over }), towelLine({ person: { entryId: 'e-maya', name: 'Maya Patel' }, ...over })];
    return page({ sales: lines, totals: totals({ count: 1, totalMinor: 972, taxMinor: 74, cash: 972 }) });
  };

  it('rings up two products as one sale: each its own line, one total, one press, one receipt', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    pick('Add a product', 'p-towel');
    // The same product again is one more on its line, not a second line.
    pick('Add a product', 'p-water');
    const lines = within(newSale()).getAllByTestId('basket-line');
    expect(lines.map((l) => within(l).getByLabelText('How many').value)).toEqual(['2', '1']);
    expect(lines.map((l) => l.textContent)).toEqual([expect.stringContaining('Water$1.99 each$3.98'), expect.stringContaining('Towel$5.00 each$5.00')]);
    expect(within(newSale()).getByTestId('sale-summary').textContent).toBe('Subtotal$8.98Sales tax 8.25%$0.74Total$9.72');
    expect(takeButton().textContent).toBe('Take payment · $9.72 · Cash');
    // Remove takes a product off the sale, and back on it goes with Add a product.
    fireEvent.click(within(newSale()).getByRole('button', { name: 'Remove Towel' }));
    expect(takeButton().textContent).toBe('Take payment · $4.31 · Cash');
    pick('Add a product', 'p-towel');

    svc.sell.mockResolvedValue({ saleId: 's1', receiptNumber: 41, register: basketPage({ person: null }) });
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1]).toEqual({
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      entryId: null,
      method: 'cash',
      totalMinor: 972,
      lines: [
        { productId: 'p-water', quantity: 2, discountId: null, totalMinor: 431 },
        { productId: 'p-towel', quantity: 1, discountId: null, totalMinor: 541 },
      ],
    });
    const done = await within(newSale()).findByTestId('sale-done');
    expect(done.textContent).toContain('Sold: 2 × Water, 1 × Towel to a walk-in. $9.72, cash.');
    expect(within(done).getByRole('button', { name: 'View receipt #41 for this sale' })).toBeTruthy();
    // Today counts it once, in one row.
    expect(taken()).toBe('$9.72 From 1 sale');
    expect(within(today()).getAllByTestId('takings-row').map((r) => r.textContent)).toEqual([expect.stringMatching(/^2 × Water, 1 × Towel.*\$9\.72/)]);
  });

  it('Refund sale asks which product first, then that product’s box; Void sale names every product', async () => {
    svc.get.mockResolvedValue(basketPage({ canRefund: true, canUndo: true, refunds: [], refundedMinor: 0, stockCounted: false }));
    svc.refundSale.mockResolvedValue({ receiptNumber: 42 });
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    const more = () => within(row).getByRole('button', { name: 'More for the sale of 2 × Water, 1 × Towel' });
    fireEvent.click(more());
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Refund sale/ }));
    const ask = within(middle()).getByTestId('basket-refund');
    expect(linesOf('Which product was it for?', within(ask))).toEqual([
      'All products · $9.72 can be refunded',
      '2 × Water · $4.31 can be refunded',
      '1 × Towel · $5.41 can be refunded',
    ]);
    expect(within(row).queryByTestId('sale-refund-form')).toBeNull();
    pickLine('Which product was it for?', /Towel/, within(ask));
    const box = within(middle()).getByTestId('sale-refund-form');
    expect(within(box).getByText('Refund sale: 1 × Towel')).toBeTruthy();
    expect(within(box).getByLabelText('Amount given back (USD)').value).toBe('5.41');
    pickLine('Why it was refunded', 'Faulty or damaged', within(box));
    fireEvent.click(within(box).getByRole('button', { name: 'Note refund' }));
    await waitFor(() => expect(svc.refundSale).toHaveBeenCalledTimes(1));
    // The refund is noted on the towel, never on the sale's first product.
    expect(svc.refundSale.mock.calls[0].slice(0, 2)).toEqual(['g1', 's2']);
    expect(svc.refundSale.mock.calls[0][2]).toMatchObject({ amountMinor: 541, reason: 'faulty' });

    fireEvent.click(more());
    fireEvent.click(within(row).getByRole('menuitem', { name: /^Void sale/ }));
    expect(within(middle()).getByTestId('void-sale').textContent).toContain('Void this sale?2 × Water, 1 × Towel, $9.72.');
  });

  it("each refund under a sale of several says which product it was for", async () => {
    const refund = { id: 'rf1', amountMinor: 541, method: 'cash', reason: 'faulty', restocked: 0, refundedOn: '2026-10-12', by: 'Priya Desk', receiptNumber: 43, voided: null };
    svc.get.mockResolvedValue(basketPage({ canRefund: true, canUndo: false, refunds: [], refundedMinor: 0 }));
    const withRefund = basketPage({ canRefund: true, canUndo: false });
    withRefund.sales[1] = { ...withRefund.sales[1], refunds: [refund], refundedMinor: 541, canRefund: false };
    svc.get.mockResolvedValue(withRefund);
    open();
    const row = (await within(await screen.findByRole('region', { name: "Today's takings" })).findAllByTestId('takings-row'))[0];
    expect(within(row).getByTestId('sale-refund').textContent).toContain('Towel · Cash · 12 Oct 2026 · Faulty or damaged · by Priya Desk');
    expect(row.textContent).toContain('Part refunded');
  });
});

// TAKE PAYMENT ON TERMINAL AT SELL (18d-vi-b-ii). The worst thing first: the basket sent to the
// Terminal is exactly the one on screen, once, and "Sale recorded" is said only on the server's
// "paid".
const DESK = { id: 'term-1', serial: 'R5DESK001', practice: null };
const BACK = { id: 'term-2', serial: 'R5BACK002', practice: null };
const till = (over = {}) => ({ data: { square: 'ready', isOwner: true, terminals: [DESK], pairTerminal: false, waiting: [], ...over } });
const onTerminal = (over = {}) => ({
  id: '7f0c3a52-4a1e-4c6e-9d8b-1d2c3e4f5a6b',
  membershipId: null,
  forSale: true,
  feeBillId: null,
  amountMinor: 431,
  currency: 'USD',
  step: 'waiting',
  outcome: null,
  pickedUp: false,
  stopping: false,
  tooLate: false,
  terminal: DESK,
  startedAt: new Date().toISOString(),
  receiptNumber: null,
  ...over,
});
const answered = (over) => Promise.resolve({ data: { payment: onTerminal(over) } });

describe('Take payment on Terminal at Sell', () => {
  it('the worst thing first: sends exactly the basket on screen to the Terminal, once, records nothing by hand, and says Sale recorded only on "paid"', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till());
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    fireEvent.change(screen.getByLabelText('How many'), { target: { value: '2' } });
    // Card on Terminal comes first where the gym has a Terminal, and the button says where the money goes.
    await waitFor(() => expect(chosenWay()).toBe('terminal'));
    expect(wayNames()).toEqual(['Card on Terminal', 'Cash', 'Card at the desk', 'Bank transfer']);
    expect(takeButton().textContent).toBe('Take payment on Terminal · $4.31');
    expect(within(newSale()).getByText('The Terminal shows the total and the customer pays by card. The sale is recorded once they have paid.')).toBeTruthy();

    let reach;
    orgApi.startTerminalSale.mockReturnValue(new Promise((resolve) => (reach = resolve)));
    fireEvent.click(takeButton());
    fireEvent.click(within(newSale()).getByRole('button', { name: 'Sending…' }));
    expect(orgApi.startTerminalSale).toHaveBeenCalledTimes(1);
    expect(svc.sell).not.toHaveBeenCalled();
    const [gymId, body] = orgApi.startTerminalSale.mock.calls[0];
    expect(gymId).toBe('g1');
    expect(body).toEqual({
      terminalId: 'term-1',
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      entryId: null,
      totalMinor: 431,
      lines: [{ productId: 'p-water', quantity: 2, discountId: null, totalMinor: 431 }],
    });
    // While the Terminal waits the basket cannot change, and nothing says it is sold.
    orgApi.checkTerminalSale.mockReturnValue(answered({ pickedUp: true }));
    reach({ data: { payment: onTerminal() } });
    const box = await within(newSale()).findByTestId('terminal-pay-wait');
    expect(box.textContent).toContain('Waiting for the customer to pay $4.31 on the Terminal');
    expect(box.textContent).toContain('The customer taps, inserts or swipes their card.');
    expect(tiles().every((b) => b.disabled)).toBe(true);
    expect(screen.getByLabelText('How many').disabled).toBe(true);
    expect(takeButton().disabled).toBe(true);
    expect(within(newSale()).queryByTestId('sale-done')).toBeNull();

    // Square took it: the sale is said as one by hand is, with its receipt and where to refund it.
    svc.get.mockResolvedValue(withSale(sale({ method: 'terminal', receiptNumber: 41, canUndo: false })));
    orgApi.checkTerminalSale.mockReturnValue(answered({ step: 'done', outcome: 'paid', pickedUp: true, receiptNumber: 41 }));
    const done = await within(newSale()).findByTestId('sale-done', {}, { timeout: 8000 });
    expect(done.textContent).toBe(
      "Sale recordedSold: 2 × Water to a walk-in. $4.31, card on the Terminal.It is in today's list below. To give the money back, press Refund on its row.New saleView receipt",
    );
    expect(svc.sell).not.toHaveBeenCalled();
    expect(orgApi.startTerminalSale).toHaveBeenCalledTimes(1);
  }, 15000);

  it('not paid: says why and that nothing was charged, with Try again under a new key and Record another way', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till());
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-towel');
    await waitFor(() => expect(takeButton().textContent).toBe('Take payment on Terminal · $5.41'));
    orgApi.startTerminalSale.mockReturnValue(answered({ amountMinor: 541 }));
    orgApi.checkTerminalSale.mockReturnValue(answered({ amountMinor: 541, step: 'done', outcome: 'cancelled_on_terminal', pickedUp: true }));
    fireEvent.click(takeButton());
    const ended = await within(newSale()).findByTestId('terminal-pay-ended', {}, { timeout: 8000 });
    expect(within(ended).getByRole('alert').textContent).toBe('Not paid. The customer cancelled on the Terminal. Nothing was charged.');
    // Nothing happened, so the strip is plain, never red (V4a-ii).
    expect(ended.dataset.tone).toBe('plain');
    expect(ended.className).toContain('c-strip-plain');
    const first = orgApi.startTerminalSale.mock.calls[0][1];
    fireEvent.click(within(ended).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(orgApi.startTerminalSale).toHaveBeenCalledTimes(2));
    const second = orgApi.startTerminalSale.mock.calls[1][1];
    expect(second).toEqual({ ...first, requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(second.requestKey).not.toBe(first.requestKey);
    // Record another way: the form again, with Cash picked, and the sale goes by hand.
    const again = await within(newSale()).findByTestId('terminal-pay-ended', {}, { timeout: 8000 });
    fireEvent.click(within(again).getByRole('button', { name: 'Record another way' }));
    expect(chosenWay()).toBe('cash');
    expect(takeButton().textContent).toBe('Take payment · $5.41 · Cash');
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1]).toMatchObject({ method: 'cash', totalMinor: 541 });
  }, 15000);

  it('a press whose answer never comes keeps the basket as it is, offers nothing else, and Check again sends the same press', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till());
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-towel');
    await waitFor(() => expect(takeButton().textContent).toBe('Take payment on Terminal · $5.41'));
    // The server wrote the press and the Terminal shows the amount, but the answer is lost.
    orgApi.startTerminalSale.mockRejectedValueOnce(new Error('Network Error'));
    fireEvent.click(takeButton());
    const lost = await within(newSale()).findByTestId('terminal-pay-lost');
    expect(within(lost).getByRole('alert').textContent).toBe("We couldn't hear back about this payment, and it may be on the Terminal. Press Check again before you take payment another way.");
    expect(within(newSale()).queryByText(/Nothing was charged/)).toBeNull();
    expect(ways().every((r) => r.disabled)).toBe(true);
    expect(tiles().every((b) => b.disabled)).toBe(true);
    expect(takeButton().disabled).toBe(true);
    expect(svc.sell).not.toHaveBeenCalled();
    // Check again: the same key, so the server answers with the press it already has.
    orgApi.startTerminalSale.mockReturnValueOnce(answered({ amountMinor: 541 }));
    orgApi.checkTerminalSale.mockReturnValue(answered({ amountMinor: 541 }));
    fireEvent.click(within(lost).getByRole('button', { name: 'Check again' }));
    await within(newSale()).findByTestId('terminal-pay-wait');
    const [first, second] = orgApi.startTerminalSale.mock.calls.map((c) => c[1]);
    expect(second).toEqual(first);
    expect(within(newSale()).queryByTestId('terminal-pay-lost')).toBeNull();
  });

  it('a press whose answer was lost and that the customer paid meanwhile: Check again says Sale recorded and clears the form', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till());
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-towel');
    await waitFor(() => expect(takeButton().textContent).toBe('Take payment on Terminal · $5.41'));
    orgApi.startTerminalSale.mockRejectedValueOnce(new Error('Network Error'));
    fireEvent.click(takeButton());
    const lost = await within(newSale()).findByTestId('terminal-pay-lost');
    // The customer tapped and the server recorded the sale while nobody asked.
    svc.get.mockResolvedValue(withSale(sale({ itemName: 'Towel', quantity: 1, totalMinor: 541, method: 'terminal', receiptNumber: 41, canUndo: false })));
    orgApi.startTerminalSale.mockReturnValueOnce(answered({ amountMinor: 541, step: 'done', outcome: 'paid', pickedUp: true, receiptNumber: 41 }));
    fireEvent.click(within(lost).getByRole('button', { name: 'Check again' }));
    const done = await within(newSale()).findByTestId('sale-done');
    expect(done.textContent).toContain('Sold: 1 × Towel to a walk-in. $5.41, card on the Terminal.');
    expect(within(newSale()).queryByRole('button', { name: /^Take payment/ })).toBeNull();
    expect(svc.sell).not.toHaveBeenCalled();
  });

  it('with two Terminals, asks which, and sends to the one picked', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till({ terminals: [DESK, BACK] }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-towel');
    await waitFor(() => expect(screen.getByLabelText('Terminal')).toBeTruthy());
    orgApi.startTerminalSale.mockReturnValue(answered({ amountMinor: 541, terminal: BACK }));
    orgApi.checkTerminalSale.mockReturnValue(answered({ amountMinor: 541, terminal: BACK }));
    fireEvent.click(takeButton());
    expect(await within(newSale()).findByText('Choose a Terminal.')).toBeTruthy();
    expect(orgApi.startTerminalSale).not.toHaveBeenCalled();
    pickLine('Terminal', new RegExp(BACK.serial));
    fireEvent.click(takeButton());
    await waitFor(() => expect(orgApi.startTerminalSale).toHaveBeenCalledTimes(1));
    expect(orgApi.startTerminalSale.mock.calls[0][1].terminalId).toBe('term-2');
  });

  it('a gym without Square: the owner is shown Connect Square, which opens Settings; staff are told only the owner can; the sale goes by hand', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till({ square: 'connect', terminals: [] }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    const setup = await within(newSale()).findByTestId('sell-terminal-setup');
    expect(setup.textContent).toBe('Take cards with Square.Connect Square');
    expect(wayNames()).toEqual(['Cash', 'Card at the desk', 'Bank transfer']);
    fireEvent.click(within(setup).getByRole('link', { name: 'Connect Square' }));
    expect(await screen.findByText('The Settings page')).toBeTruthy();
    cleanup();

    orgApi.getTerminalSales.mockResolvedValue(till({ square: 'connect', isOwner: false, terminals: [] }));
    open(SELLER);
    await screen.findByRole('region', { name: 'New sale' });
    const told = await within(newSale()).findByTestId('sell-terminal-setup');
    expect(told.textContent).toBe('Only the owner of Iron House can connect Square.');
    expect(within(told).queryByRole('link')).toBeNull();
    cleanup();

    // Square connected with a Terminal, or where Square takes no payments: nothing is said.
    for (const answer of [till(), till({ square: 'not_offered', terminals: [] })]) {
      orgApi.getTerminalSales.mockResolvedValue(answer);
      open();
      await screen.findByRole('region', { name: 'New sale' });
      await waitFor(() => expect(orgApi.getTerminalSales).toHaveBeenCalled());
      expect(within(newSale()).queryByTestId('sell-terminal-setup')).toBeNull();
      cleanup();
    }
  });

  it('a sale left waiting on a Terminal when Sell was closed is shown again, and the new sale form stays free', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till({ waiting: [onTerminal({ pickedUp: true, startedByName: 'Sam Desk' })] }));
    orgApi.checkTerminalSale.mockReturnValue(answered({ pickedUp: true, startedByName: 'Sam Desk' }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    const box = await within(newSale()).findByTestId('terminal-pay-wait');
    expect(box.textContent).toContain('Waiting for the customer to pay $4.31 on the Terminal');
    // Another desk's sale says which Terminal and who started it, with one Terminal too.
    expect(box.textContent).toContain('R5DESK001 · started by Sam Desk');
    expect(tiles().every((b) => !b.disabled)).toBe(true);
    orgApi.cancelTerminalSale.mockReturnValue(answered({ step: 'done', outcome: 'cancelled', pickedUp: true }));
    fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }));
    const ended = await within(newSale()).findByTestId('terminal-sale-resumed');
    expect(ended.textContent).toBe('Cancelled. Nothing was charged.Close');
    expect(ended.className).toContain('c-strip-plain');
    fireEvent.click(within(ended).getByRole('button', { name: 'Close' }));
    expect(within(newSale()).queryByTestId('terminal-sale-resumed')).toBeNull();
  });
});

// SELL: WHAT IS RECORDED IS WHAT THE BUTTON SAID (33a). The worst thing: a sale written down with a payment method
// nobody at the desk chose. It happened in one press while the method sat out of sight below the button.
describe('Payment method, in sight before Take payment (33a)', () => {
  const COUNTRIES = [
    ['IN', ['cash', 'upi', 'card_at_desk', 'bank_transfer']],
    ['US', ['cash', 'card_at_desk', 'bank_transfer']],
    ['CA', ['cash', 'card_at_desk', 'bank_transfer']],
    ['GB', ['cash', 'card_at_desk', 'bank_transfer']],
    ['JP', ['cash', 'card_at_desk', 'bank_transfer']],
    [undefined, ['cash', 'card_at_desk', 'bank_transfer']],
  ];
  it.each(COUNTRIES)('the worst thing first: in %s, every method is recorded exactly as the button names it', async (country, methods) => {
    for (const method of methods) {
      resetConsoleOrgs();
      svc.sell.mockClear();
      open(country === undefined ? ORG : { ...ORG, country });
      await screen.findByRole('region', { name: 'New sale' });
      expect(ways().map((r) => r.value)).toEqual(methods);
      // Cash is chosen first, and the button says so before anybody presses it.
      expect(chosenWay()).toBe('cash');
      pick('Add a product', 'p-water');
      expect(takeButton().textContent).toBe('Take payment · $2.15 · Cash');
      if (method !== 'cash') pick('Payment method', method);
      expect(ways().filter((r) => r.checked).map((r) => r.value)).toEqual([method]);
      const said = takeButton().textContent.split(' · ').at(-1);
      expect(said).toBe(MEMBER_PAYMENT_METHOD_WORDS[method]);
      fireEvent.click(takeButton());
      await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
      expect(MEMBER_PAYMENT_METHOD_WORDS[svc.sell.mock.calls[0][1].method]).toBe(said);
      cleanup();
    }
  });

  it('the last method pressed is the one recorded, and the one the button names', async () => {
    open({ ...ORG, country: 'IN' });
    await screen.findByRole('region', { name: 'New sale' });
    pick('Payment method', 'bank_transfer');
    pick('Add a product', 'p-water');
    pick('Payment method', 'upi');
    pick('Payment method', 'card_at_desk');
    pick('Payment method', 'upi');
    expect(takeButton().textContent).toBe('Take payment · $2.15 · UPI');
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1].method).toBe('upi');
    // The next sale too: the method marked, the one the button names and the one recorded are one.
    fireEvent.click(await within(newSale()).findByRole('button', { name: 'New sale' }));
    pick('Add a product', 'p-towel');
    const said = takeButton().textContent.split(' · ').at(-1);
    expect(MEMBER_PAYMENT_METHOD_WORDS[chosenWay()]).toBe(said);
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(2));
    expect(MEMBER_PAYMENT_METHOD_WORDS[svc.sell.mock.calls[1][1].method]).toBe(said);
  });

  it('with a Terminal, the button names the Terminal until another method is pressed, and then nothing goes to it', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till());
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    await waitFor(() => expect(takeButton().textContent).toBe('Take payment on Terminal · $2.15'));
    pick('Payment method', 'bank_transfer');
    expect(takeButton().textContent).toBe('Take payment · $2.15 · Bank transfer');
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1].method).toBe('bank_transfer');
    expect(orgApi.startTerminalSale).not.toHaveBeenCalled();
  });

  it.each([
    ['pressed', (way) => fireEvent.click(way)],
    ['chosen with Enter', (way) => fireEvent.keyDown(way, { key: 'Enter' })],
  ])('Cash %s while the Terminals are still being read stays Cash when one is found', async (_name, choose) => {
    let found;
    orgApi.getTerminalSales.mockReturnValue(new Promise((resolve) => (found = resolve)));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    // Cash is marked already: pressing it is still staff choosing it.
    expect(chosenWay()).toBe('cash');
    choose(ways().find((r) => r.value === 'cash'));
    await act(async () => found(till()));
    expect(wayNames()).toEqual(['Card on Terminal', 'Cash', 'Card at the desk', 'Bank transfer']);
    expect(chosenWay()).toBe('cash');
    expect(takeButton().textContent).toBe('Take payment · $2.15 · Cash');
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1].method).toBe('cash');
    expect(orgApi.startTerminalSale).not.toHaveBeenCalled();
  });

  it('How many: plus stops at what is left in stock, and more typed than that is not sold', async () => {
    svc.get.mockResolvedValue(page({ products: [product({ stock: 2 })] }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    for (let i = 0; i < 4; i += 1) fireEvent.click(screen.getByLabelText('How many: one more'));
    expect(screen.getByLabelText('How many').value).toBe('2');
    fireEvent.change(screen.getByLabelText('How many'), { target: { value: '3' } });
    expect(within(newSale()).getByText('Only 2 left in stock.')).toBeTruthy();
    fireEvent.click(takeButton());
    expect(svc.sell).not.toHaveBeenCalled();
  });

  it('a double press on the bar records nothing: the sale’s own button waits until the page has been still, and a press too soon waits again', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    const waits = () => takeButton().getAttribute('aria-disabled') === 'true';
    expect(waits()).toBe(false);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const later = (ms) => act(() => vi.advanceTimersByTime(ms));
      fireEvent.click(within(screen.getByRole('region', { name: 'Sale so far' })).getByRole('button', { name: 'Take payment' }));
      fireEvent.click(takeButton());
      expect(waits()).toBe(true);
      later(500);
      fireEvent.click(takeButton());
      later(500);
      fireEvent.click(takeButton());
      expect(waits()).toBe(true);
      // The page still gliding to the button is not still.
      later(600);
      fireEvent.scroll(document.body);
      later(600);
      fireEvent.scroll(newSale());
      later(699);
      fireEvent.click(takeButton());
      later(699);
      expect(waits()).toBe(true);
      expect(svc.sell).not.toHaveBeenCalled();
      // A method can be chosen meanwhile, and is what the button then records.
      pick('Payment method', 'bank_transfer');
      later(1);
      expect(waits()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    fireEvent.click(takeButton());
    await waitFor(() => expect(svc.sell).toHaveBeenCalledTimes(1));
    expect(svc.sell.mock.calls[0][1].method).toBe('bank_transfer');
  });

  it('a Terminal payment that did not go through: editing the sale does not throw the page back to it, and a sale by hand ends it', async () => {
    const shown = vi.fn();
    const had = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView() {
      shown(this.className);
    };
    try {
      orgApi.getTerminalSales.mockResolvedValue(till());
      orgApi.startTerminalSale.mockReturnValue(answered({ step: 'done', outcome: 'cancelled_on_terminal', pickedUp: true }));
      open();
      await screen.findByRole('region', { name: 'New sale' });
      pick('Add a product', 'p-water');
      await waitFor(() => expect(chosenWay()).toBe('terminal'));
      fireEvent.click(takeButton());
      await within(newSale()).findByTestId('terminal-pay-ended');
      // The page is brought to the answer in an effect, after the answer is drawn.
      await waitFor(() => expect(shown.mock.calls).toEqual([['c-sale-after']]));
      fireEvent.change(screen.getByLabelText('How many'), { target: { value: '' } });
      fireEvent.change(screen.getByLabelText('How many'), { target: { value: '3' } });
      expect(shown).toHaveBeenCalledTimes(1);
      pick('Payment method', 'cash');
      fireEvent.click(takeButton());
      const done = await within(newSale()).findByTestId('sale-done');
      fireEvent.click(within(done).getByRole('button', { name: 'New sale' }));
      expect(within(newSale()).queryByTestId('terminal-pay-ended')).toBeNull();
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });

  it('a Terminal payment that may have been taken stays said after a sale by hand, until staff close it', async () => {
    orgApi.getTerminalSales.mockResolvedValue(till());
    orgApi.startTerminalSale.mockReturnValue(answered({ step: 'done', outcome: 'gone', pickedUp: true }));
    open();
    await screen.findByRole('region', { name: 'New sale' });
    pick('Add a product', 'p-water');
    await waitFor(() => expect(chosenWay()).toBe('terminal'));
    fireEvent.click(takeButton());
    await within(newSale()).findByTestId('terminal-pay-ended');
    pick('Payment method', 'cash');
    fireEvent.click(takeButton());
    const done = await within(newSale()).findByTestId('sale-done');
    fireEvent.click(within(done).getByRole('button', { name: 'New sale' }));
    fireEvent.click(within(within(newSale()).getByTestId('terminal-pay-ended')).getByRole('button', { name: 'Close' }));
    expect(within(newSale()).queryByTestId('terminal-pay-ended')).toBeNull();
  });

  it('with the Tab key, what has the keys is brought out from behind the bar; typing moves nothing', async () => {
    const shown = vi.fn();
    const had = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView(options) {
      shown(this, options);
    };
    try {
      open();
      await screen.findByRole('region', { name: 'New sale' });
      pick('Add a product', 'p-water');
      const many = screen.getByLabelText('How many');
      fireEvent.keyUp(many, { key: '2' });
      expect(shown).not.toHaveBeenCalled();
      fireEvent.keyUp(many, { key: 'Tab' });
      expect(shown.mock.calls).toEqual([[many, { block: 'nearest' }]]);
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });

  it('the method, what to collect and the button are one part, in that order, and why the button is off is read there', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    const block = () => within(newSale()).getByTestId('sale-pay');
    const before = (a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(block().className).not.toContain('c-sale-pay-on');
    pick('Add a product', 'p-water');
    expect(block().className).toContain('c-sale-pay-on');
    const hint = within(block()).getByTestId('sale-hint');
    expect(ways().every((r) => block().contains(r) && before(r, hint))).toBe(true);
    expect(block().contains(takeButton())).toBe(true);
    expect(before(hint, takeButton())).toBe(true);
    // Why the button is off is read there too, not under it.
    fireEvent.click(screen.getByLabelText(/^A member/));
    expect(within(block()).getByText('Find and pick the member, or choose Walk-in.')).toBeTruthy();
    expect(takeButton().disabled).toBe(true);
  });

  it('the people found are drawn to stay inside the sale box', async () => {
    open();
    await screen.findByRole('region', { name: 'New sale' });
    fireEvent.click(within(newSale()).getByRole('radio', { name: /^A member/ }));
    fireEvent.change(within(newSale()).getByLabelText('Find them by name or member number'), { target: { value: 'maya' } });
    const maya = await within(newSale()).findByRole('button', { name: 'Maya Patel · No. 1042' });
    expect(maya.className).toContain('c-person-found');
    expect(maya.closest('fieldset').classList.contains('c-buyer')).toBe(true);
  });

  it('pressing A member brings the box to find them in into sight, clear of the bar', async () => {
    const shown = vi.fn();
    const had = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView(options) {
      shown(this.className, this.querySelector('input') !== null, options);
    };
    try {
      open();
      await screen.findByRole('region', { name: 'New sale' });
      expect(shown).not.toHaveBeenCalled();
      fireEvent.click(within(newSale()).getByRole('radio', { name: /^A member/ }));
      expect(shown.mock.calls).toEqual([['c-find-buyer', true, { block: 'nearest' }]]);
      fireEvent.click(within(newSale()).getByRole('radio', { name: /^Walk-in/ }));
      expect(shown).toHaveBeenCalledTimes(1);
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });

  it('the bar says how many and the total; its Take payment only brings the payment method and the button into sight, and records nothing', async () => {
    const shown = vi.fn();
    const had = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView() {
      shown(this);
    };
    try {
      open();
      await screen.findByRole('region', { name: 'New sale' });
      const bar = () => screen.queryByRole('region', { name: 'Sale so far' });
      expect(bar()).toBeNull();
      pick('Add a product', 'p-water');
      expect(bar().textContent).toBe('$2.151 itemTake payment');
      pick('Add a product', 'p-water');
      pick('Add a product', 'p-towel');
      expect(bar().textContent).toBe('$9.723 itemsTake payment');
      // A number still being typed has no total yet: the bar still opens the sale, which says what is wrong.
      fireEvent.change(screen.getAllByLabelText('How many')[0], { target: { value: '' } });
      expect(bar().textContent).toBe('2 itemsTake payment');
      fireEvent.change(screen.getAllByLabelText('How many')[0], { target: { value: '2' } });
      shown.mockClear();
      fireEvent.click(within(bar()).getByRole('button', { name: 'Take payment' }));
      expect(shown.mock.calls).toEqual([[takeButton()]]);
      // The keys go to the method marked, just above the button.
      expect(document.activeElement).toBe(ways().find((r) => r.checked));
      expect(svc.sell).not.toHaveBeenCalled();
      expect(within(newSale()).getAllByTestId('basket-line')).toHaveLength(2);
      await waitFor(() => expect(takeButton().getAttribute('aria-disabled')).toBeNull(), { timeout: 3000 });
      fireEvent.click(takeButton());
      await within(newSale()).findByTestId('sale-done');
      expect(bar()).toBeNull();
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });

  it.each([
    ['a laptop', false, '0px'],
    // Behind a phone's tabs is not in sight.
    ['a phone', true, '0px 0px -64px 0px'],
  ])('on %s the bar steps aside while the sale’s own Take payment is in sight, and comes back when it is not', async (_, onPhone, margin) => {
    const hadMedia = window.matchMedia;
    window.matchMedia = (query) => ({ matches: onPhone && query === '(max-width: 767px)', addEventListener: () => undefined, removeEventListener: () => undefined });
    const watching = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(tell, options) {
          this.tell = tell;
          this.options = options;
        }
        observe(el) {
          this.el = el;
          watching.push(this);
        }
        disconnect() {
          this.el = null;
        }
      },
    );
    try {
      open();
      await screen.findByRole('region', { name: 'New sale' });
      pick('Add a product', 'p-water');
      const live = () => watching.filter((w) => w.el === takeButton());
      expect(live()).toHaveLength(1);
      const bar = document.querySelector('.c-till-bar');
      expect(bar.className).not.toContain('c-till-bar-off');
      act(() => live()[0].tell([{ intersectionRatio: 0 }, { intersectionRatio: 1 }]));
      expect(bar.className).toContain('c-till-bar-off');
      act(() => live()[0].tell([{ intersectionRatio: 0.4 }]));
      expect(bar.className).not.toContain('c-till-bar-off');
      expect(live()[0].options.rootMargin).toBe(margin);
    } finally {
      window.matchMedia = hadMedia;
      vi.unstubAllGlobals();
    }
  });

  it('the sale scrolls by itself once all of it is in the window, and until then the page brings it up', async () => {
    const watching = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(tell, options) {
          this.tell = tell;
          this.options = options;
        }
        observe(el) {
          this.el = el;
          watching.push(this);
        }
        disconnect() {
          this.el = null;
        }
      },
    );
    try {
      open();
      await screen.findByRole('region', { name: 'New sale' });
      pick('Add a product', 'p-water');
      const box = () => watching.filter((w) => w.el === newSale());
      expect(box()).toHaveLength(1);
      // Its foot alone says whether all of it is up: the page's end can put its top above the window.
      expect(box()[0].options.rootMargin).toBe('4000px 0px 0px 0px');
      act(() => box()[0].tell([{ intersectionRatio: 0.4 }]));
      expect(newSale().className).toContain('c-till-sale-later');
      // The keys put in its last line scroll it inside: a wheel can then bring its top back.
      const inside = (y) => {
        newSale().scrollTop = y;
        fireEvent.scroll(newSale());
      };
      inside(80);
      expect(newSale().className).not.toMatch(/c-till-sale-(own|later)/);
      inside(0);
      expect(newSale().className).toContain('c-till-sale-later');
      act(() => box()[0].tell([{ intersectionRatio: 0.4 }, { intersectionRatio: 1 }]));
      expect(newSale().className).toContain('c-till-sale-own');
      expect(newSale().className).not.toContain('c-till-sale-later');
      // Scrolled part of the way down when the page takes it off its place: it can still be scrolled back up.
      inside(80);
      expect(newSale().className).toContain('c-till-sale-own');
      act(() => box()[0].tell([{ intersectionRatio: 0.4 }]));
      expect(newSale().className).not.toMatch(/c-till-sale-(own|later)/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a sale the server refuses is brought into sight under the button', async () => {
    const shown = vi.fn();
    const had = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView(options) {
      shown(this.textContent, options);
    };
    try {
      svc.sell.mockRejectedValue(refusal(409, 'Water is out of stock. Nothing was sold.'));
      open();
      await screen.findByRole('region', { name: 'New sale' });
      pick('Add a product', 'p-water');
      let read;
      svc.get.mockReturnValue(new Promise((resolve) => (read = resolve)));
      shown.mockClear();
      fireEvent.click(takeButton());
      await within(newSale()).findByRole('alert');
      await waitFor(() => expect(shown.mock.calls).toEqual([['Water is out of stock. Nothing was sold.', { block: 'nearest' }]]));
      // The stock is read again, and the product's own line above it grows by why: the answer is brought back into sight.
      await act(async () => read(page({ products: [TOWEL, product({ stock: 0 })] })));
      expect(within(newSale()).getByText('Water is out of stock. Change its stock count under Products if you have more.')).toBeTruthy();
      expect(shown.mock.calls).toEqual(Array.from({ length: 2 }, () => ['Water is out of stock. Nothing was sold.', { block: 'nearest' }]));
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });
});

describe('Products and Tax in the third look (V4a-iii)', () => {
  it('the worst thing first: Edit on the second of two products opens that one and sends only that one', async () => {
    svc.changeProduct.mockResolvedValue(page());
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    // The first one opened and closed changes nothing.
    fireEvent.click(within(products()).getByRole('button', { name: 'Edit Towel' }));
    expect(screen.getByLabelText('Product name').value).toBe('Towel');
    fireEvent.click(within(screen.getByTestId('product-panel')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('product-panel')).toBeNull();
    fireEvent.click(within(products()).getByRole('button', { name: 'Edit Water' }));
    const panel = within(screen.getByTestId('product-panel'));
    expect(panel.getByLabelText('Product name').value).toBe('Water');
    expect(panel.getByLabelText('Price in USD').value).toBe('1.99');
    fireEvent.change(panel.getByLabelText('Price in USD'), { target: { value: '2.49' } });
    fireEvent.click(panel.getByRole('button', { name: 'Save product' }));
    await waitFor(() => expect(svc.changeProduct).toHaveBeenCalledTimes(1));
    expect(svc.changeProduct).toHaveBeenCalledWith('g1', 'p-water', { name: 'Water', priceMinor: 249, taxRateIds: ['r1'], stock: 8, updatedAt: '2026-10-12T10:00:00.000Z' });
    // What was saved is said under that product's own row.
    const water = within(products()).getAllByTestId('product-row').find((r) => r.textContent.startsWith('Water'));
    expect(await within(water).findByText('Water saved.')).toBeTruthy();
  });

  it('Add a product opens from the right: its foot holds Save, says what is not saved, and asks before closing it away', async () => {
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    fireEvent.click(within(products()).getByRole('button', { name: 'Add a product' }));
    const box = screen.getByTestId('product-panel');
    expect(box.getAttribute('role')).toBe('dialog');
    expect(within(box).queryByText("You have changes that aren't saved.")).toBeNull();
    fireEvent.change(within(box).getByLabelText('Product name'), { target: { value: 'Gloves' } });
    expect(within(box).getByText("You have changes that aren't saved.")).toBeTruthy();
    // Save with no price: the foot says so, beside Save, and nothing is sent.
    fireEvent.click(within(box).getByRole('button', { name: 'Add product' }));
    expect(within(box).getByText('Fix what is marked in red above.')).toBeTruthy();
    expect(within(box).getByText('Enter the price as a number above 0, like 9.99.')).toBeTruthy();
    expect(svc.addProduct).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }));
    expect(within(box).getByText("Your changes aren't saved. Close and lose them?")).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Keep editing' }));
    expect(within(box).getByLabelText('Product name').value).toBe('Gloves');
  });

  it('an archive the server refuses is said under that product, where Archive was pressed', async () => {
    svc.archiveProduct.mockRejectedValue(refusal(409, 'This product changed while you had it open, or one was sold. Nothing was saved: check it and try again.'));
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    fireEvent.click(within(products()).getByRole('button', { name: 'Archive Water' }));
    fireEvent.click(within(products()).getByRole('button', { name: 'Archive' }));
    const water = () => within(products()).getAllByTestId('product-row').find((r) => r.textContent.startsWith('Water'));
    expect((await within(water()).findByRole('alert')).textContent).toBe('This product changed while you had it open, or one was sold. Nothing was saved: check it and try again.');
  });

  it("a rate's Choose what's taxed keeps Save on screen at its foot and says what is not saved; how the tax is charged is two choices", async () => {
    open();
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(within(taxBox()).getByRole('heading', { name: 'Taxes' })).toBeTruthy();
    fireEvent.click(within(taxBox()).getByRole('button', { name: "Choose what's taxed with Sales tax" }));
    const choose = within(within(taxBox()).getByRole('group', { name: 'What charges Sales tax 8.25%' }));
    const save = choose.getByRole('button', { name: 'Save' });
    expect(save.parentElement.className).toContain('c-box-foot');
    expect(choose.queryByText('Not saved yet.')).toBeNull();
    fireEvent.click(choose.getByLabelText('Towel'));
    expect(choose.getByText('Not saved yet.')).toBeTruthy();
    fireEvent.click(choose.getByRole('button', { name: 'Cancel' }));
    // The two ways tax is charged: the picked one lit, and Save kept on screen once the other is picked.
    const added = within(taxBox()).getByLabelText(/^Added on top of the price/);
    expect(added.closest('label').className).toContain('c-pickcard-on');
    fireEvent.click(within(taxBox()).getByLabelText(/^Already included in the price/));
    expect(within(taxBox()).getByLabelText(/^Already included in the price/).closest('label').className).toContain('c-pickcard-on');
    const modeSave = within(taxBox()).getAllByRole('button', { name: 'Save' }).at(-1);
    expect(modeSave.parentElement.className).toContain('c-box-foot');
    expect(within(modeSave.parentElement).getByText('Not saved yet.')).toBeTruthy();
  });
});

describe('V4a-iii round one', () => {
  it('H1: the Tax tab says Memberships shares its one list, and needs no link: the same box is there', async () => {
    open();
    await screen.findByRole('tab', { name: /^Tax/ });
    expect(within(taxBox()).queryByText(/Tax tab/)).toBeNull();
    expect(within(taxBox()).getByText(/Sell and Memberships share this one list\.$/)).toBeTruthy();
    expect(within(taxBox()).queryByRole('link')).toBeNull();
  });

  it('L2: an archive refused because somebody else already archived it is said at the top, as its row is gone', async () => {
    svc.archiveProduct.mockRejectedValue(refusal(404, 'That product is not on your list any more.'));
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    svc.get.mockResolvedValue(page({ products: [TOWEL] }));
    fireEvent.click(within(products()).getByRole('button', { name: 'Archive Water' }));
    fireEvent.click(within(products()).getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(within(products()).getAllByTestId('product-row')).toHaveLength(1));
    expect(within(products()).getByRole('alert').textContent).toBe('That product is not on your list any more.');
  });

  it('L3: an Edit refused on a rate somebody else removed closes with it, and leaves nothing greyed out', async () => {
    const CITY = { id: 'r2', name: 'City tax', pcm: 2000, products: 0, membershipTypes: 0, memberships: 0 };
    svc.get.mockResolvedValue(page({ tax: { included: false, rates: [RATE, CITY] } }));
    svc.changeTaxRate.mockRejectedValue(refusal(404, 'That tax rate is not on your list any more.'));
    open();
    await screen.findByRole('tab', { name: /^Tax/ });
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Edit City tax' }));
    svc.get.mockResolvedValue(page());
    fireEvent.click(within(taxBox()).getByRole('button', { name: 'Save tax' }));
    await waitFor(() => expect(within(taxBox()).getAllByTestId('tax-rate-row')).toHaveLength(1));
    expect(within(taxBox()).queryByRole('form', { name: 'Change tax' })).toBeNull();
    expect(within(taxBox()).getByRole('button', { name: 'Add a tax' }).disabled).toBe(false);
    expect(within(taxBox()).getByRole('button', { name: 'Edit Sales tax' }).disabled).toBe(false);
    expect(within(taxBox()).getByRole('alert').textContent).toBe('That tax rate is not on your list any more.');
  });

  it('L5 and L6: a tax rate being typed inside Add a product counts as not saved, and an empty one does not', async () => {
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    fireEvent.click(within(products()).getByRole('button', { name: 'Add a product' }));
    const box = within(screen.getByTestId('product-panel'));
    expect(box.queryByText("You have changes that aren't saved.")).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Add a tax' }));
    // Open and empty is no change (re-check, L6); a name typed in it is.
    expect(box.queryByText("You have changes that aren't saved.")).toBeNull();
    fireEvent.change(within(box.getByRole('group', { name: 'Add a tax' })).getByLabelText('Tax name'), { target: { value: 'City tax' } });
    expect(box.getByText("You have changes that aren't saved.")).toBeTruthy();
  });

  it('Save with a field wrong puts the keys in the first field marked red', async () => {
    open();
    await screen.findByRole('tab', { name: /^Products/ });
    fireEvent.click(within(products()).getByRole('button', { name: 'Add a product' }));
    const box = within(screen.getByTestId('product-panel'));
    fireEvent.change(box.getByLabelText('Product name'), { target: { value: 'Gloves' } });
    fireEvent.click(box.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(document.activeElement).toBe(box.getByLabelText('Price in USD')));
  });
});
