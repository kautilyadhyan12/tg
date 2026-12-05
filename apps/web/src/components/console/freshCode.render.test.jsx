// Confirm it's you before the Square account changes (owner alerts, rulings/2026-12-05-owner-alerts.md). The worst
// thing the screen could do is change the Square account without the code the server asked for, or ask and then
// lose what was pressed. So each press is tried; when the server asks, the box opens under that button, sends the
// code, and does exactly what was pressed once the code is right, and nothing when it is wrong or cancelled.
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { FRESH_CODE_ERROR, FRESH_CODE_WORDS } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: { getGymPayments: vi.fn(), connectSquare: vi.fn(), chooseSquareLocation: vi.fn(), disconnectSquare: vi.fn(), finishSquare: vi.fn() },
  };
});
vi.mock('../../api/authApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, authService: { sendConfirmCode: vi.fn(), checkConfirmCode: vi.fn() } };
});

const { orgService } = await import('../../api/orgsApi');
const { authService } = await import('../../api/authApi');
const PaymentsPanel = (await import('./PaymentsPanel')).default;
const SquareReturn = (await import('../../pages/console/SquareReturn')).default;
const { SQUARE_SIGN_IN_RAN_OUT } = await import('../../pages/console/paymentsView');

const ORG = { id: '11111111-1111-4111-8111-111111111111', slug: 'iron-house', name: 'Iron House', orgType: 'gym', country: 'US', timezone: 'America/Chicago' };
const payments = (over = {}) => ({ availability: 'square', country: 'US', canConnect: true, squareReady: true, square: null, terminals: null, needsAllow: false, allowFor: [], ...over });
const CONNECTED = { state: 'connected', businessName: 'Iron House LLC', locationName: 'Chicago', locations: [], connectedAt: '2026-12-01T09:30:00.000Z', removedAt: null };
const CHOOSING = { ...CONNECTED, state: 'choose_location', locationName: null, locations: [{ id: 'LCHI', name: 'Chicago' }, { id: 'LEVN', name: 'Evanston' }] };
const NEEDS_CODE = { response: { status: 403, data: { error: FRESH_CODE_ERROR, message: FRESH_CODE_WORDS.needed } } };
const assign = vi.fn();

function open(data) {
  orgService.getGymPayments.mockResolvedValue({ data: { payments: data } });
  render(
    <MemoryRouter>
      <PaymentsPanel org={ORG} readOnly={false} outcome={null} countryTo={null} openSquare={assign} />
    </MemoryRouter>,
  );
}

const codeSent = () => authService.sendConfirmCode.mockResolvedValue({ data: { email: 'ana@gmail.com', resendAfterSeconds: 60, expiresInSeconds: 600 } });
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.sessionStorage.clear();
});

describe('the worst thing: the Square account changes only after the code the server asked for, and only what was pressed', () => {
  it('Connect Square: asked, the box opens under the button, sends the code, and connects once the code is right', async () => {
    codeSent();
    orgService.connectSquare.mockRejectedValueOnce(NEEDS_CODE).mockResolvedValueOnce({ data: { url: 'https://connect.squareup.com/oauth2/authorize?state=x' } });
    authService.checkConfirmCode.mockResolvedValue({ data: { freshUntil: '2026-12-05T12:10:00.000Z' } });
    open(payments());
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Square' }));
    const box = await screen.findByRole('dialog', { name: FRESH_CODE_WORDS.title });
    expect(await within(box).findByText(FRESH_CODE_WORDS.sent('ana@gmail.com', 'connect Square'))).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
    fireEvent.change(within(box).getByLabelText(FRESH_CODE_WORDS.label), { target: { value: '12 34 56' } });
    fireEvent.click(within(box).getByRole('button', { name: FRESH_CODE_WORDS.confirm }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://connect.squareup.com/oauth2/authorize?state=x'));
    expect(authService.checkConfirmCode).toHaveBeenCalledWith('123456');
    expect(authService.sendConfirmCode).toHaveBeenCalledTimes(1);
    expect(orgService.connectSquare).toHaveBeenCalledTimes(2);
  });

  it('a wrong code says so in the box and changes nothing; Cancel closes it and changes nothing', async () => {
    codeSent();
    orgService.connectSquare.mockRejectedValue(NEEDS_CODE);
    authService.checkConfirmCode.mockRejectedValue({ response: { status: 400, data: { error: 'invalid_code', message: 'That code is wrong or has expired.' } } });
    open(payments());
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Square' }));
    const box = await screen.findByRole('dialog', { name: FRESH_CODE_WORDS.title });
    await within(box).findByText(FRESH_CODE_WORDS.sent('ana@gmail.com', 'connect Square'));
    fireEvent.change(within(box).getByLabelText(FRESH_CODE_WORDS.label), { target: { value: '000000' } });
    fireEvent.click(within(box).getByRole('button', { name: FRESH_CODE_WORDS.confirm }));
    expect(await within(box).findByText('That code is wrong or has expired.')).toBeTruthy();
    expect(orgService.connectSquare).toHaveBeenCalledTimes(1);
    fireEvent.click(within(box).getByRole('button', { name: FRESH_CODE_WORDS.cancel }));
    expect(screen.queryByRole('dialog', { name: FRESH_CODE_WORDS.title })).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it('Use this location: asked, then the location picked is the one saved', async () => {
    codeSent();
    orgService.chooseSquareLocation.mockRejectedValueOnce(NEEDS_CODE).mockResolvedValueOnce({ data: { payments: payments({ square: { ...CONNECTED, locationName: 'Evanston' } }) } });
    authService.checkConfirmCode.mockResolvedValue({ data: { freshUntil: '2026-12-05T12:10:00.000Z' } });
    open(payments({ square: CHOOSING }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Evanston' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this location' }));
    const box = await screen.findByRole('dialog', { name: FRESH_CODE_WORDS.title });
    expect(await within(box).findByText(FRESH_CODE_WORDS.sent('ana@gmail.com', 'save the location'))).toBeTruthy();
    fireEvent.change(within(box).getByLabelText(FRESH_CODE_WORDS.label), { target: { value: '654321' } });
    fireEvent.click(within(box).getByRole('button', { name: FRESH_CODE_WORDS.confirm }));
    expect(await screen.findByText("Evanston is set as Iron House's Square location.")).toBeTruthy();
    expect(orgService.chooseSquareLocation.mock.calls).toEqual([
      [ORG.id, 'LEVN'],
      [ORG.id, 'LEVN'],
    ]);
  });

  it('Disconnect: asked inside its own question, then Square is disconnected', async () => {
    codeSent();
    orgService.disconnectSquare.mockRejectedValueOnce(NEEDS_CODE).mockResolvedValueOnce({ data: { payments: payments() } });
    authService.checkConfirmCode.mockResolvedValue({ data: { freshUntil: '2026-12-05T12:10:00.000Z' } });
    open(payments({ square: CONNECTED }));
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect Square' }));
    const ask = screen.getByRole('dialog', { name: 'Disconnect Square?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Disconnect' }));
    const box = await screen.findByRole('form', { name: FRESH_CODE_WORDS.title });
    expect(screen.getByRole('dialog', { name: 'Disconnect Square?' }).contains(box)).toBe(true);
    expect(await within(box).findByText(FRESH_CODE_WORDS.sent('ana@gmail.com', 'disconnect Square'))).toBeTruthy();
    expect(screen.getByText('Square is connected.')).toBeTruthy();
    fireEvent.change(within(box).getByLabelText(FRESH_CODE_WORDS.label), { target: { value: '111222' } });
    fireEvent.click(within(box).getByRole('button', { name: FRESH_CODE_WORDS.confirm }));
    expect(await screen.findByText('Square is disconnected.')).toBeTruthy();
    expect(orgService.disconnectSquare).toHaveBeenCalledTimes(2);
  });

  it('Send a new code sends another and says so; a code that could not be sent says so', async () => {
    authService.sendConfirmCode
      .mockResolvedValueOnce({ data: { email: 'ana@gmail.com', resendAfterSeconds: 60, expiresInSeconds: 600 } })
      .mockResolvedValueOnce({ data: { email: 'ana@gmail.com', resendAfterSeconds: 60, expiresInSeconds: 600 } })
      .mockRejectedValueOnce({ response: { status: 429, data: { error: 'too_many', message: 'Wait a minute before asking for another code.' } } });
    orgService.connectSquare.mockRejectedValue(NEEDS_CODE);
    open(payments());
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Square' }));
    const box = await screen.findByRole('dialog', { name: FRESH_CODE_WORDS.title });
    await within(box).findByText(FRESH_CODE_WORDS.sent('ana@gmail.com', 'connect Square'));
    fireEvent.click(within(box).getByRole('button', { name: FRESH_CODE_WORDS.resend }));
    expect(await within(box).findByText(FRESH_CODE_WORDS.resent)).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: FRESH_CODE_WORDS.resend }));
    expect(await within(box).findByText('Wait a minute before asking for another code.')).toBeTruthy();
    expect(authService.sendConfirmCode).toHaveBeenCalledTimes(3);
  });

  it('a refusal that is not the code is said as before, with no box', async () => {
    orgService.connectSquare.mockRejectedValue({ response: { status: 503, data: { error: 'square_unavailable', message: "Square didn't answer." } } });
    open(payments());
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Square' }));
    expect(await screen.findByText("Square didn't answer.")).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(authService.sendConfirmCode).not.toHaveBeenCalled();
  });
});

function Landed() {
  const location = useLocation();
  return <p data-testid="landed">{`${location.pathname}${location.hash}`}</p>;
}

describe('back from Square, when the sign-in has not confirmed it is them', () => {
  const STATE = 'a'.repeat(43);
  it("asks for the code on the page, then finishes with Square's same answer", async () => {
    codeSent();
    orgService.finishSquare.mockRejectedValueOnce(NEEDS_CODE).mockResolvedValueOnce({ data: { gymSlug: 'iron-house', outcome: 'connected', refusal: null } });
    authService.checkConfirmCode.mockResolvedValue({ data: { freshUntil: '2026-12-05T12:10:00.000Z' } });
    render(
      <StrictMode>
        <MemoryRouter initialEntries={[`/connect/square?code=sq0cgb-abc&state=${STATE}`]}>
          <Routes>
            <Route path="/connect/square" element={<SquareReturn />} />
            <Route path="/console/:orgSlug/settings" element={<Landed />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    const form = await screen.findByRole('form', { name: FRESH_CODE_WORDS.title });
    expect(await within(form).findByText(FRESH_CODE_WORDS.sent('ana@gmail.com', 'finish connecting Square'))).toBeTruthy();
    fireEvent.change(within(form).getByLabelText(FRESH_CODE_WORDS.label), { target: { value: '123456' } });
    fireEvent.click(within(form).getByRole('button', { name: FRESH_CODE_WORDS.confirm }));
    expect((await screen.findByTestId('landed')).textContent).toBe('/console/iron-house/settings#payments');
    expect(orgService.finishSquare.mock.calls).toEqual([[{ state: STATE, code: 'sq0cgb-abc' }], [{ state: STATE, code: 'sq0cgb-abc' }]]);
  });

  it("Square's sign-in ran out while the code was typed: says so and the way back to Connect Square, never that Square said no", async () => {
    codeSent();
    window.sessionStorage.setItem('squareConnectGym', 'iron-house');
    orgService.finishSquare
      .mockRejectedValueOnce(NEEDS_CODE)
      .mockResolvedValueOnce({ data: { gymSlug: 'iron-house', outcome: 'refused', refusal: { reason: 'square_said_no', squareCountry: null, squareCurrency: null } } });
    authService.checkConfirmCode.mockResolvedValue({ data: { freshUntil: '2026-12-05T12:10:00.000Z' } });
    render(
      <StrictMode>
        <MemoryRouter initialEntries={[`/connect/square?code=sq0cgb-abc&state=${STATE}`]}>
          <Routes>
            <Route path="/connect/square" element={<SquareReturn />} />
            <Route path="/console/:orgSlug/settings" element={<Landed />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    const form = await screen.findByRole('form', { name: FRESH_CODE_WORDS.title });
    await within(form).findByText(FRESH_CODE_WORDS.sent('ana@gmail.com', 'finish connecting Square'));
    fireEvent.change(within(form).getByLabelText(FRESH_CODE_WORDS.label), { target: { value: '123456' } });
    fireEvent.click(within(form).getByRole('button', { name: FRESH_CODE_WORDS.confirm }));
    expect(await screen.findByText(SQUARE_SIGN_IN_RAN_OUT)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Payments' }).getAttribute('href')).toBe('/console/iron-house/settings#payments');
    expect(screen.queryByTestId('landed')).toBeNull();
  });
});
