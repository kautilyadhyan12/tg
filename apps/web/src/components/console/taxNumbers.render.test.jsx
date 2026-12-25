// The tax numbers box in Settings' business details, and what it sends (ROADMAP 30a-i). Only the network is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ROLE_PRIVILEGES, TAX_DETAILS_WORDS } from '@app/shared';

const updateOrg = vi.fn();
const getRegister = vi.fn();
vi.mock('../../api/registerApi', () => ({ registerService: { get: getRegister } }));
vi.mock('../../api/orgsApi', async (original) => ({ ...(await original()), orgService: { updateOrg } }));
vi.mock('../../pages/console/consoleOrgs', async (original) => ({ ...(await original()), refreshConsoleOrgsAfterChange: () => undefined }));
vi.mock('../../pages/console/useWebsiteShows', async (original) => ({ ...(await original()), useWebsiteShows: () => ({ address: false, phone: false, email: false }) }));
const GymDetailsPanel = (await import('./GymDetailsPanel')).default;

beforeEach(() => {
  getRegister.mockResolvedValue({ tax: { included: false, rates: [] } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const none = { registeredName: null, numbers: [] };
const org = (country, over = {}) => ({
  id: '11111111-1111-4111-8111-111111111111', name: 'Harbour Fitness', slug: 'harbour-fitness', orgType: 'gym', city: 'Toronto', country, timezone: 'America/Toronto', locale: 'en',
  currencyDisplay: 'CAD', postalAddress: null, contactPhone: null, contactEmail: null, billingMobile: null, role: 'owner', privileges: [...ROLE_PRIVILEGES.owner], taxDetails: none, ...over,
});
const show = (gym) =>
  render(
    <MemoryRouter>
      <GymDetailsPanel org={gym} privileges={[...ROLE_PRIVILEGES.owner]} startOpen />
    </MemoryRouter>,
  );
const box = () => screen.getByRole('group', { name: 'Tax numbers' });
const save = () => screen.getByRole('button', { name: /^Save/ });

describe('tax numbers in Settings', () => {
  it("a Canadian business types its GST/HST number in the box that is there, and Save sends it with the form", async () => {
    const gym = org('CA');
    const kept = { registeredName: 'Harbour Fitness Inc.', numbers: [{ kind: 'gst_hst', label: null, value: '123456789 RT0001' }] };
    updateOrg.mockResolvedValue({ data: { org: gym, postalAddress: null, taxDetails: kept } });
    show(gym);
    fireEvent.change(within(box()).getByRole('textbox', { name: 'GST/HST number' }), { target: { value: '123456789 RT0001' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Registered name' }), { target: { value: 'Harbour Fitness Inc.' } });
    fireEvent.click(save());
    await waitFor(() => expect(updateOrg).toHaveBeenCalledWith(gym.id, { taxDetails: kept }));
    // What the server answered stays in the boxes, with nothing left to save.
    await waitFor(() => expect(within(box()).getByRole('textbox', { name: 'GST/HST number' }).value).toBe('123456789 RT0001'));
    expect(screen.getByRole('textbox', { name: 'Registered name' }).value).toBe('Harbour Fitness Inc.');
  });

  it('a US business sees only the button that adds one, is told it is optional, and cannot save a Social Security number', () => {
    show(org('US'));
    expect(within(box()).queryAllByTestId('tax-number-row')).toHaveLength(0);
    expect(box().textContent).toContain('Optional in the United States. Use your EIN, never your Social Security number.');
    fireEvent.click(within(box()).getByRole('button', { name: 'Add a tax number' }));
    fireEvent.change(within(box()).getByRole('textbox', { name: 'Tax ID' }), { target: { value: '078-05-1120' } });
    fireEvent.click(save());
    expect(updateOrg).not.toHaveBeenCalled();
    expect(screen.getByText(TAX_DETAILS_WORDS.social_security)).toBeTruthy();
  });

  it('up to three, each removed by its own button', () => {
    show(org('CA'));
    fireEvent.click(within(box()).getByRole('button', { name: 'Add another number' }));
    fireEvent.click(within(box()).getByRole('button', { name: 'Add another number' }));
    expect(within(box()).getAllByTestId('tax-number-row')).toHaveLength(3);
    expect(within(box()).queryByRole('button', { name: 'Add another number' })).toBeNull();
    expect(within(box()).getByText('A receipt shows three at most. Remove one to add another.')).toBeTruthy();
    fireEvent.click(within(box()).getByRole('button', { name: 'Remove QST number' }));
    expect(within(box()).getAllByRole('textbox').map((el) => el.getAttribute('aria-label'))).toEqual(['GST/HST number', 'PST number']);
  });

  it('the taxes set on Sell and Memberships are named here with the button to them, and Add another number asks for the number of the one that has none', async () => {
    getRegister.mockResolvedValue({ tax: { included: false, rates: [{ id: 'r1', name: 'HST', pcm: 13000 }, { id: 'r2', name: 'jhfjhg', pcm: 5000 }] } });
    const gym = org('CA');
    const kept = { registeredName: null, numbers: [{ kind: 'other', label: 'jhfjhg number', value: '555' }] };
    updateOrg.mockResolvedValue({ data: { org: gym, postalAddress: null, taxDetails: kept } });
    show(gym);
    expect(await within(box()).findByText('Taxes you charge: HST 13% and jhfjhg 5%.')).toBeTruthy();
    expect(within(box()).getByRole('link', { name: 'Open tax rates' }).getAttribute('href')).toBe('/console/harbour-fitness/sell#tax');
    fireEvent.click(within(box()).getByRole('button', { name: 'Add another number' }));
    // Its name is known, so there is only its number to type.
    expect(within(box()).queryByLabelText('Name on the receipt')).toBeNull();
    fireEvent.change(within(box()).getByRole('textbox', { name: 'jhfjhg number' }), { target: { value: '555' } });
    // Leaving now would lose what was typed, so the button asks first.
    fireEvent.click(within(box()).getByRole('button', { name: 'Open tax rates' }));
    expect(within(box()).getByRole('group', { name: 'Leave this page?' })).toBeTruthy();
    fireEvent.click(save());
    await waitFor(() => expect(updateOrg).toHaveBeenCalledWith(gym.id, { taxDetails: kept }));
  });

  it('with no tax set, or where the taxes cannot be read, the boxes are as they were', async () => {
    getRegister.mockRejectedValue(new Error('offline'));
    show(org('CA'));
    await waitFor(() => expect(getRegister).toHaveBeenCalled());
    expect(within(box()).queryByTestId('taxes-charged')).toBeNull();
    expect(within(box()).getByRole('textbox', { name: 'GST/HST number' })).toBeTruthy();
  });

  it('whoever is not sent them sees no box', () => {
    show(org('CA', { taxDetails: null }));
    expect(screen.queryByRole('group', { name: 'Tax numbers' })).toBeNull();
    expect(getRegister).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Registered name' })).toBeNull();
  });
});
