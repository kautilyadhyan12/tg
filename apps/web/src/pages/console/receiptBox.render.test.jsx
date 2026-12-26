// A RECEIPT, OPENED UNDER THE ROW WHOSE BUTTON WAS PRESSED (ROADMAP 18g-i). Only the network
// is mocked: the box reads the receipt by its number, prints that receipt alone, and asks a
// gym with no address for it, typed by whoever may add it and named to whoever may not.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const svc = { purchases: vi.fn(), receipt: vi.fn() };
vi.mock('../../api/registerApi', () => ({ registerService: svc }));
const printHtml = vi.fn();
vi.mock('../../components/console/receiptPrint', () => ({ printHtml }));
const updateOrg = vi.fn();
vi.mock('../../api/orgsApi', async (original) => ({ ...(await original()), orgService: { updateOrg } }));
// The console reads its gyms again after a save; that read is not this box's.
vi.mock('./consoleOrgs', async (original) => ({ ...(await original()), refreshConsoleOrgsAfterChange: () => undefined }));

const MemberPurchases = (await import('./MemberPurchases')).default;

const OWNER = { id: 'g1', slug: 'iron-house', orgType: 'gym', staffRole: 'owner', privileges: ['members.confirm', 'billing.members', 'org.manage'] };
const DESK = { id: 'g1', slug: 'iron-house', orgType: 'gym', staffRole: 'trainer', privileges: ['members.read', 'billing.members'] };
const sale = (over = {}) => ({
  id: 's1',
  itemName: 'Water',
  quantity: 2,
  unitPriceMinor: 250,
  netMinor: 400,
  taxMinor: 33,
  totalMinor: 433,
  taxes: [{ name: 'Sales tax', pcm: 8250, minor: 33 }],
  taxIncluded: false,
  discountName: 'Staff 20',
  discountMinor: 100,
  currency: 'USD',
  method: 'cash',
  soldOn: '2026-10-15',
  soldAt: '2026-10-15T14:05:00.000Z',
  by: 'Sam Desk',
  person: { entryId: 'e1', name: 'Maya Patel' },
  undone: false,
  voided: null,
  canUndo: true,
  receiptNumber: 7,
  ...over,
});
const receipt = (over = {}) => ({
  kind: 'sale',
  number: 7,
  gym: { name: 'Iron House', address: '12 High Street\nAustin TX 78701' },
  on: '2026-10-15',
  person: 'Maya Patel',
  personDeleted: false,
  by: 'Sam Desk',
  currency: 'USD',
  cancelled: false,
  lines: [{ name: 'Water', quantity: 2, unitPriceMinor: 250, amounts: { listedMinor: 500, discount: { name: 'Staff 20', minor: 100 }, taxes: [{ name: 'Sales tax', pcm: 8250, included: false, minor: 33 }], totalMinor: 433 } }],
  totalMinor: 433,
  method: 'cash',
  ...over,
});

const open = (gym = OWNER) =>
  render(
    <MemoryRouter>
      <MemberPurchases gymId="g1" gym={gym} entryId="e1" name="Maya Patel" past={false} />
    </MemoryRouter>,
  );
const pressReceipt = async () => {
  const row = (await screen.findAllByTestId('purchase-row'))[0];
  fireEvent.click(within(row).getByRole('button', { name: 'View receipt #7 for 2 × Water' }));
  return row;
};

afterEach(() => {
  cleanup();
  // Reset, not clear: a value queued for one test must never be read by the next.
  vi.resetAllMocks();
  document.body.className = '';
});

describe('a receipt', () => {
  it('opens in the middle as Receipt #7, says what was bought and paid, and closes', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt());
    open();
    const row = await pressReceipt();
    const paper = await screen.findByTestId('receipt');
    expect(svc.receipt).toHaveBeenCalledWith('g1', 7);
    expect(within(row).getByRole('button', { name: 'View receipt #7 for 2 × Water' }).getAttribute('aria-expanded')).toBe('true');
    expect(paper.textContent).toContain('Iron House');
    expect(within(paper).getByTestId('receipt-title').textContent).toBe('Receipt');
    expect(within(paper).getByTestId('receipt-meta').textContent).toBe('Receipt no.7Date15 Oct 2026ForMaya Patel');
    expect(screen.getByTestId('receipt-lines').textContent).toBe(
      '2 × Water at $2.50 each$5.00Discount: Staff 20−$1.00Subtotal$4.00Sales tax 8.25%$0.33Total$4.33Paid by cash$4.33',
    );
    expect(paper.textContent).not.toMatch(/Staff:|Sam Desk/);
    expect(screen.queryByTestId('receipt-no-address')).toBeNull();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Receipt #7' })).getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('receipt-box')).toBeNull();
  });

  it('Print sends the receipt, laid out as a page of its own, to the printer, and nothing of the console', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt());
    open();
    await pressReceipt();
    await screen.findByTestId('receipt');
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(printHtml).toHaveBeenCalledTimes(1);
    const html = printHtml.mock.calls[0][0];
    for (const words of ['Iron House', '12 High Street', 'Receipt no.', '>7<', '15 Oct 2026', 'Maya Patel', '2 × Water at $2.50 each', '$4.33', 'Paid by cash', 'Thank you.']) expect(html).toContain(words);
    for (const console of ['View receipt', 'Purchases', 'Close', 'c-btn']) expect(html).not.toContain(console);
  });

  // A business in Canada with no number saved (30a-i): this receipt charged tax.
  const CANADA = { ...OWNER, country: 'CA', taxDetails: { registeredName: null, numbers: [] } };

  it('a receipt that charged tax with no number on it: the owner adds it there, and is told this one stays as it was', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt());
    updateOrg.mockResolvedValue({});
    open(CANADA);
    await pressReceipt();
    const ask = await screen.findByTestId('receipt-no-tax-number');
    expect(ask.textContent).toContain("Your GST/HST number isn't on your receipts yet.");
    fireEvent.click(within(ask).getByRole('button', { name: 'Add your GST/HST number' }));
    const field = within(ask).getByRole('textbox', { name: 'GST/HST number' });
    // A person's Social Security number is refused here too, before anything is sent.
    fireEvent.change(field, { target: { value: '078-05-1120' } });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    expect(within(ask).getByRole('alert').textContent).toContain('Social Security number');
    expect(updateOrg).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '123456789 RT0001' } });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved. Your receipts show your GST/HST number from now on. This one was given before, so it stays as it was.')).toBeTruthy();
    expect(updateOrg).toHaveBeenCalledWith('g1', { taxDetails: { registeredName: null, numbers: [{ kind: 'gst_hst', label: null, value: '123456789 RT0001', taxRateId: null }], was: { registeredName: null, numbers: [] } } });
    expect(screen.queryByTestId('receipt-no-tax-number')).toBeNull();
  });

  it('India: a GSTIN added from a receipt by a business that has not answered about GST says what is left, with the button to it', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt());
    updateOrg.mockResolvedValue({});
    open({ ...OWNER, country: 'IN', taxDetails: { registeredName: null, numbers: [] }, gstRegistration: null });
    await pressReceipt();
    const ask = await screen.findByTestId('receipt-no-tax-number');
    fireEvent.click(within(ask).getByRole('button', { name: 'Add your GSTIN' }));
    fireEvent.change(within(ask).getByRole('textbox', { name: 'GSTIN' }), { target: { value: '27AAACI4798L3ZW' } });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('One thing left: say whether your business is registered for GST, so your customers get a tax invoice.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set up GST' }).getAttribute('href')).toBe('/console/iron-house/sell#tax');
  });

  it('a business that answered No is asked for no GSTIN on a receipt that charged tax', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt());
    open({ ...OWNER, country: 'IN', taxDetails: { registeredName: null, numbers: [] }, gstRegistration: 'not_registered' });
    await pressReceipt();
    await screen.findByTestId('receipt');
    expect(screen.queryByTestId('receipt-no-tax-number')).toBeNull();
  });

  it('a new business lacks both its address and its number: each is a line and a button, and one box is open at a time', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt({ gym: { name: 'Iron House', address: null } }));
    updateOrg.mockResolvedValue({});
    open(CANADA);
    await pressReceipt();
    await screen.findByTestId('receipt-no-tax-number');
    expect(screen.queryByLabelText('Postal address')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add your GST/HST number' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add your address' }));
    expect(screen.getByLabelText('Postal address')).toBeTruthy();
    expect(screen.queryByTestId('tax-number-box')).toBeNull();
    // The number saved, only the address is left to add, and its box is open.
    fireEvent.click(screen.getByRole('button', { name: 'Add your GST/HST number' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'GST/HST number' }), { target: { value: '123456789 RT0001' } });
    fireEvent.click(within(screen.getByTestId('tax-number-box')).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/^Saved\. Your receipts show/)).toBeTruthy();
    expect(screen.getByLabelText('Postal address')).toBeTruthy();
    // Print and Close stay at the foot of the box, whatever is open above them.
    expect(screen.getByTestId('receipt-box').querySelector('.c-ask-foot').contains(screen.getByRole('button', { name: 'Print' }))).toBe(true);
  });

  it('nobody is asked who may not add it, where no tax was charged, in the United States, or once there is one', async () => {
    const untaxed = receipt({ lines: [{ name: 'Water', quantity: 2, unitPriceMinor: 250, amounts: { listedMinor: 500, discount: null, taxes: [], totalMinor: 500 } }], totalMinor: 500 });
    const saved = { registeredName: null, numbers: [{ kind: 'gst_hst', label: null, value: '1' }] };
    for (const [gym, paper] of [[{ ...DESK, country: 'CA', taxDetails: null }, receipt()], [CANADA, untaxed], [{ ...CANADA, country: 'US' }, receipt()], [{ ...CANADA, taxDetails: saved }, receipt()]]) {
      svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
      svc.receipt.mockResolvedValue(paper);
      open(gym);
      await pressReceipt();
      await screen.findByTestId('receipt');
      expect(screen.queryByTestId('receipt-no-tax-number')).toBeNull();
      cleanup();
    }
  });

  it("shows the business's registered name and tax numbers of that day", async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt({ document: 'tax_invoice', gym: { name: 'Iron House', address: null, registeredName: 'Iron House Pty Ltd', taxNumbers: [{ label: 'ABN', value: '51 824 753 556' }] } }));
    open(DESK);
    await pressReceipt();
    const paper = await screen.findByTestId('receipt');
    expect(paper.textContent).toContain('Iron House Pty Ltd');
    expect(screen.getByTestId('receipt-tax-number').textContent).toBe('ABN 51 824 753 556');
    expect(paper.textContent).toContain('Tax invoiceInvoice no.7');
  });

  it('a sale voided reads Voided on its receipt', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale({ undone: true, voided: { reason: 'returned', on: '2026-10-12', by: 'Sam Owner' }, canUndo: false })], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt({ cancelled: true }));
    open();
    await pressReceipt();
    expect((await screen.findByTestId('receipt-cancelled')).textContent).toBe('Voided. This sale no longer counts.');
  });

  it('a gym with no address: the owner types it in the box, and the receipt is read again with it', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValueOnce(receipt({ gym: { name: 'Iron House', address: null } })).mockResolvedValueOnce(receipt({ gym: { name: 'Iron House', address: '9 Mill Lane' } }));
    updateOrg.mockResolvedValue({});
    open(OWNER);
    await pressReceipt();
    const ask = await screen.findByTestId('receipt-no-address');
    expect(ask.textContent).toContain("Your gym's address is not on its receipts yet.");
    fireEvent.change(within(ask).getByLabelText('Postal address'), { target: { value: '9 Mill Lane' } });
    fireEvent.click(within(ask).getByRole('button', { name: /Save/ }));
    expect(await screen.findByText('9 Mill Lane', { selector: 'p' })).toBeTruthy();
    expect(updateOrg).toHaveBeenCalledWith('g1', { postalAddress: '9 Mill Lane' });
    expect(svc.receipt).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('receipt-no-address')).toBeNull();
  });

  it('a gym with no address: staff who cannot add it are told who can, with nothing to type', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    svc.receipt.mockResolvedValue(receipt({ gym: { name: 'Iron House', address: null } }));
    open(DESK);
    await pressReceipt();
    const ask = await screen.findByTestId('receipt-no-address');
    expect(ask.textContent).toBe("Your gym's address is not on its receipts yet.The owner can add it in Gym details.");
    expect(within(ask).queryByRole('textbox')).toBeNull();
  });

  it('a receipt that cannot be read says so where it was asked for; Try again says it is reading, then shows it', async () => {
    svc.purchases.mockResolvedValue({ sales: [sale()], notShown: 0 });
    let answer;
    svc.receipt.mockRejectedValueOnce(Object.assign(new Error('down'), { response: { status: 500, data: {} } })).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    open();
    await pressReceipt();
    expect((await screen.findByRole('alert')).textContent).toBe("We couldn't open this receipt. Try again.");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Opening the receipt…')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    answer(receipt());
    expect(await screen.findByTestId('receipt')).toBeTruthy();
  });
});
