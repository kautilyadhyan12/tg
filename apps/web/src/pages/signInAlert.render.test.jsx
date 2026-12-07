// The page a new sign-in alert email's button opens (rulings/2026-12-06-new-sign-in-alert.md). The worst thing it could
// do is sign somebody out by being opened (a mail program opens links by itself) or by Yes, or say "signed out" when
// nobody was. So opening it only reads; Yes changes nothing; only No signs the account out; and every other state says
// plainly that nothing was done, with the way to sign in. Times are the reader's own (the tests run in India's).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SIGN_IN_ALERT_WORDS as W } from '@app/shared';

vi.mock('../api/signInAlertApi', () => ({ signInAlertService: { read: vi.fn(), stop: vi.fn() } }));

const { signInAlertService } = await import('../api/signInAlertApi');
const SignInAlert = (await import('./SignInAlert')).default;
const { SIGN_IN_AGAIN } = await import('./signInAgain');

/** How to sign in again: members in the phone app first (Kd, 2026-12-07: the website's Sign in opens the console
 *  only), then the one Sign in, which says it is for a business and is not the page's main button. */
function signInAgainShown() {
  expect(screen.getByText(SIGN_IN_AGAIN.app)).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  const business = screen.getByRole('link', { name: SIGN_IN_AGAIN.business });
  expect(business.getAttribute('href')).toBe('/login');
  expect(business.className).not.toMatch(/(^|\s)c-btn-p(\s|$)/);
  expect(screen.getAllByRole('link')).toHaveLength(1);
}

const TOKEN = 'c'.repeat(64);
const FACTS = {
  account: 'priya@gmail.com',
  at: '2026-12-06T08:34:00.000Z',
  device: 'Firefox on Linux',
  method: 'code',
  client: 'web',
  newDevice: true,
};

function open(hash = `#${TOKEN}`) {
  window.history.replaceState(null, '', `/sign-in-alert${hash}`);
  render(
    <MemoryRouter initialEntries={['/sign-in-alert']}>
      <SignInAlert />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  signInAlertService.read.mockReset();
  signInAlertService.stop.mockReset();
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('the worst thing: only No signs anybody out, and the page says what happened', () => {
  it("opened: the account, the time in the reader's own zone, the device and how; nothing done, the token gone from the address bar", async () => {
    signInAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    open();
    expect(await screen.findByRole('heading', { name: 'Was this you?' })).toBeTruthy();
    expect(screen.getByText("We noticed a new sign-in to your KWAZO account on a device you haven't used before.")).toBeTruthy();
    for (const fact of ['priya@gmail.com', '6 Dec 2026 at 2:04 pm', 'Firefox on Linux', 'Email code']) {
      expect(screen.getByText(fact)).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Yes, it was me' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'No, secure my account' })).toBeTruthy();
    expect(screen.getByText("If you choose No, we'll sign your account out of KWAZO on all devices.")).toBeTruthy();
    expect(signInAlertService.read).toHaveBeenCalledWith(TOKEN);
    expect(signInAlertService.stop).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
  });

  it('Yes says there is nothing to do, and signs nobody out', async () => {
    signInAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.yes }));
    expect(await screen.findByText(W.confirmed)).toBeTruthy();
    expect(signInAlertService.stop).not.toHaveBeenCalled();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['code', 'Your sign-in codes are sent to priya@gmail.com. Change the password for that email account so only you can read it, then sign in to KWAZO again.'],
    ['google', 'This sign-in used the Google Account priya@gmail.com. Secure your Google Account, then sign in to KWAZO again.'],
  ])('No (%s) signs the account out, then says so and how to put it right', async (method, next) => {
    signInAlertService.read.mockResolvedValue({ state: 'open', ...FACTS, method });
    signInAlertService.stop.mockResolvedValue({ state: 'done', ...FACTS, method, stoppedAt: '2026-12-06T08:40:00.000Z', justNow: true });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.no }));
    expect(await screen.findByText("You're signed out of KWAZO on all devices.")).toBeTruthy();
    expect(signInAlertService.stop).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByRole('heading', { name: 'What to do next' })).toBeTruthy();
    expect(screen.getByText(next)).toBeTruthy();
    signInAgainShown();
  });

  it('a failed No says so, and both answers are still there', async () => {
    signInAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    signInAlertService.stop.mockRejectedValue({ response: { status: 503, data: {} } });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.no }));
    expect(await screen.findByText(W.stopFailed)).toBeTruthy();
    expect(screen.getByRole('button', { name: W.no })).toBeTruthy();
    expect(screen.getByRole('button', { name: W.yes })).toBeTruthy();
  });

  it('the phone app with its own key: a device not used before, as a browser is', async () => {
    signInAlertService.read.mockResolvedValue({ state: 'open', ...FACTS, client: 'phone', device: 'KWAZO app on Android' });
    open();
    expect(await screen.findByText('KWAZO app on Android')).toBeTruthy();
    expect(screen.getByText("We noticed a new sign-in to your KWAZO account on a device you haven't used before.")).toBeTruthy();
  });

  it('the phone app that sends no key, with no device seen: the device line says so, and nothing is said about the phone it cannot know', async () => {
    signInAlertService.read.mockResolvedValue({ state: 'open', ...FACTS, client: 'phone', newDevice: false, device: null, method: 'google' });
    open();
    expect(await screen.findByText('Not recorded')).toBeTruthy();
    expect(screen.getByText('We noticed a new sign-in to your KWAZO account in the KWAZO app.')).toBeTruthy();
    expect(screen.queryByText(/haven't used before/)).toBeNull();
    expect(screen.getByText('Google')).toBeTruthy();
  });

  it('already done: says when, and has no button to press again', async () => {
    signInAlertService.read.mockResolvedValue({ state: 'done', ...FACTS, stoppedAt: '2026-12-06T08:40:00.000Z', justNow: false });
    open();
    expect(await screen.findByText('You signed out of KWAZO on all devices on 6 Dec 2026 at 2:10 pm.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    signInAgainShown();
  });

  it('a link past its days signs nobody out and says how to sign in again', async () => {
    signInAlertService.read.mockResolvedValue({ state: 'closed', reason: 'expired' });
    open();
    expect(await screen.findByRole('heading', { name: 'This link has expired' })).toBeTruthy();
    expect(screen.getByText(W.expired)).toBeTruthy();
    signInAgainShown();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a link with no token, or one the server does not know, is not valid, and asks nothing more', async () => {
    open('#not-a-token');
    expect(await screen.findByRole('heading', { name: W.notValidTitle })).toBeTruthy();
    signInAgainShown();
    expect(signInAlertService.read).not.toHaveBeenCalled();
    cleanup();
    signInAlertService.read.mockRejectedValue({ response: { status: 404, data: { error: 'link_not_valid' } } });
    open();
    expect(await screen.findByRole('heading', { name: W.notValidTitle })).toBeTruthy();
  });

  it('a page that would not load says so and tries again', async () => {
    signInAlertService.read.mockRejectedValueOnce({ response: { status: 503, data: {} } }).mockResolvedValueOnce({ state: 'open', ...FACTS });
    open();
    expect(await screen.findByText(W.loadFailed)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: W.tryAgain }));
    expect(await screen.findByRole('heading', { name: W.pageTitle })).toBeTruthy();
  });
});
