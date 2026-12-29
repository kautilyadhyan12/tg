// BLOCK A PERSON on Kd's admin page (ROADMAP Stage 2 item 14e), drawn. The worst thing the page could do: block somebody other
// than the person whose row was pressed, or say something happened that did not. Who gets in is the server's
// (`apps/api/test/admin.blocks.test.ts`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../api/adminApi', () => ({
  adminService: {
    door: vi.fn(),
    people: vi.fn(),
    peopleSummary: vi.fn(),
    personDays: vi.fn(),
    blockPerson: vi.fn(),
    unblockPerson: vi.fn(),
    liftKeptBlock: vi.fn(),
  },
  isDoorShut: (err) => err?.response?.status === 403 && err?.response?.data?.error === 'admin_locked',
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'kd', displayName: 'Kd', email: 'kd@gmail.com' }, logout: vi.fn() }) }));

const { adminService } = await import('../../api/adminApi');
const Admin = (await import('./Admin')).default;

const person = (id, name, over = {}) => ({
  id,
  name,
  email: `${id}@gmail.com`,
  signedUpAt: '2026-11-08T09:00:00.000Z',
  lastSeenAt: null,
  own: null,
  gyms: [],
  mealScans: { window: 'month', limit: 3 },
  routePlans: { window: 'month', limit: 2 },
  block: null,
  staff: false,
  sameMailbox: [],
  owns: [],
  emailProved: true,
  you: false,
  ...over,
});
const BLOCK = { at: '2026-12-29T09:40:00.000Z', reason: 'abuse', note: 'third complaint', told: true };
const sam = person('sam', 'Sam Reed');
const maya = person('maya', 'Maya Patel');
const kd = person('kd', 'Kd', { you: true });
const counts = { everyone: 3, paying: 0, test: 0, business: 0, free: 3, blocked: 0, aiCostMicro: 0 };
const SLOW = { timeout: 5000 };
const refusal = (status, error, message) => Object.assign(new Error(message), { response: { status, data: { error, message } } });

const draw = () =>
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <Admin />
    </MemoryRouter>,
  );
const openBox = async (press) => {
  fireEvent.click(await screen.findByRole('button', { name: press }, SLOW));
  return await screen.findByRole('region', { name: press }, SLOW);
};
const bullets = (box) => within(box).getAllByRole('listitem').map((li) => li.textContent);

beforeEach(() => {
  vi.mocked(adminService.door).mockResolvedValue({ passwordSet: true, open: true, openUntil: '2026-12-29T21:40:00.000Z', fresh: true });
  vi.mocked(adminService.people).mockResolvedValue({ people: [kd, maya, sam], next: null, kept: null });
  vi.mocked(adminService.peopleSummary).mockResolvedValue(counts);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Block a person (14e)', () => {
  it("WORST THING: the box names the person whose row was pressed, waits for a reason, and blocks that person alone", async () => {
    vi.mocked(adminService.blockPerson).mockResolvedValue({ person: { ...sam, block: BLOCK }, took: true, emailed: true });
    draw();
    const box = await openBox('Block Sam Reed');
    // Under Sam's own row, and it has the keyboard.
    expect(screen.getByText('Sam Reed', { selector: 'td' }).closest('tr').nextElementSibling.contains(box)).toBe(true);
    expect(document.activeElement).toBe(box);
    expect(bullets(box)).toEqual([
      "Sam Reed is signed out everywhere and can't sign in until you unblock them.",
      'Other members stop seeing their posts, comments, photo and place on leaderboards. Nothing is deleted.',
      'We email the reason to sam@gmail.com once.',
      'They can still make a new account with a different email address. Block that one too if they do.',
    ]);
    const go = within(box).getByRole('button', { name: 'Block Sam Reed' });
    expect(go.disabled).toBe(true);
    expect(within(box).getByText('Pick a reason first.')).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Abuse or harassment' }));
    fireEvent.change(within(box).getByLabelText('Note for yourself (optional)'), { target: { value: '  third complaint ' } });
    vi.mocked(adminService.peopleSummary).mockResolvedValue({ ...counts, blocked: 1 });
    fireEvent.click(go);
    expect((await screen.findByRole('status')).textContent).toBe('Done. Sam Reed is blocked and signed out everywhere. We emailed them the reason.');
    expect(adminService.blockPerson).toHaveBeenCalledTimes(1);
    expect(adminService.blockPerson).toHaveBeenCalledWith('sam', { reason: 'abuse', note: 'third complaint' });
    // The row says so and offers the way back; Maya's is as it was.
    expect(screen.queryByRole('region', { name: 'Block Sam Reed' })).toBeNull();
    expect(screen.getByText('Blocked · 29 Dec 2026').closest('tr').textContent).toContain('sam@gmail.com');
    expect(screen.getByRole('button', { name: 'Unblock Sam Reed' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Block Maya Patel' })).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('count-blocked').textContent).toBe('1'));
  });

  it('Kd has no Block button on his own row, and Cancel blocks nobody', async () => {
    draw();
    const box = await openBox('Block Maya Patel');
    expect(screen.queryByRole('button', { name: 'Block Kd' })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('region', { name: 'Block Maya Patel' })).toBeNull();
    // Another person's box takes the open one's place.
    await openBox('Block Maya Patel');
    await openBox('Block Sam Reed');
    expect(screen.queryByRole('region', { name: 'Block Maya Patel' })).toBeNull();
    expect(adminService.blockPerson).not.toHaveBeenCalled();
  });

  it.each([
    ['their address is not confirmed', { emailProved: false }, "Their email address isn't confirmed, so nobody is emailed. They read the reason when they try to sign in."],
    ['they have no address', { email: null, emailProved: false }, 'They have no email address, so nobody is emailed. They read the reason when they try to sign in.'],
    ['they pay on Google Play', { own: { interval: 'month', from: 'google_play', status: 'active', renews: true, periodEnd: null, test: false } }, "They keep paying for KWAZO Pro until they cancel it on Google Play. Blocking doesn't stop it."],
    ['they pay on the App Store', { own: { interval: 'year', from: 'app_store', status: 'past_due', renews: true, periodEnd: null, test: false } }, "They keep paying for KWAZO Pro until they cancel it on the App Store. Blocking doesn't stop it."],
    ['they alone own a business', { owns: [{ name: 'Iron Gym', alone: true }] }, 'Iron Gym stays open for members and staff, but has no other owner to run it.'],
    ['they alone own two', { owns: [{ name: 'Iron Gym', alone: true }, { name: 'Asana', alone: true }] }, 'Iron Gym and Asana stay open for members and staff, but have no other owner to run them.'],
    ['they work at a business', { staff: true }, "What they posted for a business as its staff stays up under the business's name, without theirs."],
    ['they have another account at the mailbox', { sameMailbox: ['sam+two@gmail.com'] }, "They also use KWAZO as sam+two@gmail.com, the same mailbox. This doesn't block that account: search for it and block it too."],
    ['they have two more there', { sameMailbox: ['sam+two@gmail.com', 's.am@gmail.com'] }, "They also use KWAZO as sam+two@gmail.com and s.am@gmail.com, the same mailbox. This doesn't block those accounts: search for them and block them too."],
    ['they own one with others', { owns: [{ name: 'Iron Gym', alone: false }] }, 'Iron Gym stays open, and the other owners carry on.'],
  ])('the box says so when %s', async (_when, over, line) => {
    vi.mocked(adminService.people).mockResolvedValue({ people: [person('sam', 'Sam Reed', over)], next: null, kept: null });
    draw();
    expect(bullets(await openBox('Block Sam Reed'))).toContain(line);
  });

  it.each([
    ['a plan already cancelled', { interval: 'month', from: 'google_play', status: 'active', renews: false, periodEnd: null, test: false }],
    ["a store's test purchase", { interval: 'month', from: 'google_play', status: 'active', renews: true, periodEnd: null, test: true }],
  ])('and says nothing about paying for %s', async (_what, own) => {
    vi.mocked(adminService.people).mockResolvedValue({ people: [person('sam', 'Sam Reed', { own })], next: null, kept: null });
    draw();
    expect(bullets(await openBox('Block Sam Reed')).join(' ')).not.toContain('paying');
  });

  it.each([
    [{ took: true, emailed: false }, {}, "Done. Sam Reed is blocked and signed out everywhere. The email with the reason didn't go. They read the reason when they next open KWAZO."],
    [{ took: true, emailed: false }, { emailProved: false }, 'Done. Sam Reed is blocked and signed out everywhere. They read the reason when they next open KWAZO.'],
    [{ took: false, emailed: false }, {}, 'Sam Reed was blocked already. Nothing was changed.'],
    [{ took: false, emailed: true }, {}, 'Sam Reed was blocked already. We emailed them the reason.'],
  ])('afterwards it says only what happened (%o)', async (did, over, words) => {
    vi.mocked(adminService.blockPerson).mockResolvedValue({ person: { ...sam, ...over, block: BLOCK }, ...did });
    draw();
    const box = await openBox('Block Sam Reed');
    fireEvent.click(within(box).getByRole('button', { name: 'Spam or a fake account' }));
    fireEvent.click(within(box).getByRole('button', { name: 'Block Sam Reed' }));
    expect((await screen.findByRole('status')).textContent).toBe(words);
  });

  it('a press that did not work keeps the box, the reason and the note, and says so', async () => {
    vi.mocked(adminService.blockPerson).mockRejectedValue(refusal(409, 'own_account', "This is your own account, so it can't be blocked."));
    draw();
    const box = await openBox('Block Sam Reed');
    fireEvent.click(within(box).getByRole('button', { name: 'Illegal activity' }));
    fireEvent.change(within(box).getByLabelText('Note for yourself (optional)'), { target: { value: 'a note' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Block Sam Reed' }));
    expect((await within(box).findByRole('alert')).textContent).toBe("This is your own account, so it can't be blocked.");
    expect(within(box).getByRole('button', { name: 'Illegal activity' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(box).getByLabelText('Note for yourself (optional)').value).toBe('a note');
    expect(screen.queryByText(/^Blocked ·/)).toBeNull();
  });

  it('Blocked lists them; Unblock says why they were blocked, his note, and that nobody is emailed', async () => {
    const blocked = { ...sam, block: BLOCK };
    vi.mocked(adminService.unblockPerson).mockResolvedValue(sam);
    draw();
    vi.mocked(adminService.people).mockResolvedValue({ people: [blocked], next: null, kept: null });
    fireEvent.click(await screen.findByRole('button', { name: /^Blocked/ }, SLOW));
    await waitFor(() => expect(adminService.people).toHaveBeenLastCalledWith({ search: '', show: 'blocked' }));
    const box = await openBox('Unblock Sam Reed');
    expect(box.textContent).toContain('Blocked on 29 Dec 2026. Reason: Abuse or harassment.');
    expect(box.textContent).toContain('Your note: third complaint');
    expect(box.textContent).toContain('Nobody is emailed, so tell them yourself.');
    fireEvent.click(within(box).getByRole('button', { name: 'Unblock Sam Reed' }));
    expect((await screen.findByRole('status')).textContent).toBe('Done. Sam Reed is unblocked and can sign in again.');
    expect(adminService.unblockPerson).toHaveBeenCalledWith('sam');
    expect(screen.queryByText(/^Blocked ·/)).toBeNull();
    // Nobody left blocked says so.
    vi.mocked(adminService.people).mockResolvedValue({ people: [], next: null, kept: null });
    fireEvent.click(screen.getByRole('button', { name: /^Everyone/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Blocked/ }));
    expect(await screen.findByText("You haven't blocked anybody.")).toBeTruthy();
  });

  it('the email that did not go can be sent again, and only then is it said to have gone', async () => {
    const blocked = { ...sam, block: { ...BLOCK, told: false } };
    vi.mocked(adminService.people).mockResolvedValue({ people: [blocked], next: null, kept: null });
    vi.mocked(adminService.blockPerson).mockResolvedValueOnce({ person: blocked, took: false, emailed: false });
    draw();
    const box = await openBox('Unblock Sam Reed');
    expect(box.textContent).toContain("The email with the reason didn't go.");
    fireEvent.click(within(box).getByRole('button', { name: 'Send it again' }));
    expect((await within(box).findByRole('alert')).textContent).toBe("The email didn't go. Please try again.");
    vi.mocked(adminService.blockPerson).mockResolvedValueOnce({ person: { ...sam, block: BLOCK }, took: false, emailed: true });
    fireEvent.click(within(box).getByRole('button', { name: 'Send it again' }));
    expect((await screen.findByRole('status')).textContent).toBe('Done. We emailed Sam Reed the reason.');
    expect(adminService.blockPerson).toHaveBeenLastCalledWith('sam', { reason: 'abuse', note: '' });
    expect(adminService.unblockPerson).not.toHaveBeenCalled();
    // Still blocked, and there is nothing left to send.
    expect((await openBox('Unblock Sam Reed')).textContent).not.toContain("didn't go");
  });

  it('nobody is offered an email for somebody whose address is not confirmed', async () => {
    vi.mocked(adminService.people).mockResolvedValue({ people: [{ ...sam, emailProved: false, block: { ...BLOCK, told: false } }], next: null, kept: null });
    draw();
    expect((await openBox('Unblock Sam Reed')).textContent).not.toContain("didn't go");
  });

  it("an address searched for that is a deleted blocked person's: it says so, and Unblock this address lets it back in", async () => {
    draw();
    await screen.findByText('Sam Reed', {}, SLOW);
    vi.mocked(adminService.people).mockResolvedValue({ people: [], next: null, kept: { email: 'gone@gmail.com', reason: 'spam', until: '2027-12-29T10:00:00.000Z' } });
    fireEvent.change(screen.getByPlaceholderText('Search by name or email'), { target: { value: 'Gone@gmail.com' } });
    const button = await screen.findByRole('button', { name: 'Unblock this address' }, SLOW);
    expect(button.closest('.c-card').textContent).toContain('gone@gmail.com is blocked, and no account uses it now. It stays blocked until 29 Dec 2027. Reason: Spam or a fake account.');
    vi.mocked(adminService.liftKeptBlock).mockResolvedValue(undefined);
    vi.mocked(adminService.people).mockResolvedValue({ people: [], next: null, kept: null });
    fireEvent.click(button);
    expect((await screen.findByRole('status')).textContent).toBe('Done. gone@gmail.com can be used again.');
    expect(adminService.liftKeptBlock).toHaveBeenCalledWith('gone@gmail.com');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Unblock this address' })).toBeNull());
  });
});
