// THE MONEY FORMS ON THE NEW CONTROLS (33c-ii).
//
// THE WORST THING THEY COULD DO: record Maya's payment, refund or charge a different way from the one staff picked. So the
// first tests press every way there is, in every form that asks for one, and compare what is marked with what is sent.
// Then the two ways it could go wrong without anybody pressing the wrong one: Square's own ways come while the form is
// already open, or the one chosen goes away.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { giveHeldMembership, heldMembershipView } from '@app/shared';
import { heldAnswer } from './billingFixture';
import { answered, linesOf, pickLine, pickWay, pickedLine, pickedWay, wayValues, wayWords } from '../../test-pickers';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getHeldMemberships: vi.fn(),
      changeHeldMembership: vi.fn(),
      getTerminalPayments: vi.fn(),
      chargeCardOnFile: vi.fn(),
      chargeFeeToCardOnFile: vi.fn(),
      startTerminalPayment: vi.fn(),
      startTerminalFeePayment: vi.fn(),
    },
  };
});

const { billingFor } = await import('./billingFixture');
const { orgService } = await import('../../api/orgsApi');
const MemberMemberships = (await import('./MemberMemberships')).default;
const PayWays = (await import('../../components/console/PayWays')).default;
const MoreMenu = (await import('../../components/console/MoreMenu')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const MAYA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TODAY = '2026-10-20';
const GOLD = { id: '22222222-2222-4222-8222-000000000001', name: 'Gold Monthly', kind: 'recurring', priceMinor: 4999, currency: 'USD', termCount: 1, termUnit: 'month', packClasses: null, packDays: null, taxes: [] };
const VISA = { brand: 'VISA', last4: '1111', expired: false, payerName: null, ref: `${MAYA}:2026-10-01T10:00:00.000Z` };
/** Another card saved in its place: the same person's, another number, another reference. */
const NEW_CARD = { ...VISA, last4: '2222', ref: `${MAYA}:2026-10-20T09:00:00.000Z` };
const DESK = { id: '33333333-3333-4333-8333-000000000001', serial: '108CS1234567', practice: null };
const BACK_ROOM = { id: '33333333-3333-4333-8333-000000000002', serial: '108CS7654321', practice: null };
const FEE = {
  id: '77777777-7777-4777-8777-000000000001', fee: 'late_cancel', forName: 'Spin', on: '2026-10-14', amountMinor: 500, taxes: [], dueOn: '2026-10-14', state: 'overdue', waived: null, payments: [], voidedPayments: [],
  can: { pay: true, waive: true, voidPaymentId: null },
};

function held(paid, fees) {
  const made = giveHeldMembership(GOLD, TODAY, paid, TODAY);
  if (!made.ok) throw new Error(made.reason);
  const m = made.membership;
  const billing = billingFor(1, m, m, GOLD.priceMinor, TODAY);
  return {
    id: '44444444-4444-4444-8444-000000000001', typeId: GOLD.id, typeName: GOLD.name, kind: GOLD.kind, priceMinor: GOLD.priceMinor, currency: GOLD.currency, termCount: 1, termUnit: 'month', packClasses: null, packDays: null,
    startsOn: TODAY, frozenOn: m.frozenOn, classesLeft: m.classesLeft, fromList: false, notCharged: false, refundedInFull: false, discount: null, taxes: [], view: heldMembershipView(m, TODAY),
    billing: fees === undefined ? billing : { ...billing, fees },
  };
}
const page = (memberships) => ({
  data: heldAnswer({ today: TODAY, past: false, memberships, earlierNotShown: 0, types: [GOLD], listed: null, canBill: true, discounts: [], taxIncluded: false }),
});
const offered = ({ terminals = [], cardOnFile = null } = {}) => ({ data: { terminals, waiting: [], square: 'ready', isOwner: true, cardOnFile } });
const draw = (country = 'US') =>
  render(
    <MemoryRouter>
      <MemberMemberships gymId={GYM} gym={{ id: GYM, name: 'Iron House', country }} entryId={MAYA} name="Maya Patel" readOnly={false} />
    </MemoryRouter>,
  );
/** The person's membership, once Square's own ways have been answered too: a form opened before that has them last. */
const row = async () => {
  const [first] = await screen.findAllByTestId('held-membership');
  await answered(orgService.getTerminalPayments);
  return within(first);
};
const openPay = async (m) => {
  fireEvent.click((m ?? (await row())).getByRole('button', { name: 'Record payment' }));
  return within(await screen.findByTestId('held-pay'));
};
const openFeePay = async () => {
  orgService.getHeldMemberships.mockResolvedValue(page([held(true, [FEE])]));
  draw();
  fireEvent.click((await row()).getByRole('button', { name: 'Record payment · $5.00' }));
  return within(screen.getByTestId('held-fee-pay'));
};
/** The two boxes Square's ways are offered in, each drawn and opened with `had` on the screen; `answer` gives Square's next
 *  answer while the box is open. */
const BOXES = [
  ['Record payment', async () => (draw(), openPay())],
  ["a fee's Record payment", openFeePay],
];
const openWith = async (openBox, had) => {
  let give;
  orgService.getTerminalPayments.mockResolvedValueOnce(offered(had)).mockReturnValue(new Promise((resolve) => (give = resolve)));
  const form = await openBox();
  return { form, answer: (next) => act(async () => give(offered(next))) };
};
const howPaid = (form) => form.getByLabelText('Payment method');
const send = (form) => form.getAllByRole('button').find((b) => b.getAttribute('type') === 'submit');
/** What was asked of the server, by the way it takes the money; every other press leaves these at none. */
const sent = () => [
  ...orgService.changeHeldMembership.mock.calls.map((c) => c[4].method),
  ...orgService.startTerminalPayment.mock.calls.map(() => 'terminal'),
  ...orgService.startTerminalFeePayment.mock.calls.map(() => 'terminal'),
  ...orgService.chargeCardOnFile.mock.calls.map(() => 'card_on_file'),
  ...orgService.chargeFeeToCardOnFile.mock.calls.map(() => 'card_on_file'),
];

beforeEach(() => {
  vi.resetAllMocks();
  orgService.getHeldMemberships.mockResolvedValue(page([held(false)]));
  orgService.getTerminalPayments.mockResolvedValue(offered());
  for (const press of ['changeHeldMembership', 'startTerminalPayment', 'startTerminalFeePayment', 'chargeCardOnFile', 'chargeFeeToCardOnFile']) orgService[press].mockReturnValue(new Promise(() => undefined));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const BY_HAND = { US: ['cash', 'card_at_desk', 'bank_transfer'], IN: ['cash', 'upi', 'card_at_desk', 'bank_transfer'] };
const EVERY = Object.entries(BY_HAND).flatMap(([country, ways]) => ['terminal', 'card_on_file', ...ways].map((way) => [way, country]));
const GIVEN = Object.entries(BY_HAND).flatMap(([country, ways]) => ways.map((way) => [way, country]));

describe('the worst thing: the way recorded is the way that is marked', () => {
  it.each(EVERY)("Record payment, %s, in %s", async (way, country) => {
    orgService.getTerminalPayments.mockResolvedValue(offered({ terminals: [DESK], cardOnFile: VISA }));
    draw(country);
    const form = await openPay();
    await waitFor(() => expect(wayValues(howPaid(form))).toEqual(['terminal', 'card_on_file', ...BY_HAND[country]]));
    expect(pickedWay(howPaid(form))).toBe('');
    pickWay(howPaid(form), way);
    expect(pickedWay(howPaid(form))).toBe(way);
    fireEvent.click(send(form));
    await waitFor(() => expect(sent()).toEqual([way]));
  });

  it.each(EVERY)("a fee's Record payment, %s, in %s", async (way, country) => {
    orgService.getHeldMemberships.mockResolvedValue(page([held(true, [FEE])]));
    orgService.getTerminalPayments.mockResolvedValue(offered({ terminals: [DESK], cardOnFile: VISA }));
    draw(country);
    fireEvent.click((await row()).getByRole('button', { name: 'Record payment · $5.00' }));
    const form = within(screen.getByTestId('held-fee-pay'));
    await waitFor(() => expect(wayValues(howPaid(form))).toContain('terminal'));
    pickWay(howPaid(form), way);
    expect(pickedWay(howPaid(form))).toBe(way);
    fireEvent.click(send(form));
    await waitFor(() => expect(sent()).toEqual([way]));
  });

  it.each(GIVEN)('a refund given back by %s, in %s', async (way, country) => {
    orgService.getHeldMemberships.mockResolvedValue(page([held(true)]));
    draw(country);
    const m = await row();
    fireEvent.click(m.getByRole('button', { name: /^More for the payment/ }));
    fireEvent.click(m.getByRole('menuitem', { name: /^Record a refund/ }));
    const form = within(screen.getByTestId('held-refund-form'));
    const back = form.getByLabelText('How you gave it back');
    expect(wayValues(back)).toEqual(BY_HAND[country]);
    pickWay(back, way);
    expect(pickedWay(back)).toBe(way);
    pickLine('Why it was refunded', 'Paid twice', form);
    fireEvent.click(send(form));
    await waitFor(() => expect(sent()).toEqual([way]));
    expect(orgService.changeHeldMembership.mock.calls[0][4].reason).toBe('paid_twice');
  });

  // Kd's own refund in the click-through was saved as "Paid twice" where the sheet said "Charged too much": every reason, then.
  it.each([
    ['Record a refund', 'Why it was refunded', 'Paid twice', 'paid_twice'],
    ['Record a refund', 'Why it was refunded', 'Charged too much', 'charged_too_much'],
    ['Record a refund', 'Why it was refunded', 'Leaving or cancelled', 'leaving'],
    ['Record a refund', 'Why it was refunded', 'Something else', 'other'],
    ['Void payment', 'Why are you voiding it?', 'Recorded by mistake', 'mistake'],
    ['Void payment', 'Why are you voiding it?', 'Wrong amount', 'wrong_amount'],
    ['Void payment', 'Why are you voiding it?', 'Wrong person', 'wrong_person'],
    ['Void payment', 'Why are you voiding it?', 'Something else', 'other'],
  ])('%s: the reason saved is the one marked, "%s" %s', async (item, question, words, reason) => {
    orgService.getHeldMemberships.mockResolvedValue(page([held(true)]));
    draw('IN');
    const m = await row();
    fireEvent.click(m.getByRole('button', { name: /^More for the payment/ }));
    fireEvent.click(m.getByRole('menuitem', { name: new RegExp(`^${item}`) }));
    const refund = item === 'Record a refund';
    if (refund) {
      fireEvent.change(screen.getByLabelText('Amount given back ($)'), { target: { value: '2' } });
      pickWay(screen.getByLabelText('How you gave it back'), 'cash');
    }
    // Every other reason first, so the last one pressed is the one that must be saved.
    for (const other of linesOf(question)) if (other !== words) pickLine(question, other);
    pickLine(question, words);
    expect(pickedLine(question)).toBe(words);
    fireEvent.click(screen.getByRole('button', { name: refund ? 'Record refund' : 'Void payment' }));
    await waitFor(() => expect(orgService.changeHeldMembership).toHaveBeenCalledTimes(1));
    expect(orgService.changeHeldMembership.mock.calls[0][4]).toMatchObject(refund ? { reason, method: 'cash', amountMinor: 200 } : { reason });
  });

  it('the last way pressed is the one recorded, and nothing chosen records nothing', async () => {
    draw();
    const form = await openPay();
    fireEvent.click(send(form));
    expect(form.getByRole('alert').textContent).toBe('Choose a payment method.');
    pickWay(howPaid(form), 'bank_transfer');
    pickWay(howPaid(form), 'cash');
    expect(pickedWay(howPaid(form))).toBe('cash');
    expect(sent()).toEqual([]);
    fireEvent.click(send(form));
    await waitFor(() => expect(sent()).toEqual(['cash']));
  });
});

describe("Square's ways, while the form is open", () => {
  it('that come late go after the others, and take no press in their first second', async () => {
    let answer;
    orgService.getTerminalPayments.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    draw();
    // Opened before Square has answered.
    const form = await openPay(within((await screen.findAllByTestId('held-membership'))[0]));
    expect(wayValues(howPaid(form))).toEqual(['cash', 'card_at_desk', 'bank_transfer']);
    pickWay(howPaid(form), 'cash');
    vi.useFakeTimers();
    await act(async () => answer(offered({ terminals: [DESK], cardOnFile: VISA })));
    expect(wayWords(howPaid(form))).toEqual(['Cash', 'Card at the desk', 'Bank transfer', 'Card on Terminal', 'Card on file · Visa ending 1111']);
    expect(pickedWay(howPaid(form))).toBe('cash');
    // The finger was on its way to Record payment, which the new line has just pushed down.
    pickWay(howPaid(form), 'terminal');
    pickWay(howPaid(form), 'card_on_file');
    expect(pickedWay(howPaid(form))).toBe('cash');
    expect(send(form).textContent).toBe('Record payment');
    act(() => vi.advanceTimersByTime(999));
    pickWay(howPaid(form), 'card_on_file');
    expect(pickedWay(howPaid(form))).toBe('cash');
    act(() => vi.advanceTimersByTime(1));
    pickWay(howPaid(form), 'card_on_file');
    expect(pickedWay(howPaid(form))).toBe('card_on_file');
    expect(send(form).textContent).toBe('Charge $49.99');
  });

  const GONE = [
    ['the card, removed', 'card_on_file', { terminals: [DESK] }],
    ['the card, stopped by its bank', 'card_on_file', { terminals: [DESK], cardOnFile: { ...VISA, stopped: true } }],
    ['the Terminal, unpaired', 'terminal', { cardOnFile: VISA }],
  ];
  it.each(BOXES.flatMap(([box, openBox]) => GONE.map(([name, way, next]) => [box, name, openBox, way, next])))(
    '%s: %s after it was chosen: nothing is marked, nothing moves, and nothing is sent until another is chosen',
    async (_box, _name, openBox, way, next) => {
      const { form, answer } = await openWith(openBox, { terminals: [DESK], cardOnFile: VISA });
      const before = wayValues(howPaid(form));
      expect(before).toEqual(['terminal', 'card_on_file', 'cash', 'card_at_desk', 'bank_transfer']);
      pickWay(howPaid(form), way);
      expect(pickedWay(howPaid(form))).toBe(way);
      await answer(next);
      expect(wayValues(howPaid(form))).toEqual(before);
      expect(pickedWay(howPaid(form))).toBe('');
      pickWay(howPaid(form), way);
      expect(pickedWay(howPaid(form))).toBe('');
      expect(send(form).textContent).toBe('Record payment');
      fireEvent.click(send(form));
      expect(form.getByRole('alert').textContent).toBe('Choose a payment method.');
      expect(sent()).toEqual([]);
      pickWay(howPaid(form), 'cash');
      fireEvent.click(send(form));
      await waitFor(() => expect(sent()).toEqual(['cash']));
    },
  );

  it.each(BOXES)('%s: another card saved in place of the one chosen is not charged until it is chosen', async (_box, openBox) => {
    const { form, answer } = await openWith(openBox, { cardOnFile: VISA });
    pickWay(howPaid(form), 'card_on_file');
    await answer({ cardOnFile: NEW_CARD });
    expect(wayWords(howPaid(form))[0]).toBe('Card on file · Visa ending 2222');
    expect(pickedWay(howPaid(form))).toBe('');
    fireEvent.click(send(form));
    expect(form.getByRole('alert').textContent).toBe('Choose a payment method.');
    expect(sent()).toEqual([]);
    pickWay(howPaid(form), 'card_on_file');
    fireEvent.click(send(form));
    await waitFor(() => expect(sent()).toEqual(['card_on_file']));
    const [call] = [...orgService.chargeCardOnFile.mock.calls, ...orgService.chargeFeeToCardOnFile.mock.calls];
    expect(call.at(-1).cardRef).toBe(NEW_CARD.ref);
  });

  it.each(BOXES)('%s: with two Terminals, the one picked unpaired: the other is asked for, never taken', async (_box, openBox) => {
    const { form, answer } = await openWith(openBox, { terminals: [DESK, BACK_ROOM] });
    pickWay(howPaid(form), 'terminal');
    pickLine('Terminal', /108CS7654321/, form);
    expect(pickedLine('Terminal', form)).toContain('108CS7654321');
    await answer({ terminals: [DESK] });
    expect(pickedWay(howPaid(form))).toBe('terminal');
    expect(pickedLine('Terminal', form)).toBe('');
    fireEvent.click(send(form));
    expect(form.getByRole('alert').textContent).toBe('Choose a Terminal.');
    expect(sent()).toEqual([]);
    pickLine('Terminal', /108CS1234567/, form);
    // The question stays where it was: the button must not move up under the finger.
    expect(pickedLine('Terminal', form)).toContain('108CS1234567');
    fireEvent.click(send(form));
    await waitFor(() => expect(sent()).toEqual(['terminal']));
    const [call] = [...orgService.startTerminalPayment.mock.calls, ...orgService.startTerminalFeePayment.mock.calls];
    expect(call.at(-1).terminalId).toBe(DESK.id);
  });

  it.each(BOXES)('%s: the same answer again changes nothing that was chosen', async (_box, openBox) => {
    const { form, answer } = await openWith(openBox, { terminals: [DESK, BACK_ROOM], cardOnFile: VISA });
    pickWay(howPaid(form), 'terminal');
    pickLine('Terminal', /108CS7654321/, form);
    await answer({ terminals: [DESK, BACK_ROOM], cardOnFile: VISA });
    expect(pickedWay(howPaid(form))).toBe('terminal');
    expect(pickedLine('Terminal', form)).toContain('108CS7654321');
  });

  it("a card box says Cancel, and pressing it records nothing", async () => {
    draw();
    const form = await openPay();
    pickWay(howPaid(form), 'cash');
    expect(form.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(form.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('held-pay')).toBeNull();
    expect(sent()).toEqual([]);
  });
});

describe('the keys', () => {
  // In a browser Enter on a radio button sends the form round it. `fireEvent` says false when the page has stopped that.
  it('Enter on a way, or on a reason, chooses it and never records', async () => {
    const heard = vi.fn();
    const submitted = vi.fn((e) => e.preventDefault());
    render(
      <form onSubmit={submitted}>
        <PayWays value="" onChange={heard} choices={[{ value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }]} />
        <button type="submit">Record payment</button>
      </form>,
    );
    const upi = screen.getByLabelText('UPI');
    expect(fireEvent.keyDown(upi, { key: 'Enter' })).toBe(false);
    expect(heard.mock.calls).toEqual([['upi']]);
    expect(submitted).not.toHaveBeenCalled();
    cleanup();

    orgService.getHeldMemberships.mockResolvedValue(page([held(true)]));
    draw();
    const m = await row();
    fireEvent.click(m.getByRole('button', { name: /^More for the payment/ }));
    fireEvent.click(m.getByRole('menuitem', { name: /^Record a refund/ }));
    const form = within(screen.getByTestId('held-refund-form'));
    expect(fireEvent.keyDown(form.getByLabelText('Charged too much'), { key: 'Enter' })).toBe(false);
    expect(form.getByLabelText('Charged too much').checked).toBe(true);
    expect(sent()).toEqual([]);
  });
});

describe('the ⋯ beside a payment', () => {
  const sizes = (buttonTop, listHeight, windowHeight) => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(windowHeight);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(windowHeight);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(listHeight);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: buttonTop, bottom: buttonTop + 40, left: 500, right: 540, width: 40, height: 40, x: 500, y: buttonTop });
  };
  const openMenu = () => {
    render(<MoreMenu label={null} ariaLabel="More for the payment" items={[{ label: 'Record a refund', onPick: () => undefined }, { label: 'Void payment', onPick: () => undefined }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'More for the payment' }));
    return screen.getByRole('menu');
  };
  afterEach(() => vi.restoreAllMocks());

  it('opens under its button where there is room, and over it near the foot of the window', () => {
    sizes(100, 160, 768);
    expect(openMenu().className).toContain('top-full');
    cleanup();
    sizes(700, 160, 768);
    const over = openMenu();
    expect(over.className).toContain('bottom-full');
    expect(over.style.maxHeight).toBe('');
  });

  it('opens under its button in a low window whose room over it is the smaller', () => {
    sizes(40, 400, 340);
    const low = openMenu();
    expect(low.className).toContain('top-full');
    expect(low.style.overflowY).toBe('auto');
  });

  it('scrolls inside itself where neither side holds it, and Escape shuts it alone and gives the keys back', () => {
    sizes(150, 400, 340);
    const low = openMenu();
    expect(low.style.overflowY).toBe('auto');
    expect(Number.parseInt(low.style.maxHeight, 10)).toBeGreaterThanOrEqual(120);
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Void payment' }), { key: 'Escape' });
    document.removeEventListener('keydown', outside);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More for the payment' }));
    expect(outside).not.toHaveBeenCalled();
  });
});
