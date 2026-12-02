// The console's guard around its page (M2; the payments bug hunt's problem 38).
//
// THE WORST THING: one page failing while it is drawn blanks the whole console, menu and all, and
// staff are left with a white screen until they think to reload. So: a page that fails inside the
// real console frame shows the card in its place, the menu is still there, and going to another
// page from the menu draws that page.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ROLE_PRIVILEGES } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: { getMine: vi.fn() } };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', displayName: 'Jordan Hayes', email: 'jordan@example.com' }, logout: vi.fn() }),
}));

const { orgService } = await import('../../api/orgsApi');
const { resetConsoleOrgs } = await import('./consoleOrgs');
const ConsoleLayout = (await import('../../components/console/ConsoleLayout')).default;
const { default: ConsolePageGuard, PAGE_FAILED_LINE } = await import('../../components/console/ConsolePageGuard');

const BASE = '/console/iron-house';
const GYM = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'iron-house',
  name: 'Iron House',
  city: 'Austin',
  orgType: 'gym',
  timezone: 'America/Chicago',
  country: 'US',
  status: 'active',
  staffRole: 'owner',
  isMember: false,
  privileges: [...ROLE_PRIVILEGES.owner],
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z', seatCap: 200 },
};

/** A page that fails as it is drawn, as a person's page did when a box read a bill that was gone. */
function Broken() {
  throw new Error('a bill that is not there');
}

// React reports the failure the guard caught on console.error. It is left to print: silencing it here
// would also silence the duplicate-key guard in `test-setup.js`.
beforeEach(() => {
  vi.clearAllMocks();
  resetConsoleOrgs();
  window.localStorage.clear();
});
afterEach(cleanup);

describe('a page that fails inside the console', () => {
  it('shows the card in its place, keeps the menu, and another page from the menu is drawn', async () => {
    orgService.getMine.mockResolvedValue({ data: { orgs: [GYM] } });
    render(
      <MemoryRouter initialEntries={[`${BASE}/members`]}>
        <Routes>
          <Route path="/console/:orgSlug/members" element={<ConsoleLayout><Broken /></ConsoleLayout>} />
          <Route path="/console/:orgSlug/sell" element={<ConsoleLayout><p>The Sell page</p></ConsoleLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    const rail = screen.getByTestId('console-rail');
    await within(rail).findByText('Iron House');
    const card = screen.getByTestId('console-page-failed');
    expect(card.textContent).toContain(PAGE_FAILED_LINE);
    expect(within(card).getByRole('button', { name: 'Reload' })).toBeTruthy();
    // The frame is still there: the menu, with its pages.
    expect(within(rail).getByRole('link', { name: /Sell/ })).toBeTruthy();
    fireEvent.click(within(rail).getByRole('link', { name: /Sell/ }));
    expect(await screen.findByText('The Sell page')).toBeTruthy();
    expect(screen.queryByTestId('console-page-failed')).toBeNull();
  });

  it('Reload reloads, and a page that draws is drawn as it is', () => {
    const reload = vi.fn();
    const { rerender } = render(
      <ConsolePageGuard resetKey="/a" reload={reload}>
        <Broken />
      </ConsolePageGuard>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledTimes(1);
    // The same address again keeps the card: nothing changed that would draw it differently.
    rerender(
      <ConsolePageGuard resetKey="/a" reload={reload}>
        <p>Drawn</p>
      </ConsolePageGuard>,
    );
    expect(screen.getByTestId('console-page-failed')).toBeTruthy();
    rerender(
      <ConsolePageGuard resetKey="/b" reload={reload}>
        <p>Drawn</p>
      </ConsolePageGuard>,
    );
    expect(screen.getByText('Drawn')).toBeTruthy();
    expect(screen.queryByTestId('console-page-failed')).toBeNull();
  });
});
