// Settings → Waiver, as the owner sees it (ROADMAP 3e-i).
//
// The worst thing this box could do: change the words people have signed without the owner
// knowing everybody is asked again, or stop the waiver on one press. So the box says who
// is asked before Save, and Stop asks first.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: { getGymWaiver: vi.fn(), saveGymWaiver: vi.fn(), stopGymWaiver: vi.fn() } };
});

const { orgService } = await import('../../api/orgsApi');
const WaiverPanel = (await import('./WaiverPanel')).default;
const { SettingsSectionContext } = await import('./settingsSectionState');
const { readOnlyNote } = await import('../../pages/console/billingView');

const ORG = { id: '11111111-1111-4111-8111-111111111111', orgType: 'gym' };
const WORDS = 'I take part at my own risk.';
const waiver = (text = WORDS, version = 1) => ({ id: `22222222-2222-4222-8222-00000000000${String(version)}`, version, text, savedAt: '2026-10-13T09:00:00.000Z' });
const NONE = { waiver: null, inUse: false, people: 4, signed: 0 };
const IN_USE = { waiver: waiver(), inUse: true, people: 12, signed: 3 };

// Drawn inside Settings, as it always is: `report` hears what the side list is told.
function open(data, { readOnly = false, report = () => {} } = {}) {
  orgService.getGymWaiver.mockResolvedValue({ data });
  render(
    <MemoryRouter>
      <SettingsSectionContext.Provider value={{ id: 'waiver', report, shown: true }}>
        <WaiverPanel org={ORG} readOnly={readOnly} membersTo="/console/iron-house/members" membersName="Members & staff" />
      </SettingsSectionContext.Provider>
    </MemoryRouter>,
  );
}

const field = () => screen.findByLabelText('Your waiver');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// THE WORST THING (V11-d's plan): the waiver reads In use while members are not asked to sign it,
// or Turned off while they are, or Save sends words nobody typed, or one press turns it off.
describe('what members are asked to sign', () => {
  it.each([
    ['in use', IN_USE, 'In use', 'In use · signed by 3 of 12 people in the app', 'Save changes'],
    ['turned off', { ...IN_USE, inUse: false }, 'Turned off', 'Turned off', 'Use this waiver'],
    ['not written yet', NONE, 'Not set up', 'Not set up', 'Save waiver'],
  ])('a waiver %s says so under the title and in the side list', async (_name, data, line, sub, saveLabel) => {
    const report = vi.fn();
    open(data, { report });
    await field();
    expect(screen.getByText(sub, { selector: 'p' })).toBeTruthy();
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('waiver', 'main', { line, attention: false, unsaved: false }));
    expect(screen.getByRole('button', { name: saveLabel })).toBeTruthy();
    // Only a waiver in use can be turned off, and the box saying who signed is its alone.
    expect(screen.queryByRole('button', { name: 'Turn off' }) !== null).toBe(data.inUse);
    expect(screen.queryByRole('group', { name: 'Who has signed' }) !== null).toBe(data.inUse);
  });

  it('Save sends exactly the words typed, and Turn off sends nothing until it is answered', async () => {
    const report = vi.fn();
    open(IN_USE, { report });
    const typed = `${WORDS} I follow the staff's instructions.`;
    fireEvent.change(await field(), { target: { value: typed } });
    expect(screen.getByText("You have changes that aren't saved.")).toBeTruthy();
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('waiver', 'main', { line: 'In use', attention: false, unsaved: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(orgService.stopGymWaiver).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Turn off this waiver?' })).getByRole('button', { name: 'Cancel' }));
    orgService.saveGymWaiver.mockResolvedValue({ data: { ...IN_USE, waiver: waiver(typed, 2), signed: 0 } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.saveGymWaiver).toHaveBeenCalledTimes(1));
    expect(orgService.saveGymWaiver).toHaveBeenCalledWith(ORG.id, typed);
    expect(orgService.stopGymWaiver).not.toHaveBeenCalled();
    expect(screen.getByTestId('waiver-save').className).toContain('c-box-foot');
  });
});

describe('a gym with no waiver', () => {
  it('says it is not set up, and Save waits for words', async () => {
    open(NONE);
    expect(await screen.findByText('Not set up')).toBeTruthy();
    const box = await field();
    expect(box.value).toBe('');
    expect(screen.getByRole('button', { name: 'Save waiver' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Who has signed' })).toBeNull();
  });

  it('tells a gym that has written none that it can write its own, and stops saying so once it has', async () => {
    open(NONE);
    const note = await screen.findByRole('note');
    expect(within(note).getByText('No waiver yet.')).toBeTruthy();
    expect(within(note).getByText(/We do not write or review your waiver\./)).toBeTruthy();
    fireEvent.change(await field(), { target: { value: WORDS } });
    // Still there while the words are only typed.
    expect(screen.getByRole('note')).toBeTruthy();
    orgService.saveGymWaiver.mockResolvedValue({ data: { waiver: waiver(), inUse: true, people: 4, signed: 0 } });
    fireEvent.click(screen.getByRole('button', { name: 'Save waiver' }));
    await screen.findByRole('status');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('says who will be asked before Save, saves the words typed, and says what happened beside the button', async () => {
    open(NONE);
    fireEvent.change(await field(), { target: { value: WORDS } });
    expect(screen.getByText('All 4 people in the app will be asked to sign it.')).toBeTruthy();
    orgService.saveGymWaiver.mockResolvedValue({ data: { waiver: waiver(), inUse: true, people: 4, signed: 0 } });
    fireEvent.click(screen.getByRole('button', { name: 'Save waiver' }));
    await waitFor(() => expect(orgService.saveGymWaiver).toHaveBeenCalledWith(ORG.id, WORDS));
    expect((await screen.findByRole('status')).textContent).toBe('Waiver saved. 4 members in the app are now asked to sign it.');
    expect(screen.getByText('In use · signed by 0 of 4 people in the app')).toBeTruthy();
    // Saved, so there is nothing to save and the waiver can be stopped.
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Turn off' })).toBeTruthy();
  });
});

describe('a gym whose waiver is in use', () => {
  it('shows its words, how many have signed, and where to see one person', async () => {
    open(IN_USE);
    expect((await field()).value).toBe(WORDS);
    // The first-time note is for a gym with no waiver; this one has written its own.
    expect(screen.queryByRole('note')).toBeNull();
    const signed = screen.getByRole('group', { name: 'Who has signed' });
    expect(within(signed).getByText('Signed by 3 of 12 people in the app.')).toBeTruthy();
    // The button is named as this person's menu names the page.
    expect(within(signed).getByText('To check whether a member has signed, open their page from Members & staff and look under App.')).toBeTruthy();
    expect(within(signed).getByRole('link', { name: 'Open Members & staff' }).getAttribute('href')).toBe('/console/iron-house/members');
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  it('says everybody is asked again before changed words are saved', async () => {
    open(IN_USE);
    fireEvent.change(await field(), { target: { value: `${WORDS} I follow staff instructions.` } });
    expect(screen.getByText('All 12 people in the app will be asked to sign again, because the words have changed.')).toBeTruthy();
    expect(orgService.saveGymWaiver).not.toHaveBeenCalled();
    // Typed back to what is saved: nothing to save, nobody asked.
    fireEvent.change(await field(), { target: { value: WORDS } });
    expect(screen.queryByText(/will be asked to sign/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });

  it('a save that fails says so and keeps the words typed', async () => {
    open(IN_USE);
    const typed = `${WORDS} More.`;
    fireEvent.change(await field(), { target: { value: typed } });
    orgService.saveGymWaiver.mockRejectedValue({ response: { status: 409, data: { error: 'gym_not_on_plan', message: 'Choose a plan to change this.' } } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Choose a plan to change this.')).toBeTruthy();
    expect((await field()).value).toBe(typed);
  });

  it('Stop asks first, naming who changes and what is kept, and Cancel changes nothing', async () => {
    open(IN_USE);
    await field();
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    const ask = screen.getByRole('dialog', { name: 'Turn off this waiver?' });
    expect(within(ask).getByText('Members will not be asked to sign it, including members already in the app.')).toBeTruthy();
    expect(within(ask).getByText('Signed waivers are kept. You can turn it back on at any time.')).toBeTruthy();
    expect(orgService.stopGymWaiver).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Turn off this waiver?' })).toBeNull());
    expect(orgService.stopGymWaiver).not.toHaveBeenCalled();
  });

  it('stopped, it says so in the same place, keeps the words, and offers to use them again', async () => {
    open(IN_USE);
    await field();
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    orgService.stopGymWaiver.mockResolvedValue({ data: { ...IN_USE, inUse: false } });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Turn off this waiver?' })).getByRole('button', { name: 'Turn off' }));
    expect((await screen.findByRole('status')).textContent).toBe('Waiver turned off. Members are not asked to sign it.');
    expect(screen.getByText('Turned off')).toBeTruthy();
    expect(screen.queryByRole('note')).toBeNull();
    expect((await field()).value).toBe(WORDS);
    expect(screen.queryByRole('group', { name: 'Who has signed' })).toBeNull();
    const again = screen.getByRole('button', { name: 'Use this waiver' });
    expect(again.disabled).toBe(false);
    orgService.saveGymWaiver.mockResolvedValue({ data: IN_USE });
    fireEvent.click(again);
    await waitFor(() => expect(orgService.saveGymWaiver).toHaveBeenCalledWith(ORG.id, WORDS));
    expect(await screen.findByRole('group', { name: 'Who has signed' })).toBeTruthy();
  });
});

describe('when it cannot be read or changed', () => {
  it('a refused Turn off keeps the question open, says why inside it, and the waiver stays in use', async () => {
    open(IN_USE);
    await field();
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    orgService.stopGymWaiver.mockRejectedValue({ response: { status: 500, data: {} } });
    const ask = screen.getByRole('dialog', { name: 'Turn off this waiver?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Turn off' }));
    expect(await within(ask).findByText("We couldn't stop your waiver.")).toBeTruthy();
    expect(screen.getByText('In use · signed by 3 of 12 people in the app')).toBeTruthy();
  });

  it('a failed read says so, and Try again reads it', async () => {
    orgService.getGymWaiver.mockRejectedValueOnce({ response: { status: 500, data: {} } }).mockResolvedValueOnce({ data: IN_USE });
    render(
      <MemoryRouter>
        <WaiverPanel org={ORG} readOnly={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByText("We couldn't load your waiver.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect((await field()).value).toBe(WORDS);
  });

  it('a gym on no plan reads its waiver and can change nothing', async () => {
    open(IN_USE, { readOnly: true });
    expect((await field()).disabled).toBe(true);
    expect(screen.getByText(readOnlyNote('gym'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Turn off' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
  });
});
