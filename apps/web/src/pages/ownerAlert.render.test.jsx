// The page an owner alert email's button opens (owner alerts, rulings/2026-12-05-owner-alerts.md). The worst thing it
// could do is sign somebody out by being opened (a mail program opens links by itself) or by Yes, or say "signed out"
// when nobody was. So opening it only reads; Yes changes nothing; only No signs that person out; and every other state
// says plainly that nothing was done, with the way to sign in. Times are the reader's own (the tests run in India's).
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

describe('the worst thing: only No signs anybody out, and the page says what happened', () => {
  it('opened by another owner: the activity, who, the business, the time in the reader\'s own zone, the browser; nothing done, the token gone from the address bar', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    open();
    expect(await screen.findByRole('heading', { name: W.pageTitleOther })).toBeTruthy();
    expect(screen.getByText(W.noticedOther('Iron House'))).toBeTruthy();
    for (const fact of ['Ana Test', 'Removed Mia Test from the staff', 'Iron House', '6 Dec 2026 at 1:34 am', 'Chrome on Windows']) {
      expect(screen.getByText(fact)).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: W.yesOther })).toBeTruthy();
    expect(screen.getByRole('button', { name: W.noOther('Ana Test') })).toBeTruthy();
    expect(screen.getByText(W.noExplainOther('Ana Test'))).toBeTruthy();
    expect(ownerAlertService.read).toHaveBeenCalledWith(TOKEN);
    expect(ownerAlertService.stop).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
  });

  it('Yes says there is nothing to do, and signs nobody out', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.yesOther }));
    expect(await screen.findByText(W.confirmed)).toBeTruthy();
    expect(ownerAlertService.stop).not.toHaveBeenCalled();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('No signs that person out, then says so and what to do next', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    ownerAlertService.stop.mockResolvedValue({ state: 'done', ...FACTS, stoppedBy: null, stoppedAt: '2026-12-05T20:10:00.000Z', justNow: true });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.noOther('Ana Test') }));
    expect(await screen.findByText(W.doneOther('Ana Test'))).toBeTruthy();
    expect(ownerAlertService.stop).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByRole('heading', { name: W.nextTitle })).toBeTruthy();
    expect(screen.getByText(W.putRight.staff)).toBeTruthy();
    expect(screen.getByRole('link', { name: W.putRightButton.staff }).getAttribute('href')).toBe('/console/iron-house/members?view=staff');
  });

  it('a change to the tax numbers is put right in the Taxes box, on Sell (30a-i)', async () => {
    const facts = { ...FACTS, putBack: 'details', line: 'Changed the tax numbers on receipts' };
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...facts });
    ownerAlertService.stop.mockResolvedValue({ state: 'done', ...facts, stoppedBy: null, stoppedAt: '2026-12-05T20:10:00.000Z', justNow: true });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.noOther('Ana Test') }));
    expect(await screen.findByText(W.putRight.details)).toBeTruthy();
    expect(screen.getByRole('link', { name: W.putRightButton.details }).getAttribute('href')).toBe('/console/iron-house/sell#tax');
  });

  it('a failed No says so, and both answers are still there', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS });
    ownerAlertService.stop.mockRejectedValue({ response: { status: 503, data: {} } });
    open();
    fireEvent.click(await screen.findByRole('button', { name: W.noOther('Ana Test') }));
    expect(await screen.findByText(W.stopFailed)).toBeTruthy();
    expect(screen.getByRole('button', { name: W.noOther('Ana Test') })).toBeTruthy();
    expect(screen.getByRole('button', { name: W.yesOther })).toBeTruthy();
  });

  it('a summary shows what its email listed: how many, the span in the reader\'s own zone, the changes, and the rest counted', async () => {
    const more = Array.from({ length: 9 }, () => 'Changed what Max Test can do');
    ownerAlertService.read.mockResolvedValue({
      state: 'open',
      ...FACTS,
      line: 'Changed what Max Test can do',
      more,
      total: 59,
      lastAt: '2026-12-05T20:13:00.000Z',
      browser: 'Chrome on Windows, Safari on iPhone',
    });
    open();
    expect(await screen.findByText(W.noticedManyOther(59, 'Iron House'))).toBeTruthy();
    expect(screen.getByRole('heading', { name: W.changes })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    expect(screen.getByText(W.moreChanges(49))).toBeTruthy();
    expect(screen.getByText('6 Dec 2026 at 1:34 am to 1:43 am')).toBeTruthy();
    expect(screen.getByText('Chrome on Windows, Safari on iPhone')).toBeTruthy();
    expect(screen.queryByText(W.what)).toBeNull();
    // Still one No, for that one person.
    expect(screen.getByRole('button', { name: W.noOther('Ana Test') })).toBeTruthy();
  });

  it('a summary inside one minute says its time once', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS, more: ['Added Leo Test to the staff'], total: 2, lastAt: '2026-12-05T20:04:40.000Z' });
    open();
    expect(await screen.findByText('6 Dec 2026 at 1:34 am')).toBeTruthy();
    expect(screen.queryByText(/ to 1:34 am/)).toBeNull();
  });

  it('one change shows no list of changes', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS, more: [], total: 1, lastAt: null });
    open();
    expect(await screen.findByText('Removed Mia Test from the staff')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: W.changes })).toBeNull();
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('the person who made the change is asked Was this you?, with no Who row', async () => {
    ownerAlertService.read.mockResolvedValue({ state: 'open', ...FACTS, isYou: true, putBack: 'payments', line: 'Disconnected Square' });
    open();
    expect(await screen.findByRole('heading', { name: W.pageTitleYou })).toBeTruthy();
    expect(screen.getByText(W.noticedYou)).toBeTruthy();
    expect(screen.getByText('Disconnected Square')).toBeTruthy();
    expect(screen.queryByText(W.who)).toBeNull();
    expect(screen.getByRole('button', { name: W.yesYou })).toBeTruthy();
    expect(screen.getByRole('button', { name: W.noYou })).toBeTruthy();
    expect(screen.getByText(W.noExplainYou)).toBeTruthy();
  });

  it.each([
    ['another owner did it', { stoppedBy: 'Ben Test', isYou: false }, 'Ben Test signed Ana Test out of all devices on 6 Dec 2026 at 1:40 am.'],
    ['you did it, earlier', { stoppedBy: null, isYou: false }, 'You signed Ana Test out of all devices on 6 Dec 2026 at 1:40 am.'],
    ['another owner signed you out', { stoppedBy: 'Ben Test', isYou: true }, 'Ben Test signed you out of all devices on 6 Dec 2026 at 1:40 am.'],
    ['you secured your own account, earlier', { stoppedBy: null, isYou: true }, 'You signed out of KWAZO on all devices on 6 Dec 2026 at 1:40 am.'],
  ])('already done (%s): says who and when, and has no button to press again', async (_case, over, line) => {
    ownerAlertService.read.mockResolvedValue({ state: 'done', ...FACTS, ...over, stoppedAt: '2026-12-05T20:10:00.000Z', justNow: false });
    open();
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['expired', { state: 'closed', reason: 'expired' }, W.expiredTitle, W.expired],
    ['no longer an owner', { state: 'closed', reason: 'not_owner' }, W.notOwnerTitle, W.notOwner],
    ['shut, the business closed or its owner blocked', { state: 'closed', reason: 'no_access' }, W.notOwnerTitle, W.noAccess],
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
    expect(await screen.findByRole('heading', { name: W.pageTitleOther })).toBeTruthy();
  });
});
