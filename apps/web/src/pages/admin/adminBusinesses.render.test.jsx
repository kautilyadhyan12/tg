// Businesses and the free trial codes on the admin page (ROADMAP Stage 2 item 14d), drawn. What the server lets through is
// `apps/api/test/admin.businesses.test.ts`; here, that a press names the business it was made under, says what it will do
// before it is saved, and is safe to press again after a lost answer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../api/adminApi', () => ({
  adminService: {
    businesses: vi.fn(),
    businessesSummary: vi.fn(),
    setTrialDay: vi.fn(),
    trialCodes: vi.fn(),
    makeTrialCodes: vi.fn(),
    makeSecondTrialCode: vi.fn(),
    cancelTrialCode: vi.fn(),
    looks: vi.fn(),
  },
  isDoorShut: (err) => err?.response?.status === 403 && err?.response?.data?.error === 'admin_locked',
}));
const { adminService } = await import('../../api/adminApi');
const AdminBusinesses = (await import('./AdminBusinesses')).default;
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
  owners: ['Maya Rao'],
  ownersEmailed: 1,
  closure: null,
  give: 'days',
  today: TODAY,
  ...over,
});
const asana = business('Asana Studio');
const iron = business('Iron Temple', { members: 1180, plan: { kind: 'paying', state: 'renews', on: '2027-02-01' }, give: null });
const fit = business('Fit Hub', { plan: { kind: 'ended', on: '2026-11-19', paid: 'never' }, give: 'again', ownerName: null, ownerEmail: null });
/** Businesses as the server groups them: each owner once, with their own. */
const owned = (...groups) => ({
  owners: groups.map(({ id = 'o1', name = 'Maya Rao', email = 'maya@example.com', joinedAt = '2026-11-03T09:00:00.000Z', blocked = false, businesses, total = businesses.length }) => ({ id, name, email, joinedAt, blocked, total, businesses })),
  next: null,
});
/** Presses an owner in the list, and answers with what the page then shows of them. */
const owner = (name) => screen.findByRole('button', { name: new RegExp(`^${name}, `) }, SLOW);
const pick = async (name) => {
  fireEvent.click(await owner(name));
  return screen.getByRole('region', { name: `Businesses: ${name}` });
};
/** A business's box, as its words and its buttons. */
const boxOf = (name) => {
  const box = screen.getByRole('article', { name });
  return [...within(box).getAllByRole('term').map((t) => `${t.textContent}: ${t.nextElementSibling.textContent}`), ...within(box).getAllByRole('button').map((b) => `[${b.textContent}]`)];
};
const gone = { id: 'o2', name: null, email: null, joinedAt: null };
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const refused = (error, message) => Object.assign(new Error(message), { response: { status: 409, data: { error, message } } });
const onShut = vi.fn();

beforeEach(() => {
  vi.mocked(adminService.businesses).mockResolvedValue(owned({ businesses: [asana, iron] }, { ...gone, businesses: [fit] }));
  vi.mocked(adminService.businessesSummary).mockResolvedValue({ everyone: 3, trial: 1, paying: 1, test: 0, ended: 1, none: 0, closed: 0, codesUnused: 3 });
  vi.mocked(adminService.trialCodes).mockResolvedValue({ codes: [], next: null });
  vi.mocked(adminService.looks).mockResolvedValue({ looks: [], total: 0 });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Businesses', () => {
  it('each owner once, with how many they own; one is open at a time, with a box for each of their businesses and nobody else\'s; only one on a free trial, or whose trial ended unpaid, has a button for it, and each can be closed', async () => {
    render(<AdminBusinesses onShut={onShut} />);
    await screen.findByText('Asana Studio', {}, SLOW);
    expect(within(screen.getByRole('list', { name: 'Owners' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['MRMaya Rao2 businessesmaya@example.com', '–Account deleted1 business']);
    expect((await owner('Maya Rao')).getAttribute('aria-label')).toBe('Maya Rao, maya@example.com, 2 businesses');
    // Nobody pressed yet: the first owner is open.
    const maya = screen.getByRole('region', { name: 'Businesses: Maya Rao' });
    for (const words of ['maya@example.com', 'Joined 3 Nov 2026', '2 businesses']) expect(within(maya).getByText(words)).toBeTruthy();
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Asana Studio', 'Iron Temple']);
    expect(boxOf('Asana Studio')).toEqual(['Members: 42', 'Signed up: 28 Dec 2026', 'Last day: 12 Jan 2027', '[Add days]', '[Close]']);
    expect(boxOf('Iron Temple')).toEqual(['Members: 1,180', 'Signed up: 28 Dec 2026', 'Next payment: 1 Feb 2027', '[Close]']);
    expect(within(screen.getByRole('article', { name: 'Iron Temple' })).getByText('Paying')).toBeTruthy();
    await pick('Account deleted');
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Fit Hub']);
    expect(boxOf('Fit Hub')).toEqual(['Members: 42', 'Signed up: 28 Dec 2026', 'Ended on: 19 Nov 2026', 'Payments: Never paid', '[Start trial again]', '[Close]']);
    const filters = within(screen.getByRole('group', { name: 'Show businesses by plan' })).getAllByRole('button').map((b) => b.textContent);
    // Test mode and Closed are offered once there is one.
    expect(filters).toEqual(['All3', 'Free trial1', 'Paying1', 'Ended1', 'Not started0']);
    vi.mocked(adminService.businesses).mockResolvedValue(owned());
    fireEvent.click(screen.getByRole('button', { name: /^Not started/ }));
    expect(await screen.findByText('Every business has started its free trial or a plan.', {}, SLOW)).toBeTruthy();
    expect(adminService.businesses).toHaveBeenLastCalledWith({ search: '', plan: 'none' });
  });

  it('a box half filled goes with its owner when another is pressed; All owners goes back to the list, and a filter without that owner opens the first', async () => {
    const { container } = render(<AdminBusinesses onShut={onShut} />);
    const page = () => container.querySelector('.c-own').dataset.picked;
    fireEvent.click(await screen.findByRole('button', { name: 'Close Asana Studio' }, SLOW));
    expect(page()).toBe('false');
    await pick('Account deleted');
    expect(page()).toBe('true');
    expect(screen.queryByRole('region', { name: 'Close Asana Studio' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All owners' }));
    expect(page()).toBe('false');
    expect(screen.queryByRole('region', { name: 'Close Asana Studio' })).toBeNull();
    await pick('Account deleted');
    vi.mocked(adminService.businesses).mockResolvedValue(owned({ businesses: [iron], total: 2 }));
    fireEvent.click(screen.getByRole('button', { name: /^Paying\d/ }));
    expect(await screen.findByRole('region', { name: 'Businesses: Maya Rao' }, SLOW)).toBeTruthy();
    expect(page()).toBe('false');
    expect((await owner('Maya Rao')).textContent).toBe('MRMaya Rao1 of 2maya@example.com');
  });

  it('an owner with some left out says how many, and Show all brings every one of theirs, that owner\'s alone; one that cannot be read says so', async () => {
    const zen = business('Zen Loft', { give: null, plan: { kind: 'none' } });
    vi.mocked(adminService.businesses).mockResolvedValue(owned({ businesses: [asana], total: 2 }, { id: 'o3', name: 'Leo Singh', email: 'leo@example.com', blocked: true, businesses: [zen] }));
    render(<AdminBusinesses onShut={onShut} />);
    expect(await screen.findByText('1 of 2 businesses shown', {}, SLOW)).toBeTruthy();
    expect(screen.getByText('Blocked')).toBeTruthy();
    await pick('Leo Singh');
    expect(screen.queryByRole('button', { name: "Show all of Leo Singh's businesses" })).toBeNull();
    await pick('Maya Rao');
    const all = screen.getByRole('button', { name: "Show all of Maya Rao's businesses" });
    vi.mocked(adminService.businesses).mockRejectedValueOnce(lost());
    fireEvent.click(all);
    expect(await screen.findByRole('alert', {}, SLOW)).toBeTruthy();
    vi.mocked(adminService.businesses).mockResolvedValueOnce(owned({ businesses: [asana, iron] }));
    fireEvent.click(all);
    expect(await screen.findByText('Iron Temple', {}, SLOW)).toBeTruthy();
    expect(adminService.businesses).toHaveBeenLastCalledWith({ owner: 'o1' });
    expect(within(screen.getByRole('region', { name: 'Businesses: Maya Rao' })).getByText('2 businesses')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(await pick('Leo Singh')).getByText('Zen Loft')).toBeTruthy();
  });

  it('Show all answered after a filter was pressed is dropped: the filter shows only its own', async () => {
    let answer;
    const slow = new Promise((resolve) => {
      answer = resolve;
    });
    vi.mocked(adminService.businesses).mockImplementation(({ owner }) => (owner ? slow : Promise.resolve(owned({ businesses: [asana], total: 2 }))));
    render(<AdminBusinesses onShut={onShut} />);
    fireEvent.click(await screen.findByRole('button', { name: "Show all of Maya Rao's businesses" }, SLOW));
    expect(screen.getByRole('button', { name: "Show all of Maya Rao's businesses" }).textContent).toBe('Loading…');
    fireEvent.click(screen.getByRole('button', { name: /^Free trial\d/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: "Show all of Maya Rao's businesses" }).textContent).toBe('Show all'), SLOW);
    await act(async () => answer(owned({ businesses: [asana, iron] })));
    expect(screen.queryByText('Iron Temple')).toBeNull();
    expect(screen.getByText('1 of 2 businesses shown')).toBeTruthy();
  });

  it('Add days: the box opens under that business, says what the day will do, saves it for that business alone, and says so there', async () => {
    vi.mocked(adminService.setTrialDay).mockResolvedValue({ ...asana, plan: { kind: 'trial', lastDay: '2027-01-27' } });
    render(<AdminBusinesses onShut={onShut} />);
    const button = await screen.findByRole('button', { name: "Add days to Asana Studio's free trial" }, SLOW);
    fireEvent.click(button);
    const box = screen.getByRole('region', { name: "Asana Studio's free trial" });
    expect(button.closest('article').contains(box)).toBe(true);
    expect(within(box).getByText('Last day now: 12 Jan 2027.')).toBeTruthy();
    const save = within(box).getByRole('button', { name: 'Save last day' });
    expect(save.disabled).toBe(true);
    fireEvent.click(within(box).getByRole('button', { name: '15 more days' }));
    expect(within(box).getByText('It will end on 27 Jan 2027, 15 days later than now.')).toBeTruthy();
    fireEvent.click(save);
    expect(await screen.findByText("Saved. Asana Studio's free trial now ends on 27 Jan 2027.", {}, SLOW)).toBeTruthy();
    expect(adminService.setTrialDay.mock.calls).toEqual([['id-Asana Studio', { lastDay: '2027-01-27', seen: '2027-01-12' }]]);
    expect(screen.queryByRole('region', { name: "Asana Studio's free trial" })).toBeNull();
    expect(boxOf('Asana Studio')).toContain('Last day: 27 Jan 2027');
  });

  it('Start trial again: from the business\'s own today, with what its members get; a refusal stays in the box, in the server\'s words', async () => {
    vi.mocked(adminService.setTrialDay).mockRejectedValueOnce(refused('trial_changed', 'This changed. Nothing was changed.')).mockResolvedValueOnce({ ...fit, plan: { kind: 'trial', lastDay: '2027-01-28' }, give: 'days' });
    render(<AdminBusinesses onShut={onShut} />);
    await pick('Account deleted');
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

describe('Free trial codes, at the top of Businesses', () => {
  const zone = myZone();
  const until = '2027-01-28T18:29:59.000Z';
  const code = (over = {}) => ({ id: 'c1', code: 'ABCDE-FGHJK', firstLetters: 'ABC', days: 60, note: 'Gyms in Pune', madeAt: '2026-12-29T09:00:00.000Z', usableUntil: until, state: 'unused', used: null, ...over });
  /** The page, with the codes opened from their line. */
  const opened = async () => {
    render(<AdminBusinesses onShut={onShut} />);
    const line = await screen.findByRole('button', { name: /^Free trial codes3 not used yet/ }, SLOW);
    expect(screen.queryByLabelText('Days of free trial')).toBeNull();
    fireEvent.click(line);
    return screen.getByRole('region', { name: 'Free trial codes' });
  };

  it('one line says how many are not used, and opens them in place, above the businesses', async () => {
    const box = await opened();
    expect(box.compareDocumentPosition(screen.getByText('Asana Studio')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(box).getByText("You haven't made any codes yet.")).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: /^Free trial codes/ }));
    expect(within(box).queryByLabelText('Days of free trial')).toBeNull();
  });

  it('makes codes for a new business: the numbers typed; the codes said where they were made, and in the list; a slip is said and not sent', async () => {
    vi.mocked(adminService.makeTrialCodes).mockResolvedValue({ codes: ['ABCDE-FGHJK', 'MNPQR-STUVW'], usableUntil: until });
    const box = await opened();
    const daysField = within(box).getByLabelText('Days of free trial');
    for (const wrong of ['15', '366', '', 'ten']) {
      fireEvent.change(daysField, { target: { value: wrong } });
      expect(within(box).getByText('Type a number from 16 to 365.')).toBeTruthy();
      expect(within(box).getByRole('button', { name: 'Make code' }).disabled).toBe(true);
    }
    fireEvent.change(daysField, { target: { value: '60' } });
    fireEvent.change(within(box).getByLabelText('How many codes'), { target: { value: '2' } });
    fireEvent.change(within(box).getByLabelText('Note (only you see it)'), { target: { value: ' Gyms in Pune ' } });
    vi.mocked(adminService.trialCodes).mockResolvedValue({ codes: [code(), code({ id: 'c2', code: 'MNPQR-STUVW', firstLetters: 'MNP' })], next: null });
    fireEvent.click(within(box).getByRole('button', { name: 'Make codes' }));
    expect(await within(box).findByText(`Each gives one new business 60 free days, and works until ${dateWords(until)}. They stay in your list below until used.`, {}, SLOW)).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'Copy all' })).toBeTruthy();
    const list = await within(box).findByRole('group', { name: 'Codes you made' }, SLOW);
    expect(await within(list).findByRole('button', { name: 'Copy MNPQR-STUVW' }, SLOW)).toBeTruthy();
    const [[sent]] = adminService.makeTrialCodes.mock.calls;
    expect(sent).toEqual({ pressId: sent.pressId, days: 60, count: 2, note: 'Gyms in Pune', lastDay: addDays(todayIn(zone), 30), zone });
  });

  it('a press whose answer was lost is sent again as the same press; after any answer, the next is a new one', async () => {
    vi.mocked(adminService.makeTrialCodes)
      .mockRejectedValueOnce(lost())
      .mockRejectedValueOnce(refused('codes_already_made', 'Those codes were made already.'))
      .mockResolvedValueOnce({ codes: ['ABCDE-FGHJK'], usableUntil: until });
    const box = await opened();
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

  it('a press whose answer was lost, and then something else asked: a press of its own, for either kind of code', async () => {
    vi.mocked(adminService.makeTrialCodes).mockRejectedValue(lost());
    vi.mocked(adminService.makeSecondTrialCode).mockRejectedValue(lost());
    const box = await opened();
    const press = async () => {
      fireEvent.click(within(box).getByRole('button', { name: /^Make code/ }));
      await within(box).findByRole('alert', {}, SLOW);
    };
    await press();
    for (const [label, value] of [['Days of free trial', '60'], ['How many codes', '3'], ['Note (only you see it)', 'Pune']]) {
      fireEvent.change(within(box).getByLabelText(label), { target: { value } });
      await press();
    }
    const ids = adminService.makeTrialCodes.mock.calls.map(([body]) => body.pressId);
    expect(new Set(ids).size).toBe(4);
    fireEvent.click(within(box).getByRole('button', { name: 'An owner who had a free trial' }));
    for (const email of ['asha@example.com', 'ben@example.com', 'ben@example.com']) {
      fireEvent.change(within(box).getByLabelText("Owner's email"), { target: { value: email } });
      await press();
    }
    const [asha, ben, benAgain] = adminService.makeSecondTrialCode.mock.calls.map(([body]) => body);
    expect(ben.pressId).not.toBe(asha.pressId);
    expect(benAgain).toEqual(ben);
  });

  it('a second free trial for one owner: by their email, saying who it is for and whether they have an account', async () => {
    vi.mocked(adminService.makeSecondTrialCode).mockResolvedValue({ code: 'ABCDE-FGHJK', usableUntil: until, hasAccount: false });
    const box = await opened();
    fireEvent.click(within(box).getByRole('button', { name: 'An owner who had a free trial' }));
    fireEvent.change(within(box).getByLabelText("Owner's email"), { target: { value: 'raj' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Make code' }));
    expect(within(box).getByRole('alert').textContent).toBe("Type the owner's whole email address.");
    expect(adminService.makeSecondTrialCode).not.toHaveBeenCalled();
    fireEvent.change(within(box).getByLabelText("Owner's email"), { target: { value: ' raj@example.com ' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Make code' }));
    await within(box).findByText('ABCDE-FGHJK', {}, SLOW);
    expect(
      within(box).getByText(
        `It gives 15 days free and works once, for raj@example.com only, until ${dateWords(until)}. Nobody has a confirmed account with this email yet: the code works once they sign in with it. It stays in your list below until used.`,
      ),
    ).toBeTruthy();
    expect(adminService.makeSecondTrialCode.mock.calls[0][0]).toMatchObject({ email: 'raj@example.com', note: '' });
  });

  it("under a business whose trial ended: a code for its own owner, nothing to type; none where the owner's account is gone", async () => {
    const zen = business('Zen Yoga', { plan: { kind: 'ended', on: '2026-11-19', paid: 'never' }, give: 'again', ownerEmail: 'omar@example.com' });
    vi.mocked(adminService.businesses).mockResolvedValue(owned({ businesses: [zen] }, { ...gone, businesses: [fit] }));
    vi.mocked(adminService.makeSecondTrialCode).mockResolvedValue({ code: 'ABCDE-FGHJK', usableUntil: until, hasAccount: true });
    render(<AdminBusinesses onShut={onShut} />);
    fireEvent.click(await screen.findByRole('button', { name: "Start Zen Yoga's free trial again" }, SLOW));
    const box = screen.getByRole('region', { name: "Start Zen Yoga's free trial again" });
    vi.mocked(adminService.trialCodes).mockClear();
    fireEvent.click(within(box).getByRole('button', { name: 'Make a code for this owner' }));
    expect(await within(box).findByText('ABCDE-FGHJK', {}, SLOW)).toBeTruthy();
    expect(within(box).getByText(`It gives 15 days free and works once, for omar@example.com only, until ${dateWords(until)}. It stays in Free trial codes, at the top of this page, until used.`)).toBeTruthy();
    expect(adminService.makeSecondTrialCode.mock.calls[0][0]).toMatchObject({ email: 'omar@example.com', note: 'Zen Yoga' });
    expect(adminService.setTrialDay).not.toHaveBeenCalled();
    // The list at the top is read again, so the code is there.
    await waitFor(() => expect(adminService.trialCodes).toHaveBeenCalledTimes(1), SLOW);
    await pick('Account deleted');
    fireEvent.click(screen.getByRole('button', { name: "Start Fit Hub's free trial again" }));
    expect(screen.getByRole('region', { name: "Start Fit Hub's free trial again" })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make a code for this owner' })).toBeNull();
  });

  it('the list: an unused code in full, to copy whenever he comes back; the rest by their first letters; only an unused one can be cancelled, after a question', async () => {
    vi.mocked(adminService.trialCodes).mockResolvedValue({
      codes: [
        code(),
        code({ id: 'c2', code: null, firstLetters: 'MNP', days: null, note: '', state: 'used', used: { business: 'Iron Temple', at: '2026-12-29T10:00:00.000Z' } }),
        code({ id: 'c3', code: null, firstLetters: null, days: null, note: '', state: 'too_late' }),
        code({ id: 'c4', code: null, firstLetters: 'XYZ', state: 'cancelled' }),
        // One made by the old command, which kept none of it: still cancelled from here, and nothing to copy.
        code({ id: 'c5', code: null, firstLetters: null }),
        // One from before the server's secret changed.
        code({ id: 'c6', code: null, firstLetters: null, state: 'lost' }),
      ],
      next: null,
    });
    vi.mocked(adminService.cancelTrialCode).mockResolvedValue(code({ code: null, state: 'cancelled' }));
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    const box = await opened();
    const list = await within(box).findByRole('group', { name: 'Codes you made' }, SLOW);
    const texts = () => within(list).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
    expect(texts()).toEqual([
      ['ABCDE-FGHJK', 'First free trial, 60 days', 'Gyms in Pune', '29 Dec 2026', `Not used, works until ${dateWords(until)}`, 'CopyCancel'],
      ['MNP…', 'Second free trial, 15 days', '', '29 Dec 2026', 'Used by Iron Temple, 29 Dec 2026', ''],
      ['Not kept', 'Second free trial, 15 days', '', '29 Dec 2026', `Not used in time, stopped ${dateWords(until)}`, ''],
      ['XYZ…', 'First free trial, 60 days', 'Gyms in Pune', '29 Dec 2026', 'Cancelled', ''],
      ['Not kept', 'First free trial, 60 days', 'Gyms in Pune', '29 Dec 2026', `Not used, works until ${dateWords(until)}`, 'Cancel'],
      ['Not kept', 'First free trial, 60 days', 'Gyms in Pune', '29 Dec 2026', 'No longer works. Make a new one.', ''],
    ]);
    fireEvent.click(within(list).getByRole('button', { name: 'Copy ABCDE-FGHJK' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ABCDE-FGHJK'));
    vi.unstubAllGlobals();
    fireEvent.click(within(list).getByRole('button', { name: 'Cancel ABCDE-FGHJK' }));
    const ask = within(list).getByRole('group', { name: 'Cancel ABCDE-FGHJK?' });
    expect(adminService.cancelTrialCode).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel this code' }));
    await waitFor(() => expect(adminService.cancelTrialCode.mock.calls).toEqual([['c1']]), SLOW);
  });
});
