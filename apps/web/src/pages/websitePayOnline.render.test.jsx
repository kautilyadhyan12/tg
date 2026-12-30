// Pay online when joining, on a business's website (ROADMAP Stage 2 item 29, Q7).
//
// THE WORST THING THIS SCREEN COULD DO: tell somebody they are a member when nothing was paid, or send Pay an amount, a
// line or an agreement other than the one the box showed. So the first test: Pay sends the line exactly as quoted with
// their name, the page goes only where the server's reply says, and "You're a member" is said only once the server says
// paid. The server decides; the page only asks it.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const api = {
  getPage: vi.fn(),
  sendEnquiry: vi.fn(),
  joinQuote: vi.fn(),
  joinCode: vi.fn(),
  joinPay: vi.fn(),
  joinStatus: vi.fn(),
  visit: vi.fn(),
};
vi.mock('../api/publicPageApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    websiteApi: (base) => ({
      ...actual.websiteApi(base),
      getPage: (slug) => api.getPage(slug),
      sendEnquiry: (slug, body) => api.sendEnquiry(slug, body),
      joinQuote: (slug, body) => api.joinQuote(slug, body),
      joinCode: (slug, body) => api.joinCode(slug, body),
      joinPay: (slug, body) => api.joinPay(slug, body),
      joinStatus: (slug, id) => api.joinStatus(slug, id),
      visit: (slug, from) => api.visit(slug, from),
    }),
  };
});
const leave = vi.fn();
vi.mock('./leavePage', () => ({ leaveFor: (url) => leave(url) }));

const GymPublicPage = (await import('./GymPublicPage')).default;

const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DESK = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PAYMENT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SQUARE = 'https://square.link/u/abc123';

const PAGE = {
  name: 'Canal Street Gym',
  city: 'Austin',
  orgType: 'gym',
  about: 'Friendly gym by the canal.',
  facilities: [],
  ownFacilities: [],
  photos: [],
  hours: { mode: 'open_24h', timezone: 'America/Chicago', clockFormat: '12h', week: [], savedWeek: [], closures: [] },
  robotCheckKey: 'site-key',
  memberships: [
    { typeId: GOLD, name: 'Gold Monthly', description: null, ask: 'join', free: false, online: true, price: '$90.00 every month', amount: '$90.00', per: 'every month', details: [] },
    { typeId: DESK, name: 'Desk Pack', description: null, ask: 'join', free: false, online: false, price: '$50.00', amount: '$50.00', per: '', details: [] },
  ],
};

/** The line as the server quotes it: `name` is the name typed, in its Member line and its key. */
const lineFor = (name, { agreementId = AGREEMENT, amountMinor = 13500 } = {}) => ({
  typeId: GOLD,
  name: 'Gold Monthly',
  currency: 'USD',
  priceMinor: 9000,
  factsKey: (name === '' ? 'a' : 'b').repeat(64),
  facts: [...(name === '' ? [] : [{ label: 'Member', value: name }]), { label: 'Price', value: '$90.00 every month' }],
  firstPayment: { amountMinor, joiningFeeMinor: 4500, part: false, covers: null },
  repeats: true,
  renews: { amountMinor: 9000, from: '2027-02-01', every: { count: 1, unit: 'month' } },
  agreement: agreementId === null ? null : { id: agreementId, name: null, version: 1, text: 'Cancel with 30 days’ notice.' },
});
const quoted = (name, opts) => ({ data: { gym: { name: 'Canal Street Gym' }, line: lineFor(name, opts), cashApp: true } });
const payment = (state, more = {}) => ({ data: { payment: { id: PAYMENT, state, url: state === 'open' ? SQUARE : null, name: 'Gold Monthly', gymName: 'Canal Street Gym', invited: true, ...more } } });

const turnstile = { render: vi.fn(), reset: vi.fn(), remove: vi.fn() };

beforeEach(() => {
  // A day carries its year only when it is not this one, so today is fixed (the clock alone; the timers are real).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00Z') });
  window.turnstile = turnstile;
  window.history.replaceState(null, '', '/gyms/canal-street-gym');
  window.sessionStorage.clear();
  for (const fn of [...Object.values(api), ...Object.values(turnstile), leave]) fn.mockReset();
  turnstile.render.mockReturnValue('widget-1');
  api.getPage.mockResolvedValue({ data: { page: PAGE } });
  api.joinQuote.mockImplementation((_slug, body) => Promise.resolve(quoted(body.name)));
  api.joinCode.mockResolvedValue({ data: { message: 'We sent a 6-digit code to vera@gmail.com. Enter it to pay.', resendAfterSeconds: 60, expiresInSeconds: 600 } });
  api.joinPay.mockResolvedValue(payment('open'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete window.turnstile;
});

const draw = () =>
  render(
    <MemoryRouter initialEntries={['/gyms/canal-street-gym']}>
      <Routes>
        <Route path="/gyms/:slug" element={<GymPublicPage />} />
      </Routes>
    </MemoryRouter>,
  );
const line = (name) => screen.getAllByTestId('page-membership').find((li) => within(li).queryByRole('heading', { name }) !== null);

/** Opens Gold Monthly's Join box and waits for its price. */
async function openGold() {
  draw();
  await screen.findByRole('heading', { name: 'Memberships' });
  fireEvent.click(within(line('Gold Monthly')).getByRole('button', { name: 'Join' }));
  const box = within(line('Gold Monthly')).getByTestId('join-box');
  await within(box).findByText('Includes a $45.00 joining fee.');
  expect(within(box).getByText('Due today')).toBeTruthy();
  expect(within(box).getByTestId('due-today').textContent).toBe('$135.00');
  return box;
}
function fill(box, { name = 'Vera Ortiz', email = 'Vera@gmail.com', adult = true, agree = true } = {}) {
  fireEvent.change(within(box).getByLabelText('Name'), { target: { value: name } });
  fireEvent.change(within(box).getByLabelText('Email *'), { target: { value: email } });
  if (adult) fireEvent.click(within(box).getByLabelText(/I'm 18 or older/));
  if (agree) fireEvent.click(within(box).getByLabelText(/I have read and agree to/));
}

describe('THE WORST THING: a member without a payment, or Pay for something the box did not show', () => {
  it('Pay sends the line as quoted with their name, the page goes only where the reply says, and nobody is told they joined', async () => {
    const box = await openGold();
    expect(box.textContent).toContain('Join Canal Street Gym online and pay now.');
    expect(box.textContent).toMatch(/Then \$90\.00 every month from .*2027, paid in the KWAZO app or at Canal Street Gym\./);
    expect(box.textContent).toContain('Cash App');
    fill(box);
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    await within(box).findByLabelText('Code from the email');
    // Quoted again with the name typed, before any code is sent; the code goes to the address typed.
    expect(api.joinQuote).toHaveBeenLastCalledWith('canal-street-gym', { typeId: GOLD, name: 'Vera Ortiz' });
    expect(api.joinCode).toHaveBeenCalledWith('canal-street-gym', { email: 'vera@gmail.com' });
    expect(box.textContent).toContain('We sent a 6-digit code to vera@gmail.com. Enter it to pay.');
    fireEvent.change(within(box).getByLabelText('Code from the email'), { target: { value: '12 34 56' } });
    fireEvent.click(within(box).getByRole('button', { name: /Pay \$135\.00/ }));
    await waitFor(() => expect(leave).toHaveBeenCalledWith(SQUARE));
    expect(api.joinPay).toHaveBeenCalledTimes(1);
    const [slug, body] = api.joinPay.mock.calls[0];
    expect(slug).toBe('canal-street-gym');
    expect(body).toEqual({
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      typeId: GOLD,
      amountMinor: 13500,
      factsKey: 'b'.repeat(64),
      name: 'Vera Ortiz',
      email: 'vera@gmail.com',
      phone: null,
      code: '123456',
      adult: true,
      agreement: { agreementId: AGREEMENT },
    });
    expect(screen.queryByText(/you.re a member|welcome|you have joined/i)).toBeNull();
  });

  it('opened from the card posted online, Pay says so (Q5), and nothing else in it changes', async () => {
    window.history.replaceState(null, '', '/gyms/canal-street-gym?from=post');
    const box = await openGold();
    expect(api.visit).toHaveBeenCalledWith('canal-street-gym', 'post');
    fill(box);
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    await within(box).findByLabelText('Code from the email');
    fireEvent.change(within(box).getByLabelText('Code from the email'), { target: { value: '123456' } });
    fireEvent.click(within(box).getByRole('button', { name: /Pay \$135\.00/ }));
    await waitFor(() => expect(api.joinPay).toHaveBeenCalledTimes(1));
    const [, body] = api.joinPay.mock.calls[0];
    expect(body.from).toBe('post');
    expect(body.typeId).toBe(GOLD);
    expect(body.amountMinor).toBe(13500);
  });

  it('Pay pressed again sends the same key, so one payment page opens; a new code is a new press', async () => {
    api.joinPay.mockResolvedValue(payment('closed'));
    const box = await openGold();
    fill(box);
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    fireEvent.change(await within(box).findByLabelText('Code from the email'), { target: { value: '123456' } });
    fireEvent.click(within(box).getByRole('button', { name: /Pay \$135\.00/ }));
    await within(box).findByText('Your payment didn\'t go through, so nothing was taken. You can try again.');
    fireEvent.click(within(box).getByRole('button', { name: /Pay \$135\.00/ }));
    await waitFor(() => expect(api.joinPay).toHaveBeenCalledTimes(2));
    expect(api.joinPay.mock.calls[1][1].requestKey).toBe(api.joinPay.mock.calls[0][1].requestKey);
    expect(leave).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Send a new code' }));
    await waitFor(() => expect(api.joinCode).toHaveBeenCalledTimes(2));
    fireEvent.change(within(box).getByLabelText('Code from the email'), { target: { value: '654321' } });
    fireEvent.click(within(box).getByRole('button', { name: /Pay \$135\.00/ }));
    await waitFor(() => expect(api.joinPay).toHaveBeenCalledTimes(3));
    expect(api.joinPay.mock.calls[2][1].requestKey).not.toBe(api.joinPay.mock.calls[0][1].requestKey);
  });

  it('an agreement or price changed while they typed: the box shows it as it is now, both ticks to give again, and sends no code', async () => {
    const box = await openGold();
    api.joinQuote.mockImplementation((_slug, body) => Promise.resolve(quoted(body.name, { agreementId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })));
    fill(box);
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    await within(box).findByText('What you\'re joining has changed. Look at it again.');
    expect(api.joinCode).not.toHaveBeenCalled();
    expect(within(box).getByLabelText(/I have read and agree to/).checked).toBe(false);
    // Ticked again, it goes on with the agreement as it is now.
    fireEvent.click(within(box).getByLabelText(/I have read and agree to/));
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    fireEvent.change(await within(box).findByLabelText('Code from the email'), { target: { value: '123456' } });
    fireEvent.click(within(box).getByRole('button', { name: /Pay \$135\.00/ }));
    await waitFor(() => expect(api.joinPay).toHaveBeenCalledTimes(1));
    expect(api.joinPay.mock.calls[0][1].agreement).toEqual({ agreementId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' });
  });

  it('Pay refused as changed: back to their details, the line read again, the tick cleared, nothing opened', async () => {
    const changed = Object.assign(new Error('409'), { response: { status: 409, data: { error: 'agreement_changed', message: 'Canal Street Gym has changed its agreement. Read it again.' } } });
    api.joinPay.mockRejectedValue(changed);
    const box = await openGold();
    fill(box);
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    fireEvent.change(await within(box).findByLabelText('Code from the email'), { target: { value: '123456' } });
    fireEvent.click(within(box).getByRole('button', { name: /Pay \$135\.00/ }));
    await within(box).findByText('Canal Street Gym has changed its agreement. Read it again.');
    expect(within(box).queryByLabelText('Code from the email')).toBeNull();
    expect(within(box).getByLabelText(/I have read and agree to/).checked).toBe(false);
    expect(leave).not.toHaveBeenCalled();
  });
});

describe('the box', () => {
  it('asks for what is missing, and sends nothing until it has it', async () => {
    const box = await openGold();
    const press = () => fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    press();
    expect(within(box).getByRole('alert').textContent).toBe('Add your name.');
    fill(box, { adult: false, agree: false });
    press();
    expect(within(box).getByRole('alert').textContent).toBe('Under 18? Join at the front desk with a parent or guardian.');
    fireEvent.click(within(box).getByLabelText(/I'm 18 or older/));
    press();
    expect(within(box).getByRole('alert').textContent).toBe('Tick the box to agree to the membership agreement.');
    expect(api.joinCode).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByLabelText(/I have read and agree to/));
    press();
    fireEvent.click(await within(box).findByRole('button', { name: /Pay \$135\.00/ }));
    expect(within(box).getByRole('alert').textContent).toBe('Enter the 6-digit code from the email.');
    expect(api.joinPay).not.toHaveBeenCalled();
  });

  it('the agreement opens with its own lines and its words, and the robot box has one place on both steps', async () => {
    const box = await openGold();
    fireEvent.click(within(box).getByRole('button', { name: 'Read Canal Street Gym\'s membership agreement' }));
    const agreement = within(box).getByRole('region', { name: 'Canal Street Gym\'s membership agreement' });
    expect(agreement.textContent).toContain('Price:$90.00 every month');
    expect(agreement.textContent).toContain('Cancel with 30 days’ notice.');
    // The page's own Get in touch has a box of its own; this one is the code's, solved as sign-in's is.
    const ours = () => turnstile.render.mock.calls.filter(([, options]) => options.action === 'sign_in');
    await waitFor(() => expect(ours()).toHaveLength(1));
    act(() => ours()[0][1].callback('tok-1'));
    fill(box);
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    await within(box).findByLabelText('Code from the email');
    expect(api.joinCode).toHaveBeenCalledWith('canal-street-gym', { email: 'vera@gmail.com', robotToken: 'tok-1' });
    expect(turnstile.reset).toHaveBeenCalled();
    expect(ours()).toHaveLength(1);
  });

  it('its other way is the form, and back; a line not taken online has only the form', async () => {
    const box = await openGold();
    fireEvent.click(within(box).getByRole('button', { name: 'Or send your details and pay when you visit Canal Street Gym' }));
    expect(box.textContent).toContain('Send your details, then pay when you visit Canal Street Gym.');
    expect(within(box).queryByTestId('pay-online')).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Pay online instead' }));
    expect(await within(box).findByTestId('pay-online')).toBeTruthy();
    fireEvent.click(within(line('Desk Pack')).getByRole('button', { name: 'Join' }));
    const desk = within(line('Desk Pack')).getByTestId('join-box');
    expect(within(desk).queryByTestId('pay-online')).toBeNull();
    expect(within(desk).queryByRole('button', { name: 'Pay online instead' })).toBeNull();
    expect(api.joinQuote).not.toHaveBeenCalledWith('canal-street-gym', expect.objectContaining({ typeId: DESK }));
  });

  it('a line that cannot be quoted says so in the box, and the form is still there', async () => {
    api.joinQuote.mockRejectedValue(Object.assign(new Error('409'), { response: { status: 409, data: { error: 'not_offered', message: 'Canal Street Gym doesn\'t take payments online right now. Visit Canal Street Gym to pay and join.' } } }));
    draw();
    await screen.findByRole('heading', { name: 'Memberships' });
    fireEvent.click(within(line('Gold Monthly')).getByRole('button', { name: 'Join' }));
    const box = within(line('Gold Monthly')).getByTestId('join-box');
    expect((await within(box).findByRole('alert')).textContent).toBe('Canal Street Gym doesn\'t take payments online right now. Visit Canal Street Gym to pay and join.');
    expect(within(box).getByRole('button', { name: 'Or send your details and pay when you visit Canal Street Gym' })).toBeTruthy();
  });
});

describe('back from Square', () => {
  const back = () => window.history.replaceState(null, '', `/gyms/canal-street-gym?paid=${PAYMENT}`);

  it('says "Checking" while Square has not said, then that they are a member; Close takes the payment out of the address', async () => {
    back();
    api.joinStatus.mockResolvedValueOnce(payment('open')).mockResolvedValue(payment('paid'));
    draw();
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Checking your payment…');
    expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull();
    await within(dialog).findByText('You\'re a member of Canal Street Gym. Gold Monthly is yours.', {}, { timeout: 4000 });
    expect(dialog.textContent).toContain('We\'ve emailed you an invitation to the KWAZO app.');
    expect(api.joinStatus).toHaveBeenCalledWith('canal-street-gym', PAYMENT);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('a payment not completed, or one to check, never says member; one not found says so', async () => {
    back();
    api.joinStatus.mockResolvedValue(payment('closed'));
    draw();
    const closed = await screen.findByRole('dialog');
    await within(closed).findByText('Payment not completed');
    expect(closed.textContent).not.toMatch(/member/i);
    cleanup();
    back();
    api.joinStatus.mockResolvedValue(payment('check'));
    draw();
    const check = await screen.findByRole('dialog');
    await within(check).findByText('We couldn\'t confirm your payment. Canal Street Gym has been told and will check it.');
    expect(check.textContent).not.toMatch(/member of/i);
    cleanup();
    back();
    api.joinStatus.mockRejectedValue(Object.assign(new Error('404'), { response: { status: 404, data: { error: 'not_found' } } }));
    draw();
    const gone = await screen.findByRole('dialog');
    await within(gone).findByText('We couldn\'t find that payment.');
  });

  // Kd, 2026-12-12: a page that spins for ever after paying, as a bus booking site did to him, would be a disaster.
  it('past 90 seconds with no word from Square it stops turning, says they can close the page, and Check again asks once more', async () => {
    back();
    let t = 1_000_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (t += 91_000));
    api.joinStatus.mockResolvedValueOnce(payment('open')).mockResolvedValue(payment('paid'));
    draw();
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('Your payment is still being confirmed');
    expect(dialog.textContent).toContain("You can close this page. Square emails your receipt, and you'll be a member as soon as your payment is confirmed.");
    expect(dialog.querySelector('.animate-spin')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(api.joinStatus).toHaveBeenCalledTimes(1);
    clock.mockRestore();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Check again' }));
    await within(dialog).findByText("You're a member of Canal Street Gym. Gold Monthly is yours.");
  });

  it('no payment in the address, no box and no question to the server', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Memberships' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.joinStatus).not.toHaveBeenCalled();
  });
});

// 33f-i: the first renewal's day, the way the business's country writes it, as the rest of its website does.
describe('the day of the next payment', () => {
  it.each([
    ['US', 'from February 1, 2027,'],
    ['GB', 'from 1 February 2027,'],
  ])('is written as people do in %s', async (country, day) => {
    api.getPage.mockResolvedValue({ data: { page: { ...PAGE, country } } });
    const box = await openGold();
    expect(box.textContent).toContain(day);
  });
  // And the days a part month's first payment is for, under Due today.
  it.each([
    ['US', 'For January 18, 2027 to January 31, 2027.'],
    ['GB', 'For 18 January 2027 to 31 January 2027.'],
  ])('so are the days the first payment covers, in %s', async (country, words) => {
    api.getPage.mockResolvedValue({ data: { page: { ...PAGE, country } } });
    api.joinQuote.mockImplementation((_slug, body) => {
      const line = lineFor(body.name);
      return Promise.resolve({ data: { ...quoted(body.name).data, line: { ...line, firstPayment: { ...line.firstPayment, part: true, covers: { from: '2027-01-18', to: '2027-01-31' } } } } });
    });
    draw();
    await screen.findByRole('heading', { name: 'Memberships' });
    fireEvent.click(within(line('Gold Monthly')).getByRole('button', { name: 'Join' }));
    expect(await within(line('Gold Monthly')).findByText(words, { exact: false })).toBeTruthy();
  });
});
