// Businesses and the free trial codes on the admin page (ROADMAP Stage 2 item 14d), drawn. What the server lets through is
// `apps/api/test/admin.businesses.test.ts`; here, that a press names the business it was made under, says what it will do
// before it is saved, and is safe to press again after a lost answer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../api/adminApi', () => ({
  adminService: {
    businesses: vi.fn(),
    businessesSummary: vi.fn(),
    setTrialDay: vi.fn(),
    trialCodes: vi.fn(),
    makeTrialCodes: vi.fn(),
    makeSecondTrialCode: vi.fn(),
    cancelTrialCode: vi.fn(),
  },
  isDoorShut: (err) => err?.response?.status === 403 && err?.response?.data?.error === 'admin_locked',
}));
const { adminService } = await import('../../api/adminApi');
const AdminBusinesses = (await import('./AdminBusinesses')).default;
const AdminCodes = (await import('./AdminCodes')).default;
const { addDays, dateWords, myZone, todayIn } = await import('./adminView');

const SLOW = { timeout: 5000 };
const TODAY = '2026-12-29';
const business = (name, over = {}) => ({
  id: `id-${name}`,
  name,
  city: 'Austin',
  ownerName: 'Maya Rao',
  ownerEmail: 'maya@example.com',
  signedUpAt: '2026-12-28T09:00:00.000Z',
  members: 42,
  plan: { kind: 'trial', lastDay: '2027-01-12' },
  give: 'days',
  today: TODAY,
  ...over,
});
const asana = business('Asana Studio');
const iron = business('Iron Temple', { members: 1180, plan: { kind: 'paying', state: 'renews', on: '2027-02-01' }, give: null });
const fit = business('Fit Hub', { plan: { kind: 'ended', on: '2026-11-19', paid: 'never' }, give: 'again', ownerName: null, ownerEmail: null });
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const refused = (error, message) => Object.assign(new Error(message), { response: { status: 409, data: { error, message } } });
const onShut = vi.fn();

beforeEach(() => {
  vi.mocked(adminService.businesses).mockResolvedValue({ businesses: [asana, iron, fit], next: null });
  vi.mocked(adminService.businessesSummary).mockResolvedValue({ everyone: 3, trial: 1, paying: 1, test: 0, ended: 1, none: 0, closed: 0 });
  vi.mocked(adminService.trialCodes).mockResolvedValue({ codes: [], next: null });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Businesses', () => {
  it('each business with its owner, members and plan; only one on a free trial, or whose trial ended unpaid, has a button', async () => {
    render(<AdminBusinesses onShut={onShut} />);
    await screen.findByText('Asana Studio', {}, SLOW);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
    expect(rows).toEqual([
      ['Asana StudioAustin', 'Maya Raomaya@example.com', '28 Dec 2026', '42', 'Free trial, ends 12 Jan 2027', 'Add days'],
      ['Iron TempleAustin', 'Maya Raomaya@example.com', '28 Dec 2026', '1,180', 'Paying, next payment 1 Feb 2027', ''],
      ['Fit HubAustin', 'Account deleted', '28 Dec 2026', '42', 'Ended 19 Nov 2026, never paid', 'Start trial again'],
    ]);
    const filters = within(screen.getByRole('group', { name: 'Show businesses by plan' })).getAllByRole('button').map((b) => b.textContent);
    // Test mode and Closed are offered once there is one.
    expect(filters).toEqual(['All3', 'Free trial1', 'Paying1', 'Ended1', 'Not started0']);
    vi.mocked(adminService.businesses).mockResolvedValue({ businesses: [], next: null });
    fireEvent.click(screen.getByRole('button', { name: /^Not started/ }));
    expect(await screen.findByText('Every business has started its free trial or a plan.', {}, SLOW)).toBeTruthy();
    expect(adminService.businesses).toHaveBeenLastCalledWith({ search: '', plan: 'none' });
  });

  it('Add days: the box opens under that business, says what the day will do, saves it for that business alone, and says so there', async () => {
    vi.mocked(adminService.setTrialDay).mockResolvedValue({ ...asana, plan: { kind: 'trial', lastDay: '2027-01-27' } });
    render(<AdminBusinesses onShut={onShut} />);
    const button = await screen.findByRole('button', { name: "Add days to Asana Studio's free trial" }, SLOW);
    fireEvent.click(button);
    const box = screen.getByRole('region', { name: "Asana Studio's free trial" });
    expect(button.closest('tr').nextElementSibling.contains(box)).toBe(true);
    expect(within(box).getByText('Last day now: 12 Jan 2027.')).toBeTruthy();
    const save = within(box).getByRole('button', { name: 'Save last day' });
    expect(save.disabled).toBe(true);
    fireEvent.click(within(box).getByRole('button', { name: '15 more days' }));
    expect(within(box).getByText('It will end on 27 Jan 2027, 15 days later than now.')).toBeTruthy();
    fireEvent.click(save);
    expect(await screen.findByText("Saved. Asana Studio's free trial now ends on 27 Jan 2027.", {}, SLOW)).toBeTruthy();
    expect(adminService.setTrialDay.mock.calls).toEqual([['id-Asana Studio', { lastDay: '2027-01-27', seen: '2027-01-12' }]]);
    expect(screen.queryByRole('region', { name: "Asana Studio's free trial" })).toBeNull();
    expect(screen.getByText('Free trial, ends 27 Jan 2027')).toBeTruthy();
  });

  it('Start trial again: from the business\'s own today, with what its members get; a refusal stays in the box, in the server\'s words', async () => {
    vi.mocked(adminService.setTrialDay).mockRejectedValueOnce(refused('trial_changed', 'This changed. Nothing was changed.')).mockResolvedValueOnce({ ...fit, plan: { kind: 'trial', lastDay: '2027-01-28' }, give: 'days' });
    render(<AdminBusinesses onShut={onShut} />);
    fireEvent.click(await screen.findByRole('button', { name: "Start Fit Hub's free trial again" }, SLOW));
    const box = screen.getByRole('region', { name: "Start Fit Hub's free trial again" });
    expect(within(box).getByText(/^Its members get everything again, with 5 photo scans each for the whole trial\./)).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: '30 days' }));
    expect(within(box).getByText('It will run until 28 Jan 2027, 30 days from today.')).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Start free trial again' }));
    expect((await within(box).findByRole('alert', {}, SLOW)).textContent).toBe('This changed. Nothing was changed.');
    fireEvent.click(within(box).getByRole('button', { name: 'Start free trial again' }));
    expect(await screen.findByText("Done. Fit Hub's free trial has started again. Its last day is 28 Jan 2027.", {}, SLOW)).toBeTruthy();
    expect(adminService.setTrialDay.mock.calls).toEqual(Array(2).fill(['id-Fit Hub', { lastDay: '2027-01-28', seen: null }]));
  });
});

describe('Free trial codes', () => {
  const zone = myZone();
  const until = '2027-01-28T18:29:59.000Z';
  const code = (over = {}) => ({ id: 'c1', firstLetters: 'ABC', days: 60, note: 'Gyms in Pune', madeAt: '2026-12-29T09:00:00.000Z', usableUntil: until, state: 'unused', used: null, ...over });

  it('makes codes for a longer first free trial: the numbers typed, the codes shown until Done; a slip is said and not sent', async () => {
    vi.mocked(adminService.makeTrialCodes).mockResolvedValue({ codes: ['ABCDE-FGHJK', 'MNPQR-STUVW'], usableUntil: until });
    render(<AdminCodes onShut={onShut} />);
    const box = screen.getByRole('region', { name: 'A longer first free trial' });
    const daysField = within(box).getByLabelText('Days of free trial');
    for (const wrong of ['15', '366', '', 'ten']) {
      fireEvent.change(daysField, { target: { value: wrong } });
      expect(within(box).getByText('Type a number from 16 to 365.')).toBeTruthy();
      expect(within(box).getByRole('button', { name: 'Make code' }).disabled).toBe(true);
    }
    fireEvent.change(daysField, { target: { value: '60' } });
    fireEvent.change(within(box).getByLabelText('How many codes'), { target: { value: '2' } });
    fireEvent.change(within(box).getByLabelText('Note (only you see it)'), { target: { value: ' Gyms in Pune ' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Make codes' }));
    expect(await within(box).findByText('MNPQR-STUVW', {}, SLOW)).toBeTruthy();
    expect(within(box).getByText(`Each gives one new business 60 free days, and can be used until ${dateWords(until)}.`)).toBeTruthy();
    const [[sent]] = adminService.makeTrialCodes.mock.calls;
    expect(sent).toEqual({ pressId: sent.pressId, days: 60, count: 2, note: 'Gyms in Pune', lastDay: addDays(todayIn(zone), 30), zone });
    // The form is not there to press again until the codes are done with.
    expect(within(box).queryByRole('button', { name: /^Make/ })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Done' }));
    expect(within(box).queryByText('MNPQR-STUVW')).toBeNull();
    expect(within(box).getByRole('button', { name: 'Make codes' })).toBeTruthy();
  });

  it('a press whose answer was lost is sent again as the same press; after any answer, the next is a new one', async () => {
    vi.mocked(adminService.makeTrialCodes)
      .mockRejectedValueOnce(lost())
      .mockRejectedValueOnce(refused('codes_already_made', 'Those codes were made already.'))
      .mockResolvedValueOnce({ codes: ['ABCDE-FGHJK'], usableUntil: until });
    render(<AdminCodes onShut={onShut} />);
    const box = screen.getByRole('region', { name: 'A longer first free trial' });
    const press = () => fireEvent.click(within(box).getByRole('button', { name: 'Make code' }));
    press();
    await within(box).findByRole('alert', {}, SLOW);
    press();
    expect(await within(box).findByText('Those codes were made already.', {}, SLOW)).toBeTruthy();
    press();
    await within(box).findByText('ABCDE-FGHJK', {}, SLOW);
    const ids = adminService.makeTrialCodes.mock.calls.map(([body]) => body.pressId);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("a second free trial for one owner: by their email, saying who it is for and whether they have an account", async () => {
    vi.mocked(adminService.makeSecondTrialCode).mockResolvedValue({ code: 'ABCDE-FGHJK', usableUntil: until, hasAccount: false });
    render(<AdminCodes onShut={onShut} />);
    const box = screen.getByRole('region', { name: 'A second free trial for one owner' });
    fireEvent.change(within(box).getByLabelText("Owner's email"), { target: { value: 'raj' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Make code' }));
    expect(within(box).getByRole('alert').textContent).toBe("Type the owner's whole email address.");
    expect(adminService.makeSecondTrialCode).not.toHaveBeenCalled();
    fireEvent.change(within(box).getByLabelText("Owner's email"), { target: { value: ' raj@example.com ' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Make code' }));
    await within(box).findByText('ABCDE-FGHJK', {}, SLOW);
    expect(within(box).getByText(`It works once, for raj@example.com only, until ${dateWords(until)}. Nobody has an account with this email yet: the code works once they sign in with it.`)).toBeTruthy();
    expect(adminService.makeSecondTrialCode.mock.calls[0][0]).toMatchObject({ email: 'raj@example.com', note: '' });
  });

  it('the list says where each code stands; only an unused one can be cancelled, after a question', async () => {
    vi.mocked(adminService.trialCodes).mockResolvedValue({
      codes: [
        code(),
        code({ id: 'c2', firstLetters: 'MNP', days: null, note: '', state: 'used', used: { business: 'Iron Temple', at: '2026-12-29T10:00:00.000Z' } }),
        code({ id: 'c3', firstLetters: null, days: null, note: '', state: 'too_late' }),
        code({ id: 'c4', firstLetters: 'XYZ', state: 'cancelled' }),
      ],
      next: null,
    });
    vi.mocked(adminService.cancelTrialCode).mockResolvedValue(code({ state: 'cancelled' }));
    render(<AdminCodes onShut={onShut} />);
    const table = await screen.findByRole('table', {}, SLOW);
    const texts = () => within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
    expect(texts()).toEqual([
      ['ABC…', 'First free trial, 60 days', 'Gyms in Pune', '29 Dec 2026', `Not used, works until ${dateWords(until)}`, 'Cancel'],
      ['MNP…', 'Second free trial, 15 days', '', '29 Dec 2026', 'Used by Iron Temple, 29 Dec 2026', ''],
      ['Not kept', 'Second free trial, 15 days', '', '29 Dec 2026', `Not used in time, stopped ${dateWords(until)}`, ''],
      ['XYZ…', 'First free trial, 60 days', 'Gyms in Pune', '29 Dec 2026', 'Cancelled', ''],
    ]);
    fireEvent.click(within(table).getByRole('button', { name: 'Cancel ABC…' }));
    const ask = within(table).getByRole('group', { name: 'Cancel ABC…?' });
    expect(adminService.cancelTrialCode).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel this code' }));
    await waitFor(() => expect(texts()[0]?.[4]).toBe('Cancelled'), SLOW);
    expect(adminService.cancelTrialCode.mock.calls).toEqual([['c1']]);
  });
});
