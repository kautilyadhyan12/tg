// THE SELL PAGE'S WORDS AND SUMS (ROADMAP 18b-i; spec Part 3 §14.3).
import { describe, expect, it } from 'vitest';
import { ROLE_PRIVILEGES } from '@app/shared';
import {
  HIDDEN_TEXT,
  canManageProducts,
  canOpenSell,
  canSell,
  canSellMemberships,
  chargeChoices,
  rateChangeNote,
  chargedWords,
  rateLeavesOut,
  draftFromProduct,
  emptyProductDraft,
  personOption,
  productBody,
  productOption,
  productTileFacts,
  sellTabFor,
  sellTabNamed,
  tileInSale,
  productProblems,
  productRow,
  purchaseLine,
  quantityMax,
  saleProblem,
  restoredWords,
  saleSummary,
  soldWords,
  rowsOfKind,
  takingsNotes,
  takingsPaymentsNote,
  takingsRows,
  takingsTabTotal,
  takingsWords,
  draftFromRate,
  emptyRateDraft,
  rateBody,
  rateProblems,
  rateRemoveBlock,
  rateUses,
  saleTaxWords,
  taxLine,
  taxModes,
  taxNameHint,
  RATE_HINT,
  saleVoidedLine,
  voidSaleQuestion,
  basketRefundTag,
} from './sellView';
import { saleDiscountWords, dayRevenue, questionParts, salesHeading, productsMatching, saleHint } from './sellView';

const water = (over = {}) => ({ id: 'p1', name: 'Water', priceMinor: 199, currency: 'USD', taxRateIds: ['r1'], stock: null, archivedAt: null, updatedAt: '2026-10-12T10:00:00.000Z', ...over });
const rate = (over = {}) => ({ id: 'r1', name: 'Sales tax', pcm: 8250, products: 0, membershipTypes: 0, memberships: 0, ...over });
const NO_TAX = { included: false, rates: [] };
const TEXAS = { included: false, rates: [rate()] };
const UK = { included: true, rates: [rate({ name: 'VAT', pcm: 20000 })] };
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
  currency: 'USD',
  method: 'cash',
  soldOn: '2026-10-12',
  soldAt: '2026-10-12T14:05:00.000Z',
  by: 'Sam Desk',
  person: { entryId: 'e1', name: 'Maya Patel' },
  undone: false,
  voided: null,
  canUndo: true,
  receiptNumber: 40 + Number(String(over.id ?? 's1').replace(/\D/g, '') || '0'),
  ...over,
});
const totals = (over = {}) => ({ count: 0, payments: 0, totalMinor: 0, taxMinor: 0, cash: 0, upi: 0, card_at_desk: 0, bank_transfer: 0, link: 0, company: 0, refundedMinor: 0, otherCurrency: 0, ...over });
const page = (over = {}) => ({ currency: 'USD', today: '2026-10-12', sales: [], payments: [], salesNotShown: 0, paymentsNotShown: 0, totals: totals(), ...over });
const kind = (over = {}) => ({ count: 0, totalMinor: 0, cash: 0, upi: 0, card_at_desk: 0, bank_transfer: 0, link: 0, company: 0, terminal: 0, refundedMinor: 0, otherCurrency: 0, notShown: 0, ...over });

describe('what the desk does before Take payment, and finding a product (Kd, 2026-12-01)', () => {
  it.each([
    ['cash', 'Collect $23.50 in cash, then press Take payment to record the sale.'],
    ['card_at_desk', 'Take $23.50 on your own card machine, then press Take payment to record the sale.'],
    ['bank_transfer', 'Check that $23.50 has reached your bank, then press Take payment to record the sale.'],
    ['upi', 'Check that $23.50 has arrived by UPI, then press Take payment to record the sale.'],
  ])('%s says what to do, with the total', (method, line) => {
    expect(saleHint(method, '$23.50')).toBe(line);
  });

  it('says nothing while the sale is empty, and never the old line', () => {
    for (const method of ['cash', 'card_at_desk', 'bank_transfer', 'upi']) {
      expect(saleHint(method, null)).toBeNull();
      expect(saleHint(method, '$1.00')).not.toMatch(/yourself|does not charge/);
    }
  });

  it('finds a product by any part of its name, whatever the capitals or spaces around it', () => {
    const products = [{ name: 'Gym towel' }, { name: 'Bottle 07356' }, { name: 'Day pass' }, { name: 'Review Towel 70745' }];
    expect(productsMatching(products, '').map((p) => p.name)).toEqual(['Gym towel', 'Bottle 07356', 'Day pass', 'Review Towel 70745']);
    expect(productsMatching(products, '   ').map((p) => p.name)).toHaveLength(4);
    expect(productsMatching(products, 'TOW').map((p) => p.name)).toEqual(['Gym towel', 'Review Towel 70745']);
    expect(productsMatching(products, ' day ').map((p) => p.name)).toEqual(['Day pass']);
    expect(productsMatching(products, '0735').map((p) => p.name)).toEqual(['Bottle 07356']);
    expect(productsMatching(products, 'protein')).toEqual([]);
  });
});

describe("the day's takings by kind (18q-ii)", () => {
  // A day of one water, a month by card with 10.00 refunded, and a late cancel fee in cash.
  const day = (over = {}) =>
    page({
      totals: totals({ count: 1, payments: 2, totalMinor: 199 + 4999 + 1500, cash: 199 + 1500, card_at_desk: 4999, refundedMinor: 1000, taxMinor: 16 }),
      kinds: {
        products: kind({ count: 1, totalMinor: 199, cash: 199 }),
        memberships: kind({ count: 1, totalMinor: 4999, card_at_desk: 4999, refundedMinor: 1000 }),
        fees: kind({ count: 1, totalMinor: 1500, cash: 1500 }),
      },
      sales: [sale({ totalMinor: 199 })],
      payments: [
        { id: 'm1', kind: 'membership', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'card_at_desk', paidAt: '2026-10-12T15:30:00.000Z', by: null, person: { entryId: 'e2', name: 'Omar Diaz' }, receiptNumber: 50 },
        { id: 'f1', kind: 'fee', typeName: 'Late cancel fee · Spin', amountMinor: 1500, currency: 'USD', method: 'cash', paidAt: '2026-10-12T16:00:00.000Z', by: null, person: { entryId: 'e2', name: 'Omar Diaz' }, receiptNumber: 51 },
      ],
      ...over,
    });

  it('each tab says its own money, and All says the day', () => {
    expect(['all', 'products', 'memberships', 'fees'].map((key) => takingsTabTotal(day(), key))).toEqual(['$66.98', '$1.99', '$49.99', '$15.00']);
  });
  it('a membership paid online from the website, or with Cash App (Q7), is named as its own row names it', () => {
    const web = day({
      totals: totals({ count: 0, payments: 2, totalMinor: 9000 + 4999, online: 9000, cash_app: 4999 }),
      kinds: { products: kind({}), memberships: kind({ count: 2, totalMinor: 9000 + 4999, online: 9000, cash_app: 4999 }), fees: kind({}) },
      sales: [],
    });
    expect(takingsWords(web)).toBe('Revenue today: $139.99 from 2 membership payments. Online payment $90.00 · Cash App $49.99.');
    expect(takingsWords(web, 'memberships')).toBe('Memberships today: $139.99 from 2 membership payments. Online payment $90.00 · Cash App $49.99.');
  });
  it('the line names the kind, its money and how it was paid; All names every kind', () => {
    expect(takingsWords(day())).toBe('Revenue today: $66.98 from 1 sale, 1 membership payment and 1 fee. Cash $16.99 · Card at the desk $49.99.');
    expect(takingsWords(day(), 'products')).toBe('Products today: $1.99 from 1 sale. Cash $1.99.');
    expect(takingsWords(day(), 'memberships')).toBe('Memberships today: $49.99 from 1 membership payment. Card at the desk $49.99.');
    expect(takingsWords(day(), 'fees')).toBe('Fees today: $15.00 from 1 fee. Cash $15.00.');
    expect(takingsWords(day({ day: '2026-10-09', today: '2026-10-12' }), 'fees')).toBe('Fees on 9 Oct 2026: $15.00 from 1 fee. Cash $15.00.');
  });
  it('the Revenue card (V4a-ii), every kind of day: its title and day, its total, what it came from and each way it was paid', () => {
    const cases = [
      // A day of each kind, in a gym in the US: the ways by hand always, others only where money came in by them.
      {
        name: 'today, all three kinds',
        page: day(),
        country: 'US',
        want: { title: 'Revenue today', day: 'Mon 12 Oct', total: '$66.98', from: 'From 1 sale, 1 membership payment and 1 fee', methods: ['Cash $16.99', 'Card at the desk $49.99', 'Bank transfer $0.00'] },
      },
      {
        name: 'an earlier day, on the Terminal',
        page: page({ day: '2026-10-09', today: '2026-10-12', totals: totals({ count: 2, totalMinor: 900, terminal: 900 }) }),
        country: 'US',
        want: { title: 'Revenue on 9 Oct 2026', day: 'Fri 9 Oct', total: '$9.00', from: 'From 2 sales', methods: ['Card on Terminal $9.00', 'Cash $0.00', 'Card at the desk $0.00', 'Bank transfer $0.00'] },
      },
      { name: 'nothing yet today', page: page({ kinds: { products: kind(), memberships: kind(), fees: kind() } }), country: 'US', want: { title: 'Revenue today', day: 'Mon 12 Oct', total: '$0.00', from: 'No sales yet today.', methods: [] } },
      { name: 'nothing on an earlier day', page: page({ day: '2026-11-01', today: '2026-11-02' }), country: 'US', want: { title: 'Revenue on 1 Nov 2026', day: 'Sun 1 Nov', total: '$0.00', from: 'No sales on 1 Nov.', methods: [] } },
      {
        name: 'only money in another currency: no false "nothing"',
        page: page({ currency: 'GBP', totals: totals({ otherCurrency: 1 }) }),
        country: 'GB',
        want: { title: 'Revenue today', day: 'Mon 12 Oct', total: '£0.00', from: null, methods: ['Cash £0.00', 'Card at the desk £0.00', 'Bank transfer £0.00'] },
      },
      { name: 'a gym in India lists UPI', page: page({ currency: 'INR', totals: totals({ count: 1, totalMinor: 5000, upi: 5000 }) }), country: 'IN', want: { title: 'Revenue today', day: 'Mon 12 Oct', total: '₹50.00', from: 'From 1 sale', methods: ['Cash ₹0.00', 'UPI ₹50.00', 'Card at the desk ₹0.00', 'Bank transfer ₹0.00'] } },
    ];
    for (const c of cases) {
      const got = dayRevenue(c.page, c.country);
      expect({ ...got, methods: got.methods.map((m) => `${m.label} ${m.amount}`) }, c.name).toEqual(c.want);
    }
  });
  it("the list's heading counts every row of the day, the newest first", () => {
    // Every class: all shown; a past day; nothing; the server sent only the newest (All, and one kind); a kind's tab counts only its own rows.
    const cases = [
      ['all shown', page(), 3, 'all', "Today's sales", '3 today · the newest first'],
      ['a past day', page({ day: '2026-10-09', today: '2026-10-12' }), 1, 'all', 'Sales on 9 Oct 2026', '1 that day · the newest first'],
      ['nothing', page(), 0, 'all', "Today's sales", null],
      ['130 product sales, 100 sent, and 2 payments', page({ salesNotShown: 30, paymentsNotShown: 0 }), 102, 'all', "Today's sales", 'The newest 102 of 132 today'],
      ['payments past the hundred, on All', page({ salesNotShown: 0, paymentsNotShown: 5 }), 100, 'all', "Today's sales", 'The newest 100 of 105 today'],
      ['the Products tab, 30 left out', page({ salesNotShown: 30, kinds: { products: kind({ count: 130, notShown: 30 }) } }), 100, 'products', "Today's sales", 'The newest 100 of 130 today'],
      ['the Products tab with 2 of its own while 3 payments are on All', page({ kinds: { products: kind({ count: 2 }) } }), 2, 'products', "Today's sales", '2 today · the newest first'],
      ['the Fees tab, nothing', page({ kinds: { fees: kind() } }), 0, 'fees', "Today's sales", null],
    ];
    for (const [name, p, n, key, title, sub] of cases) expect(salesHeading(p, Array.from({ length: n }, (_, i) => i), key), name).toEqual({ title, sub });
  });
  it('a question is split into its title and the rest, for a box in the middle', () => {
    expect(questionParts('Void this sale? 1 × Towel, $5.00.')).toEqual({ title: 'Void this sale?', body: '1 × Towel, $5.00.' });
    expect(questionParts('No question here.')).toEqual({ title: 'No question here.', body: null });
  });
  it('a kind with nothing in it says so, today or on the day picked', () => {
    const empty = page({ kinds: { products: kind(), memberships: kind(), fees: kind() } });
    expect(takingsWords(empty, 'products')).toBe('No product sales yet today.');
    expect(takingsWords(empty, 'memberships')).toBe('No membership payments yet today.');
    expect(takingsWords(empty, 'fees')).toBe('No fees taken yet today.');
    expect(takingsWords({ ...empty, day: '2026-10-09', today: '2026-10-12' }, 'fees')).toBe('No fees taken on 9 Oct 2026.');
  });
  it('a kind whose only rows are in another money never says it had nothing: it says none of the gym’s own money, and the note says why they are listed', () => {
    const moved = page({
      currency: 'GBP',
      totals: totals({ otherCurrency: 2 }),
      kinds: { products: kind(), memberships: kind({ otherCurrency: 1 }), fees: kind({ otherCurrency: 1 }) },
      payments: [{ id: 'm1', kind: 'membership', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'cash', paidAt: '2026-10-12T15:30:00.000Z', by: null, person: null, receiptNumber: 50 }],
    });
    expect(takingsWords(moved, 'memberships')).toBe('Memberships today: £0.00.');
    expect(takingsNotes(moved, 'memberships')).toEqual(['1 sale or payment today was taken in another currency. It is listed below and not added to the total above.']);
    expect(takingsWords(moved)).toBe('Revenue today: £0.00.');
    expect(takingsWords(moved, 'products')).toBe('No product sales yet today.');
  });
  it('each tab notes only its own tax, refunds and left-out rows', () => {
    expect(takingsNotes(day(), 'products')).toEqual(['$0.16 of the product sales is tax.']);
    expect(takingsNotes(day(), 'memberships')).toEqual(['Refunds recorded today: $10.00. They are not taken off the total above.']);
    expect(takingsNotes(day(), 'fees')).toEqual([]);
    const busy = day({ paymentsNotShown: 3, kinds: { products: kind(), memberships: kind({ count: 103, notShown: 3 }), fees: kind({ count: 1 }) } });
    expect(takingsNotes(busy, 'memberships')).toContain('The list shows the newest. 3 earlier ones are not listed.');
    expect(takingsNotes(busy, 'fees')).toEqual([]);
  });
  it('each tab lists only its own rows, and a fee is never called a membership', () => {
    const rows = takingsRows(day(), 'America/Chicago', '12h');
    expect(rowsOfKind(rows, 'all').map((r) => r.title)).toEqual(['Late cancel fee · Spin', '1 Month (membership)', '2 × Water']);
    expect(rowsOfKind(rows, 'products').map((r) => r.title)).toEqual(['2 × Water']);
    expect(rowsOfKind(rows, 'memberships').map((r) => r.title)).toEqual(['1 Month (membership)']);
    expect(rowsOfKind(rows, 'fees').map((r) => r.title)).toEqual(['Late cancel fee · Spin']);
  });
  it('the line under the list says where a payment or a fee is voided, only for what is listed', () => {
    const rows = takingsRows(day(), 'America/Chicago', '12h');
    expect(takingsPaymentsNote(rowsOfKind(rows, 'all'))).toBe("To void or refund a membership payment, or to void a fee, open the member's page.");
    expect(takingsPaymentsNote(rowsOfKind(rows, 'memberships'))).toBe("To void or refund a membership payment, open the member's page.");
    expect(takingsPaymentsNote(rowsOfKind(rows, 'fees'))).toBe("To void a fee, open the member's page.");
    expect(takingsPaymentsNote(rowsOfKind(rows, 'products'))).toBeNull();
  });
});

describe('who may', () => {
  it('each tick opens its own half, and either opens the page', () => {
    expect(canSell(['billing.members'])).toBe(true);
    expect(canSell(['memberships.manage'])).toBe(false);
    expect(canManageProducts(['memberships.manage'])).toBe(true);
    expect(canManageProducts(['billing.members'])).toBe(false);
    expect(canOpenSell(['billing.members'])).toBe(true);
    expect(canOpenSell(['memberships.manage'])).toBe(true);
    expect(canOpenSell(['members.read', 'members.confirm'])).toBe(false);
    expect(canOpenSell(null)).toBe(false);
    expect(canOpenSell(undefined)).toBe(false);
  });
  it('a membership is sold here only by somebody who may also open the person’s page', () => {
    expect(canSellMemberships(['billing.members'])).toBe(false);
    expect(canSellMemberships(['billing.members', 'members.confirm'])).toBe(true);
    expect(canSellMemberships(['members.confirm'])).toBe(false);
  });
  it('an owner and a manager have the page, a trainer does not', () => {
    expect(canOpenSell(ROLE_PRIVILEGES.owner)).toBe(true);
    expect(canOpenSell(ROLE_PRIVILEGES.manager)).toBe(true);
    expect(canOpenSell(ROLE_PRIVILEGES.trainer)).toBe(false);
  });
});

describe('the sale as it is shown', () => {
  it('a product in the picker says its price and what is left', () => {
    expect(productOption(water())).toBe('Water · $1.99');
    expect(productOption(water({ stock: 8 }))).toBe('Water · $1.99 · 8 left');
    expect(productOption(water({ stock: 0 }))).toBe('Water · $1.99 · out of stock');
    expect(productOption(water({ currency: 'GBP' }))).toBe('Water · £1.99');
  });
  it('a line on the Register that names a tab gets that tab; any other line none', () => {
    expect(sellTabNamed('Water is out of stock. Change its stock count under Products if you have more.')?.key).toBe('products');
    expect(sellTabNamed('Staff cannot be used until its amount is saved again in British pounds. Open it under Discounts and press Edit.')?.key).toBe('discounts');
    expect(sellTabNamed('Five off is a fixed amount in GBP. Open it under Discounts and save its amount again.')?.key).toBe('discounts');
    expect(sellTabNamed('The taxes on Water come to more than 30% together. Press Edit on Water under Products and untick one.')?.key).toBe('products');
    expect(sellTabNamed('Enter how many, 1 or more.')).toBeNull();
    expect(sellTabNamed('Find and pick the member, or choose Walk-in.')).toBeNull();
    expect(sellTabNamed(null)).toBeNull();
  });
  it('an address opens the tab it names; Register otherwise', () => {
    expect(sellTabFor('#products', null)).toBe('products');
    expect(sellTabFor('#tax', undefined)).toBe('tax');
    expect(sellTabFor('#discounts', null)).toBe('discounts');
    expect(sellTabFor('#takings', null)).toBe('register');
    expect(sellTabFor('', { showProducts: true })).toBe('products');
    expect(sellTabFor('', { productId: 'p1' })).toBe('products');
    expect(sellTabFor('', { productId: '' })).toBe('register');
    expect(sellTabFor('', { sellTo: { entryId: 'e1', name: 'Maya' } })).toBe('register');
    expect(sellTabFor('', { refundSale: { saleId: 's1' } })).toBe('register');
    expect(sellTabFor(undefined, null)).toBe('register');
  });
  it("a product's tile on the till says its price, what is left, and plus tax only where a tax of the gym's is added on top", () => {
    expect(productTileFacts(water(), TEXAS)).toBe('$1.99 · plus tax');
    expect(productTileFacts(water({ stock: 8 }), TEXAS)).toBe('$1.99 · 8 left · plus tax');
    expect(productTileFacts(water({ stock: 0, taxRateIds: [] }), TEXAS)).toBe('$1.99 · out of stock');
    // Tax already in the price, a rate the gym no longer has, no tax at all: nothing is added on top.
    expect(productTileFacts(water(), { included: true, rates: [rate()] })).toBe('$1.99');
    expect(productTileFacts(water({ taxRateIds: ['gone'] }), TEXAS)).toBe('$1.99');
    expect(productTileFacts(water(), NO_TAX)).toBe('$1.99');
  });
  it('a tile says how many of it are in the sale, as its line has it', () => {
    const lines = [{ productId: 'p1', quantityText: '2', discountId: '' }, { productId: 'p2', quantityText: '', discountId: '' }];
    expect(tileInSale(lines, 'p1')).toBe('2 in sale');
    expect(tileInSale(lines, 'p2')).toBe('In the sale');
    expect(tileInSale(lines, 'p3')).toBeNull();
    expect(tileInSale([{ productId: 'p1', quantityText: '0', discountId: '' }], 'p1')).toBe('In the sale');
  });
  it('how many one sale can hold', () => {
    expect(quantityMax(null)).toBe(99);
    expect(quantityMax(water())).toBe(99);
    expect(quantityMax(water({ stock: 4 }))).toBe(4);
    expect(quantityMax(water({ stock: 500 }))).toBe(99);
  });
  it('no tax: one line, the total', () => {
    expect(saleSummary(water(), 2, NO_TAX)).toEqual({ totalMinor: 398, total: '$3.98', lines: [{ label: 'Total', value: '$3.98', strong: true }] });
  });
  it('tax on top: the price, the tax on a line of its own, then the total', () => {
    expect(saleSummary(water(), 2, TEXAS)).toEqual({
      totalMinor: 431,
      total: '$4.31',
      lines: [
        { label: 'Price', value: '$3.98' },
        { label: 'Sales tax 8.25%', value: '$0.33' },
        { label: 'Total', value: '$4.31', strong: true },
      ],
    });
  });
  it('tax inside the price: the total is the price, and the tax is said under it', () => {
    expect(saleSummary(water({ currency: 'GBP' }), 1, UK)).toEqual({
      totalMinor: 199,
      total: '£1.99',
      lines: [
        { label: 'Total', value: '£1.99', strong: true },
        { label: 'Includes VAT 20%', value: '£0.33' },
      ],
    });
  });
  it('a product the gym does not tax shows no tax line, whatever the rate', () => {
    expect(saleSummary(water({ taxRateIds: [] }), 1, TEXAS).lines).toEqual([{ label: 'Total', value: '$1.99', strong: true }]);
    expect(saleSummary(water({ taxRateIds: [] }), 1, UK).lines).toEqual([{ label: 'Total', value: '$1.99', strong: true }]);
    // A rate since removed is no tax, never a guess at one.
    expect(saleSummary(water({ taxRateIds: ['r-gone'] }), 1, TEXAS).lines).toEqual([{ label: 'Total', value: '$1.99', strong: true }]);
  });
  it('each product charges its own rate, by its own name', () => {
    const two = { included: false, rates: [rate(), rate({ id: 'r2', name: 'Food tax', pcm: 2000 })] };
    expect(saleSummary(water(), 1, two).lines[1]).toEqual({ label: 'Sales tax 8.25%', value: '$0.16' });
    expect(saleSummary(water({ taxRateIds: ['r2'] }), 1, two).lines).toEqual([
      { label: 'Price', value: '$1.99' },
      { label: 'Food tax 2%', value: '$0.04' },
      { label: 'Total', value: '$2.03', strong: true },
    ]);
  });
  it('several taxes on one product: each on its own line, each on the price, adding up to the total (18b-v-a)', () => {
    // Quebec, worked by hand from Revenu Québec's rates: $100.00 is $5.00 GST and $9.98 QST, $114.98.
    const quebec = { included: false, rates: [rate({ id: 'gst', name: 'GST', pcm: 5000 }), rate({ id: 'qst', name: 'QST', pcm: 9975 })] };
    expect(saleSummary(water({ priceMinor: 10000, currency: 'CAD', taxRateIds: ['gst', 'qst'] }), 1, quebec)).toEqual({
      totalMinor: 11498,
      total: 'CA$114.98',
      lines: [
        { label: 'Price', value: 'CA$100.00' },
        { label: 'GST 5%', value: 'CA$5.00' },
        { label: 'QST 9.975%', value: 'CA$9.98' },
        { label: 'Total', value: 'CA$114.98', strong: true },
      ],
    });
    // India, both inside the price: ₹1,180 holds ₹90 CGST and ₹90 SGST.
    const india = { included: true, rates: [rate({ id: 'c', name: 'CGST', pcm: 9000 }), rate({ id: 's', name: 'SGST', pcm: 9000 })] };
    expect(saleSummary(water({ priceMinor: 118000, currency: 'INR', taxRateIds: ['c', 's'] }), 1, india).lines).toEqual([
      { label: 'Total', value: '₹1,180.00', strong: true },
      { label: 'Includes CGST 9%', value: '₹90.00' },
      { label: 'Includes SGST 9%', value: '₹90.00' },
    ]);
  });
  it('nothing to add up with no product, or a number that is not one', () => {
    expect(saleSummary(null, 1, NO_TAX)).toBeNull();
    expect(saleSummary(water(), 0, NO_TAX)).toBeNull();
    expect(saleSummary(water(), 100, NO_TAX)).toBeNull();
  });
  it('why the button is off', () => {
    const ok = { product: water({ stock: 3 }), quantity: 2, who: 'walkin', person: null };
    expect(saleProblem(ok)).toBeNull();
    expect(saleProblem({ ...ok, product: null })).toBe('Pick a product.');
    expect(saleProblem({ ...ok, product: water({ stock: 0 }) })).toBe('Water is out of stock. Change its stock count under Products if you have more.');
    expect(saleProblem({ ...ok, quantity: Number.NaN })).toBe('Enter how many, 1 or more.');
    expect(saleProblem({ ...ok, quantity: 0 })).toBe('Enter how many, 1 or more.');
    expect(saleProblem({ ...ok, quantity: 4 })).toBe('Only 3 left in stock.');
    expect(saleProblem({ ...ok, product: water(), quantity: 100 })).toBe('One sale can hold up to 99.');
    expect(saleProblem({ ...ok, who: 'member' })).toBe('Find and pick the member, or choose Walk-in.');
    expect(saleProblem({ ...ok, who: 'member', person: { entryId: 'e1', name: 'Maya' } })).toBeNull();
    // Priced in the money the gym used before it changed its country: not sold until saved again.
    expect(saleProblem({ ...ok, currency: 'USD' })).toBeNull();
    expect(saleProblem({ ...ok, currency: 'GBP' })).toBe('Water is priced in US dollars, and you now sell in British pounds. Open Water under Products and save its price in British pounds.');
  });
  it('what is said once it is sold', () => {
    expect(soldWords(sale())).toBe('Sold: 2 × Water to Maya Patel. $4.31, cash.');
    expect(soldWords(sale({ person: null, method: 'card_at_desk', quantity: 1, totalMinor: 215 }))).toBe('Sold: 1 × Water to a walk-in. $2.15, card at the desk.');
    expect(soldWords(sale({ person: null, method: 'upi', quantity: 1, totalMinor: 215, currency: 'INR' }))).toBe('Sold: 1 × Water to a walk-in. ₹2.15, UPI.');
  });
  it('a person the search found', () => {
    expect(personOption({ name: 'Maya Patel', email: null, memberNumber: null, past: false })).toBe('Maya Patel');
    expect(personOption({ name: 'Maya Patel', email: 'maya@example.com', memberNumber: '1042', past: true })).toBe('Maya Patel · No. 1042 · maya@example.com · Past member');
  });
});

describe("a member's Refer a friend gift on a sale (20e-ii-b-ii-a)", () => {
  it('names the friend it was for inviting, so staff can see why', () => {
    const sale = { discountName: 'Refer a friend gift', discountMinor: 1000, currency: 'GBP' };
    expect(saleDiscountWords({ ...sale, giftFor: 'Leo Grant' })).toBe('Refer a friend gift for inviting Leo Grant: £10.00 off');
    expect(saleDiscountWords({ ...sale, giftFor: null })).toBe('Refer a friend gift: £10.00 off');
    expect(saleDiscountWords({ ...sale, discountName: 'Summer', discountMinor: 80 })).toBe('Summer: £0.80 off');
  });
});

describe('today', () => {
  it('says nothing was taken, or how much and how', () => {
    expect(takingsWords(page())).toBe('No sales yet today.');
    expect(takingsWords(page({ totals: totals({ count: 1, totalMinor: 199, cash: 199 }) }))).toBe('Revenue today: $1.99 from 1 sale. Cash $1.99.');
    expect(takingsWords(page({ currency: 'INR', totals: totals({ count: 2, totalMinor: 350000, cash: 50000, upi: 300000 }) }))).toBe('Revenue today: ₹3,500.00 from 2 sales. Cash ₹500.00 · UPI ₹3,000.00.');
    expect(takingsWords(page({ totals: totals({ count: 3, payments: 1, totalMinor: 5596, cash: 398, card_at_desk: 4999, bank_transfer: 199 }) }))).toBe(
      'Revenue today: $55.96 from 3 sales and 1 membership payment. Cash $3.98 · Card at the desk $49.99 · Bank transfer $1.99.',
    );
    // Named as the rows under it name them: one thing, one name.
    expect(takingsWords(page({ currency: 'GBP', totals: totals({ payments: 2, totalMinor: 9000, link: 4000, company: 5000 }) }))).toBe(
      'Revenue today: £90.00 from 2 membership payments. Payment link £40.00 · Card on file £50.00.',
    );
  });
  it('the smaller lines are each said only where they are true', () => {
    expect(takingsNotes(page())).toEqual([]);
    expect(takingsNotes(page({ salesNotShown: 2, paymentsNotShown: 1, totals: totals({ taxMinor: 33, refundedMinor: 1000 }) }))).toEqual([
      '$0.33 of the product sales is tax.',
      'Refunds recorded today: $10.00. They are not taken off the total above.',
      'The list shows the newest. 3 earlier ones are not listed.',
    ]);
    expect(takingsNotes(page({ salesNotShown: 1 }))).toEqual(['The list shows the newest. 1 earlier one is not listed.']);
    // What was taken in another money is said, never added in.
    expect(takingsNotes(page({ totals: totals({ otherCurrency: 1 }) }))).toEqual([
      '1 sale or payment today was taken in another currency. It is listed below and not added to the total above.',
    ]);
    expect(takingsNotes(page({ totals: totals({ otherCurrency: 4 }) }))).toEqual([
      '4 sales or payments today were taken in another currency. They are listed below and not added to the total above.',
    ]);
  });
  it('product sales and membership payments are one list, newest first, on the gym’s own clock', () => {
    const payment = { id: 'm1', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'card_at_desk', paidAt: '2026-10-12T15:30:00.000Z', by: null, person: { entryId: 'e2', name: 'Omar Diaz' } };
    const rows = takingsRows(page({ sales: [sale(), sale({ id: 's0', soldAt: '2026-10-12T09:00:00.000Z', person: null, by: null, undone: true, voided: { reason: 'wrong_item', on: '2026-10-12', by: 'Priya Desk' }, canUndo: false })], payments: [payment] }), 'America/Chicago', '12h');
    expect(rows.map((r) => [r.kind, r.title, r.amount, r.facts, r.canUndo, r.undone, r.voided])).toEqual([
      ['payment', '1 Month (membership)', '$49.99', 'Omar Diaz · Card at the desk · 10:30 AM', false, false, null],
      ['sale', '2 × Water', '$4.31', 'Maya Patel · Cash · 9:05 AM · by Sam Desk', true, false, null],
      ['sale', '2 × Water', '$4.31', 'Walk-in · Cash · 4:00 AM', false, true, 'Voided 12 Oct 2026 by Priya Desk · Wrong product or quantity'],
    ]);
    // One voided before reasons were kept says who and when; one whose voider left the app, when.
    expect(saleVoidedLine(sale({ undone: true, voided: { reason: null, on: '2026-10-12', by: 'Sam Desk' } }))).toBe('Voided 12 Oct 2026 by Sam Desk');
    expect(saleVoidedLine(sale({ undone: true, voided: { reason: 'returned', on: '2026-10-12', by: null } }))).toBe('Voided 12 Oct 2026 · Brought back');
    expect(takingsRows(page({ sales: [sale()], payments: null }), 'Europe/London', '24h').map((r) => r.facts)).toEqual(['Maya Patel · Cash · 15:05 · by Sam Desk']);
  });
  it('a sale or payment of somebody deleted for good since reads "A deleted member", never Walk-in, and has no page to open', () => {
    const gone = { id: 'm2', typeName: '1 Month', amountMinor: 4999, currency: 'USD', method: 'cash', paidAt: '2026-10-12T15:30:00.000Z', by: null, person: null };
    const rows = takingsRows(
      page({ sales: [sale({ person: null, personDeleted: true, by: null }), sale({ id: 's0', soldAt: '2026-10-12T09:00:00.000Z', person: null, personDeleted: false, by: null })], payments: [gone] }),
      'America/Chicago',
      '12h',
    );
    expect(rows.map((r) => [r.kind, r.facts, r.person])).toEqual([
      ['payment', 'A deleted member · Cash · 10:30 AM', null],
      ['sale', 'A deleted member · Cash · 9:05 AM', null],
      ['sale', 'Walk-in · Cash · 4:00 AM', null],
    ]);
  });
  it('the Void box says what goes, that it stays crossed out, and who gives the money back', () => {
    expect(voidSaleQuestion(sale())).toBe(
      "Void this sale? 2 × Water, $4.31. It will no longer count in today's total, and it stays in the list crossed out. If you took the money, give it back yourself.",
    );
  });
  it('a purchase on a person’s page', () => {
    expect(purchaseLine(sale())).toEqual({ title: '2 × Water', amount: '$4.31', facts: '12 Oct 2026 · Cash · $0.33 Sales tax', undone: false, voided: null, refundTag: null, receiptNumber: 41 });
    // A sale made before rates had names says "tax".
    expect(saleTaxWords(sale({ taxes: [{ name: null, pcm: 8250, minor: 33 }] }))).toBe('$0.33 tax');
    // Several taxes, each by its name (18b-v-a).
    expect(saleTaxWords(sale({ taxMinor: 1498, taxes: [{ name: 'GST', pcm: 5000, minor: 500 }, { name: 'QST', pcm: 9975, minor: 998 }] }))).toBe('$5.00 GST and $9.98 QST');
    expect(saleTaxWords(sale({ taxMinor: 0 }))).toBeNull();
    expect(purchaseLine(sale({ taxMinor: 0, method: 'bank_transfer', undone: true, voided: { reason: 'mistake', on: '2026-10-12', by: 'Sam Desk' } }))).toEqual({
      title: '2 × Water',
      amount: '$4.31',
      facts: '12 Oct 2026 · Bank transfer',
      undone: true,
      voided: 'Voided 12 Oct 2026 by Sam Desk · Recorded by mistake',
      refundTag: null,
      receiptNumber: 41,
    });
  });
});

describe('products and tax', () => {
  it('a form is checked box by box', () => {
    const good = { ...emptyProductDraft(), name: 'Water', price: '1.99' };
    expect(productProblems(good, 'USD')).toEqual({});
    expect(productProblems({ ...good, name: '  ' }, 'USD')).toEqual({ name: 'Give the product a name.' });
    expect(productProblems({ ...good, name: 'x'.repeat(81) }, 'USD')).toEqual({ name: 'Keep the name to 80 characters.' });
    expect(productProblems({ ...good, name: `Water${String.fromCharCode(0x200b)}` }, 'USD')).toEqual({ name: HIDDEN_TEXT });
    expect(productProblems({ ...good, name: `Wa${String.fromCharCode(10)}ter` }, 'USD')).toEqual({ name: HIDDEN_TEXT });
    for (const price of ['', '0', '0.00', '1,99', '1.999', '-1', 'free']) {
      expect(productProblems({ ...good, price }, 'USD')).toEqual({ price: 'Enter the price as a number above 0, like 9.99.' });
    }
    expect(productProblems({ ...good, counts: true, stock: '' }, 'USD')).toEqual({ stock: 'Enter how many you have, from 0 to 100,000.' });
    expect(productProblems({ ...good, counts: true, stock: '2.5' }, 'USD')).toEqual({ stock: 'Enter how many you have, from 0 to 100,000.' });
    expect(productProblems({ ...good, counts: true, stock: '100001' }, 'USD')).toEqual({ stock: 'Enter how many you have, from 0 to 100,000.' });
    expect(productProblems({ ...good, counts: true, stock: '0' }, 'USD')).toEqual({});
    // The taxes ticked can come to 30% at most together (18b-v-a); 30% itself stands.
    const rates = [rate({ id: 'a', name: 'State', pcm: 20000 }), rate({ id: 'b', name: 'City', pcm: 10001 }), rate({ id: 'c', name: 'Small', pcm: 10000 })];
    expect(productProblems({ ...good, taxRateIds: ['a', 'b'] }, 'USD', rates)).toEqual({
      tax: "These taxes come to 30.001% together. A product's taxes can come to 30% at most. Untick one.",
    });
    expect(productProblems({ ...good, taxRateIds: ['a', 'c'] }, 'USD', rates)).toEqual({});
  });
  it('the form as the server takes it, new and changed', () => {
    // A new product charges the gym's one rate; with no rate, or several, it starts on No tax.
    expect(productBody({ ...emptyProductDraft(TEXAS), name: ' Water ', price: '1.99' }, 'USD', TEXAS.rates)).toEqual({ name: 'Water', priceMinor: 199, taxRateIds: ['r1'], stock: null });
    expect(emptyProductDraft(NO_TAX).taxRateIds).toEqual([]);
    expect(emptyProductDraft({ included: false, rates: [rate(), rate({ id: 'r2', name: 'Food tax' })] }).taxRateIds).toEqual([]);
    expect(productBody({ ...emptyProductDraft(NO_TAX), name: 'Water', price: '1.99' }, 'USD').taxRateIds).toEqual([]);
    const draft = draftFromProduct(water({ stock: 8, taxRateIds: [] }));
    expect(draft).toEqual({ id: 'p1', name: 'Water', price: '1.99', taxRateIds: [], counts: true, stock: '8', updatedAt: '2026-10-12T10:00:00.000Z' });
    expect(productBody({ ...draft, stock: '12' }, 'USD')).toEqual({ name: 'Water', priceMinor: 199, taxRateIds: [], stock: 12, updatedAt: '2026-10-12T10:00:00.000Z' });
    // Rates go in the order they were picked: a product keeps the places of the rates it had (round one, Low).
    const had = draftFromProduct(water({ taxRateIds: ['qst', 'gst'] }));
    expect(productBody({ ...had, taxRateIds: [...had.taxRateIds, 'city'] }, 'USD').taxRateIds).toEqual(['qst', 'gst', 'city']);
  });
  it('a product whose taxes came to more than 30% says why it is not sold, and where to fix it; one put back says what was taken off (round one, High)', () => {
    const tax = { included: false, rates: [rate({ id: 's', name: 'State tax', pcm: 20000 }), rate({ id: 'c', name: 'City tax', pcm: 15000 })] };
    const bar = water({ name: 'Bar', taxRateIds: ['s', 'c'] });
    expect(saleProblem({ product: bar, quantity: 1, who: 'walkin', person: null, tax })).toBe('The taxes on Bar come to more than 30% together. Press Edit on Bar under Products and untick one.');
    expect(saleProblem({ product: water({ taxRateIds: ['s'] }), quantity: 1, who: 'walkin', person: null, tax })).toBeNull();
    expect(restoredWords(bar, { tax, products: [{ ...bar, taxRateIds: ['s'] }] })).toBe(
      'Bar is for sale again. City tax 15% was taken off it, as its taxes came to more than 30% together. Press Edit on Bar to check its tax.',
    );
    expect(restoredWords(water(), { tax: TEXAS, products: [water()] })).toBe('Water is for sale again.');
  });
  it('a product in the list says its price, its tax only where the gym charges one, and its stock', () => {
    expect(productRow(water(), NO_TAX)).toBe('$1.99 · stock not counted');
    expect(productRow(water({ stock: 8 }), TEXAS)).toBe('$1.99 · plus Sales tax 8.25% · 8 in stock');
    expect(productRow(water({ stock: 0, currency: 'GBP' }), UK)).toBe('£1.99 · VAT 20% included · out of stock');
    expect(productRow(water({ taxRateIds: [] }), TEXAS)).toBe('$1.99 · no tax · stock not counted');
    const quebec = { included: false, rates: [rate({ id: 'gst', name: 'GST', pcm: 5000 }), rate({ id: 'qst', name: 'QST', pcm: 9975 })] };
    expect(productRow(water({ taxRateIds: ['gst', 'qst'] }), quebec)).toBe('$1.99 · plus GST 5% and QST 9.975% · stock not counted');
    expect(productRow(water(), NO_TAX, 'USD')).toBe('$1.99 · stock not counted');
    expect(productRow(water(), NO_TAX, 'GBP')).toBe('$1.99 · priced in US dollars: save its price in British pounds to sell it · stock not counted');
  });
  it('a tax rate form', () => {
    expect(emptyRateDraft()).toEqual({ id: null, name: '', rate: '', number: null });
    expect(draftFromRate(rate())).toEqual({ id: 'r1', name: 'Sales tax', rate: '8.25', number: null });
    // Its number is sent only once somebody has typed in its box; emptied, it is taken off (30a-i).
    expect(rateBody({ name: 'GST', rate: '5', number: null })).toEqual({ name: 'GST', pcm: 5000 });
    expect(rateBody({ name: 'GST', rate: '5', number: ' 555 ' })).toEqual({ name: 'GST', pcm: 5000, number: '555' });
    expect(rateBody({ name: 'GST', rate: '5', number: '' })).toEqual({ name: 'GST', pcm: 5000, number: '' });
    expect(rateProblems({ name: ' GST ', rate: '18' })).toEqual({});
    expect(rateBody({ name: ' GST ', rate: ' 18 ' })).toEqual({ name: 'GST', pcm: 18000 });
    expect(rateBody({ name: 'Sales tax', rate: '8.25' })).toEqual({ name: 'Sales tax', pcm: 8250 });
    // Three decimals (18b-v-a): Quebec's QST, New York City's sales tax.
    expect(rateBody({ name: 'QST', rate: '9.975' })).toEqual({ name: 'QST', pcm: 9975 });
    expect(rateProblems({ name: 'Sales tax', rate: '8.875' })).toEqual({});
    expect(draftFromRate(rate({ pcm: 9975 })).rate).toBe('9.975');
    expect(rateProblems({ name: '', rate: '18' })).toEqual({ name: 'Enter a tax name.' });
    expect(rateProblems({ name: 'x'.repeat(31), rate: '18' })).toEqual({ name: 'Keep the name to 30 characters.' });
    expect(rateProblems({ name: `GST${String.fromCharCode(0x200b)}`, rate: '18' })).toEqual({ name: HIDDEN_TEXT });
    for (const typed of ['', '0', '0.000', '8,25', '31', '30.001', '8.2555', '-1', 'ten']) {
      expect(rateProblems({ name: 'GST', rate: typed })).toEqual({ rate: 'Enter a rate from 0.001 to 30, with up to three decimal places.' });
    }
  });
  it('the tax box suggests the gym country’s own tax, and never a rate (18b-iv)', () => {
    // The worst thing: a gym shown another country's tax name, which then prints on its receipts.
    const table = [
      ['US', 'Sales tax'],
      ['GB', 'VAT'],
      ['IE', 'VAT'],
      ['FR', 'VAT'],
      ['ES', 'VAT'],
      ['IN', 'GST'],
      ['AU', 'GST'],
      ['CA', 'GST'],
      ['JP', 'Consumption tax'],
    ];
    for (const [country, name] of table) {
      expect(taxNameHint(country)).toBe(name);
      expect(rateProblems({ name: ' ', rate: '10' }, country)).toEqual({ name: `Enter a tax name, such as ${name}.` });
    }
    for (const country of [null, undefined, 'DE', 'NZ']) {
      expect(taxNameHint(country)).toBe('');
      expect(rateProblems({ name: '', rate: '10' }, country)).toEqual({ name: 'Enter a tax name.' });
    }
    expect(RATE_HINT).toBe('Use the tax name and rate registered with your tax authority.');
    expect(RATE_HINT).not.toMatch(/[0-9%]/);
  });
  it('a rate’s Choose box ticks what charges it, says what another one charges now, and says what was saved', () => {
    const page = {
      tax: { included: false, rates: [rate(), rate({ id: 'r2', name: 'VAT', pcm: 20000 })] },
      membershipTypes: [
        { id: 't1', name: 'Gold', taxRateIds: ['r1'] },
        { id: 't2', name: 'Silver', taxRateIds: ['r2'] },
        { id: 't3', name: 'Bronze', taxRateIds: [] },
      ],
      products: [water()],
    };
    expect(chargeChoices(page, rate(), 'memberships')).toEqual([
      { id: 't1', name: 'Gold', on: true, note: null },
      { id: 't2', name: 'Silver', on: false, note: 'Also charges VAT 20%' },
      { id: 't3', name: 'Bronze', on: false, note: null },
    ]);
    expect(chargeChoices(page, rate(), 'products')).toEqual([{ id: 'p1', name: 'Water', on: true, note: null }]);
    // A product keeps its other rates, and says them (18b-v-a).
    expect(chargeChoices({ ...page, products: [water({ taxRateIds: ['r2'] }), water({ id: 'p2', name: 'Towel', taxRateIds: ['r1', 'r2'] })] }, rate(), 'products')).toEqual([
      { id: 'p1', name: 'Water', on: false, note: 'Also charges VAT 20%' },
      { id: 'p2', name: 'Towel', on: true, note: 'Also charges VAT 20%' },
    ]);
    expect(chargedWords(rate(), ['Gold'])).toBe('Sales tax 8.25% is now charged on Gold.');
    expect(chargedWords(rate(), ['A', 'B', 'C', 'D', 'E'])).toBe('Sales tax 8.25% is now charged on A, B, C and 2 more.');
    expect(chargedWords(rate(), [])).toBe('Sales tax 8.25% is not charged on anything now.');
  });
  it('what a rate leaves out: every mix of products, membership types and memberships already sold', () => {
    for (const [products, membershipTypes, memberships, words] of [
      [0, 0, 0, null],
      [2, 0, 0, 'Not charged on any membership.'],
      [2, 0, 3, 'Not charged on new memberships.'],
      [0, 1, 0, 'Not charged on any product.'],
      [0, 1, 3, 'Not charged on any product.'],
      [0, 0, 3, null],
      [2, 1, 0, null],
      [2, 1, 3, null],
    ]) expect([products, membershipTypes, memberships, rateLeavesOut(rate({ products, membershipTypes, memberships }))]).toEqual([products, membershipTypes, memberships, words]);
  });
  it('what a rate is charged on, and why one in use is not removed', () => {
    expect(rateUses(rate())).toBe('Not charged on anything yet.');
    expect(rateRemoveBlock(rate())).toBeNull();
    expect(rateUses(rate({ products: 1 }))).toBe('Charged on 1 product.');
    expect(rateUses(rate({ products: 3, membershipTypes: 1, memberships: 12 }))).toBe("Charged on 3 products, 1 membership type and 12 members' memberships.");
    expect(rateRemoveBlock(rate({ products: 2 }))).toBe("Sales tax can't be removed: it is charged on 2 products. Untick it on those first.");
    expect(rateRemoveBlock(rate({ memberships: 1 }))).toBe(
      "Sales tax can't be removed: it is charged on 1 member's membership. A membership keeps the tax it was sold with, so Sales tax can be removed once nobody holds one.",
    );
  });
  it('what the gym’s tax is, in one sentence', () => {
    expect(taxLine(NO_TAX)).toBe('You charge no tax yet. Press Add a tax if you need to charge one.');
    expect(taxLine(TEXAS)).toBe('Tax is added on top of the price of each product and membership that charges it.');
    expect(taxLine(UK)).toBe('Your prices include the tax. Each sale and each bill shows how much of it is tax.');
  });
  it('the two ways are explained in the gym’s own money, with sums that are true', () => {
    expect(taxModes('GBP').map((m) => [m.value, m.label, m.hint])).toEqual([
      ['added', 'Added on top of the price', 'For example, with a 10% tax, a price of £100.00 costs the customer £110.00. Standard in the United States and Canada.'],
      ['included', 'Already included in the price', 'For example, with a 10% tax, a price of £100.00 costs the customer £100.00, and £9.09 of it is tax. Standard where VAT, GST or consumption tax applies.'],
    ]);
    // With a rate of its own, the gym reads its own rate, never a made-up 10% (Kd's click-through).
    expect(taxModes('INR', rate({ name: 'GST', pcm: 18000 })).map((m) => m.hint)).toEqual([
      'With GST 18%, a price of ₹100.00 costs the customer ₹118.00. Standard in the United States and Canada.',
      'With GST 18%, a price of ₹100.00 costs the customer ₹100.00, and ₹15.25 of it is tax. Standard where VAT, GST or consumption tax applies.',
    ]);
    // The example's own numbers, by the rule the server uses.
    const ten = [rate({ name: 'Tax', pcm: 10000 })];
    expect(saleSummary(water({ priceMinor: 1000 }), 1, { included: false, rates: ten }).totalMinor).toBe(1100);
    expect(saleSummary(water({ priceMinor: 1000 }), 1, { included: true, rates: ten }).lines[1]).toEqual({ label: 'Includes Tax 10%', value: '$0.91' });
  });
});

describe('round one of 18b-iii', () => {
  const r = (over = {}) => ({ id: 'r1', name: 'GST', pcm: 18000, products: 0, membershipTypes: 0, memberships: 0, ...over });
  it('a rate’s Change form says whose next bill a new percentage reaches', () => {
    expect(rateChangeNote(r())).toBe('A new rate is charged on sales and bills from now on. Sales and bills already made keep the tax they were made with.');
    expect(rateChangeNote(r({ memberships: 1 }))).toBe(
      "A new rate is charged on sales and bills from now on. Sales and bills already made keep the tax they were made with. The next bill of the 1 member's membership that charges GST changes too.",
    );
    expect(rateChangeNote(r({ memberships: 4 }))).toContain("The next bill of the 4 members' memberships that charge GST changes too.");
  });
  it('a free membership is not offered to charge a rate', () => {
    const page = { tax: { included: false, rates: [r()] }, membershipTypes: [{ id: 't1', name: 'Gold', taxRateIds: [], free: false }, { id: 't2', name: 'Free week', taxRateIds: [], free: true }], products: [] };
    expect(chargeChoices(page, r(), 'memberships').map((c) => c.name)).toEqual(['Gold']);
  });
});

describe('a basket lost to a chargeback (18d-iv-e-ii-b)', () => {
  it('reads Chargeback lost once all of it went back, a chargeback among it', () => {
    const lost = { id: 'r1', amountMinor: 500, method: 'terminal', reason: 'chargeback', restocked: 0, refundedOn: '2026-11-02', by: null, receiptNumber: 9, voided: null, square: null };
    const line = (id, lineNo, totalMinor, refunds) => ({ id, lineNo, receiptNumber: 7, itemName: id, quantity: 1, totalMinor, refundedMinor: refunds.reduce((n, r) => n + r.amountMinor, 0), refunds, undone: false, currency: 'USD', method: 'terminal', soldOn: '2026-11-02' });
    // As the server sends a basket: the first line holds only its own refunds, here cash; the chargeback is on the second.
    const first = line('water', 1, 500, [{ ...lost, method: 'cash', reason: 'returned' }]);
    const second = line('gloves', 2, 1500, [{ ...lost, id: 'r2', amountMinor: 1500 }]);
    const basket = { receiptNumber: 7, first, lines: [first, second], totalMinor: 2000, taxMinor: 0, refundedMinor: 2000 };
    expect(basketRefundTag(basket)).toBe('Chargeback lost');
    expect(basketRefundTag({ ...basket, lines: [first, { ...second, refunds: [{ ...second.refunds[0], reason: 'returned' }] }] })).toBe('Refunded');
  });
});
