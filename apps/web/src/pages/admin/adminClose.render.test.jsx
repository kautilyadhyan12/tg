// Close, Open again and the "have a look" warnings on the admin page (ROADMAP Stage 2 item 14b), drawn. What the server lets through
// is `apps/api/test/admin.closures.test.ts`; here, that a press names the business it was made under, says what it will do before it
// is done, and says what it did in that same place.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../api/adminApi', () => ({
  adminService: { businesses: vi.fn(), businessesSummary: vi.fn(), trialCodes: vi.fn(), looks: vi.fn(), clearLook: vi.fn(), closeBusiness: vi.fn(), openBusiness: vi.fn() },
  isDoorShut: (err) => err?.response?.status === 403 && err?.response?.data?.error === 'admin_locked',
}));
const { adminService } = await import('../../api/adminApi');
const AdminBusinesses = (await import('./AdminBusinesses')).default;

const SLOW = { timeout: 5000 };
const business = (name, over = {}) => ({
  id: `id-${name}`,
  name,
  city: 'Austin',
  ownerName: 'Maya Rao',
  ownerEmail: 'maya@example.com',
  signedUpAt: '2026-12-28T09:00:00.000Z',
  members: 42,
  plan: { kind: 'trial', lastDay: '2027-01-12' },
  owners: ['Maya Rao'],
  ownersEmailed: 1,
  closure: null,
  give: 'days',
  today: '2026-12-30',
  ...over,
});
const asana = business('Asana Studio');
const iron = business('Iron Temple', { plan: { kind: 'paying', state: 'renews', on: '2027-01-14' }, give: null });
const shut = (b, over = {}) => ({ ...b, give: null, closure: { at: '2026-12-30T05:00:00.000Z', reason: 'fraud', note: 'Rang twice', told: true, canOpen: true, planCarriesOn: true, ...over } });
const look = (name, n = 1) => ({
  gymId: `id-${name}`,
  name,
  city: 'Pune',
  ownerEmail: 'sam@example.com',
  trialStartedOn: '2026-12-20',
  clues: Array.from({ length: n }, (_, i) => ({ kind: 'address', gymId: `other-${String(i)}`, name: `Old Gym ${String(i)}`, plan: 'trial_ended' })),
  business: business(name),
});
/** Businesses as the server groups them, all of one owner's. */
const owned = (...businesses) => ({ owners: [{ id: 'o1', name: 'Maya Rao', email: 'maya@example.com', joinedAt: '2026-11-03T09:00:00.000Z', blocked: false, total: businesses.length, businesses }], next: null });
const onShut = vi.fn();

beforeEach(() => {
  vi.mocked(adminService.businesses).mockResolvedValue(owned(asana, iron));
  vi.mocked(adminService.businessesSummary).mockResolvedValue({ everyone: 2, trial: 1, paying: 1, test: 0, ended: 0, none: 0, closed: 0, codesUnused: 0 });
  vi.mocked(adminService.trialCodes).mockResolvedValue({ codes: [], next: null });
  vi.mocked(adminService.looks).mockResolvedValue({ looks: [], total: 0 });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Close', () => {
  it('opens under that business, asks for a reason, closes that business alone, and says so there', async () => {
    vi.mocked(adminService.closeBusiness).mockResolvedValue({ business: shut({ ...iron, plan: { kind: 'paying', state: 'ends', on: '2027-01-14' } }), took: true, owners: 1, emailed: 1, plan: 'stopped' });
    render(<AdminBusinesses onShut={onShut} />);
    const button = await screen.findByRole('button', { name: 'Close Iron Temple' }, SLOW);
    fireEvent.click(button);
    const box = screen.getByRole('region', { name: 'Close Iron Temple' });
    expect(button.closest('article').contains(box)).toBe(true);
    expect(within(box).getByText('We email the reason once to its owner, Maya Rao.')).toBeTruthy();
    const press = within(box).getByRole('button', { name: 'Close Iron Temple' });
    expect(press.disabled).toBe(true);
    expect(within(box).getByText('Pick a reason first.')).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Suspected fraud' }));
    fireEvent.change(within(box).getByLabelText('Note for yourself (optional)'), { target: { value: ' Rang twice ' } });
    fireEvent.click(press);
    const said = await screen.findByText('Done. Iron Temple is closed. We emailed the reason to its owner.', {}, SLOW);
    expect(adminService.closeBusiness.mock.calls).toEqual([['id-Iron Temple', { reason: 'fraud', note: 'Rang twice' }]]);
    const its = screen.getByRole('button', { name: 'Open Iron Temple again' }).closest('article');
    expect(its.contains(said)).toBe(true);
    for (const words of ['Closed', '30 Dec 2026', 'Suspected fraud']) expect(within(its).getByText(words)).toBeTruthy();
    // The business beside it is as it was, and the warnings are read again.
    expect(screen.getByRole('button', { name: 'Close Asana Studio' })).toBeTruthy();
    await waitFor(() => expect(adminService.looks).toHaveBeenCalledTimes(2), SLOW);
  });

  it('a press that did not reach the server stays in the box to press again; one box is open at a time', async () => {
    vi.mocked(adminService.closeBusiness).mockRejectedValueOnce(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    render(<AdminBusinesses onShut={onShut} />);
    fireEvent.click(await screen.findByRole('button', { name: "Add days to Asana Studio's free trial" }, SLOW));
    fireEvent.click(screen.getByRole('button', { name: 'Close Asana Studio' }));
    expect(screen.queryByRole('region', { name: "Asana Studio's free trial" })).toBeNull();
    const box = screen.getByRole('region', { name: 'Close Asana Studio' });
    fireEvent.click(within(box).getByRole('button', { name: 'Illegal activity' }));
    fireEvent.click(within(box).getByRole('button', { name: 'Close Asana Studio' }));
    expect(await within(box).findByRole('alert', {}, SLOW)).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'Close Asana Studio' }).disabled).toBe(false);
    fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('region', { name: 'Close Asana Studio' })).toBeNull();
    expect(adminService.closeBusiness).toHaveBeenCalledTimes(1);
  });
});

describe('Open again', () => {
  const closedIron = (over) => shut({ ...iron, plan: { kind: 'paying', state: 'ends', on: '2027-01-14' } }, over);
  it('says when it was closed, why, the note and what its plan does; opens that business, and says so there', async () => {
    vi.mocked(adminService.businesses).mockResolvedValue(owned(asana, closedIron()));
    vi.mocked(adminService.openBusiness).mockResolvedValue({ business: iron, took: true, plan: 'carries_on' });
    render(<AdminBusinesses onShut={onShut} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Iron Temple again' }, SLOW));
    const box = screen.getByRole('region', { name: 'Open Iron Temple again' });
    expect(within(box).getByText('Closed on 30 Dec 2026. Reason: Suspected fraud.')).toBeTruthy();
    expect(within(box).getByText('Your note: Rang twice')).toBeTruthy();
    expect(within(box).getByText('Its plan carries on, and the next payment is on 14 Jan 2027.')).toBeTruthy();
    expect(within(box).queryByRole('button', { name: 'Send it again' })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Open Iron Temple again' }));
    expect(await screen.findByText('Done. Iron Temple is open again. Its plan carries on. Tell the owner yourself.', {}, SLOW)).toBeTruthy();
    expect(adminService.openBusiness.mock.calls).toEqual([['id-Iron Temple']]);
    const its = screen.getByRole('article', { name: 'Iron Temple' });
    expect(within(its).getByText('Paying')).toBeTruthy();
    expect(within(its).getByText('Next payment').nextElementSibling.textContent).toBe('14 Jan 2027');
  });

  it('an email that did not go is sent again with that closing\'s own reason; an owner gone leaves nothing to open', async () => {
    vi.mocked(adminService.businesses).mockResolvedValue(owned(closedIron({ told: false }), shut(asana, { canOpen: false, note: '' })));
    vi.mocked(adminService.closeBusiness)
      .mockResolvedValueOnce({ business: closedIron({ told: false }), took: false, owners: 1, emailed: 0, plan: 'none' })
      .mockResolvedValueOnce({ business: closedIron(), took: false, owners: 1, emailed: 1, plan: 'none' });
    render(<AdminBusinesses onShut={onShut} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Iron Temple again' }, SLOW));
    const again = screen.getByRole('button', { name: 'Send it again' });
    fireEvent.click(again);
    expect(await screen.findByText("The email didn't go. Please try again.", {}, SLOW)).toBeTruthy();
    fireEvent.click(again);
    expect(await screen.findByText('Done. We emailed the reason to its owner.', {}, SLOW)).toBeTruthy();
    expect(adminService.closeBusiness.mock.calls).toEqual([['id-Iron Temple', { reason: 'fraud', note: '' }], ['id-Iron Temple', { reason: 'fraud', note: '' }]]);
    fireEvent.click(screen.getByRole('button', { name: 'Open Asana Studio again' }));
    const box = screen.getByRole('region', { name: 'Open Asana Studio again' });
    expect(within(box).getByText("Its owner has deleted their account, so it can't be opened again.")).toBeTruthy();
    expect(within(box).queryByRole('button', { name: 'Open Asana Studio again' })).toBeNull();
  });
});

describe('Have a look', () => {
  const section = () => screen.getByRole('region', { name: 'Have a look' });
  const waiting = () => within(section()).getByTestId('looks-waiting').textContent;
  /** The line at the top, pressed once it has counted. */
  const show = async () => {
    await within(section()).findByTestId('looks-waiting', {}, SLOW);
    fireEvent.click(within(section()).getByRole('button', { name: /^Have a look/ }));
  };
  it('is one line that says how many, or that there is nothing; pressed, it shows them there, and says when there are more', async () => {
    render(<AdminBusinesses onShut={onShut} />);
    expect(await within(section()).findByText('Nothing waiting', {}, SLOW)).toBeTruthy();
    cleanup();
    vi.mocked(adminService.looks).mockResolvedValue({ looks: ['One', 'Two', 'Three', 'Four'].map((n) => look(n)), total: 70 });
    render(<AdminBusinesses onShut={onShut} />);
    expect(await within(section()).findByText('70 free trials may be an older business opening again', {}, SLOW)).toBeTruthy();
    expect(within(section()).queryByText('One')).toBeNull();
    await show();
    expect(within(section()).getByText('Four')).toBeTruthy();
    expect(within(section()).getByText('Showing the newest 4 of 70. Clear some to see the rest.')).toBeTruthy();
  });

  it('more than one reading holds: the line under them counts what is left as they are cleared, and brings the next', async () => {
    vi.mocked(adminService.looks).mockResolvedValue({ looks: [look('One'), look('Two')], total: 5 });
    vi.mocked(adminService.clearLook).mockResolvedValue({ cleared: true });
    render(<AdminBusinesses onShut={onShut} />);
    await show();
    expect(within(section()).queryByRole('button', { name: 'Show the next ones' })).toBeNull();
    fireEvent.click(within(section()).getByRole('button', { name: 'Clear the warning about One' }));
    expect(await within(section()).findByText(/^Showing the newest 1 of 4\./, {}, SLOW)).toBeTruthy();
    expect(waiting()).toBe('4 free trials may be an older business opening again');
    vi.mocked(adminService.looks).mockResolvedValue({ looks: [look('Two'), look('Three')], total: 4 });
    fireEvent.click(within(section()).getByRole('button', { name: 'Show the next ones' }));
    expect(await within(section()).findByText('Three', {}, SLOW)).toBeTruthy();
    expect(within(section()).getByText('Showing the newest 2 of 4. Clear some to see the rest.')).toBeTruthy();
  });

  it('many clues: the first five, and the rest by a button', async () => {
    vi.mocked(adminService.looks).mockResolvedValue({ looks: [look('Iron Temple 2', 20)], total: 1 });
    render(<AdminBusinesses onShut={onShut} />);
    await show();
    expect(within(section()).getByText(/Old Gym 4 /)).toBeTruthy();
    expect(within(section()).queryByText(/Old Gym 5 /)).toBeNull();
    fireEvent.click(within(section()).getByRole('button', { name: 'Show 15 more' }));
    expect(within(section()).getByText(/Old Gym 19 /)).toBeTruthy();
  });

  it('Clear sends the clues the page showed, says so in its place, and counts one fewer', async () => {
    vi.mocked(adminService.looks).mockResolvedValue({ looks: [look('Iron Temple 2', 2), look('Flow')], total: 2 });
    vi.mocked(adminService.clearLook).mockResolvedValue({ cleared: true });
    render(<AdminBusinesses onShut={onShut} />);
    await show();
    expect(within(section()).getByText('Old Gym 1 (free trial ended, never paid): same address')).toBeTruthy();
    fireEvent.click(within(section()).getByRole('button', { name: 'Clear the warning about Iron Temple 2' }));
    expect(await within(section()).findByText('Cleared. Iron Temple 2 comes back here only if there is a new clue.', {}, SLOW)).toBeTruthy();
    expect(adminService.clearLook.mock.calls).toEqual([['id-Iron Temple 2', [{ kind: 'address', gymId: 'other-0' }, { kind: 'address', gymId: 'other-1' }]]]);
    expect(waiting()).toBe('1 free trial may be an older business opening again');
    expect(within(section()).getByRole('button', { name: 'Clear the warning about Flow' })).toBeTruthy();
  });

  it('closes the business from its warning: the same box, and the list below says so too', async () => {
    vi.mocked(adminService.looks).mockResolvedValue({ looks: [look('Asana Studio')], total: 1 });
    vi.mocked(adminService.closeBusiness).mockResolvedValue({ business: shut(asana, { reason: 'second_trial' }), took: true, owners: 1, emailed: 1, plan: 'none' });
    render(<AdminBusinesses onShut={onShut} />);
    await show();
    fireEvent.click(within(section()).getByRole('button', { name: 'Close Asana Studio…' }));
    const box = within(section()).getByRole('region', { name: 'Close Asana Studio' });
    fireEvent.click(within(box).getByRole('button', { name: 'A second free trial' }));
    fireEvent.click(within(box).getByRole('button', { name: 'Close Asana Studio' }));
    expect(await within(section()).findByText('Done. Asana Studio is closed. We emailed the reason to its owner.', {}, SLOW)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Open Asana Studio again' }, SLOW)).toBeTruthy();
  });
});
