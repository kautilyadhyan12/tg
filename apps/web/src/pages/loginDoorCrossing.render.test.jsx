// The console offers Sign out, and no way into the member pages: there are none in the browser any more
// (Kd, 2026-12-07; ROADMAP Stage 4 item 29), and a link back to them would open sign-in or the console.
// Kd's ruling of 2026-08-19 closed the crossing between the two. These are RENDER assertions rather than
// source greps on purpose: a source grep is satisfied by spelling the link differently, and a real click
// must really end the session.

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

// One mutable auth object; `logout` is the thing under test, so it is a spy that resolves.
const authState = {
  user: { id: 'u1', displayName: 'Kd' },
  loading: false,
  logout: vi.fn(() => Promise.resolve()),
  updateUser: vi.fn(),
};
vi.mock('../context/AuthContext', () => ({ useAuth: () => authState }));

// The overlay's real 500 ms timer would make every assertion race a clock.
vi.mock('../context/TransitionContext', () => ({
  useTransition: () => ({ triggerTransition: (cb) => cb() }),
}));

vi.mock('react-hot-toast', () => ({
  default: { error: vi.fn(), success: vi.fn() },
}));

// The console's layout reads the person's gyms.
const orgs = { getMine: vi.fn(), getHours: vi.fn() };
vi.mock('../api/orgsApi', () => ({
  orgService: orgs,
  errorText: (_err, fallback) => fallback,
}));

const ConsoleLayout = (await import('../components/console/ConsoleLayout')).default;
const More = (await import('./console/More')).default;
const { resetConsoleOrgs } = await import('./console/consoleOrgs');

// Landing markers rather than a spied `useNavigate`: the real router resolves
// the real path, so a destination that is not a route fails here instead of
// passing as a string comparison.
const drawConsole = (path = '/console/iron-house') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/console" element={<ConsoleLayout><p>YOUR ORGANISATIONS</p></ConsoleLayout>} />
        <Route path="/console/:orgSlug" element={<ConsoleLayout><p>GYM CONSOLE</p></ConsoleLayout>} />
        <Route path="/console/:orgSlug/more" element={<ConsoleLayout><More /></ConsoleLayout>} />
        <Route path="/login" element={<p>THE LOGIN PAGE</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  authState.logout.mockClear();
  resetConsoleOrgs();
  // Nobody's gyms.
  orgs.getMine.mockReset().mockResolvedValue({ data: { orgs: [], formerOrgs: [] } });
  orgs.getHours.mockReset().mockResolvedValue({ data: { hours: { mode: 'unset' } } });
});
afterEach(() => {
  cleanup();
  resetConsoleOrgs();
});

describe('the gym console', () => {
  // On a gym's pages Sign out is under your name at the foot of the computer's menu (V1-c,
  // spec Part 3 §17.11) and, on a phone, under More (R1, §17.5); where there is no gym yet
  // (your organisations, create) the phone's top bar carries it too. jsdom applies no CSS, so
  // the menu and the phone's bars are all in the tree here, and each control is found by
  // where it lives.
  const openMoreOnAPhone = async () => {
    fireEvent.click(within(screen.getByTestId('console-tabbar')).getByRole('link', { name: 'More' }));
    return within(await screen.findByTestId('console-more-you')).getByRole('button', { name: /sign out/i });
  };
  const signOutUnderYourName = () => {
    const rail = screen.getByTestId('console-rail');
    expect(within(rail).queryByRole('button', { name: /sign out/i })).toBeNull();
    fireEvent.click(rail.querySelector('.c-rail-me'));
    const box = screen.getAllByRole('dialog').find((d) => d.querySelector('.c-menu-list') !== null);
    return within(box).getByRole('button', { name: /sign out/i });
  };

  it('offers Sign out under your name in the computer menu, and under More on a phone', async () => {
    drawConsole();
    expect(signOutUnderYourName()).toBeTruthy();
    expect(await openMoreOnAPhone()).toBeTruthy();
  });

  it('offers Sign out under your name in the menu and in the phone’s top bar where there is no gym', () => {
    drawConsole('/console');
    expect(signOutUnderYourName()).toBeTruthy();
    expect(within(screen.getByTestId('console-topbar')).getByRole('button', { name: /sign out/i })).toBeTruthy();
  });

  it('offers NO way into the member app, on a gym page or under More', async () => {
    drawConsole();
    // The removed link read "Back to the app" and pointed at /dashboard. Both halves are
    // asserted: the words, and any anchor to the member app at all, so re-adding it under
    // a friendlier name still fails.
    const toMemberApp = () =>
      Array.from(document.querySelectorAll('a[href]')).filter((a) => a.getAttribute('href').startsWith('/dashboard'));
    expect(screen.queryByText(/back to the app/i)).toBeNull();
    expect(toMemberApp()).toHaveLength(0);
    await openMoreOnAPhone();
    expect(screen.queryByText(/back to the app/i)).toBeNull();
    expect(toMemberApp()).toHaveLength(0);
  });

  it.each([
    ['your name in the computer menu', '/console/iron-house', async () => signOutUnderYourName()],
    ['More, on a phone', '/console/iron-house', openMoreOnAPhone],
    ['the phone’s top bar, with no gym', '/console', async () => within(screen.getByTestId('console-topbar')).getByRole('button', { name: /sign out/i })],
  ])('ends the session and returns to the login page from %s', async (_where, path, find) => {
    drawConsole(path);
    fireEvent.click(await find());
    await waitFor(() => expect(screen.getByText('THE LOGIN PAGE')).toBeTruthy());
    // Landing on /login is not enough on its own — a link would do that while leaving the
    // person signed in. The session must actually end.
    expect(authState.logout).toHaveBeenCalledTimes(1);
  });
});
