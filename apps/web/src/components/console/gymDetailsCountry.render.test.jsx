// Gym details for a gym stored in a country a business can no longer be in (ROADMAP 18s):
// the line under the picker names the country and asks for the right one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ROLE_PRIVILEGES } from '@app/shared';
import GymDetailsPanel from './GymDetailsPanel';

// Settings reads the website to say beside the address that it shows it too (Q9-a); here it shows nothing.
vi.mock('../../pages/console/useWebsiteShows', async (importOriginal) => ({
  ...(await importOriginal()),
  useWebsiteShows: () => ({ address: false, phone: false, email: false }),
}));

afterEach(cleanup);

const org = (country, orgType = 'gym') => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Harbour Fitness',
  slug: 'harbour-fitness',
  orgType,
  city: 'Helsinki',
  country,
  timezone: 'Europe/Helsinki',
  locale: 'en',
  currencyDisplay: 'USD',
  postalAddress: null,
  contactPhone: null,
  contactEmail: null,
  billingMobile: null,
  role: 'owner',
  privileges: [...ROLE_PRIVILEGES.owner],
});

const show = (gym) =>
  render(
    <MemoryRouter>
      <GymDetailsPanel org={gym} privileges={[...ROLE_PRIVILEGES.owner]} startOpen />
    </MemoryRouter>,
  );

describe('a gym in a country that left the list', () => {
  it('says so by name, and asks for the country it is in', () => {
    show(org('FI'));
    expect(screen.getByText("We no longer take businesses in Finland. If your gym is in another country, choose it here.")).toBeTruthy();
    expect(screen.queryByText(/has no country yet/)).toBeNull();
  });

  it("uses the business's own word", () => {
    show(org('DE', 'studio'));
    expect(screen.getByText("We no longer take businesses in Germany. If your studio is in another country, choose it here.")).toBeTruthy();
  });

  it('says nothing of the kind for a country on the list, or for none', () => {
    for (const country of ['JP', 'AU', 'FR', 'IN']) {
      show(org(country));
      expect(screen.queryByText(/We no longer take businesses in/), country).toBeNull();
      cleanup();
    }
    show(org(null));
    expect(screen.queryByText(/We no longer take businesses in/)).toBeNull();
    expect(screen.getByText('Your gym has no country yet. Choose it here, then save.')).toBeTruthy();
  });
});

// Kd, 2026-12-26: taxes and the numbers on receipts are on Sell and Memberships, in the Taxes box, and nowhere else.
describe('Settings has nothing about tax', () => {
  it('no tax number, registered name or licence number is asked for or shown, even for a business that has them', () => {
    show({ ...org('IN'), taxDetails: { registeredName: 'Shakti Fitness Private Limited', numbers: [{ kind: 'gstin', label: null, value: '27AAACI4798L3ZW', taxRateId: null }] }, taxRates: [{ id: 'r1', name: 'CGST', pcm: 2500 }] });
    expect(screen.getByRole('textbox', { name: 'Postal address' })).toBeTruthy();
    expect(screen.queryByText(/GSTIN|tax number|Registered name|licence/i)).toBeNull();
    expect(screen.queryByRole('textbox', { name: /GSTIN|Registered name|tax|licen[cs]e/i })).toBeNull();
    expect(document.body.textContent).not.toContain('27AAACI4798L3ZW');
  });
});
