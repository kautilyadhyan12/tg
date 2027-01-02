// A business KWAZO has closed, in its console (ROADMAP Stage 2 item 14b): one page on every address, no menu and nothing of the
// business read, that says when, why and who to write to; and the console again once it is open.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  const none = (data) => vi.fn(() => Promise.resolve({ data }));
  return { ...actual, orgService: { getMine: vi.fn(), getClosure: vi.fn(), getMyStaffInvitations: none({ address: 'a@example.com', addressProved: true, invitations: [] }) } };
});
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', displayName: 'Maya Rao' }, logout: vi.fn() }) }));
vi.mock('../../api/staffHoursApi', () => ({ staffHoursService: { clock: vi.fn(() => Promise.resolve({ recordsHours: true, open: null })) } }));
vi.mock('./BusinessTerms', () => ({ BusinessTermsLine: () => null }));

const { orgService } = await import('../../api/orgsApi');
const { staffHoursService } = await import('../../api/staffHoursApi');
const { BUSINESS_CLOSED_EVENT } = await import('../../api/authApi');
const ConsoleLayout = (await import('./ConsoleLayout')).default;
const ConsoleHome = (await import('../../pages/console/ConsoleHome')).default;
const { resetConsoleOrgs } = await import('../../pages/console/consoleOrgs');

const SLOW = { timeout: 5000 };
const org = (over = {}) => ({
  id: 'g1', slug: 'iron-temple', name: 'Iron Temple', city: 'Austin', country: 'US', orgType: 'gym', timezone: 'America/Chicago', locale: 'en', currencyDisplay: 'USD', clockFormat: '12h',
  status: 'archived', staffRole: 'owner', coOwner: false, privileges: ['org.manage', 'billing.manage'], isMember: false, subscription: null, seatsUsed: 1, consoleReadOnly: true, ...over,
});
const Inside = () => <p>The page itself</p>;
const at = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/console" element={<ConsoleLayout><ConsoleHome /></ConsoleLayout>} />
        <Route path="/console/:orgSlug/*" element={<ConsoleLayout><Inside /></ConsoleLayout>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  resetConsoleOrgs();
  vi.mocked(orgService.getMine).mockResolvedValue({ data: { orgs: [org()] } });
  // 11 pm on the 29th in Chicago: the day it says is the business's own.
  vi.mocked(orgService.getClosure).mockResolvedValue({ data: { closedAt: '2026-12-30T05:00:00.000Z', reason: 'messages' } });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('a closed business', () => {
  it('shows one page on any address of its console, with no menu, in place of the page asked for', async () => {
    for (const path of ['/console/iron-temple', '/console/iron-temple/members', '/console/iron-temple/settings/plan']) {
      at(path);
      expect(await screen.findByRole('heading', { name: 'Iron Temple is closed' }, SLOW)).toBeTruthy();
      expect(await screen.findByText('KWAZO closed it on 29 Dec 2026 for sending messages that people did not ask for.', {}, SLOW)).toBeTruthy();
      expect(screen.getByText(/Nothing has been deleted\./)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Write to KWAZO' }).getAttribute('href')).toContain('mailto:support@getkwazo.com');
      expect(screen.queryByRole('navigation', { name: 'Console' })).toBeNull();
      expect(screen.queryByText('The page itself')).toBeNull();
      cleanup();
    }
  });

  it("has no Clock in for staff who record their hours, and has it again once it is open (32a-i)", async () => {
    const trainer = { staffRole: 'trainer', privileges: [], ownHours: 'clocks' };
    vi.mocked(orgService.getMine).mockResolvedValue({ data: { orgs: [org(trainer)] } });
    at('/console/iron-temple');
    expect(await screen.findByRole('heading', { name: 'Iron Temple is closed' }, SLOW)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull();
    expect(staffHoursService.clock).not.toHaveBeenCalled();
    cleanup();
    resetConsoleOrgs();
    vi.mocked(orgService.getMine).mockResolvedValue({ data: { orgs: [org({ ...trainer, status: 'active', consoleReadOnly: false, subscription: { status: 'active', seatCap: 200 } })] } });
    at('/console/iron-temple');
    expect(await screen.findByRole('button', { name: 'Clock in' }, SLOW)).toBeTruthy();
  });

  it('is marked in the list of their businesses', async () => {
    vi.mocked(orgService.getMine).mockResolvedValue({ data: { orgs: [org(), org({ id: 'g2', slug: 'flow', name: 'Flow', status: 'active' })] } });
    at('/console');
    expect((await screen.findAllByText('Closed by KWAZO', {}, SLOW)).length).toBe(1);
    expect(screen.getByText('View reason')).toBeTruthy();
  });

  it('closed while its console is open: the first refusal from the server brings this page, and opening it brings the console back', async () => {
    const open = { ...org({ status: 'active', consoleReadOnly: false }), subscription: { status: 'active', seatCap: 200 } };
    vi.mocked(orgService.getMine).mockResolvedValue({ data: { orgs: [open] } });
    at('/console/iron-temple');
    expect(await screen.findByText('The page itself', {}, SLOW)).toBeTruthy();
    vi.mocked(orgService.getMine).mockResolvedValue({ data: { orgs: [org()] } });
    act(() => {
      window.dispatchEvent(new Event(BUSINESS_CLOSED_EVENT));
      window.dispatchEvent(new Event(BUSINESS_CLOSED_EVENT));
    });
    expect(await screen.findByRole('heading', { name: 'Iron Temple is closed' }, SLOW)).toBeTruthy();
    expect(orgService.getMine).toHaveBeenCalledTimes(2);
    vi.mocked(orgService.getMine).mockResolvedValue({ data: { orgs: [open] } });
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(await screen.findByText('The page itself', {}, SLOW)).toBeTruthy();
    expect(screen.queryByTestId('business-closed')).toBeNull();
  });

  it('a reason that could not be read says so and can be asked again; the rest of the page stands', async () => {
    vi.mocked(orgService.getClosure).mockRejectedValueOnce(new Error('Network Error'));
    at('/console/iron-temple');
    const again = await screen.findByRole('button', { name: 'Try again' }, SLOW);
    expect(screen.getByText('KWAZO charges neither you nor your members while it is closed.')).toBeTruthy();
    act(() => again.click());
    await waitFor(() => expect(screen.getByText(/KWAZO closed it on 29 Dec 2026/)).toBeTruthy(), SLOW);
  });
});
