// Signing out forgets what this tab kept for ONE sign-in: the business page kept for sign-in and a
// poster's join code an older visit left. The next person at a shared browser must not be sent to the
// last person's page, nor find a gym's code filled in one tap from asking to join. The real provider, with its network calls stood in, inside a router as App.jsx draws it.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const authService = { getMe: vi.fn(), logout: vi.fn() };
vi.mock('../api/authApi', () => ({ authService }));
vi.mock('../api/userApi', () => ({
  userService: { getProfile: vi.fn(async () => ({ data: { user: { onboardingCompleted: true, timezone: 'UTC' } } })) },
  syncTimezone: vi.fn(async () => {}),
  resetTimezoneSync: vi.fn(),
}));
vi.mock('../utils/storage', () => ({ setCurrentUserId: vi.fn() }));

const { AuthProvider, useAuth } = await import('./AuthContext');
const { noteSignedIn, readJoinCode, readReturn, rememberJoinCode, rememberReturn } = await import('../pages/landingRoute');

function SignOut() {
  const { user, logout } = useAuth();
  return user ? (
    <button type="button" onClick={logout}>
      Sign out
    </button>
  ) : (
    <p>SIGNED OUT</p>
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  authService.getMe.mockResolvedValue({ data: { user: { id: 'u1', email: 'kd@example.com' } } });
  authService.logout.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  noteSignedIn();
});

describe('signing out', () => {
  it('forgets the kept join code and the kept business page', async () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <SignOut />
        </AuthProvider>
      </MemoryRouter>,
    );
    await screen.findByText('Sign out');
    rememberJoinCode('k7qm2x');
    rememberReturn('/console/iron-house/members');
    expect(readJoinCode()).toBe('K7QM2X');
    expect(readReturn()).toBe('/console/iron-house/members');

    fireEvent.click(screen.getByText('Sign out'));
    await screen.findByText('SIGNED OUT');
    expect(readJoinCode()).toBeNull();
    expect(readReturn()).toBeNull();
  });

  it('forgets them even when the server cannot be reached to end the session', async () => {
    authService.logout.mockRejectedValue(new Error('Network Error'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter>
        <AuthProvider>
          <SignOut />
        </AuthProvider>
      </MemoryRouter>,
    );
    await screen.findByText('Sign out');
    rememberJoinCode('k7qm2x');

    fireEvent.click(screen.getByText('Sign out'));
    await screen.findByText('SIGNED OUT');
    expect(readJoinCode()).toBeNull();
    quiet.mockRestore();
  });
});
