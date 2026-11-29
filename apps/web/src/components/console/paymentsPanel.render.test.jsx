// Settings → Payments (ROADMAP 18d-i), for the gym's own owner and for everybody else.
//
// The worst thing this box could do is let somebody other than the gym's owner connect a
// Square account, or say "Connected" about one that is not. So the button is the owner's
// alone, every state says plainly what is connected, and Disconnect asks first.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getGymPayments: vi.fn(),
      connectSquare: vi.fn(),
      chooseSquareLocation: vi.fn(),
      disconnectSquare: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const PaymentsPanel = (await import('./PaymentsPanel')).default;
const { SettingsSectionContext } = await import('./settingsSectionState');
const { readOnlyNote } = await import('../../pages/console/billingView');

const ORG = { id: '11111111-1111-4111-8111-111111111111', slug: 'iron-house', name: 'Iron House', orgType: 'gym', country: 'GB', timezone: 'Europe/London' };
const payments = (over = {}) => ({ availability: 'square', country: 'GB', canConnect: true, squareReady: true, square: null, ...over });
const CONNECTED = { state: 'connected', businessName: 'Iron House Ltd', locationName: 'Leeds', locations: [], connectedAt: '2026-10-19T09:30:00.000Z', removedAt: null };

const assign = vi.fn();

function open(data, { readOnly = false, outcome = null, org = ORG } = {}) {
  orgService.getGymPayments.mockResolvedValue({ data: { payments: data } });
  render(
    <MemoryRouter>
      <PaymentsPanel org={org} readOnly={readOnly} outcome={outcome} countryTo="/console/iron-house/settings#country" openSquare={assign} />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.sessionStorage.clear();
});

// V11-b's worst thing: Square disconnected without its question, or by somebody who isn't the
// owner, and the gym's card payments stop in the middle of a day.
describe('the worst thing: Disconnect Square happens only after its question, and only for the owner', () => {
  const choosing = { ...CONNECTED, state: 'choose_location', locationName: null, locations: [{ id: 'LLEEDS', name: 'Leeds' }] };

  it.each([
    ['connected', CONNECTED],
    ['choosing a location', choosing],
  ])('%s: Escape, pressing outside and Keep connected disconnect nothing; Disconnect in the question does', async (_state, square) => {
    open(payments({ square }));
    const button = await screen.findByRole('button', { name: 'Disconnect Square' });
    fireEvent.click(button);
    expect(screen.getByRole('dialog', { name: 'Disconnect Square?' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Disconnect Square?' })).toBeNull());
    fireEvent.click(button);
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(screen.queryByRole('dialog', { name: 'Disconnect Square?' })).toBeNull();
    fireEvent.click(button);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Disconnect Square?' })).getByRole('button', { name: 'Keep connected' }));
    expect(orgService.disconnectSquare).not.toHaveBeenCalled();
    expect(screen.queryByText('Square is disconnected.')).toBeNull();

    orgService.disconnectSquare.mockResolvedValue({ data: { payments: payments() } });
    fireEvent.click(button);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Disconnect Square?' })).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('Square is disconnected.')).toBeTruthy();
    expect(orgService.disconnectSquare).toHaveBeenCalledTimes(1);
  });

  it('a refusal keeps the question open, says why there, and Square still reads as connected', async () => {
    open(payments({ square: CONNECTED }));
    orgService.disconnectSquare.mockRejectedValue({ response: { status: 503, data: { error: 'square_unavailable', message: "Square didn't answer." } } });
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect Square' }));
    const ask = screen.getByRole('dialog', { name: 'Disconnect Square?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Disconnect' }));
    expect(await within(ask).findByText("Square didn't answer.")).toBeTruthy();
    expect(screen.getByText('Square is connected.')).toBeTruthy();
    expect(screen.queryByText('Square is disconnected.')).toBeNull();
  });

  it.each([
    ['connected', CONNECTED],
    ['choosing a location', { ...choosing, locations: [] }],
  ])('%s: anybody but the owner has no Disconnect, and is told who can', async (_state, square) => {
    open(payments({ canConnect: false, square }));
    expect(await screen.findByText('Only the owner of Iron House can disconnect Square.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /disconnect/i })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('inside Settings, the question is never drawn over another section', async () => {
    orgService.getGymPayments.mockResolvedValue({ data: { payments: payments({ square: CONNECTED }) } });
    const report = () => undefined;
    const panel = (shown) => (
      <MemoryRouter>
        <SettingsSectionContext.Provider value={{ id: 'payments', report, shown }}>
          <PaymentsPanel org={ORG} readOnly={false} outcome={null} countryTo={null} openSquare={assign} />
        </SettingsSectionContext.Provider>
      </MemoryRouter>
    );
    const { rerender } = render(panel(true));
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect Square' }));
    expect(screen.getByRole('dialog', { name: 'Disconnect Square?' })).toBeTruthy();
    rerender(panel(false));
    expect(screen.queryByRole('dialog', { name: 'Disconnect Square?' })).toBeNull();
    // Back on Payments, the question nobody answered is still asked.
    rerender(panel(true));
    expect(screen.getByRole('dialog', { name: 'Disconnect Square?' })).toBeTruthy();
    expect(orgService.disconnectSquare).not.toHaveBeenCalled();
  });
});

describe('a gym in a country Square serves, not connected', () => {
  it("the owner reads what Square does and what it costs, and Connect Square opens Square's own page in this tab", async () => {
    open(payments());
    expect(await screen.findByText('Not connected')).toBeTruthy();
    expect(screen.getByText('Connect Square for member payments')).toBeTruthy();
    expect(screen.getByText('Accept payments from your members through Square. Payments are deposited directly into your bank account, and Square applies its standard processing fees.')).toBeTruthy();
    expect(screen.getByText('No additional fees from us.')).toBeTruthy();
    expect(screen.getByText("Don't have a Square account? You can create one for free when you connect Square.")).toBeTruthy();
    orgService.connectSquare.mockResolvedValue({ data: { url: 'https://connect.squareupsandbox.com/oauth2/authorize?state=abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect Square' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://connect.squareupsandbox.com/oauth2/authorize?state=abc'));
    expect(orgService.connectSquare).toHaveBeenCalledWith(ORG.id);
    // The way back to this box, if the return fails.
    expect(window.sessionStorage.getItem('squareConnectGym')).toBe('iron-house');
  });

  it('anybody else reads it, with no button, and the line says who can', async () => {
    open(payments({ canConnect: false }));
    expect(await screen.findByText('Only the owner of Iron House can connect Square.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /connect square/i })).toBeNull();
  });

  it("a press the server refuses says so in the box, and Square's page is not opened", async () => {
    open(payments());
    orgService.connectSquare.mockRejectedValue({ response: { status: 409, data: { error: 'square_already_connected', message: 'Square is already connected.' } } });
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Square' }));
    expect(await screen.findByText('Square is already connected.')).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });

  it("a gym whose plan has ended can't connect, and is told why", async () => {
    open(payments(), { readOnly: true });
    const button = await screen.findByRole('button', { name: 'Connect Square' });
    expect(button.disabled).toBe(true);
    expect(screen.getByText(readOnlyNote('gym'))).toBeTruthy();
  });
});

describe('a gym Square does not serve', () => {
  it.each([
    ['India', payments({ availability: 'india_soon', country: 'IN' }), 'Card and UPI payments for gyms in India are coming soon. Until then, record the payments you take at the desk on each person\'s page.', 'Coming soon in India'],
    ['Germany', payments({ availability: 'not_available', country: 'DE' }), "Card payments aren't available for gyms in Germany. Record the payments you take at the desk on each person's page.", 'Not available in Germany'],
  ])('%s: one line, and no button', async (_where, data, line, summary) => {
    open(data);
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.getByText(summary)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /connect square/i })).toBeNull();
  });

  it("a studio reads its own word, never only \"gyms\"", async () => {
    open(payments({ availability: 'india_soon', country: 'IN' }), { org: { ...ORG, orgType: 'studio' } });
    expect(await screen.findByText(/^Card and UPI payments for studios in India are coming soon./)).toBeTruthy();
  });

  it('no country yet: a link to the exact place to add it', async () => {
    open(payments({ availability: 'no_country', country: null }));
    expect(await screen.findByText('Choose your country first. The card payments you can take depend on where you are.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Choose your country' }).getAttribute('href')).toBe('/console/iron-house/settings#country');
  });
});

describe('connected', () => {
  it('names the business, its location and the day, and Disconnect asks first', async () => {
    open(payments({ square: CONNECTED }));
    expect(await screen.findByText('Connected to Square · Iron House Ltd')).toBeTruthy();
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual(['Business', 'Location', 'Connected']);
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['Iron House Ltd', 'Leeds', '19 Oct 2026']);
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Square' }));
    const ask = screen.getByRole('dialog', { name: 'Disconnect Square?' });
    expect(within(ask).getByText("Iron House stops using Iron House Ltd's Square account.")).toBeTruthy();
    expect(within(ask).getByText('Your Square account and its money stay as they are, and you can connect it again at any time.')).toBeTruthy();
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep connected' }));
    expect(screen.queryByRole('dialog', { name: 'Disconnect Square?' })).toBeNull();
    expect(orgService.disconnectSquare).not.toHaveBeenCalled();

    orgService.disconnectSquare.mockResolvedValue({ data: { payments: payments() } });
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Square' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Disconnect Square?' })).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('Square is disconnected.')).toBeTruthy();
    expect(orgService.disconnectSquare).toHaveBeenCalledWith(ORG.id);
    expect(screen.getByRole('button', { name: 'Connect Square' })).toBeTruthy();
  });

  it('a lapsed gym can still disconnect', async () => {
    open(payments({ square: CONNECTED }), { readOnly: true });
    expect((await screen.findByRole('button', { name: 'Disconnect Square' })).disabled).toBe(false);
  });

  it('anybody else reads it, and cannot disconnect', async () => {
    open(payments({ canConnect: false, square: CONNECTED }));
    expect(await screen.findByText('Only the owner of Iron House can disconnect Square.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Disconnect Square' })).toBeNull();
  });
});

describe('Square Point of Sale, taken out (18d-iii-b-v; Kd, 2026-10-30)', () => {
  it('a connected gym is shown no Square Point of Sale checklist and is never asked to reconnect for it', async () => {
    open(payments({ square: CONNECTED }));
    expect(await screen.findByRole('button', { name: 'Disconnect Square' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Square Point of Sale' })).toBeNull();
    expect(screen.queryByText(/Point of Sale/)).toBeNull();
    expect(screen.queryByText('Square needs your permission first')).toBeNull();
  });

  it('a connected gym, for anybody on the staff, is told to stop billing elsewhere before charging cards here', async () => {
    const WORDS = 'If your old software or Square Subscriptions still bills your members, stop that billing before you charge their cards here. Otherwise they pay twice.';
    open(payments({ square: CONNECTED }));
    expect((await screen.findByTestId('billing-elsewhere-note')).textContent).toBe(WORDS);
    cleanup();
    open(payments({ canConnect: false, square: CONNECTED }));
    expect((await screen.findByTestId('billing-elsewhere-note')).textContent).toBe(WORDS);
    cleanup();
    open(payments());
    expect(await screen.findByRole('button', { name: 'Connect Square' })).toBeTruthy();
    expect(screen.queryByTestId('billing-elsewhere-note')).toBeNull();
  });
});

describe('connected before the app could read Square\'s subscriptions (High 1, round one)', () => {
  it('the owner is told what for and gets Reconnect Square, which opens Square\'s own page', async () => {
    orgService.connectSquare.mockResolvedValue({ data: { url: 'https://square.example/allow' } });
    open(payments({ square: CONNECTED, needsAllow: true, terminals: { needsAllow: false, list: [], pairing: null } }));
    const box = within(await screen.findByTestId('square-reconnect'));
    expect(box.getByText('Reconnect Square so Delete permanently can take people out of your Square customer list.')).toBeTruthy();
    fireEvent.click(box.getByRole('button', { name: 'Reconnect Square' }));
    await vi.waitFor(() => expect(orgService.connectSquare).toHaveBeenCalledWith(ORG.id));
  });

  it('anybody else is told who can, with no button', async () => {
    open(payments({ canConnect: false, square: CONNECTED, needsAllow: true }));
    const box = within(await screen.findByTestId('square-reconnect'));
    expect(box.getByText('The owner needs to reconnect Square before Delete permanently can take people out of your Square customer list.')).toBeTruthy();
    expect(box.queryByRole('button')).toBeNull();
  });

  it('where the Terminals ask already, it is said once, there', async () => {
    open(payments({ square: CONNECTED, needsAllow: true, terminals: { needsAllow: true, list: [], pairing: null } }));
    expect(await screen.findByRole('button', { name: 'Reconnect Square' })).toBeTruthy();
    expect(screen.queryByTestId('square-reconnect')).toBeNull();
  });

  it('a gym that allows everything is asked nothing', async () => {
    open(payments({ square: CONNECTED, needsAllow: false }));
    expect(await screen.findByRole('button', { name: 'Disconnect Square' })).toBeTruthy();
    expect(screen.queryByTestId('square-reconnect')).toBeNull();
  });
});

describe('a Square account with several locations', () => {
  const choosing = { ...CONNECTED, state: 'choose_location', locationName: null, locations: [{ id: 'LLEEDS', name: 'Leeds' }, { id: 'LYORK', name: 'York' }] };

  it('the owner who connected the wrong account can disconnect it without picking, on a lapsed plan too', async () => {
    open(payments({ square: choosing }), { readOnly: true });
    expect((await screen.findByRole('button', { name: 'Use this location' })).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Disconnect Square' }).disabled).toBe(false);
  });

  it('the owner picks one; nothing is saved until Use this location', async () => {
    open(payments({ square: choosing }));
    expect(await screen.findByText("Which of this Square account's locations is Iron House?")).toBeTruthy();
    const use = screen.getByRole('button', { name: 'Use this location' });
    expect(use.disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'York' }));
    expect(orgService.chooseSquareLocation).not.toHaveBeenCalled();
    orgService.chooseSquareLocation.mockResolvedValue({ data: { payments: payments({ square: { ...CONNECTED, locationName: 'York' } }) } });
    fireEvent.click(use);
    expect(await screen.findByText("York is set as Iron House's Square location.")).toBeTruthy();
    expect(orgService.chooseSquareLocation).toHaveBeenCalledWith(ORG.id, 'LYORK');
  });

  // V11-a re-check: inside Settings a location picked is Not saved, and once it is saved, it is not.
  it('inside Settings, a location picked reads Not saved until Use this location saves it', async () => {
    const told = [];
    orgService.getGymPayments.mockResolvedValue({ data: { payments: payments({ square: choosing }) } });
    render(
      <MemoryRouter>
        <SettingsSectionContext.Provider value={{ id: 'payments', report: (_id, part, state) => told.push([part, state.unsaved]) }}>
          <PaymentsPanel org={ORG} readOnly={false} outcome={null} countryTo="/console/iron-house/settings#country" openSquare={assign} />
        </SettingsSectionContext.Provider>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'York' }));
    await waitFor(() => expect(told.at(-1)).toEqual(['main', true]));
    orgService.chooseSquareLocation.mockResolvedValue({ data: { payments: payments({ square: { ...CONNECTED, locationName: 'York' } }) } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this location' }));
    expect(await screen.findByText("York is set as Iron House's Square location.")).toBeTruthy();
    await waitFor(() => expect(told.at(-1)).toEqual(['main', false]));
  });

  it("Square's most, 300 locations: every one can be picked, in a box that scrolls on its own", async () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ id: `L${String(i).padStart(3, '0')}`, name: `Studio ${String(i + 1)}` }));
    open(payments({ square: { ...choosing, locations: many } }));
    const last = await screen.findByRole('radio', { name: 'Studio 300' });
    const box = last.closest('.c-setpay-locs');
    expect(box).not.toBeNull();
    expect(box.querySelectorAll('input[type="radio"]')).toHaveLength(300);
    // Use this location sits outside it, at the section's foot, never scrolled away with the list.
    expect(box.contains(screen.getByRole('button', { name: 'Use this location' }))).toBe(false);
  });

  it('anybody else is told the owner still has to choose', async () => {
    open(payments({ canConnect: false, square: { ...choosing, locations: [] } }));
    expect(await screen.findByText('The owner of Iron House still needs to choose which Square location this is.')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});

describe('the connection ended (taken off inside Square, or a key the server no longer has)', () => {
  it('says so with the day, and offers Connect Square again to the owner alone', async () => {
    const removed = { ...CONNECTED, state: 'removed', removedAt: '2026-10-21T12:00:00.000Z' };
    open(payments({ square: removed }));
    expect(await screen.findByText("The connection to Iron House Ltd's Square account ended on 21 Oct 2026.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Connect Square again' })).toBeTruthy();
    cleanup();
    open(payments({ canConnect: false, square: removed }));
    expect(await screen.findByText('Only the owner of Iron House can connect Square again.')).toBeTruthy();
  });
});

describe("what Square's answer says, back in the box", () => {
  it.each([
    [{ outcome: 'connected', refusal: null }, payments({ square: CONNECTED }), 'Square is connected.'],
    [{ outcome: 'connected_again', refusal: null }, payments({ square: CONNECTED }), 'Square is reconnected.'],
    [{ outcome: 'cancelled', refusal: null }, payments(), "Square wasn't connected: Allow wasn't pressed on Square's page."],
    [{ outcome: 'refused', refusal: { reason: 'other_account', squareCountry: null, squareCurrency: null } }, payments({ square: CONNECTED }), "That Square account isn't the one connected to Iron House. Sign in to the connected account, then reconnect."],
    [{ outcome: 'refused', refusal: { reason: 'wrong_country', squareCountry: 'US', squareCurrency: 'USD' } }, payments(), 'That Square account is in United States, and Iron House is in United Kingdom. Connect the Square account you use in United Kingdom.'],
    [{ outcome: 'refused', refusal: { reason: 'no_card_location', squareCountry: null, squareCurrency: null } }, payments(), 'That Square account has no location that can take card payments yet. Finish setting it up in Square, then press Connect Square again.'],
    [{ outcome: 'refused', refusal: { reason: 'square_unavailable', squareCountry: null, squareCurrency: null } }, payments(), "Square didn't answer. Press Connect Square to try again in a minute."],
  ])('%o', async (outcome, data, line) => {
    open(data, { outcome });
    expect((await screen.findByRole('status')).textContent).toBe(line);
  });
});

describe('back from Square with a location to choose (round one, Low 1)', () => {
  it('the sentence is said once, as the news', async () => {
    const choosing = { ...CONNECTED, state: 'choose_location', locationName: null, locations: [{ id: 'LLEEDS', name: 'Leeds' }] };
    open(payments({ square: choosing }), { outcome: { outcome: 'choose_location', refusal: null } });
    const line = 'Square is connected. Choose which of its locations is Iron House.';
    expect((await screen.findByRole('status')).textContent).toBe(line);
    expect(screen.getAllByText(line)).toHaveLength(1);
  });
});

describe('a connection is shown before anything about the country', () => {
  it.each([
    ['Germany', payments({ availability: 'not_available', country: 'DE', square: CONNECTED })],
    ['India', payments({ availability: 'india_soon', country: 'IN', square: CONNECTED })],
    ['no country', payments({ availability: 'no_country', country: null, square: CONNECTED })],
  ])('%s: the connection, its rows and Disconnect, never "not available"', async (_where, data) => {
    open(data);
    expect(await screen.findByText('Square is connected.')).toBeTruthy();
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['Iron House Ltd', 'Leeds', '19 Oct 2026']);
    expect(screen.getByRole('button', { name: 'Disconnect Square' })).toBeTruthy();
    expect(screen.queryByText(/aren't available|coming soon|Choose your country first/)).toBeNull();
  });
});

describe('a server with no Square keys', () => {
  it('says so, with no button', async () => {
    open(payments({ squareReady: false }));
    expect(await screen.findByText("Square can't be connected on this server yet.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: /connect square/i })).toBeNull();
  });
});
