// Settings → Who can check in, as the owner sees it (spec Part 3 §12.4; ROADMAP 16d).
//
// The worst thing this box could do: save a choice that turns people away without the
// owner having seen who. So Save waits for the names, and a choice picked and not saved
// changes nothing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getCheckinRules: vi.fn(),
      updateCheckinRules: vi.fn(),
      previewCheckinRules: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const CheckinRulesPanel = (await import('./CheckinRulesPanel')).default;
const { SettingsSectionContext } = await import('./settingsSectionState');

/** Drawn inside Settings, as it always is: `report` hears what the side list is told. */
function InSettings({ report = () => {}, children }) {
  return <SettingsSectionContext.Provider value={{ id: 'checkin-rules', report, shown: true }}>{children}</SettingsSectionContext.Provider>;
}
const { readOnlyNote } = await import('../../pages/console/billingView');

const ORG = { id: '11111111-1111-4111-8111-111111111111', orgType: 'gym', timezone: 'Europe/London', clockFormat: '24h' };
const START = { who: 'everyone', overdue: 'let_in', waiver: 'let_in' };

const PEOPLE = [
  ['Cara Cancelled', 'cancelled'],
  ['Ed Ended', 'ended'],
  ['Fran Frozen', 'frozen'],
  ['Nia Next', 'not_started'],
  ['Noel Nothing', 'no_membership'],
].map(([name, reason], i) => ({ entryId: `22222222-2222-4222-8222-${String(i).padStart(12, '0')}`, name, reason }));

/** The server's answer for each pair of choices: who it would stop today, of 13 people. */
function previewFor(rules) {
  const notCurrent = rules.who === 'current_membership' ? PEOPLE : [];
  const overdue = rules.overdue === 'see_staff' ? [{ entryId: '22222222-2222-4222-8222-0000000000aa', name: 'Owen Owes', reason: 'overdue' }] : [];
  const unsigned = rules.waiver === 'see_staff' ? [{ entryId: '22222222-2222-4222-8222-0000000000bb', name: 'Wes Unsigned', reason: 'no_waiver' }] : [];
  const people = [...notCurrent, ...overdue, ...unsigned];
  return { data: { rules, listed: 13, stopped: people.length, notListed: rules.who === 'current_membership' ? 2 : 0, people } };
}

function open({ rules = START, overdueAfterDays = 0, readOnly = false, waiverInUse = true, report } = {}) {
  orgService.getCheckinRules.mockResolvedValue({ data: { rules, overdueAfterDays, waiverInUse } });
  orgService.previewCheckinRules.mockImplementation((_gymId, asked) => Promise.resolve(previewFor(asked)));
  render(
    <MemoryRouter>
      <InSettings report={report}>
        <CheckinRulesPanel org={ORG} readOnly={readOnly} attendanceTo="/console/iron-house/attendance" waiverTo="/console/iron-house/settings#waiver" />
      </InSettings>
    </MemoryRouter>,
  );
}

const saveButton = () => screen.getByRole('button', { name: 'Save changes' });
const today = () => screen.findByRole('group', { name: 'Who is sent to staff today' });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// THE WORST THING (V11-d's plan): a choice on screen is not the one the desk follows (Check them in
// reads picked while the desk sends them to staff), or Save sends a choice nobody changed.
describe('what the front desk follows', () => {
  it('each question reads the choice the server holds, lit only there, and Save sends only the one changed', async () => {
    const held = { who: 'current_membership', overdue: 'see_staff', waiver: 'see_staff' };
    const report = vi.fn();
    open({ rules: held, overdueAfterDays: 3, report });
    await today();
    const picked = (group) =>
      within(screen.getByRole('group', { name: group }))
        .getAllByRole('radio')
        .map((radio) => [radio.closest('label').firstElementChild.nextElementSibling.textContent, radio.checked, radio.closest('label').className.includes('c-pickcard-on')]);
    expect(picked('Who the front desk checks in')).toEqual([
      ['Everyone on your list', false, false],
      ['Only people with a current membership', true, true],
    ]);
    expect(picked('Someone with an overdue payment')).toEqual([
      ['Check them in', false, false],
      ['Send them to staff', true, true],
    ]);
    expect(picked('Someone who has not signed your waiver')).toEqual([
      ['Check them in', false, false],
      ['Send them to staff', true, true],
    ]);
    expect(screen.getByText('Only people with a current membership · overdue payments and waivers not signed sent to staff')).toBeTruthy();
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('checkin-rules', 'main', { line: 'Only people with a current membership', attention: false, unsaved: false }));
    expect(saveButton().disabled).toBe(true);

    fireEvent.click(within(screen.getByRole('group', { name: 'Someone who has not signed your waiver' })).getByRole('radio', { name: 'Check them in' }));
    expect(await screen.findByText("You have changes that aren't saved.")).toBeTruthy();
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('checkin-rules', 'main', { line: 'Only people with a current membership', attention: false, unsaved: true }));
    const next = { ...held, waiver: 'let_in' };
    orgService.updateCheckinRules.mockResolvedValue({ data: { rules: next, overdueAfterDays: 3, waiverInUse: true } });
    await waitFor(() => expect(saveButton().disabled).toBe(false));
    fireEvent.click(saveButton());
    await waitFor(() => expect(orgService.updateCheckinRules).toHaveBeenCalledTimes(1));
    expect(orgService.updateCheckinRules).toHaveBeenCalledWith(ORG.id, next);
    expect(await screen.findByText('Only people with a current membership · overdue payments sent to staff')).toBeTruthy();
    expect(screen.getByTestId('checkin-rules-save').className).toContain('c-box-foot');
  });

  it('a list longer than the server sends by name says how many it shows, and where the others are said', async () => {
    const people = Array.from({ length: 500 }, (_, i) => ({ entryId: `33333333-3333-4333-8333-${String(i).padStart(12, '0')}`, name: `Member ${String(i + 1)}`, reason: 'ended' }));
    orgService.getCheckinRules.mockResolvedValue({ data: { rules: { who: 'current_membership', overdue: 'let_in', waiver: 'let_in' }, overdueAfterDays: 0, waiverInUse: true } });
    orgService.previewCheckinRules.mockResolvedValue({ data: { rules: START, listed: 10000, stopped: 9000, notListed: 0, people } });
    render(
      <MemoryRouter>
        <InSettings>
          <CheckinRulesPanel org={ORG} readOnly={false} attendanceTo="/console/iron-house/attendance" />
        </InSettings>
      </MemoryRouter>,
    );
    const box = await today();
    expect(within(box).getAllByRole('listitem')).toHaveLength(3);
    expect(within(box).getByText('and 8,997 more')).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'View all' }));
    expect(within(box).getAllByRole('listitem')).toHaveLength(500);
    expect(within(box).getByTestId('names-list').className).toContain('c-setnames-all');
    expect(within(box).getByText('Showing the first 500 of 9,000 by name. When any of the others comes in, Attendance says why the desk sent them to staff.')).toBeTruthy();
    expect(within(box).getByRole('link', { name: 'Open Attendance' }).getAttribute('href')).toBe('/console/iron-house/attendance');
  });
});

describe('the line under the title says what is saved', () => {
  it('where a gym starts', async () => {
    orgService.getCheckinRules.mockResolvedValue({ data: { rules: START, overdueAfterDays: 0 } });
    orgService.previewCheckinRules.mockResolvedValue(previewFor(START));
    render(
      <MemoryRouter>
        <CheckinRulesPanel org={ORG} readOnly={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Everyone on your list', { selector: 'p' })).toBeTruthy();
  });

  it('a failed read says so, and Try again reads again', async () => {
    orgService.getCheckinRules.mockRejectedValueOnce({ response: { status: 500, data: {} } }).mockResolvedValueOnce({ data: { rules: START, overdueAfterDays: 0 } });
    orgService.previewCheckinRules.mockResolvedValue(previewFor(START));
    render(
      <MemoryRouter>
        <CheckinRulesPanel org={ORG} readOnly={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByText("We couldn't load who can check in.")).toBeTruthy();
    expect(screen.queryByText('Save changes')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeTruthy();
  });
});

describe('picking who can check in', () => {
  it('starts on what is saved, with nothing to save and nobody stopped', async () => {
    open();
    const box = await today();
    expect(within(box).getByText('All 13 people on your list are checked in at the front desk today.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: /everyone on your list/i }).checked).toBe(true);
    expect(within(screen.getByRole('group', { name: 'Someone with an overdue payment' })).getByRole('radio', { name: /^check them in/i }).checked).toBe(true);
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByText('A payment is overdue from the day after it was due.')).toBeTruthy();
  });

  it('names who the choice would stop and how many it would not, before anything is saved', async () => {
    open();
    await today();
    fireEvent.click(screen.getByRole('radio', { name: /only people with a current membership/i }));
    const box = await today();
    expect(await within(box).findByText('Today 5 of the 13 people on your list would be sent to staff:')).toBeTruthy();
    // A few names with why, then how many more.
    expect(within(box).getByText('Cara Cancelled')).toBeTruthy();
    expect(within(box).getByText('· Membership cancelled')).toBeTruthy();
    expect(within(box).getByText('Fran Frozen')).toBeTruthy();
    expect(within(box).queryByText('Noel Nothing')).toBeNull();
    expect(within(box).getByText('and 2 more')).toBeTruthy();
    expect(within(box).getByText('The other 8 would be checked in as now.')).toBeTruthy();
    // People in the app who are on no record are stopped too, and the box says so.
    expect(within(box).getByText('2 people in the app who are not on your Members list would also be sent to staff.')).toBeTruthy();
    expect(within(box).getByText(/Your staff are always checked in when they scan their own pass\./)).toBeTruthy();
    // What the person at the desk reads, and where staff go.
    expect(within(box).getByText(/Please see a member of staff/)).toBeTruthy();
    expect(within(box).getByRole('link', { name: 'Open Attendance' }).getAttribute('href')).toBe('/console/iron-house/attendance');
    // Nothing was saved by picking.
    expect(orgService.updateCheckinRules).not.toHaveBeenCalled();
    expect(saveButton().disabled).toBe(false);

    fireEvent.click(within(box).getByRole('button', { name: 'View all' }));
    expect(within(box).getByText('Noel Nothing')).toBeTruthy();
    expect(within(box).getByText('· No membership')).toBeTruthy();
    expect(within(box).queryByText(/more$/)).toBeNull();
  });

  it('Save sends both choices and says what the desk now does', async () => {
    open();
    await today();
    fireEvent.click(screen.getByRole('radio', { name: /only people with a current membership/i }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Someone with an overdue payment' })).getByRole('radio', { name: /send them to staff/i }));
    expect(await screen.findByText('Today 6 of the 13 people on your list would be sent to staff:')).toBeTruthy();
    const strict = { who: 'current_membership', overdue: 'see_staff', waiver: 'let_in' };
    orgService.updateCheckinRules.mockResolvedValue({ data: { rules: strict, overdueAfterDays: 0 } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(orgService.updateCheckinRules).toHaveBeenCalledWith(ORG.id, strict));
    expect(
      await screen.findByText('Saved. Your front desk follows this from the next scan. 6 people on your list would be sent to staff if they came today.'),
    ).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    // The box now speaks of what is, not what would be.
    expect(screen.getByText('Today 6 of the 13 people on your list are sent to staff:')).toBeTruthy();
    expect(screen.getByText('Only people with a current membership · overdue payments sent to staff')).toBeTruthy();
  });

  it('Save waits for the names: it cannot be pressed while who it stops is being worked out, or could not be', async () => {
    open();
    await today();
    let answer;
    orgService.previewCheckinRules.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    fireEvent.click(screen.getByRole('radio', { name: /only people with a current membership/i }));
    expect(await screen.findByText('Working out who this stops…')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    answer(previewFor({ who: 'current_membership', overdue: 'let_in', waiver: 'let_in' }));
    await waitFor(() => expect(saveButton().disabled).toBe(false));

    orgService.previewCheckinRules.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Someone with an overdue payment' })).getByRole('radio', { name: /send them to staff/i }));
    expect(await screen.findByText("We couldn't work out who this stops.")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Today 6 of the 13 people on your list would be sent to staff:')).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it('a refused save is said beside the button, and the choice stays picked', async () => {
    open();
    await today();
    fireEvent.click(within(screen.getByRole('group', { name: 'Someone with an overdue payment' })).getByRole('radio', { name: /send them to staff/i }));
    await screen.findByText('Today 1 of the 13 people on your list would be sent to staff:');
    orgService.updateCheckinRules.mockRejectedValue({ response: { status: 409, data: { message: 'Your plan has ended. Choose a plan to change this.' } } });
    fireEvent.click(saveButton());
    expect(await screen.findByText('Your plan has ended. Choose a plan to change this.')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Someone with an overdue payment' })).getByRole('radio', { name: /send them to staff/i }).checked).toBe(true);
    expect(saveButton().disabled).toBe(false);
  });

  it('says the gym’s own days of grace', async () => {
    open({ overdueAfterDays: 7 });
    expect(await screen.findByText('A payment is overdue once it is more than 7 days late.')).toBeTruthy();
  });

  it('a gym on no plan reads its choice and cannot change it', async () => {
    open({ rules: { who: 'current_membership', overdue: 'let_in', waiver: 'let_in' }, readOnly: true });
    expect(await screen.findByText(readOnlyNote('gym'))).toBeTruthy();
    await today();
    for (const radio of screen.getAllByRole('radio')) expect(radio.disabled).toBe(true);
    expect(saveButton().disabled).toBe(true);
  });
});

describe('someone who has not signed the waiver (3e-ii)', () => {
  const waiverGroup = () => screen.getByRole('group', { name: 'Someone who has not signed your waiver' });

  it('names who it would send to staff before Save, and Save sends all three choices', async () => {
    open();
    await today();
    expect(within(waiverGroup()).getByText('Someone has signed once they sign your waiver as it reads today, at the desk or in the app.')).toBeTruthy();
    fireEvent.click(within(waiverGroup()).getByRole('radio', { name: 'Send them to staff' }));
    await waitFor(() => expect(orgService.previewCheckinRules).toHaveBeenLastCalledWith(ORG.id, { who: 'everyone', overdue: 'let_in', waiver: 'see_staff' }));
    expect(await screen.findByText('Today 1 of the 13 people on your list would be sent to staff:')).toBeTruthy();
    expect(screen.getByText('Wes Unsigned')).toBeTruthy();
    expect(screen.getByText('· Waiver not signed')).toBeTruthy();
    const rules = { who: 'everyone', overdue: 'let_in', waiver: 'see_staff' };
    orgService.updateCheckinRules.mockResolvedValue({ data: { rules, overdueAfterDays: 0, waiverInUse: true } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(orgService.updateCheckinRules).toHaveBeenCalledWith(ORG.id, rules));
    expect(await screen.findByText('Everyone on your list · waivers not signed sent to staff')).toBeTruthy();
  });

  it('a gym with no waiver in use is told it stops nobody, with a button to set one up', async () => {
    open({ waiverInUse: false });
    await today();
    expect(within(waiverGroup()).getByText('You have no waiver in use, so nobody is sent to staff for this.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set up your waiver' }).getAttribute('href')).toBe('/console/iron-house/settings#waiver');
  });

  it('a gym with a waiver in use is not offered to set one up', async () => {
    open();
    await today();
    expect(screen.queryByRole('link', { name: 'Set up your waiver' })).toBeNull();
  });
});
