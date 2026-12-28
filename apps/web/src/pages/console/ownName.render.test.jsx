// The person's own name, asked in the form they fill in (30a-i; Kd, 2026-12-26): an owner as they create their organisation,
// staff as they accept their invitation. Only the network is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { pickZone } from '../../test-pickers';

const calls = [];
const updateProfile = vi.fn();
const updateUser = vi.fn();
let user;
vi.mock('../../api/userApi', () => ({ userService: { updateProfile } }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user, updateUser, logout: vi.fn() }) }));
const orgApi = { getMine: vi.fn(), getMyStaffInvitations: vi.fn(), acceptStaffInvitation: vi.fn(), declineStaffInvitation: vi.fn(), createOrg: vi.fn() };
vi.mock('../../api/orgsApi', async (importOriginal) => ({ ...(await importOriginal()), orgService: orgApi }));

const { resetConsoleOrgs } = await import('./consoleOrgs');
const ConsoleHome = (await import('./ConsoleHome')).default;
const NewGym = (await import('./NewGym')).default;

const invitation = (id, name) => ({ id, role: 'trainer', privileges: ['members.read'], gym: { id: `g-${id}`, name, city: 'Austin', orgType: 'gym' }, invitedBy: 'Kd Owner', expiresAt: '2027-01-08T09:00:00.000Z', state: 'pending' });
const MADE_UP = { id: 'u1', email: 'ravi.d@example.com', displayName: 'ravi.d' };

beforeEach(() => {
  resetConsoleOrgs();
  calls.length = 0;
  user = MADE_UP;
  orgApi.getMine.mockResolvedValue({ data: { orgs: [] } });
  orgApi.getMyStaffInvitations.mockResolvedValue({ data: { invitations: [] } });
  updateProfile.mockImplementation(async ({ displayName }) => {
    calls.push(`name ${displayName}`);
    return { data: { user: { displayName } } };
  });
  // As the real sign-in does: the name is the account's from now on, while the form is still open.
  updateUser.mockImplementation((patch) => {
    user = { ...user, ...patch };
  });
  orgApi.acceptStaffInvitation.mockImplementation(async (id) => {
    calls.push(`accept ${id}`);
    return { data: { gym: { slug: 'iron-house', name: 'Iron House' } } };
  });
  orgApi.createOrg.mockImplementation(async ({ name }) => {
    calls.push(`create ${name}`);
    return { data: { org: { slug: 'core' }, joinCode: null } };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const open = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/console" element={<ConsoleHome />} />
        <Route path="/console/new" element={<NewGym />} />
        <Route path="/console/:orgSlug" element={<p>The business is open</p>} />
      </Routes>
    </MemoryRouter>,
  );
const nameBox = (within_ = screen) => within_.getByRole('textbox', { name: /^Your name/ });
const type = (box, value) => fireEvent.change(box, { target: { value } });

describe('an owner types their name in Create your organisation', () => {
  const fillTheRest = async () => {
    type(screen.getByLabelText('Gym name'), 'Core Gym');
    type(screen.getByLabelText('City'), 'Toronto');
    fireEvent.click(screen.getByLabelText('Country'));
    fireEvent.click(await screen.findByRole('option', { name: 'Canada' }));
    pickZone('Timezone', 'Toronto, Canada');
    fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
    fireEvent.click(within(screen.getByTestId('terms-tick')).getByRole('checkbox'));
  };
  const create = () => screen.getByRole('button', { name: 'Create' });

  it('Create waits for it and says so; it is saved before the business is made, and once', async () => {
    open('/console/new');
    expect(screen.getByRole('heading', { name: /About you/ })).toBeTruthy();
    await fillTheRest();
    expect(create().disabled).toBe(true);
    expect(screen.getByText('Type your name.')).toBeTruthy();
    type(nameBox(), 'ravi.d@example.com');
    expect(screen.getByText('Type your name, not your email address.')).toBeTruthy();
    expect(create().disabled).toBe(true);
    type(nameBox(), ' Ravi  Das ');
    fireEvent.click(create());
    expect(await screen.findByText('The business is open')).toBeTruthy();
    expect(calls).toEqual(['name Ravi Das', 'create Core Gym']);
    expect(updateUser).toHaveBeenCalledWith({ displayName: 'Ravi Das' });
  });

  it('a name that could not be saved makes no business, and everything typed stays', async () => {
    updateProfile.mockRejectedValue(Object.assign(new Error('500'), { response: { status: 500, data: {} } }));
    open('/console/new');
    await fillTheRest();
    type(nameBox(), 'Ravi Das');
    fireEvent.click(create());
    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/We couldn't save your name|went wrong/)).toBeTruthy();
    expect(orgApi.createOrg).not.toHaveBeenCalled();
    expect(nameBox().value).toBe('Ravi Das');
    expect(create().disabled).toBe(false);
  });

  it('somebody whose name is known is not asked again', () => {
    user = { ...MADE_UP, displayName: 'Ravi Das' };
    open('/console/new');
    expect(screen.queryByRole('textbox', { name: /^Your name/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: /About you/ })).toBeNull();
  });
});

describe('staff type their name on the invitation', () => {
  beforeEach(() => orgApi.getMyStaffInvitations.mockResolvedValue({ data: { invitations: [invitation('i1', 'Iron House'), invitation('i2', 'Lotus Gym')] } }));
  const card = async (id) => within(await screen.findByTestId(`staff-invitation-${id}`));

  it('Accept without one asks for it under the same box; with one it is saved first, and the business opens', async () => {
    open('/console');
    const second = await card('i2');
    fireEvent.click(second.getByRole('button', { name: 'Accept' }));
    expect(second.getByRole('alert').textContent).toBe('Type your name.');
    expect(calls).toEqual([]);
    type(nameBox(second), 'Ravi Das');
    expect(second.queryByRole('alert')).toBeNull();
    fireEvent.click(second.getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('The business is open')).toBeTruthy();
    expect(calls).toEqual(['name Ravi Das', 'accept i2']);
  });

  it('No thanks asks for no name', async () => {
    orgApi.declineStaffInvitation.mockResolvedValue({ data: { state: 'declined' } });
    open('/console');
    fireEvent.click((await card('i1')).getByRole('button', { name: 'No thanks' }));
    await waitFor(() => expect(orgApi.declineStaffInvitation).toHaveBeenCalledWith('i1'));
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('somebody whose name is known just accepts', async () => {
    user = { ...MADE_UP, displayName: 'Ravi Das' };
    open('/console');
    const first = await card('i1');
    expect(first.queryByRole('textbox')).toBeNull();
    fireEvent.click(first.getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('The business is open')).toBeTruthy();
    expect(calls).toEqual(['accept i1']);
  });
});
