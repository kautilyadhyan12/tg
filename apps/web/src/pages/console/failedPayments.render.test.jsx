// THE FAILED PAYMENTS PAGE, drawn (ROADMAP 18d-iii-ii-b). Only the network is mocked: what staff
// see is read off the real page.
//
// The worst thing the screen could do: Try again on one row sending another row's card, amount or
// bill; a press with no box first; or a Try again offered where the server would refuse it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const svc = { list: vi.fn(), summary: vi.fn() };
const orgApi = { getMine: vi.fn(), getMemberList: vi.fn(), chargeCardOnFile: vi.fn(), chargeFeeToCardOnFile: vi.fn() };
vi.mock('../../api/failedPaymentsApi', () => ({ failedPaymentsService: svc }));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: orgApi };
});
// The person's card box: here it saves a card on one press, as Square's form or a Terminal would.
vi.mock('./MemberCard', () => ({
  default: ({ entryId, onCardSaved }) => (
    <div aria-label={`card box ${entryId}`}>
      <button type="button" onClick={() => onCardSaved?.()}>
        Save the card
      </button>
    </div>
  ),
}));
vi.mock('./MemberListPerson', () => ({
  default: ({ entryId, payNow = null, onClose }) => (
    <div role="dialog" aria-label={`person ${entryId}`} data-pay-now={payNow === null ? 'none' : `${payNow.membershipId} ${String(payNow.feeBillId)}`}>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}));

const FailedPayments = (await import('./FailedPayments')).default;
const FailedPaymentsCard = (await import('../../components/console/FailedPaymentsCard')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['members.read', 'members.confirm', 'billing.members', 'org.manage'],
  timezone: 'America/Chicago',
  clockFormat: '12h',
  country: 'US',
  orgType: 'gym',
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
};
const FRONT_DESK = { ...ORG, staffRole: 'manager', privileges: ['members.read', 'members.confirm', 'billing.members'] };

const declined = (over = {}) => ({ brand: 'VISA', last4: '1000', on: '2026-10-23', reason: 'declined', next: null, stop: 'bank', notice: { state: 'emailed', on: '2026-10-23' }, ...over });
const GINA = {
  billId: '11111111-1111-4111-8111-111111111111',
  entryId: '21111111-1111-4111-8111-111111111111',
  name: 'Gina Declined',
  past: false,
  membershipId: '31111111-1111-4111-8111-111111111111',
  typeName: 'Gold Weekly',
  periodIndex: 1,
  covers: { from: '2026-10-23', to: '2026-10-29' },
  fee: null,
  leftMinor: 2500,
  currency: 'USD',
  declined: declined(),
  retry: { kind: 'charge', card: { brand: 'VISA', last4: '1000' }, payerName: null, expired: false, cardRef: 'ref-gina', amountMinor: 2500 },
};
const NINA = {
  ...GINA,
  billId: '12222222-1111-4111-8111-111111111111',
  entryId: '22222222-1111-4111-8111-111111111111',
  membershipId: '32222222-1111-4111-8111-111111111111',
  name: 'Nina Short',
  declined: declined({ last4: '2000', reason: 'insufficient_funds', next: '2026-10-26', stop: null }),
  retry: { kind: 'wait', from: '2026-10-24T19:15:00.000Z' },
};
const FAY = {
  ...GINA,
  billId: '13333333-1111-4111-8111-111111111111',
  entryId: '23333333-1111-4111-8111-111111111111',
  membershipId: '33333333-1111-4111-8111-111111111111',
  name: 'Fay Fee',
  periodIndex: null,
  covers: null,
  fee: { kind: 'late_cancel', forName: 'Spin', on: '2026-10-21', to: null },
  leftMinor: 1500,
  declined: declined({ last4: '3000' }),
  retry: { kind: 'charge', card: { brand: 'VISA', last4: '3000' }, payerName: 'Mo Fee', expired: false, cardRef: 'ref-fay', amountMinor: 1500 },
};
const EZRA = {
  ...GINA,
  billId: '14444444-1111-4111-8111-111111111111',
  entryId: '24444444-1111-4111-8111-111111111111',
  membershipId: '34444444-1111-4111-8111-111111111111',
  name: 'Ezra Expired',
  past: true,
  declined: declined({ last4: '4000', reason: 'expired', stop: 'new_card' }),
  retry: { kind: 'no', why: 'new_card' },
};
const answer = (over = {}) => ({
  count: 4,
  totals: [{ currency: 'USD', minor: 9000 }],
  square: true,
  payments: [GINA, NINA, FAY, EZRA],
  next: null,
  ...over,
});
const paid = (row, receipt = 33) => ({
  data: {
    charge: {
      id: '41111111-1111-4111-8111-111111111111',
      membershipId: row.membershipId,
      feeBillId: row.fee === null ? null : row.billId,
      amountMinor: row.retry.amountMinor,
      currency: 'USD',
      card: row.retry.card,
      step: 'done',
      outcome: 'paid',
      reason: null,
      receiptNumber: receipt,
    },
  },
});

const open = (org = ORG) => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [org], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={['/console/iron-house/failed-payments']}>
      <Routes>
        <Route path="/console/:orgSlug/failed-payments" element={<FailedPayments />} />
        <Route path="/console/:orgSlug/settings" element={<p>The Settings page</p>} />
      </Routes>
    </MemoryRouter>,
  );
};
const rows = () => screen.getAllByTestId('failed-payment-row');
const row = (name) => rows().find((r) => r.textContent.includes(name));

beforeEach(() => {
  resetConsoleOrgs();
  svc.list.mockResolvedValue(answer());
  svc.summary.mockResolvedValue({ count: 3, totals: [{ currency: 'USD', minor: 6500 }], square: true });
  orgApi.getMemberList.mockResolvedValue({ data: { list: null } });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Failed payments', () => {
  it("Try again asks first in a box under its row, then charges that row's own card, amount and bill", async () => {
    open();
    await screen.findByText('4 failed payments · $90.00 owed');
    expect(orgApi.chargeCardOnFile).not.toHaveBeenCalled();
    const gina = row('Gina Declined');
    fireEvent.click(within(gina).getByRole('button', { name: 'Try again' }));
    // Nothing charged by the first press: the box says what the second will do.
    expect(orgApi.chargeCardOnFile).not.toHaveBeenCalled();
    const box = within(gina).getByTestId('failed-payment-box');
    expect(box.textContent).toContain("$25.00 is charged to Gina Declined's Visa ending 1000 as soon as you press Charge $25.00.");
    orgApi.chargeCardOnFile.mockResolvedValue(paid(GINA));
    fireEvent.click(within(box).getByRole('button', { name: 'Charge $25.00' }));
    await within(gina).findByText('Charged $25.00 to Visa ending 1000. Receipt 33.');
    expect(orgApi.chargeCardOnFile).toHaveBeenCalledTimes(1);
    const [gymId, entryId, membershipId, body] = orgApi.chargeCardOnFile.mock.calls[0];
    expect([gymId, entryId, membershipId]).toEqual(['g1', GINA.entryId, GINA.membershipId]);
    expect(body).toMatchObject({ periodIndex: 1, amountMinor: 2500, cardRef: 'ref-gina' });
    expect(typeof body.requestKey).toBe('string');
    // Paid: no Try again on that row any more, and the heading counted again.
    expect(within(gina).queryByRole('button', { name: 'Try again' })).toBeNull();
    await screen.findByText('3 failed payments · $65.00 owed');
    expect(orgApi.chargeFeeToCardOnFile).not.toHaveBeenCalled();
  });

  it("a fee's Try again charges the fee, on the payer's card, and says whose it is first", async () => {
    open();
    const fay = await waitFor(() => row('Fay Fee'));
    expect(fay.textContent).toContain('Late cancel fee · Spin on');
    fireEvent.click(within(fay).getByRole('button', { name: 'Try again' }));
    expect(within(fay).getByTestId('failed-payment-box').textContent).toContain("Mo Fee's Visa ending 3000");
    orgApi.chargeFeeToCardOnFile.mockResolvedValue(paid(FAY, 34));
    fireEvent.click(within(fay).getByRole('button', { name: 'Charge $15.00' }));
    await within(fay).findByText('Charged $15.00 to Visa ending 3000. Receipt 34.');
    expect(orgApi.chargeFeeToCardOnFile.mock.calls[0].slice(0, 4)).toEqual(['g1', FAY.entryId, FAY.membershipId, FAY.billId]);
    expect(orgApi.chargeFeeToCardOnFile.mock.calls[0][4]).toMatchObject({ amountMinor: 1500, cardRef: 'ref-fay' });
    expect(orgApi.chargeCardOnFile).not.toHaveBeenCalled();
  });

  it('no Try again where the server would refuse it: declined under a day ago, or declined for good; each says why', async () => {
    open();
    const nina = await waitFor(() => row('Nina Short'));
    expect(within(nina).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(nina.textContent).toContain('Not enough funds');
    expect(nina.textContent).toContain('This card can be tried again from 2:15 PM on 24 Oct (Square recommends waiting 24 hours). Or add a new card, or take payment another way.');
    const ezra = row('Ezra Expired');
    expect(within(ezra).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(ezra.textContent).toContain('The bank declined this card permanently. Add a new card, or take payment another way.');
    expect(ezra.textContent).toContain('Past member');
    // Every row opens the person's page, where every other way to pay is.
    fireEvent.click(within(ezra).getByRole('button', { name: 'Open their page' }));
    expect(screen.getByRole('dialog', { name: `person ${EZRA.entryId}` })).toBeTruthy();
  });

  it('a card declined for good: Add a new card opens the card box under the row, and once saved the charge is offered there', async () => {
    const withCard = { ...EZRA, retry: { kind: 'charge', card: { brand: 'VISA', last4: '1111' }, payerName: null, expired: false, cardRef: 'ref-ezra-new', amountMinor: 2500 } };
    open();
    const ezra = await waitFor(() => row('Ezra Expired'));
    expect(within(ezra).queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(within(ezra).getByRole('button', { name: 'Add a new card' }));
    within(ezra).getByLabelText(`card box ${EZRA.entryId}`);
    // The list, read again once the card is saved, offers the charge on the new card.
    svc.list.mockResolvedValue(answer({ payments: [GINA, NINA, FAY, withCard] }));
    fireEvent.click(within(ezra).getByRole('button', { name: 'Save the card' }));
    const box = await within(row('Ezra Expired')).findByTestId('failed-payment-box');
    expect(box.textContent).toContain("Card saved. Charge Ezra Expired's new card now?");
    expect(box.textContent).toContain("$25.00 is charged to Ezra Expired's Visa ending 1111 as soon as you press Charge $25.00.");
    expect(orgApi.chargeCardOnFile).not.toHaveBeenCalled();
    orgApi.chargeCardOnFile.mockResolvedValue(paid(withCard, 35));
    fireEvent.click(within(box).getByRole('button', { name: 'Charge $25.00' }));
    await within(row('Ezra Expired')).findByText('Charged $25.00 to Visa ending 1111. Receipt 35.');
    expect(orgApi.chargeCardOnFile.mock.calls[0][3]).toMatchObject({ periodIndex: 1, amountMinor: 2500, cardRef: 'ref-ezra-new' });
  });

  it('a card waiting a day: Add a new card is offered there too, and the new card is charged at once', async () => {
    const newCard = { ...NINA, retry: { kind: 'charge', card: { brand: 'MASTERCARD', last4: '4444' }, payerName: null, expired: false, cardRef: 'ref-nina-new', amountMinor: 2500 } };
    open();
    const nina = await waitFor(() => row('Nina Short'));
    expect(within(nina).queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(within(nina).getByRole('button', { name: 'Add a new card' }));
    within(nina).getByLabelText(`card box ${NINA.entryId}`);
    svc.list.mockResolvedValue(answer({ payments: [GINA, newCard, FAY, EZRA] }));
    fireEvent.click(within(nina).getByRole('button', { name: 'Save the card' }));
    const box = await within(row('Nina Short')).findByTestId('failed-payment-box');
    expect(box.textContent).toContain("Card saved. Charge Nina Short's new card now?");
    orgApi.chargeCardOnFile.mockResolvedValue(paid(newCard, 36));
    fireEvent.click(within(box).getByRole('button', { name: 'Charge $25.00' }));
    await within(row('Nina Short')).findByText('Charged $25.00 to Mastercard ending 4444. Receipt 36.');
    expect(orgApi.chargeCardOnFile.mock.calls[0].slice(1, 3)).toEqual([NINA.entryId, NINA.membershipId]);
    expect(orgApi.chargeCardOnFile.mock.calls[0][3]).toMatchObject({ amountMinor: 2500, cardRef: 'ref-nina-new' });
  });

  it('charging the only row keeps what happened in that row, under "No failed payments", until the list is read again (M7)', async () => {
    svc.list.mockResolvedValue(answer({ count: 1, totals: [{ currency: 'USD', minor: 2500 }], payments: [GINA] }));
    svc.summary.mockResolvedValue({ count: 0, totals: [], square: true });
    open();
    await screen.findByText('1 failed payment · $25.00 owed');
    const gina = row('Gina Declined');
    fireEvent.click(within(gina).getByRole('button', { name: 'Try again' }));
    orgApi.chargeCardOnFile.mockResolvedValue(paid(GINA));
    fireEvent.click(within(gina).getByRole('button', { name: 'Charge $25.00' }));
    // The count, read again, is nothing: the heading says so, and the row still says what was charged.
    await screen.findByText('No failed payments. When a payment to a card on file fails, it is listed here.');
    expect(within(row('Gina Declined')).getByText('Charged $25.00 to Visa ending 1000. Receipt 33.')).toBeTruthy();
    expect(screen.queryByText(/failed payments? ·/)).toBeNull();
    expect(within(row('Gina Declined')).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a new card added on a row whose old card could be charged: "Checking" until the list names the new card, never a charge box naming the old one (M7)', async () => {
    const newCard = { ...GINA, retry: { ...GINA.retry, card: { brand: 'MASTERCARD', last4: '4444' }, cardRef: 'ref-gina-new' } };
    open();
    const gina = await waitFor(() => row('Gina Declined'));
    fireEvent.click(within(gina).getByRole('button', { name: 'Add a new card' }));
    // The list read again after the save has not answered yet.
    let answerList;
    svc.list.mockImplementation(() => new Promise((resolve) => (answerList = resolve)));
    fireEvent.click(within(gina).getByRole('button', { name: 'Save the card' }));
    await within(row('Gina Declined')).findByText('Card saved. Checking it can be charged…');
    expect(within(row('Gina Declined')).queryByTestId('failed-payment-box')).toBeNull();
    expect(row('Gina Declined').textContent).not.toContain('Visa ending 1000 as soon as');
    await waitFor(() => expect(answerList).toBeTypeOf('function'));
    answerList(answer({ payments: [newCard, NINA, FAY, EZRA] }));
    const box = await within(row('Gina Declined')).findByTestId('failed-payment-box');
    expect(box.textContent).toContain("Card saved. Charge Gina Declined's new card now?");
    expect(box.textContent).toContain("$25.00 is charged to Gina Declined's Mastercard ending 4444 as soon as you press Charge $25.00.");
    expect(within(row('Gina Declined')).queryByText('Card saved. Checking it can be charged…')).toBeNull();
  });

  it('a read of the list begun before the card was saved, answering after it with the old card, keeps "Checking": only a read begun after the save counts (M7, round one)', async () => {
    const newCard = { ...GINA, retry: { ...GINA.retry, card: { brand: 'MASTERCARD', last4: '4444' }, cardRef: 'ref-gina-new' } };
    open();
    const gina = await waitFor(() => row('Gina Declined'));
    fireEvent.click(within(gina).getByRole('button', { name: 'Add a new card' }));
    // Every read from here waits until the test answers it, in turn.
    const answers = [];
    svc.list.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    // Fay's charge is refused as changed: the list is read again, and that read is still on its way...
    orgApi.chargeFeeToCardOnFile.mockRejectedValue(Object.assign(new Error('changed'), { response: { status: 409, data: { message: 'This bill has changed.' } } }));
    fireEvent.click(within(row('Fay Fee')).getByRole('button', { name: 'Try again' }));
    fireEvent.click(within(row('Fay Fee')).getByRole('button', { name: 'Charge $15.00' }));
    await waitFor(() => expect(answers).toHaveLength(1));
    // ...when Gina's new card is saved, which reads it again.
    fireEvent.click(within(row('Gina Declined')).getByRole('button', { name: 'Save the card' }));
    await waitFor(() => expect(answers).toHaveLength(2));
    // The first read answers, from before the save: Gina's old card.
    answers[0](answer());
    await waitFor(() => expect(row('Fay Fee').textContent).toContain('Fay'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(within(row('Gina Declined')).getByText('Card saved. Checking it can be charged…')).toBeTruthy();
    expect(within(row('Gina Declined')).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(row('Gina Declined').textContent).not.toContain('Visa ending 1000 as soon as');
    // The save's own read names the new card: its charge box opens.
    answers[1](answer({ payments: [newCard, NINA, FAY, EZRA] }));
    const box = await within(row('Gina Declined')).findByTestId('failed-payment-box');
    expect(box.textContent).toContain("$25.00 is charged to Gina Declined's Mastercard ending 4444 as soon as you press Charge $25.00.");
  });

  it('a read that began first and answers last is not drawn over a newer one (M7, round one)', async () => {
    const newCard = { ...GINA, retry: { ...GINA.retry, card: { brand: 'MASTERCARD', last4: '4444' }, cardRef: 'ref-gina-new' } };
    open();
    const gina = await waitFor(() => row('Gina Declined'));
    fireEvent.click(within(gina).getByRole('button', { name: 'Add a new card' }));
    const answers = [];
    svc.list.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    orgApi.chargeFeeToCardOnFile.mockRejectedValue(Object.assign(new Error('changed'), { response: { status: 409, data: { message: 'This bill has changed.' } } }));
    fireEvent.click(within(row('Fay Fee')).getByRole('button', { name: 'Try again' }));
    fireEvent.click(within(row('Fay Fee')).getByRole('button', { name: 'Charge $15.00' }));
    await waitFor(() => expect(answers).toHaveLength(1));
    fireEvent.click(within(row('Gina Declined')).getByRole('button', { name: 'Save the card' }));
    await waitFor(() => expect(answers).toHaveLength(2));
    // The save's read answers first, with the new card; the older one answers after, with the old card.
    answers[1](answer({ payments: [newCard, NINA, FAY, EZRA] }));
    await within(row('Gina Declined')).findByTestId('failed-payment-box');
    answers[0](answer());
    await new Promise((resolve) => setTimeout(resolve, 50));
    const box = within(row('Gina Declined')).getByTestId('failed-payment-box');
    expect(box.textContent).toContain('Mastercard ending 4444');
  });

  it('a new card the list does not name (the old card is still the one on file): the row offers its own buttons again, never "Checking" for good (M7)', async () => {
    open();
    const gina = await waitFor(() => row('Gina Declined'));
    fireEvent.click(within(gina).getByRole('button', { name: 'Add a new card' }));
    fireEvent.click(within(gina).getByRole('button', { name: 'Save the card' }));
    await waitFor(() => expect(svc.list).toHaveBeenCalledTimes(2));
    await within(row('Gina Declined')).findByRole('button', { name: 'Try again' });
    expect(within(row('Gina Declined')).queryByTestId('failed-payment-box')).toBeNull();
    expect(within(row('Gina Declined')).queryByText('Card saved. Checking it can be charged…')).toBeNull();
  });

  it("Take payment opens that row's person with that row's own bill: a membership's, or a fee's", async () => {
    open();
    const fay = await waitFor(() => row('Fay Fee'));
    fireEvent.click(within(row('Nina Short')).getByRole('button', { name: 'Take payment' }));
    expect(screen.getByRole('dialog', { name: `person ${NINA.entryId}` }).getAttribute('data-pay-now')).toBe(`${NINA.membershipId} null`);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(within(fay).getByRole('button', { name: 'Take payment' }));
    expect(screen.getByRole('dialog', { name: `person ${FAY.entryId}` }).getAttribute('data-pay-now')).toBe(`${FAY.membershipId} ${FAY.billId}`);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    // Open their page opens the page alone.
    fireEvent.click(within(fay).getByRole('button', { name: 'Open their page' }));
    expect(screen.getByRole('dialog', { name: `person ${FAY.entryId}` }).getAttribute('data-pay-now')).toBe('none');
    expect(orgApi.chargeCardOnFile).not.toHaveBeenCalled();
    expect(orgApi.chargeFeeToCardOnFile).not.toHaveBeenCalled();
  });

  it('a decline the server answers on the press is said in that row, and nothing is marked paid', async () => {
    open();
    const gina = await waitFor(() => row('Gina Declined'));
    fireEvent.click(within(gina).getByRole('button', { name: 'Try again' }));
    orgApi.chargeCardOnFile.mockResolvedValue({ data: { charge: { ...paid(GINA).data.charge, outcome: 'declined', reason: 'insufficient_funds', receiptNumber: null } } });
    fireEvent.click(within(gina).getByRole('button', { name: 'Charge $25.00' }));
    await within(gina).findByText(/Visa ending 1000 was declined\. The card did not have enough funds\./);
    // Square asks for a day before the next try: no Try again on that row now.
    expect(within(gina).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(row('Nina Short').textContent).not.toContain('was declined. The card did not have enough funds. Nothing');
  });

  it('a card saved under a row on the second page: every page shown is read again, and the charge is offered under that row', async () => {
    const ezraNew = { ...EZRA, retry: { kind: 'charge', card: { brand: 'VISA', last4: '1111' }, payerName: null, expired: false, cardRef: 'ref-ezra-new', amountMinor: 2500 } };
    svc.list.mockImplementation((_, from = 0) => Promise.resolve(from === 0 ? answer({ count: 4, payments: [GINA, NINA, FAY], next: 25 }) : answer({ count: 4, payments: [EZRA], next: null })));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await screen.findByText('Ezra Expired');
    const ezra = row('Ezra Expired');
    fireEvent.click(within(ezra).getByRole('button', { name: 'Add a new card' }));
    svc.list.mockImplementation((_, from = 0) => Promise.resolve(from === 0 ? answer({ count: 4, payments: [GINA, NINA, FAY], next: 25 }) : answer({ count: 4, payments: [ezraNew], next: null })));
    fireEvent.click(within(ezra).getByRole('button', { name: 'Save the card' }));
    const box = await within(row('Ezra Expired')).findByTestId('failed-payment-box');
    expect(box.textContent).toContain("Card saved. Charge Ezra Expired's new card now?");
    expect(svc.list).toHaveBeenLastCalledWith('g1', 25);
    expect(rows().length).toBe(4);
  });

  it('a decline that arrives while the second page is open moves its last row down: one page more is read, and the row stays', async () => {
    const NEW = { ...NINA, billId: '15555555-1111-4111-8111-111111111111', entryId: '25555555-1111-4111-8111-111111111111', membershipId: '35555555-1111-4111-8111-111111111111', name: 'Newly Declined' };
    // Page one, then page two with Ezra, its last row; once Newly Declined arrives at the top, Ezra is on page three.
    const before = (from) => (from === 0 ? answer({ count: 4, payments: [GINA, NINA, FAY], next: 25 }) : answer({ count: 4, payments: [EZRA], next: null }));
    const after = (from) => (from === 0 ? answer({ count: 5, payments: [NEW, GINA, NINA], next: 25 }) : from === 25 ? answer({ count: 5, payments: [FAY], next: 50 }) : answer({ count: 5, payments: [EZRA], next: null }));
    svc.list.mockImplementation((_, from = 0) => Promise.resolve(before(from)));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await screen.findByText('Ezra Expired');
    svc.list.mockImplementation((_, from = 0) => Promise.resolve(after(from)));
    fireEvent.click(within(row('Ezra Expired')).getByRole('button', { name: 'Add a new card' }));
    fireEvent.click(within(row('Ezra Expired')).getByRole('button', { name: 'Save the card' }));
    await screen.findByText('Newly Declined');
    expect(svc.list).toHaveBeenLastCalledWith('g1', 50);
    expect(rows().map((r) => within(r).getAllByRole('button')[0].textContent)).toEqual(['Newly Declined', 'Gina Declined', 'Nina Short', 'Fay Fee', 'Ezra Expired']);
  });

  it('a press the server refuses as changed (409) reads the list again, so the row says what is true now', async () => {
    open();
    const gina = await waitFor(() => row('Gina Declined'));
    fireEvent.click(within(gina).getByRole('button', { name: 'Try again' }));
    const reads = svc.list.mock.calls.length;
    svc.list.mockResolvedValue(answer({ payments: [{ ...GINA, retry: { kind: 'wait', from: '2026-10-24T19:15:00.000Z' } }, NINA, FAY, EZRA] }));
    orgApi.chargeCardOnFile.mockRejectedValue(Object.assign(new Error('changed'), { response: { status: 409, data: { message: 'This card was declined less than a day ago.' } } }));
    fireEvent.click(within(gina).getByRole('button', { name: 'Charge $25.00' }));
    await waitFor(() => expect(svc.list.mock.calls.length).toBeGreaterThan(reads));
    await waitFor(() => expect(row('Gina Declined').textContent).toContain('This card can be tried again from'));
    expect(within(row('Gina Declined')).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a press whose answer was lost is never replayed: a new card, or the box opened again, sends a new key', async () => {
    open();
    const gina = await waitFor(() => row('Gina Declined'));
    fireEvent.click(within(gina).getByRole('button', { name: 'Try again' }));
    orgApi.chargeCardOnFile.mockRejectedValue(new Error('Network Error'));
    fireEvent.click(within(gina).getByRole('button', { name: 'Charge $25.00' }));
    await waitFor(() => expect(orgApi.chargeCardOnFile).toHaveBeenCalledTimes(1));
    await within(gina).findByRole('alert');
    fireEvent.click(within(gina).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(gina).getByRole('button', { name: 'Try again' }));
    fireEvent.click(within(gina).getByRole('button', { name: 'Charge $25.00' }));
    await waitFor(() => expect(orgApi.chargeCardOnFile).toHaveBeenCalledTimes(2));
    const [first, second] = orgApi.chargeCardOnFile.mock.calls.map((c) => c[3].requestKey);
    expect(second).not.toBe(first);
    // A new card saved under the row: its charge has a key of its own.
    await within(gina).findByRole('alert');
    fireEvent.click(within(gina).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(gina).getByRole('button', { name: 'Add a new card' }));
    svc.list.mockResolvedValue(answer({ payments: [{ ...GINA, retry: { ...GINA.retry, card: { brand: 'VISA', last4: '1111' }, cardRef: 'ref-gina-new' } }, NINA, FAY, EZRA] }));
    fireEvent.click(within(gina).getByRole('button', { name: 'Save the card' }));
    fireEvent.click(await within(row('Gina Declined')).findByRole('button', { name: 'Charge $25.00' }));
    await waitFor(() => expect(orgApi.chargeCardOnFile).toHaveBeenCalledTimes(3));
    expect(orgApi.chargeCardOnFile.mock.calls[2][3]).toMatchObject({ cardRef: 'ref-gina-new' });
    expect(new Set(orgApi.chargeCardOnFile.mock.calls.map((c) => c[3].requestKey)).size).toBe(3);
  });

  it('none: says so; Square not connected: the owner gets Connect Square, other staff are told who can', async () => {
    svc.list.mockResolvedValue(answer({ count: 0, totals: [], payments: [] }));
    open();
    await screen.findByText('No failed payments.');
    screen.getByText('When a payment to a card on file fails, it is listed here.');
    cleanup();
    resetConsoleOrgs();
    svc.list.mockResolvedValue(answer({ count: 0, totals: [], payments: [], square: false }));
    open();
    fireEvent.click(await screen.findByRole('link', { name: 'Connect Square' }));
    await screen.findByText('The Settings page');
    cleanup();
    resetConsoleOrgs();
    open(FRONT_DESK);
    await screen.findByText('Cards on file are charged through Square. The owner can connect Square in Settings.');
    expect(screen.queryByRole('link', { name: 'Connect Square' })).toBeNull();
  });

  it("in a country with no card payments yet it says what Settings says, and never Connect Square (33f-ii)", async () => {
    svc.list.mockResolvedValue(answer({ count: 0, totals: [], payments: [], square: false }));
    open({ ...ORG, country: 'IN', orgType: 'studio' });
    await screen.findByText("Card and UPI payments for studios in India are coming soon. Until then, record the payments you take at the desk on each person's page.");
    expect(screen.queryByRole('link', { name: 'Connect Square' })).toBeNull();
    expect(document.body.textContent).not.toContain('Square');
  });

  it('staff who do not record payments are told so, and the list is never asked for', async () => {
    open({ ...ORG, staffRole: 'trainer', privileges: ['members.read'] });
    await screen.findByText(`Failed payments needs "Record members' payments" and "Keep the member list and invite". Ask the owner to turn them on for you.`);
    expect(svc.list).not.toHaveBeenCalled();
    cleanup();
    resetConsoleOrgs();
    // Records payments, but does not keep the list: the same, never a page of presses they are refused.
    open({ ...ORG, staffRole: 'trainer', privileges: ['members.read', 'billing.members'] });
    await screen.findByText(/^Failed payments needs/);
    expect(svc.list).not.toHaveBeenCalled();
  });

  it('Show more reads the next page and adds its rows once', async () => {
    svc.list.mockResolvedValueOnce(answer({ count: 5, payments: [GINA], next: 25 })).mockResolvedValueOnce(answer({ count: 5, payments: [GINA, NINA], next: null }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(rows().length).toBe(2));
    expect(svc.list).toHaveBeenLastCalledWith('g1', 25);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});

describe("Overview's Failed payments line", () => {
  const draw = (privileges) =>
    render(
      <MemoryRouter initialEntries={['/console/iron-house']}>
        <Routes>
          <Route path="/console/:orgSlug" element={<FailedPaymentsCard gymId="g1" orgSlug="iron-house" privileges={privileges} />} />
          <Route path="/console/:orgSlug/failed-payments" element={<p>The Failed payments page</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it('how many and how much, with a button that opens the list', async () => {
    draw(ORG.privileges);
    await screen.findByText('3 card payments failed and are still owed.');
    expect(screen.getByText('$65.00 owed')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Open Failed payments' }));
    await screen.findByText('The Failed payments page');
  });

  it('nothing where there are none, and nothing asked for staff who do not record payments', async () => {
    svc.summary.mockResolvedValue({ count: 0, totals: [], square: true });
    draw(ORG.privileges);
    await waitFor(() => expect(svc.summary).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('failed-payments-card')).toBeNull();
    cleanup();
    svc.summary.mockClear();
    draw(['members.read']);
    expect(screen.queryByTestId('failed-payments-card')).toBeNull();
    expect(svc.summary).not.toHaveBeenCalled();
  });
});
