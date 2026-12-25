// The tax numbers box in Settings' business details, and what it sends (ROADMAP 30a-i). Only the network is mocked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ROLE_PRIVILEGES, TAX_DETAILS_WORDS } from '@app/shared';

const updateOrg = vi.fn();
const refreshed = vi.fn();
vi.mock('../../api/orgsApi', async (original) => ({ ...(await original()), orgService: { updateOrg } }));
vi.mock('../../pages/console/consoleOrgs', async (original) => ({ ...(await original()), refreshConsoleOrgsAfterChange: refreshed }));
vi.mock('../../pages/console/useWebsiteShows', async (original) => ({ ...(await original()), useWebsiteShows: () => ({ address: false, phone: false, email: false }) }));
const GymDetailsPanel = (await import('./GymDetailsPanel')).default;

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const none = { registeredName: null, numbers: [] };
const org = (country, over = {}) => ({
  id: '11111111-1111-4111-8111-111111111111', name: 'Harbour Fitness', slug: 'harbour-fitness', orgType: 'gym', city: 'Toronto', country, timezone: 'America/Toronto', locale: 'en',
  currencyDisplay: 'CAD', postalAddress: null, contactPhone: null, contactEmail: null, billingMobile: null, role: 'owner', privileges: [...ROLE_PRIVILEGES.owner], taxDetails: none, taxRates: [], ...over,
});
const show = (gym) =>
  render(
    <MemoryRouter>
      <GymDetailsPanel org={gym} privileges={[...ROLE_PRIVILEGES.owner]} startOpen />
    </MemoryRouter>,
  );
const box = () => screen.getByRole('group', { name: 'Tax numbers' });
const save = () => screen.getByRole('button', { name: /^Save/ });

const boxNamed = (name) => within(box()).getByRole('textbox', { name });
const type = (el, value) => fireEvent.change(el, { target: { value } });

describe('tax numbers in Settings', () => {
  it("every tax the business charges is there by its name and rate, with the box for its number, and Save sends each with its tax", async () => {
    const taxRates = [{ id: 'r1', name: 'HST', pcm: 13000 }, { id: 'r2', name: 'kjgkjhk', pcm: 6000 }];
    const gym = org('CA', { taxRates });
    const kept = { registeredName: 'Harbour Fitness Inc.', numbers: [{ kind: 'gst_hst', label: null, value: '123456789 RT0001', taxRateId: null }, { kind: 'other', label: 'kjgkjhk number', value: '555', taxRateId: 'r2' }] };
    updateOrg.mockResolvedValue({ data: { org: gym, postalAddress: null, taxDetails: kept } });
    show(gym);
    expect(within(box()).getAllByTestId('tax-number-row').map((el) => el.textContent)).toEqual(['HST 13%GST/HST number', 'kjgkjhk 6%kjgkjhk number']);
    type(boxNamed('GST/HST number'), '123456789 RT0001');
    type(boxNamed('kjgkjhk number'), '555');
    type(screen.getByRole('textbox', { name: 'Registered name' }), 'Harbour Fitness Inc.');
    // Leaving now would lose what was typed, so the button to the taxes asks first.
    fireEvent.click(within(box()).getByRole('button', { name: 'Add or change a tax' }));
    expect(within(box()).getByRole('group', { name: 'Leave this page?' })).toBeTruthy();
    fireEvent.click(save());
    await waitFor(() => expect(updateOrg).toHaveBeenCalledWith(gym.id, { taxDetails: { ...kept, was: none } }));
    // What the server answered stays in the boxes, with nothing left to save.
    await waitFor(() => expect(boxNamed('kjgkjhk number').value).toBe('555'));
    expect(within(box()).getByRole('link', { name: 'Add or change a tax' }).getAttribute('href')).toBe('/console/harbour-fitness/sell#tax');
  });

  it('in the United States every tax has its box too, and a Social Security number is not saved', () => {
    show(org('US', { taxRates: [{ id: 'r1', name: 'Sales tax', pcm: 8250 }, { id: 'r2', name: 'City tax', pcm: 1000 }] }));
    expect(box().textContent).toContain('Optional in the United States.');
    expect(within(box()).getAllByRole('textbox')).toHaveLength(2);
    expect(boxNamed('City tax number')).toBeTruthy();
    type(boxNamed('Tax ID'), '078-05-1120');
    fireEvent.click(save());
    expect(updateOrg).not.toHaveBeenCalled();
    expect(screen.getByText(TAX_DETAILS_WORDS.social_security)).toBeTruthy();
  });

  it('in India CGST and SGST share one box, for the GSTIN', () => {
    show(org('IN', { taxRates: [{ id: 'r1', name: 'CGST', pcm: 2500 }, { id: 'r2', name: 'SGST', pcm: 2500 }] }));
    expect(within(box()).getAllByTestId('tax-number-row').map((el) => el.textContent)).toEqual(['CGST 2.5% and SGST 2.5%GSTIN']);
  });

  it('with no tax yet: the button that adds one, and a number of any other kind with a name of its own', () => {
    show(org('CA'));
    expect(within(box()).getByRole('link', { name: 'Add a tax you charge' })).toBeTruthy();
    for (let i = 0; i < 5; i += 1) fireEvent.click(within(box()).getByRole('button', { name: 'Add another number' }));
    expect(within(box()).getAllByTestId('other-number-row')).toHaveLength(5);
    type(within(box()).getAllByRole('textbox', { name: 'Name on the receipt' })[1], 'Permit');
    fireEvent.click(within(box()).getByRole('button', { name: 'Remove Permit' }));
    expect(within(box()).getAllByTestId('other-number-row')).toHaveLength(4);
  });

  it('the numbers changed on another page meanwhile: the refusal is said, the newest is read, and what was typed stays', async () => {
    const gym = org('CA', { taxRates: [{ id: 'r1', name: 'HST', pcm: 13000 }, { id: 'r2', name: 'Fee', pcm: 1000 }] });
    updateOrg.mockRejectedValueOnce(Object.assign(new Error('409'), { response: { status: 409, data: { error: 'tax_moved_on', message: 'Somebody changed the tax numbers.' } } }));
    const page = (g) => <MemoryRouter><GymDetailsPanel org={g} privileges={[...ROLE_PRIVILEGES.owner]} startOpen /></MemoryRouter>;
    const { rerender } = render(page(gym));
    type(boxNamed('Fee number'), '77');
    fireEvent.click(save());
    await waitFor(() => expect(refreshed).toHaveBeenCalled());
    const now = { registeredName: null, numbers: [{ kind: 'gst_hst', label: null, value: '123456789 RT0001', taxRateId: null }] };
    rerender(page({ ...gym, taxDetails: now }));
    await waitFor(() => expect(boxNamed('GST/HST number').value).toBe('123456789 RT0001'));
    expect(boxNamed('Fee number').value).toBe('77');
    updateOrg.mockResolvedValue({ data: { org: gym, postalAddress: null, taxDetails: now } });
    fireEvent.click(save());
    await waitFor(() => expect(updateOrg).toHaveBeenLastCalledWith(gym.id, { taxDetails: { registeredName: null, numbers: [...now.numbers, { kind: 'other', label: 'Fee number', value: '77', taxRateId: 'r2' }], was: now } }));
  });

  it('whoever is not sent them sees no box', () => {
    show(org('CA', { taxDetails: null }));
    expect(screen.queryByRole('group', { name: 'Tax numbers' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Registered name' })).toBeNull();
  });
});
