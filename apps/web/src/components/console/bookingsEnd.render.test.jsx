// THE BOX THAT ASKS BEFORE BOOKINGS END, AND SETTINGS' CLASS BOOKINGS, AT THE SCREEN
// (ROADMAP 17c-ii-a). Only the network is mocked.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { pickLine } from '../../test-pickers';

const api = {
  getEndingBookings: vi.fn(),
  getBookingSettings: vi.fn(),
  updateBookingSettings: vi.fn(),
};
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: api };
});

const BookingsEndBox = (await import('./BookingsEndBox')).default;
const BookingSettingsPanel = (await import('./BookingSettingsPanel')).default;
const { SettingsSectionContext } = await import('./settingsSectionState');

const bid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const person = (n, over = {}) => ({
  id: bid(n),
  name: `Person ${String(n)}`,
  initials: 'P',
  waiting: false,
  className: 'Yoga',
  localDate: '2026-10-12',
  localStartMinute: 1080,
  ...over,
});
const page = (from, to, next) => ({
  data: { classes: 2, booked: 150, waiting: 4, mark: 'f'.repeat(64), people: Array.from({ length: to - from + 1 }, (_, i) => person(from + i)), next },
});

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe('the box that asks before bookings end', () => {
  const ENDING = { classes: 2, booked: 150, waiting: 4, mark: 'f'.repeat(64), people: [person(1), person(2), person(3, { waiting: true })] };
  const draw = (over = {}) => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <BookingsEndBox
        gymId="g1"
        ending={ENDING}
        scope={{ by: 'slot', id: 's1', from: '2026-10-12' }}
        kind="move"
        clockFormat="24h"
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...over}
      />,
    );
    return { onConfirm, onCancel };
  };

  it('names who changes, what happens to them, who does not change, and that nobody is told', () => {
    draw();
    // Two classes: the numbers are bookings, never called people.
    expect(screen.getByText('154 bookings will end, 4 of them waitlist places, across 2 classes')).toBeTruthy();
    expect(screen.queryByText(/people are booked/)).toBeNull();
    expect(screen.getByText(/somebody booked on several of these classes is there once for each/)).toBeTruthy();
    const names = within(screen.getByTestId('ending-people'));
    expect(names.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Person 1Yoga · Mon 12 Oct · 18:00',
      'Person 2Yoga · Mon 12 Oct · 18:00',
      'Person 3Yoga · Mon 12 Oct · 18:00 · On the waitlist',
    ]);
    expect(screen.getByText(/^and 151 more/)).toBeTruthy();
    expect(screen.getByText("Bookings for classes before Mon 12 Oct don't change.")).toBeTruthy();
    expect(screen.getByText("The app doesn't tell them yet. Let them know yourself.")).toBeTruthy();
    expect(api.getEndingBookings).not.toHaveBeenCalled();
  });

  it('nothing happens until its own button is pressed, and Keep it only closes', () => {
    const { onConfirm, onCancel } = draw({ kind: 'cancel', scope: { by: 'session', id: 'x1' } });
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel class and end 154 bookings' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('View all reads the whole list a hundred at a time, for the same classes, until there is no more', async () => {
    api.getEndingBookings.mockResolvedValueOnce(page(1, 100, bid(100))).mockResolvedValueOnce(page(101, 154, null));
    draw();
    fireEvent.click(screen.getByRole('button', { name: 'View all' }));
    await waitFor(() => expect(within(screen.getByTestId('ending-people')).getAllByRole('listitem')).toHaveLength(100));
    expect(api.getEndingBookings).toHaveBeenCalledWith('g1', { by: 'slot', id: 's1', from: '2026-10-12', after: undefined });
    expect(screen.getByText(/^and 54 more/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(within(screen.getByTestId('ending-people')).getAllByRole('listitem')).toHaveLength(154));
    expect(api.getEndingBookings).toHaveBeenLastCalledWith('g1', { by: 'slot', id: 's1', from: '2026-10-12', after: bid(100) });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(screen.queryByText(/more/)).toBeNull();
  });

  it('one class reads as people, since each has one booking in it', () => {
    draw({ kind: 'cancel', scope: { by: 'session', id: 'x1' }, ending: { ...ENDING, classes: 1, booked: 6, waiting: 2 } });
    expect(screen.getByText('6 people are booked and 2 are on the waitlist')).toBeTruthy();
    expect(screen.getByText('Their bookings end. A booking that used a class from a pack puts the class back on the pack.')).toBeTruthy();
  });

  it('when the server asks again with a new number, the whole list read for the old one is dropped', async () => {
    api.getEndingBookings.mockResolvedValueOnce(page(1, 100, bid(100)));
    const props = { gymId: 'g1', scope: { by: 'slot', id: 's1', from: '2026-10-12' }, kind: 'move', clockFormat: '24h', onConfirm: vi.fn(), onCancel: vi.fn() };
    const { rerender } = render(<BookingsEndBox {...props} ending={ENDING} />);
    fireEvent.click(screen.getByRole('button', { name: 'View all' }));
    await waitFor(() => expect(within(screen.getByTestId('ending-people')).getAllByRole('listitem')).toHaveLength(100));
    rerender(<BookingsEndBox {...props} ending={{ ...ENDING, booked: 151, people: [person(7), person(8), person(9)] }} />);
    expect(within(screen.getByTestId('ending-people')).getAllByRole('listitem').map((li) => li.textContent?.slice(0, 8))).toEqual(['Person 7', 'Person 8', 'Person 9']);
    expect(screen.getByText(/^and 152 more/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'View all' })).toBeTruthy();
  });

  it('says so when the list cannot be read, and keeps the first names', async () => {
    api.getEndingBookings.mockRejectedValue({ response: { status: 500, data: {} } });
    draw();
    fireEvent.click(screen.getByRole('button', { name: 'View all' }));
    expect(await screen.findByText("We couldn't load the list.")).toBeTruthy();
    expect(within(screen.getByTestId('ending-people')).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('Settings → Booking rules', () => {
  const ORG = { id: 'g1', orgType: 'gym' };
  const START = { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 1440, waitlistMax: 20 };
  // Personal training's own two (17e-vi), set apart from the classes'.
  const PT = { opensDays: 3, freeCancelMinutes: 1440 };
  const PT_OPENS = 'Days before a personal training session that booking opens';
  const PT_FREE = 'How long before a personal training session cancelling is free';
  const PT_FREE_UNIT = 'Free cancelling for personal training, in';
  const open = async (props = {}) => {
    render(<BookingSettingsPanel org={ORG} readOnly={false} {...props} />);
    await screen.findByLabelText('Days before a class that booking opens');
  };

  beforeEach(() => {
    api.getBookingSettings.mockResolvedValue({ data: { settings: START, pt: PT } });
  });

  it('plus never makes the biggest number a small one', async () => {
    await open();
    const label = 'Days before a class that booking opens';
    const days = screen.getByLabelText(label);
    for (const [typed, then] of [['99999', '99999'], ['41', '42']]) {
      fireEvent.change(days, { target: { value: typed } });
      fireEvent.click(screen.getByRole('button', { name: `${label}: one more` }));
      expect(days.value).toBe(then);
    }
  });

  // THE WORST THING (V11-d's plan): a rule or a fee on screen is not the one saved (it reads "no
  // late cancel fee" while members are charged, or Let them book while they are stopped), or Save
  // sends a rule nobody changed.
  it('every rule, fee and the overdue choice reads what the server holds, and Save sends only what was changed', async () => {
    const fees = { lateCancelMinor: 1250, noShowMinor: 0, currency: 'USD', canChange: true, onBills: true };
    const ptFees = { lateCancelMinor: 0, noShowMinor: 2000 };
    const overdue = { rule: 'stop', afterDays: 3, stopped: { count: 1, people: [{ entryId: bid(300), name: 'Ben Okafor' }] } };
    const held = { settings: { opensDays: 9, freeCancelMinutes: 45, handoverMinutes: 180, waitlistMax: 0 }, pt: { opensDays: 1, freeCancelMinutes: 2880 }, fees, ptFees, overdue };
    api.getBookingSettings.mockResolvedValue({ data: held });
    api.updateBookingSettings.mockResolvedValue({ data: { ...held, ptFees: { ...ptFees, lateCancelMinor: 300 } } });
    const report = vi.fn();
    render(
      <MemoryRouter>
        <SettingsSectionContext.Provider value={{ id: 'booking-rules', report, shown: true }}>
          <BookingSettingsPanel org={ORG} orgSlug="iron-house" privileges={['schedule.manage', 'billing.members']} readOnly={false} />
        </SettingsSectionContext.Provider>
      </MemoryRouter>,
    );
    await screen.findByLabelText('Days before a class that booking opens');
    const value = (label) => screen.getByLabelText(label).value;
    expect([value('Days before a class that booking opens'), value('How long before a class cancelling is free'), value('Free cancelling, in')]).toEqual(['9', '45', 'minutes']);
    expect([value('How long before a class a free place goes to the waitlist automatically'), value('The waitlist time, in'), value('How many people a waitlist holds')]).toEqual(['3', 'hours', '0']);
    expect([value(PT_OPENS), value(PT_FREE), value(PT_FREE_UNIT)]).toEqual(['1', '2', 'days']);
    expect([value('Late cancel fee'), value('No-show fee'), value('Late cancel fee for personal training'), value('No-show fee for personal training')]).toEqual(['12.50', '0', '0', '20.00']);
    expect(screen.getAllByText('$')).toHaveLength(4);
    // The overdue choice: ticked and lit only where the server says, and what it does to who owes.
    const stop = screen.getByRole('radio', { name: /^Stop new bookings until they pay/ });
    const letBook = screen.getByRole('radio', { name: 'Let them book' });
    expect([stop.checked, letBook.checked]).toEqual([true, false]);
    expect([stop.closest('label').className.includes('c-pickcard-on'), letBook.closest('label').className.includes('c-pickcard-on')]).toEqual([true, false]);
    expect(screen.getByText("They can't book classes or personal training in the app until they pay.")).toBeTruthy();
    // The side list's line, and nothing to save yet.
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('booking-rules', 'main', { line: 'Classes open 9 days before', attention: false, unsaved: false }));
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    expect(screen.queryByText("You have changes that aren't saved.")).toBeNull();

    fireEvent.change(screen.getByLabelText('Late cancel fee for personal training'), { target: { value: '3' } });
    expect(screen.getByText("You have changes that aren't saved.")).toBeTruthy();
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('booking-rules', 'main', { line: 'Classes open 9 days before', attention: false, unsaved: true }));
    expect(api.updateBookingSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(api.updateBookingSettings).toHaveBeenCalledTimes(1);
    expect(api.updateBookingSettings.mock.calls[0][1]).toEqual({
      ...held.settings,
      pt: held.pt,
      fees: { lateCancelMinor: 1250, noShowMinor: 0 },
      ptFees: { lateCancelMinor: 300, noShowMinor: 2000 },
      overdue: 'stop',
    });
    expect(value('Late cancel fee for personal training')).toBe('3.00');
  });

  it('Save stays at the foot of the window, and inside Settings a button to another page is a plain link', async () => {
    const fees = { lateCancelMinor: 0, noShowMinor: 0, currency: 'USD', canChange: true, onBills: false };
    api.getBookingSettings.mockResolvedValue({ data: { settings: START, pt: PT, fees, ptFees: { lateCancelMinor: 0, noShowMinor: 0 }, overdue: { rule: 'let_book', afterDays: 0, stopped: { count: 0, people: [] } } } });
    render(
      <MemoryRouter>
        <SettingsSectionContext.Provider value={{ id: 'booking-rules', report: vi.fn(), shown: true }}>
          <BookingSettingsPanel org={ORG} orgSlug="iron-house" privileges={['schedule.manage', 'billing.members', 'memberships.manage']} readOnly={false} />
        </SettingsSectionContext.Provider>
      </MemoryRouter>,
    );
    await screen.findByLabelText('Days before a class that booking opens');
    expect(screen.getByTestId('booking-settings-save').className).toContain('c-box-foot');
    fireEvent.change(screen.getByLabelText('How many people a waitlist holds'), { target: { value: '8' } });
    expect(within(screen.getByTestId('fees-need-membership')).getByRole('link', { name: 'Add a membership' }).getAttribute('href')).toBe('/console/iron-house/memberships');
    expect(within(screen.getByTestId('overdue-grace')).getByRole('link', { name: 'Change the grace period' }).getAttribute('href')).toBe('/console/iron-house/memberships#bills');
    expect(screen.queryByRole('button', { name: 'Add a membership' })).toBeNull();
  });

  it('shows the gym’s four settings and personal training’s two, summed up under the title, and Save waits for a change', async () => {
    render(<BookingSettingsPanel org={ORG} readOnly={false} />);
    expect(
      await screen.findByText('Booking and cancellation rules, waitlists, late cancel and no-show fees, and overdue payments.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Days before a class that booking opens').value).toBe('7');
    expect(screen.getByLabelText('How long before a class cancelling is free').value).toBe('2');
    expect(screen.getByLabelText('Free cancelling, in').value).toBe('hours');
    expect(screen.getByLabelText('How long before a class a free place goes to the waitlist automatically').value).toBe('1');
    expect(screen.getByLabelText('The waitlist time, in').value).toBe('days');
    expect(screen.getByLabelText('How many people a waitlist holds').value).toBe('20');
    // Each part has its heading, and personal training's boxes hold its own numbers.
    expect(screen.getByRole('group', { name: 'Classes' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Personal training' })).toBeTruthy();
    expect(screen.getByLabelText(PT_OPENS).value).toBe('3');
    expect(screen.getByLabelText(PT_FREE).value).toBe('1');
    expect(screen.getByLabelText(PT_FREE_UNIT).value).toBe('days');
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  it('personal training’s two are typed in their own boxes and saved as their own, the classes’ four as they were', async () => {
    const next = { opensDays: 14, freeCancelMinutes: 45 };
    api.updateBookingSettings.mockResolvedValue({ data: { settings: START, pt: next, movedIn: 0 } });
    await open();
    fireEvent.change(screen.getByLabelText(PT_OPENS), { target: { value: '14' } });
    fireEvent.change(screen.getByLabelText(PT_FREE), { target: { value: '45' } });
    pickLine(PT_FREE_UNIT, 'minutes');
    expect(api.updateBookingSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...START, pt: next }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect([screen.getByLabelText(PT_OPENS).value, screen.getByLabelText(PT_FREE).value, screen.getByLabelText(PT_FREE_UNIT).value]).toEqual(['14', '45', 'minutes']);
    expect(screen.getByLabelText('Days before a class that booking opens').value).toBe('7');
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  it('a personal training number outside its range is said as personal training’s, and cannot be saved', async () => {
    await open();
    fireEvent.change(screen.getByLabelText(PT_OPENS), { target: { value: '90' } });
    expect(screen.getByText('Personal training, when booking opens: pick 1 to 56 days.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    fireEvent.submit(screen.getByRole('button', { name: 'Save changes' }).closest('form'));
    expect(api.updateBookingSettings).not.toHaveBeenCalled();
  });

  it('nothing is saved until Save, which sends all four in minutes and shows what the server kept', async () => {
    const next = { opensDays: 14, freeCancelMinutes: 90, handoverMinutes: 180, waitlistMax: 5 };
    api.updateBookingSettings.mockResolvedValue({ data: { settings: next, pt: PT } });
    await open();
    fireEvent.change(screen.getByLabelText('Days before a class that booking opens'), { target: { value: '14' } });
    fireEvent.change(screen.getByLabelText('How long before a class cancelling is free'), { target: { value: '90' } });
    pickLine('Free cancelling, in', 'minutes');
    fireEvent.change(screen.getByLabelText('How long before a class a free place goes to the waitlist automatically'), { target: { value: '3' } });
    pickLine('The waitlist time, in', 'hours');
    fireEvent.change(screen.getByLabelText('How many people a waitlist holds'), { target: { value: '5' } });
    expect(api.updateBookingSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...next, pt: PT }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    // Said only while a shorter time is typed and not saved yet.
    expect(screen.queryByText(/Saving a shorter time books people/)).toBeNull();
    expect([screen.getByLabelText('How long before a class cancelling is free').value, screen.getByLabelText('Free cancelling, in').value, screen.getByLabelText('How many people a waitlist holds').value]).toEqual(['90', 'minutes', '5']);
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  it('a save that moved waiting people in says how many', async () => {
    api.updateBookingSettings.mockResolvedValue({ data: { settings: { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 60, waitlistMax: 20 }, pt: PT, movedIn: 4 } });
    await open();
    // 1 day to 1 hour: beside a 1 the units read "day", "hour".
    pickLine('The waitlist time, in', 'hour');
    // A shorter time typed says, before Save, what saving it does to people waiting.
    expect(screen.getByText('Saving a shorter time books people from the waitlist into places that are open now.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Saved. 4 people moved in from waitlists.')).toBeTruthy();
    expect(screen.queryByText(/Saving a shorter time books people/)).toBeNull();
    // Typing again takes the line away: it was about the last save.
    fireEvent.change(screen.getByLabelText('How many people a waitlist holds'), { target: { value: '8' } });
    expect(screen.queryByText(/^Saved\./)).toBeNull();
  });

  it('a number outside its range is said in words and cannot be saved', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Days before a class that booking opens'), { target: { value: '90' } });
    expect(screen.getByText('Classes, when booking opens: pick 1 to 56 days.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    fireEvent.submit(screen.getByRole('button', { name: 'Save changes' }).closest('form'));
    expect(api.updateBookingSettings).not.toHaveBeenCalled();
  });

  it('a refused save says so and keeps what was typed', async () => {
    api.updateBookingSettings.mockRejectedValue({ response: { status: 500, data: {} } });
    await open();
    fireEvent.change(screen.getByLabelText('How many people a waitlist holds'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText("We couldn't save your booking settings.")).toBeTruthy();
    expect(screen.getByLabelText('How many people a waitlist holds').value).toBe('8');
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it('a gym on no plan reads its settings and cannot change them', async () => {
    await open({ readOnly: true });
    expect(screen.getByLabelText('Days before a class that booking opens').disabled).toBe(true);
    expect(screen.getByLabelText('Free cancelling, in').disabled).toBe(true);
    expect([screen.getByLabelText(PT_OPENS).disabled, screen.getByLabelText(PT_FREE).disabled, screen.getByLabelText(PT_FREE_UNIT).disabled]).toEqual([true, true, true]);
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  it('settings that cannot be read are said so, never drawn as empty boxes', async () => {
    api.getBookingSettings.mockRejectedValue({ response: { status: 500, data: {} } });
    render(<BookingSettingsPanel org={ORG} readOnly={false} />);
    expect(await screen.findByText("We couldn't load your booking settings.")).toBeTruthy();
    expect(screen.queryByLabelText('Days before a class that booking opens')).toBeNull();
  });
});

describe('Settings → Booking rules: the class fees (18h-i)', () => {
  const ORG = { id: 'g1', orgType: 'gym' };
  const START = { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 1440, waitlistMax: 20 };
  const PT = { opensDays: 3, freeCancelMinutes: 1440 };
  const FEES = { lateCancelMinor: 500, noShowMinor: 0, currency: 'GBP', canChange: true, onBills: true };
  const open = async (fees) => {
    api.getBookingSettings.mockResolvedValue({ data: { settings: START, pt: PT, fees } });
    render(<BookingSettingsPanel org={ORG} readOnly={false} />);
    await screen.findByLabelText('Days before a class that booking opens');
  };

  it("shows each fee in the gym’s money, 0 for off, and Save sends them with the rules", async () => {
    api.updateBookingSettings.mockResolvedValue({ data: { settings: START, pt: PT, fees: { ...FEES, noShowMinor: 750 } } });
    await open(FEES);
    expect(screen.getByLabelText('Late cancel fee').value).toBe('5.00');
    expect(screen.getByLabelText('No-show fee').value).toBe('0');
    expect(screen.getAllByText(/Not charged to members on a class pack\./)).toHaveLength(2);
    // Each is charged once for each late cancel or no-show, never monthly (Kd, 2026-10-17).
    expect(screen.getByText('once, for each late cancel')).toBeTruthy();
    expect(screen.getByText('once, for each no-show')).toBeTruthy();
    expect(screen.getByText(/Marking them as Attended removes an unpaid fee\./)).toBeTruthy();
    expect(screen.getByText(/^Added to the member's bill once for each late cancel, and shown before they confirm\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('No-show fee'), { target: { value: '7.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...START, pt: PT, fees: { lateCancelMinor: 500, noShowMinor: 750 } }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(screen.getByLabelText('No-show fee').value).toBe('7.50');
  });

  it('a fee that is not an amount cannot be saved', async () => {
    await open(FEES);
    fireEvent.change(screen.getByLabelText('Late cancel fee'), { target: { value: '5.5.5' } });
    expect(screen.getByText('Type each fee as an amount, or 0 for no fee.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  it('staff who do not record payments read the fees, cannot change them, and their save leaves them be', async () => {
    api.updateBookingSettings.mockResolvedValue({ data: { settings: { ...START, waitlistMax: 8 }, pt: PT, fees: { ...FEES, canChange: false } } });
    await open({ ...FEES, canChange: false });
    expect(screen.getByLabelText('Late cancel fee').disabled).toBe(true);
    expect(screen.getByLabelText('No-show fee').disabled).toBe(true);
    expect(screen.getByTestId('fees-who').textContent).toBe("Only staff who record members' payments can change fees. Ask the owner.");
    fireEvent.change(screen.getByLabelText('How many people a waitlist holds'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...START, waitlistMax: 8, pt: PT }));
  });

  it('a gym that sells no memberships here is told a fee needs one, and who can add one', async () => {
    await open({ ...FEES, onBills: false });
    expect(screen.getByTestId('fees-need-membership').textContent).toBe(
      'A fee goes on the bills of the membership a member booked with, so fees start once you sell memberships here.The owner or a manager can add one on Memberships.',
    );
  });

  // 18s: a gym with no country it sells in has no money for a fee, so no boxes, and Save sends none.
  it('a gym with no money its members pay in shows no fee boxes, says why, and saves the rules without fees', async () => {
    api.updateBookingSettings.mockResolvedValue({ data: { settings: { ...START, waitlistMax: 8 }, pt: PT, fees: { ...FEES, currency: null } } });
    await open({ ...FEES, currency: null });
    expect(screen.queryByLabelText('Late cancel fee')).toBeNull();
    expect(screen.queryByLabelText('No-show fee')).toBeNull();
    expect(screen.getByTestId('fees-need-country').textContent).toBe(
      "Late cancel and no-show fees are in your country's currency, so they start once your country is set.The owner can set it in Gym details.",
    );
    fireEvent.change(screen.getByLabelText('How many people a waitlist holds'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...START, waitlistMax: 8, pt: PT }));
  });
});

describe("Settings → Booking rules: personal training's own fees (18h-ii)", () => {
  const ORG = { id: 'g1', orgType: 'gym' };
  const START = { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 1440, waitlistMax: 20 };
  const PT = { opensDays: 3, freeCancelMinutes: 1440 };
  const FEES = { lateCancelMinor: 500, noShowMinor: 0, currency: 'GBP', canChange: true, onBills: true };
  const PT_FEES = { lateCancelMinor: 1200, noShowMinor: 0 };
  const open = async (fees, ptFees = PT_FEES) => {
    api.getBookingSettings.mockResolvedValue({ data: { settings: START, pt: PT, fees, ptFees } });
    render(<BookingSettingsPanel org={ORG} readOnly={false} />);
    await screen.findByLabelText('Days before a class that booking opens');
  };

  it('shows the two under Personal training, apart from the classes’, and Save sends both sets', async () => {
    api.updateBookingSettings.mockResolvedValue({ data: { settings: START, pt: PT, fees: FEES, ptFees: { ...PT_FEES, noShowMinor: 1500 } } });
    await open(FEES);
    expect(screen.getByLabelText('Late cancel fee for personal training').value).toBe('12.00');
    expect(screen.getByLabelText('No-show fee for personal training').value).toBe('0');
    expect(screen.getByLabelText('Late cancel fee').value).toBe('5.00');
    expect(screen.getByText(/Not charged when staff return the session/)).toBeTruthy();
    expect(screen.getAllByText(/members on a personal training pack\./)).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('No-show fee for personal training'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...START, pt: PT, fees: { lateCancelMinor: 500, noShowMinor: 0 }, ptFees: { lateCancelMinor: 1200, noShowMinor: 1500 } }),
    );
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(screen.getByLabelText('No-show fee for personal training').value).toBe('15.00');
  });

  it('one that is not an amount cannot be saved; staff who do not record payments cannot change them and do not send them', async () => {
    await open(FEES);
    fireEvent.change(screen.getByLabelText('Late cancel fee for personal training'), { target: { value: '1..2' } });
    expect(screen.getByText('Type each fee as an amount, or 0 for no fee.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    cleanup();
    api.updateBookingSettings.mockResolvedValue({ data: { settings: { ...START, waitlistMax: 8 }, pt: PT, fees: { ...FEES, canChange: false }, ptFees: PT_FEES } });
    await open({ ...FEES, canChange: false });
    expect(screen.getByLabelText('Late cancel fee for personal training').disabled).toBe(true);
    expect(screen.getByTestId('pt-fees-who').textContent).toBe("Only staff who record members' payments can change fees. Ask the owner.");
    fireEvent.change(screen.getByLabelText('How many people a waitlist holds'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...START, waitlistMax: 8, pt: PT }));
  });
});

describe('Settings → Booking rules: no new bookings while a payment is overdue (17i)', () => {
  const ORG = { id: 'g1', orgType: 'gym' };
  const START = { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 1440, waitlistMax: 20 };
  const PT = { opensDays: 3, freeCancelMinutes: 1440 };
  const FEES = { lateCancelMinor: 0, noShowMinor: 0, currency: 'GBP', canChange: true, onBills: true };
  const NAMES = ['Ana Lopez', 'Ben Okafor', 'Chloe Martin', 'Dev Patel', 'Ella Rossi'];
  const STOPPED = { count: 5, people: NAMES.map((name, n) => ({ entryId: bid(100 + n), name })) };
  const open = async (data) => {
    api.getBookingSettings.mockResolvedValue({ data: { settings: START, pt: PT, fees: FEES, ptFees: { lateCancelMinor: 0, noShowMinor: 0 }, ...data } });
    render(<BookingSettingsPanel org={ORG} readOnly={false} />);
    await screen.findByLabelText('Days before a class that booking opens');
  };

  it('names who owes today, says what the choice does to them, and Save sends it', async () => {
    const saved = { rule: 'stop', afterDays: 3, stopped: STOPPED };
    api.updateBookingSettings.mockResolvedValue({ data: { settings: START, pt: PT, fees: FEES, ptFees: { lateCancelMinor: 0, noShowMinor: 0 }, overdue: saved } });
    await open({ overdue: { rule: 'let_book', afterDays: 3, stopped: STOPPED } });
    expect(screen.getByText('Overdue payments')).toBeTruthy();
    expect(screen.getByText(/A payment is overdue once it is more than 3 days late\./)).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Let them book' }).checked).toBe(true);
    expect(screen.getByText(/Existing bookings are kept/)).toBeTruthy();
    const box = screen.getByRole('group', { name: 'Who has an overdue payment today' });
    expect(within(box).getByText('Today 5 people on your list have an overdue payment:')).toBeTruthy();
    expect(within(box).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Ana Lopez', 'Ben Okafor', 'Chloe Martin']);
    expect(within(box).getByText('and 2 more')).toBeTruthy();
    expect(within(box).getByText('They can still book in the app.')).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'View all' }));
    expect(within(box).getAllByRole('listitem')).toHaveLength(5);

    fireEvent.click(screen.getByRole('radio', { name: /^Stop new bookings until they pay/ }));
    expect(within(box).getByText("Once you save, they can't book classes or personal training in the app until they pay.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...START, pt: PT, fees: { lateCancelMinor: 0, noShowMinor: 0 }, ptFees: { lateCancelMinor: 0, noShowMinor: 0 }, overdue: 'stop' }),
    );
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(within(box).getByText("They can't book classes or personal training in the app until they pay.")).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Stop new bookings until they pay/ }).checked).toBe(true);
  });

  it('a list longer than the server sends by name says how many it shows, and where the rest are', async () => {
    const people = Array.from({ length: 500 }, (_, n) => ({ entryId: bid(1000 + n), name: `Member ${String(n + 1)}` }));
    api.getBookingSettings.mockResolvedValue({
      data: { settings: START, pt: PT, fees: FEES, ptFees: { lateCancelMinor: 0, noShowMinor: 0 }, overdue: { rule: 'stop', afterDays: 3, stopped: { count: 10000, people } } },
    });
    render(
      <MemoryRouter>
        <BookingSettingsPanel org={ORG} orgSlug="iron-house" privileges={['schedule.manage', 'billing.members']} readOnly={false} />
      </MemoryRouter>,
    );
    const box = await screen.findByRole('group', { name: 'Who has an overdue payment today' });
    expect(within(box).getAllByRole('listitem')).toHaveLength(3);
    expect(within(box).getByText('and 9,997 more')).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'View all' }));
    expect(within(box).getAllByRole('listitem')).toHaveLength(500);
    // Every name sent, in a box that scrolls in itself.
    expect(within(box).getByTestId('names-list').className).toContain('c-setnames-all');
    expect(within(box).getByText('Showing the first 500 of 10,000 by name. Everyone with a payment due is on Members, under Payment due.')).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'Open Payment due' })).toBeTruthy();
  });

  it('nobody owes today: it says so', async () => {
    await open({ overdue: { rule: 'stop', afterDays: 0, stopped: { count: 0, people: [] } } });
    expect(screen.getByText(/A payment is overdue from the day after it was due\./)).toBeTruthy();
    expect(screen.getByText('Nobody on your list has an overdue payment today.')).toBeTruthy();
  });

  it('staff who do not record payments read the choice, cannot change it, see no names, and their save leaves it be', async () => {
    api.updateBookingSettings.mockResolvedValue({ data: { settings: { ...START, waitlistMax: 8 }, pt: PT, fees: { ...FEES, canChange: false }, overdue: { rule: 'stop', afterDays: 3, stopped: null } } });
    await open({ fees: { ...FEES, canChange: false }, overdue: { rule: 'stop', afterDays: 3, stopped: null } });
    expect(screen.getByRole('radio', { name: /^Stop new bookings until they pay/ }).checked).toBe(true);
    expect(screen.getByRole('radio', { name: 'Let them book' }).disabled).toBe(true);
    expect(screen.getByTestId('overdue-who').textContent).toBe("Only staff who record members' payments can change this. Ask the owner.");
    expect(screen.queryByRole('group', { name: 'Who has an overdue payment today' })).toBeNull();
    fireEvent.change(screen.getByLabelText('How many people a waitlist holds'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateBookingSettings).toHaveBeenCalledWith('g1', { ...START, waitlistMax: 8, pt: PT }));
  });
});
