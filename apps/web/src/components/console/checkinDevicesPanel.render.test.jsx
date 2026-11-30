// Settings → Check-in devices, as the owner sees it (spec Part 3 §12.3; ROADMAP 16b-i).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CHECKIN_DEVICES_MAX, CHECKIN_WORDS } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getCheckinDevices: vi.fn(),
      addCheckinDevice: vi.fn(),
      renewCheckinDeviceLink: vi.fn(),
      switchOffCheckinDevice: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const CheckinDevicesPanel = (await import('./CheckinDevicesPanel')).default;
const { readOnlyNote } = await import('../../pages/console/billingView');

const ORG = { id: '11111111-1111-4111-8111-111111111111', orgType: 'gym', timezone: 'Europe/London', clockFormat: '24h' };
const LINK = 'http://localhost:5173/check-in/setup#' + 'k'.repeat(43);

let n = 0;
const device = (over) => ({
  id: `22222222-2222-4222-8222-${String(n++).padStart(12, '0')}`,
  name: 'Front desk',
  state: 'on',
  linkExpiresAt: null,
  lastSeenAt: null,
  createdAt: `2026-10-01T09:00:${String(n).padStart(2, '0')}.000Z`,
  keyTagsPausedUntil: null,
  ...over,
});

function open(devices, { readOnly = false } = {}) {
  orgService.getCheckinDevices.mockResolvedValue({ data: { devices } });
  render(<CheckinDevicesPanel org={ORG} readOnly={readOnly} />);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

// THE WORST THING (V11-d's plan): a device reads On while it checks nobody in, or Off while it
// still checks people in, or Switch off stops a device other than the one pressed.
describe('each device says what it is doing', () => {
  it('each tag reads the state the server holds, and Switch off sends only the device pressed', async () => {
    const front = device({ name: 'Front desk', state: 'on', lastSeenAt: '2026-10-01T09:30:00.000Z' });
    const studio = device({ name: 'Studio', state: 'waiting', linkExpiresAt: '2099-01-01T10:00:00.000Z' });
    const office = device({ name: 'Back office', state: 'off' });
    orgService.switchOffCheckinDevice.mockResolvedValue({ data: { device: { ...studio, state: 'off' } } });
    open([front, studio, office]);
    const row = (name) => within(screen.getByText(name).closest('li'));
    await screen.findByText('Back office');
    expect(row('Front desk').getByText('On').className).toContain('c-tag-good');
    expect(row('Front desk').getByText(/^Checking people in\./)).toBeTruthy();
    expect(row('Studio').getByText('Waiting').className).toContain('c-tag-plain');
    expect(row('Back office').getByText('Off').className).toContain('c-tag-plain');
    expect(row('Back office').getByText('Not checking anybody in. Make a new link to use it again.')).toBeTruthy();
    expect(row('Back office').queryByRole('button', { name: 'Switch off' })).toBeNull();
    expect(screen.getByText('3 devices · 1 on')).toBeTruthy();

    fireEvent.click(row('Studio').getByRole('button', { name: 'Switch off' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: /^Switch off Studio\?/ })).getByRole('button', { name: 'Switch off' }));
    await waitFor(() => expect(orgService.switchOffCheckinDevice).toHaveBeenCalledTimes(1));
    expect(orgService.switchOffCheckinDevice).toHaveBeenCalledWith(ORG.id, studio.id);
    expect(await row('Studio').findByText('Off')).toBeTruthy();
    expect(row('Front desk').getByText('On')).toBeTruthy();
  });

  it('the biggest number of devices scrolls inside its own box, with Add a device under it', async () => {
    open(Array.from({ length: CHECKIN_DEVICES_MAX }, (_, i) => device({ name: `Desk ${String(i + 1)}` })));
    const list = await screen.findByRole('list', { name: 'Your check-in devices' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(CHECKIN_DEVICES_MAX);
    expect(list.className).toContain('c-setdev-list');
  });
});

describe('the line under the title says what is there', () => {
  it('none yet', async () => {
    orgService.getCheckinDevices.mockResolvedValue({ data: { devices: [] } });
    render(<CheckinDevicesPanel org={ORG} readOnly={false} />);
    expect(await screen.findByText('No devices yet')).toBeTruthy();
  });

  it('how many, and how many are on', async () => {
    orgService.getCheckinDevices.mockResolvedValue({ data: { devices: [device({}), device({ name: 'Studio', state: 'off' })] } });
    render(<CheckinDevicesPanel org={ORG} readOnly={false} />);
    expect(await screen.findByText('2 devices · 1 on')).toBeTruthy();
  });

  it('a failed read says so, and Try again reads again', async () => {
    orgService.getCheckinDevices.mockRejectedValueOnce({ response: { status: 500, data: {} } }).mockResolvedValueOnce({ data: { devices: [] } });
    render(<CheckinDevicesPanel org={ORG} readOnly={false} />);
    expect(await screen.findByText("We couldn't load your check-in devices.")).toBeTruthy();
    expect(screen.queryByText('Add a device')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Add a device')).toBeTruthy();
  });
});

describe('which reader to use', () => {
  it('says a USB scanner is the reliable way, and what the camera cannot do', async () => {
    open([]);
    expect(await screen.findByText(/plug in a USB scanner that reads QR codes/)).toBeTruthy();
    expect(screen.getByText(/own camera reads a pass too, but not a key tag/)).toBeTruthy();
  });
});

describe('adding a device', () => {
  it('shows its link once, for that device, and Done takes it away for good', async () => {
    // The day the link is made, so its end reads as a time today ("15:00"), not a date.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-02T13:00:00.000Z'));
    const added = device({ name: 'Front desk', state: 'waiting', linkExpiresAt: '2026-10-02T14:00:00.000Z' });
    orgService.addCheckinDevice.mockResolvedValue({ data: { device: added, link: LINK } });
    open([]);
    const name = await screen.findByLabelText('Add a device');
    fireEvent.change(name, { target: { value: '  Front desk ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));

    expect(await screen.findByText('Open this link on Front desk')).toBeTruthy();
    expect(orgService.addCheckinDevice).toHaveBeenCalledWith(ORG.id, 'Front desk');
    expect(screen.getByLabelText('Link for Front desk').value).toBe(LINK);
    // A fixed instant: from the day after, the label carries its date ("2 Oct, 15:00").
    expect(screen.getByText(/It works once, until (2 Oct, )?15:00/)).toBeTruthy();
    expect(screen.getByText('Waiting')).toBeTruthy();
    expect(name.value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByDisplayValue(LINK)).toBeNull();
    expect(document.body.textContent).not.toContain(LINK);
  });

  it('a name is needed, and nothing is sent without one', async () => {
    open([]);
    await screen.findByLabelText('Add a device');
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));
    expect(screen.getByText('Give the device a name, such as Front desk.')).toBeTruthy();
    expect(orgService.addCheckinDevice).not.toHaveBeenCalled();
  });

  it('a refusal is said in the server’s words', async () => {
    orgService.addCheckinDevice.mockRejectedValue({ response: { status: 409, data: { error: 'too_many_devices', message: CHECKIN_WORDS.too_many_devices } } });
    open([]);
    fireEvent.change(await screen.findByLabelText('Add a device'), { target: { value: 'Front desk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(CHECKIN_WORDS.too_many_devices);
  });

  it('at the limit there is no form, and the box says why', async () => {
    open(Array.from({ length: CHECKIN_DEVICES_MAX }, () => device({ state: 'off' })));
    expect(await screen.findByText(CHECKIN_WORDS.too_many_devices)).toBeTruthy();
    expect(screen.queryByLabelText('Add a device')).toBeNull();
  });
});

describe('a device in use', () => {
  it('Switch off asks first, naming the device and what stops', async () => {
    const on = device({ name: 'Front desk' });
    orgService.switchOffCheckinDevice.mockResolvedValue({ data: { device: { ...on, state: 'off' } } });
    open([on]);
    fireEvent.click(await screen.findByRole('button', { name: 'Switch off' }));
    expect(screen.getByText('Switch off Front desk? It stops checking people in at once. You can turn it back on with a new link.')).toBeTruthy();
    expect(orgService.switchOffCheckinDevice).not.toHaveBeenCalled();

    fireEvent.click(within(screen.getByRole('dialog', { name: /^Switch off Front desk\?/ })).getByRole('button', { name: 'Switch off' }));
    await waitFor(() => expect(orgService.switchOffCheckinDevice).toHaveBeenCalledWith(ORG.id, on.id));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Off')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Turn on with a new link' })).toBeTruthy();
  });

  it('Cancel leaves it on, and so do Escape and a press outside the question', async () => {
    open([device({})]);
    fireEvent.click(await screen.findByRole('button', { name: 'Switch off' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Switch off' }));
    fireEvent.click(screen.getByTestId('box-outside'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Switch off' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(orgService.switchOffCheckinDevice).not.toHaveBeenCalled();
    expect(screen.getByText('On')).toBeTruthy();
  });

  it('New link asks first, because the device stops until it is opened', async () => {
    const on = device({ name: 'Front desk' });
    orgService.renewCheckinDeviceLink.mockResolvedValue({
      data: { device: { ...on, state: 'waiting', linkExpiresAt: '2026-10-02T14:00:00.000Z' }, link: LINK },
    });
    open([on]);
    fireEvent.click(await screen.findByRole('button', { name: 'New link' }));
    expect(screen.getByText('Make a new link for Front desk? It stops checking people in until the new link is opened on it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Make a new link' }));
    expect(await screen.findByText('Open this link on Front desk')).toBeTruthy();
  });

  it('a refused switch off keeps the question open and says why inside it', async () => {
    const on = device({ name: 'Front desk' });
    orgService.switchOffCheckinDevice.mockRejectedValue({ response: { status: 500, data: {} } });
    open([on]);
    fireEvent.click(await screen.findByRole('button', { name: 'Switch off' }));
    const ask = screen.getByRole('dialog', { name: /^Switch off Front desk\?/ });
    fireEvent.click(within(ask).getByRole('button', { name: 'Switch off' }));
    expect(await within(ask).findByText("We couldn't switch that device off. Please try again.")).toBeTruthy();
    expect(screen.getByText('On')).toBeTruthy();
  });

  it('a device whose key tags are paused says so, and that passes still work', async () => {
    open([device({ keyTagsPausedUntil: '2099-01-01T10:10:00.000Z' })]);
    expect(await screen.findByText(/^Not taking key tags until .*Passes still work\.$/)).toBeTruthy();
  });
});

describe('a device not checking anybody in', () => {
  it('an off device turns on with a new link, with no question', async () => {
    const off = device({ name: 'Studio', state: 'off' });
    orgService.renewCheckinDeviceLink.mockResolvedValue({ data: { device: { ...off, state: 'waiting' }, link: LINK } });
    open([off]);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on with a new link' }));
    expect(await screen.findByText('Open this link on Studio')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Switch off' })).not.toBeNull();
  });

  it('a waiting device gets a new link with no question', async () => {
    const waiting = device({ name: 'Studio', state: 'waiting' });
    orgService.renewCheckinDeviceLink.mockResolvedValue({ data: { device: waiting, link: LINK } });
    open([waiting]);
    fireEvent.click(await screen.findByRole('button', { name: 'New link' }));
    expect(await screen.findByText('Open this link on Studio')).toBeTruthy();
  });
});

describe('a gym with no live plan', () => {
  it('cannot add or make links, says why, and can still switch a device off', async () => {
    open([device({})], { readOnly: true });
    expect(await screen.findByText(readOnlyNote('gym'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add device' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'New link' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Switch off' }).disabled).toBe(false);
  });

  it('a device that is on says it is paused, never that it is checking people in', async () => {
    open([device({ lastSeenAt: '2026-10-01T09:30:00.000Z', keyTagsPausedUntil: '2099-01-01T00:00:00.000Z' })], { readOnly: true });
    expect(await screen.findByText('Paused')).toBeTruthy();
    expect(screen.getByText('Not checking anybody in while this gym has no plan. It starts again by itself once the gym has one.')).toBeTruthy();
    expect(screen.getByText('1 device · paused')).toBeTruthy();
    expect(screen.queryByText(/Checking people in/)).toBeNull();
    expect(screen.queryByText(/Not taking key tags/)).toBeNull();
  });
});
