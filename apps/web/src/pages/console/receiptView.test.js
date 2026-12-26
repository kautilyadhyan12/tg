import { describe, expect, it } from 'vitest';
import { orgWords } from '@app/shared';
import { cancelledLine, noAddressLine, receiptButtonLabel, receiptChargesTax, receiptDay, receiptLines, receiptNotes, receiptPayer, receiptLegalNote, receiptPerson, receiptKind, receiptMeta, receiptPrintHtml, receiptReference, receiptRegisteredName, receiptTitle } from './receiptView';

// A RECEIPT'S WORDS (ROADMAP 18g-i): every line a printed receipt says, from what the
// server sends. Amounts are worked by hand: Texas's 8.25% on $50.00 is $4.13; India's GST
// of 18% inside ₹2,000.00 is ₹305.08 of it.

const common = { number: 12, gym: { name: 'Iron Works', address: '12 High Street' }, on: '2026-10-15', person: 'Maya Patel', personDeleted: false, by: 'Sam', currency: 'USD', cancelled: false };
const payment = (over = {}) => ({
  ...common,
  kind: 'payment',
  item: { name: 'Gold Monthly', covers: { from: '2026-10-15', to: '2026-11-14' } },
  amounts: { listedMinor: 5000, discount: null, taxes: [{ name: 'Sales tax', pcm: 8250, included: false, minor: 413 }], totalMinor: 5413 },
  paidMinor: 5413,
  method: 'cash',
  balance: null,
  refunds: [],
  ...over,
});
const sale = (over = {}) => ({
  ...common,
  kind: 'sale',
  person: null,
  lines: [{ name: 'Water', quantity: 2, unitPriceMinor: 250, amounts: { listedMinor: 500, discount: { name: 'Staff 20', minor: 100 }, taxes: [{ name: 'Sales tax', pcm: 8250, included: false, minor: 33 }], totalMinor: 433 } }],
  totalMinor: 433,
  method: 'card_at_desk',
  ...over,
});
const refund = (over = {}) => ({
  ...common,
  number: 13,
  kind: 'refund',
  forReceipt: 12,
  item: { name: 'Gold Monthly', covers: { from: '2026-10-15', to: '2026-11-14' } },
  refundedMinor: 1000,
  method: 'bank_transfer',
  ...over,
});
const drawn = (receipt) => receiptLines(receipt).map((l) => (l.amount === null ? l.label : `${l.label} | ${l.amount}`));

describe('receiptLines', () => {
  it('a membership sold with a discount: its full price, the discount, the tax on what was left', () => {
    const off = payment({ amounts: { listedMinor: 5000, discount: { name: 'First month 20', minor: 1000 }, taxes: [{ name: 'Sales tax', pcm: 8250, included: false, minor: 330 }], totalMinor: 4330 }, paidMinor: 4330 });
    expect(drawn(off)).toEqual([
      'Gold Monthly, 15 Oct – 14 Nov 2026 | $50.00',
      'Discount: First month 20 | −$10.00',
      'Subtotal | $40.00',
      'Sales tax 8.25% | $3.30',
      'Total | $43.30',
      'Paid by cash | $43.30',
    ]);
  });

  it('a membership paid in full, tax added on top: the price, the tax, the total and how it was paid', () => {
    expect(drawn(payment())).toEqual([
      'Gold Monthly, 15 Oct – 14 Nov 2026 | $50.00',
      'Sales tax 8.25% | $4.13',
      'Total | $54.13',
      'Paid by cash | $54.13',
    ]);
  });

  it('UPI keeps its capitals; the rest read as words (18d-iii-b-i)', () => {
    expect(drawn(payment({ method: 'upi' })).at(-1)).toBe('Paid by UPI | $54.13');
    expect(drawn(payment({ method: 'terminal' })).at(-1)).toBe('Paid by card on Terminal | $54.13');
  });

  it('tax inside the price is said under the total, never added to it', () => {
    const gst = payment({
      currency: 'INR',
      amounts: { listedMinor: 200000, discount: null, taxes: [{ name: 'GST', pcm: 18000, included: true, minor: 30508 }], totalMinor: 200000 },
      paidMinor: 200000,
      method: 'bank_transfer',
    });
    expect(drawn(gst)).toEqual([
      'Gold Monthly, 15 Oct – 14 Nov 2026 | ₹2,000.00',
      'Total | ₹2,000.00',
      'Includes GST 18% | ₹305.08',
      'Before tax | ₹1,694.92',
      'Paid by bank transfer | ₹2,000.00',
    ]);
    expect(drawn({ ...gst, method: 'upi' }).at(-1)).toBe('Paid by UPI | ₹2,000.00');
  });

  it('a bill paid in parts says what was paid before and what is left', () => {
    const first = payment({ amounts: { listedMinor: 6000, discount: null, taxes: [], totalMinor: 6000 }, paidMinor: 2000, balance: { paidBeforeMinor: 0, leftMinor: 4000 } });
    expect(drawn(first)).toEqual(['Gold Monthly, 15 Oct – 14 Nov 2026 | $60.00', 'Bill total | $60.00', 'Paid by cash | $20.00', 'Left to pay | $40.00']);
    const last = payment({ amounts: { listedMinor: 6000, discount: null, taxes: [], totalMinor: 6000 }, paidMinor: 4000, balance: { paidBeforeMinor: 2000, leftMinor: 0 } });
    expect(drawn(last)).toEqual(['Gold Monthly, 15 Oct – 14 Nov 2026 | $60.00', 'Bill total | $60.00', 'Paid before | $20.00', 'Paid by cash | $40.00', 'Left to pay | $0.00']);
  });

  it('a membership of one period says so', () => {
    expect(drawn(payment({ item: { name: 'Day pass', covers: null } }))[0]).toBe('Day pass | $50.00');
  });

  it('a sale: how many at what each, the discount, the tax, the total and how it was paid', () => {
    expect(drawn(sale())).toEqual([
      '2 × Water at $2.50 each | $5.00',
      'Discount: Staff 20 | −$1.00',
      'Subtotal | $4.00',
      'Sales tax 8.25% | $0.33',
      'Total | $4.33',
      'Paid by card at the desk | $4.33',
    ]);
    expect(drawn(sale({ lines: [{ name: 'Water', quantity: 1, unitPriceMinor: 250, amounts: { listedMinor: 250, discount: null, taxes: [], totalMinor: 250 } }], totalMinor: 250, method: 'cash' }))).toEqual([
      '1 × Water | $2.50',
      'Total | $2.50',
      'Paid by cash | $2.50',
    ]);
  });

  it('a refund: which receipt it gives back for, and how much', () => {
    expect(drawn(refund())).toEqual(['Refund for receipt #12', 'Gold Monthly, 15 Oct – 14 Nov 2026', 'Given back by bank transfer | $10.00']);
    expect(drawn(refund({ method: 'upi' })).at(-1)).toBe('Given back by UPI | $10.00');
  });

  it("a refund of a sale at the desk (18p): the sale's receipt and the product", () => {
    expect(drawn(refund({ forReceipt: 41, item: { name: 'Protein tub', covers: null }, method: 'cash', refundedMinor: 2500 }))).toEqual(['Refund for receipt #41', 'Protein tub', 'Given back by cash | $25.00']);
  });
});

describe('the rest of a receipt', () => {
  it('its title, day and who it is for', () => {
    expect(receiptTitle(payment())).toBe('Receipt #12');
    expect(receiptTitle(refund())).toBe('Refund receipt #13');
    expect(receiptDay(payment())).toBe('15 Oct 2026');
    expect(receiptPerson(payment())).toBe('Maya Patel');
    expect(receiptPerson(sale())).toBe('Walk-in');
    // Sold to somebody whose record was deleted for good: theirs, never a walk-in's.
    expect(receiptPerson(sale({ personDeleted: true }))).toBe('A deleted member');
  });

  it('a receipt voided says Voided, in words for what it was', () => {
    expect(cancelledLine(payment())).toBeNull();
    expect(cancelledLine(payment({ cancelled: true }))).toBe('Voided. This payment no longer counts.');
    expect(cancelledLine(sale({ cancelled: true }))).toBe('Voided. This sale no longer counts.');
    expect(cancelledLine(refund({ cancelled: true }))).toBe('Voided. This refund no longer counts.');
  });

  it('the notes: refunds against a payment', () => {
    expect(receiptNotes(payment({ refunds: [{ number: 13, on: '2026-10-16', amountMinor: 1000 }] }))).toEqual(['$10.00 given back on 16 Oct 2026 (refund receipt #13).']);
    expect(receiptNotes(refund())).toEqual([]);
    expect(receiptNotes(sale({ by: null }))).toEqual([]);
    expect(receiptNotes(sale({ by: null, refunds: [{ number: 44, on: '2026-10-16', amountMinor: 250 }] }))).toEqual(['$2.50 given back on 16 Oct 2026 (refund receipt #44).']);
  });

  it("the button says what it opens and whose it is; a gym with no address is told in its own word", () => {
    expect(receiptButtonLabel(12, '2 × Water')).toBe('View receipt #12 for 2 × Water');
    expect(noAddressLine(orgWords('gym'))).toBe("Your gym's address is not on its receipts yet.");
    expect(noAddressLine(orgWords('studio'))).toBe("Your studio's address is not on its receipts yet.");
  });
});

describe('the receipt on paper', () => {
  it('is a page of its own: the gym, the number, the day, who for, the lines with their amounts, the notes', () => {
    const html = receiptPrintHtml(payment({ refunds: [{ number: 13, on: '2026-10-16', amountMinor: 1000 }] }));
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<title>Receipt #12 · Iron Works</title>');
    expect(html).toContain('<div class="gym">Iron Works</div><div class="addr">12 High Street</div><div class="kind">Receipt</div>');
    expect(html).toContain('<tr><td>Receipt no.</td><td>12</td></tr><tr><td>Date</td><td>15 Oct 2026</td></tr><tr><td>For</td><td>Maya Patel</td></tr></table>');
    // Nobody who works there is named, on paper or on screen (Kd, 2026-12-26).
    for (const paper of [html, receiptPrintHtml(payment({ by: 'Sam Desk' }))]) expect(paper).not.toMatch(/Staff|Sam/);
    expect(html).toContain(
      '<tbody><tr><td>Gold Monthly, 15 Oct – 14 Nov 2026</td><td class="amt">$50.00</td></tr><tr><td>Sales tax 8.25%</td><td class="amt">$4.13</td></tr><tr class="total"><td>Total</td><td class="amt">$54.13</td></tr><tr class="strong"><td>Paid by cash</td><td class="amt">$54.13</td></tr></tbody>',
    );
    expect(html).toContain('<div class="notes"><p>$10.00 given back on 16 Oct 2026 (refund receipt #13).</p></div>');
    expect(html).not.toContain('class="cancel"');
  });

  it('a refund is headed Refund receipt; a gym with no address prints none; tax in the price is a quiet line', () => {
    const html = receiptPrintHtml(refund({ gym: { name: 'Iron Works', address: null } }));
    expect(html).toContain('<div class="gym">Iron Works</div><div class="kind">Refund receipt</div>');
    expect(html).toContain('<tr class="plain"><td colspan="2">Refund for receipt #12</td></tr>');
    const gst = receiptPrintHtml(
      payment({ amounts: { listedMinor: 5000, discount: null, taxes: [{ name: 'GST', pcm: 18000, included: true, minor: 763 }], totalMinor: 5000 }, paidMinor: 5000 }),
    );
    expect(gst).toContain('<tr class="plain"><td>Includes GST 18%</td><td class="amt">$7.63</td></tr>');
  });

  it('a receipt voided says so at the top', () => {
    expect(receiptPrintHtml(sale({ cancelled: true }))).toContain('<div class="cancel">Voided. This sale no longer counts.</div>');
  });

  it("what staff or a member typed is printed as words, never as the page's own markup", () => {
    const html = receiptPrintHtml(sale({ person: '<img src=x onerror=alert(1)>', gym: { name: 'Tom & Jerry\'s "Gym"', address: '<b>1</b>' }, lines: [{ name: '</td><script>x</script>', quantity: 1, unitPriceMinor: 250, amounts: { listedMinor: 250, discount: null, taxes: [], totalMinor: 250 } }], totalMinor: 250 }));
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>1</b>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('Tom &amp; Jerry&#39;s &quot;Gym&quot;');
  });
});

describe('a sale of several products (18q)', () => {
  const tax = (minor, included = false, name = 'Sales tax', pcm = 8250) => [{ name, pcm, included, minor }];
  // Two waters at $2.50 with Staff 20 ($1.00 off) and 8.25% on $4.00 ($0.33); a towel at $5.00
  // with 8.25% ($0.41); a bar at $2.50 with County tax 1% ($0.03). By hand: $4.00 + $5.00 + $2.50
  // = $11.50, tax $0.74 + $0.03, total $12.27.
  const lines = [
    { name: 'Water', quantity: 2, unitPriceMinor: 250, amounts: { listedMinor: 500, discount: { name: 'Staff 20', minor: 100 }, taxes: tax(33), totalMinor: 433 } },
    { name: 'Towel', quantity: 1, unitPriceMinor: 500, amounts: { listedMinor: 500, discount: null, taxes: tax(41), totalMinor: 541 } },
    { name: 'Protein bar', quantity: 1, unitPriceMinor: 250, amounts: { listedMinor: 250, discount: null, taxes: tax(3, false, 'County tax', 1000), totalMinor: 253 } },
  ];

  it('prints each product with its discount under it, what they come to, each tax by its rate, one total and how it was paid', () => {
    expect(drawn(sale({ lines, totalMinor: 1227, method: 'cash' }))).toEqual([
      '2 × Water at $2.50 each | $5.00',
      'Discount: Staff 20 | −$1.00',
      '1 × Towel | $5.00',
      '1 × Protein bar | $2.50',
      'Subtotal | $11.50',
      'Sales tax 8.25% | $0.74',
      'County tax 1% | $0.03',
      'Total | $12.27',
      'Paid by cash | $12.27',
    ]);
  });

  it('where the prices hold the tax, says it inside the total, by rate', () => {
    const inside = [
      { name: 'Water', quantity: 1, unitPriceMinor: 200, amounts: { listedMinor: 200, discount: null, taxes: tax(15, true, 'VAT', 8000), totalMinor: 200 } },
      { name: 'Towel', quantity: 1, unitPriceMinor: 540, amounts: { listedMinor: 540, discount: null, taxes: tax(40, true, 'VAT', 8000), totalMinor: 540 } },
    ];
    expect(drawn(sale({ lines: inside, totalMinor: 740, method: 'card_at_desk' }))).toEqual(['1 × Water | $2.00', '1 × Towel | $5.40', 'Total | $7.40', 'Includes VAT 8% | $0.55', 'Before tax | $6.85', 'Paid by card at the desk | $7.40']);
  });

  it('a refund names the product it was for', () => {
    const refunded = sale({ lines, totalMinor: 1227, refunds: [{ number: 52, on: '2026-10-16', amountMinor: 541, item: 'Towel' }] });
    expect(receiptNotes(refunded)[0]).toBe('$5.41 given back for Towel on 16 Oct 2026 (refund receipt #52).');
  });
});

describe('the business and its taxes (30a-i)', () => {
  const taxed = (over = {}) => ({ registeredName: 'Iron House Fitness Inc.', taxNumbers: [{ label: 'GST/HST number', value: '123456789 RT0001' }, { label: 'QST number', value: '1234567890 TQ0001' }], ...over });
  const item = (name, minor, taxes) => ({ name, quantity: 1, unitPriceMinor: minor, amounts: { listedMinor: minor, discount: null, taxes, totalMinor: minor + taxes.reduce((n, t) => n + (t.included ? 0 : t.minor), 0) } });
  const GST = { name: 'GST', pcm: 5000, included: false, minor: 50 };
  const QST = { name: 'QST', pcm: 9975, included: false, minor: 100 };

  it('on paper: the name it is registered under, its address, each tax number under its own name, then what the paper is', () => {
    const html = receiptPrintHtml(payment({ gym: { ...common.gym, ...taxed() } }));
    expect(html).toContain(
      '<div class="gym">Iron Works</div><div class="legal">Iron House Fitness Inc.</div><div class="addr">12 High Street</div><div class="legal">GST/HST number 123456789 RT0001</div><div class="legal">QST number 1234567890 TQ0001</div><div class="kind">Receipt</div>',
    );
    // The same name twice is said once.
    expect(receiptRegisteredName(payment({ gym: { ...common.gym, ...taxed({ registeredName: ' iron works ' }) } }))).toBeNull();
    expect(receiptRegisteredName(payment())).toBeNull();
    const typed = receiptPrintHtml(payment({ gym: { ...common.gym, ...taxed({ registeredName: '<b>x</b>', taxNumbers: [{ label: '<i>L</i>', value: '1' }] }) } }));
    expect(typed).not.toMatch(/<b>x|<i>L/);
  });

  it('a tax invoice is called one, on the screen and on paper; a refund never is', () => {
    const invoice = payment({ document: 'tax_invoice' });
    expect(receiptTitle(invoice)).toBe('Tax invoice #12');
    expect(receiptPrintHtml(invoice)).toContain('<div class="kind">Tax invoice</div>');
    expect(receiptPrintHtml(invoice)).toContain('<td>Invoice no.</td><td>12</td>');
    expect(receiptTitle(payment({ document: 'receipt' }))).toBe('Receipt #12');
    expect(receiptTitle(refund({ document: 'receipt' }))).toBe('Refund receipt #13');
  });

  it('a sale of several products where any was taxed says what each was charged, and which were not', () => {
    const mixed = sale({ lines: [item('Towel', 1000, [GST, QST]), item('Banana', 200, [])], totalMinor: 1350 });
    expect(receiptLines(mixed).slice(0, 2)).toEqual([
      { label: '1 × Towel', amount: '$10.00', mark: 'GST 5%, QST 9.975%' },
      { label: '1 × Banana', amount: '$2.00', mark: 'No tax' },
    ]);
    expect(receiptPrintHtml(mixed)).toContain('<td>1 × Banana<div class="mark">No tax</div></td>');
    // Nothing taxed: nothing to tell apart.
    const plain = sale({ lines: [item('Water', 300, []), item('Banana', 200, [])], totalMinor: 500 });
    expect(receiptLines(plain).some((l) => 'mark' in l)).toBe(false);
  });

  it('whether it charged tax: a sale by any product of it, a payment by its own, a rate of 0 and a refund never', () => {
    expect(receiptChargesTax(sale({ lines: [item('Banana', 200, []), item('Towel', 1000, [GST])] }))).toBe(true);
    expect(receiptChargesTax(payment())).toBe(true);
    expect(receiptChargesTax(payment({ amounts: { listedMinor: 5000, discount: null, taxes: [], totalMinor: 5000 } }))).toBe(false);
    expect(receiptChargesTax(sale({ lines: [item('Banana', 200, [{ ...GST, minor: 0 }])] }))).toBe(false);
    expect(receiptChargesTax(refund())).toBe(false);
  });

  it('as the phone app still draws it, none of this is there', () => {
    const mixed = sale({ lines: [item('Towel', 1000, [GST]), item('Banana', 200, [])], totalMinor: 1250 });
    expect(receiptLines(mixed, { taxDetail: false })[0]).toEqual({ label: '1 × Towel', amount: '$10.00' });
    expect(receiptLines(sale(), { taxDetail: false }).map((l) => l.label)).not.toContain('Subtotal');
  });
});

describe('who paid, where somebody else pays for the person (18i)', () => {
  it('a payment says Paid by, a refund Given back to, a sale and a person paying for themselves say neither', () => {
    expect(receiptPayer(payment({ paidBy: 'Priya Sharma' }))).toEqual({ label: 'Paid by', name: 'Priya Sharma' });
    expect(receiptPayer(refund({ paidBy: 'Priya Sharma' }))).toEqual({ label: 'Given back to', name: 'Priya Sharma' });
    expect(receiptPayer(payment({ paidBy: '  ' }))).toEqual({ label: 'Paid by', name: 'No name on their record' });
    expect(receiptPayer(payment({ paidBy: null, paidByDeleted: true }))).toEqual({ label: 'Paid by', name: 'A deleted member' });
    expect(receiptPayer(refund({ paidBy: null, paidByDeleted: true }))).toEqual({ label: 'Given back to', name: 'A deleted member' });
    expect(receiptPayer(payment({ paidBy: null }))).toBeNull();
    expect(receiptPayer(payment())).toBeNull();
    expect(receiptPayer(sale({ paidBy: null }))).toBeNull();
  });

  it('the paper names the payer under who it is for, as words', () => {
    const html = receiptPrintHtml(payment({ paidBy: '<b>Priya</b>' }));
    expect(html).toContain('<tr><td>For</td><td>Maya Patel</td></tr><tr><td>Paid by</td><td>&lt;b&gt;Priya&lt;/b&gt;</td></tr></table>');
    expect(receiptPrintHtml(payment())).not.toContain('Paid by</td>');
  });
});

describe("a paper's own name and number (30a-ii)", () => {
  const INDIA = { ...common, currency: 'INR', gym: { name: 'Iron Temple', address: 'GS Road, Guwahati', registeredName: null, taxNumbers: [{ label: 'GSTIN', value: '18AAECS4821K1Z5' }], placeOfSupply: 'Assam (18)', note: null } };
  const GST = { name: 'GST', pcm: 5000, included: true, minor: 10000 };
  const invoice = (over = {}) => payment({ ...INDIA, number: 57, document: 'tax_invoice', paper: 'INV-12', amounts: { listedMinor: 210000, discount: null, taxes: [GST], totalMinor: 210000 }, paidMinor: 210000, ...over });
  const note = (over = {}) =>
    refund({ ...INDIA, number: 58, document: 'credit_note', paper: 'CN-3', forReceipt: 57, forOn: '2026-10-15', forDocument: 'tax_invoice', forPaper: 'INV-12', refundedMinor: 105000, method: 'cash', taxes: [{ ...GST, minor: 5000 }], ...over });

  it('India: a tax invoice by its own number, with the number every list shows and the place of supply', () => {
    expect(receiptTitle(invoice())).toBe('Tax invoice INV-12');
    expect(receiptReference(invoice())).toBe('Receipt #57');
    expect(receiptKind(invoice())).toBe('Tax invoice');
    // The rows the box on screen and the printed paper both draw.
    expect(receiptMeta(invoice())).toEqual([
      { label: 'Invoice no.', value: 'INV-12' },
      { label: 'Our reference', value: 'Receipt #57' },
      { label: 'Date', value: '15 Oct 2026' },
      { label: 'Place of supply', value: 'Assam (18)' },
      { label: 'For', value: 'Maya Patel' },
    ]);
    expect(receiptLegalNote(invoice())).toBeNull();
    const html = receiptPrintHtml(invoice());
    expect(html).toContain('<div class="kind">Tax invoice</div></div>');
    expect(html).toContain('<td>Invoice no.</td><td>INV-12</td></tr><tr><td>Our reference</td><td>Receipt #57</td></tr><tr><td>Date</td><td>15 Oct 2026</td></tr><tr><td>Place of supply</td><td>Assam (18)</td></tr>');
  });

  it('a receipt with no number of its own reads as it always has', () => {
    expect(receiptTitle(payment())).toBe('Receipt #12');
    expect([receiptReference(payment()), receiptLegalNote(payment())]).toEqual([null, null]);
    expect(receiptMeta(payment()).map((row) => row.label)).toEqual(['Receipt no.', 'Date', 'For']);
    expect(receiptMeta(payment({ paidBy: 'Priya Sharma' })).at(-1)).toEqual({ label: 'Paid by', value: 'Priya Sharma', payer: true });
    const html = receiptPrintHtml(payment());
    expect(html).toContain('<table class="meta"><tr><td>Receipt no.</td><td>12</td></tr><tr><td>Date</td>');
    expect(html).not.toMatch(/Our reference|Place of supply/);
  });

  it("India: a bill of supply, with the composition scheme's sentence under its name", () => {
    const bill = sale({ ...INDIA, number: 60, document: 'bill_of_supply', paper: 'BOS-4', gym: { ...INDIA.gym, note: 'Composition taxable person, not eligible to collect tax on supplies' } });
    expect(receiptTitle(bill)).toBe('Bill of supply BOS-4');
    expect(receiptLegalNote(bill)).toBe('Composition taxable person, not eligible to collect tax on supplies');
    const html = receiptPrintHtml(bill);
    expect(html).toContain('<div class="kind">Bill of supply</div><div class="legal">Composition taxable person, not eligible to collect tax on supplies</div></div>');
    expect(html).toContain('<td>Bill no.</td><td>BOS-4</td>');
  });

  it('India: a credit note names the invoice and its day, the value before tax, each tax and what was given back', () => {
    expect(receiptTitle(note())).toBe('Credit note CN-3');
    expect(drawn(note())).toEqual(['For tax invoice INV-12 of 15 Oct 2026', 'Gold Monthly, 15 Oct – 14 Nov 2026', 'Before tax | ₹1,000.00', 'GST 5% | ₹50.00', 'Given back by cash | ₹1,050.00']);
    expect(receiptPrintHtml(note())).toContain('<td>Credit note no.</td><td>CN-3</td>');
    // The invoice notes it by the same name and number.
    expect(receiptNotes(invoice({ refunds: [{ number: 58, on: '2026-10-16', amountMinor: 105000, document: 'credit_note', paper: 'CN-3' }] }))).toEqual(['₹1,050.00 given back on 16 Oct 2026 (credit note CN-3).']);
  });

  it('India: one payment of several on a tax invoice says the tax inside it', () => {
    const part = invoice({ paidMinor: 70000, balance: { paidBeforeMinor: 0, leftMinor: 140000 }, paidTaxes: [{ ...GST, minor: 3333 }] });
    expect(drawn(part).slice(-3)).toEqual(['Paid by cash | ₹700.00', 'GST 5% in this payment | ₹33.33', 'Left to pay | ₹1,400.00']);
    expect(drawn(invoice()).some((line) => line.includes('in this payment'))).toBe(false);
  });

  it('Canada: a credit note with the business\'s one number, for the receipt and its day, with the tax given back', () => {
    const back = refund({ document: 'credit_note', paper: null, forOn: '2026-10-15', forDocument: 'receipt', forPaper: null, taxes: [{ name: 'HST', pcm: 13000, included: false, minor: 115 }] });
    expect(receiptTitle(back)).toBe('Credit note #13');
    expect(receiptReference(back)).toBeNull();
    expect(drawn(back)).toEqual(['For receipt #12 of 15 Oct 2026', 'Gold Monthly, 15 Oct – 14 Nov 2026', 'Before tax | $8.85', 'HST 13% | $1.15', 'Given back by bank transfer | $10.00']);
    expect(receiptNotes(payment({ refunds: [{ number: 13, on: '2026-10-16', amountMinor: 1000, document: 'credit_note', paper: null }] }))).toEqual(['$10.00 given back on 16 Oct 2026 (credit note #13).']);
  });

  it('Australia: an adjustment note for a tax invoice', () => {
    const back = refund({ document: 'adjustment_note', forOn: '2026-10-15', forDocument: 'tax_invoice', taxes: [{ name: 'GST', pcm: 10000, included: true, minor: 91 }] });
    expect(receiptTitle(back)).toBe('Adjustment note #13');
    expect(drawn(back)[0]).toBe('For tax invoice #12 of 15 Oct 2026');
    expect(receiptPrintHtml(back)).toContain('<td>Adjustment note no.</td><td>13</td>');
  });

  it('a refund receipt says no tax, whatever was sent; Spain\'s names the receipt by its own number', () => {
    expect(drawn(refund({ document: 'receipt', taxes: [{ name: 'GST', pcm: 5000, included: true, minor: 48 }] }))).toEqual(['Refund for receipt #12', 'Gold Monthly, 15 Oct – 14 Nov 2026', 'Given back by bank transfer | $10.00']);
    const spain = refund({ document: 'receipt', paper: 'R-2', forPaper: 'F-9', taxes: [] });
    expect([receiptTitle(spain), drawn(spain)[0]]).toEqual(['Refund receipt R-2', 'Refund for receipt F-9']);
  });

  it('a refund receipt for a paper with a name of its own says that name, never "receipt"', () => {
    // India: money back on tax invoice INV-11 once the business had answered No.
    const back = refund({ document: 'receipt', forDocument: 'tax_invoice', forPaper: 'INV-11', taxes: [] });
    expect([receiptTitle(back), drawn(back)[0]]).toEqual(['Refund receipt #13', 'Refund for tax invoice INV-11']);
    expect(drawn(refund({ document: 'receipt', forDocument: 'bill_of_supply', forPaper: 'BOS-3', taxes: [] }))[0]).toBe('Refund for bill of supply BOS-3');
    // Australia: a refund receipt for a tax invoice with the business's one count.
    expect(drawn(refund({ document: 'receipt', forDocument: 'tax_invoice', taxes: [] }))[0]).toBe('Refund for tax invoice #12');
    // The member's app still reads the words it always has.
    expect(receiptLines(back, { taxDetail: false })[0].label).toBe('Refund for receipt #12');
  });

  it('as the phone app still draws it, none of this is there', () => {
    expect(receiptLines(note(), { taxDetail: false }).map((l) => l.label)).toEqual(['Refund for receipt #57', 'Gold Monthly, 15 Oct – 14 Nov 2026', 'Given back by cash']);
    const part = invoice({ paidMinor: 70000, balance: { paidBeforeMinor: 0, leftMinor: 140000 }, paidTaxes: [{ ...GST, minor: 3333 }] });
    expect(receiptLines(part, { taxDetail: false }).some((l) => l.label.includes('in this payment'))).toBe(false);
  });
});
