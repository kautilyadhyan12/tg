// The page an owner alert email's button opens (owner alerts, rulings/2026-12-05-owner-alerts.md). The worst thing it
// could do is sign somebody out by being opened (a mail program opens links by itself), or say "signed out" when
// nobody was. So opening it only reads; its one button signs that person out; and every other state says plainly
// that nothing was done, with the way to sign in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OWNER_ALERT_WORDS as W } from '@app/shared';

vi.mock('../api/ownerAlertApi', () => ({ ownerAlertService: { read: vi.fn(), stop: vi.fn() } }));

const { ownerAlertService } = await import('../api/ownerAlertApi');
const OwnerAlert = (await import('./OwnerAlert')).default;

const TOKEN = 'b'.repeat(64);
const FACTS = {
  business: 'Iron House',
  gymSlug: 'iron-house',
  actor: 'Ana Test',
  isYou: false,
  line: 'Removed Mia Test from the staff',
  at: '2026-12-05T20:04:00.000Z',
  timeZone: 'America/Chicago',
  browser: 'Chrome on Windows',
  putBack: 'staff',
};

function open(hash = `#${TOKEN}`) {
  window.history.replaceState(null, '', `/owner-alert${hash}`);
  render(
    <MemoryRouter initialEntries={['/owner-alert']}>
      <OwnerAlert />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  ownerAlertService.read.mockReset();
  ownerAlertService.stop.mockReset();
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('the worst thing: only the button signs anybody out, and the page says what happened', () => {
  it('opened: says who did what, when and where, signs nobody out, and takes the token out of the address bar', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    open();
    expect(await screen.findByRole('heading', { name: W.pageTitleOther('Ana Test') })).toBeTruthy();
    expect(screen.getByText('Ana Test removed Mia Test from the staff at Iron House.')).toBeTruthy();
    expect(screen.getByText('5 Dec 2026, 2:04 pm')).toBeTruthy();
    expect(screen.getByText('Chrome on Windows')).toBeTruthy();
    expect(screen.getByText(W.otherExplain('Ana Test'))).toBeTruthy();
    expect(ownerAlertService.read).toHaveBeenCalledWith(TOKEN);
    expect(ownerAlertService.stop).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
  });

  it('the button signs that person out, then says so and where to put the change right', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    ownerAlertService.stop.mockResolvedValue({ state: 'done', ...FACTS, stoppedBy: null, stoppedAt: '2026-12-05T20:10:00.000Z', justNow: true });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.otherPress('Ana Test') }));
    expect(await screen.findByText(W.doneOther('Ana Test'))).toBeTruthy();
    expect(ownerAlertService.stop).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByText(W.putRight.staff)).toBeTruthy();
    expect(screen.getByRole('link', { name: W.putRightButton.staff }).getAttribute('href')).toBe('/console/iron-house/members?view=staff');
  });

  it('a failed press says so, and the button is still there', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    ownerAlertService.stop.mockRejectedValue({ response: { status: 503, data: {} } });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.otherPress('Ana Test') }));
    expect(await screen.findByText(W.stopFailed)).toBeTruthy();
    expect(screen.getByRole('button', { name: W.otherPress('Ana Test') })).toBeTruthy();
  });

  it('the email to the person who made the change asks about their own profile', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS, isYou: true, putBack: 'payments', line: 'Disconnected Square' });
    open();
    expect(await screen.findByRole('heading', { name: W.pageTitleYou })).toBeTruthy();
    expect(screen.getByText('You disconnected Square at Iron House.')).toBeTruthy();
    expect(screen.getByRole('button', { name: W.youPress })).toBeTruthy();
  });

  it.each([
    ['another owner did it', { stoppedBy: 'Ben Test', isYou: false }, 'Ben Test signed Ana Test out of KWAZO everywhere on 5 Dec 2026, 2:10 pm.'],
    ['you did it, earlier', { stoppedBy: null, isYou: false }, 'You signed Ana Test out of KWAZO everywhere on 5 Dec 2026, 2:10 pm.'],
    ['another owner signed you out', { stoppedBy: 'Ben Test', isYou: true }, 'Ben Test signed you out of KWAZO everywhere on 5 Dec 2026, 2:10 pm.'],
  ])('already done (%s): says who and when, and has no button to press again', async (_case, over, line) => {
    ownerAlertService.read.mockResolvedValue({ state: 'done', ...FACTS, ...over, stoppedAt: '2026-12-05T20:10:00.000Z', justNow: false });
    open();
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['expired', { state: 'closed', reason: 'expired' }, W.expiredTitle, W.expired],
    ['no longer an owner', { state: 'closed', reason: 'not_owner' }, W.notOwnerTitle, W.notOwner],
  ])('a link that is %s signs nobody out and offers Sign in', async (_case, page, title, text) => {
    ownerAlertService.read.mockResolvedValue(page);
    open();
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole('link', { name: W.signIn }).getAttribute('href')).toBe('/login');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a link with no token, or one the server does not know, is not valid, and asks nothing more', async () => {
    open('#not-a-token');
    expect(await screen.findByRole('heading', { name: W.notValidTitle })).toBeTruthy();
    expect(ownerAlertService.read).not.toHaveBeenCalled();
    cleanup();
    ownerAlertService.read.mockRejectedValue({ response: { status: 404, data: { error: 'link_not_valid' } } });
    open();
    expect(await screen.findByRole('heading', { name: W.notValidTitle })).toBeTruthy();
  });

  it('a page that would not load says so and tries again', async () => {
    ownerAlertService.read.mockRejectedValueOnce({ response: { status: 503, data: {} } }).mockResolvedValueOnce({ state: 'open', ...FACTS });
    open();
    expect(await screen.findByText(W.loadFailed)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: W.tryAgain }));
    expect(await screen.findByRole('heading', { name: W.pageTitleOther('Ana Test') })).toBeTruthy();
  });
});
