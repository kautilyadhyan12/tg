// The name asked once before the console opens (30a-i; Kd, 2026-12-26). Only the network and the router's page are mocked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { isMadeUpName, nameAsTyped } from '@app/shared';

const updateProfile = vi.fn();
const updateUser = vi.fn();
let user = { id: 'u1', email: 'kd.square1@example.com', displayName: 'kd.square1' };
vi.mock('../../api/userApi', () => ({ userService: { updateProfile } }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user, updateUser, logout: vi.fn() }) }));
vi.mock('../../pages/console/useConsoleOrg', () => ({ useConsoleOrg: () => ({ org: null }) }));
const ConsoleLayout = (await import('./ConsoleLayout')).default;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const page = <ConsoleLayout><p>The page</p></ConsoleLayout>;
const open = (path = '/console/iron-house') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/console" element={page} />
        <Route path="/console/new" element={page} />
        <Route path="/console/:orgSlug" element={page} />
      </Routes>
    </MemoryRouter>,
  );
const typeName = (value) => fireEvent.change(screen.getByRole('textbox', { name: /^Your name/ }), { target: { value } });
const go = () => screen.getByRole('button', { name: 'Continue' });

describe('the name is asked, never guessed from the email', () => {
  it('no page opens until it is typed; then it is saved, and the page opens', async () => {
    updateProfile.mockResolvedValue({ data: { user: { displayName: 'Sam Desk' } } });
    open();
    expect(screen.queryByText('The page')).toBeNull();
    expect(screen.getByRole('heading', { name: "What's your name?" })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /^Your name/ }).value).toBe('');
    expect(go().disabled).toBe(true);
    typeName('  Sam   Desk ');
    fireEvent.click(go());
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ displayName: 'Sam Desk' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ displayName: 'Sam Desk' }));
    cleanup();
    user = { ...user, displayName: 'Sam Desk' };
    open();
    expect(screen.getByText('The page')).toBeTruthy();
    user = { ...user, displayName: 'kd.square1' };
  });

  it('the front page and Create your organisation open without it: an invitation and that form ask it themselves', () => {
    for (const path of ['/console', '/console/new']) {
      open(path);
      expect(screen.getByText('The page')).toBeTruthy();
      expect(screen.queryByRole('heading', { name: "What's your name?" })).toBeNull();
      cleanup();
    }
  });

  it('an email address is not a name, and a failed save says so and keeps what was typed', async () => {
    open();
    typeName('kd.square1@example.com');
    fireEvent.click(go());
    expect(screen.getByRole('alert').textContent).toBe('Type your name, not your email address.');
    expect(updateProfile).not.toHaveBeenCalled();
    updateProfile.mockRejectedValue(new Error('offline'));
    typeName('Sam');
    fireEvent.click(go());
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Couldn't reach the server\./);
    expect(screen.getByRole('textbox', { name: /^Your name/ }).value).toBe('Sam');
  });

  it('which names nobody typed, and what is kept of one that is the front of the email', () => {
    for (const [name, email, madeUp] of [
      ['kd.square1', 'kd.square1@example.com', true], ['New User', 'a@example.com', true], ['', 'a@example.com', true], [null, null, true], ['x@example.com', 'a@example.com', true],
      ['ravi', 'ravi@example.com', true], ['Ravi', 'ravi@example.com', false], ['Ravi Kumar', 'ravi@example.com', false], ['Sam', null, false],
    ]) expect([name, isMadeUpName(name, email)]).toEqual([name, madeUp]);
    expect(nameAsTyped(' ravi ', 'ravi@example.com')).toBe('Ravi');
    expect(nameAsTyped('李雷', 'li@example.com')).toBe('李雷');
    expect(nameAsTyped('12345', '12345@example.com')).toBeNull();
    expect(nameAsTyped('  ', 'ravi@example.com')).toBeNull();
  });
});
